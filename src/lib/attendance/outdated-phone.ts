/** Resultado comercial que tira o telefone discado da estratégia. */
export const OUTDATED_PHONE_SLUG = "telefone_desatualizado";

export const OUTDATED_PHONE_NAME = "Telefone desatualizado";

export function isOutdatedPhoneSlug(slug: string | null | undefined): boolean {
  return slug === OUTDATED_PHONE_SLUG;
}

export function phoneDigitsKey(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D/g, "");
}
