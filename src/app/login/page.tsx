import Image from "next/image";
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  Handshake,
  Layers,
  Target,
  Users
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { getCurrentUser } from "@/lib/auth";
import { resolveLoginRedirect } from "@/lib/password-change-paths";
import "./login.css";

export const dynamic = "force-dynamic";

const PIPELINE = [
  { icon: Users, label: "Novos leads" },
  { icon: Handshake, label: "Em negociação" },
  { icon: CheckCircle2, label: "Negócios fechados" }
] as const;

const FEATURES = [
  { icon: Target, label: "Prospecção" },
  { icon: Calendar, label: "Agendamentos" },
  { icon: Layers, label: "Gestão do ciclo" },
  { icon: BarChart3, label: "Resultados" }
] as const;

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect((await resolveLoginRedirect(user.id)) as Route);

  return (
    <main className="login-page">
      <header className="login-page__top">
        <Image
          src="/inlift-logo.png"
          alt="INLIFT CRM"
          width={240}
          height={36}
          className="login-page__brand-mark"
          priority
        />
        <p className="login-page__solution">Uma solução Inlift Group</p>
      </header>

      <div className="login-page__body">
        <section className="login-page__hero" aria-label="Sobre o CRM">
          <h1 className="login-page__headline">
            <span className="login-page__headline-line">Relacionamentos que</span>
            <span className="login-page__headline-line login-page__headline-line--accent">geram negócios.</span>
          </h1>
          <p className="login-page__subhead">Sua operação comercial em um só lugar.</p>

          <ol className="login-page__pipeline">
            {PIPELINE.map(({ icon: Icon, label }, index) => (
              <li key={label} className="login-page__pipeline-item">
                <span className="login-page__pipeline-card">
                  <Icon size={22} strokeWidth={1.75} aria-hidden />
                  <span>{label}</span>
                </span>
                {index < PIPELINE.length - 1 ? <span className="login-page__pipeline-link" aria-hidden /> : null}
              </li>
            ))}
          </ol>

          <ul className="login-page__features">
            {FEATURES.map(({ icon: Icon, label }) => (
              <li key={label} className="login-page__feature">
                <Icon size={22} strokeWidth={1.75} aria-hidden />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="login-page__auth" aria-label="Acesso ao sistema">
          <div className="login-card">
            <LoginForm />
          </div>
        </section>
      </div>

      <footer className="login-page__footer">
        <p>© 2026 Inlift Group. Todos os direitos reservados.</p>
        <Link href="/privacidade">Privacidade</Link>
      </footer>
    </main>
  );
}
