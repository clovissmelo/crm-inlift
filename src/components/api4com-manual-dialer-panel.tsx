"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { Api4comDialPad } from "@/components/api4com-dial-pad";
import { useApi4comWebphone } from "@/components/api4com-webphone-provider";
import { apiErrorText } from "@/lib/api-error-text";
import { normalizeApi4comCalledNumber } from "@/lib/api4com/phone";

export function Api4comManualDialerPanel({
  open,
  onClose,
  sessionUserId,
  isAdmin,
  hasOwnExtension
}: {
  open: boolean;
  onClose: () => void;
  sessionUserId: number;
  isAdmin: boolean;
  hasOwnExtension: boolean;
}) {
  const webphone = useApi4comWebphone();
  const [testNumber, setTestNumber] = useState("");
  const [testDialing, setTestDialing] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [activeCallRecordId, setActiveCallRecordId] = useState<number | null>(null);
  const [hangingUp, setHangingUp] = useState(false);

  if (!open || !webphone) return null;

  const wp = webphone;
  const dialUserId = wp.registeredUserId ?? (hasOwnExtension || !isAdmin ? sessionUserId : null);
  const callActive = wp.hasActiveSipCall || activeCallRecordId != null;

  async function startTestCall() {
    const normalized = normalizeApi4comCalledNumber(testNumber.trim());
    if (!normalized) {
      setTestError("Número inválido. Use DDD + número (10 ou 11 dígitos), sem repetir o 55.");
      return;
    }
    if (dialUserId == null) {
      setTestError("Conecte um ramal antes de ligar.");
      wp.openPanel();
      return;
    }
    setTestDialing(true);
    setTestError(null);
    setActiveCallRecordId(null);
    const ready = await wp.prepareForApiDial({ userId: dialUserId, openPanel: false });
    if (!ready) {
      setTestDialing(false);
      setTestError("Conecte o ramal antes de ligar.");
      wp.openPanel();
      return;
    }
    wp.beginDialAssist();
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
      wp.endDialAssist();
    }
    setTestDialing(false);
    if (!res.ok) {
      const failBody = data as { call_record_id?: number };
      await wp.recoverFromDialFailure(failBody.call_record_id ?? activeCallRecordId);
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
      await wp.hangUpSipAndApiCall(activeCallRecordId);
      setActiveCallRecordId(null);
    } finally {
      setHangingUp(false);
      setTestDialing(false);
    }
  }

  return (
    <>
      <button type="button" className="api4com-webphone-backdrop" aria-label="Fechar discador" onClick={onClose} />
      <div className="api4com-webphone-dock api4com-webphone-dock--center" role="dialog" aria-label="Discador manual">
        <div className="api4com-webphone-dock-inner panel">
          <div className="api4com-webphone-dock-head">
            <div className="api4com-webphone-dock-title">
              <span>Discador manual</span>
            </div>
            <button type="button" className="btn btn-icon-sm" onClick={onClose} aria-label="Fechar discador">
              <X size={18} />
            </button>
          </div>
          <Api4comDialPad
            value={testNumber}
            onChange={setTestNumber}
            onDial={() => void startTestCall()}
            dialing={testDialing}
            disabled={hangingUp}
            isMuted={wp.isMicMuted}
            onToggleMute={wp.toggleMicrophoneMuted}
            showHangUp={callActive || testDialing}
            onHangUp={() => void hangUpCall()}
            hangingUp={hangingUp}
            onPadDigit={callActive ? (digit) => wp.sendDtmfDigit(digit) : undefined}
          />
          {testError ? <p className="alert alert-error api4com-webphone-test-msg">{testError}</p> : null}
        </div>
      </div>
    </>
  );
}
