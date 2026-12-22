import { run } from "@/lib/db";

/** Garante o resultado "Descartar registro" mesmo se a migração ainda não tiver rodado. */
export async function ensureDiscardRegistrationCatalog(): Promise<void> {
  await run(`
    INSERT INTO approach_result_types (
      slug, name, status, suggest_follow_up, lead_qualification,
      collect_notes, require_schedule_return, require_final_registration,
      ask_decision_maker, mark_phone_verified, allowed_next_actions,
      layer, description, sort_order
    )
    VALUES (
      'descartar_registro',
      'Descartar registro',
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
      'Guarda a ligação no histórico sem contabilizar na estratégia.',
      999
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
    JOIN approach_result_types cr ON cr.slug = 'descartar_registro'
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
    SELECT
      t.id,
      cr.id,
      false,
      false,
      true,
      false,
      false,
      '["none"]'::jsonb,
      false,
      'active'
    FROM call_technical_result_types t
    JOIN approach_result_types cr ON cr.slug = 'descartar_registro'
    WHERE t.status = 'active'
    ON CONFLICT (call_technical_result_type_id, commercial_result_type_id) DO UPDATE SET
      dial_counts_for_exhaustion = false,
      status = 'active',
      updated_at = NOW()
  `);
}
