"use client";

import { ArrowRight, Eye, EyeOff, Lock } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  variant: "crm" | "api-portal";
  userEmail: string;
};

export function ForcePasswordChangeForm({ variant, userEmail }: Props) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isApiPortal = variant === "api-portal";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (password !== confirm) {
      setError("A confirmação não confere com a nova senha.");
      setLoading(false);
      return;
    }

    const res = await fetch("/api/auth/required-password-change", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        new_password: password,
        confirm_password: confirm,
        ...(isApiPortal ? { api_portal: true } : {})
      })
    });
    const data = (await res.json()) as { error?: string; redirect_to?: string };
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Não foi possível atualizar a senha.");
      return;
    }
    router.push((data.redirect_to ?? (isApiPortal ? "/api-portal" : "/dashboard")) as Route);
    router.refresh();
  }

  return (
    <form className="login-form" onSubmit={onSubmit}>
      <p className="login-form__eyebrow">{isApiPortal ? "API INTEGRAÇÃO" : "CRM INLIFT"}</p>
      <h1 className="login-form__title">Troca de senha obrigatória</h1>
      <p className="login-form__subtitle">
        Conta <strong>{userEmail}</strong> — defina uma nova senha pessoal para continuar.
      </p>

      {error ? <div className="login-error">{error}</div> : null}

      <div className="login-field">
        <label className="login-label" htmlFor="force-new-password">
          Nova senha
        </label>
        <div className="login-input-wrap">
          <span className="login-input-icon" aria-hidden>
            <Lock size={18} strokeWidth={1.75} />
          </span>
          <input
            id="force-new-password"
            className="login-input login-input--password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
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

      <div className="login-field">
        <label className="login-label" htmlFor="force-confirm-password">
          Confirmar nova senha
        </label>
        <div className="login-input-wrap">
          <span className="login-input-icon" aria-hidden>
            <Lock size={18} strokeWidth={1.75} />
          </span>
          <input
            id="force-confirm-password"
            className="login-input"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            minLength={8}
            required
          />
        </div>
      </div>

      <button className="login-submit" type="submit" disabled={loading}>
        <span>{loading ? "Salvando…" : "Salvar e continuar"}</span>
        {!loading ? (
          <span className="login-submit__arrow" aria-hidden>
            <ArrowRight size={20} strokeWidth={2.25} />
          </span>
        ) : null}
      </button>
    </form>
  );
}