import { TZ } from "@/lib/datetime";
import { LEAD_QUALIFICATION_LABELS, parseLeadQualification } from "@/lib/lead-qualification";

export const DASHBOARD_METRIC_KEYS = [
  "approaches",
  "unique_clients",
  "decision_makers",
  "meetings"
] as const;

export type DashboardMetricKey = (typeof DASHBOARD_METRIC_KEYS)[number];

export const DASHBOARD_METRIC_TITLES: Record<DashboardMetricKey, string> = {
  approaches: "Abordagens realizadas",
  unique_clients: "Clientes contatados",
  decision_makers: "Contato com decisores",
  meetings: "Reuniões marcadas"
};

export function parseDashboardMetricKey(raw: string | null | undefined): DashboardMetricKey | null {
  if (raw && (DASHBOARD_METRIC_KEYS as readonly string[]).includes(raw)) {
    return raw as DashboardMetricKey;
  }
  return null;
}

function spParts(iso: string, withYear: "2-digit" | "numeric") {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const fmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: withYear,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  return parts;
}

/** Data/Hora da lista: 29/12/26 10:30 (America/Sao_Paulo). */
export function formatDashboardListDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parts = spParts(iso, "2-digit");
  if (!parts) return "—";
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/** Data/hora no resultado comercial: 30/12/2026 10:00. */
export function formatDashboardResultDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = spParts(iso, "numeric");
  if (!parts) return "";
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export function formatCityUf(city: string | null | undefined, uf: string | null | undefined): string {
  const c = city?.trim() || "";
  const u = uf?.trim() || "";
  if (c && u) return `${c}/${u}`;
  return c || u || "—";
}

export function formatQualificationLabel(value: string | null | undefined): string {
  return LEAD_QUALIFICATION_LABELS[parseLeadQualification(value)];
}

export function formatCommercialResult(input: {
  commercialName: string | null | undefined;
  meetingStartsAt: string | null | undefined;
  followUpAt: string | null | undefined;
}): string {
  const base = input.commercialName?.trim() || "Sem resultado";
  if (input.meetingStartsAt) {
    const when = formatDashboardResultDateTime(input.meetingStartsAt);
    return when ? `${base} ${when}` : base;
  }
  if (input.followUpAt) {
    const when = formatDashboardResultDateTime(input.followUpAt);
    return when ? `${base} - novo contato ${when}` : base;
  }
  return base;
}

export function displayOrDash(value: string | null | undefined): string {
  const text = value?.trim();
  return text ? text : "—";
}
