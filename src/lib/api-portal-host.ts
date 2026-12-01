const DEFAULT_API_PORTAL_HOST = "api.inliftcrm.com.br";

/** Hostname (sem porta) do portal público da API de integração. */
export function normalizeHostname(host: string | null | undefined): string {
  return (host ?? "").split(":")[0].toLowerCase();
}

export function configuredApiPortalHost(): string {
  return (process.env.API_PORTAL_HOST ?? DEFAULT_API_PORTAL_HOST).toLowerCase();
}

export function isApiPortalHost(host: string | null | undefined): boolean {
  const h = normalizeHostname(host);
  if (!h) return false;
  if (h === configuredApiPortalHost()) return true;
  if (h === "api.localhost") return true;
  return false;
}