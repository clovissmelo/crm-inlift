import { validateNextActionChoice, type ApproachNextActionKey } from "@/lib/approach-next-actions";
import {
  createIaApproach,
  markLeadContactPhoneVerified,
  shouldMarkPhoneVerifiedForApproach
} from "@/lib/approaches";
import { getContactOutcomeTypeById } from "@/lib/classifications/contact-commercial";
import { getTechnicalResultTypeById } from "@/lib/classifications/technical-result";
import { associationOverrides, mergeRegistrationRules } from "@/lib/classifications/registration-rules";
import { getActiveAssociationForPair } from "@/lib/classifications/result-associations";
import { getAttendanceRuleByCommercialTypeId } from "@/lib/attendance/rules-repo";
import { enforceRulesForAction } from "@/lib/attendance/operational-actions";
import { exitProspeccaoForProduct } from "@/lib/client-product-prospeccao";
import { validateThreeLayerApproach } from "@/lib/classifications/validate-approach-registration";
import { recordDialAttemptFromApproach } from "@/lib/call-strategy/record-attempt";
import { syncClientPhonesFromContacts } from "@/lib/call-strategy/client-phones";
import { exitProspeccaoCommercial } from "@/lib/call-strategy/queue-eval";
import { setContactAsPrimaryPhone } from "@/lib/contacts";
import { get, nowIso, run } from "@/lib/db";
import type { C3LigacaoInput } from "@/lib/integration-api/c3-schema";
import type { User } from "@/lib/types";

export class C3SubmitError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function mergeC3Notes(data: C3LigacaoInput): string | null {
  const parts: string[] = [];
  if (data.notes?.trim()) parts.push(data.notes.trim());
  if (data.summary?.trim()) parts.push(`[IA] ${data.summary.trim()}`);
  if (data.transcript?.trim()) parts.push(`Transcrição: ${data.transcript.trim().slice(0, 4000)}`);
  if (data.recording_url?.trim()) parts.push(`Gravação: ${data.recording_url.trim()}`);
  if (data.duration_seconds != null) parts.push(`Duração: ${data.duration_seconds}s`);
  return parts.length ? parts.join("\n\n") : null;
}

export async function submitC3Ligacao(integrationUser: User, data: C3LigacaoInput): Promise<{ approach_id: number }> {
  const registrationStatus = data.registration_status ?? "final";

  const dup = await get<{ id: number }>(
    "SELECT id FROM approaches WHERE external_call_id = @ext LIMIT 1",
    { ext: data.external_call_id }
  );
  if (dup) throw new C3SubmitError("Ligação já registrada (external_call_id duplicado).", 409);

  const client = await get<{ bdr_user_id: number | null }>("SELECT bdr_user_id FROM clients WHERE id = @id", {
    id: data.client_id
  });
  if (!client) throw new C3SubmitError("Cliente não encontrado.", 404);

  const approachUserId = client.bdr_user_id ?? integrationUser.id;

  const resultType = await get<{
    name: string;
    lead_qualification: string | null;
    allowed_next_actions: unknown;
    ask_decision_maker: boolean;
    mark_phone_verified: boolean;
    require_schedule_return: boolean;
    requires_meeting: boolean;
    collect_notes: boolean;
    require_final_registration: boolean;
    layer: string;
  }>(
    `SELECT name, lead_qualification, allowed_next_actions, ask_decision_maker, mark_phone_verified,
      require_schedule_return, requires_meeting, collect_notes, require_final_registration, layer
     FROM approach_result_types WHERE id = @id AND status = 'active'`,
    { id: data.result_type_id }
  );
  if (!resultType || resultType.layer !== "commercial") {
    throw new C3SubmitError("Resultado comercial inválido.", 400);
  }

  const technicalType = await getTechnicalResultTypeById(data.call_technical_result_type_id);
  if (!technicalType || technicalType.status !== "active") {
    throw new C3SubmitError("Resultado técnico inválido.", 400);
  }

  const associationRow = await getActiveAssociationForPair(data.call_technical_result_type_id, data.result_type_id);
  const attendanceRule = await getAttendanceRuleByCommercialTypeId(data.result_type_id);
  const enforced = attendanceRule ? enforceRulesForAction(attendanceRule.operational_action) : null;
  const effectiveRules = enforced ?? mergeRegistrationRules(resultType, associationOverrides(associationRow));

  const layerErr = await validateThreeLayerApproach({
    channel: "call",
    registration_status: registrationStatus,
    contact_outcome_type_id: data.contact_outcome_type_id,
    result_type_id: data.result_type_id,
    call_technical_result_type_id: data.call_technical_result_type_id,
    contacted_person_name: data.contacted_person_name,
    contacted_person_job_title: data.contacted_person_job_title,
    linked_contact_id: data.linked_contact_id
  });
  if (layerErr) throw new C3SubmitError(layerErr, 400);

  if (registrationStatus === "final") {
    if (effectiveRules.ask_decision_maker && typeof data.spoke_with_decision_maker !== "boolean") {
      throw new C3SubmitError("Informe spoke_with_decision_maker.", 400);
    }
    const nextValidation = validateNextActionChoice(
      {
        allowed_next_actions: effectiveRules.allowed_next_actions,
        require_schedule_return: effectiveRules.require_schedule_return
      },
      data.next_action.type as ApproachNextActionKey
    );
    if (nextValidation) throw new C3SubmitError(nextValidation, 400);
    if (effectiveRules.require_schedule_return && data.next_action.type !== "schedule_return") {
      throw new C3SubmitError("Este resultado exige agendamento de retorno.", 400);
    }
    if (effectiveRules.requires_meeting && data.next_action.type !== "schedule_meeting") {
      throw new C3SubmitError("Este resultado exige reunião.", 400);
    }
  }

  let contactSnapshot: string | null = null;
  if (data.contact_outcome_type_id) {
    const co = await getContactOutcomeTypeById(data.contact_outcome_type_id);
    contactSnapshot = co?.name ?? null;
  }

  const approachId = await createIaApproach({
    client_id: data.client_id,
    contact_id: data.contact_id,
    product_id: data.product_id,
    user_id: approachUserId,
    channel: "call",
    occurred_at: data.occurred_at,
    result_type_id: data.result_type_id,
    notes: mergeC3Notes(data),
    external_call_id: data.external_call_id,
    spoke_with_decision_maker: data.spoke_with_decision_maker,
    next_action: registrationStatus === "final" ? data.next_action : { type: "none" },
    contact_outcome_type_id: data.contact_outcome_type_id,
    contact_outcome_name_snapshot: contactSnapshot,
    commercial_result_name_snapshot: resultType.name,
    technical_result_name_snapshot: technicalType.display_name,
    contacted_person_name: data.contacted_person_name,
    contacted_person_job_title: data.contacted_person_job_title,
    contacted_person_notes: data.contacted_person_notes,
    linked_contact_id: data.linked_contact_id,
    registration_status: registrationStatus
  });

  if (
    registrationStatus === "final" &&
    (resultType.lead_qualification === "cold" ||
      resultType.lead_qualification === "warm" ||
      resultType.lead_qualification === "hot")
  ) {
    await run(
      `UPDATE clients SET lead_qualification = @qual, updated_at = @now WHERE id = @clientId`,
      { qual: resultType.lead_qualification, clientId: data.client_id, now: nowIso() }
    );
  }

  if (registrationStatus === "final") {
    await recordDialAttemptFromApproach({
      approachId,
      clientId: data.client_id,
      userId: approachUserId,
      contactId: data.contact_id,
      productId: data.product_id,
      resultTypeId: data.result_type_id,
      contactOutcomeTypeId: data.contact_outcome_type_id
    });

    if (enforced?.exit_prospeccao_product && data.product_id) {
      const reason =
        attendanceRule?.operational_action === "reuniao_agendada"
          ? "reuniao_agendada"
          : attendanceRule?.operational_action === "sem_interesse"
            ? "sem_interesse"
            : "commercial_close";
      await exitProspeccaoForProduct(data.client_id, data.product_id, reason);
    } else if (data.next_action.type === "close" && data.product_id) {
      await exitProspeccaoForProduct(data.client_id, data.product_id, "commercial_close");
    } else if (data.next_action.type === "close") {
      await exitProspeccaoCommercial(data.client_id, "commercial_close");
    }
  }

  if (
    registrationStatus === "final" &&
    data.spoke_with_decision_maker === true &&
    (data.linked_contact_id ?? data.contact_id)
  ) {
    const primaryContactId = data.linked_contact_id ?? data.contact_id;
    if (primaryContactId) {
      try {
        await setContactAsPrimaryPhone(primaryContactId);
        await syncClientPhonesFromContacts(data.client_id);
      } catch {
        /* ignore */
      }
    }
  }

  if (
    registrationStatus === "final" &&
    (await shouldMarkPhoneVerifiedForApproach({
      contact_id: data.contact_id,
      contact_outcome_type_id: data.contact_outcome_type_id,
      api4com_call_row_id: null,
      call_technical_result_type_id: data.call_technical_result_type_id
    }))
  ) {
    await markLeadContactPhoneVerified(data.client_id, data.contact_id);
  }

  return { approach_id: approachId };
}