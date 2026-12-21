import { fetchApi4comCreditBalance } from "@/lib/api4com/credit-balance";
import { resolveApi4comApiTokenForUser, resolveApi4comTokenForAdminApiOperations } from "@/lib/api4com/user-token";
import { getApi4comConfig } from "@/lib/api4com/config";
import { jsonUnauthorized, requireApiUser } from "@/lib/auth";

export async function GET() {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  if (!user.roles.includes("bdr") && !user.roles.includes("admin")) {
    return Response.json({ error: "Disponível para perfis com telefonia." }, { status: 403 });
  }

  // Admin: saldo da conta da integração (token global / operações admin).
  // BDR: saldo do próprio token (modo por BDR) ou do token global.
  let token: string | null = null;
  if (user.roles.includes("admin")) {
    const cfg = await getApi4comConfig();
    token = cfg.apiToken?.trim() || (await resolveApi4comTokenForAdminApiOperations(user.id));
  } else {
    token = await resolveApi4comApiTokenForUser(user.id);
  }
  if (!token) {
    return Response.json({ ok: false, balance: null, message: null }, { status: 200 });
  }

  const result = await fetchApi4comCreditBalance(token);
  return Response.json(result);
}
