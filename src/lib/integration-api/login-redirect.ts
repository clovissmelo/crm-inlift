import { isIntegrationOnlyUser } from "@/lib/integration-api/integration-only-user";

/** Destino após login para usuário só de integração API. */
export async function postLoginPathForUser(userId: number): Promise<string> {
  if (await isIntegrationOnlyUser(userId)) return "/integracao-api/acesso";
  return "/dashboard";
}