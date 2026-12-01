"use client";

import { useCallback, useEffect, useState } from "react";
import { INTEGRATION_3C_API_PREFIX } from "@/lib/integration-api/integration-3c-api-path";
import { interpretApiResponse } from "@/lib/integration-api/api-portal-simulator";

export function ApiPortalCatalogView() {
  const [json, setJson] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hints, setHints] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [httpStatus, setHttpStatus] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setHints([]);
    setJson(null);
    setHttpStatus(null);

    const tokenRes = await fetch("/api/integration-api/me/token");
    const tokenData = (await tokenRes.json()) as { token?: string | null; error?: string };
    if (!tokenRes.ok || !tokenData.token) {
      setLoading(false);
      setError(tokenData.error ?? "Sem token ativo. Abra «Meu token» ou peça um novo token ao admin.");
      return;
    }

    const res = await fetch(`${INTEGRATION_3C_API_PREFIX}/catalogos`, {
      headers: { Authorization: `Bearer ${tokenData.token}`, Accept: "application/json" }
    });
    setHttpStatus(res.status);
    const text = await res.text();
    const interpreted = interpretApiResponse(res.status, text);
    if (!interpreted.ok) {
      setError(interpreted.title);
      setHints(interpreted.hints);
    }
    try {
      setJson(JSON.stringify(JSON.parse(text), null, 2));
    } catch {
      setJson(text || "(vazio)");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="api-portal-panel">
      <h2>Catálogos da API</h2>
      <p className="api-portal-simulator__lead">
        Consulta <code>GET {INTEGRATION_3C_API_PREFIX}/catalogos</code> usando o Bearer da sua sessão (sem abrir URL crua
        no navegador).
      </p>
      {loading ? <p style={{ color: "#a1a1aa", fontSize: "0.9rem" }}>Carregando…</p> : null}
      {httpStatus !== null ? (
        <p style={{ fontSize: "0.9rem", marginTop: "0.5rem" }}>
          HTTP <strong>{httpStatus}</strong>
        </p>
      ) : null}
      {error ? (
        <div className="login-error" style={{ marginTop: "0.5rem" }}>
          {error}
          {hints.length > 0 ? (
            <ul style={{ margin: "0.5rem 0 0", paddingLeft: "1.1rem" }}>
              {hints.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {json ? <pre className="api-portal-simulator__preview api-portal-simulator__preview--tall">{json}</pre> : null}
      <button type="button" className="login-submit" style={{ marginTop: "1rem", width: "auto" }} disabled={loading} onClick={() => void load()}>
        Atualizar
      </button>
    </div>
  );
}