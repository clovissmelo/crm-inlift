import { buildClientDialStrategySummary } from "@/lib/call-strategy/eligible-phones";
import { requireIntegrationApiUser, jsonIntegrationUnauthorized } from "@/lib/integration-api/auth";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const user = await requireIntegrationApiUser(request);
  if (!user) return jsonIntegrationUnauthorized();

  const clientId = Number((await params).id);
  if (!Number.isFinite(clientId)) {
    return Response.json({ error: "ID de cliente inválido." }, { status: 400 });
  }

  const summary = await buildClientDialStrategySummary({ clientId });

  return Response.json(summary);
}