/** Sinais da telefonia que provam atendimento. Duração de parede (inclui o tempo chamando) não entra aqui. */

const UNANSWERED_HANGUP_CAUSES = [
  "NO_ANSWER",
  "NOANSWER",
  "USER_BUSY",
  "ORIGINATOR_CANCEL",
  "ALLOTTED_TIMEOUT",
  "UNALLOCATED_NUMBER",
  "NO_USER_RESPONSE"
];

export function normalizeHangupCause(raw: string | null | undefined): string {
  if (!raw?.trim()) return "";
  return raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
}

export function hangupCauseMeansUnanswered(cause: string | null | undefined): boolean {
  const text = normalizeHangupCause(cause);
  if (!text) return false;
  return UNANSWERED_HANGUP_CAUSES.some((item) => text.includes(item));
}

export function conversationDurationSeconds(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

/**
 * Atendimento no desligamento.
 * `conversationDuration` é a duração da conversa informada pela operadora.
 * Duração zero, ou causa explícita de não atendimento, desfaz um answered_at falso.
 */
export function resolveHangupAnswer(input: {
  storedAnsweredAt: string | null;
  payloadAnsweredAt: string | null;
  conversationDuration: number | null;
  callStatus: string | null;
  startedAt: string | null;
  nowIso: string;
  hangupCause?: string | null;
}): { answeredAt: string | null; clearAnswered: boolean } {
  if (input.conversationDuration === 0 || hangupCauseMeansUnanswered(input.hangupCause)) {
    return { answeredAt: null, clearAnswered: true };
  }

  const proven =
    Boolean(input.storedAnsweredAt?.trim()) ||
    Boolean(input.payloadAnsweredAt?.trim()) ||
    (input.conversationDuration != null && input.conversationDuration > 0) ||
    input.callStatus === "in_progress";

  if (!proven) return { answeredAt: null, clearAnswered: false };

  return {
    answeredAt:
      input.storedAnsweredAt?.trim() ||
      input.payloadAnsweredAt?.trim() ||
      input.startedAt?.trim() ||
      input.nowIso,
    clearAnswered: false
  };
}

/** Chamada já encerrada na operadora: duração de conversa > 0 prova atendimento. */
export function listedCallWasAnswered(input: {
  endedAt?: string | null;
  duration?: unknown;
  hangupCause?: string | null;
  answeredAt?: string | null;
}): boolean {
  if (input.answeredAt?.trim()) return true;
  if (!input.endedAt?.trim()) return false;
  if (hangupCauseMeansUnanswered(input.hangupCause)) return false;
  const duration = conversationDurationSeconds(input.duration);
  return duration != null && duration > 0;
}
