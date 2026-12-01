import { requireIntegrationApiUser, jsonIntegrationUnauthorized } from "@/lib/integration-api/auth";
import { loadC3IntegrationCatalog } from "@/lib/integration-api/c3-catalog";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireIntegrationApiUser(request);
  if (!user) return jsonIntegrationUnauthorized();
  const catalog = await loadC3IntegrationCatalog();
  return Response.json(catalog);
}