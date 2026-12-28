import Image from "next/image";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { ForcePasswordChangeForm } from "@/components/force-password-change-form";
import { requireApiPortalSession } from "@/lib/api-portal-auth";
import { resolveLoginRedirect } from "@/lib/password-change-paths";
import "@/app/login/login.css";

export const dynamic = "force-dynamic";

export default async function ApiPortalTrocarSenhaPage() {
  const user = await requireApiPortalSession();
  if (!user.must_change_password) {
    redirect((await resolveLoginRedirect(user.id, { apiPortal: true })) as Route);
  }

  return (
    <main className="api-portal api-portal--center">
      <div style={{ marginBottom: "1.5rem" }}>
        <Image
          src="/inlift-logo.png"
          alt="INLIFT CRM"
          width={214}
          height={32}
          priority
          style={{ height: "auto", width: "auto", maxHeight: "2rem" }}
        />
      </div>
      <div className="api-portal-login-card">
        <ForcePasswordChangeForm variant="api-portal" userEmail={user.email} />
      </div>
    </main>
  );
}