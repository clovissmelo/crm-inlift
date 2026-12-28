import Image from "next/image";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { ApiPortalLoginForm } from "@/components/api-portal-login-form";
import { getCurrentUser } from "@/lib/auth";
import { userHasConsultaApiProfile } from "@/lib/integration-api/tokens";
import { resolveLoginRedirect } from "@/lib/password-change-paths";
import "@/app/login/login.css";

export const dynamic = "force-dynamic";

export default async function ApiPortalLoginPage() {
  const user = await getCurrentUser();
  if (user && (await userHasConsultaApiProfile(user.id))) {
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
        <ApiPortalLoginForm />
      </div>
    </main>
  );
}