import { getApi4comConfig } from "@/lib/api4com/config";
import { parseApi4comCreditBalanceNumber } from "@/lib/api4com/credit-balance-format";

export type Api4comCreditBalanceResult = {
  ok: boolean;
  balance: string | null;
  message: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function balanceCandidates(data: Record<string, unknown>): unknown[] {
  const nested = asRecord(data.data);
  return [
    data.balance,
    data.credit_balance,
    data.credits,
    data.amount,
    nested?.balance,
    nested?.credit_balance,
    nested?.credits,
    nested?.amount,
    data.message
  ];
}

function parseBalanceField(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw.toFixed(2).replace(".", ",");
  }
  if (typeof raw === "boolean") return null;
  const s = String(raw).trim();
  if (!s) return null;
  const n = parseApi4comCreditBalanceNumber(s);
  if (n == null) return null;
  return n.toFixed(2).replace(".", ",");
}

function pickBalance(data: Record<string, unknown>): string | null {
  const message = data.message != null ? String(data.message).trim() : "";
  const fromMessage = message ? parseBalanceField(message) : null;

  for (const candidate of balanceCandidates(data)) {
    if (candidate === data.message) continue;
    const parsed = parseBalanceField(candidate);
    if (!parsed) continue;
    const n = parseApi4comCreditBalanceNumber(parsed);
    // A API às vezes devolve -1 no campo balance; a mensagem traz o valor real.
    if (n === -1) {
      if (fromMessage) {
        const msgN = parseApi4comCreditBalanceNumber(fromMessage);
        if (msgN != null && msgN !== -1) return fromMessage;
      }
      continue;
    }
    return parsed;
  }

  return fromMessage && parseApi4comCreditBalanceNumber(fromMessage) !== -1 ? fromMessage : null;
}

/** GET /api/v1/credits/balance — saldo de créditos da conta do token. */
export async function fetchApi4comCreditBalance(apiToken: string): Promise<Api4comCreditBalanceResult> {
  const cfg = await getApi4comConfig();
  const res = await fetch(`${cfg.baseUrl}/api/v1/credits/balance`, {
    headers: { Authorization: apiToken, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000)
  });
  const data = asRecord(await res.json().catch(() => null)) ?? {};
  if (!res.ok) {
    return { ok: false, balance: null, message: null };
  }
  const balance = pickBalance(data);
  const message = data.message != null ? String(data.message).trim() : null;
  return { ok: Boolean(balance), balance, message };
}
