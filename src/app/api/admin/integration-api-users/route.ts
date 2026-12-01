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
  token_label: z.string().trim().optional(),
  password: z.string().min(8).max(128).optional(),
  force_password_change_on_login: z.boolean().optional()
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
      createdByUserId: user.id,
      password: parsed.data.password,
      forcePasswordChangeOnLogin: parsed.data.force_password_change_on_login
    });
    return Response.json(
      {
        user: created.user,
        token: created.token,
        token_id: created.token_id,
        token_prefix: created.token_prefix,
        generated_password: created.generated_password ?? null,
        warning:
          "O token também pode ser consultado depois em «Ver token» (admin) ou em /integracao-api/acesso após login."
      },
      { status: 201 }
    );
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Erro ao criar usuário de API" }, { status: 400 });
  }
}