/**
 * Piloto 3C — monta payload de POST /ligacoes a partir do catálogo + 1º lead da fila.
 *
 *   set C3_API_TOKEN=...
 *   set C3_BASE_URL=https://crm-inlift.vercel.app
 *   set C3_PRODUCT_ID=1
 *   node scripts/c3-api-pilot-ligacao.mjs              (só imprime JSON)
 *   set C3_PILOT_EXECUTE=1 && node scripts/c3-api-pilot-ligacao.mjs   (envia POST)
 */

const base = (process.env.C3_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const token = process.env.C3_API_TOKEN?.trim();
const productId = process.env.C3_PRODUCT_ID ?? "1";
const execute = process.env.C3_PILOT_EXECUTE === "1";

if (!token) {
  console.error("Defina C3_API_TOKEN.");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${token}`,
  Accept: "application/json",
  "Content-Type": "application/json"
};

async function get(path) {
  const res = await fetch(`${base}${path}`, { headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

function pickSemContatoAssociation(catalog) {
  const tech = catalog.call_technical_result_types.find((t) => t.slug === "no_answer") ??
    catalog.call_technical_result_types[0];
  const contact = catalog.contact_outcome_types.find((c) => c.slug === "nenhum_contato") ??
    catalog.contact_outcome_types[0];
  const commercial = catalog.commercial_result_types.find((r) => r.slug === "sem_contato") ??
    catalog.commercial_result_types[0];
  if (!tech || !contact || !commercial) {
    throw new Error("Catálogo incompleto (técnico/contato/comercial).");
  }
  const assoc = catalog.result_registration_associations.find(
    (a) =>
      a.call_technical_result_type_id === tech.id && a.commercial_result_type_id === commercial.id
  );
  if (!assoc) {
    console.warn("Associação técnico×comercial não encontrada; mesmo assim tentando IDs do catálogo.");
  }
  return { tech, contact, commercial };
}

async function main() {
  const catalog = await get("/api/v1/integrations/3c/catalogos");
  const queue = await get(`/api/v1/integrations/3c/fila-prospeccao?product_id=${productId}&limit=1`);
  const lead = queue.items?.[0];
  if (!lead) {
    console.error("Fila vazia para product_id=" + productId);
    process.exit(1);
  }

  const ctx = await get(`/api/v1/integrations/3c/clientes/${lead.id}/contexto-discagem`);
  const phone = ctx.suggested ?? ctx.phones?.find((p) => p.eligible_now) ?? ctx.phones?.[0];

  const { tech, contact, commercial } = pickSemContatoAssociation(catalog);
  const externalId = `c3-pilot-${Date.now()}`;

  const payload = {
    external_call_id: externalId,
    client_id: lead.id,
    product_id: Number(productId),
    contact_id: lead.primary_contact_id ?? undefined,
    client_phone_id: phone?.client_phone_id ?? undefined,
    channel: "call",
    occurred_at: new Date().toISOString(),
    call_technical_result_type_id: tech.id,
    contact_outcome_type_id: contact.id,
    result_type_id: commercial.id,
    duration_seconds: 0,
    summary: "Piloto automatizado — ajuste antes de produção.",
    phone_dialed: phone?.phone ?? undefined,
    next_action: { type: "none" }
  };

  console.log(JSON.stringify(payload, null, 2));

  if (!execute) {
    console.error("\n(Dry-run) Para enviar: C3_PILOT_EXECUTE=1 node scripts/c3-api-pilot-ligacao.mjs");
    return;
  }

  const res = await fetch(`${base}/api/v1/integrations/3c/ligacoes`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload)
  });
  const out = await res.json().catch(() => ({}));
  console.log("POST → HTTP", res.status, out);
  if (!res.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});