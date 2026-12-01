import {
  C3_FILA_QUERY_FIELDS,
  C3_LIGACAO_FIELDS,
  C3_NEXT_ACTION_FIELDS
} from "@/lib/integration-api/c3-api-field-glossary";
import type { loadC3DocsReference } from "@/lib/integration-api/load-c3-docs-reference";
import type { ApiDocsFieldEntry } from "@/components/api-docs-field-tip";

type Ref = Awaited<ReturnType<typeof loadC3DocsReference>>;

export function buildC3FilaFields(ref: Ref): ApiDocsFieldEntry[] {
  return C3_FILA_QUERY_FIELDS.map((f) => {
    if (f.name === "product_id") return { ...f, options: ref.productOptions };
    if (f.name === "prioridade") return { ...f, options: ref.priorityOptions };
    return f;
  });
}

export function buildC3LigacaoFields(ref: Ref): ApiDocsFieldEntry[] {
  return C3_LIGACAO_FIELDS.map((f) => {
    if (f.name === "product_id") return { ...f, options: ref.productOptions };
    if (f.name === "call_technical_result_type_id") return { ...f, options: ref.technicalOptions };
    if (f.name === "contact_outcome_type_id") return { ...f, options: ref.contactOptions };
    if (f.name === "result_type_id") return { ...f, options: ref.commercialOptions };
    return f;
  });
}

export function buildC3NextActionFields(ref: Ref): ApiDocsFieldEntry[] {
  const base: ApiDocsFieldEntry[] = [...C3_NEXT_ACTION_FIELDS];
  base.push({
    name: "reason_id (pause)",
    tip: 'Obrigatório quando type = "pause". Motivo cadastrado no CRM.',
    options: ref.pauseReasonOptions
  });
  base.push({
    name: "reason_id (close)",
    tip: 'Obrigatório quando type = "close". Motivo cadastrado no CRM.',
    options: ref.closeReasonOptions
  });
  return base;
}