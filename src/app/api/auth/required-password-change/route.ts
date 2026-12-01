import bcrypt from "bcryptjs";
import { getCurrentUser, hashPassword, jsonUnauthorized } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { resolveLoginRedirect } from "@/lib/password-change-paths";
import { userHasConsultaApiProfile } from "@/lib/integration-api/tokens";
import { z } from "zod";

const bodySchema = z
  .object({
    new_password: z.string().min(8, "Nova senha deve ter no mínimo 8 caracteres."),
    confirm_password: z.string().min(8),
    api_portal: z.boolean().optional()
  })
  .refine((d) => d.new_password === d.confirm_password, {
    message: "A confirmação não confere com a nova senha.",
    path: ["confirm_password"]
  });

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonUnauthorized();

  const body = await request.json();
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
  }

  if (!user.must_change_password) {
    return Response.json({ error: "Não há troca de senha pendente para esta conta." }, { status: 400 });
  }

  const row = await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = @id", { id: user.id });
  if (!row) return Response.json({ error: "Usuário não encontrado." }, { status: 404 });

  const sameAsCurrent = await bcrypt.compare(parsed.data.new_password, row.password_hash);
  if (sameAsCurrent) {
    return Response.json({ error: "A nova senha deve ser diferente da senha temporária atual." }, { status: 400 });
  }

  const apiPortal = Boolean(parsed.data.api_portal);
  if (apiPortal) {
    const allowed = await userHasConsultaApiProfile(user.id);
    if (!allowed) {
      return Response.json({ error: "Conta sem permissão para o portal API." }, { status: 403 });
    }
  }

  const passwordHash = await hashPassword(parsed.data.new_password);
  await run(
    "UPDATE users SET password_hash = @passwordHash, must_change_password = false WHERE id = @id",
    { passwordHash, id: user.id }
  );

  const redirect_to = await resolveLoginRedirect(user.id, { apiPortal });
  return Response.json({ ok: true, redirect_to });
}