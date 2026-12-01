import Link from "next/link";
import type { Route } from "next";
import { ApiPortalCatalogView } from "@/components/api-portal-catalog-view";
import { requireApiPortalUser } from "@/lib/api-portal-auth";

export const dynamic = "force-dynamic";

export default async function ApiPortalCatalogosPage() {
  await requireApiPortalUser();

  return (
    <div className="api-portal__shell">
      <Link href={"/api-portal" as Route} className="api-portal-back">
        ← Voltar ao portal
      </Link>
      <ApiPortalCatalogView />
    </div>
  );
}