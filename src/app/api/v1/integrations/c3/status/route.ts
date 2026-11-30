import { requireIntegrationApiUser, jsonIntegrationUnauthorized } from "@/lib/integration-api/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireIntegrationApiUser(request);
  if (!user) return jsonIntegrationUnauthorized();
  return Response.json({
    ok: true,
    api_version: "v1",
    integration: "c3",
    user: { id: user.id, name: user.name, email: user.email }
  });
}