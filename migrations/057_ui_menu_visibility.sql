-- Visibilidade de itens do menu lateral (standby sem remover rotas)

INSERT INTO system_settings (key, label, category, value, is_secret) VALUES
  (
    'ui_menu_agendamentos',
    'Exibir Agendamentos no menu lateral',
    'ui_menu',
    '1',
    false
  ),
  (
    'ui_menu_aquecedor_leads',
    'Exibir Aquecedor de leads no menu lateral',
    'ui_menu',
    '1',
    false
  ),
  (
    'ui_menu_negocios_convertidos',
    'Exibir Negócios convertidos no menu lateral',
    'ui_menu',
    '0',
    false
  )
ON CONFLICT (key) DO NOTHING;