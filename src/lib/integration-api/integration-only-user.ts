import { userHasConsultaApiProfile } from "@/lib/integration-api/tokens";
import { all } from "@/lib/db";
import type { UserRole } from "@/lib/types";

/** Usuário criado só para token C3 — sem login no CRM pela senha. */
export async function isIntegrationOnlyUser(userId: number): Promise<boolean> {
  if (!(await userHasConsultaApiProfile(userId))) return false;

  const roles = await all<{ role: UserRole }>("SELECT role FROM user_roles WHERE user_id = @userId", { userId });
  if (roles.some((r) => r.role === "admin")) return false;

  const profiles = await all<{ slug: string }>(
    `
      SELECT ap.slug
      FROM user_access_profiles uap
      JOIN access_profiles ap ON ap.id = uap.profile_id
      WHERE uap.user_id = @userId AND ap.active = true
    `,
    { userId }
  );
  if (profiles.length === 0) return false;
  return profiles.every((p) => p.slug === "consulta_api");
}