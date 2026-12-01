import type { Route } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { serializeMenuAccessForClient } from "@/lib/access-menu";
import { resolveUserMenuAccess } from "@/lib/access-profiles";
import { requireUser } from "@/lib/auth";
import { CRM_FORCE_PASSWORD_PATH } from "@/lib/password-change-paths";
import { formatSpDateTime } from "@/lib/datetime";
import { getProspeccaoLeadsLastUpdatedAt } from "@/lib/prospeccao-meta";
import { getGloballyHiddenMenuKeys } from "@/lib/ui-menu-visibility";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (user.must_change_password) redirect(CRM_FORCE_PASSWORD_PATH);
  const menuAccess = serializeMenuAccessForClient(await resolveUserMenuAccess(user.id));
  const prospeccaoLeadsUpdatedAt = await getProspeccaoLeadsLastUpdatedAt();
  const prospeccaoLeadsUpdatedLabel = prospeccaoLeadsUpdatedAt
    ? formatSpDateTime(prospeccaoLeadsUpdatedAt)
    : null;
  const hiddenMenuKeys = [...(await getGloballyHiddenMenuKeys())];

  return (
    <AppShell
      user={user}
      menuAccess={menuAccess}
      hiddenMenuKeys={hiddenMenuKeys}
      prospeccaoLeadsUpdatedAt={prospeccaoLeadsUpdatedAt}
      prospeccaoLeadsUpdatedLabel={prospeccaoLeadsUpdatedLabel}
    >
      {children}
    </AppShell>
  );
}
