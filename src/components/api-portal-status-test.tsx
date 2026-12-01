"use client";

import { useCallback, useEffect, useState } from "react";
import { INTEGRATION_3C_API_PREFIX } from "@/lib/integration-api/integration-3c-api-path";

export function ApiPortalStatusTest() {
  const [statusJson, setStatusJson] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [httpStatus, setHttpStatus] = useState<number | null>(null);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    setStatusJson(null);
    setHttpStatus(null);

    const tokenRes = await fetch("/api/integration-api/me/token");
    const tokenData = (await tokenRes.json()) as { token?: string | null; error?: string };
    if (!tokenRes.ok || !tokenData.token) {
      setLoading(false);
      setError(tokenData.error ?? "Não há token ativo para testar. Gere um token no admin.");
      return;
    }

    const res = await fetch(`${INTEGRATION_3C_API_PREFIX}/status`, {
      headers: { Authorization: `Bearer ${tokenData.token}` }
    });
    setHttpStatus(res.status);
    const body = await res.text();
    try {
      setStatusJson(JSON.stringify(JSON.parse(body), null, 2));
    } catch {
      setStatusJson(body);
    }
    if (!res.ok) {
      setError("A API respondeu com erro — confira o JSON abaixo.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  return (
    <div className="api-portal-panel">
      <h2>Teste de autenticação</h2>
      <p className="muted" style={{ margin: 0, color: "#a1a1aa", fontSize: "0.9rem", lineHeight: 1.45 }}>
        Chamada GET <code>{INTEGRATION_3C_API_PREFIX}/status</code> com o Bearer da sua conta.
      </p>
      {loading ? <p className="muted" style={{ marginTop: "0.75rem", color: "#a1a1aa" }}>Executando…</p> : null}
      {httpStatus !== null ? (
        <p style={{ marginTop: "0.75rem", fontSize: "0.9rem" }}>
          HTTP <strong>{httpStatus}</strong>
        </p>
      ) : null}
      {error ? (
        <div className="login-error" style={{ marginTop: "0.75rem" }}>
          {error}
        </div>
      ) : null}
      {statusJson ? <pre>{statusJson}</pre> : null}
      <button
        type="button"
        className="login-submit"
        style={{ marginTop: "1rem", width: "auto" }}
        disabled={loading}
        onClick={() => void run()}
      >
        Testar novamente
      </button>
    </div>
  );
}