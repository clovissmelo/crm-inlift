import { requireAdminApi } from "@/lib/admin";
import { requireApiUser, jsonUnauthorized } from "@/lib/auth";
import {
  createIntegrationApiUser,
  listIntegrationApiUsers
} from "@/lib/integration-api/tokens";
import { z } from "zod";

const createSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().trim().email(),
  token_label: z.string().trim().optional()
});

export async function GET() {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const denied = requireAdminApi(user);
  if (denied) return denied;
  const users = await listIntegrationApiUsers();
  return Response.json({ users });
}

export async function POST(request: Request) {
  const user = await requireApiUser();
  if (!user) return jsonUnauthorized();
  const denied = requireAdminApi(user);
  if (denied) return denied;

  const parsed = createSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  }

  try {
    const created = await createIntegrationApiUser({
      name: parsed.data.name,
      email: parsed.data.email,
      tokenLabel: parsed.data.token_label,
      createdByUserId: user.id
    });
    return Response.json(
      {
        user: created.user,
        token: created.token,
        token_id: created.token_id,
        token_prefix: created.token_prefix,
        warning: "Guarde o token agora. Ele não será exibido novamente."
      },
      { status: 201 }
    );
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Erro ao criar usuário de API" }, { status: 400 });
  }
}