import type { Route } from "next";
import Link from "next/link";
import "@/app/login/login.css";

export const metadata = { title: "Privacidade — CRM Inlift" };

export default function PrivacidadePage() {
  return (
    <main className="login-page login-page--solo">
      <section className="login-page__auth">
        <div className="login-card login-privacy">
          <p className="login-form__eyebrow">Privacidade</p>
          <h1 className="login-form__title">Uso dos dados no CRM</h1>
          <p className="login-form__subtitle">
            O CRM Inlift é uma solução da Inlift Group para a operação comercial. Os dados de acesso e de clientes
            ficam no sistema para prospecção, agendamentos e acompanhamento do ciclo.
          </p>
          <p className="login-support">
            <Link href={"/login" as Route}>Voltar ao acesso</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
