import { requireAdminApi } from "@/lib/admin";
import { requireApiUser } from "@/lib/auth";
import { loadCatalog } from "@/lib/catalog";
import {
  getConfiguredC3BdrUserSummary,
  setConfiguredC3BdrUserId
} from "@/lib/integration-api/c3-bdr-user";
import { z } from "zod";

const patchSchema = z.object({
  user_id: z.number().int().positive().nullable()
});

export async function GET() {
  const user = await requireApiUser();
  const denied = await requireAdminApi(user);
  if (denied) return denied;

  const configured = await getConfiguredC3BdrUserSummary();
  const { bdrs } = await loadCatalog();

  return Response.json({
    configured,
    bdrs: bdrs.map((b) => ({ id: b.id, name: b.name, email: b.email }))
  });
}

export async function PATCH(request: Request) {
  const user = await requireApiUser();
  const denied = await requireAdminApi(user);
  if (denied) return denied;

  const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  }

  try {
    await setConfiguredC3BdrUserId(parsed.data.user_id, user!.id);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Não foi possível salvar.";
    return Response.json({ error: message }, { status: 400 });
  }

  const configured = await getConfiguredC3BdrUserSummary();
  return Response.json({ ok: true, configured });
}