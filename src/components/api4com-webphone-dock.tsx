"use client";

import clsx from "clsx";
import { Phone, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { WebphoneRegistrationState } from "@/components/api4com-webphone-provider";
import type { Api4comDialIdentity } from "@/lib/api4com/dial-identity-shared";

const STATUS_LABEL: Record<WebphoneRegistrationState, string> = {
  idle: "Desconectado",
  loading: "Conectando…",
  connecting: "Conectando…",
  registered: "Conectado",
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
  hasActiveSipCall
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
  hasActiveSipCall: boolean;
}) {
  const [actionError, setActionError] = useState<string | null>(null);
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
          setActionError(data.error ?? "Não foi possível carregar os ramais.");
          return;
        }
        setIdentities(data.items ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setIdentities([]);
          setActionError("Não foi possível carregar os ramais.");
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

  const ownIdentity = identities.find((u) => u.id === sessionUserId) ?? null;
  const showIdentityPicker = isAdmin && status !== "registered";
  const canConnect = dialUserId != null && (hasOwnExtension || isAdmin);

  if (!open) return null;

  const online = status === "registered";
  const busy = connecting || status === "connecting" || status === "loading";
  const ramalLabel = [extension, targetUserName].filter(Boolean).join(" - ");

  function connectSelected() {
    if (dialUserId == null) {
      setActionError("Escolha um ramal para conectar.");
      return;
    }
    setActionError(null);
    onConnect(dialUserId);
  }

  return (
    <>
      <button type="button" className="api4com-webphone-backdrop" aria-label="Fechar linha telefônica" onClick={onClose} />
      <div className="api4com-webphone-dock api4com-webphone-dock--center" role="dialog" aria-label="Linha telefônica">
        <div className="api4com-webphone-dock-inner panel">
          <div className="api4com-webphone-dock-head">
            <div className="api4com-webphone-dock-title">
              <Phone size={18} aria-hidden />
              <span>Linha telefônica</span>
            </div>
            <button type="button" className="btn btn-icon-sm" onClick={onClose} aria-label="Fechar painel">
              <X size={18} />
            </button>
          </div>

          <div className="api4com-webphone-dock-status-block">
            <p className="api4com-webphone-line-status">
              <span>Status:</span>
              <span
                className={clsx(
                  "api4com-webphone-status-icon",
                  online && "api4com-webphone-status-icon--online",
                  busy && "api4com-webphone-status-icon--busy",
                  !online && !busy ? "api4com-webphone-status-icon--off" : null
                )}
                aria-hidden
              />
              <strong>{STATUS_LABEL[status]}</strong>
            </p>
            {online && ramalLabel ? (
              <p className="api4com-webphone-ramal-line">Ramal: {ramalLabel}</p>
            ) : null}
          </div>

          {showIdentityPicker ? (
            <label className="api4com-webphone-identity-field">
              <span className="api4com-webphone-identity-label">Ligar como</span>
              <select
                className="input"
                value={dialUserId != null ? String(dialUserId) : ""}
                disabled={connecting || identitiesLoading}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setSelectedUserId(Number.isFinite(next) && next > 0 ? next : null);
                  setActionError(null);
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
            </label>
          ) : null}

          {hasActiveSipCall ? (
            <div className="api4com-webphone-active-call" role="status">
              Ligação Ativa
            </div>
          ) : null}

          {statusDetail ? <p className="muted api4com-webphone-dock-detail">{statusDetail}</p> : null}
          {!online && status !== "needs_config" ? (
            <div className="api4com-webphone-dock-intro">
              <p className="api4com-webphone-dock-detail">
                {isAdmin
                  ? "Escolha o ramal e conecte para realizar chamadas."
                  : "Conecte seu ramal para realizar chamadas."}
              </p>
            </div>
          ) : null}
          {status === "needs_config" ? (
            <p className="muted api4com-webphone-dock-detail">
              Admin: domínio SIP em Integrações → API4COM. BDR: senha SIP em Meu telefone ou Usuários.
            </p>
          ) : null}

          {online ? (
            <div className="api4com-webphone-dock-actions">
              <button
                type="button"
                className="btn btn-block api4com-webphone-disconnect-btn api4com-webphone-disconnect-btn--large"
                disabled={connecting || hasActiveSipCall}
                title={hasActiveSipCall ? "Desligue a ligação antes de desconectar o ramal" : undefined}
                onClick={onDisconnect}
              >
                Desconectar
              </button>
            </div>
          ) : (
            <div className="api4com-webphone-dock-actions">
              <button
                type="button"
                className="btn btn-block api4com-webphone-connect-btn"
                disabled={connecting || !canConnect}
                onClick={connectSelected}
              >
                {connecting ? "Conectando…" : "Conectar"}
              </button>
            </div>
          )}

          {actionError ? <p className="alert alert-error api4com-webphone-test-msg">{actionError}</p> : null}
        </div>
      </div>
    </>
  );
}
