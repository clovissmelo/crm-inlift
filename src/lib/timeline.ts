import { all } from "@/lib/db";
import {
  extractScriptSummaryFromApproachNotes,
  formatCallScriptLogAnswers,
  normalizeCallScriptLog,
  stripScriptBlockFromApproachNotes
} from "@/lib/call-script-log";
import { formatEngagementContextLabel } from "@/lib/engagement-context";
import { formatSpDateTime } from "@/lib/datetime";
import { MEETING_STATUS_LABELS, type MeetingStatus } from "@/lib/meeting-constants";

export type TimelineItem = {
  id: string;
  kind: string;
  title: string;
  /** Ex.: Oportunidade: PostoCred ou Contato relacionado */
  context_label?: string | null;
  product_id?: number | null;
  detail: string | null;
  script_detail?: string | null;
  occurred_at: string;
  user_name: string | null;
  meet_link?: string | null;
  call_row_id?: number | null;
  call_owner_id?: number | null;
  can_correct_answered?: boolean;
};

export type OpportunityTimelineScope = "active" | "inactive" | "all";

/** Ligação não atendida precisa entrar no histórico mesmo se o complemento ficou aberto. */
async function registerPendingUnansweredCalls(clientId: number) {
  const pending = await all<{ id: number; metadata_json: string | null }>(
    `
      SELECT id, metadata_json
      FROM api4com_calls
      WHERE client_id = @clientId
        AND approach_id IS NULL
        AND ended_at IS NOT NULL
        AND ended_at >= @since
      ORDER BY id DESC
      LIMIT 20
    `,
    { clientId, since: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString() }
  );
  if (pending.length === 0) return;

  const { persistCallTechnicalResult } = await import("@/lib/api4com/persist-technical-result");
  const { tryServerAutoRegisterNoContact } = await import("@/lib/attendance/auto-register-no-contact");
  const { callIsWarmScreenCall } = await import("@/lib/warm-screen/call-marker");

  for (const call of pending) {
    try {
      if (await callIsWarmScreenCall(call.id, call.metadata_json)) continue;
      await persistCallTechnicalResult(call.id);
      await tryServerAutoRegisterNoContact(call.id);
    } catch {
      /* o histórico continua mesmo se uma ligação pendente não puder ser registrada agora */
    }
  }
}

async function openOpportunityEngagementByProduct(clientId: number): Promise<Map<number, string>> {
  const rows = await all<{ product_id: number; engagement_status: string }>(
    `
      SELECT DISTINCT ON (product_id) product_id, COALESCE(engagement_status, 'active') AS engagement_status
      FROM opportunities
      WHERE client_id = @clientId AND outcome = 'open'
      ORDER BY product_id, updated_at DESC
    `,
    { clientId }
  );
  return new Map(rows.map((r) => [r.product_id, r.engagement_status]));
}

function friendlyTechnicalName(call: {
  technical_name: string | null;
  hangup_cause_code: string | null;
  hangup_cause_label: string | null;
  technical_provider_label: string | null;
  answered_at: string | null;
  script_flow_log: unknown;
}): string | null {
  const name = call.technical_name?.trim() || null;
  if (!name) return null;
  const mislabeled = /falha na liga/i.test(name) || /falha t[eé]cnica/i.test(name) || name === "call_failed";
  if (!mislabeled) return name;
  const hay = `${call.hangup_cause_label ?? ""} ${call.technical_provider_label ?? ""} ${call.hangup_cause_code ?? ""}`.toUpperCase();
  const normalHangup =
    /NORMAL_CLEARING|NORMAL_UNSPECIFIED|ORIGINATOR_CANCEL|LOSE_RACE|CALL_REJECTED|REQUEST_TERMINATED|ENCERRADA PELO/.test(
      hay
    ) || ["16", "21", "487"].includes(String(call.hangup_cause_code ?? "").trim());
  if (!normalHangup) return name;
  const answered = Boolean(call.answered_at?.trim());
  return answered ? "Atendeu" : "Não atendeu";
}

function filterTimelineByOpportunityScope(
  items: TimelineItem[],
  engagementByProduct: Map<number, string>,
  scope: OpportunityTimelineScope
): TimelineItem[] {
  if (scope === "all") return items;
  return items.filter((item) => {
    const productId = item.product_id;
    if (productId == null) return scope === "active";
    const engagement = engagementByProduct.get(productId) ?? "active";
    if (scope === "active") return engagement === "active";
    return engagement === "inactive";
  });
}

export async function getClientTimeline(
  clientId: number,
  scope: OpportunityTimelineScope = "active",
  viewer?: { id: number; admin: boolean }
): Promise<TimelineItem[]> {
  await registerPendingUnansweredCalls(clientId);

  const engagementByProduct = await openOpportunityEngagementByProduct(clientId);
  const items: TimelineItem[] = [];

  const apiCalls = await all<{
    id: number;
    status: string;
    created_at: string;
    ended_at: string | null;
    started_at: string | null;
    duration_seconds: number | null;
    phone_dialed: string;
    hangup_cause_code: string | null;
    hangup_cause_label: string | null;
    technical_provider_code: string | null;
    technical_provider_label: string | null;
    answered_at: string | null;
    user_name: string | null;
    user_id: number;
    approach_id: number | null;
    result_name: string | null;
    approach_notes: string | null;
    error_message: string | null;
    technical_name: string | null;
    contact_outcome_name: string | null;
    commercial_name: string | null;
    contacted_person_name: string | null;
    spoke_with_decision_maker: boolean | null;
    bdr_name: string | null;
    script_flow_log: unknown;
    product_name: string | null;
    product_id: number | null;
  }>(
    `
      SELECT c.id, c.status, c.created_at, c.ended_at, c.started_at, c.answered_at, c.duration_seconds, c.phone_dialed,
        c.hangup_cause_code, c.hangup_cause_label, c.technical_provider_code, c.technical_provider_label, c.error_message,
        c.script_flow_log,
        u.name AS user_name, c.user_id, c.approach_id,
        c.product_id,
        p.name AS product_name,
        COALESCE(a.commercial_result_name_snapshot, rt.name) AS result_name,
        a.notes AS approach_notes,
        COALESCE(a.technical_result_name_snapshot, tr.display_name) AS technical_name,
        a.contact_outcome_name_snapshot AS contact_outcome_name,
        COALESCE(a.commercial_result_name_snapshot, rt.name) AS commercial_name,
        a.contacted_person_name,
        a.spoke_with_decision_maker,
        bu.name AS bdr_name
      FROM api4com_calls c
      LEFT JOIN users u ON u.id = c.user_id
      LEFT JOIN approaches a ON a.id = c.approach_id
      LEFT JOIN users bu ON bu.id = a.user_id
      LEFT JOIN approach_result_types rt ON rt.id = a.result_type_id
      LEFT JOIN call_technical_result_types tr ON tr.id = c.technical_result_type_id
      LEFT JOIN products p ON p.id = c.product_id
      WHERE c.client_id = @clientId
      ORDER BY COALESCE(c.ended_at, c.started_at, c.created_at) DESC
    `,
    { clientId }
  );

  for (const call of apiCalls) {
    const when = call.ended_at ?? call.started_at ?? call.created_at;
    const technicalName = friendlyTechnicalName(call);
    const techParts = [
      call.phone_dialed,
      call.duration_seconds != null ? `${call.duration_seconds}s` : null,
      technicalName ? `Técnico: ${technicalName}` : null,
      call.technical_provider_label
        ? `Provedor: ${call.technical_provider_label}${call.technical_provider_code ? ` (${call.technical_provider_code})` : ""}`
        : call.hangup_cause_label
          ? `Provedor: ${call.hangup_cause_label}`
          : null
    ].filter(Boolean);
    let title = "Ligação";
    if (call.status === "failed") title = "Ligação (falhou ao discar)";
    else if (call.status === "initiating" || call.status === "ringing" || call.status === "in_progress") {
      title = "Ligação (em andamento)";
    } else if (call.approach_id) title = "Ligação registrada";

    const scriptDetail =
      formatCallScriptLogAnswers(normalizeCallScriptLog(call.script_flow_log)) ??
      extractScriptSummaryFromApproachNotes(call.approach_notes);

    let bdrParts: string[];
    if (call.status === "failed") {
      bdrParts = call.error_message ? [call.error_message] : ["Discagem não concluída"];
    } else if (call.status !== "completed") {
      bdrParts = ["Aguardando retorno da telefonia"];
    } else if (call.approach_id) {
      bdrParts = [
        call.contact_outcome_name ? `Contato: ${call.contact_outcome_name}` : null,
        call.spoke_with_decision_maker === true
          ? "Decisor: Sim"
          : call.spoke_with_decision_maker === false
            ? "Decisor: Não"
            : null,
        call.contacted_person_name ? `Pessoa: ${call.contacted_person_name}` : null,
        call.commercial_name ? `Comercial: ${call.commercial_name}` : null,
        stripScriptBlockFromApproachNotes(call.approach_notes)
      ].filter(Boolean) as string[];
    } else {
      bdrParts = ["Classificação BDR pendente"];
    }

    const contextLabel = formatEngagementContextLabel(call.product_name);
    const detailParts = [...techParts, ...bdrParts].filter(Boolean) as string[];

    items.push({
      id: `api4com-${call.id}`,
      kind: "api4com_call",
      title,
      context_label: contextLabel,
      product_id: call.product_id,
      detail: detailParts.join(" · ") || null,
      script_detail: scriptDetail,
      occurred_at: when,
      user_name: call.user_name ?? call.bdr_name,
      call_row_id: call.id,
      call_owner_id: call.user_id,
      can_correct_answered: Boolean(
        viewer &&
          (viewer.admin || viewer.id === call.user_id) &&
          call.commercial_name === "Sem contato (automático)"
      )
    });
  }

  const dialAttempts = await all<{
    id: number;
    created_at: string;
    attempt_bucket: string;
    technical_slug: string | null;
    commercial_slug: string | null;
    user_name: string | null;
    phone_display: string | null;
    api4com_call_id: number | null;
  }>(
    `
      SELECT pda.id, pda.created_at, pda.attempt_bucket, pda.technical_slug, pda.commercial_slug,
        u.name AS user_name, COALESCE(cp.display_phone, cp.phone_digits) AS phone_display,
        pda.api4com_call_id
      FROM phone_dial_attempts pda
      LEFT JOIN users u ON u.id = pda.user_id
      LEFT JOIN client_phones cp ON cp.id = pda.client_phone_id
      WHERE pda.client_id = @clientId
      ORDER BY pda.created_at DESC
      LIMIT 300
    `,
    { clientId }
  );

  const apiCallIds = new Set(apiCalls.map((c) => c.id));
  for (const att of dialAttempts) {
    if (att.api4com_call_id != null && apiCallIds.has(att.api4com_call_id)) continue;
    const detail = [
      att.phone_display ? `Número: ${att.phone_display}` : null,
      att.technical_slug ? `Técnico: ${att.technical_slug}` : null,
      att.commercial_slug ? `Comercial: ${att.commercial_slug}` : null,
      att.attempt_bucket ? `Bucket: ${att.attempt_bucket}` : null
    ]
      .filter(Boolean)
      .join(" · ");
    items.push({
      id: `dial-attempt-${att.id}`,
      kind: "dial_attempt",
      title: "Tentativa de ligação (estratégia)",
      detail: detail || null,
      occurred_at: att.created_at,
      user_name: att.user_name
    });
  }

  const approaches = await all<{
    id: number;
    occurred_at: string;
    channel: string;
    notes: string | null;
    result_name: string | null;
    user_name: string | null;
    product_name: string | null;
    product_id: number | null;
    contact_outcome_name: string | null;
    commercial_name: string | null;
    technical_name: string | null;
    contacted_person_name: string | null;
    spoke_with_decision_maker: boolean | null;
  }>(
    `
      SELECT a.id, a.occurred_at, a.channel, a.notes,
        COALESCE(a.commercial_result_name_snapshot, rt.name) AS result_name,
        u.name AS user_name, a.product_id, p.name AS product_name,
        a.contact_outcome_name_snapshot AS contact_outcome_name,
        COALESCE(a.commercial_result_name_snapshot, rt.name) AS commercial_name,
        a.technical_result_name_snapshot AS technical_name,
        a.contacted_person_name,
        a.spoke_with_decision_maker
      FROM approaches a
      LEFT JOIN approach_result_types rt ON rt.id = a.result_type_id
      LEFT JOIN users u ON u.id = a.user_id
      LEFT JOIN products p ON p.id = a.product_id
      WHERE a.client_id = @clientId
        AND NOT EXISTS (SELECT 1 FROM api4com_calls ac WHERE ac.approach_id = a.id)
      ORDER BY a.occurred_at DESC
    `,
    { clientId }
  );

  for (const a of approaches) {
    const channelLabel = a.channel === "whatsapp" ? "WhatsApp" : a.channel === "email" ? "E-mail" : "Ligação";
    const layerParts = [
      a.technical_name ? `Técnico: ${a.technical_name}` : null,
      a.contact_outcome_name ? `Contato: ${a.contact_outcome_name}` : null,
      a.spoke_with_decision_maker === true
        ? "Decisor: Sim"
        : a.spoke_with_decision_maker === false
          ? "Decisor: Não"
          : null,
      a.contacted_person_name ? `Pessoa: ${a.contacted_person_name}` : null,
      a.commercial_name ? `Comercial: ${a.commercial_name}` : null
    ].filter(Boolean);
    const approachScript = extractScriptSummaryFromApproachNotes(a.notes);
    items.push({
      id: `approach-${a.id}`,
      kind: "approach",
      title: `Abordagem (${channelLabel})${a.result_name ? ` — ${a.result_name}` : ""}`,
      context_label: formatEngagementContextLabel(a.product_name),
      product_id: a.product_id,
      detail:
        [...layerParts, stripScriptBlockFromApproachNotes(a.notes)].filter(Boolean).join(" · ") || null,
      script_detail: approachScript,
      occurred_at: a.occurred_at,
      user_name: a.user_name
    });
  }

  const followUps = await all<{
    id: number;
    scheduled_at: string;
    status: string;
    notes: string | null;
    kind: string;
    created_by_name: string | null;
    assigned_name: string | null;
    completed_at: string | null;
    product_name: string | null;
    product_id: number | null;
  }>(
    `
      SELECT f.id, f.scheduled_at, f.status, f.notes, f.kind, f.completed_at, f.product_id,
        cu.name AS created_by_name, au.name AS assigned_name,
        p.name AS product_name
      FROM follow_ups f
      LEFT JOIN products p ON p.id = f.product_id
      LEFT JOIN users cu ON cu.id = f.created_by_user_id
      LEFT JOIN users au ON au.id = f.assigned_user_id
      WHERE f.client_id = @clientId
      ORDER BY f.scheduled_at DESC
    `,
    { clientId }
  );

  for (const f of followUps) {
    const label = f.kind === "meeting" ? "Reunião" : "Retorno";
    const followContext = formatEngagementContextLabel(f.product_name);
    items.push({
      id: `follow-${f.id}-scheduled`,
      kind: "follow_up",
      title: `${label} agendado${f.status === "completed" ? " (concluído)" : ""}`,
      context_label: followContext,
      product_id: f.product_id,
      detail: f.notes,
      occurred_at: f.scheduled_at,
      user_name: f.created_by_name
    });
    if (f.completed_at) {
      items.push({
        id: `follow-${f.id}-done`,
        kind: "follow_up_completed",
        title: `${label} concluído`,
        context_label: followContext,
        product_id: f.product_id,
        detail: null,
        occurred_at: f.completed_at,
        user_name: f.assigned_name
      });
    }
  }

  const verifications = await all<{
    id: number;
    created_at: string;
    new_status: string;
    user_name: string | null;
    contact_name: string;
  }>(
    `
      SELECT l.id, l.created_at, l.new_status, u.name AS user_name, c.name AS contact_name
      FROM contact_verification_logs l
      JOIN contacts c ON c.id = l.contact_id
      LEFT JOIN users u ON u.id = l.user_id
      WHERE l.client_id = @clientId
      ORDER BY l.created_at DESC
    `,
    { clientId }
  );

  for (const v of verifications) {
    items.push({
      id: `verify-${v.id}`,
      kind: "verification",
      title: `Verificação: ${v.contact_name}`,
      detail: v.new_status,
      occurred_at: v.created_at,
      user_name: v.user_name
    });
  }

  const temps = await all<{
    id: number;
    created_at: string;
    new_temperature: string | null;
    product_name: string;
    product_id: number;
    user_name: string | null;
  }>(
    `
      SELECT l.id, l.created_at, l.new_temperature, l.product_id, p.name AS product_name, u.name AS user_name
      FROM opportunity_temperature_logs l
      JOIN products p ON p.id = l.product_id
      LEFT JOIN users u ON u.id = l.user_id
      WHERE l.client_id = @clientId
      ORDER BY l.created_at DESC
    `,
    { clientId }
  );

  for (const t of temps) {
    items.push({
      id: `temp-${t.id}`,
      kind: "temperature",
      title: `Temperatura (${t.product_name})`,
      product_id: t.product_id,
      detail: t.new_temperature,
      occurred_at: t.created_at,
      user_name: t.user_name
    });
  }

  const transfers = await all<{
    id: number;
    created_at: string;
    from_name: string | null;
    to_name: string | null;
    by_name: string | null;
  }>(
    `
      SELECT l.id, l.created_at, fu.name AS from_name, tu.name AS to_name, bu.name AS by_name
      FROM bdr_transfer_log_clients tc
      JOIN bdr_transfer_logs l ON l.id = tc.log_id
      LEFT JOIN users fu ON fu.id = l.from_bdr_user_id
      JOIN users tu ON tu.id = l.to_bdr_user_id
      JOIN users bu ON bu.id = l.transferred_by_user_id
      WHERE tc.client_id = @clientId
      ORDER BY l.created_at DESC
    `,
    { clientId }
  );

  for (const tr of transfers) {
    items.push({
      id: `transfer-${tr.id}`,
      kind: "bdr_transfer",
      title: "Transferência de BDR",
      detail: `De ${tr.from_name ?? "—"} para ${tr.to_name ?? "—"}`,
      occurred_at: tr.created_at,
      user_name: tr.by_name
    });
  }

  const engagements = await all<{
    id: number;
    updated_at: string;
    engagement_status: string;
    product_name: string;
    product_id: number;
    pause_name: string | null;
    close_name: string | null;
    user_name: string | null;
  }>(
    `
      SELECT o.id, o.product_id, o.status_changed_at AS updated_at, o.engagement_status, p.name AS product_name,
        pr.name AS pause_name, cr.name AS close_name, u.name AS user_name
      FROM opportunities o
      JOIN products p ON p.id = o.product_id
      LEFT JOIN closure_reason_types pr ON pr.id = o.pause_reason_id
      LEFT JOIN closure_reason_types cr ON cr.id = o.close_reason_id
      LEFT JOIN users u ON u.id = o.status_changed_by_user_id
      WHERE o.client_id = @clientId AND o.engagement_status <> 'active'
      ORDER BY o.status_changed_at DESC NULLS LAST
    `,
    { clientId }
  );

  const meetings = await all<{
    id: number;
    title: string;
    starts_at: string;
    status: string;
    meet_link: string | null;
    user_name: string | null;
  }>(
    `
      SELECT m.id, m.title, m.starts_at, m.status, m.meet_link, u.name AS user_name
      FROM meetings m
      LEFT JOIN users u ON u.id = m.created_by_user_id
      WHERE m.client_id = @clientId
      ORDER BY m.starts_at DESC
    `,
    { clientId }
  );

  for (const m of meetings) {
    items.push({
      id: `meeting-${m.id}`,
      kind: "meeting",
      title: `Reunião: ${m.title} (${MEETING_STATUS_LABELS[m.status as MeetingStatus] ?? m.status})`,
      detail: null,
      occurred_at: m.starts_at,
      user_name: m.user_name,
      meet_link: m.meet_link
    });
  }

  const meetingLogs = await all<{
    id: number;
    to_status: string;
    reason: string | null;
    created_at: string;
    user_name: string | null;
    title: string;
    meet_link: string | null;
  }>(
    `
      SELECT l.id, l.to_status, l.reason, l.created_at, u.name AS user_name, m.title, m.meet_link
      FROM meeting_status_logs l
      JOIN meetings m ON m.id = l.meeting_id
      LEFT JOIN users u ON u.id = l.user_id
      WHERE m.client_id = @clientId
      ORDER BY l.created_at DESC
    `,
    { clientId }
  );

  for (const l of meetingLogs) {
    let title = `Reunião "${l.title}": ${MEETING_STATUS_LABELS[l.to_status as MeetingStatus] ?? l.to_status}`;
    const reason = l.reason?.trim() ?? "";
    if (reason.startsWith("Cancelado para mim")) {
      title = `Reunião "${l.title}": cancelada para mim`;
    } else if (reason.startsWith("Cancelado para todos") || l.to_status === "cancelled") {
      title = `Reunião "${l.title}": cancelada para todos`;
    }
    items.push({
      id: `meeting-log-${l.id}`,
      kind: "meeting_status",
      title,
      detail: reason || null,
      occurred_at: l.created_at,
      user_name: l.user_name,
      meet_link: l.meet_link
    });
  }

  const stageLogs = await all<{
    id: number;
    created_at: string;
    notes: string | null;
    user_name: string | null;
    to_stage_name: string;
    opp_title: string;
    product_id: number;
  }>(
    `
      SELECT l.id, l.created_at, l.notes, u.name AS user_name, ts.name AS to_stage_name, o.title AS opp_title,
        o.product_id
      FROM opportunity_stage_logs l
      JOIN opportunities o ON o.id = l.opportunity_id
      JOIN pipeline_stages ts ON ts.id = l.to_stage_id
      LEFT JOIN users u ON u.id = l.user_id
      WHERE o.client_id = @clientId
      ORDER BY l.created_at DESC
    `,
    { clientId }
  );

  for (const s of stageLogs) {
    items.push({
      id: `opp-stage-${s.id}`,
      kind: "opportunity_stage",
      title: `Oportunidade "${s.opp_title}": etapa ${s.to_stage_name}`,
      product_id: s.product_id,
      detail: s.notes,
      occurred_at: s.created_at,
      user_name: s.user_name
    });
  }

  for (const e of engagements) {
    const title =
      e.engagement_status === "paused"
        ? `Pausa (${e.product_name})`
        : e.engagement_status === "inactive"
          ? `Oportunidade inativa (${e.product_name})`
          : `Encerramento (${e.product_name})`;
    items.push({
      id: `eng-${e.id}`,
      kind: e.engagement_status,
      title,
      product_id: e.product_id,
      detail: e.pause_name || e.close_name,
      occurred_at: e.updated_at ?? new Date(0).toISOString(),
      user_name: e.user_name
    });
  }

  items.sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime());
  return filterTimelineByOpportunityScope(items, engagementByProduct, scope);
}

export { formatSpDateTime };
