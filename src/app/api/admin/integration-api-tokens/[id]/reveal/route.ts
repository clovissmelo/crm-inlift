import { requireAdminApi } from "@/lib/admin";
import { requireApiUser, jsonUnauthorized } from "@/lib/auth";
import { revealIntegrationTokenForTokenId } from "@/lib/integration-api/tokens";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const denied = requireAdminApi(user);
  if (denied) return denied;

  const tokenId = Number((await params).id);
  if (!Number.isFinite(tokenId)) {
    return Response.json({ error: "Token inválido." }, { status: 400 });
  }

  const token = await revealIntegrationTokenForTokenId(tokenId);
  if (!token) {
    return Response.json(
      {
        error:
          "Token indisponível (revogado ou criado antes da gravação recuperável). Use «Novo token» e guarde a cópia."
      },
      { status: 404 }
    );
  }

  return Response.json({ token });
}