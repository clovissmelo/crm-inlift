import { requireIntegrationApiUser, jsonIntegrationUnauthorized } from "@/lib/integration-api/auth";
import { queryProspeccaoQueue } from "@/lib/prospeccao-query";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireIntegrationApiUser(request);
  if (!user) return jsonIntegrationUnauthorized();

  const url = new URL(request.url);
  const productParam = url.searchParams.get("product_id");
  if (!productParam || !Number.isFinite(Number(productParam))) {
    return Response.json({ error: "Informe product_id na query." }, { status: 400 });
  }

  const prioridadeParam = url.searchParams.get("prioridade")?.trim();

  const result = await queryProspeccaoQueue({
    city: url.searchParams.get("city") ?? undefined,
    uf: url.searchParams.get("uf") ?? undefined,
    segment: url.searchParams.get("segment") ?? undefined,
    product_id: Number(productParam),
    bdr_user_id: url.searchParams.get("bdr_user_id") ? Number(url.searchParams.get("bdr_user_id")) : undefined,
    phone_availability: (url.searchParams.get("phone_availability") ?? "") as "" | "mobile" | "landline" | "none",
    prioridade: prioridadeParam || undefined,
    search: url.searchParams.get("search") ?? undefined,
    limit: url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : 50,
    offset: url.searchParams.get("offset") ? Number(url.searchParams.get("offset")) : 0
  });

  return Response.json(result);
}