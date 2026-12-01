/** Formata saldo API4COM para exibição (sem dependências de servidor). */
export function formatApi4comCreditBalanceDisplay(balance: string): string {
  const normalized = balance.replace(/\s/g, "").replace(",", ".");
  const n = Number(normalized);
  if (Number.isFinite(n)) {
    return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
  if (balance.includes("R$")) return balance;
  return `R$ ${balance}`;
}