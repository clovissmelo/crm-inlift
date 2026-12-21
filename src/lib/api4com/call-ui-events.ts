/** Ponte leve entre webphone (hangup/SIP) e o painel de ligação do CRM. */

type CallUiListener = (payload: { callRecordId?: number | null }) => void;

const endedListeners = new Set<CallUiListener>();

export function subscribeCrmCallEnded(listener: CallUiListener): () => void {
  endedListeners.add(listener);
  return () => {
    endedListeners.delete(listener);
  };
}

export function emitCrmCallEnded(payload?: { callRecordId?: number | null }) {
  const next = payload ?? {};
  for (const listener of endedListeners) {
    try {
      listener(next);
    } catch {
      /* ignore */
    }
  }
}
