-- Telefone desatualizado: permanece no cadastro, sai das ligações e da estratégia.

ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS phone_outdated BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_outdated BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE client_phones
  ADD COLUMN IF NOT EXISTS outdated_at TIMESTAMPTZ;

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
  description = EXCLUDED.description,
  sort_order = EXCLUDED.sort_order,
  collect_notes = false,
  require_schedule_return = false,
  ask_decision_maker = false,
  mark_phone_verified = false,
  allowed_next_actions = EXCLUDED.allowed_next_actions,
  updated_at = NOW();

INSERT INTO contact_commercial_compat (contact_outcome_type_id, commercial_result_type_id)
SELECT co.id, cr.id
FROM contact_outcome_types co
JOIN approach_result_types cr ON cr.slug = 'telefone_desatualizado'
WHERE co.status = 'active'
ON CONFLICT DO NOTHING;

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
JOIN approach_result_types cr ON cr.slug = 'telefone_desatualizado'
WHERE t.status = 'active'
ON CONFLICT (call_technical_result_type_id, commercial_result_type_id) DO UPDATE SET
  dial_counts_for_exhaustion = false,
  mark_phone_verified = false,
  status = 'active',
  updated_at = NOW();
