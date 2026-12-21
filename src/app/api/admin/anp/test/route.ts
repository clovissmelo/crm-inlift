import { requireAdminApi } from "@/lib/admin";
import { requireApiUser } from "@/lib/auth";
import { testAnpConnection } from "@/lib/lead-motor/anp-connection-test";

export const maxDuration = 60;

export async function POST() {
  const user = await requireApiUser();
  const denied = await requireAdminApi(user);
  if (denied) return denied;

  try {
    const result = await testAnpConnection();
    return Response.json(result, { status: result.ok ? 200 : 400 });
  } catch (e) {
    return Response.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "Falha ao testar a ANP",
        probes: []
      },
      { status: 400 }
    );
  }
}
