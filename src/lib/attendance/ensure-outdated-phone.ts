import { all, get, nowIso, run } from "@/lib/db";
import { normalizeApi4comCalledNumber } from "@/lib/api4com/phone";
import { phoneDigits } from "@/lib/format";
import { OUTDATED_PHONE_SLUG } from "@/lib/attendance/outdated-phone";

function digitsOf(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  return normalizeApi4comCalledNumber(raw) ?? (phoneDigits(raw) || null);
}

export async function ensureOutdatedPhoneSchema(): Promise<void> {
  await run(`
    ALTER TABLE contacts
      ADD COLUMN IF NOT EXISTS phone_outdated BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS whatsapp_outdated BOOLEAN NOT NULL DEFAULT false
  `);
  await run(`ALTER TABLE client_phones ADD COLUMN IF NOT EXISTS outdated_at TIMESTAMPTZ`);

  await run(`
    INSERT INTO approach_result_types (
      slug, name, status, suggest_follow_up, lead_qualification,
      collect_notes, require_schedule_return, require_final_registration,
      ask_decision_maker, mark_phone_verified, allowed_next_actions,
      layer, description, sort_order
    )
    VALUES (
      'telefone_desatualizado',
      'Telefone desatualizado',
      'active',
      false,
      NULL,
      false,
      false,
      true,
      false,
      false,
      '["none"]'::jsonb,
      'commercial',
      'O número discado fica desatualizado e sai da estratégia até ser editado.',
      998
    )
    ON CONFLICT (slug) DO UPDATE SET
      name = EXCLUDED.name,
      status = 'active',
      layer = 'commercial',
      sort_order = EXCLUDED.sort_order,
      updated_at = NOW()
  `);

  await run(`
    INSERT INTO contact_commercial_compat (contact_outcome_type_id, commercial_result_type_id)
    SELECT co.id, cr.id
    FROM contact_outcome_types co
    JOIN approach_result_types cr ON cr.slug = 'telefone_desatualizado'
    WHERE co.status = 'active'
    ON CONFLICT DO NOTHING
  `);

  await run(`
    INSERT INTO result_registration_associations (
      call_technical_result_type_id,
      commercial_result_type_id,
      collect_notes,
      require_schedule_return,
      require_final_registration,
      ask_decision_maker,
      mark_phone_verified,
      allowed_next_actions,
      dial_counts_for_exhaustion,
      status
    )
    SELECT t.id, cr.id, false, false, true, false, false, '["none"]'::jsonb, false, 'active'
    FROM call_technical_result_types t
    JOIN approach_result_types cr ON cr.slug = '${OUTDATED_PHONE_SLUG}'
    WHERE t.status = 'active'
    ON CONFLICT (call_technical_result_type_id, commercial_result_type_id) DO UPDATE SET
      dial_counts_for_exhaustion = false,
      mark_phone_verified = false,
      status = 'active',
      updated_at = NOW()
  `);
}

export async function recomputeClientPhoneOutdated(clientId: number): Promise<void> {
  await ensureOutdatedPhoneSchema();
  const contacts = await all<{
    phone: string | null;
    whatsapp: string | null;
    phone_outdated: boolean;
    whatsapp_outdated: boolean;
  }>(
    `
      SELECT phone, whatsapp,
        COALESCE(phone_outdated, false) AS phone_outdated,
        COALESCE(whatsapp_outdated, false) AS whatsapp_outdated
      FROM contacts
      WHERE client_id = @clientId
    `,
    { clientId }
  );

  const outdatedDigits = new Set<string>();
  for (const contact of contacts) {
    const phoneDigitsValue = digitsOf(contact.phone);
    const whatsappDigits = digitsOf(contact.whatsapp);
    if (contact.phone_outdated && phoneDigitsValue) outdatedDigits.add(phoneDigitsValue);
    if (contact.whatsapp_outdated && whatsappDigits) outdatedDigits.add(whatsappDigits);
  }

  const phones = await all<{ id: number; phone_digits: string; outdated_at: string | null }>(
    "SELECT id, phone_digits, outdated_at FROM client_phones WHERE client_id = @clientId",
    { clientId }
  );
  const now = nowIso();
  for (const phone of phones) {
    const shouldBeOutdated = outdatedDigits.has(phone.phone_digits);
    if (shouldBeOutdated && !phone.outdated_at) {
      await run("UPDATE client_phones SET outdated_at = @now, updated_at = @now WHERE id = @id", {
        id: phone.id,
        now
      });
    } else if (!shouldBeOutdated && phone.outdated_at) {
      await run("UPDATE client_phones SET outdated_at = NULL, updated_at = @now WHERE id = @id", {
        id: phone.id,
        now
      });
    }
  }
}

export async function markDialedPhoneOutdated(input: {
  clientId: number;
  phoneDialed?: string | null;
  contactId?: number | null;
}): Promise<void> {
  await ensureOutdatedPhoneSchema();
  let digits = digitsOf(input.phoneDialed);
  if (!digits && input.contactId) {
    const contact = await get<{ phone: string | null; whatsapp: string | null }>(
      "SELECT phone, whatsapp FROM contacts WHERE id = @id AND client_id = @clientId",
      { id: input.contactId, clientId: input.clientId }
    );
    digits = digitsOf(contact?.phone) ?? digitsOf(contact?.whatsapp);
  }
  if (!digits) return;

  const contacts = await all<{
    id: number;
    phone: string | null;
    whatsapp: string | null;
  }>("SELECT id, phone, whatsapp FROM contacts WHERE client_id = @clientId", { clientId: input.clientId });

  for (const contact of contacts) {
    const phoneMatch = digitsOf(contact.phone) === digits;
    const whatsappMatch = digitsOf(contact.whatsapp) === digits;
    if (!phoneMatch && !whatsappMatch) continue;
    await run(
      `
        UPDATE contacts SET
          phone_outdated = CASE WHEN @phoneMatch THEN true ELSE phone_outdated END,
          whatsapp_outdated = CASE WHEN @whatsappMatch THEN true ELSE whatsapp_outdated END,
          updated_at = @now
        WHERE id = @id
      `,
      {
        id: contact.id,
        phoneMatch,
        whatsappMatch,
        now: nowIso()
      }
    );
  }

  const phoneRow = await get<{ id: number }>(
    "SELECT id FROM client_phones WHERE client_id = @clientId AND phone_digits = @digits",
    { clientId: input.clientId, digits }
  );
  if (phoneRow) {
    await run("UPDATE client_phones SET outdated_at = @now, updated_at = @now WHERE id = @id", {
      id: phoneRow.id,
      now: nowIso()
    });
  }

  await recomputeClientPhoneOutdated(input.clientId);
}

export async function clearOutdatedFlagsAfterPhoneEdit(input: {
  contactId: number;
  clientId: number;
  previousPhone: string | null;
  previousWhatsapp: string | null;
  nextPhone: string | null;
  nextWhatsapp: string | null;
}): Promise<void> {
  await ensureOutdatedPhoneSchema();
  const phoneChanged = digitsOf(input.previousPhone) !== digitsOf(input.nextPhone);
  const whatsappChanged = digitsOf(input.previousWhatsapp) !== digitsOf(input.nextWhatsapp);
  if (!phoneChanged && !whatsappChanged) return;

  await run(
    `
      UPDATE contacts SET
        phone_outdated = CASE WHEN @phoneChanged THEN false ELSE phone_outdated END,
        whatsapp_outdated = CASE WHEN @whatsappChanged THEN false ELSE whatsapp_outdated END,
        updated_at = @now
      WHERE id = @id
    `,
    {
      id: input.contactId,
      phoneChanged,
      whatsappChanged,
      now: nowIso()
    }
  );
  await recomputeClientPhoneOutdated(input.clientId);
}
