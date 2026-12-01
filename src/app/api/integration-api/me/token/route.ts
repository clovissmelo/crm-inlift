import { jsonUnauthorized, requireApiUser } from "@/lib/auth";
import { revealActiveIntegrationTokenForUser, userHasConsultaApiProfile } from "@/lib/integration-api/tokens";
import { isAdmin } from "@/lib/admin";

export async function GET() {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();

  const isConsulta = await userHasConsultaApiProfile(user.id);
  if (!isConsulta && !isAdmin(user)) {
    return Response.json({ error: "Acesso restrito." }, { status: 403 });
  }

  const targetUserId = user.id;
  const revealed = await revealActiveIntegrationTokenForUser(targetUserId);

  if (revealed.reason === "legacy_no_cipher") {
    return Response.json({
      token: null,
      token_id: revealed.token_id,
      token_prefix: revealed.token_prefix,
      message: "Este token foi criado antes da consulta posterior. Peça a um administrador para gerar «Novo token»."
    });
  }
  if (!revealed.token) {
    return Response.json({
      token: null,
      message: "Nenhum token ativo. Peça a um administrador para gerar um token."
    });
  }

  return Response.json({
    token: revealed.token,
    token_id: revealed.token_id,
    token_prefix: revealed.token_prefix
  });
}