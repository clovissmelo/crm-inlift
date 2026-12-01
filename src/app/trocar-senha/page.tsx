import Image from "next/image";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { ForcePasswordChangeForm } from "@/components/force-password-change-form";
import { getCurrentUser } from "@/lib/auth";
import { resolveLoginRedirect } from "@/lib/password-change-paths";
import "@/app/login/login.css";

export const dynamic = "force-dynamic";

export default async function TrocarSenhaPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.must_change_password) {
    redirect((await resolveLoginRedirect(user.id)) as Route);
  }

  return (
    <main className="login-page">
      <section className="login-page__auth" style={{ gridColumn: "1 / -1", justifyContent: "center" }}>
        <div className="login-page__auth-stack">
          <div style={{ marginBottom: "1.25rem", textAlign: "center" }}>
            <Image src="/inlift-logo.png" alt="INLIFT" width={168} height={38} priority className="login-page__brand-mark" />
          </div>
          <div className="login-card">
            <ForcePasswordChangeForm variant="crm" userEmail={user.email} />
          </div>
        </div>
      </section>
    </main>
  );
}

export const metadata = { title: "Trocar senha — CRM Inlift" };