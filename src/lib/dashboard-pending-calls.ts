import { WARM_SCREEN_PURPOSE } from "@/lib/warm-screen/constants";
import type { DashboardStatsFilters } from "@/lib/dashboard-stats-types";
import { all, get } from "@/lib/db";
import { buildDashboardFilters } from "@/lib/dashboard-filter-sql";

const WARM_SCREEN_EXCLUDE = `
  AND NOT (
    COALESCE(c.metadata_json::jsonb ->> 'purpose', '') = @warmScreenPurpose
    OR COALESCE(c.metadata_json::jsonb -> 'metadata' ->> 'purpose', '') = @warmScreenPurpose
    OR EXISTS (
      SELECT 1 FROM warm_screen_execution_items wi
      WHERE wi.api4com_call_row_id = c.id
    )
  )
`;

export type DashboardPendingCallRow = {
  id: number;
  occurred_at: string | Date;
  client_id: number;
  company_name: string;
  city: string | null;
  uf: string | null;
  bdr_name: string | null;
  product_name: string | null;
  lead_qualification: string | null;
};

function pendingCallFilter(input: DashboardStatsFilters = {}) {
  const built = buildDashboardFilters(input);
  let where = `
    c.client_id IS NOT NULL
    AND c.approach_id IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM approaches saved
      WHERE saved.api4com_call_row_id = c.id
    )
    AND c.ended_at IS NOT NULL
    AND c.status NOT IN ('initiating', 'ringing', 'in_progress')
    ${WARM_SCREEN_EXCLUDE}
  `;
  if (built.productId) where += " AND c.product_id = @productId";
  if (built.bdrUserId) where += " AND cl.bdr_user_id = @bdrUserId";
  if (built.params.leadQualification) where += " AND cl.lead_qualification = @leadQualification";
  if (built.params.from) where += " AND c.ended_at >= @from";
  if (built.params.to) where += " AND c.ended_at <= @to";
  if ((input.call_origin ?? "all") === "ia") where += " AND false";
  return {
    where,
    params: { ...built.params, warmScreenPurpose: WARM_SCREEN_PURPOSE }
  };
}

export async function countDashboardPendingCalls(input: DashboardStatsFilters = {}): Promise<number> {
  const { where, params } = pendingCallFilter(input);
  const row = await get<{ count: string }>(
    `
    SELECT COUNT(*)::text AS count
    FROM api4com_calls c
    JOIN clients cl ON cl.id = c.client_id
    WHERE ${where}
    `,
    params
  );
  return Number(row?.count ?? 0);
}

export async function countDashboardUniqueClientsIncludingPending(
  approachFilter: string,
  input: DashboardStatsFilters = {}
): Promise<number> {
  const { where, params } = pendingCallFilter(input);
  const row = await get<{ count: string }>(
    `
    SELECT COUNT(*)::text AS count FROM (
      SELECT a.client_id
      FROM approaches a
      JOIN clients cl ON cl.id = a.client_id
      WHERE ${approachFilter.replaceAll("c.", "cl.")}
      UNION
      SELECT c.client_id
      FROM api4com_calls c
      JOIN clients cl ON cl.id = c.client_id
      WHERE ${where}
    ) clients_tried
    `,
    params
  );
  return Number(row?.count ?? 0);
}

export async function loadDashboardPendingCalls(
  input: DashboardStatsFilters = {},
  limit = 300
): Promise<DashboardPendingCallRow[]> {
  const { where, params } = pendingCallFilter(input);
  return all<DashboardPendingCallRow>(
    `
    SELECT
      c.id,
      COALESCE(c.ended_at, c.started_at, c.created_at) AS occurred_at,
      c.client_id,
      COALESCE(cl.trade_name, cl.legal_name, 'Cliente') AS company_name,
      cl.city,
      cl.uf,
      COALESCE(u.name, bdr.name) AS bdr_name,
      p.name AS product_name,
      cl.lead_qualification
    FROM api4com_calls c
    JOIN clients cl ON cl.id = c.client_id
    LEFT JOIN users u ON u.id = c.user_id
    LEFT JOIN users bdr ON bdr.id = cl.bdr_user_id
    LEFT JOIN products p ON p.id = c.product_id
    WHERE ${where}
    ORDER BY COALESCE(c.ended_at, c.started_at, c.created_at) DESC, c.id DESC
    LIMIT ${limit}
    `,
    params
  );
}
