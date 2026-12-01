-- Permite recuperar token de integração (criptografado no servidor).

ALTER TABLE integration_api_tokens
  ADD COLUMN IF NOT EXISTS token_ciphertext TEXT;

COMMENT ON COLUMN integration_api_tokens.token_ciphertext IS
  'Token AES-GCM (token-crypto); usado para admin/self-service consultar após criação.';