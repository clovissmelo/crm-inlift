import { apiErrorText, humanizeApi4comDialError } from "@/lib/api-error-text";
import { getApi4comConfig } from "@/lib/api4com/config";

export type Api4comStartCallPayload = {
  caller: string;
  called: string;
  extension: string;
  metadata: Record<string, string | number | boolean>;
};

export type Api4comStartCallResponse = {
  status?: string;
  message?: string;
  id?: string;
};

function api4comImmediateDialFailure(raw: string): boolean {
  const m = raw.toLowerCase();
  return m.includes("has been failed") || (m.includes("call from") && m.includes("failed"));
}

function throwApi4comStartCallError(raw: string): never {
  const friendly = humanizeApi4comDialError(raw);
  throw new Error(friendly !== raw ? `${friendly} Detalhe API4COM: ${raw}` : raw);
}

async function postApi4comStartCall(
  baseUrl: string,
  payload: Api4comStartCallPayload,
  apiToken: string
): Promise<Api4comStartCallResponse> {
  const res = await fetch(`${baseUrl}/api/v1/calls`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: apiToken
    },
    body: JSON.stringify(payload)
  });

  const data = (await res.json().catch(() => ({}))) as Api4comStartCallResponse & Record<string, unknown>;
  if (!res.ok) {
    throwApi4comStartCallError(apiErrorText(data, `API4COM respondeu ${res.status}`));
  }
  if (!data.id) {
    throw new Error(data.message || "API4COM não retornou o ID da chamada.");
  }
  return data;
}

export async function api4comStartCall(
  payload: Api4comStartCallPayload,
  apiToken: string
): Promise<Api4comStartCallResponse> {
  const cfg = await getApi4comConfig();
  if (!apiToken) {
    throw new Error(
      "Token API4COM ausente. No modo por BDR, cadastre em Meu perfil; no modo global, peça ao admin em Admin → API4COM."
    );
  }

  try {
    return await postApi4comStartCall(cfg.baseUrl, payload, apiToken);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const detailMatch = msg.match(/Detalhe API4COM: (.+)$/s);
    const apiRaw = detailMatch?.[1]?.trim() ?? msg;
    if (!api4comImmediateDialFailure(apiRaw)) throw err;
    await new Promise((r) => setTimeout(r, 2000));
    return await postApi4comStartCall(cfg.baseUrl, payload, apiToken);
  }
}

export type Api4comListedCall = {
  id?: string;
  started_at?: string;
  ended_at?: string;
  answered_at?: string;
  answeredAt?: string;
  from?: string;
  to?: string;
  duration?: number;
  hangup_cause?: string;
  record_url?: string;
  metadata?: Record<string, unknown>;
};

function listedCallRows(body: unknown): Api4comListedCall[] {
  if (Array.isArray(body)) return body as Api4comListedCall[];
  if (body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data)) {
    return (body as { data: Api4comListedCall[] }).data;
  }
  return [];
}

function callRecordIdFromMetadata(metadata: Record<string, unknown> | undefined): string | null {
  if (!metadata) return null;
  const direct = metadata.call_record_id;
  if (direct != null && String(direct).trim()) return String(direct);
  const nested = metadata.metadata;
  if (nested && typeof nested === "object") {
    const inner = (nested as Record<string, unknown>).call_record_id;
    if (inner != null && String(inner).trim()) return String(inner);
  }
  return null;
}

function listedCallMatches(row: Api4comListedCall, apiCallId: string, callRecordId?: number): boolean {
  if (row.id && row.id === apiCallId) return true;
  if (callRecordId == null) return false;
  return callRecordIdFromMetadata(row.metadata) === String(callRecordId);
}

async function api4comListCalls(apiToken: string, filter: Record<string, unknown>): Promise<Api4comListedCall[]> {
  const cfg = await getApi4comConfig();
  const encoded = encodeURIComponent(JSON.stringify(filter));
  const res = await fetch(`${cfg.baseUrl}/api/v1/calls?page=1&filter=${encoded}`, {
    headers: { Authorization: apiToken, Accept: "application/json" },
    signal: AbortSignal.timeout(4_000)
  });
  if (!res.ok) return [];
  return listedCallRows(await res.json().catch(() => null));
}

/** Localiza a chamada pelo id da API4COM ou pelo call_record_id do CRM. Nunca devolve outra ligação. */
export async function api4comFindCall(
  apiCallId: string,
  apiToken: string,
  callRecordId?: number
): Promise<Api4comListedCall | null> {
  const attempts: Array<Record<string, unknown>> = [
    { where: { id: apiCallId }, limit: 5 },
    { limit: 100 }
  ];
  if (callRecordId != null) {
    attempts.splice(1, 0, { where: { metadata: { call_record_id: String(callRecordId) } }, limit: 5 });
  }
  for (const filter of attempts) {
    const rows = await api4comListCalls(apiToken, filter);
    const match = rows.find((row) => listedCallMatches(row, apiCallId, callRecordId));
    if (match) return match;
  }
  return null;
}

export async function api4comHangupCall(apiCallId: string, apiToken: string): Promise<void> {
  const cfg = await getApi4comConfig();
  const res = await fetch(`${cfg.baseUrl}/api/v1/calls/${encodeURIComponent(apiCallId)}/hangup`, {
    method: "POST",
    headers: { Authorization: apiToken }
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(apiErrorText(data, `API4COM hangup respondeu ${res.status}`));
  }
}

export async function api4comRegisterWebhookIntegration(webhookUrl: string) {
  const cfg = await getApi4comConfig();
  if (!cfg.apiToken) {
    throw new Error("Token API4COM ausente.");
  }

  const payload = {
    gateway: cfg.gateway,
    webhook: true,
    webhookConstraint: {
      metadata: {
        gateway: cfg.gateway
      }
    },
    metadata: {
      webhookUrl,
      webhookVersion: "1.8",
      webhookTypes: ["channel-hangup", "channel-answer"]
    }
  };

  const res = await fetch(`${cfg.baseUrl}/api/v1/integrations`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: cfg.apiToken
    },
    body: JSON.stringify(payload)
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(apiErrorText(data, `Falha ao registrar webhook (${res.status})`));
  }
  return data;
}
