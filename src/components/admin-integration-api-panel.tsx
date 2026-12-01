"use client";

import { useCallback, useEffect, useState } from "react";
import { PageIntro } from "@/components/page-intro";
import type { IntegrationApiUserRow } from "@/lib/integration-api/tokens";

type C3BdrOption = { id: number; name: string; email: string };

export function AdminIntegrationApiPanel() {
  const [users, setUsers] = useState<IntegrationApiUserRow[]>([]);
  const [bdrs, setBdrs] = useState<C3BdrOption[]>([]);
  const [c3BdrId, setC3BdrId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [generatedPassword, setGeneratedPassword] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    token_label: "Produção",
    password: "",
    force_password_change_on_login: true
  });
  const [saving, setSaving] = useState(false);
  const [savingC3Bdr, setSavingC3Bdr] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/admin/integration-api-users");
    if (!res.ok) {
      setError("Não foi possível listar usuários de API.");
      setLoading(false);
      return;
    }
    const data = (await res.json()) as { users: IntegrationApiUserRow[] };
    setUsers(data.users ?? []);
    setLoading(false);
  }, []);

  const loadC3Bdr = useCallback(async () => {
    const res = await fetch("/api/admin/c3-bdr");
    if (!res.ok) return;
    const data = (await res.json()) as {
      configured: C3BdrOption | null;
      bdrs: C3BdrOption[];
    };
    setBdrs(data.bdrs ?? []);
    setC3BdrId(data.configured ? String(data.configured.id) : "");
  }, []);

  useEffect(() => {
    void load();
    void loadC3Bdr();
  }, [load, loadC3Bdr]);

  async function saveC3Bdr() {
    setSavingC3Bdr(true);
    setError(null);
    setMessage(null);
    const res = await fetch("/api/admin/c3-bdr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: c3BdrId ? Number(c3BdrId) : null })
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setSavingC3Bdr(false);
    if (!res.ok) {
      setError(data.error ?? "Não foi possível salvar a BDR IA.");
      return;
    }
    setMessage("BDR IA (fila 3C) atualizada.");
    void loadC3Bdr();
  }

  async function createUser() {
    setSaving(true);
    setMessage(null);
    setError(null);
    setNewToken(null);
    setGeneratedPassword(null);
    const res = await fetch("/api/admin/integration-api-users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        email: form.email,
        token_label: form.token_label,
        ...(form.password.trim() ? { password: form.password.trim() } : {}),
        force_password_change_on_login: form.force_password_change_on_login
      })
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      token?: string;
      generated_password?: string | null;
    };
    if (!res.ok) {
      setError(data.error ?? "Erro ao criar.");
      setSaving(false);
      return;
    }
    setNewToken(data.token ?? null);
    setGeneratedPassword(data.generated_password ?? null);
    setMessage("Usuário criado. Token consultável depois em «Ver token» ou em /integracao-api/acesso.");
    setForm({ name: "", email: "", token_label: "Produção", password: "", force_password_change_on_login: true });
    setSaving(false);
    void load();
  }

  async function rotateToken(userId: number) {
    setMessage(null);
    setNewToken(null);
    const res = await fetch(`/api/admin/integration-api-users/${userId}/tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "Rotacionado" })
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; token?: string };
    if (!res.ok) {
      setError(data.error ?? "Erro ao gerar token.");
      return;
    }
    setNewToken(data.token ?? null);
    setMessage("Novo token gerado.");
    void load();
  }

  async function revealToken(tokenId: number) {
    setError(null);
    const res = await fetch(`/api/admin/integration-api-tokens/${tokenId}/reveal`);
    const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
    if (!res.ok) {
      setError(data.error ?? "Não foi possível ler o token.");
      return;
    }
    setNewToken(data.token ?? null);
    setGeneratedPassword(null);
    setMessage("Token ativo (você pode copiar abaixo).");
  }

  async function revokeToken(tokenId: number) {
    if (!confirm("Revogar este token? Integrações que o usam deixarão de funcionar.")) return;
    const res = await fetch(`/api/admin/integration-api-tokens/${tokenId}`, { method: "PATCH" });
    if (!res.ok) {
      setError("Não foi possível revogar.");
      return;
    }
    setMessage("Token revogado.");
    void load();
  }

  return (
    <div>
      <h1 className="page-title">Integração API (3C)</h1>
      <PageIntro>
        Cria usuários com perfil <strong>Consulta de API</strong> e token Bearer. Documentação em <a href="/docs">/docs</a>.
        O integrador pode entrar com e-mail/senha em <a href="/integracao-api/acesso">/integracao-api/acesso</a> e ver o
        token. Admin pode usar <strong>Ver token</strong> a qualquer momento (após migração 061).
      </PageIntro>

      {error ? <div className="alert alert-error">{error}</div> : null}
      {message ? <div className="alert alert-success">{message}</div> : null}
      {newToken ? (
        <div className="panel" style={{ padding: "1rem", marginBottom: "1rem" }}>
          <p className="label">Token API</p>
          <code style={{ wordBreak: "break-all", display: "block" }}>{newToken}</code>
          {generatedPassword ? (
            <p className="muted" style={{ marginTop: "0.75rem", marginBottom: 0 }}>
              Senha de login gerada (guarde): <code>{generatedPassword}</code>
            </p>
          ) : null}
        </div>
      ) : null}

      <section className="panel" style={{ padding: "1rem", marginBottom: "1.25rem" }}>
        <h2 style={{ marginTop: 0 }}>BDR IA (fila 3C)</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Usuário BDR responsável pelos leads enviados em <strong>Organizar leads → Enviar para BDR IA</strong>. Use uma
          BDR real (perfil BDR) para métricas; o token da API é independente.
        </p>
        <label className="label">
          BDR responsável pela discagem IA
          <select className="select" value={c3BdrId} onChange={(e) => setC3BdrId(e.target.value)}>
            <option value="">— Não configurado —</option>
            {bdrs.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn btn-primary"
          style={{ marginTop: "0.75rem" }}
          disabled={savingC3Bdr}
          onClick={() => void saveC3Bdr()}
        >
          {savingC3Bdr ? "Salvando…" : "Salvar BDR IA"}
        </button>
      </section>

      <section className="panel" style={{ padding: "1rem", marginBottom: "1.25rem" }}>
        <h2 style={{ marginTop: 0 }}>Novo usuário de API</h2>
        <div className="field-grid" style={{ gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <label className="label">
            Nome
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Ex.: 3C Produção"
            />
          </label>
          <label className="label">
            E-mail técnico
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="c3@integracao.suaempresa"
            />
          </label>
          <label className="label">
            Rótulo do token
            <input
              className="input"
              value={form.token_label}
              onChange={(e) => setForm((f) => ({ ...f, token_label: e.target.value }))}
            />
          </label>
          <label className="label" style={{ gridColumn: "1 / -1" }}>
            Senha de login (opcional, mín. 8 caracteres)
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              placeholder="Defina para a 3C acessar /integracao-api/acesso"
            />
          </label>
          <label className="label" style={{ gridColumn: "1 / -1", display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <input
              type="checkbox"
              checked={form.force_password_change_on_login}
              onChange={(e) => setForm((f) => ({ ...f, force_password_change_on_login: e.target.checked }))}
            />
            Obrigar troca de senha no próximo login (recomendado se a senha for temporária)
          </label>
        </div>
        <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void createUser()}>
          {saving ? "Criando…" : "Criar usuário e token"}
        </button>
      </section>

      <section className="panel" style={{ padding: "1rem" }}>
        <h2 style={{ marginTop: 0 }}>Usuários existentes</h2>
        {loading ? <p className="muted">Carregando…</p> : null}
        {!loading && users.length === 0 ? <p className="muted">Nenhum usuário de API.</p> : null}
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {users.map((u) => (
            <li
              key={u.user_id}
              style={{
                borderBottom: "1px solid var(--border)",
                padding: "0.75rem 0",
                display: "flex",
                flexWrap: "wrap",
                gap: "0.75rem",
                alignItems: "center",
                justifyContent: "space-between"
              }}
            >
              <h3 style={{ margin: 0, flex: "1 1 200px" }}>
                {u.name} <span className="muted">({u.email})</span>
              </h3>
              <span className="muted" style={{ fontSize: "0.85rem" }}>
                {u.token_prefix ? `Token …${u.token_prefix}` : "Sem token ativo"}
                {u.last_used_at ? ` · Último uso ${u.last_used_at}` : ""}
              </span>
              <span>
                {u.token_id ? (
                  <button type="button" className="btn" onClick={() => void revealToken(u.token_id!)}>
                    Ver token
                  </button>
                ) : null}
                <button type="button" className="btn" style={{ marginLeft: u.token_id ? 8 : 0 }} onClick={() => void rotateToken(u.user_id)}>
                  Novo token
                </button>
                {u.token_id ? (
                  <button
                    type="button"
                    className="btn"
                    style={{ marginLeft: 8 }}
                    onClick={() => void revokeToken(u.token_id!)}
                  >
                    Revogar
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}