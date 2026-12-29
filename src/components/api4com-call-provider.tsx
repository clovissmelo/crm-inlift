"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Api4comWebphoneProvider, useApi4comWebphone } from "@/components/api4com-webphone-provider";
import { CallSessionSidePanel, type CallSessionPanelMode } from "@/components/call-session-side-panel";
import { type ActiveCallForScript } from "@/components/call-script-guide-panel";
import { subscribeCrmCallEnded, subscribeCrmCallResult } from "@/lib/api4com/call-ui-events";
import { normalizeApi4comExtension } from "@/lib/api4com/phone";
import { tryAutoRegisterApi4comCall } from "@/lib/api4com/auto-register-call";
import { normalizeCallScriptLog } from "@/lib/call-script-log";
import { pickCallScriptBody } from "@/lib/pick-call-script";
import type { Product, User } from "@/lib/types";

function isProspeccaoPath(pathname: string | null) {
  return pathname?.startsWith("/prospeccao") ?? false;
}

function isWarmScreenPath(pathname: string | null) {
  return pathname?.startsWith("/aquecedor-leads") ?? false;
}

type PendingCall = {
  id: number;
  client_id: number | null;
  result_deferred_at: string | null;
  client_name: string | null;
  phone_dialed: string;
  ended_at: string | null;
};

type Api4comSession = {
  canDial: boolean;
  hasOwnExtension: boolean;
  /** Ramal cadastrado — exibe ícone de telefonia na topbar */
  telephonyConfigured: boolean;
  isAdmin: boolean;
  userId: number;
  userName: string;
};

const Api4comContext = createContext<Api4comSession | null>(null);

/** Quando o CRM encerra a ligação e a perna SIP fica presa, derruba o áudio local.
 *  Se o ramal cair no meio da ligação, tenta reconectar sem derrubar o fluxo. */
function SipSessionFollowsCrmCall({ activeCallId }: { activeCallId: number | null }) {
  const webphone = useApi4comWebphone();
  const previousCallIdRef = useRef<number | null>(null);
  const reconnectingRef = useRef(false);

  useEffect(() => {
    const previous = previousCallIdRef.current;
    previousCallIdRef.current = activeCallId;
    if (previous != null && activeCallId == null) webphone?.endLocalSipCall();
  }, [activeCallId, webphone]);

  useEffect(() => {
    if (activeCallId == null || !webphone) return;
    if (webphone.status === "registered" || webphone.status === "connecting" || webphone.status === "loading") {
      return;
    }
    if (webphone.status === "needs_config") return;
    if (reconnectingRef.current) return;
    reconnectingRef.current = true;
    void webphone
      .ensureRegistered({ openPanel: false })
      .catch(() => null)
      .finally(() => {
        reconnectingRef.current = false;
      });
  }, [activeCallId, webphone, webphone?.status]);

  return null;
}

export function useApi4comSession() {
  return useContext(Api4comContext);
}

export function Api4comCallProvider({ user, children }: { user: User; children: React.ReactNode }) {
  const pathname = usePathname();
  const onProspeccaoPage = isProspeccaoPath(pathname);
  const onWarmScreenPage = isWarmScreenPath(pathname);
  const isAdmin = user.roles.includes("admin");
  const canDial = user.roles.includes("bdr") || isAdmin;
  // Gestor corrige atendimento no histórico sem discar; o painel de resultado precisa abrir.
  const canOpenCallResult = canDial || user.roles.includes("manager");
  const hasOwnExtension = Boolean(normalizeApi4comExtension(user.api4com_extension ?? ""));
  const telephonyConfigured = canDial && hasOwnExtension;
  const [products, setProducts] = useState<Product[]>([]);
  const [pending, setPending] = useState<PendingCall[]>([]);
  const autoOpenedRef = useRef<Set<number>>(new Set());

  const [activeCall, setActiveCall] = useState<ActiveCallForScript | null>(null);
  const [callScriptBody, setCallScriptBody] = useState<string | null>(null);
  const [callScriptReady, setCallScriptReady] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [resultCallId, setResultCallId] = useState<number | null>(null);
  const activeCallRef = useRef<ActiveCallForScript | null>(null);
  activeCallRef.current = activeCall;
  const activeFetchSeqRef = useRef(0);
  const activeAppliedSeqRef = useRef(0);
  const activeFetchInFlightRef = useRef(false);
  /** Evita fechar o complemento antes do /pending refletir o hangup. */
  const holdResultCallIdRef = useRef<number | null>(null);

  function mergeActiveCall(prev: ActiveCallForScript | null, next: ActiveCallForScript | null) {
    if (!next) return null;
    if (!prev || prev.id !== next.id) return next;
    const prevLog = normalizeCallScriptLog(prev.script_flow_log);
    const nextLog = normalizeCallScriptLog(next.script_flow_log);
    return {
      ...next,
      script_flow_log: nextLog.length >= prevLog.length ? nextLog : prevLog
    };
  }

  const refreshPending = useCallback(async () => {
    if (!canDial) return;
    const res = await fetch("/api/api4com/calls/pending");
    if (!res.ok) return;
    const data = (await res.json()) as { items: PendingCall[] };
    setPending(data.items ?? []);
  }, [canDial]);

  const refreshActiveCall = useCallback(async () => {
    if (!canDial) {
      setActiveCall(null);
      return;
    }
    // Poll mais rápido que a resposta descartava todo resultado e a tela ficava em Chamando.
    if (activeFetchInFlightRef.current) return;
    activeFetchInFlightRef.current = true;
    const seq = ++activeFetchSeqRef.current;
    try {
      if (isWarmScreenPath(pathname)) {
        const res = await fetch("/api/warm-screen/assisted-call");
        if (seq < activeAppliedSeqRef.current) return;
        if (!res.ok) {
          activeAppliedSeqRef.current = seq;
          setActiveCall(null);
          setCallScriptBody(null);
          return;
        }
        const data = (await res.json()) as {
          activeCall?: ActiveCallForScript | null;
          resultCallId?: number | null;
        };
        if (seq < activeAppliedSeqRef.current) return;
        activeAppliedSeqRef.current = seq;
        const next = data.activeCall ?? null;
        setActiveCall((prev) => mergeActiveCall(prev, next));
        if (data.resultCallId != null) {
          setResultCallId(data.resultCallId);
          setPanelCollapsed(false);
        }
        if (!next) setCallScriptBody(null);
        return;
      }
      const res = await fetch("/api/api4com/calls/active");
      if (seq < activeAppliedSeqRef.current) return;
      if (!res.ok) return;
      const data = (await res.json()) as { items: ActiveCallForScript[] };
      if (seq < activeAppliedSeqRef.current) return;
      activeAppliedSeqRef.current = seq;
      const next = data.items?.[0] ?? null;
      setActiveCall((prev) => mergeActiveCall(prev, next));
      if (!next) setCallScriptBody(null);
    } finally {
      activeFetchInFlightRef.current = false;
    }
  }, [canDial, pathname]);

  useEffect(() => {
    if (!canOpenCallResult) return;
    void fetch("/api/products")
      .then((r) => r.json())
      .then((d: { products?: Product[] }) => setProducts(d.products ?? []))
      .catch(() => null);
  }, [canOpenCallResult]);

  useEffect(() => {
    if (!canDial) return;
    void refreshPending();
    const t = window.setInterval(() => void refreshPending(), activeCall ? 2000 : 4000);
    return () => window.clearInterval(t);
  }, [canDial, refreshPending, activeCall]);

  useEffect(() => {
    if (!canDial) return;
    void refreshActiveCall();
    const t = window.setInterval(() => void refreshActiveCall(), activeCall ? 500 : 1500);
    return () => window.clearInterval(t);
  }, [canDial, refreshActiveCall, activeCall]);

  const settleEndedCall = useCallback(
    async (callId: number) => {
      holdResultCallIdRef.current = callId;
      setResultCallId(callId);
      setPanelCollapsed(false);
      try {
        const settleRes = await fetch(`/api/api4com/calls/${callId}/auto-settle`, { method: "POST" });
        if (settleRes.ok) {
          const data = (await settleRes.json()) as { requires_complement?: boolean; registered?: boolean };
          // Só fecha sozinho se já registrou abordagem (ex.: sem contato automático).
          // Ligação encerrada sem approach precisa do complemento — senão some do dashboard.
          // Não atendeu: o registro automático tira a pendência, mas o status fica na tela até finalizar.
          if (data.registered) {
            autoOpenedRef.current.add(callId);
            void refreshPending();
            return;
          }
        }
      } catch {
        /* mantém complemento aberto */
      }
      await refreshPending();
    },
    [refreshPending]
  );

  useEffect(() => {
    if (!canOpenCallResult) return;
    return subscribeCrmCallResult((callId) => {
      holdResultCallIdRef.current = callId;
      setResultCallId(callId);
      setPanelCollapsed(false);
      void refreshPending();
    });
  }, [canOpenCallResult, refreshPending]);

  useEffect(() => {
    if (!canDial) return;
    return subscribeCrmCallEnded(({ callRecordId }) => {
      const endedId = callRecordId ?? activeCallRef.current?.id ?? null;
      void (async () => {
        // Abre o complemento ANTES de limpar a call ativa — evita sumir o painel no hangup.
        if (endedId != null) {
          await settleEndedCall(endedId);
          await refreshActiveCall();
        } else {
          await refreshActiveCall();
          await refreshPending();
        }
      })();
    });
  }, [canDial, refreshActiveCall, refreshPending, settleEndedCall]);

  useEffect(() => {
    if (!activeCall) {
      setCallScriptBody(null);
      setCallScriptReady(false);
      return;
    }
    setResultCallId((prev) => (prev === activeCall.id ? prev : null));
    setPanelCollapsed(false);
    setCallScriptReady(false);
    const params = new URLSearchParams({ type: "call" });
    if (activeCall.product_id) params.set("product_id", String(activeCall.product_id));
    void fetch(`/api/message-scripts?${params}`)
      .then((r) => r.json())
      .then(
        (d: {
          items?: Array<{ body: string; script_type: string; product_id: number | null; updated_at?: string }>;
        }) => {
          setCallScriptBody(pickCallScriptBody(d.items ?? [], activeCall.product_id));
        }
      )
      .catch(() => setCallScriptBody(null))
      .finally(() => setCallScriptReady(true));
  }, [activeCall?.id, activeCall?.product_id]);

  useEffect(() => {
    if (!canDial || activeCall || resultCallId != null) return;
    for (const call of pending) {
      if (autoOpenedRef.current.has(call.id)) continue;
      autoOpenedRef.current.add(call.id);
      void (async () => {
        const autoDone = await tryAutoRegisterApi4comCall(call.id);
        if (autoDone) {
          void refreshPending();
          return;
        }
        try {
          const settleRes = await fetch(`/api/api4com/calls/${call.id}/auto-settle`, { method: "POST" });
          if (settleRes.ok) {
            const data = (await settleRes.json()) as { requires_complement?: boolean; registered?: boolean };
            if (data.registered) {
              void refreshPending();
              return;
            }
          }
        } catch {
          /* abre complemento se falhar */
        }
        setResultCallId(call.id);
        setPanelCollapsed(false);
      })();
      break;
    }
  }, [pending, canDial, activeCall, resultCallId, refreshPending]);

  useEffect(() => {
    if (onWarmScreenPage) {
      setPanelCollapsed(false);
      void refreshActiveCall();
    }
  }, [onWarmScreenPage, refreshActiveCall]);

  useEffect(() => {
    if (resultCallId == null) return;
    if (activeCall?.id === resultCallId) return;
    // Mantém o complemento aberto após desligar até o BDR fechar/salvar —
    // não derruba só porque /pending ainda não refletiu o hangup.
    if (holdResultCallIdRef.current === resultCallId) return;
    if (!pending.some((p) => p.id === resultCallId)) {
      setResultCallId(null);
    }
  }, [pending, resultCallId, activeCall?.id]);

  const panelMode: CallSessionPanelMode | null =
    activeCall && resultCallId === activeCall.id
      ? "result"
      : activeCall
        ? "script"
        : resultCallId != null
          ? "result"
          : null;

  const handleScriptFlowComplete = useCallback(() => {
    // Ligação real: o roteiro concluído fica na tela até o desligamento.
    // Abrir o complemento agora desmonta o script e ele pode remontar do início.
    if (!activeCall || activeCall.id > 0) return;
  }, [activeCall]);
  const showSidePanel =
    panelMode != null &&
    ((canDial && (onWarmScreenPage || panelMode === "script" || panelMode === "result" || onProspeccaoPage)) ||
      (canOpenCallResult && panelMode === "result"));

  function closeResultPanel() {
    if (resultCallId != null) autoOpenedRef.current.add(resultCallId);
    if (holdResultCallIdRef.current === resultCallId) holdResultCallIdRef.current = null;
    setResultCallId(null);
    void refreshPending();
  }

  const pendingCount = pending.length;
  const showPendingHint =
    canDial && pendingCount > 0 && panelMode !== "result" && !activeCall;

  return (
    <Api4comWebphoneProvider user={user} canDial={canDial}>
    <SipSessionFollowsCrmCall activeCallId={activeCall?.id ?? null} />
    <Api4comContext.Provider
      value={{
        canDial,
        hasOwnExtension,
        telephonyConfigured,
        isAdmin,
        userId: user.id,
        userName: user.name
      }}
    >
      {showPendingHint ? (
        <div
          className="alert alert-info"
          style={{
            position: "sticky",
            top: 0,
            zIndex: 40,
            margin: 0,
            borderRadius: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap"
          }}
        >
          <span>
            {pendingCount === 1
              ? "1 ligação sem resultado registrado. O lead continua na prospecção até você salvar."
              : `${pendingCount} ligações sem resultado registrado. Os leads continuam na prospecção até você salvar.`}
          </span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const next = pending[0];
              if (!next) return;
              setResultCallId(next.id);
              setPanelCollapsed(false);
            }}
          >
            Registrar agora
          </button>
        </div>
      ) : null}
      {children}
      {showSidePanel && panelMode ? (
        <CallSessionSidePanel
          mode={panelMode}
          collapsed={panelCollapsed}
          onCollapse={() => setPanelCollapsed(true)}
          onExpand={() => setPanelCollapsed(false)}
          activeCall={activeCall ? { ...activeCall, user_name: user.name } : null}
          scriptBody={callScriptBody}
          scriptReady={callScriptReady}
          onLogUpdated={(log) => setActiveCall((c) => (c ? { ...c, script_flow_log: log } : c))}
          resultCallId={resultCallId}
          products={products}
          onResultClose={closeResultPanel}
          onResultCompleted={() => {
            if (holdResultCallIdRef.current != null) holdResultCallIdRef.current = null;
            setResultCallId(null);
            void refreshPending();
          }}
          onScriptFlowComplete={handleScriptFlowComplete}
        />
      ) : null}
    </Api4comContext.Provider>
    </Api4comWebphoneProvider>
  );
}

export { useApi4comWebphone } from "@/components/api4com-webphone-provider";
