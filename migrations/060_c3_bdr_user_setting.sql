-- BDR responsável pelos leads enviados à fila C3 (valor = users.id em system_settings).

INSERT INTO system_settings (key, label, category, value, is_secret) VALUES
  (
    'c3_bdr_user_id',
    'Usuário BDR da fila C3 (BDR IA)',
    'integration_c3',
    NULL,
    false
  )
ON CONFLICT (key) DO NOTHING;