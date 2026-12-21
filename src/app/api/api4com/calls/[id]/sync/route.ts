import { reconcileApi4comCallFromProvider } from "@/lib/api4com/calls";
import { jsonUnauthorized, requireApiUser } from "@/lib/auth";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const { id } = await params;
  const callId = Number(id);
  if (!Number.isFinite(callId)) {
    return Response.json({ error: "ID inválido." }, { status: 400 });
  }
  try {
    const ended = await reconcileApi4comCallFromProvider(callId, user.id, { force: true });
    return Response.json({ ok: true, ended });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Erro ao sincronizar ligação" }, { status: 400 });
  }
}
