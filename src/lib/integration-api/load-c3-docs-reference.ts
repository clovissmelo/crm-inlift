import { listProspeccaoPriorityTypes } from "@/lib/call-strategy/priorities-config";
import { all } from "@/lib/db";
import { loadC3IntegrationCatalog } from "@/lib/integration-api/c3-catalog";
import { listProducts } from "@/lib/products";

export type C3DocOption = { id: number | string; label: string; meta?: string };

export async function loadC3DocsReference() {
  const [catalog, priorities, closureReasons, productRows] = await Promise.all([
    loadC3IntegrationCatalog(),
    listProspeccaoPriorityTypes(),
    all<{ id: number; slug: string; name: string; kind: string }>(
      `
        SELECT id, slug, name, kind
        FROM closure_reason_types
        WHERE status = 'active'
        ORDER BY kind, sort_order, name
      `
    ),
    listProducts()
  ]);

  const products = productRows.filter((p) => p.status === "active");

  const technicalOptions: C3DocOption[] = catalog.call_technical_result_types.map((t) => ({
    id: t.id,
    label: t.display_name,
    meta: t.answered ? "atendida" : "não atendida"
  }));

  const contactOptions: C3DocOption[] = catalog.contact_outcome_types.map((c) => ({
    id: c.id,
    label: c.name,
    meta: c.slug
  }));

  const commercialOptions: C3DocOption[] = catalog.commercial_result_types.map((r) => ({
    id: r.id,
    label: r.name,
    meta: r.slug
  }));

  const productOptions: C3DocOption[] = products.map((p) => ({
    id: p.id,
    label: p.name
  }));

  const priorityOptions: C3DocOption[] = priorities
    .filter((p) => p.status === "active")
    .map((p) => ({
      id: p.slug,
      label: p.name,
      meta: `slug — use na query prioridade`
    }));

  const pauseReasonOptions: C3DocOption[] = closureReasons
    .filter((r) => r.kind === "pause")
    .map((r) => ({ id: r.id, label: r.name, meta: r.slug }));

  const closeReasonOptions: C3DocOption[] = closureReasons
    .filter((r) => r.kind === "close")
    .map((r) => ({ id: r.id, label: r.name, meta: r.slug }));

  const techById = new Map(catalog.call_technical_result_types.map((t) => [t.id, t.display_name]));
  const commById = new Map(catalog.commercial_result_types.map((r) => [r.id, r.name]));

  const associationRows = catalog.result_registration_associations.map((a) => ({
    id: a.id,
    technical_id: a.call_technical_result_type_id,
    commercial_id: a.commercial_result_type_id,
    technical_name: techById.get(a.call_technical_result_type_id) ?? `#${a.call_technical_result_type_id}`,
    commercial_name: commById.get(a.commercial_result_type_id) ?? `#${a.commercial_result_type_id}`
  }));

  return {
    technicalOptions,
    contactOptions,
    commercialOptions,
    productOptions,
    priorityOptions,
    pauseReasonOptions,
    closeReasonOptions,
    associationRows,
    catalogFetchedAt: new Date().toISOString()
  };
}