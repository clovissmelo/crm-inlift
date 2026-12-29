import { getCallById, hangUpCallForUser } from "@/lib/api4com/calls";
import { callRequiresComplementRegistration } from "@/lib/api4com/call-registration";
import { persistCallTechnicalResult } from "@/lib/api4com/persist-technical-result";
import { tryServerAutoRegisterNoContact } from "@/lib/attendance/auto-register-no-contact";
import { get, nowIso, run } from "@/lib/db";

export async function autoSettleApi4comCall(callId: number, userId: number): Promise<{
  registered: boolean;
  requires_complement: boolean;
}> {
  let row = await getCallById(callId);
  if (!row || row.user_id !== userId) throw new Error("Chamada não encontrada");

  // Falha da operadora pode derrubar o SIP sem webhook e sem desligar no CRM.
  // O complemento só abre depois que a ligação terminou na tela: encerra o registro para poder gravar a tentativa.
  if (!row.ended_at) {
    await hangUpCallForUser(callId, userId);
    row = (await getCallById(callId)) ?? row;
  }
  if (!row.ended_at) {
    const now = nowIso();
    await run(
      `
        UPDATE api4com_calls SET
          status = 'completed',
          ended_at = @now,
          duration_seconds = COALESCE(duration_seconds, 0),
          hangup_cause_label = COALESCE(hangup_cause_label, @msg),
          result_pending = true,
          updated_at = @now
        WHERE id = @id AND user_id = @userId AND ended_at IS NULL
      `,
      {
        id: callId,
        userId,
        now,
        msg: "Falha na ligação — a operadora encerrou sem confirmar o atendimento."
      }
    );
    row = (await getCallById(callId)) ?? row;
  }

  await persistCallTechnicalResult(callId);

  // Enquanto a ligação segue ativa, o BDR ainda pode estar no roteiro.
  const registered = row.ended_at ? await tryServerAutoRegisterNoContact(callId) : false;
  if (registered) {
    return { registered: true, requires_complement: false };
  }

  const { answerConfirmationFromMetadata, callAnswerStillUnconfirmed } = await import("@/lib/api4com/answer-signals");
  const unconfirmedRow = await getCallById(callId);
  if (
    unconfirmedRow?.ended_at &&
    callAnswerStillUnconfirmed({
      answeredAt: unconfirmedRow.answered_at,
      hangupCauseLabel: unconfirmedRow.hangup_cause_label,
      hangupCauseCode: unconfirmedRow.hangup_cause_code,
      confirmation: answerConfirmationFromMetadata(unconfirmedRow.metadata_json)
    })
  ) {
    return { registered: false, requires_complement: false };
  }

  const fresh = await get<{
    answered_at: string | null;
    technical_slug: string | null;
    duration_seconds: number | null;
    result_pending: boolean;
    approach_id: number | null;
    ended_at: string | null;
    client_id: number | null;
  }>(
    `
      SELECT c.answered_at, tr.slug AS technical_slug, c.duration_seconds, c.result_pending, c.approach_id,
        c.ended_at, c.client_id
      FROM api4com_calls c
      LEFT JOIN call_technical_result_types tr ON tr.id = c.technical_result_type_id
      WHERE c.id = @id
    `,
    { id: callId }
  );

  if (fresh?.approach_id) {
    return { registered: true, requires_complement: false };
  }

  const requires_complement = fresh
    ? callRequiresComplementRegistration({
        answered_at: fresh.answered_at,
        technical_slug: fresh.technical_slug,
        duration_seconds: fresh.duration_seconds
      })
    : false;

  if (fresh?.ended_at && !requires_complement && !fresh.approach_id) {
    const registeredNow = await tryServerAutoRegisterNoContact(callId);
    if (registeredNow) return { registered: true, requires_complement: false };
    // Sem lead vinculado não há complemento: a ligação não fica pendente.
    if (!fresh.client_id) {
      await run(
        `
          UPDATE api4com_calls SET result_pending = false, updated_at = @now
          WHERE id = @id AND approach_id IS NULL
        `,
        { id: callId, now: nowIso() }
      );
      return { registered: true, requires_complement: false };
    }
  }

  return { registered: false, requires_complement };
}
