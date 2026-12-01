ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN users.must_change_password IS
  'Quando true, o usuário só pode usar troca de senha obrigatória após login (CRM ou portal API).';