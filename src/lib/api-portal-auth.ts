import type { Route } from "next";
import { redirect } from "next/navigation";
import { clearSession, getCurrentUser } from "@/lib/auth";
import { userHasConsultaApiProfile } from "@/lib/integration-api/tokens";
import type { User } from "@/lib/types";

const API_PORTAL_LOGIN = "/api-portal/login" as Route;

/** Sessão válida com perfil Consulta de API (portal api.inliftcrm.com.br). */
export async function requireApiPortalUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(API_PORTAL_LOGIN);
  const allowed = await userHasConsultaApiProfile(user.id);
  if (!allowed) {
    await clearSession();
    redirect(API_PORTAL_LOGIN);
  }
  return user;
}