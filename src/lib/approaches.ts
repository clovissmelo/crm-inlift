import { callTelephonyWasAnswered } from "@/lib/api4com/call-registration";
import { getContactOutcomeTypeById } from "@/lib/classifications/contact-commercial";
import type { CallOrigin } from "@/lib/call-origin";
import { get, nowIso, run } from "@/lib/db";

export type ApproachChannel = "call" | "whatsapp" | "email";

export type NextActionInput =
  | { type: "none" }
  | {
      type: "schedule_return" | "schedule_meeting";
      scheduled_at: string;
      contact_id?: number | null;
      product_id?: number | null;
      notes?: string | null;
    }
  | {
      type: "pause" | "close";
      product_id: number;
      reason_id: number;
    };

export async function createApproach(input: {
  client_id: number;
  contact_id?: number | null;
  product_id?: number | null;
  user_id: number;
  channel: ApproachChannel;
  occurred_at?: string | null;
  result_type_id: number;
  notes?: string | null;
  external_call_id?: string | null;
  spoke_with_decision_maker?: boolean | null;
  next_action: NextActionInput;
  api4com_call_row_id?: number | null;
  contact_outcome_type_id?: number | null;
  contact_outcome_name_snapshot?: string | null;
  commercial_result_name_snapshot?: string | null;
  technical_result_name_snapshot?: string | null;
  contacted_person_name?: string | null;
  contacted_person_job_title?: string | null;
  contacted_person_notes?: string | null;
  linked_contact_id?: number | null;
  registration_status?: "draft" | "final";
  call_origin?: CallOrigin;
}) {
  const occurredAt = input.occurred_at ?? nowIso();
  const recordedAt = nowIso();
  const registrationStatus = input.registration_status ?? "final";
  const callOrigin: CallOrigin = input.call_origin ?? "manual";

  const approachResult = await run(
    `
      INSERT INTO approaches (
        client_id, contact_id, product_id, user_id, channel, notes,
        occurred_at, recorded_at, result_type_id, external_call_id, spoke_with_decision_maker,
        api4com_call_row_id, contact_outcome_type_id, contact_outcome_name_snapshot,
        commercial_result_name_snapshot, technical_result_name_snapshot,
        contacted_person_name, contacted_person_job_title, contacted_person_notes,
        linked_contact_id, registration_status, call_origin, created_at
      ) VALUES (
        @clientId, @contactId, @productId, @userId, @channel, @notes,
        @occurredAt, @recordedAt, @resultTypeId, @externalCallId, @spokeWithDecisionMaker,
        @api4comCallRowId, @contactOutcomeTypeId, @contactOutcomeSnapshot,
        @commercialSnapshot, @technicalSnapshot,
        @contactedPersonName, @contactedPersonJobTitle, @contactedPersonNotes,
        @linkedContactId, @registrationStatus, @callOrigin, @createdAt
      )
    `,
    {
      clientId: input.client_id,
      contactId: input.contact_id ?? null,
      productId: input.product_id ?? null,
      userId: input.user_id,
      channel: input.channel,
      notes: input.notes ?? null,
      occurredAt,
      recordedAt,
      resultTypeId: input.result_type_id,
      externalCallId: input.external_call_id ?? null,
      spokeWithDecisionMaker: input.spoke_with_decision_maker ?? null,
      api4comCallRowId: input.api4com_call_row_id ?? null,
      contactOutcomeTypeId: input.contact_outcome_type_id ?? null,
      contactOutcomeSnapshot: input.contact_outcome_name_snapshot ?? null,
      commercialSnapshot: input.commercial_result_name_snapshot ?? null,
      technicalSnapshot: input.technical_result_name_snapshot ?? null,
      contactedPersonName: input.contacted_person_name ?? null,
      contactedPersonJobTitle: input.contacted_person_job_title ?? null,
      contactedPersonNotes: input.contacted_person_notes ?? null,
      linkedContactId: input.linked_contact_id ?? null,
      registrationStatus,
      callOrigin,
      createdAt: recordedAt
    }
  );

  const approachId = approachResult.lastInsertRowid;
  if (!approachId) throw new Error("Falha ao registrar abordagem");

  await handleNextAction(input.client_id, approachId, input.user_id, input.next_action);

  return approachId;
}

/** Registro de abordagem originado na integração C3 (fase E). */
export async function createIaApproach(
  input: Omit<Parameters<typeof createApproach>[0], "call_origin">
) {
  return createApproach({ ...input, call_origin: "ia" });
}

/** Ligação atendida ou contato na ligação diferente de “ninguém” → marca telefone verificado. */
export async function shouldMarkPhoneVerifiedForApproach(input: {
  contact_id?: number | null;
  contact_outcome_type_id?: number | null;
  api4com_call_row_id?: number | null;
  call_technical_result_type_id?: number | null;
}): Promise<boolean> {
  if (!input.contact_id) return false;

  let contactSlug: string | null = null;
  if (input.contact_outcome_type_id) {
    const co = await getContactOutcomeTypeById(input.contact_outcome_type_id);
    contactSlug = co?.slug ?? null;
    if (contactSlug === "nenhum_contato") return false;
  }

  if (input.api4com_call_row_id) {
    const call = await get<{
      answered_at: string | null;
      duration_seconds: number | null;
      technical_slug: string | null;
    }>(
      `
        SELECT c.answered_at, c.duration_seconds, tr.slug AS technical_slug
        FROM api4com_calls c
        LEFT JOIN call_technical_result_types tr ON tr.id = c.technical_result_type_id
        WHERE c.id = @id
      `,
      { id: input.api4com_call_row_id }
    );
    if (call) {
      return callTelephonyWasAnswered({
        answered_at: call.answered_at,
        technical_slug: call.technical_slug,
        duration_seconds: call.duration_seconds
      });
    }
  }

  if (input.call_technical_result_type_id) {
    const t = await get<{ slug: string; answered: boolean }>(
      "SELECT slug, answered FROM call_technical_result_types WHERE id = @id",
      { id: input.call_technical_result_type_id }
    );
    if (t?.answered || t?.slug === "answered") {
      return contactSlug != null && contactSlug !== "nenhum_contato";
    }
    return false;
  }

  return contactSlug != null && contactSlug !== "nenhum_contato";
}

/** Confirma telefone do contato usado na abordagem (ou contato principal do cliente). */
export async function markLeadContactPhoneVerified(clientId: number, contactId: number | null | undefined) {
  const now = nowIso();
  if (contactId != null) {
    await run(
      `
        UPDATE contacts SET verification_status = 'confirmed', updated_at = @now
        WHERE id = @contactId AND client_id = @clientId
      `,
      { contactId, clientId, now }
    );
    return;
  }
  await run(
    `
      UPDATE contacts SET verification_status = 'confirmed', updated_at = @now
      WHERE client_id = @clientId
        AND id = (
          SELECT c.id FROM contacts c
          WHERE c.client_id = @clientId
          ORDER BY c.is_primary_phone DESC NULLS LAST, c.id
          LIMIT 1
        )
    `,
    { clientId, now }
  );
}

export async function applyApproachNextAction(
  clientId: number,
  approachId: number,
  userId: number,
  action: NextActionInput
) {
  await handleNextAction(clientId, approachId, userId, action);
}

async function handleNextAction(clientId: number, approachId: number, userId: number, action: NextActionInput) {
  if (action.type === "none") return;

  if (action.type === "schedule_meeting") {
    const { createMeetingFromApproach } = await import("@/lib/meetings");
    const client = await get<{ bdr_user_id: number | null }>("SELECT bdr_user_id FROM clients WHERE id = @id", {
      id: clientId
    });
    const bdr = client?.bdr_user_id ?? userId;
    await createMeetingFromApproach({
      client_id: clientId,
      product_id: action.product_id,
      contact_id: action.contact_id,
      bdr_user_id: bdr,
      source_approach_id: approachId,
      starts_at: action.scheduled_at,
      notes: action.notes,
      created_by_user_id: userId
    });
    return;
  }

  if (action.type === "schedule_return") {
    const client = await get<{ bdr_user_id: number | null }>("SELECT bdr_user_id FROM clients WHERE id = @id", {
      id: clientId
    });
    const assigned = client?.bdr_user_id ?? userId;
    await run(
      `
        INSERT INTO follow_ups (
          client_id, contact_id, product_id, source_approach_id, kind,
          assigned_user_id, created_by_user_id, scheduled_at, status, notes, created_at, updated_at
        ) VALUES (
          @clientId, @contactId, @productId, @approachId, 'return',
          @assignedUserId, @createdBy, @scheduledAt, 'pending', @notes, @now, @now
        )
      `,
      {
        clientId,
        contactId: action.contact_id ?? null,
        productId: action.product_id ?? null,
        approachId,
        assignedUserId: assigned,
        createdBy: userId,
        scheduledAt: action.scheduled_at,
        notes: action.notes ?? null,
        now: nowIso()
      }
    );
    return;
  }

  if (action.type !== "pause" && action.type !== "close") return;

  const productId = action.product_id;
  const reasonId = action.reason_id;
  const open = await get<{ id: number }>(
    `
      SELECT id FROM opportunities
      WHERE client_id = @clientId AND product_id = @productId AND outcome = 'open'
      ORDER BY updated_at DESC LIMIT 1
    `,
    { clientId, productId }
  );
  const engagement = action.type === "pause" ? "paused" : "closed";
  if (open) {
    await run(
      `
        UPDATE opportunities SET engagement_status = @status, pause_reason_id = @pauseReasonId,
          close_reason_id = @closeReasonId, status_changed_at = @now, status_changed_by_user_id = @userId,
          updated_at = @now, row_version = row_version + 1
        WHERE id = @id
      `,
      {
        id: open.id,
        status: engagement,
        pauseReasonId: action.type === "pause" ? reasonId : null,
        closeReasonId: action.type === "close" ? reasonId : null,
        now: nowIso(),
        userId
      }
    );
  } else {
    const { createOpportunity } = await import("@/lib/opportunity-pipeline");
    const newId = await createOpportunity({
      client_id: clientId,
      product_id: productId,
      title: "",
      created_by_user_id: userId
    });
    await run(
      `
        UPDATE opportunities SET engagement_status = @status, pause_reason_id = @pauseReasonId,
          close_reason_id = @closeReasonId, status_changed_at = @now, status_changed_by_user_id = @userId
        WHERE id = @id
      `,
      {
        id: newId,
        status: engagement,
        pauseReasonId: action.type === "pause" ? reasonId : null,
        closeReasonId: action.type === "close" ? reasonId : null,
        now: nowIso(),
        userId
      }
    );
  }
}

export async function getLastApproachForClient(clientId: number) {
  return get<{
    id: number;
    channel: string;
    occurred_at: string;
    notes: string | null;
    result_name: string | null;
    user_name: string | null;
  }>(
    `
      SELECT a.id, a.channel, a.occurred_at, a.notes, rt.name AS result_name, u.name AS user_name
      FROM approaches a
      LEFT JOIN approach_result_types rt ON rt.id = a.result_type_id
      LEFT JOIN users u ON u.id = a.user_id
      WHERE a.client_id = @clientId
      ORDER BY a.occurred_at DESC, a.id DESC
      LIMIT 1
    `,
    { clientId }
  );
}
