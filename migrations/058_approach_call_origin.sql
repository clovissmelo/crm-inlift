-- Origem da ligação: manual (API4COM / CRM) vs IA (integração C3)

ALTER TABLE approaches
  ADD COLUMN IF NOT EXISTS call_origin TEXT NOT NULL DEFAULT 'manual'
    CHECK (call_origin IN ('manual', 'ia'));

ALTER TABLE phone_dial_attempts
  ADD COLUMN IF NOT EXISTS call_origin TEXT NOT NULL DEFAULT 'manual'
    CHECK (call_origin IN ('manual', 'ia'));

CREATE INDEX IF NOT EXISTS idx_approaches_call_origin ON approaches (call_origin, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_phone_dial_attempts_origin ON phone_dial_attempts (call_origin, created_at DESC);

UPDATE approaches SET call_origin = 'manual' WHERE call_origin IS NULL;
UPDATE phone_dial_attempts SET call_origin = 'manual' WHERE call_origin IS NULL;