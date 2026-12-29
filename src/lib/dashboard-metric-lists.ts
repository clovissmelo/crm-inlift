import { parseDashboardCallOriginFilter } from "@/lib/call-origin";
import { buildDashboardFilters } from "@/lib/dashboard-filter-sql";
import {
  DASHBOARD_METRIC_TITLES,
  displayOrDash,
  formatCityUf,
  formatCommercialResult,
  formatDashboardListDateTime,
  formatQualificationLabel,
  parseDashboardMetricKey,
  type DashboardMetricKey
} from "@/lib/dashboard-metric-list-format";
import type { DashboardStatsFilters } from "@/lib/dashboard-stats-types";
import { all, get } from "@/lib/db";
import { parseLeadQualification, type LeadQualification } from "@/lib/lead-qualification";
import { ensureRecentEndedCallsCounted } from "@/lib/call-strategy/record-attempt";
import {
  countDashboardPendingCalls,
  countDashboardUniqueClientsIncludingPending,
  loadDashboardPendingCalls
} from "@/lib/dashboard-pending-calls";

export const DASHBOARD_METRIC_LIST_LIMIT = 300;

export type DashboardMetricListItem = {
  id: string;
  occurred_at: string;
  occurred_at_label: string;
  client_id: number;
  company_name: string;
  city_uf: string;
  bdr_name: string;
  product_name: string;
  qualification: string;
  lead_qualification: LeadQualification;
  contact: string;
  commercial_result: string;
  approach_id: number | null;
  call_id: number | null;
  complement_pending: boolean;
};

export type DashboardMetricListPayload = {
  metric: DashboardMetricKey;
  title: string;
  count: number;
  truncated: boolean;
  items: DashboardMetricListItem[];
};

type ApproachListRow = {
  id: number;
  occurred_at: string | Date;
  client_id: number;
  company_name: string;
  city: string | null;
  uf: string | null;
  bdr_name: string | null;
  product_name: string | null;
  lead_qualification: string | null;
  contact_name: string | null;
  commercial_name: string | null;
  meeting_starts_at: string | Date | null;
  follow_up_at: string | Date | null;
  api4com_call_row_id: number | null;
  registration_status: string | null;
};

type MeetingListRow = {
  id: number;
  occurred_at: string | Date;
  client_id: number;
  company_name: string;
  city: string | null;
  uf: string | null;
  bdr_name: string | null;
  product_name: string | null;
  lead_qualification: string | null;
  contact_name: string | null;
  commercial_name: string | null;
  meeting_starts_at: string | Date | null;
  source_approach_id: number | null;
  api4com_call_row_id: number | null;
};

function iso(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  return typeof value === "string" ? value : new Date(value).toISOString();
}

const APPROACH_SELECT = `
  a.id,
  a.occurred_at,
  a.client_id,
  COALESCE(c.trade_name, c.legal_name, 'Cliente') AS company_name,
  c.city,
  c.uf,
  COALESCE(u.name, bdr.name) AS bdr_name,
  p.name AS product_name,
  c.lead_qualification,
  COALESCE(a.contact_outcome_name_snapshot, co.name, a.contacted_person_name) AS contact_name,
  COALESCE(a.commercial_result_name_snapshot, rt.name) AS commercial_name,
  mt.starts_at AS meeting_starts_at,
  fu.scheduled_at AS follow_up_at,
  COALESCE(
    a.api4com_call_row_id,
    (SELECT ac.id FROM api4com_calls ac WHERE ac.approach_id = a.id ORDER BY ac.id DESC LIMIT 1)
  ) AS api4com_call_row_id,
  a.registration_status
`;

const APPROACH_JOINS = `
  FROM approaches a
  JOIN clients c ON c.id = a.client_id
  LEFT JOIN users u ON u.id = a.user_id
  LEFT JOIN users bdr ON bdr.id = c.bdr_user_id
  LEFT JOIN products p ON p.id = a.product_id
  LEFT JOIN approach_result_types rt ON rt.id = a.result_type_id
  LEFT JOIN contact_outcome_types co ON co.id = a.contact_outcome_type_id
  LEFT JOIN LATERAL (
    SELECT m.starts_at
    FROM meetings m
    WHERE m.source_approach_id = a.id
      AND m.status <> 'cancelled'
    ORDER BY m.id DESC
    LIMIT 1
  ) mt ON true
  LEFT JOIN LATERAL (
    SELECT f.scheduled_at
    FROM follow_ups f
    WHERE f.source_approach_id = a.id
    ORDER BY f.id DESC
    LIMIT 1
  ) fu ON true
`;

function mapApproachRow(row: ApproachListRow, idPrefix: string): DashboardMetricListItem {
  const occurred = iso(row.occurred_at) ?? "";
  return {
    id: `${idPrefix}-${row.id}`,
    occurred_at: occurred,
    occurred_at_label: formatDashboardListDateTime(occurred),
    client_id: Number(row.client_id),
    company_name: row.company_name,
    city_uf: formatCityUf(row.city, row.uf),
    bdr_name: displayOrDash(row.bdr_name),
    product_name: displayOrDash(row.product_name),
    qualification: formatQualificationLabel(row.lead_qualification),
    lead_qualification: parseLeadQualification(row.lead_qualification),
    contact: displayOrDash(row.contact_name),
    commercial_result:
      (row.registration_status ?? "final") === "draft"
        ? "Complemento pendente"
        : formatCommercialResult({
            commercialName: row.commercial_name,
            meetingStartsAt: iso(row.meeting_starts_at),
            followUpAt: iso(row.follow_up_at)
          }),
    approach_id: Number(row.id),
    call_id: row.api4com_call_row_id != null ? Number(row.api4com_call_row_id) : null,
    complement_pending: (row.registration_status ?? "final") === "draft"
  };
}

function mapPendingCallRow(row: {
  id: number;
  occurred_at: string | Date;
  client_id: number;
  company_name: string;
  city: string | null;
  uf: string | null;
  bdr_name: string | null;
  product_name: string | null;
  lead_qualification: string | null;
}): DashboardMetricListItem {
  const occurred = iso(row.occurred_at) ?? "";
  return {
    id: `pending-call-${row.id}`,
    occurred_at: occurred,
    occurred_at_label: formatDashboardListDateTime(occurred),
    client_id: Number(row.client_id),
    company_name: row.company_name,
    city_uf: formatCityUf(row.city, row.uf),
    bdr_name: displayOrDash(row.bdr_name),
    product_name: displayOrDash(row.product_name),
    qualification: formatQualificationLabel(row.lead_qualification),
    lead_qualification: parseLeadQualification(row.lead_qualification),
    contact: "—",
    commercial_result: "Complemento pendente",
    approach_id: null,
    call_id: Number(row.id),
    complement_pending: true
  };
}

function mergeByOccurredAt(items: DashboardMetricListItem[]): DashboardMetricListItem[] {
  return [...items].sort((a, b) => {
    const byTime = b.occurred_at.localeCompare(a.occurred_at);
    if (byTime !== 0) return byTime;
    return b.id.localeCompare(a.id);
  });
}

async function countApproaches(
  approachFilter: string,
  extraWhere: string,
  params: Record<string, string | number>
) {
  const row = await get<{ count: string }>(
    `
    SELECT COUNT(*)::text AS count
    FROM approaches a
    JOIN clients c ON c.id = a.client_id
    WHERE ${approachFilter}${extraWhere}
    `,
    params
  );
  return Number(row?.count ?? 0);
}

/** Rascunhos + ligações sem complemento. Ignora o período; demais filtros do dashboard continuam valendo. */
export async function countDashboardPendingComplements(input: DashboardStatsFilters = {}): Promise<number> {
  const filters = { ...input, period: "all" as const };
  const { approachFilter, params } = buildDashboardFilters(filters);
  const draftCount = await countApproaches(approachFilter, " AND a.registration_status = 'draft'", params);
  const pendingCallCount = await countDashboardPendingCalls(filters);
  return draftCount + pendingCallCount;
}

async function loadApproachItems(
  approachFilter: string,
  extraWhere: string,
  params: Record<string, string | number>,
  idPrefix: string
): Promise<DashboardMetricListItem[]> {
  const rows = await all<ApproachListRow>(
    `
    SELECT ${APPROACH_SELECT}
    ${APPROACH_JOINS}
    WHERE ${approachFilter}${extraWhere}
    ORDER BY a.occurred_at DESC, a.id DESC
    LIMIT ${DASHBOARD_METRIC_LIST_LIMIT}
    `,
    params
  );
  return rows.map((row) => mapApproachRow(row, idPrefix));
}

async function loadUniqueClientItems(
  approachFilter: string,
  params: Record<string, string | number>
): Promise<{ count: number; items: DashboardMetricListItem[] }> {
  const countRow = await get<{ count: string }>(
    `
    SELECT COUNT(DISTINCT a.client_id)::text AS count
    FROM approaches a
    JOIN clients c ON c.id = a.client_id
    WHERE ${approachFilter}
    `,
    params
  );
  const rows = await all<ApproachListRow>(
    `
    SELECT * FROM (
      SELECT DISTINCT ON (a.client_id)
        ${APPROACH_SELECT}
      ${APPROACH_JOINS}
      WHERE ${approachFilter}
      ORDER BY a.client_id, a.occurred_at DESC, a.id DESC
    ) latest
    ORDER BY latest.occurred_at DESC, latest.id DESC
    LIMIT ${DASHBOARD_METRIC_LIST_LIMIT}
    `,
    params
  );
  return {
    count: Number(countRow?.count ?? 0),
    items: rows.map((row) => mapApproachRow(row, "client"))
  };
}

async function loadMeetingItems(
  meetingFilter: string,
  params: Record<string, string | number>
): Promise<{ count: number; items: DashboardMetricListItem[] }> {
  const countRow = await get<{ count: string }>(
    `
    SELECT COUNT(*)::text AS count
    FROM meetings m
    WHERE ${meetingFilter} AND m.status IN ('scheduled', 'confirmed')
    `,
    params
  );

  const rows = await all<MeetingListRow>(
    `
    SELECT
      m.id,
      COALESCE(a.occurred_at, m.created_at) AS occurred_at,
      m.client_id,
      COALESCE(c.trade_name, c.legal_name, 'Cliente') AS company_name,
      c.city,
      c.uf,
      COALESCE(bdr.name, u.name) AS bdr_name,
      COALESCE(p.name, ap.name) AS product_name,
      c.lead_qualification,
      COALESCE(a.contact_outcome_name_snapshot, co.name, a.contacted_person_name) AS contact_name,
      COALESCE(a.commercial_result_name_snapshot, rt.name, 'Reunião agendada') AS commercial_name,
      m.starts_at AS meeting_starts_at,
      m.source_approach_id,
      COALESCE(
        a.api4com_call_row_id,
        (SELECT ac.id FROM api4com_calls ac WHERE ac.approach_id = a.id ORDER BY ac.id DESC LIMIT 1)
      ) AS api4com_call_row_id
    FROM meetings m
    JOIN clients c ON c.id = m.client_id
    LEFT JOIN approaches a ON a.id = m.source_approach_id
    LEFT JOIN users bdr ON bdr.id = m.bdr_user_id
    LEFT JOIN users u ON u.id = a.user_id
    LEFT JOIN products p ON p.id = m.product_id
    LEFT JOIN products ap ON ap.id = a.product_id
    LEFT JOIN approach_result_types rt ON rt.id = a.result_type_id
    LEFT JOIN contact_outcome_types co ON co.id = a.contact_outcome_type_id
    WHERE ${meetingFilter} AND m.status IN ('scheduled', 'confirmed')
    ORDER BY COALESCE(a.occurred_at, m.created_at) DESC, m.id DESC
    LIMIT ${DASHBOARD_METRIC_LIST_LIMIT}
    `,
    params
  );

  return {
    count: Number(countRow?.count ?? 0),
    items: rows.map((row) => {
      const occurred = iso(row.occurred_at) ?? "";
      return {
        id: `meeting-${row.id}`,
        occurred_at: occurred,
        occurred_at_label: formatDashboardListDateTime(occurred),
        client_id: Number(row.client_id),
        company_name: row.company_name,
        city_uf: formatCityUf(row.city, row.uf),
        bdr_name: displayOrDash(row.bdr_name),
        product_name: displayOrDash(row.product_name),
        qualification: formatQualificationLabel(row.lead_qualification),
        lead_qualification: parseLeadQualification(row.lead_qualification),
        contact: displayOrDash(row.contact_name),
        commercial_result: formatCommercialResult({
          commercialName: row.commercial_name,
          meetingStartsAt: iso(row.meeting_starts_at),
          followUpAt: null
        }),
        approach_id: row.source_approach_id != null ? Number(row.source_approach_id) : null,
        call_id: row.api4com_call_row_id != null ? Number(row.api4com_call_row_id) : null,
        complement_pending: false
      };
    })
  };
}

export async function loadDashboardMetricList(
  metric: DashboardMetricKey,
  input: DashboardStatsFilters = {}
): Promise<DashboardMetricListPayload> {
  try {
    await ensureRecentEndedCallsCounted();
  } catch {
    /* a lista continua mesmo se a recuperação de tentativas falhar */
  }

  const { approachFilter, meetingFilter, params } = buildDashboardFilters(input);
  const title = DASHBOARD_METRIC_TITLES[metric];

  if (metric === "unique_clients") {
    const { items } = await loadUniqueClientItems(approachFilter, params);
    const count = await countDashboardUniqueClientsIncludingPending(approachFilter, input);
    const pendingRows = (await loadDashboardPendingCalls(input, DASHBOARD_METRIC_LIST_LIMIT)).filter(
      (row) => !items.some((item) => item.client_id === Number(row.client_id))
    );
    const merged = mergeByOccurredAt([...items, ...pendingRows.map(mapPendingCallRow)]).slice(
      0,
      DASHBOARD_METRIC_LIST_LIMIT
    );
    return { metric, title, count, truncated: merged.length < count, items: merged };
  }

  if (metric === "meetings") {
    const { count, items } = await loadMeetingItems(meetingFilter, params);
    return { metric, title, count, truncated: items.length < count, items };
  }

  const extraWhere = metric === "decision_makers" ? " AND a.spoke_with_decision_maker = true" : "";
  const approachCount = await countApproaches(approachFilter, extraWhere, params);
  const approachItems = await loadApproachItems(approachFilter, extraWhere, params, metric);
  if (metric === "decision_makers") {
    return {
      metric,
      title,
      count: approachCount,
      truncated: approachItems.length < approachCount,
      items: approachItems
    };
  }

  const pendingCount = await countDashboardPendingCalls(input);
  const pendingItems = (await loadDashboardPendingCalls(input, DASHBOARD_METRIC_LIST_LIMIT)).map(mapPendingCallRow);
  const items = mergeByOccurredAt([...approachItems, ...pendingItems]).slice(0, DASHBOARD_METRIC_LIST_LIMIT);
  const count = approachCount + pendingCount;
  return { metric, title, count, truncated: items.length < count, items };
}

export function dashboardMetricListFromSearchParams(searchParams: URLSearchParams): {
  metric: DashboardMetricKey | null;
  filters: DashboardStatsFilters;
} {
  const leadQualParam = searchParams.get("lead_qualification");
  const leadQual =
    leadQualParam === "cold" || leadQualParam === "warm" || leadQualParam === "hot" ? leadQualParam : null;
  return {
    metric: parseDashboardMetricKey(searchParams.get("metric")),
    filters: {
      period: (searchParams.get("period") ?? "7d") as DashboardStatsFilters["period"],
      product_id: searchParams.get("product_id"),
      bdr_user_id: searchParams.get("bdr_user_id"),
      owner_user_id: searchParams.get("owner_user_id"),
      lead_qualification: leadQual,
      call_origin: parseDashboardCallOriginFilter(searchParams.get("call_origin"))
    }
  };
}
