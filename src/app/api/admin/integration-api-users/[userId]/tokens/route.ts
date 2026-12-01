import { requireAdminApi } from "@/lib/admin";
import { requireApiUser, jsonUnauthorized } from "@/lib/auth";
import { createIntegrationApiToken, userHasConsultaApiProfile } from "@/lib/integration-api/tokens";
import { z } from "zod";

type Params = { params: Promise<{ userId: string }> };

const schema = z.object({ label: z.string().trim().optional() });

export async function POST(request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const denied = requireAdminApi(user);
  if (denied) return denied;

  const userId = Number((await params).userId);
  if (!Number.isFinite(userId)) {
    return Response.json({ error: "Usuário inválido." }, { status: 400 });
  }

  const allowed = await userHasConsultaApiProfile(userId);
  if (!allowed) {
    return Response.json({ error: "Usuário não possui perfil Consulta de API." }, { status: 400 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return Response.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const tokenRow = await createIntegrationApiToken({
    userId,
    label: parsed.data.label ?? "Novo token",
    createdByUserId: user.id
  });

  return Response.json(
    {
      token: tokenRow.token,
      token_id: tokenRow.id,
      token_prefix: tokenRow.prefix,
      warning: "O token pode ser consultado depois em «Ver token» ou em /integracao-api/acesso."
    },
    { status: 201 }
  );
}