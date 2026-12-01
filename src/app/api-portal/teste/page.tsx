import Link from "next/link";
import type { Route } from "next";
import { ApiPortalStatusTest } from "@/components/api-portal-status-test";
import { requireApiPortalUser } from "@/lib/api-portal-auth";

export const dynamic = "force-dynamic";

export default async function ApiPortalTestPage() {
  await requireApiPortalUser();

  return (
    <div className="api-portal__shell">
      <Link href={"/api-portal" as Route} className="api-portal-back">
        ← Voltar ao portal
      </Link>
      <ApiPortalStatusTest />
    </div>
  );
}