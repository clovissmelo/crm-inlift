"use client";

import { useCallback, useEffect, useState } from "react";

type Setting = {
  key: string;
  label: string;
  category: string;
  value: string | null;
};

const ANP_SETTING_KEYS = new Set(["lead_generation_simulation_default", "lead_discovery_provider"]);

/** Parâmetros técnicos ANP (simulação, provedor) — use dentro da página unificada ANP. */
export function AdminAnpParametersSettings() {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testDetails, setTestDetails] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/settings");
    const data = (await res.json()) as { settings: Setting[]; error?: string };
    if (!res.ok) {
      setError(data.error ?? "Erro ao carregar");
      setLoading(false);
      return;
    }
    const visible = data.settings.filter((s) => ANP_SETTING_KEYS.has(s.key));
    setSettings(visible);
    const initial: Record<string, string> = {};
    for (const s of visible) initial[s.key] = s.value ?? "";
    setDraft(initial);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settings: settings.map((s) => ({ key: s.key, value: draft[s.key]?.trim() || null }))
      })
    });
    setSaving(false);
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Erro ao salvar");
      return;
    }
    setMessage("Salvo.");
    void load();
  }

  function labelFor(key: string, fallback: string) {
    if (key === "lead_generation_simulation_default") {
      return "Modo simulação padrão (1 = sim, sem Google pago na geração)";
    }
    if (key === "lead_discovery_provider") {
      return "Provedor do motor de descoberta";
    }
    return fallback;
  }

  async function testAnpConnection() {
    setTesting(true);
    setError(null);
    setMessage(null);
    setTestDetails([]);
    try {
      const res = await fetch("/api/admin/anp/test", { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        probes?: Array<{ ok: boolean; name: string; detail: string }>;
      };
      const details = (data.probes ?? []).map((p) => `${p.ok ? "OK" : "Falha"} — ${p.name}: ${p.detail}`);
      setTestDetails(details);
      if (!res.ok || !data.ok) {
        setError(data.message ?? data.error ?? "Teste da ANP falhou");
        return;
      }
      setMessage(data.message ?? "Conexão ANP OK");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível testar a ANP");
    } finally {
      setTesting(false);
    }
  }

  return (
    <>
      {message ? <div className="alert alert-info">{message}</div> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      {testDetails.length ? (
        <ul className="muted" style={{ fontSize: "0.8125rem", margin: "0 0 1rem", paddingLeft: "1.2rem" }}>
          {testDetails.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}

      <div className="panel" style={{ marginBottom: "1rem" }}>
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Fontes ANP no sistema</h2>
        <ul className="muted" style={{ fontSize: "0.88rem", margin: 0, paddingLeft: "1.2rem" }}>
          <li>
            <strong>Revendedores (postos):</strong> API pública da ANP por município — sem URL extra no Admin.
          </li>
          <li>
            <strong>Distribuidoras:</strong> CSV dedicado via variável de ambiente{" "}
            <code>ANP_DISTRIBUTORS_DATA_URL</code> na Vercel (dados abertos ANP).
          </li>
          <li>
            <strong>Produto → segmento + fluxo:</strong> cadastro em Produtos; o segmento listado vem de Segmentos ANP.
          </li>
        </ul>
        <div style={{ marginTop: "0.85rem" }}>
          <button className="btn" type="button" disabled={testing} onClick={() => void testAnpConnection()}>
            {testing ? "Testando ANP…" : "Testar conexão com a ANP"}
          </button>
          <p className="muted" style={{ fontSize: "0.75rem", margin: "0.5rem 0 0" }}>
            Consulta 1 página em Canoas/RS na API pública e, se configurado, o CSV de distribuidoras.
          </p>
        </div>
      </div>

      {loading ? <p className="muted">Carregando…</p> : null}

      <form onSubmit={save}>
        <div className="panel" style={{ marginBottom: "1rem" }}>
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Parâmetros</h2>
          {settings.length === 0 && !loading ? (
            <p className="muted">Nenhuma variável cadastrada no banco para esta seção.</p>
          ) : null}
          {settings.map((s) => (
            <div key={s.key} className="field">
              <label className="label" htmlFor={s.key}>
                {labelFor(s.key, s.label)}
              </label>
              <input
                id={s.key}
                className="input"
                value={draft[s.key] ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, [s.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>

        <button className="btn btn-primary" type="submit" disabled={saving || loading}>
          {saving ? "Salvando…" : "Salvar"}
        </button>
      </form>
    </>
  );
}
