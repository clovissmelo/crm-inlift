"use client";

import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function ApiPortalLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, api_portal: true })
    });
    const data = (await res.json()) as { error?: string; redirect_to?: string };
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Não foi possível entrar.");
      return;
    }
    router.push((data.redirect_to ?? "/api-portal") as Route);
    router.refresh();
  }

  return (
    <form className="login-form" onSubmit={onSubmit}>
      <p className="login-form__eyebrow">API INTEGRAÇÃO 3C</p>
      <h1 className="login-form__title">Portal da API</h1>
      <p className="login-form__subtitle">Acesso restrito ao perfil Consulta de API.</p>

      {error ? <div className="login-error">{error}</div> : null}

      <div className="login-field">
        <label className="login-label" htmlFor="api-portal-email">
          E-mail
        </label>
        <div className="login-input-wrap">
          <span className="login-input-icon" aria-hidden>
            <Mail size={18} strokeWidth={1.75} />
          </span>
          <input
            id="api-portal-email"
            className="login-input"
            type="email"
            autoComplete="username"
            placeholder="integracao@empresa.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="login-field">
        <label className="login-label" htmlFor="api-portal-password">
          Senha
        </label>
        <div className="login-input-wrap">
          <span className="login-input-icon" aria-hidden>
            <Lock size={18} strokeWidth={1.75} />
          </span>
          <input
            id="api-portal-password"
            className="login-input login-input--password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Sua senha"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="button"
            className="login-input-toggle"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>

      <button className="login-submit" type="submit" disabled={loading}>
        <span>{loading ? "Entrando…" : "Entrar no portal"}</span>
        {!loading ? (
          <span className="login-submit__arrow" aria-hidden>
            <ArrowRight size={20} strokeWidth={2.25} />
          </span>
        ) : null}
      </button>

      <p className="login-support">
        Documentação pública em <a href="/docs">/docs</a> (sem login). Dúvidas: administrador Inlift.
      </p>
    </form>
  );
}