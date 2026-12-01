import { resolveLoginRedirect } from "@/lib/password-change-paths";

/** Destino após login no CRM (respeita troca obrigatória de senha). */
export async function postLoginPathForUser(userId: number): Promise<string> {
  return resolveLoginRedirect(userId);
}