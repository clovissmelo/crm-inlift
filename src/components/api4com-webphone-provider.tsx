"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from "react";
import { Api4comManualDialerPanel } from "@/components/api4com-manual-dialer-panel";
import { Api4comWebphoneDock } from "@/components/api4com-webphone-dock";
import { getLibwebphoneInstanceId, loadLibwebphoneScript } from "@/lib/api4com/load-libwebphone";
import { normalizeApi4comExtension } from "@/lib/api4com/phone";
import { requestMicrophoneAccess } from "@/lib/api4com/request-microphone-access";
import { emitCrmCallEnded } from "@/lib/api4com/call-ui-events";
import {
  answerAllPendingApiLegs,
  answerApi4comIncomingLeg,
  clearLibwebphoneAutoAnswerTimers,
  libwebphoneHasActiveSession,
  sendDtmfOnEstablishedCall,
  setLibwebphoneMicrophoneMuted,
  terminateAllLibwebphoneCalls
} from "@/lib/api4com/sip-call-control";
import type { User } from "@/lib/types";

export type WebphoneRegistrationState =
  | "idle"
  | "loading"
  | "connecting"
  | "registered"
  | "error"
  | "needs_config";

type WebphoneConfigResponse = {
  ok: boolean;
  missing: Array<"domain" | "extension" | "sip_password">;
  domain: string | null;
  extension: string | null;
  target_user_id: number;
  target_user_name: string | null;
  sip_password?: string;
  error?: string;
};

type EnsureOptions = {
  userId?: number;
  /** Abre o painel se ainda não estiver online */
  openPanel?: boolean;
};

export type WebphoneContextValue = {
  status: WebphoneRegistrationState;
  isRegistered: boolean;
  registeredUserId: number | null;
  registeredExtension: string | null;
  panelOpen: boolean;
  openPanel: () => void;
  closePanel: () => void;
  dialerOpen: boolean;
  openDialer: () => void;
  closeDialer: () => void;
  ensureRegistered: (opts?: EnsureOptions) => Promise<boolean>;
  /** Registro SIP + refresh antes de POST /calls (API4COM exige ramal “online” no servidor). */
  prepareForApiDial: (opts?: EnsureOptions) => Promise<boolean>;
  hasActiveSipCall: boolean;
  hangUpSipAndApiCall: (callRecordId?: number | null) => Promise<void>;
  endLocalSipCall: () => void;
  recoverFromDialFailure: (callRecordId?: number | null) => Promise<void>;
  disconnectRamal: () => Promise<void>;
  /** Enquanto POST /calls roda, tenta atender a perna SIP com polling. */
  beginDialAssist: () => void;
  endDialAssist: () => void;
  isMicMuted: boolean;
  toggleMicrophoneMuted: () => void;
  sendDtmfDigit: (digit: string) => void;
};

const WebphoneContext = createContext<WebphoneContextValue | null>(null);

export function useApi4comWebphone() {
  return useContext(WebphoneContext);
}

function missingConfigMessage(missing: WebphoneConfigResponse["missing"]): string {
  const parts: string[] = [];
  if (missing.includes("domain")) parts.push("domínio SIP no Admin → API4COM");
  if (missing.includes("extension")) parts.push("ramal no perfil");
  if (missing.includes("sip_password")) parts.push("senha SIP no perfil");
  return `Falta configurar: ${parts.join(", ")}.`;
}

export function Api4comWebphoneProvider({
  user,
  canDial,
  children
}: {
  user: User;
  canDial: boolean;
  children: ReactNode;
}) {
  const isAdmin = user.roles.includes("admin");
  const hasOwnExtension = Boolean(normalizeApi4comExtension(user.api4com_extension ?? ""));
  const [status, setStatus] = useState<WebphoneRegistrationState>("idle");
  const [statusDetail, setStatusDetail] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [dialerOpen, setDialerOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [registeredUserId, setRegisteredUserId] = useState<number | null>(null);
  const [registeredExtension, setRegisteredExtension] = useState<string | null>(null);
  const [targetUserName, setTargetUserName] = useState<string | null>(null);
  const [hasActiveSipCall, setHasActiveSipCall] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);

  const webphoneRef = useRef<LibWebphoneInstance | null>(null);
  const isMicMutedRef = useRef(false);
  const registeredRef = useRef(false);
  const registeredUserIdRef = useRef<number | null>(null);
  const registeredExtensionRef = useRef<string | null>(null);
  const lastTargetUserIdRef = useRef<number | null>(null);
  const connectGenerationRef = useRef(0);
  const registrationFailedRef = useRef(false);
  const statusDetailRef = useRef<string | null>(null);
  const dialAssistTimerRef = useRef<number | null>(null);

  const setDetail = useCallback((detail: string | null) => {
    statusDetailRef.current = detail;
    setStatusDetail(detail);
  }, []);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  const notifyRegistered = useCallback((ok: boolean) => {
    registeredRef.current = ok;
    if (ok) registrationFailedRef.current = false;
  }, []);

  const userAgentRegistered = useCallback(() => {
    try {
      return Boolean(webphoneRef.current?.getUserAgent?.()?.isRegistered?.());
    } catch {
      return false;
    }
  }, []);

  const syncActiveSipCall = useCallback(() => {
    setHasActiveSipCall(libwebphoneHasActiveSession(webphoneRef.current));
  }, []);

  const teardownWebphone = useCallback(() => {
    const wp = webphoneRef.current;
    terminateAllLibwebphoneCalls(wp);
    webphoneRef.current = null;
    registeredRef.current = false;
    registeredUserIdRef.current = null;
    registeredExtensionRef.current = null;
    setRegisteredUserId(null);
    setRegisteredExtension(null);
    setHasActiveSipCall(false);
    setIsMicMuted(false);
    if (wp?.getUserAgent?.()?.stop) {
      try {
        wp.getUserAgent().stop();
      } catch {
        /* ignore */
      }
    }
  }, []);

  const bindWebphoneEvents = useCallback(
    (wp: LibWebphoneInstance) => {
      wp.on("userAgent.registration.registered", () => {
        setStatus("registered");
        setDetail(null);
        notifyRegistered(true);
      });
      wp.on("userAgent.registration.failed", (_lwp: LibWebphoneInstance, _ua: unknown, event: unknown) => {
        const cause =
          event && typeof event === "object" && "cause" in event
            ? String((event as { cause?: unknown }).cause ?? "").trim()
            : "";
        registrationFailedRef.current = true;
        setStatus("error");
        setDetail(
          cause
            ? `Registro SIP recusado (${cause}). Confira ramal, senha e domínio.`
            : "Registro SIP recusado. Confira ramal, senha e domínio."
        );
        notifyRegistered(false);
      });
      wp.on("userAgent.registration.unregistered", () => {
        if (registeredRef.current) {
          setStatus("idle");
          setDetail("Ramal desconectado.");
        }
        notifyRegistered(false);
      });
      wp.on("userAgent.disconnected", () => {
        if (registeredRef.current || !registrationFailedRef.current) {
          setStatus("error");
          setDetail("Conexão WebSocket com a API4COM caiu.");
        }
        notifyRegistered(false);
      });
      const onIncomingLeg = (_lwp: LibWebphoneInstance, currentCall: LibWebphoneInstance) => {
        answerApi4comIncomingLeg(currentCall);
      };
      wp.on("call.created", onIncomingLeg);
      wp.on("call.ringing.started", onIncomingLeg);
      wp.on("call.progress", onIncomingLeg);
      wp.on("call.created", () => {
        syncActiveSipCall();
        if (isMicMutedRef.current) setLibwebphoneMicrophoneMuted(wp, true);
      });
      wp.on("call.terminated", (_lwp: LibWebphoneInstance, call: LibWebphoneInstance) => {
        clearLibwebphoneAutoAnswerTimers(call);
        syncActiveSipCall();
      });
      wp.on("callList.calls.changed", () => syncActiveSipCall());
    },
    [notifyRegistered, setDetail, syncActiveSipCall]
  );

  const waitUntilRegistered = useCallback(
    (timeoutMs: number, generation: number) => {
      if (registeredRef.current || userAgentRegistered()) {
        registeredRef.current = true;
        return Promise.resolve(true);
      }
      return new Promise<boolean>((resolve) => {
        const started = Date.now();
        const tick = () => {
          if (generation !== connectGenerationRef.current) {
            resolve(false);
            return;
          }
          if (registeredRef.current || userAgentRegistered()) {
            registeredRef.current = true;
            resolve(true);
            return;
          }
          if (registrationFailedRef.current) {
            resolve(false);
            return;
          }
          if (Date.now() - started >= timeoutMs) {
            resolve(false);
            return;
          }
          window.setTimeout(tick, 200);
        };
        tick();
      });
    },
    [userAgentRegistered]
  );

  const connectForUser = useCallback(
    async (targetUserId: number): Promise<boolean> => {
      if (!canDial) return false;
      const generation = ++connectGenerationRef.current;
      lastTargetUserIdRef.current = targetUserId;
      registrationFailedRef.current = false;
      setConnecting(true);
      setStatus("loading");
      setDetail(null);

      try {
        const mic = await requestMicrophoneAccess();
        if (generation !== connectGenerationRef.current) return false;
        if (!mic.ok) {
          setStatus("error");
          setDetail(mic.message);
          return false;
        }

        const res = await fetch(
          `/api/api4com/webphone-config${targetUserId !== user.id ? `?user_id=${targetUserId}` : ""}`
        );
        const data = (await res.json()) as WebphoneConfigResponse;
        if (generation !== connectGenerationRef.current) return false;
        if (!res.ok) {
          setStatus("error");
          setDetail(data.error ?? "Não foi possível carregar credenciais SIP.");
          return false;
        }

        setTargetUserName(data.target_user_name);

        if (!data.ok) {
          setStatus("needs_config");
          setDetail(missingConfigMessage(data.missing));
          return false;
        }

        if (
          registeredRef.current &&
          registeredUserIdRef.current === data.target_user_id &&
          registeredExtensionRef.current === data.extension &&
          userAgentRegistered()
        ) {
          setStatus("registered");
          return true;
        }

        teardownWebphone();
        setStatus("connecting");
        registeredUserIdRef.current = data.target_user_id;
        registeredExtensionRef.current = data.extension;
        setRegisteredUserId(data.target_user_id);
        setRegisteredExtension(data.extension);

        await loadLibwebphoneScript();
        if (generation !== connectGenerationRef.current) return false;
        const domain = data.domain!;
        const wp = new window.libwebphone!({
          dialpad: { enabled: false },
          callList: { enabled: true, renderTargets: [] },
          callControl: { enabled: false },
          videoCanvas: { enabled: false },
          mediaDevices: {
            enabled: true,
            videoinput: { enabled: false },
            renderTargets: ["api4com-wp-media"]
          },
          audioContext: {
            enabled: true,
            renderTargets: ["api4com-wp-audio"]
          },
          userAgent: {
            enabled: true,
            renderTargets: [],
            transport: {
              sockets: [`wss://${domain}:6443`],
              recovery_max_interval: 30,
              recovery_min_interval: 2
            },
            authentication: {
              username: data.extension!,
              password: data.sip_password!,
              realm: domain
            },
            user_agent: {
              instance_id: getLibwebphoneInstanceId(data.extension),
              no_answer_timeout: 30,
              register: true,
              register_expires: 600,
              user_agent: "inlift-crm-libwebphone"
            }
          }
        });

        webphoneRef.current = wp;
        bindWebphoneEvents(wp);

        const ua = wp.getUserAgent?.();
        if (!ua?.isStarted?.()) ua?.start?.();

        const ok = await waitUntilRegistered(45000, generation);
        if (generation !== connectGenerationRef.current) return false;
        if (!ok) {
          const connected = Boolean(ua?.isConnected?.());
          if (!registrationFailedRef.current) {
            setStatus("error");
            setDetail(
              connected
                ? "O ramal conectou, mas o registro SIP não foi aceito. Confira a senha SIP deste ramal no portal API4COM."
                : "Não foi possível conectar o ramal na API4COM. Feche a extensão Webphone do Chrome e tente de novo."
            );
          }
          notifyRegistered(false);
          teardownWebphone();
          setRegisteredUserId(data.target_user_id);
          setRegisteredExtension(data.extension);
          return false;
        }
        setStatus("registered");
        setDetail(null);
        registeredUserIdRef.current = data.target_user_id;
        registeredExtensionRef.current = data.extension;
        setRegisteredUserId(data.target_user_id);
        setRegisteredExtension(data.extension);
        return true;
      } catch (e) {
        if (generation !== connectGenerationRef.current) return false;
        setStatus("error");
        setDetail(e instanceof Error ? e.message : "Erro ao conectar telefonia.");
        notifyRegistered(false);
        teardownWebphone();
        return false;
      } finally {
        if (generation === connectGenerationRef.current) setConnecting(false);
      }
    },
    [
      bindWebphoneEvents,
      canDial,
      notifyRegistered,
      setDetail,
      teardownWebphone,
      user.id,
      userAgentRegistered,
      waitUntilRegistered
    ]
  );

  const ensureRegistered = useCallback(
    async (opts?: EnsureOptions) => {
      const targetUserId = opts?.userId ?? user.id;
      const shouldOpen = opts?.openPanel !== false;
      if (shouldOpen) setPanelOpen(true);

      if (
        registeredRef.current &&
        registeredUserIdRef.current === targetUserId &&
        userAgentRegistered()
      ) {
        return true;
      }

      return connectForUser(targetUserId);
    },
    [connectForUser, user.id, userAgentRegistered]
  );

  const prepareForApiDial = useCallback(
    async (opts?: EnsureOptions) => {
      const ok = await ensureRegistered({ ...opts, openPanel: opts?.openPanel ?? false });
      if (!ok) return false;
      const wp = webphoneRef.current;
      try {
        wp?.getUserAgent?.()?.register?.();
      } catch {
        /* ignore */
      }
      await new Promise((r) => setTimeout(r, 1200));
      return registeredRef.current;
    },
    [ensureRegistered]
  );

  const disconnectRamal = useCallback(async () => {
    syncActiveSipCall();
    if (hasActiveSipCall || libwebphoneHasActiveSession(webphoneRef.current)) {
      setDetail("Não é possível desconectar o ramal com ligação ativa. Desligue a chamada antes.");
      setPanelOpen(true);
      return;
    }
    try {
      const res = await fetch("/api/api4com/calls/active");
      if (res.ok) {
        const data = (await res.json()) as { items?: Array<{ id: number }> };
        if ((data.items?.length ?? 0) > 0) {
          setDetail("Não é possível desconectar o ramal com ligação ativa no CRM. Desligue antes.");
          setPanelOpen(true);
          return;
        }
      }
    } catch {
      /* se a checagem falhar, ainda bloqueamos se houver SIP local */
    }
    connectGenerationRef.current += 1;
    terminateAllLibwebphoneCalls(webphoneRef.current);
    teardownWebphone();
    setPanelOpen(false);
    setDialerOpen(false);
    setStatus("idle");
    setDetail("Ramal desconectado.");
    notifyRegistered(false);
  }, [hasActiveSipCall, notifyRegistered, setDetail, syncActiveSipCall, teardownWebphone]);

  const endLocalSipCall = useCallback(() => {
    terminateAllLibwebphoneCalls(webphoneRef.current);
    syncActiveSipCall();
  }, [syncActiveSipCall]);

  const hangUpSipAndApiCall = useCallback(
    async (callRecordId?: number | null) => {
      endLocalSipCall();
      let endedId = callRecordId ?? null;
      if (!endedId) {
        try {
          const res = await fetch("/api/api4com/calls/active");
          if (res.ok) {
            const data = (await res.json()) as { items?: Array<{ id: number }> };
            endedId = data.items?.[0]?.id ?? null;
          }
        } catch {
          /* segue só com SIP */
        }
      }
      if (endedId) {
        try {
          await fetch(`/api/api4com/calls/${endedId}/hangup`, { method: "POST" });
        } catch {
          /* best-effort */
        }
      }
      emitCrmCallEnded({ callRecordId: endedId });
    },
    [endLocalSipCall]
  );

  const recoverFromDialFailure = useCallback(
    async (callRecordId?: number | null) => {
      // Só encerra a perna — não derruba o ramal (precisa continuar discando).
      await hangUpSipAndApiCall(callRecordId);
    },
    [hangUpSipAndApiCall]
  );

  const toggleMicrophoneMuted = useCallback(() => {
    setIsMicMuted((prev) => {
      const next = !prev;
      setLibwebphoneMicrophoneMuted(webphoneRef.current, next);
      return next;
    });
  }, []);

  const beginDialAssist = useCallback(() => {
    if (dialAssistTimerRef.current != null) return;
    answerAllPendingApiLegs(webphoneRef.current);
    dialAssistTimerRef.current = window.setInterval(() => {
      answerAllPendingApiLegs(webphoneRef.current);
    }, 120);
  }, []);

  const endDialAssist = useCallback(() => {
    if (dialAssistTimerRef.current != null) {
      window.clearInterval(dialAssistTimerRef.current);
      dialAssistTimerRef.current = null;
    }
    answerAllPendingApiLegs(webphoneRef.current);
  }, []);

  const sendDtmfDigit = useCallback((digit: string) => {
    sendDtmfOnEstablishedCall(webphoneRef.current, digit);
  }, []);

  const openPanel = useCallback(() => {
    setDialerOpen(false);
    setPanelOpen(true);
  }, []);
  const closePanel = useCallback(() => setPanelOpen(false), []);
  const openDialer = useCallback(() => {
    if (status !== "registered") return;
    setPanelOpen(false);
    setDialerOpen(true);
  }, [status]);
  const closeDialer = useCallback(() => setDialerOpen(false), []);

  useEffect(() => {
    if (status !== "registered") setDialerOpen(false);
  }, [status]);

  useEffect(() => {
    if (status !== "registered") return;
    const timer = window.setInterval(() => syncActiveSipCall(), 400);
    return () => window.clearInterval(timer);
  }, [status, syncActiveSipCall]);

  const sipWasActiveRef = useRef(false);
  useEffect(() => {
    if (hasActiveSipCall) {
      sipWasActiveRef.current = true;
      return;
    }
    if (!sipWasActiveRef.current) return;
    sipWasActiveRef.current = false;
    let cancelled = false;
    void (async () => {
      let callId: number | null = null;
      for (let attempt = 0; attempt < 8 && !cancelled; attempt += 1) {
        try {
          const res = await fetch("/api/api4com/calls/active");
          if (cancelled) return;
          if (!res.ok) {
            await new Promise((resolve) => window.setTimeout(resolve, attempt === 0 ? 200 : 400));
            continue;
          }
          const data = (await res.json()) as { items?: Array<{ id: number }> };
          const activeId = data.items?.[0]?.id ?? null;
          if (activeId) callId = activeId;
          if (!callId) {
            emitCrmCallEnded({});
            return;
          }
          const syncRes = await fetch(`/api/api4com/calls/${callId}/sync`, { method: "POST" });
          if (syncRes.ok) {
            const syncData = (await syncRes.json()) as { ended?: boolean };
            if (syncData.ended) {
              emitCrmCallEnded({ callRecordId: callId });
              return;
            }
          }
        } catch {
          /* a próxima tentativa consulta de novo */
        }
        await new Promise((resolve) => window.setTimeout(resolve, attempt === 0 ? 200 : 400));
      }
      // Operadora derrubou a perna e a sincronização não confirmou o fim: encerra no CRM para o registro seguir.
      if (!cancelled && callId) {
        try {
          await fetch(`/api/api4com/calls/${callId}/hangup`, { method: "POST" });
        } catch {
          /* o finalizar tenta encerrar de novo */
        }
      }
      if (!cancelled) emitCrmCallEnded({ callRecordId: callId });
    })();
    return () => {
      cancelled = true;
    };
  }, [hasActiveSipCall]);

  useEffect(() => {
    return () => {
      if (dialAssistTimerRef.current != null) {
        window.clearInterval(dialAssistTimerRef.current);
      }
      teardownWebphone();
    };
  }, [teardownWebphone]);

  const value: WebphoneContextValue = {
    status,
    isRegistered: status === "registered",
    registeredUserId,
    registeredExtension,
    panelOpen,
    openPanel,
    closePanel,
    dialerOpen,
    openDialer,
    closeDialer,
    ensureRegistered,
    prepareForApiDial,
    hasActiveSipCall,
    hangUpSipAndApiCall,
    endLocalSipCall,
    recoverFromDialFailure,
    disconnectRamal,
    beginDialAssist,
    endDialAssist,
    isMicMuted,
    toggleMicrophoneMuted,
    sendDtmfDigit
  };

  if (!canDial) {
    return <>{children}</>;
  }

  return (
    <WebphoneContext.Provider value={value}>
      {children}
      <div id="api4com-wp-audio" className="api4com-webphone-hidden-host" aria-hidden />
      <div id="api4com-wp-media" className="api4com-webphone-hidden-host" aria-hidden />
      <Api4comWebphoneDock
        open={panelOpen}
        onClose={closePanel}
        onDisconnect={() => void disconnectRamal()}
        status={status}
        statusDetail={statusDetail}
        extension={registeredExtension}
        targetUserName={targetUserName ?? (registeredUserId == null || registeredUserId === user.id ? user.name : null)}
        connecting={connecting}
        sessionUserId={user.id}
        isAdmin={isAdmin}
        hasOwnExtension={hasOwnExtension}
        registeredUserId={registeredUserId}
        onConnect={(uid) => {
          void connectForUser(uid).then((ok) => {
            if (ok) setPanelOpen(false);
          });
        }}
        hasActiveSipCall={hasActiveSipCall}
      />
      <Api4comManualDialerPanel
        open={dialerOpen}
        onClose={closeDialer}
        sessionUserId={user.id}
        isAdmin={isAdmin}
        hasOwnExtension={hasOwnExtension}
      />
    </WebphoneContext.Provider>
  );
}
