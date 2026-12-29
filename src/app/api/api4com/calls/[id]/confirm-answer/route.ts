import { confirmCallWasAnswered, confirmCallWasUnanswered } from "@/lib/api4com/answer-correction";
import { jsonUnauthorized, requireApiUser } from "@/lib/auth";
import { isManagerOrAdmin } from "@/lib/warm-screen/api-auth";
import { z } from "zod";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  answered: z.boolean()
});

export async function POST(request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const { id } = await params;
  const callId = Number(id);
  if (!Number.isFinite(callId)) {
    return Response.json({ error: "ID inválido." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Informe se a ligação foi atendida." }, { status: 400 });
  }
  try {
    const actor = { id: user.id, admin: isManagerOrAdmin(user) };
    if (parsed.data.answered) {
      const result = await confirmCallWasAnswered(callId, actor);
      return Response.json({ ok: true, ...result, requires_complement: true });
    }
    const result = await confirmCallWasUnanswered(callId, actor);
    return Response.json({ ok: true, ...result, requires_complement: false });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Erro ao confirmar atendimento" }, { status: 400 });
  }
}
