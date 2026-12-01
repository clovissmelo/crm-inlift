"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

export function IntegrationApiSelfAccess() {
  const [token, setToken] = useState<string | null>(null);
  const [prefix, setPrefix] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/integration-api/me/token");
    const data = (await res.json()) as { token?: string | null; token_prefix?: string; message?: string; error?: string };
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Não foi possível carregar o token.");
      return;
    }
    setToken(data.token ?? null);
    setPrefix(data.token_prefix ?? null);
    setMessage(data.message ?? null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function copyToken() {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setMessage("Token copiado.");
    } catch {
      setMessage("Selecione e copie manualmente.");
    }
  }

  return (
    <div className="panel" style={{ padding: "1.25rem", maxWidth: "40rem" }}>
      <h1 className="page-title">Acesso API 3C</h1>
      <p className="muted">
        Use o token abaixo no cabeçalho <code>Authorization: Bearer …</code>. Documentação em{" "}
        <Link href="/docs">/docs</Link> (também pública em <code>api.inliftcrm.com.br/docs</code>).
      </p>
      {loading ? <p className="muted">Carregando…</p> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      {message && !error ? <div className="alert alert-info">{message}</div> : null}
      {token ? (
        <>
          {prefix ? (
            <p className="muted" style={{ marginBottom: "0.5rem" }}>
              Prefixo: …{prefix}
            </p>
          ) : null}
          <code style={{ display: "block", wordBreak: "break-all", padding: "0.75rem", background: "var(--panel)" }}>
            {token}
          </code>
          <button type="button" className="btn btn-primary" style={{ marginTop: "0.75rem" }} onClick={() => void copyToken()}>
            Copiar token
          </button>
        </>
      ) : null}
      {!loading && !token && !error ? (
        <p className="muted">Sem token recuperável. Um administrador pode gerar «Novo token» em Admin → Integração API (3C).</p>
      ) : null}
    </div>
  );
}