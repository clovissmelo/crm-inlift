import { resolveUserFromIntegrationToken } from "@/lib/integration-api/tokens";
import type { User } from "@/lib/types";

export function parseBearerToken(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match?.[1]?.trim() ?? null;
}

export async function requireIntegrationApiUser(request: Request): Promise<User | null> {
  const token = parseBearerToken(request);
  if (!token) return null;
  return resolveUserFromIntegrationToken(token);
}

export function jsonIntegrationUnauthorized() {
  return Response.json({ error: "Token de integração inválido ou ausente." }, { status: 401 });
}