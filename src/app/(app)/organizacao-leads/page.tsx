import { OrganizacaoLeadsView } from "@/components/organizacao-leads-view";
import { isAdmin } from "@/lib/admin";
import { requireUser } from "@/lib/auth";
import { loadCatalog } from "@/lib/catalog";
import { getConfiguredC3BdrUserSummary } from "@/lib/integration-api/c3-bdr-user";

export const dynamic = "force-dynamic";

export default async function OrganizacaoLeadsPage() {
  const user = await requireUser();
  const { products, bdrs } = await loadCatalog();
  const c3Bdr = await getConfiguredC3BdrUserSummary();
  return (
    <OrganizacaoLeadsView
      bdrs={bdrs}
      products={products.map((p) => ({ id: p.id, name: p.name }))}
      isAdmin={isAdmin(user)}
      c3Bdr={c3Bdr}
    />
  );
}
