import { clearSession, loginWithPassword } from "@/lib/auth";
import { resolveLoginRedirect } from "@/lib/password-change-paths";
import { userHasConsultaApiProfile } from "@/lib/integration-api/tokens";
import { loginSchema } from "@/lib/validators";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  }
  const apiPortal =
    body !== null && typeof body === "object" && "api_portal" in body && Boolean((body as { api_portal?: boolean }).api_portal);

  const result = await loginWithPassword(parsed.data.email, parsed.data.password);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: 401 });
  }

  if (apiPortal) {
    const allowed = await userHasConsultaApiProfile(result.userId);
    if (!allowed) {
      await clearSession();
      return Response.json(
        { error: "Este login é só para contas com perfil Consulta de API (integração 3C)." },
        { status: 403 }
      );
    }
    const redirectTo = await resolveLoginRedirect(result.userId, { apiPortal: true });
    return Response.json({ ok: true, redirect_to: redirectTo });
  }

  const redirectTo = await resolveLoginRedirect(result.userId);
  return Response.json({ ok: true, redirect_to: redirectTo });
}
