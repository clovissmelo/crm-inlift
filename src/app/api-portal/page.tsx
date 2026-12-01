import { ApiPortalHub } from "@/components/api-portal-hub";
import { requireApiPortalUser } from "@/lib/api-portal-auth";

export const dynamic = "force-dynamic";

export default async function ApiPortalHomePage() {
  const user = await requireApiPortalUser();
  return <ApiPortalHub userName={user.name} userEmail={user.email} />;
}