/** Causas/provedor que NÃO são falha técnica (desligamento normal / cancelamento). */
const NON_TECHNICAL_HANGUP =
  /\bNORMAL_CLEARING\b|\bNORMAL_UNSPECIFIED\b|\bORIGINATOR_CANCEL\b|\bCALL_REJECTED\b|\bLOSE_RACE\b|\bREQUEST_TERMINATED\b|Encerrada pelo usu[aá]rio|desligad[oa] pelo/i;

const TECHNICAL_PATTERNS =
  /API4COM|api4com|token|ramal|user not registered|Detalhe API4COM|USER_NOT_REGISTERED|NUMBER_CHANGED|UNALLOCATED|INVALID_NUMBER|NO_ROUTE|DESTINATION_OUT_OF_ORDER|GATEWAY|MEDIA_TIMEOUT|INCOMPATIBLE_DESTINATION/i;

export function isTechnicalFailureLog(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (NON_TECHNICAL_HANGUP.test(t)) return false;
  if (t.length > 96 && /API4COM|Detalhe API4COM|token|ramal/i.test(t)) return true;
  return TECHNICAL_PATTERNS.test(t);
}

/** Texto curto na ficha; detalhe completo no hover (`title`). */
export function compactTechnicalFailureLabel(text: string): { display: string; fullTitle: string | null } {
  const trimmed = text.trim();
  if (!trimmed) return { display: "—", fullTitle: null };
  if (!isTechnicalFailureLog(trimmed)) return { display: trimmed, fullTitle: null };
  return { display: "Falha técnica", fullTitle: trimmed };
}
