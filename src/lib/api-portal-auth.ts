import type { Route } from "next";
import { redirect } from "next/navigation";
import { clearSession, getCurrentUser } from "@/lib/auth";
import { userHasConsultaApiProfile } from "@/lib/integration-api/tokens";
import { API_PORTAL_FORCE_PASSWORD_PATH } from "@/lib/password-change-paths";
import type { User } from "@/lib/types";

const API_PORTAL_LOGIN = "/api-portal/login" as Route;

async function requireApiPortalSessionInternal(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(API_PORTAL_LOGIN);
  const allowed = await userHasConsultaApiProfile(user.id);
  if (!allowed) {
    await clearSession();
    redirect(API_PORTAL_LOGIN);
  }
  return user;
}

/** Sessão no portal API (permite tela de troca obrigatória de senha). */
export async function requireApiPortalSession(): Promise<User> {
  return requireApiPortalSessionInternal();
}

/** Sessão válida com perfil Consulta de API (portal api.inliftcrm.com.br). */
export async function requireApiPortalUser(): Promise<User> {
  const user = await requireApiPortalSessionInternal();
  if (user.must_change_password) redirect(API_PORTAL_FORCE_PASSWORD_PATH);
  return user;
}