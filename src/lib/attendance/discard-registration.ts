/** Resultado comercial que registra a ligação no histórico sem contar na estratégia. */
export const DISCARD_REGISTRATION_SLUG = "descartar_registro";

export const DISCARD_REGISTRATION_NAME = "Descartar registro";

export const DISCARD_REGISTRATION_ALERT =
  "Ao confirmar, esta ligação não será contabilizada na estratégia de ligações. O registro será guardado no histórico.";

export function isDiscardRegistrationSlug(slug: string | null | undefined): boolean {
  return slug === DISCARD_REGISTRATION_SLUG;
}
