-- Desligamento normal / cancelamento do originador não é falha técnica.

UPDATE call_technical_result_types
SET provider_rules = (
      COALESCE(provider_rules, '[]'::jsonb) ||
      '[{"codes":["16","21","487"],"labels":["NORMAL_CLEARING","NORMAL_UNSPECIFIED","ORIGINATOR_CANCEL","LOSE_RACE","CALL_REJECTED","REQUEST_TERMINATED"]}]'::jsonb
    ),
    updated_at = NOW()
WHERE slug = 'no_answer';

UPDATE call_technical_result_types
SET provider_rules = (
      SELECT COALESCE(jsonb_agg(rule), '[]'::jsonb)
      FROM jsonb_array_elements(COALESCE(provider_rules, '[]'::jsonb)) AS rule
      WHERE NOT (
        COALESCE(rule->'codes', '[]'::jsonb) ?| ARRAY['21', '487']
        OR COALESCE(rule->'labels', '[]'::jsonb) ?| ARRAY[
          'ORIGINATOR_CANCEL', 'LOSE_RACE', 'CALL_REJECTED', 'REQUEST_TERMINATED',
          'NORMAL_CLEARING', 'NORMAL_UNSPECIFIED'
        ]
      )
    ),
    updated_at = NOW()
WHERE slug = 'call_failed';

-- Roteiro preenchido implica atendimento.
UPDATE api4com_calls
SET answered_at = COALESCE(answered_at, started_at, ended_at, NOW()),
    updated_at = NOW()
WHERE answered_at IS NULL
  AND script_flow_log IS NOT NULL
  AND jsonb_typeof(script_flow_log) = 'array'
  AND jsonb_array_length(script_flow_log) > 0;

UPDATE api4com_calls c
SET technical_result_type_id = answered.id,
    updated_at = NOW()
FROM call_technical_result_types answered,
     call_technical_result_types failed
WHERE answered.slug = 'answered'
  AND failed.slug = 'call_failed'
  AND c.answered_at IS NOT NULL
  AND (
    c.technical_result_type_id IS NULL
    OR c.technical_result_type_id = failed.id
  );

UPDATE api4com_calls c
SET technical_result_type_id = no_answer.id,
    updated_at = NOW()
FROM call_technical_result_types no_answer,
     call_technical_result_types failed
WHERE no_answer.slug = 'no_answer'
  AND failed.slug = 'call_failed'
  AND c.answered_at IS NULL
  AND c.technical_result_type_id = failed.id
  AND (
    UPPER(COALESCE(c.hangup_cause_label, '')) ~ 'NORMAL_CLEARING|NORMAL_UNSPECIFIED|ORIGINATOR_CANCEL|LOSE_RACE|CALL_REJECTED|REQUEST_TERMINATED|ENCERRADA PELO'
    OR UPPER(COALESCE(c.technical_provider_label, '')) ~ 'NORMAL_CLEARING|NORMAL_UNSPECIFIED|ORIGINATOR_CANCEL|LOSE_RACE|CALL_REJECTED|REQUEST_TERMINATED'
    OR COALESCE(c.hangup_cause_code, '') IN ('16', '21', '487')
  );

UPDATE approaches a
SET technical_result_name_snapshot = CASE
      WHEN c.answered_at IS NOT NULL THEN answered.display_name
      ELSE no_answer.display_name
    END
FROM api4com_calls c,
     call_technical_result_types answered,
     call_technical_result_types no_answer
WHERE a.id = c.approach_id
  AND answered.slug = 'answered'
  AND no_answer.slug = 'no_answer'
  AND a.technical_result_name_snapshot IN ('Falha na ligação', 'Falha técnica', 'call_failed')
  AND (
    c.answered_at IS NOT NULL
    OR UPPER(COALESCE(c.hangup_cause_label, '')) ~ 'NORMAL_CLEARING|NORMAL_UNSPECIFIED|ORIGINATOR_CANCEL|LOSE_RACE|CALL_REJECTED|REQUEST_TERMINATED|ENCERRADA PELO'
    OR UPPER(COALESCE(c.technical_provider_label, '')) ~ 'NORMAL_CLEARING|NORMAL_UNSPECIFIED|ORIGINATOR_CANCEL|LOSE_RACE|CALL_REJECTED|REQUEST_TERMINATED'
    OR COALESCE(c.hangup_cause_code, '') IN ('16', '21', '487')
  );
