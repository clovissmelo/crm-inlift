import { requireAdminApi } from "@/lib/admin";
import { requireApiUser, jsonUnauthorized } from "@/lib/auth";
import { revokeIntegrationToken } from "@/lib/integration-api/tokens";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(_request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const denied = requireAdminApi(user);
  if (denied) return denied;

  const tokenId = Number((await params).id);
  if (!Number.isFinite(tokenId)) {
    return Response.json({ error: "Token inválido." }, { status: 400 });
  }

  await revokeIntegrationToken(tokenId);
  return Response.json({ ok: true });
}