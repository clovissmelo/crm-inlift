export type CallOrigin = "manual" | "ia";

export const CALL_ORIGIN_VALUES: CallOrigin[] = ["manual", "ia"];

export type DashboardCallOriginFilter = "all" | CallOrigin;

export function parseDashboardCallOriginFilter(raw: string | null | undefined): DashboardCallOriginFilter {
  if (raw === "manual" || raw === "ia") return raw;
  return "all";
}

export function dashboardCallOriginLabel(value: DashboardCallOriginFilter): string {
  if (value === "manual") return "Manual";
  if (value === "ia") return "IA";
  return "Todos";
}