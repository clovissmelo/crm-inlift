import { IntegrationApiSelfAccess } from "@/components/integration-api-self-access";
import { isIntegrationOnlyUser } from "@/lib/integration-api/integration-only-user";
import { isAdmin } from "@/lib/admin";
import { requireUser } from "@/lib/auth";
import { userHasConsultaApiProfile } from "@/lib/integration-api/tokens";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function IntegracaoApiAcessoPage() {
  const user = await requireUser();
  const consulta = await userHasConsultaApiProfile(user.id);
  if (!consulta && !isAdmin(user)) redirect("/dashboard");
  const integrationOnly = await isIntegrationOnlyUser(user.id);

  return (
    <>
      {integrationOnly ? (
        <p className="muted" style={{ marginBottom: "1rem" }}>
          Conta de integração 3C — use o token para chamadas à API; esta tela não substitui o Bearer nas requisições
          automáticas.
        </p>
      ) : null}
      <IntegrationApiSelfAccess />
    </>
  );
}