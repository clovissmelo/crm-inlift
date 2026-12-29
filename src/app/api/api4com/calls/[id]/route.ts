import { getCallDetailForUser } from "@/lib/api4com/calls";
import { jsonUnauthorized, requireApiUser } from "@/lib/auth";
import { isManagerOrAdmin } from "@/lib/warm-screen/api-auth";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const { id } = await params;
  const call = await getCallDetailForUser(Number(id), user.id, { allowAnyUser: isManagerOrAdmin(user) });
  if (!call) return Response.json({ error: "Não encontrado" }, { status: 404 });
  return Response.json({ call });
}
