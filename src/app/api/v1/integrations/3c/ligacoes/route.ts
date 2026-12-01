import { requireIntegrationApiUser, jsonIntegrationUnauthorized } from "@/lib/integration-api/auth";
import { c3LigacaoSchema } from "@/lib/integration-api/c3-schema";
import { C3SubmitError, submitC3Ligacao } from "@/lib/integration-api/c3-submit-ligacao";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await requireIntegrationApiUser(request);
  if (!user) return jsonIntegrationUnauthorized();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = c3LigacaoSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Payload inválido." }, { status: 400 });
  }

  if (!parsed.data.product_id) {
    return Response.json({ error: "product_id é obrigatório." }, { status: 400 });
  }

  try {
    const result = await submitC3Ligacao(user, parsed.data);
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (e) {
    if (e instanceof C3SubmitError) {
      return Response.json({ error: e.message }, { status: e.status });
    }
    return Response.json({ error: e instanceof Error ? e.message : "Erro ao registrar ligação." }, { status: 400 });
  }
}