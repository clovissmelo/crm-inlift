import { applyApproachNextAction } from "@/lib/approaches";
import { getContactOutcomeTypeById } from "@/lib/classifications/contact-commercial";
import { jsonUnauthorized, requireApiUser } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { approachCreateSchema } from "@/lib/validators";
import { isManagerOrAdmin } from "@/lib/warm-screen/api-auth";
import { recordDialAttemptFromApproach } from "@/lib/call-strategy/record-attempt";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const approachId = Number((await params).id);
  if (!Number.isFinite(approachId)) {
    return Response.json({ error: "Abordagem inválida." }, { status: 400 });
  }

  const row = await get<{
    id: number;
    user_id: number;
    client_id: number;
    contact_id: number | null;
    product_id: number | null;
    result_type_id: number | null;
    contact_outcome_type_id: number | null;
    contacted_person_name: string | null;
    contacted_person_job_title: string | null;
    spoke_with_decision_maker: boolean | null;
    notes: string | null;
    registration_status: string | null;
    api4com_call_row_id: number | null;
  }>(
    `
      SELECT id, user_id, client_id, contact_id, product_id, result_type_id, contact_outcome_type_id,
        contacted_person_name, contacted_person_job_title, spoke_with_decision_maker, notes,
        registration_status, api4com_call_row_id
      FROM approaches
      WHERE id = @id
    `,
    { id: approachId }
  );
  if (!row) return Response.json({ error: "Abordagem não encontrada." }, { status: 404 });
  if (!isManagerOrAdmin(user) && row.user_id !== user.id) {
    return Response.json({ error: "Sem permissão para abrir este complemento." }, { status: 403 });
  }
  return Response.json({ approach: row });
}

export async function PATCH(request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const approachId = Number((await params).id);
  if (!Number.isFinite(approachId)) {
    return Response.json({ error: "Abordagem inválida." }, { status: 400 });
  }

  const existing = await get<{ id: number; user_id: number; client_id: number; api4com_call_row_id: number | null }>(
    "SELECT id, user_id, client_id, api4com_call_row_id FROM approaches WHERE id = @id",
    { id: approachId }
  );
  if (!existing) return Response.json({ error: "Abordagem não encontrada." }, { status: 404 });
  if (!isManagerOrAdmin(user) && existing.user_id !== user.id) {
    return Response.json({ error: "Sem permissão para alterar este complemento." }, { status: 403 });
  }

  const parsed = approachCreateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  }
  const data = parsed.data;
  const registrationStatus = data.registration_status ?? "final";

  const resultType = await get<{ name: string }>(
    "SELECT name FROM approach_result_types WHERE id = @id AND status = 'active'",
    { id: data.result_type_id }
  );
  if (!resultType) return Response.json({ error: "Resultado inválido" }, { status: 400 });

  let contactSnapshot: string | null = null;
  if (data.contact_outcome_type_id) {
    const co = await getContactOutcomeTypeById(data.contact_outcome_type_id);
    contactSnapshot = co?.name ?? null;
  }

  await run(
    `
      UPDATE approaches SET
        contact_id = @contactId,
        product_id = @productId,
        result_type_id = @resultTypeId,
        contact_outcome_type_id = @contactOutcomeTypeId,
        contact_outcome_name_snapshot = @contactSnapshot,
        commercial_result_name_snapshot = @commercialSnapshot,
        contacted_person_name = @contactedPersonName,
        contacted_person_job_title = @contactedPersonJobTitle,
        spoke_with_decision_maker = @spokeWithDecisionMaker,
        notes = @notes,
        registration_status = @registrationStatus,
        linked_contact_id = @linkedContactId
      WHERE id = @id
    `,
    {
      id: approachId,
      contactId: data.contact_id ?? null,
      productId: data.product_id ?? null,
      resultTypeId: data.result_type_id,
      contactOutcomeTypeId: data.contact_outcome_type_id ?? null,
      contactSnapshot,
      commercialSnapshot: resultType.name,
      contactedPersonName: data.contacted_person_name ?? null,
      contactedPersonJobTitle: data.contacted_person_job_title ?? null,
      spokeWithDecisionMaker: data.spoke_with_decision_maker ?? null,
      notes: data.notes ?? null,
      registrationStatus,
      linkedContactId: data.contact_id ?? null
    }
  );

  if (registrationStatus === "final") {
    await applyApproachNextAction(existing.client_id, approachId, existing.user_id, data.next_action);
    await recordDialAttemptFromApproach({
      approachId,
      clientId: existing.client_id,
      userId: existing.user_id,
      contactId: data.contact_id ?? null,
      productId: data.product_id ?? null,
      api4comCallRowId: data.api4com_call_row_id ?? existing.api4com_call_row_id,
      resultTypeId: data.result_type_id,
      contactOutcomeTypeId: data.contact_outcome_type_id ?? null
    });
  }

  return Response.json({ id: approachId });
}
