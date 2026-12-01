import { jsonUnauthorized, requireApiUser } from "@/lib/auth";
import { assignClientsToC3Ia } from "@/lib/assign-clients-to-c3-ia";
import { queryAllMatchingClientIds } from "@/lib/clients-query";
import {
  clientFiltersFromOrganizacaoParams,
  organizacaoFiltersToRecord
} from "@/lib/organizacao-leads-filters";
import { getConfiguredC3BdrUserSummary } from "@/lib/integration-api/c3-bdr-user";

export async function POST(request: Request) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();

  const body = (await request.json()) as {
    product_id: number;
    client_ids?: number[];
    select_all?: boolean;
    filters?: Record<string, string>;
  };

  if (!body.product_id || !Number.isFinite(body.product_id)) {
    return Response.json({ error: "Selecione o produto da fila 3C." }, { status: 400 });
  }

  let clientIds = body.client_ids ?? [];
  if (body.select_all) {
    clientIds = await queryAllMatchingClientIds(
      clientFiltersFromOrganizacaoParams(organizacaoFiltersToRecord(body.filters ?? {}))
    );
  }

  clientIds = [...new Set(clientIds.filter((id) => Number.isInteger(id)))];
  if (!clientIds.length) {
    return Response.json({ error: "Nenhum cliente selecionado" }, { status: 400 });
  }

  try {
    const result = await assignClientsToC3Ia({
      clientIds,
      productId: body.product_id,
      actorUserId: user.id
    });
    const c3Bdr = await getConfiguredC3BdrUserSummary();

    return Response.json({
      ...result,
      product_id: body.product_id,
      c3_bdr_name: c3Bdr?.name ?? "BDR IA (3C)"
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Falha ao enviar para BDR IA";
    return Response.json({ error: message }, { status: 400 });
  }
}