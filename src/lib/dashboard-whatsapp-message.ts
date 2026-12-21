import type { DashboardWhatsAppReport } from "@/lib/dashboard-stats-types";
import { prepareWhatsAppMessage, WA, waBold, waBullet, waHeading, waLabel } from "@/lib/whatsapp-format";

export type DashboardWhatsAppFilterLabels = {
  bdr: string;
  product: string;
  period: string;
  all_products?: boolean;
  /** Nomes na ordem de exibição (filtro Todos). */
  product_names?: string[];
};

function fmt(n: number): string {
  return String(n);
}

function pct(num: number, den: number): string {
  if (den <= 0) return "0,0%";
  return `${((100 * num) / den).toFixed(1).replace(".", ",")}%`;
}

function waBulletWithPct(label: string, value: string, percent: string): string {
  return `• ${label}: ${waBold(value)} - ${percent}`;
}

function formatProductsLine(labels: DashboardWhatsAppFilterLabels): string {
  const names = labels.all_products
    ? (labels.product_names ?? []).map((n) => n.trim()).filter(Boolean)
    : [labels.product.trim()].filter(Boolean);
  if (names.length === 0) return waLabel(WA.package, "Produtos", "—");
  const title = names.length === 1 ? "Produto" : "Produtos";
  return `${WA.package} ${title}: ${names.map((n) => waBold(n)).join(" • ")}`;
}

export function buildDashboardWhatsAppMessage(
  report: DashboardWhatsAppReport,
  labels: DashboardWhatsAppFilterLabels
): string {
  const {
    calls_made,
    calls_answered,
    decision_maker_contacts,
    demonstrated_interest,
    meetings_scheduled
  } = report;

  const lines: string[] = [
    waHeading(WA.chart, "Fechamento Comercial"),
    waLabel(WA.calendar, "Período", labels.period),
    waLabel(WA.person, "BDR", labels.bdr),
    formatProductsLine(labels),
    "",
    waHeading(WA.phone, "Prospecção"),
    waBullet("Ligações realizadas", fmt(calls_made)),
    waBulletWithPct("Ligações atendidas", fmt(calls_answered), pct(calls_answered, calls_made)),
    waBulletWithPct(
      "Contatos com decisores",
      fmt(decision_maker_contacts),
      pct(decision_maker_contacts, calls_answered)
    ),
    "",
    waHeading(WA.target, "Resultados comerciais"),
    waBullet("Demonstraram interesse", fmt(demonstrated_interest ?? 0)),
    waBullet("Reuniões agendadas", fmt(meetings_scheduled))
  ];

  return prepareWhatsAppMessage(lines.join("\n"));
}
