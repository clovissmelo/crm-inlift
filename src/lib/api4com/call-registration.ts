const UNANSWERED_TECHNICAL_SLUGS = new Set(["no_answer", "busy", "invalid_number", "call_failed"]);

/** Indica se a ligação exige complemento comercial manual (atendida). */
export function callRequiresComplementRegistration(input: {
  answered_at?: string | null;
  technical_slug?: string | null;
  duration_seconds?: number | null;
}): boolean {
  const slug = input.technical_slug?.trim() || null;
  const duration = input.duration_seconds == null ? null : Number(input.duration_seconds);
  // Duração zero: ninguém atendeu, mesmo se o desligamento tiver marcado atendimento.
  if (duration === 0) return false;
  if (slug && UNANSWERED_TECHNICAL_SLUGS.has(slug)) return false;
  // Duração em curso inclui o tempo chamando: sozinha não prova atendimento.
  if (slug === "answered") return true;
  if (input.answered_at) return true;
  return false;
}

/** Atendimento já confirmado: telefonia, status em curso, ou Sim da BDR gravado em answered_at. */
export function callScriptMayAdvance(input: {
  id?: number | null;
  status?: string | null;
  answered_at?: string | null;
}): boolean {
  if ((input.id ?? 0) < 0) return true;
  if (input.answered_at?.trim()) return true;
  return input.status === "in_progress";
}

/** Exibição em “Atendeu?” — alinhada ao resultado técnico da ligação. */
export function callTelephonyWasAnswered(input: {
  answered_at?: string | null;
  technical_slug?: string | null;
  duration_seconds?: number | null;
}): boolean {
  return callRequiresComplementRegistration(input);
}

/** Rótulo amigável do resultado técnico (telefonia) na UI de registro. */
export function callTelephonyResultLabel(
  technicalSlug: string | null | undefined,
  displayName?: string | null
): string {
  const slug = technicalSlug?.trim() || null;
  if (slug === "no_answer") return "Chamou e não atendeu";
  const name = displayName?.trim();
  if (name) return name;
  if (slug === "answered") return "Atendeu";
  if (slug === "busy") return "Ocupado";
  if (slug === "invalid_number") return "Número inválido";
  if (slug === "call_failed") return "Falha na ligação";
  return "Aguardando telefonia";
}
