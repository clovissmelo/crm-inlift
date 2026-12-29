import {
  answerConfirmationFromMetadata,
  callAnswerStillUnconfirmed,
  metadataWithAnswerConfirmation
} from "@/lib/api4com/answer-signals";
import { persistCallTechnicalResult } from "@/lib/api4com/persist-technical-result";
import { tryServerAutoRegisterNoContact } from "@/lib/attendance/auto-register-no-contact";
import { evaluateProspeccaoQueueAfterAttempt } from "@/lib/call-strategy/queue-eval";
import { get, nowIso, run } from "@/lib/db";

const AUTO_NO_CONTACT = "Sem contato (automático)";

type CallCorrectionRow = {
  id: number;
  user_id: number;
  client_id: number | null;
  product_id: number | null;
  answered_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  hangup_cause_label: string | null;
  hangup_cause_code: string | null;
  approach_id: number | null;
  commercial_snapshot: string | null;
  metadata_json: string | null;
};

async function loadCallForCorrection(callId: number): Promise<CallCorrectionRow | null> {
  return (
    (await get<CallCorrectionRow>(
      `
        SELECT c.id, c.user_id, c.client_id, c.product_id, c.answered_at, c.started_at, c.ended_at,
          c.hangup_cause_label, c.hangup_cause_code, c.approach_id, c.metadata_json,
          a.commercial_result_name_snapshot AS commercial_snapshot
        FROM api4com_calls c
        LEFT JOIN approaches a ON a.id = c.approach_id
        WHERE c.id = @id
      `,
      { id: callId }
    )) ?? null
  );
}

function actorMayCorrect(call: CallCorrectionRow, actor: { id: number; admin: boolean }): boolean {
  return actor.admin || call.user_id === actor.id;
}

/** Desfaz o sem contato automático para o complemento real poder ser gravado. */
async function undoAutomaticNoContact(call: CallCorrectionRow): Promise<void> {
  if (!call.approach_id || call.commercial_snapshot !== AUTO_NO_CONTACT) return;

  const attempt = await get<{
    id: number;
    client_phone_id: number;
    occurrence_applied: boolean;
    occurrence_kind: string | null;
  }>(
    `
      SELECT id, client_phone_id, occurrence_applied, occurrence_kind
      FROM phone_dial_attempts
      WHERE api4com_call_id = @callId
      LIMIT 1
    `,
    { callId: call.id }
  );

  if (attempt?.occurrence_applied && (attempt.occurrence_kind === "no_contact" || attempt.occurrence_kind === "no_answer")) {
    await run(
      `
        UPDATE client_phone_dial_state SET
          cycle_no_contact_count = GREATEST(0, COALESCE(cycle_no_contact_count, 0) - 1),
          cycle_no_answer_count = GREATEST(0, COALESCE(cycle_no_answer_count, 0) - 1),
          status = CASE
            WHEN status = 'exhausted' AND (
              COALESCE(last_occurrence_kind, '') IN ('no_contact', 'no_answer')
              OR COALESCE(exhaustion_reason, '') LIKE 'Limite no_contact%'
              OR COALESCE(exhaustion_reason, '') LIKE 'Limite no_answer%'
            ) THEN 'waiting'
            ELSE status
          END,
          exhausted_at = CASE
            WHEN status = 'exhausted' AND (
              COALESCE(last_occurrence_kind, '') IN ('no_contact', 'no_answer')
              OR COALESCE(exhaustion_reason, '') LIKE 'Limite no_contact%'
              OR COALESCE(exhaustion_reason, '') LIKE 'Limite no_answer%'
            ) THEN NULL
            ELSE exhausted_at
          END,
          needs_review = false,
          updated_at = @now
        WHERE client_phone_id = @phoneId
      `,
      { phoneId: attempt.client_phone_id, now: nowIso() }
    );
    await run(
      `
        UPDATE phone_dial_attempts SET
          approach_id = NULL,
          occurrence_applied = false,
          consumes_cycle = false,
          commercial_slug = NULL
        WHERE id = @id
      `,
      { id: attempt.id }
    );
  }

  await run(`UPDATE api4com_calls SET approach_id = NULL, updated_at = @now WHERE id = @id`, {
    id: call.id,
    now: nowIso()
  });
  await run(`DELETE FROM approaches WHERE id = @id`, { id: call.approach_id });

  if (call.client_id) {
    await evaluateProspeccaoQueueAfterAttempt(call.client_id, call.product_id);
  }
}

async function markAnsweredAndOpenComplement(callId: number): Promise<void> {
  const now = nowIso();
  await run(
    `
      UPDATE api4com_calls SET
        answered_at = COALESCE(answered_at, started_at, ended_at, @now),
        status = 'completed',
        result_pending = true,
        updated_at = @now
      WHERE id = @id
    `,
    { id: callId, now }
  );
  await persistCallTechnicalResult(callId);
  await run(
    `
      UPDATE api4com_calls SET
        result_pending = true,
        approach_id = NULL,
        updated_at = @now
      WHERE id = @id
    `,
    { id: callId, now: nowIso() }
  );
}

/** Grava atendimento enquanto a ligação ainda está aberta, para o roteiro e o desligamento seguirem como atendidos. */
async function markLiveCallAnswered(call: CallCorrectionRow): Promise<void> {
  const now = nowIso();
  await run(`UPDATE api4com_calls SET metadata_json = @meta, updated_at = @now WHERE id = @id`, {
    id: call.id,
    meta: metadataWithAnswerConfirmation(call.metadata_json, "answered"),
    now
  });
  await run(
    `
      UPDATE api4com_calls SET
        status = CASE WHEN status IN ('initiating', 'ringing') THEN 'in_progress' ELSE status END,
        answered_at = COALESCE(answered_at, started_at, @now),
        updated_at = @now
      WHERE id = @id AND ended_at IS NULL
    `,
    { id: call.id, now }
  );
}

/**
 * A BDR confirma que a ligação foi atendida.
 * Vale durante a ligação em curso, no desligamento ainda sem causa da operadora
 * e no sem contato automático já gravado.
 */
export async function confirmCallWasAnswered(
  callId: number,
  actor: { id: number; admin: boolean }
): Promise<{ call_id: number; owner_id: number }> {
  const call = await loadCallForCorrection(callId);
  if (!call || !actorMayCorrect(call, actor)) throw new Error("Chamada não encontrada.");
  if (!call.ended_at) {
    if (!call.answered_at) await markLiveCallAnswered(call);
    return { call_id: call.id, owner_id: call.user_id };
  }

  const automatic = call.commercial_snapshot === AUTO_NO_CONTACT;
  const confirmation = answerConfirmationFromMetadata(call.metadata_json);
  const unconfirmed = callAnswerStillUnconfirmed({
    answeredAt: call.answered_at,
    hangupCauseLabel: call.hangup_cause_label,
    hangupCauseCode: call.hangup_cause_code,
    confirmation
  });
  if (!automatic && !unconfirmed && call.approach_id) {
    throw new Error("Esta ligação já tem resultado comercial registrado.");
  }
  if (!automatic && !unconfirmed && call.answered_at) {
    await run(
      `UPDATE api4com_calls SET result_pending = true, updated_at = @now WHERE id = @id AND approach_id IS NULL`,
      { id: call.id, now: nowIso() }
    );
    return { call_id: call.id, owner_id: call.user_id };
  }
  if (!automatic && !unconfirmed) {
    throw new Error("Esta ligação já tem confirmação da telefonia.");
  }

  if (automatic) await undoAutomaticNoContact(call);
  await run(`UPDATE api4com_calls SET metadata_json = @meta, updated_at = @now WHERE id = @id`, {
    id: call.id,
    meta: metadataWithAnswerConfirmation(call.metadata_json, "answered"),
    now: nowIso()
  });
  await markAnsweredAndOpenComplement(call.id);
  return { call_id: call.id, owner_id: call.user_id };
}

/** A BDR confirma que ninguém atendeu. Aí o CRM registra sem contato, como nas outras ligações não atendidas. */
export async function confirmCallWasUnanswered(
  callId: number,
  actor: { id: number; admin: boolean }
): Promise<{ registered: boolean }> {
  const call = await loadCallForCorrection(callId);
  if (!call || !actorMayCorrect(call, actor)) throw new Error("Chamada não encontrada.");
  if (!call.ended_at) throw new Error("A ligação ainda não foi encerrada.");
  if (call.approach_id && call.commercial_snapshot === AUTO_NO_CONTACT) return { registered: true };
  if (call.approach_id) throw new Error("Esta ligação já tem resultado comercial registrado.");
  if (call.answered_at) throw new Error("A ligação já está marcada como atendida.");
  if (
    !callAnswerStillUnconfirmed({
      answeredAt: call.answered_at,
      hangupCauseLabel: call.hangup_cause_label,
      hangupCauseCode: call.hangup_cause_code,
      confirmation: answerConfirmationFromMetadata(call.metadata_json)
    })
  ) {
    throw new Error("A telefonia já informou o resultado desta ligação.");
  }

  const noAnswer = await get<{ id: number }>(
    "SELECT id FROM call_technical_result_types WHERE slug = 'no_answer' AND status = 'active' LIMIT 1"
  );
  if (!noAnswer) throw new Error("Resultado técnico de não atendimento indisponível.");

  await run(
    `
      UPDATE api4com_calls SET
        technical_result_type_id = @typeId,
        technical_inferred_at = @now,
        answered_at = NULL,
        metadata_json = @meta,
        updated_at = @now
      WHERE id = @id
    `,
    {
      id: call.id,
      typeId: noAnswer.id,
      meta: metadataWithAnswerConfirmation(call.metadata_json, "unanswered"),
      now: nowIso()
    }
  );

  const registered = await tryServerAutoRegisterNoContact(call.id);
  return { registered };
}

export async function callAllowsAnswerCorrection(callId: number): Promise<boolean> {
  const call = await loadCallForCorrection(callId);
  if (!call?.ended_at) return false;
  if (call.commercial_snapshot === AUTO_NO_CONTACT) return true;
  return callAnswerStillUnconfirmed({
    answeredAt: call.answered_at,
    hangupCauseLabel: call.hangup_cause_label,
    hangupCauseCode: call.hangup_cause_code,
    confirmation: answerConfirmationFromMetadata(call.metadata_json)
  });
}
