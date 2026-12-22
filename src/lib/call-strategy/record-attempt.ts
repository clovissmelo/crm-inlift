import { get, all, nowIso, run } from "@/lib/db";
import { normalizeApi4comCalledNumber } from "@/lib/api4com/phone";
import { phoneDigits } from "@/lib/format";
import { getTechnicalResultTypeById } from "@/lib/classifications/technical-result";
import { getContactOutcomeTypeById } from "@/lib/classifications/contact-commercial";
import { syncClientPhonesFromContacts } from "@/lib/call-strategy/client-phones";
import { recordDialRoundTouch } from "@/lib/call-strategy/client-dial-rounds";
import { evaluateProspeccaoQueueAfterAttempt } from "@/lib/call-strategy/queue-eval";
import { resolveDialOccurrencePolicy } from "@/lib/call-strategy/occurrence-policy";
import { applyOccurrenceToPhoneState } from "@/lib/call-strategy/phone-counters";
import { callIsWarmScreenCall } from "@/lib/warm-screen/call-marker";
import type { DialOccurrencePolicy } from "@/lib/call-strategy/occurrence-policy-shared";
import { DISCARD_REGISTRATION_SLUG, isDiscardRegistrationSlug } from "@/lib/attendance/discard-registration";

const UNANSWERED_COUNT_SLUGS = new Set(["no_answer", "busy", "invalid_number"]);

function dialDigits(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const normalized = normalizeApi4comCalledNumber(raw);
  if (normalized) return normalized;
  const digits = phoneDigits(raw);
  return digits.length >= 8 ? digits : null;
}

async function findClientPhoneId(clientId: number, digits: string): Promise<number | null> {
  const row = await get<{ id: number }>(
    "SELECT id FROM client_phones WHERE client_id = @clientId AND phone_digits = @digits",
    { clientId, digits }
  );
  return row?.id ?? null;
}

export async function resolveClientPhoneId(input: {
  clientId: number;
  contactId?: number | null;
  phoneDialed?: string | null;
}): Promise<number | null> {
  await syncClientPhonesFromContacts(input.clientId);
  const dialed = dialDigits(input.phoneDialed);
  if (dialed) {
    const byDial = await findClientPhoneId(input.clientId, dialed);
    if (byDial) return byDial;
  }
  if (input.contactId) {
    const c = await get<{ phone: string | null; whatsapp: string | null }>(
      "SELECT phone, whatsapp FROM contacts WHERE id = @id AND client_id = @clientId",
      { id: input.contactId, clientId: input.clientId }
    );
    if (c) {
      for (const raw of [c.phone, c.whatsapp]) {
        const digits = dialDigits(raw);
        if (!digits) continue;
        const row = await findClientPhoneId(input.clientId, digits);
        if (row) return row;
      }
    }
  }
  return null;
}

/** Garante o número discado em client_phones para a tentativa entrar na estratégia. */
export async function ensureClientPhoneId(input: {
  clientId: number;
  contactId?: number | null;
  phoneDialed?: string | null;
}): Promise<number | null> {
  const existing = await resolveClientPhoneId(input);
  if (existing) return existing;
  const digits = dialDigits(input.phoneDialed);
  if (!digits) return null;

  const now = nowIso();
  try {
    const inserted = await run(
      `
        INSERT INTO client_phones (
          client_id, phone_digits, display_phone, origin, primary_contact_id, sort_order, created_at, updated_at
        ) VALUES (@clientId, @digits, @display, @origin, @contactId, 999, @now, @now)
      `,
      {
        clientId: input.clientId,
        digits,
        display: input.phoneDialed?.trim() || digits,
        origin: "Ligação",
        contactId: input.contactId ?? null,
        now
      }
    );
    const phoneId = inserted.lastInsertRowid ? Number(inserted.lastInsertRowid) : null;
    if (phoneId) {
      await run(
        `
          INSERT INTO client_phone_dial_state (client_phone_id, status, updated_at)
          VALUES (@phoneId, 'available', @now)
          ON CONFLICT (client_phone_id) DO NOTHING
        `,
        { phoneId, now }
      );
      return phoneId;
    }
  } catch {
    /* corrida: outro processo criou o mesmo número */
  }
  return findClientPhoneId(input.clientId, digits);
}

type AttemptRow = {
  id: number;
  occurrence_applied: boolean;
};

async function findAttemptByCall(callId: number): Promise<AttemptRow | null> {
  return (
    (await get<AttemptRow>(
      "SELECT id, occurrence_applied FROM phone_dial_attempts WHERE api4com_call_id = @callId",
      { callId }
    )) ?? null
  );
}

async function applyPolicyOnce(attemptId: number, clientPhoneId: number, policy: DialOccurrencePolicy) {
  const claimed = await get<{ id: number }>(
    `
      UPDATE phone_dial_attempts
      SET occurrence_applied = true
      WHERE id = @id AND occurrence_applied = false
      RETURNING id
    `,
    { id: attemptId }
  );
  if (!claimed) return;
  await applyOccurrenceToPhoneState(clientPhoneId, policy);
}

async function insertAttempt(input: {
  phoneId: number;
  clientId: number;
  userId: number;
  callId: number | null;
  approachId: number | null;
  productId: number | null;
  policy: DialOccurrencePolicy;
  technicalSlug: string | null;
  commercialSlug: string | null;
  callOrigin: string;
  createdAt: string;
}): Promise<number | null> {
  try {
    const inserted = await run(
      `
        INSERT INTO phone_dial_attempts (
          client_phone_id, client_id, user_id, api4com_call_id, approach_id, product_id,
          attempt_bucket, occurrence_kind, consumes_cycle, technical_slug, commercial_slug,
          result_registration_association_id, call_origin, occurrence_applied, created_at
        ) VALUES (
          @phoneId, @clientId, @userId, @callId, @approachId, @productId,
          @bucket, @kind, @consumes, @tech, @commercial, @assocId, @callOrigin, false, @createdAt
        )
      `,
      {
        phoneId: input.phoneId,
        clientId: input.clientId,
        userId: input.userId,
        callId: input.callId,
        approachId: input.approachId,
        productId: input.productId,
        bucket: input.policy.kind ?? "unknown",
        kind: input.policy.kind,
        consumes: input.policy.counts,
        tech: input.technicalSlug,
        commercial: input.commercialSlug,
        assocId: input.policy.associationId,
        callOrigin: input.callOrigin === "ia" ? "ia" : "manual",
        createdAt: input.createdAt
      }
    );
    return inserted.lastInsertRowid ? Number(inserted.lastInsertRowid) : null;
  } catch {
    if (input.callId) {
      const existing = await findAttemptByCall(input.callId);
      return existing?.id ?? null;
    }
    return null;
  }
}

async function loadCallStrategyContext(callId: number) {
  return get<{
    id: number;
    user_id: number;
    client_id: number | null;
    contact_id: number | null;
    product_id: number | null;
    phone_dialed: string;
    ended_at: string | null;
    technical_result_type_id: number | null;
    approach_id: number | null;
    metadata_json: string | null;
  }>(
    `
      SELECT id, user_id, client_id, contact_id, product_id, phone_dialed, ended_at,
        technical_result_type_id, approach_id, metadata_json
      FROM api4com_calls WHERE id = @id
    `,
    { id: callId }
  );
}

/**
 * Conta a ligação na estratégia assim que ela encerra.
 * Atendida fica registrada e só consome ciclo quando o complemento define o resultado.
 * Não atendida já entra no contador do telefone.
 */
export async function recordDialAttemptFromEndedCall(callId: number): Promise<void> {
  const call = await loadCallStrategyContext(callId);
  if (!call?.client_id || !call.ended_at) return;
  if (await callIsWarmScreenCall(call.id, call.metadata_json)) return;

  const approach = await get<{
    id: number;
    user_id: number;
    contact_id: number | null;
    product_id: number | null;
    result_type_id: number;
    contact_outcome_type_id: number | null;
    call_origin: string | null;
    registration_status: string | null;
  }>(
    `
      SELECT id, user_id, contact_id, product_id, result_type_id, contact_outcome_type_id,
        call_origin, registration_status
      FROM approaches
      WHERE api4com_call_row_id = @callId
      ORDER BY id DESC
      LIMIT 1
    `,
    { callId }
  );

  if (approach && (approach.registration_status ?? "final") === "final") {
    await recordDialAttemptFromApproach({
      approachId: approach.id,
      clientId: call.client_id,
      userId: approach.user_id,
      contactId: approach.contact_id ?? call.contact_id,
      productId: approach.product_id ?? call.product_id,
      api4comCallRowId: call.id,
      resultTypeId: approach.result_type_id,
      contactOutcomeTypeId: approach.contact_outcome_type_id
    });
    return;
  }

  const existing = await findAttemptByCall(call.id);
  let technicalSlug: string | null = null;
  if (call.technical_result_type_id) {
    const technical = await getTechnicalResultTypeById(call.technical_result_type_id);
    technicalSlug = technical?.slug ?? null;
  }

  const phoneId = await ensureClientPhoneId({
    clientId: call.client_id,
    contactId: call.contact_id,
    phoneDialed: call.phone_dialed
  });
  if (!phoneId) return;

  const unanswered = Boolean(technicalSlug && UNANSWERED_COUNT_SLUGS.has(technicalSlug));
  let policy: DialOccurrencePolicy = {
    counts: false,
    kind: technicalSlug === "call_failed" ? "technical_fail" : null,
    limit: 0,
    minIntervalMinutes: 0,
    limitAction: "exhaust_phone",
    associationId: null
  };

  if (unanswered) {
    const semContato = await get<{ id: number }>(
      "SELECT id FROM approach_result_types WHERE slug = 'sem_contato' AND status = 'active' LIMIT 1"
    );
    if (semContato) {
      policy = await resolveDialOccurrencePolicy({
        technicalTypeId: call.technical_result_type_id,
        commercialTypeId: semContato.id,
        contactOutcomeSlug: "nenhum_contato",
        technicalSlug,
        commercialSlug: "sem_contato"
      });
    }
  }

  let attemptId = existing?.id ?? null;
  if (!attemptId) {
    attemptId = await insertAttempt({
      phoneId,
      clientId: call.client_id,
      userId: call.user_id,
      callId: call.id,
      approachId: null,
      productId: call.product_id,
      policy,
      technicalSlug,
      commercialSlug: unanswered ? "sem_contato" : null,
      callOrigin: "manual",
      createdAt: call.ended_at
    });
    if (attemptId) await recordDialRoundTouch(call.client_id, phoneId);
  }

  if (attemptId && unanswered) {
    await applyPolicyOnce(attemptId, phoneId, policy);
  }

  await evaluateProspeccaoQueueAfterAttempt(call.client_id, call.product_id);
}

async function neutralizeDiscardedRegistration(input: {
  approachId: number;
  clientId: number;
  userId: number;
  contactId?: number | null;
  productId?: number | null;
  api4comCallRowId?: number | null;
}): Promise<void> {
  let phoneDialed: string | null = null;
  let endedAt: string | null = null;
  let technicalSlug: string | null = null;
  if (input.api4comCallRowId) {
    const call = await get<{
      technical_result_type_id: number | null;
      phone_dialed: string;
      ended_at: string | null;
    }>(
      "SELECT technical_result_type_id, phone_dialed, ended_at FROM api4com_calls WHERE id = @id",
      { id: input.api4comCallRowId }
    );
    phoneDialed = call?.phone_dialed ?? null;
    endedAt = call?.ended_at ?? null;
    if (call?.technical_result_type_id) {
      const technical = await getTechnicalResultTypeById(call.technical_result_type_id);
      technicalSlug = technical?.slug ?? null;
    }
  }

  const existing = input.api4comCallRowId
    ? await findAttemptByCall(input.api4comCallRowId)
    : await get<{ id: number }>(
        "SELECT id FROM phone_dial_attempts WHERE approach_id = @approachId",
        { approachId: input.approachId }
      );

  if (existing?.id) {
    await run(
      `
        UPDATE phone_dial_attempts SET
          approach_id = COALESCE(approach_id, @approachId),
          product_id = COALESCE(@productId, product_id),
          consumes_cycle = false,
          commercial_slug = @commercial,
          occurrence_applied = true
        WHERE id = @id
      `,
      {
        id: existing.id,
        approachId: input.approachId,
        productId: input.productId ?? null,
        commercial: DISCARD_REGISTRATION_SLUG
      }
    );
  } else {
    const phoneId = await ensureClientPhoneId({
      clientId: input.clientId,
      contactId: input.contactId,
      phoneDialed
    });
    if (phoneId) {
      const attemptId = await insertAttempt({
        phoneId,
        clientId: input.clientId,
        userId: input.userId,
        callId: input.api4comCallRowId ?? null,
        approachId: input.approachId,
        productId: input.productId ?? null,
        policy: {
          counts: false,
          kind: null,
          limit: 0,
          minIntervalMinutes: 0,
          limitAction: "exhaust_phone",
          associationId: null
        },
        technicalSlug,
        commercialSlug: DISCARD_REGISTRATION_SLUG,
        callOrigin: "manual",
        createdAt: endedAt ?? nowIso()
      });
      if (attemptId) {
        await run(
          "UPDATE phone_dial_attempts SET occurrence_applied = true, consumes_cycle = false WHERE id = @id",
          { id: attemptId }
        );
      }
    }
  }

  await evaluateProspeccaoQueueAfterAttempt(input.clientId, input.productId ?? null);
}

export async function recordDialAttemptFromApproach(input: {
  approachId: number;
  clientId: number;
  userId: number;
  contactId?: number | null;
  productId?: number | null;
  api4comCallRowId?: number | null;
  resultTypeId: number;
  contactOutcomeTypeId?: number | null;
}): Promise<void> {
  const commercial = await get<{ slug: string }>(
    "SELECT slug FROM approach_result_types WHERE id = @id",
    { id: input.resultTypeId }
  );
  if (isDiscardRegistrationSlug(commercial?.slug)) {
    await neutralizeDiscardedRegistration(input);
    return;
  }

  const dupApproach = await get<{ id: number; occurrence_applied: boolean; client_phone_id: number }>(
    "SELECT id, occurrence_applied, client_phone_id FROM phone_dial_attempts WHERE approach_id = @approachId",
    { approachId: input.approachId }
  );
  if (dupApproach?.occurrence_applied) return;

  let technicalSlug: string | null = null;
  let technicalTypeId: number | null = null;
  let phoneDialed: string | null = null;
  let endedAt: string | null = null;
  if (input.api4comCallRowId) {
    const call = await get<{
      technical_result_type_id: number | null;
      phone_dialed: string;
      ended_at: string | null;
    }>(
      "SELECT technical_result_type_id, phone_dialed, ended_at FROM api4com_calls WHERE id = @id",
      { id: input.api4comCallRowId }
    );
    phoneDialed = call?.phone_dialed ?? null;
    endedAt = call?.ended_at ?? null;
    technicalTypeId = call?.technical_result_type_id ?? null;
    if (call?.technical_result_type_id) {
      const t = await getTechnicalResultTypeById(call.technical_result_type_id);
      technicalSlug = t?.slug ?? null;
    }
  }
  let contactSlug: string | null = null;
  if (input.contactOutcomeTypeId) {
    const co = await getContactOutcomeTypeById(input.contactOutcomeTypeId);
    contactSlug = co?.slug ?? null;
  }

  const policy = await resolveDialOccurrencePolicy({
    technicalTypeId,
    commercialTypeId: input.resultTypeId,
    contactOutcomeSlug: contactSlug,
    technicalSlug,
    commercialSlug: commercial?.slug ?? null
  });

  const clientPhoneId = await ensureClientPhoneId({
    clientId: input.clientId,
    contactId: input.contactId,
    phoneDialed
  });
  if (!clientPhoneId) {
    await evaluateProspeccaoQueueAfterAttempt(input.clientId, input.productId);
    return;
  }

  const approachOrigin = await get<{ call_origin: string }>(
    "SELECT call_origin FROM approaches WHERE id = @id",
    { id: input.approachId }
  );
  const callOrigin = approachOrigin?.call_origin === "ia" ? "ia" : "manual";

  let attemptId: number | null = dupApproach?.id ?? null;
  let created = false;
  if (!attemptId && input.api4comCallRowId) {
    const byCall = await findAttemptByCall(input.api4comCallRowId);
    attemptId = byCall?.id ?? null;
  }

  if (attemptId) {
    await run(
      `
        UPDATE phone_dial_attempts SET
          approach_id = COALESCE(approach_id, @approachId),
          product_id = COALESCE(@productId, product_id),
          attempt_bucket = @bucket,
          occurrence_kind = @kind,
          consumes_cycle = @consumes,
          technical_slug = COALESCE(@tech, technical_slug),
          commercial_slug = @commercial,
          result_registration_association_id = @assocId,
          call_origin = @callOrigin
        WHERE id = @id
      `,
      {
        id: attemptId,
        approachId: input.approachId,
        productId: input.productId ?? null,
        bucket: policy.kind ?? "unknown",
        kind: policy.kind,
        consumes: policy.counts,
        tech: technicalSlug,
        commercial: commercial?.slug ?? null,
        assocId: policy.associationId,
        callOrigin
      }
    );
  } else {
    attemptId = await insertAttempt({
      phoneId: clientPhoneId,
      clientId: input.clientId,
      userId: input.userId,
      callId: input.api4comCallRowId ?? null,
      approachId: input.approachId,
      productId: input.productId ?? null,
      policy,
      technicalSlug,
      commercialSlug: commercial?.slug ?? null,
      callOrigin,
      createdAt: endedAt ?? nowIso()
    });
    created = Boolean(attemptId);
  }

  if (!attemptId) {
    await evaluateProspeccaoQueueAfterAttempt(input.clientId, input.productId);
    return;
  }

  await applyPolicyOnce(attemptId, clientPhoneId, policy);
  if (created) await recordDialRoundTouch(input.clientId, clientPhoneId);
  await evaluateProspeccaoQueueAfterAttempt(input.clientId, input.productId);
}

/** Número sem atendimento fica fora da discagem pelo intervalo da rodada (padrão 24h). */
export async function refreshUnansweredPhoneCooldowns(): Promise<void> {
  const { getCallStrategySettings } = await import("@/lib/call-strategy/settings");
  const settings = await getCallStrategySettings();
  const hours = Math.max(1, settings.round_interval_hours || 24);
  await run(
    `
      UPDATE client_phone_dial_state st
      SET
        next_eligible_at = last.created_at + (@hours * INTERVAL '1 hour'),
        status = CASE WHEN st.status = 'exhausted' THEN st.status ELSE 'waiting' END,
        updated_at = @now
      FROM (
        SELECT DISTINCT ON (client_phone_id)
          client_phone_id, created_at
        FROM phone_dial_attempts
        WHERE consumes_cycle = true
          AND COALESCE(occurrence_kind, attempt_bucket) IN ('no_contact', 'no_answer')
        ORDER BY client_phone_id, created_at DESC
      ) last
      WHERE st.client_phone_id = last.client_phone_id
        AND st.status <> 'exhausted'
        AND last.created_at + (@hours * INTERVAL '1 hour') > NOW()
        AND (
          st.next_eligible_at IS NULL
          OR st.next_eligible_at < last.created_at + (@hours * INTERVAL '1 hour')
        )
    `,
    { hours, now: nowIso() }
  );
}

/** Recupera ligações encerradas que ainda não entraram na estratégia. */
export async function ensureRecentEndedCallsCounted(limit = 60): Promise<void> {
  const rows = await all<{ id: number }>(
    `
      SELECT c.id
      FROM api4com_calls c
      WHERE c.ended_at IS NOT NULL
        AND c.client_id IS NOT NULL
        AND c.ended_at >= NOW() - INTERVAL '21 days'
        AND NOT EXISTS (
          SELECT 1 FROM phone_dial_attempts p WHERE p.api4com_call_id = c.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM warm_screen_execution_items wi WHERE wi.api4com_call_row_id = c.id
        )
      ORDER BY c.id DESC
      LIMIT @limit
    `,
    { limit }
  );
  for (const row of rows) {
    try {
      const { persistCallTechnicalResult } = await import("@/lib/api4com/persist-technical-result");
      await persistCallTechnicalResult(row.id);
      await recordDialAttemptFromEndedCall(row.id);
    } catch {
      /* uma ligação não pode impedir a fila */
    }
  }
}
