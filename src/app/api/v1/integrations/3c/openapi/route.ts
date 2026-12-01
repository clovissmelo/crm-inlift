import { build3cOpenApiDocument, publicApiBaseUrl } from "@/lib/integration-api/openapi";

export const dynamic = "force-dynamic";

/** OpenAPI 3 — público (sem token). */
export async function GET() {
  const doc = build3cOpenApiDocument(publicApiBaseUrl());
  return Response.json(doc, {
    headers: {
      "Cache-Control": "public, max-age=300"
    }
  });
}