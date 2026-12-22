-- Contadores da estratégia só podem ser aplicados uma vez por tentativa.
-- Tentativas já gravadas já atualizaram o estado do telefone.

ALTER TABLE phone_dial_attempts
  ADD COLUMN IF NOT EXISTS occurrence_applied BOOLEAN NOT NULL DEFAULT false;

UPDATE phone_dial_attempts
SET occurrence_applied = true
WHERE occurrence_applied = false;
