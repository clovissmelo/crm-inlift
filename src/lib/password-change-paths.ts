import type { Route } from "next";
import { get } from "@/lib/db";
import { isIntegrationOnlyUser } from "@/lib/integration-api/integration-only-user";

export const CRM_FORCE_PASSWORD_PATH = "/trocar-senha" as Route;
export const API_PORTAL_FORCE_PASSWORD_PATH = "/api-portal/trocar-senha" as Route;

export async function userMustChangePassword(userId: number): Promise<boolean> {
  const row = await get<{ must_change_password: boolean }>(
    "SELECT must_change_password FROM users WHERE id = @id",
    { id: userId }
  );
  return Boolean(row?.must_change_password);
}

/** Destino após login ou após concluir troca obrigatória. */
export async function resolveLoginRedirect(userId: number, opts?: { apiPortal?: boolean }): Promise<string> {
  if (await userMustChangePassword(userId)) {
    return opts?.apiPortal ? API_PORTAL_FORCE_PASSWORD_PATH : CRM_FORCE_PASSWORD_PATH;
  }
  if (opts?.apiPortal) return "/api-portal";
  if (await isIntegrationOnlyUser(userId)) return "/integracao-api/acesso";
  return "/dashboard";
}