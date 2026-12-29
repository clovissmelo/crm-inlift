/** Sinais da telefonia que provam atendimento. Duração de parede (inclui o tempo chamando) não entra aqui. */

/** O CRM grava este texto quando encerra a ligação sem a causa da operadora. Não prova atendimento nem não atendimento. */
export const LOCAL_DIALER_HANGUP_LABEL = "Encerrada pelo usuário no discador.";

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

/** Desligamento local do discador, ainda sem confirmação da operadora. */
export function isLocalDialerHangupLabel(label: string | null | undefined): boolean {
  const text = normalizeHangupCause(label);
  if (!text) return false;
  return text.includes("ENCERRADA_PELO_USUARIO_NO_DISCADOR") || text.includes("ENCERRADA_PELO_USUÁRIO_NO_DISCADOR");
}

/**
 * A ligação foi encerrada no discador e a operadora ainda não disse se houve atendimento.
 * Duração de parede gravada nesse fechamento não entra como prova.
 */
export function callAnswerStillUnconfirmed(input: {
  answeredAt?: string | null;
  hangupCauseLabel?: string | null;
  hangupCauseCode?: string | null;
  confirmation?: string | null;
}): boolean {
  if (input.answeredAt?.trim()) return false;
  if (input.confirmation === "answered" || input.confirmation === "unanswered") return false;
  if (hangupCauseMeansUnanswered(input.hangupCauseLabel) || hangupCauseMeansUnanswered(input.hangupCauseCode)) {
    return false;
  }
  return isLocalDialerHangupLabel(input.hangupCauseLabel) || isLocalDialerHangupLabel(input.hangupCauseCode);
}

export function answerConfirmationFromMetadata(metadataJson: string | null | undefined): string | null {
  if (!metadataJson?.trim()) return null;
  try {
    const meta = JSON.parse(metadataJson) as Record<string, unknown>;
    const raw = meta.crm_answer_confirmation;
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function metadataWithAnswerConfirmation(
  metadataJson: string | null | undefined,
  confirmation: "answered" | "unanswered"
): string {
  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(metadataJson ?? "{}") as Record<string, unknown>;
  } catch {
    meta = {};
  }
  meta.crm_answer_confirmation = confirmation;
  return JSON.stringify(meta);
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
