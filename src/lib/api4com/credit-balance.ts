import { getApi4comConfig } from "@/lib/api4com/config";

export type Api4comCreditBalanceResult = {
  ok: boolean;
  balance: string | null;
  message: string | null;
};

function parseBalanceField(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw.toFixed(2).replace(".", ",");
  }
  const s = String(raw).trim();
  return s || null;
}

/** GET /api/v1/credits/balance — saldo de créditos da conta do token. */
export async function fetchApi4comCreditBalance(apiToken: string): Promise<Api4comCreditBalanceResult> {
  const cfg = await getApi4comConfig();
  const res = await fetch(`${cfg.baseUrl}/api/v1/credits/balance`, {
    headers: { Authorization: apiToken, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000)
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    return { ok: false, balance: null, message: null };
  }
  const balance = parseBalanceField(data.balance);
  const message = data.message != null ? String(data.message).trim() : null;
  return { ok: Boolean(balance), balance, message };
}

export function formatApi4comCreditBalanceDisplay(balance: string): string {
  const normalized = balance.replace(/\s/g, "").replace(",", ".");
  const n = Number(normalized);
  if (Number.isFinite(n)) {
    return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
  if (balance.includes("R$")) return balance;
  return `R$ ${balance}`;
}
