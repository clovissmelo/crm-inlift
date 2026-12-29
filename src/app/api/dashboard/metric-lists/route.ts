import { jsonUnauthorized, requireApiUser } from "@/lib/auth";
import {
  dashboardMetricListFromSearchParams,
  loadDashboardMetricList
} from "@/lib/dashboard-metric-lists";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();

  try {
    const url = new URL(request.url);
    const { metric, filters } = dashboardMetricListFromSearchParams(url.searchParams);
    if (!metric) {
      return Response.json({ error: "Indicador inválido." }, { status: 400 });
    }
    const payload = await loadDashboardMetricList(metric, filters);
    return Response.json(payload);
  } catch (e) {
    console.error("[api/dashboard/metric-lists]", e);
    const message = e instanceof Error ? e.message : "Erro ao carregar a lista";
    return Response.json({ error: message }, { status: 500 });
  }
}
