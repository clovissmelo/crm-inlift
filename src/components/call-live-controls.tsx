"use client";

import { Grid3x3, Phone, X } from "lucide-react";
import { useState } from "react";
import { useApi4comWebphone } from "@/components/api4com-webphone-provider";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

function callIsLive(status: string) {
  return status === "initiating" || status === "ringing" || status === "in_progress";
}

export function CallLiveControls({ callId, callStatus }: { callId: number; callStatus: string }) {
  const webphone = useApi4comWebphone();
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [hangingUp, setHangingUp] = useState(false);

  if (callId < 0 || !callIsLive(callStatus)) return null;

  async function hangUp() {
    if (!webphone || hangingUp) return;
    setHangingUp(true);
    try {
      await webphone.hangUpSipAndApiCall(callId);
    } finally {
      setHangingUp(false);
    }
  }

  function pressKey(digit: string) {
    setTyped((prev) => prev + digit);
    webphone?.sendDtmfDigit(digit);
  }

  return (
    <>
      <div className="call-live-controls">
        <div className="api4com-webphone-active-call call-live-controls-status" role="status">
          Ligação ativa
        </div>
        <button
          type="button"
          className="call-live-icon-btn"
          onClick={() => setKeypadOpen(true)}
          aria-label="Abrir teclado da ligação"
          title="Teclado"
        >
          <Grid3x3 size={18} aria-hidden />
        </button>
        <button
          type="button"
          className="call-live-icon-btn call-live-icon-btn--hangup"
          onClick={() => void hangUp()}
          disabled={hangingUp}
          aria-label="Desligar ligação"
          title="Desligar"
        >
          <Phone size={18} aria-hidden />
        </button>
      </div>

      {keypadOpen ? (
        <div className="call-script-keypad-overlay" role="dialog" aria-label="Teclado da ligação">
          <div className="call-script-keypad-card">
            <div className="call-script-keypad-head">
              <strong>Teclado</strong>
              <button
                type="button"
                className="btn btn-icon-sm"
                onClick={() => setKeypadOpen(false)}
                aria-label="Fechar teclado"
              >
                <X size={18} />
              </button>
            </div>
            <p className="call-script-keypad-readout" aria-live="polite">
              {typed || "Digite durante a ligação"}
            </p>
            <div className="call-script-keypad-grid">
              {KEYS.map((digit) => (
                <button key={digit} type="button" className="api4com-dial-pad-key" onClick={() => pressKey(digit)}>
                  <span className="api4com-dial-pad-key-digit">{digit}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
