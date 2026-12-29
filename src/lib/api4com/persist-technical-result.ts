import { answerConfirmationFromMetadata, callAnswerStillUnconfirmed } from "@/lib/api4com/answer-signals";
import { normalizeCallScriptLog } from "@/lib/call-script-log";
import { listActiveTechnicalResultTypes, resolveTechnicalResultForCall } from "@/lib/classifications/technical-result";
import { get, nowIso, run } from "@/lib/db";

type CallSignals = {
  id: number;
  hangup_cause_code: string | null;
  hangup_cause_label: string | null;
  duration_seconds: number | null;
  answered_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  approach_id: number | null;
  script_flow_log: unknown;
};

/** Persiste resultado técnico normalizado + códigos originais do provedor. Não altera classificação BDR. */
export async function persistCallTechnicalResult(callId: number) {
  const row = await get<CallSignals & { metadata_json: string | null }>(
    `
      SELECT id, hangup_cause_code, hangup_cause_label, duration_seconds, answered_at, started_at, ended_at,
        approach_id, metadata_json, script_flow_log
      FROM api4com_calls WHERE id = @id
    `,
    { id: callId }
  );
  if (!row) return null;

  let isWarmScreen = false;
  try {
    const meta = JSON.parse(row.metadata_json ?? "{}") as Record<string, unknown>;
    isWarmScreen = meta.purpose === "warm_screen";
  } catch {
    isWarmScreen = false;
  }

  const scriptProvesAnswer = normalizeCallScriptLog(row.script_flow_log).length > 0;
  if (scriptProvesAnswer && !row.answered_at && row.ended_at) {
    const answeredAtFromScript = row.started_at ?? row.ended_at;
    await run(
      `
        UPDATE api4com_calls SET
          answered_at = COALESCE(answered_at, @answeredAt),
          updated_at = @now
        WHERE id = @id
      `,
      { id: callId, answeredAt: answeredAtFromScript, now: nowIso() }
    );
    row.answered_at = answeredAtFromScript;
  }

  const confirmation = answerConfirmationFromMetadata(row.metadata_json);
  // Duração zero só desfaz atendimento quando o roteiro não registrou conversa
  // e a BDR ainda não confirmou o atendimento. A duração de parede do desligamento
  // local inclui o tempo chamando e não entra aqui.
  const zeroDuration =
    row.ended_at != null &&
    Number(row.duration_seconds) === 0 &&
    !scriptProvesAnswer &&
    confirmation !== "answered";
  if (zeroDuration && row.answered_at) {
    await run(
      `
        UPDATE api4com_calls SET
          answered_at = NULL,
          updated_at = @now
        WHERE id = @id
      `,
      { id: callId, now: nowIso() }
    );
  }

  const answeredAt = zeroDuration ? null : row.answered_at;
  const answerUnconfirmed =
    Boolean(row.ended_at) &&
    !answeredAt &&
    callAnswerStillUnconfirmed({
      answeredAt,
      hangupCauseLabel: row.hangup_cause_label,
      hangupCauseCode: row.hangup_cause_code,
      confirmation
    });

  const resolved = answerUnconfirmed
    ? null
    : confirmation === "unanswered" && !answeredAt
      ? ((await listActiveTechnicalResultTypes()).find((t) => t.slug === "no_answer") ?? null)
      : await resolveTechnicalResultForCall({
          hangup_cause_code: row.hangup_cause_code,
          hangup_cause_label: row.hangup_cause_label,
          duration_seconds: row.duration_seconds,
          answered_at: answeredAt
        });
  // Ligação encerrada sem atendimento e sem causa da operadora: registra como falha, não fica “aguardando telefonia”.
  // Desligamento local sem confirmação fica sem resultado técnico até a operadora ou a BDR confirmar.
  const matched =
    resolved ??
    (row.ended_at && !answeredAt && !answerUnconfirmed
      ? ((await listActiveTechnicalResultTypes()).find((t) => t.slug === "call_failed") ?? null)
      : null);

  const now = nowIso();
  await run(
    `
      UPDATE api4com_calls SET
        technical_result_type_id = @typeId,
        technical_provider_code = @providerCode,
        technical_provider_label = @providerLabel,
        technical_inferred_at = @now,
        updated_at = @now
      WHERE id = @id
    `,
    {
      id: callId,
      typeId: matched?.id ?? null,
      providerCode: row.hangup_cause_code,
      providerLabel: row.hangup_cause_label,
      now
    }
  );

  if (row.approach_id && matched?.display_name) {
    await run(
      `
        UPDATE approaches SET technical_result_name_snapshot = @name
        WHERE id = @approachId
          AND (
            technical_result_name_snapshot IS NULL
            OR technical_result_name_snapshot = ''
            OR technical_result_name_snapshot IN ('Falha na ligação', 'Falha técnica', 'call_failed')
          )
      `,
      { approachId: row.approach_id, name: matched.display_name }
    );
  }

  if (
    !isWarmScreen &&
    row.ended_at &&
    !row.approach_id &&
    !answerUnconfirmed &&
    (zeroDuration || (matched && !matched.answered))
  ) {
    const { tryServerAutoRegisterNoContact } = await import("@/lib/attendance/auto-register-no-contact");
    await tryServerAutoRegisterNoContact(callId);
  }

  const ended = await get<{ ended_at: string | null }>(
    "SELECT ended_at FROM api4com_calls WHERE id = @id",
    { id: callId }
  );
  if (!isWarmScreen && ended?.ended_at) {
    try {
      const { recordDialAttemptFromEndedCall } = await import("@/lib/call-strategy/record-attempt");
      await recordDialAttemptFromEndedCall(callId);
    } catch {
      /* a estratégia não pode impedir o encerramento da ligação */
    }
  }

  return matched;
}
