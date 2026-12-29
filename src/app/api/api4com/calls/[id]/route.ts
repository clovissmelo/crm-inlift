import { getCallDetailForUser } from "@/lib/api4com/calls";
import { jsonUnauthorized, requireApiUser } from "@/lib/auth";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const { id } = await params;
  const { isManagerOrAdmin } = await import("@/lib/warm-screen/api-auth");
  const call = await getCallDetailForUser(Number(id), user.id, { allowAnyUser: isManagerOrAdmin(user) });
  if (!call) return Response.json({ error: "Não encontrado" }, { status: 404 });
  return Response.json({ call });
}
