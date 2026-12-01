import { fetchApi4comCreditBalance } from "@/lib/api4com/credit-balance";
import { resolveApi4comApiTokenForUser, resolveApi4comTokenForAdminApiOperations } from "@/lib/api4com/user-token";
import { jsonUnauthorized, requireApiUser } from "@/lib/auth";

export async function GET() {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  if (!user.roles.includes("bdr") && !user.roles.includes("admin")) {
    return Response.json({ error: "Disponível para perfis com telefonia." }, { status: 403 });
  }

  let token = await resolveApi4comApiTokenForUser(user.id);
  if (!token && user.roles.includes("admin")) {
    token = await resolveApi4comTokenForAdminApiOperations(user.id);
  }
  if (!token) {
    return Response.json({ ok: false, balance: null, message: null }, { status: 200 });
  }

  const result = await fetchApi4comCreditBalance(token);
  return Response.json(result);
}
