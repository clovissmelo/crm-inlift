import type { DashboardPeriod } from "@/lib/datetime";
import { periodToRange } from "@/lib/datetime";
import type { DashboardCallOriginFilter } from "@/lib/call-origin";

export type DashboardStatsFilters = {
  period?: DashboardPeriod;
  product_id?: string | null;
  bdr_user_id?: string | null;
  owner_user_id?: string | null;
  lead_qualification?: "cold" | "warm" | "hot" | null;
  call_origin?: DashboardCallOriginFilter;
};

export type BuiltDashboardFilters = {
  period: DashboardPeriod;
  productId: string | null;
  bdrUserId: string | null;
  ownerUserId: string | null;
  clientFilter: string;
  approachFilter: string;
  meetingFilter: string;
  dialAttemptFilter: string;
  params: Record<string, string | number>;
};

export function buildDashboardFilters(input: DashboardStatsFilters = {}): BuiltDashboardFilters {
  const period = input.period ?? "7d";
  const range = periodToRange(period);
  const productId = input.product_id?.trim() || null;
  const bdrUserId = input.bdr_user_id?.trim() || null;
  const ownerUserId = input.owner_user_id?.trim() || null;
  const leadQual = input.lead_qualification ?? null;
  const callOrigin = input.call_origin ?? "all";

  let clientFilter = "1=1";
  let approachFilter = `1=1 AND NOT EXISTS (
    SELECT 1 FROM approach_result_types discard_rt
    WHERE discard_rt.id = a.result_type_id AND discard_rt.slug = 'descartar_registro'
  )`;
  let meetingFilter = "1=1";
  let dialAttemptFilter = "p.consumes_cycle = true";
  const params: Record<string, string | number> = {};

  if (productId) {
    clientFilter +=
      " AND EXISTS (SELECT 1 FROM client_products cp WHERE cp.client_id = c.id AND cp.product_id = @productId)";
    approachFilter += " AND a.product_id = @productId";
    meetingFilter += " AND m.product_id = @productId";
    dialAttemptFilter += " AND p.product_id = @productId";
    params.productId = Number(productId);
  }
  if (bdrUserId) {
    clientFilter += " AND c.bdr_user_id = @bdrUserId";
    approachFilter += " AND c.bdr_user_id = @bdrUserId";
    meetingFilter += " AND m.bdr_user_id = @bdrUserId";
    dialAttemptFilter += " AND c.bdr_user_id = @bdrUserId";
    params.bdrUserId = Number(bdrUserId);
  }
  if (leadQual) {
    clientFilter += " AND c.lead_qualification = @leadQualification";
    // Abordagens e tentativas já fazem JOIN em clients (alias c).
    approachFilter += " AND c.lead_qualification = @leadQualification";
    meetingFilter +=
      " AND EXISTS (SELECT 1 FROM clients cq WHERE cq.id = m.client_id AND cq.lead_qualification = @leadQualification)";
    dialAttemptFilter +=
      " AND EXISTS (SELECT 1 FROM clients cq WHERE cq.id = p.client_id AND cq.lead_qualification = @leadQualification)";
    params.leadQualification = leadQual;
  }
  if (range.from) {
    approachFilter += " AND a.occurred_at >= @from";
    meetingFilter += " AND m.starts_at >= @from";
    dialAttemptFilter += " AND p.created_at >= @from";
    params.from = range.from;
  }
  if (range.to) {
    approachFilter += " AND a.occurred_at <= @to";
    meetingFilter += " AND m.starts_at <= @to";
    dialAttemptFilter += " AND p.created_at <= @to";
    params.to = range.to;
  }

  if (callOrigin === "manual") {
    approachFilter += " AND (a.channel <> 'call' OR a.call_origin = 'manual')";
    dialAttemptFilter += " AND p.call_origin = 'manual'";
  } else if (callOrigin === "ia") {
    approachFilter += " AND a.channel = 'call' AND a.call_origin = 'ia'";
    dialAttemptFilter += " AND p.call_origin = 'ia'";
  }

  return {
    period,
    productId,
    bdrUserId,
    ownerUserId,
    clientFilter,
    approachFilter,
    meetingFilter,
    dialAttemptFilter,
    params
  };
}