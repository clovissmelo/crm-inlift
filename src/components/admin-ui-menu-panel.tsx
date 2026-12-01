"use client";

import { useCallback, useEffect, useState } from "react";
import { PageIntro } from "@/components/page-intro";
import { UI_MENU_FEATURE_LABELS, UI_MENU_SETTINGS } from "@/lib/ui-menu-visibility-shared";

type FeatureKey = keyof typeof UI_MENU_SETTINGS;

const FEATURE_ORDER: FeatureKey[] = ["agendamentos", "aquecedor_leads", "negocios_convertidos"];

const FEATURE_HINT: Record<FeatureKey, string> = {
  agendamentos:
    "Oculta apenas o item do menu. Reuniões, Google Agenda e sincronização continuam ativos.",
  aquecedor_leads: "Oculta o aquecedor no menu. APIs e dados permanecem para uso futuro.",
  negocios_convertidos: "Oculta a tela de cadastro no menu. Dados de conversão continuam no banco."
};

export function AdminUiMenuPanel() {
  const [visible, setVisible] = useState<Record<FeatureKey, boolean>>({
    agendamentos: true,
    aquecedor_leads: true,
    negocios_convertidos: false
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/admin/ui-menu");
    if (!res.ok) {
      setError("Não foi possível carregar as opções.");
      setLoading(false);
      return;
    }
    const data = (await res.json()) as { features: Record<FeatureKey, boolean> };
    setVisible(data.features);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setSaving(true);
    setMessage(null);
    setError(null);
    const settings = FEATURE_ORDER.map((feature) => ({
      key: UI_MENU_SETTINGS[feature],
      value: visible[feature] ? "1" : "0"
    }));
    const res = await fetch("/api/admin/ui-menu", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings })
    });
    if (!res.ok) {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      setError(d.error ?? "Erro ao salvar.");
      setSaving(false);
      return;
    }
    setMessage("Preferências salvas. Atualize a página se o menu não refletir de imediato.");
    setSaving(false);
  }

  return (
    <div>
      <h1 className="page-title">Menu e telas</h1>
      <PageIntro>Liga ou desliga itens do menu lateral sem remover funcionalidades do sistema.</PageIntro>
      {loading ? <p className="muted">Carregando…</p> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      {message ? <div className="alert alert-success">{message}</div> : null}
      <ul className="admin-ui-menu-list panel" style={{ listStyle: "none", margin: 0, padding: "1rem" }}>
        {FEATURE_ORDER.map((feature) => (
          <li key={feature} style={{ marginBottom: "1rem" }}>
            <label style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={visible[feature]}
                onChange={(e) => setVisible((v) => ({ ...v, [feature]: e.target.checked }))}
                disabled={loading || saving}
              />
              <span>
                <strong>{UI_MENU_FEATURE_LABELS[feature]}</strong>
                <br />
                <span className="muted" style={{ fontSize: "0.85rem" }}>
                  {FEATURE_HINT[feature]}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-primary" disabled={loading || saving} onClick={() => void save()}>
        {saving ? "Salvando…" : "Salvar"}
      </button>
    </div>
  );
}