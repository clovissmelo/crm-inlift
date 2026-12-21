/** Converte texto de saldo API4COM (BR ou número) em valor. */
export function parseApi4comCreditBalanceNumber(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;

  const moneyMatch =
    text.match(/-?\s*R\$\s*([\d.]+,\d{2}|\d+(?:,\d{1,2})?)/i) ??
    text.match(/(-?\d{1,3}(?:\.\d{3})*,\d{2})/) ??
    text.match(/(-?\d+[.,]\d+)/) ??
    text.match(/(-?\d+)/);
  let token = (moneyMatch?.[1] ?? moneyMatch?.[0] ?? text).trim();
  token = token.replace(/[^\d,.-]/g, "");
  if (!token || token === "-" || token === "." || token === ",") return null;

  let normalized = token;
  if (normalized.includes(",")) {
    // 1.234,56 → 1234.56
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  }

  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/** Formata saldo API4COM para exibição (sem dependências de servidor). */
export function formatApi4comCreditBalanceDisplay(balance: string): string {
  const n = parseApi4comCreditBalanceNumber(balance);
  if (n != null) {
    return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
  const trimmed = balance.trim();
  if (/R\$/i.test(trimmed)) return trimmed;
  return `R$ ${trimmed}`;
}
