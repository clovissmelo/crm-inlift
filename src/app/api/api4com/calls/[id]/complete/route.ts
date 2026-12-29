import { linkCallToApproach } from "@/lib/api4com/calls";
import { jsonUnauthorized, requireApiUser } from "@/lib/auth";
import { isManagerOrAdmin } from "@/lib/warm-screen/api-auth";
import { z } from "zod";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  approach_id: z.number().int().positive()
});

export async function POST(request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: "Dados inválidos" }, { status: 400 });
  }
  try {
    const callId = Number(id);
    await linkCallToApproach(callId, user.id, parsed.data.approach_id, { allowAnyUser: isManagerOrAdmin(user) });
    const { syncWarmScreenItemAfterApproachLinked } = await import("@/lib/warm-screen/call-outcome");
    const { resumeWarmScreenAfterAssistedRegistration } = await import("@/lib/warm-screen/assisted-call");
    await syncWarmScreenItemAfterApproachLinked(callId);
    await resumeWarmScreenAfterAssistedRegistration(callId);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Erro" }, { status: 400 });
  }
}
