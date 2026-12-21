"use client";

import clsx from "clsx";
import { Phone, PhoneOff, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Api4comDialPad } from "@/components/api4com-dial-pad";
import type { WebphoneRegistrationState } from "@/components/api4com-webphone-provider";
import { apiErrorText } from "@/lib/api-error-text";
import type { Api4comDialIdentity } from "@/lib/api4com/dial-identity-shared";
import { normalizeApi4comCalledNumber } from "@/lib/api4com/phone";

const STATUS_LABEL: Record<WebphoneRegistrationState, string> = {
  idle: "Desconectado",
  loading: "Carregando discador…",
  connecting: "Conectando ramal…",
  registered: "Ramal online",
  error: "Erro na telefonia",
  needs_config: "Configuração pendente"
};

export function Api4comWebphoneDock({
  open,
  onClose,
  onDisconnect,
  status,
  statusDetail,
  extension,
  targetUserName,
  onConnect,
  connecting,
  sessionUserId,
  isAdmin,
  hasOwnExtension,
  registeredUserId,
  onPrepareForDial,
  hasActiveSipCall,
  onHangUp,
  onRecoverFromDialFailure,
  beginDialAssist,
  endDialAssist,
  isMicMuted,
  onToggleMicMuted
}: {
  open: boolean;
  onClose: () => void;
  onDisconnect: () => void;
  status: WebphoneRegistrationState;
  statusDetail: string | null;
  extension: string | null;
  targetUserName: string | null;
  onConnect: (userId: number) => void;
  connecting: boolean;
  sessionUserId: number;
  isAdmin: boolean;
  hasOwnExtension: boolean;
  registeredUserId: number | null;
  onPrepareForDial: (userId: number) => Promise<boolean>;
  hasActiveSipCall: boolean;
  onHangUp: (callRecordId?: number | null) => Promise<void>;
  onRecoverFromDialFailure: (callRecordId?: number | null) => Promise<void>;
  beginDialAssist: () => void;
  endDialAssist: () => void;
  isMicMuted: boolean;
  onToggleMicMuted: () => void;
}) {
  const [testNumber, setTestNumber] = useState("");
  const [testDialing, setTestDialing] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [activeCallRecordId, setActiveCallRecordId] = useState<number | null>(null);
  const [hangingUp, setHangingUp] = useState(false);
  const [identities, setIdentities] = useState<Api4comDialIdentity[]>([]);
  const [identitiesLoading, setIdentitiesLoading] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !isAdmin) return;
    let cancelled = false;
    setIdentitiesLoading(true);
    void fetch("/api/api4com/dial-identities")
      .then(async (res) => {
        const data = (await res.json()) as { items?: Api4comDialIdentity[]; error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setIdentities([]);
          setTestError(data.error ?? "Não foi possível carregar os ramais.");
          return;
        }
        setIdentities(data.items ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setIdentities([]);
          setTestError("Não foi possível carregar os ramais.");
        }
      })
      .finally(() => {
        if (!cancelled) setIdentitiesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, isAdmin]);

  useEffect(() => {
    if (!open) return;
    if (registeredUserId != null) {
      setSelectedUserId(registeredUserId);
      return;
    }
    if (hasOwnExtension) {
      setSelectedUserId(sessionUserId);
      return;
    }
    if (isAdmin && identities.length === 1) {
      setSelectedUserId(identities[0]!.id);
    }
  }, [open, registeredUserId, hasOwnExtension, sessionUserId, isAdmin, identities]);

  const dialUserId = useMemo(() => {
    if (selectedUserId != null) return selectedUserId;
    if (registeredUserId != null) return registeredUserId;
    if (hasOwnExtension) return sessionUserId;
    return null;
  }, [selectedUserId, registeredUserId, hasOwnExtension, sessionUserId]);

  const selectedIdentity = identities.find((u) => u.id === dialUserId) ?? null;
  const ownIdentity = identities.find((u) => u.id === sessionUserId) ?? null;
  const showIdentityPicker = isAdmin;
  const canConnect = dialUserId != null && (hasOwnExtension || isAdmin);

  if (!open) return null;

  const online = status === "registered";
  const callActive = hasActiveSipCall || activeCallRecordId != null;
  const showHangUp = callActive || testDialing;

  async function startTestCall() {
    const normalized = normalizeApi4comCalledNumber(testNumber.trim());
    if (!normalized) {
      setTestError("Número inválido. Use DDD + número (10 ou 11 dígitos), sem repetir o 55.");
      return;
    }
    if (dialUserId == null) {
      setTestError("Escolha um ramal antes de ligar.");
      return;
    }
    setTestDialing(true);
    setTestError(null);
    setActiveCallRecordId(null);
    const ready = await onPrepareForDial(dialUserId);
    if (!ready) {
      setTestDialing(false);
      setTestError("Conecte o ramal antes de ligar.");
      return;
    }
    beginDialAssist();
    const payload: Record<string, unknown> = { phone: normalized };
    if (dialUserId !== sessionUserId) payload.dial_as_user_id = dialUserId;
    let data: unknown = null;
    let res: Response;
    try {
      res = await fetch("/api/api4com/calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    } finally {
      endDialAssist();
    }
    setTestDialing(false);
    if (!res.ok) {
      const failBody = data as { call_record_id?: number };
      await onRecoverFromDialFailure(failBody.call_record_id ?? activeCallRecordId);
      setActiveCallRecordId(null);
      setTestError(apiErrorText(data, "Não foi possível iniciar a ligação."));
      return;
    }
    const body = data as { call_record_id?: number };
    if (body.call_record_id) setActiveCallRecordId(body.call_record_id);
  }

  async function hangUpCall() {
    setHangingUp(true);
    setTestError(null);
    try {
      await onHangUp(activeCallRecordId);
      setActiveCallRecordId(null);
    } finally {
      setHangingUp(false);
      setTestDialing(false);
    }
  }

  function connectSelected() {
    if (dialUserId == null) {
      setTestError("Escolha um ramal para conectar.");
      return;
    }
    setTestError(null);
    onConnect(dialUserId);
  }

  return (
    <>
      <button type="button" className="api4com-webphone-backdrop" aria-label="Fechar discador" onClick={onClose} />
      <div className="api4com-webphone-dock api4com-webphone-dock--center" role="dialog" aria-label="Discador API4COM">
        <div className="api4com-webphone-dock-inner panel">
          <div className="api4com-webphone-dock-head">
            <div className="api4com-webphone-dock-title">
              <Phone size={18} aria-hidden />
              <span>Telefone CRM</span>
              <span
                className={clsx(
                  "api4com-webphone-dot",
                  online && "api4com-webphone-dot--online",
                  status === "connecting" || status === "loading" ? "api4com-webphone-dot--busy" : null,
                  status === "error" ? "api4com-webphone-dot--error" : null
                )}
                aria-hidden
              />
            </div>
            <button type="button" className="btn btn-icon-sm" onClick={onClose} aria-label="Fechar painel">
              <X size={18} />
            </button>
          </div>

          <div className="api4com-webphone-dock-status-block">
            <p className="api4com-webphone-dock-status">
              <strong>{STATUS_LABEL[status]}</strong>
              {extension ? (
                <>
                  {" "}
                  · ramal <code>{extension}</code>
                </>
              ) : null}
            </p>
            {targetUserName ? <p className="api4com-webphone-dock-user-name">{targetUserName}</p> : null}
          </div>

          {showIdentityPicker ? (
            <label className="api4com-webphone-identity-field">
              <span className="api4com-webphone-identity-label">Ligar como</span>
              <select
                className="input"
                value={dialUserId != null ? String(dialUserId) : ""}
                disabled={connecting || testDialing || hangingUp || callActive || identitiesLoading}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setSelectedUserId(Number.isFinite(next) && next > 0 ? next : null);
                  setTestError(null);
                }}
              >
                <option value="">{identitiesLoading ? "Carregando ramais…" : "Selecione o ramal…"}</option>
                {hasOwnExtension ? (
                  <option value={String(sessionUserId)}>
                    Meu ramal{ownIdentity ? ` — ${ownIdentity.api4com_extension.trim()}` : ""}
                  </option>
                ) : null}
                {identities
                  .filter((u) => u.id !== sessionUserId)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} — ramal {u.api4com_extension.trim()}
                    </option>
                  ))}
              </select>
              {selectedIdentity ? (
                <span className="muted api4com-webphone-identity-meta">
                  {selectedIdentity.email}
                </span>
              ) : null}
            </label>
          ) : null}

          {callActive ? (
            <div className="api4com-webphone-active-call" role="status">
              Ligação Ativa
            </div>
          ) : null}

          {statusDetail ? <p className="muted api4com-webphone-dock-detail">{statusDetail}</p> : null}
          {!online && status !== "needs_config" ? (
            <div className="api4com-webphone-dock-intro">
              <p className="api4com-webphone-dock-detail">
                {isAdmin
                  ? "Escolha o ramal e conecte para discagem manual."
                  : "Conecte o seu ramal para realização de chamadas."}
              </p>
              <p className="api4com-webphone-dock-note muted">
                Feche a extensão Webphone da API4COM no Chrome se estiver aberta.
              </p>
            </div>
          ) : null}
          {status === "needs_config" ? (
            <p className="muted api4com-webphone-dock-detail">
              Admin: domínio SIP em Integrações → API4COM. BDR: senha SIP em Meu telefone ou Usuários.
            </p>
          ) : null}

          {online ? (
            <div className="api4com-webphone-dock-session-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={connecting || !canConnect}
                onClick={connectSelected}
              >
                <Phone size={16} aria-hidden />
                Reconectar
              </button>
              <button
                type="button"
                className="btn btn-sm api4com-webphone-disconnect-btn"
                disabled={connecting || callActive || hangingUp || testDialing}
                title={callActive ? "Desligue a ligação antes de desconectar o ramal" : undefined}
                onClick={onDisconnect}
              >
                <PhoneOff size={16} aria-hidden />
                Desconectar
              </button>
            </div>
          ) : (
            <div className="api4com-webphone-dock-actions">
              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={connecting || !canConnect}
                onClick={connectSelected}
              >
                {connecting ? "Conectando…" : "Conectar ramal"}
              </button>
            </div>
          )}

          {online ? (
            <div className="api4com-webphone-test-dial">
              <p className="api4com-webphone-test-dial-heading">Discador de chamadas manual</p>
              <Api4comDialPad
                value={testNumber}
                onChange={setTestNumber}
                onDial={() => void startTestCall()}
                dialing={testDialing}
                disabled={hangingUp}
                isMuted={isMicMuted}
                onToggleMute={onToggleMicMuted}
                showHangUp={showHangUp}
                onHangUp={() => void hangUpCall()}
                hangingUp={hangingUp}
              />
              {testError ? <p className="alert alert-error api4com-webphone-test-msg">{testError}</p> : null}
            </div>
          ) : testError ? (
            <p className="alert alert-error api4com-webphone-test-msg">{testError}</p>
          ) : null}
        </div>
      </div>
    </>
  );
}
