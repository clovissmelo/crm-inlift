import crypto from "node:crypto";
import { get, all, run, nowIso } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { getUserById } from "@/lib/users";
import { setUserAccessProfiles } from "@/lib/access-profiles";
import { decryptSecret, encryptSecret } from "@/lib/token-crypto";
import type { User } from "@/lib/types";

const TOKEN_BYTE_LENGTH = 32;

function hashIntegrationToken(plain: string): string {
  return crypto.createHash("sha256").update(plain, "utf8").digest("hex");
}

export function generateIntegrationTokenPlain(): { token: string; prefix: string } {
  const token = crypto.randomBytes(TOKEN_BYTE_LENGTH).toString("base64url");
  const prefix = token.slice(0, 12);
  return { token, prefix };
}

export async function getConsultaApiProfileId(): Promise<number | null> {
  const row = await get<{ id: number }>(
    "SELECT id FROM access_profiles WHERE slug = 'consulta_api' AND active = true LIMIT 1"
  );
  return row?.id ?? null;
}

export async function userHasConsultaApiProfile(userId: number): Promise<boolean> {
  const profileId = await getConsultaApiProfileId();
  if (!profileId) return false;
  const row = await get<{ user_id: number }>(
    "SELECT user_id FROM user_access_profiles WHERE user_id = @userId AND profile_id = @profileId",
    { userId, profileId }
  );
  return Boolean(row);
}

export async function createIntegrationApiToken(input: {
  userId: number;
  label: string;
  createdByUserId: number;
}): Promise<{ id: number; token: string; prefix: string }> {
  const { token, prefix } = generateIntegrationTokenPlain();
  const tokenHash = hashIntegrationToken(token);
  const tokenCiphertext = encryptSecret(token);
  const result = await run(
    `
      INSERT INTO integration_api_tokens (user_id, label, token_prefix, token_hash, token_ciphertext, created_by_user_id)
      VALUES (@userId, @label, @prefix, @tokenHash, @tokenCiphertext, @createdBy)
    `,
    {
      userId: input.userId,
      label: input.label.trim() || "Token",
      prefix,
      tokenHash,
      tokenCiphertext,
      createdBy: input.createdByUserId
    }
  );
  const id = result.lastInsertRowid;
  if (!id) throw new Error("Falha ao criar token.");
  return { id: Number(id), token, prefix };
}

export async function resolveUserFromIntegrationToken(plainToken: string): Promise<User | null> {
  const trimmed = plainToken.trim();
  if (trimmed.length < 16) return null;
  const tokenHash = hashIntegrationToken(trimmed);
  const row = await get<{
    id: number;
    user_id: number;
    active: boolean;
  }>(
    `
      SELECT id, user_id, active FROM integration_api_tokens
      WHERE token_hash = @tokenHash AND active = true AND revoked_at IS NULL
      LIMIT 1
    `,
    { tokenHash }
  );
  if (!row) return null;
  const allowed = await userHasConsultaApiProfile(row.user_id);
  if (!allowed) return null;
  const user = await getUserById(row.user_id);
  if (!user || user.status !== "active") return null;
  await run("UPDATE integration_api_tokens SET last_used_at = @now WHERE id = @id", {
    now: nowIso(),
    id: row.id
  });
  return user;
}

export async function revokeIntegrationToken(tokenId: number): Promise<void> {
  await run(
    "UPDATE integration_api_tokens SET active = false, revoked_at = @now WHERE id = @id",
    { now: nowIso(), id: tokenId }
  );
}

export async function revealIntegrationTokenForTokenId(tokenId: number): Promise<string | null> {
  const row = await get<{ token_ciphertext: string | null; active: boolean; revoked_at: string | null }>(
    "SELECT token_ciphertext, active, revoked_at FROM integration_api_tokens WHERE id = @id",
    { id: tokenId }
  );
  if (!row || !row.active || row.revoked_at) return null;
  if (!row.token_ciphertext) return null;
  try {
    return decryptSecret(row.token_ciphertext);
  } catch {
    return null;
  }
}

export async function revealActiveIntegrationTokenForUser(userId: number): Promise<{
  token: string | null;
  token_id: number | null;
  token_prefix: string | null;
  reason?: "no_row" | "legacy_no_cipher";
}> {
  const row = await get<{ id: number; token_prefix: string; token_ciphertext: string | null }>(
    `
      SELECT id, token_prefix, token_ciphertext
      FROM integration_api_tokens
      WHERE user_id = @userId AND active = true AND revoked_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1
    `,
    { userId }
  );
  if (!row) return { token: null, token_id: null, token_prefix: null, reason: "no_row" };
  if (!row.token_ciphertext) {
    return { token: null, token_id: row.id, token_prefix: row.token_prefix, reason: "legacy_no_cipher" };
  }
  try {
    return {
      token: decryptSecret(row.token_ciphertext),
      token_id: row.id,
      token_prefix: row.token_prefix
    };
  } catch {
    return { token: null, token_id: row.id, token_prefix: row.token_prefix, reason: "legacy_no_cipher" };
  }
}

export async function createIntegrationApiUser(input: {
  name: string;
  email: string;
  createdByUserId: number;
  tokenLabel?: string;
  /** Senha de login no CRM (opcional; se omitida, gera senha aleatória). */
  password?: string;
  /** Obriga troca no primeiro acesso (padrão: true se a senha for gerada automaticamente). */
  forcePasswordChangeOnLogin?: boolean;
}): Promise<{ user: User; token: string; token_id: number; token_prefix: string; generated_password?: string }> {
  const profileId = await getConsultaApiProfileId();
  if (!profileId) throw new Error("Perfil Consulta de API não encontrado. Rode as migrações.");

  const existing = await get<{ id: number }>("SELECT id FROM users WHERE lower(email) = lower(@email)", {
    email: input.email.trim()
  });
  if (existing) throw new Error("E-mail já cadastrado.");

  const plainPassword =
    input.password?.trim() ||
    crypto.randomBytes(18).toString("base64url").replace(/[^a-zA-Z0-9]/g, "a") + "9Aa";
  const passwordHash = await hashPassword(plainPassword);
  const mustChange =
    input.forcePasswordChangeOnLogin ?? !Boolean(input.password?.trim());
  const createdAt = nowIso();
  const result = await run(
    `
      INSERT INTO users (name, email, status, password_hash, must_change_password, created_at)
      VALUES (@name, @email, 'active', @passwordHash, @mustChange, @createdAt)
    `,
    { name: input.name.trim(), email: input.email.trim(), passwordHash, mustChange, createdAt }
  );
  const userId = result.lastInsertRowid;
  if (!userId) throw new Error("Falha ao criar usuário de integração.");

  await setUserAccessProfiles(userId, [profileId]);
  await run("DELETE FROM user_roles WHERE user_id = @userId", { userId });

  const tokenRow = await createIntegrationApiToken({
    userId,
    label: input.tokenLabel ?? "Produção",
    createdByUserId: input.createdByUserId
  });

  const user = await getUserById(userId);
  if (!user) throw new Error("Usuário criado mas não encontrado.");

  return {
    user,
    token: tokenRow.token,
    token_id: tokenRow.id,
    token_prefix: tokenRow.prefix,
    ...(input.password?.trim() ? {} : { generated_password: plainPassword })
  };
}

export type IntegrationApiUserRow = {
  user_id: number;
  name: string;
  email: string;
  status: string;
  token_id: number | null;
  token_prefix: string | null;
  token_label: string | null;
  token_active: boolean | null;
  last_used_at: string | null;
  created_at: string;
};

export async function listIntegrationApiUsers(): Promise<IntegrationApiUserRow[]> {
  const profileId = await getConsultaApiProfileId();
  if (!profileId) return [];
  return all<IntegrationApiUserRow>(
    `
      SELECT
        u.id AS user_id,
        u.name,
        u.email,
        u.status,
        t.id AS token_id,
        t.token_prefix,
        t.label AS token_label,
        t.active AS token_active,
        t.last_used_at::text AS last_used_at,
        u.created_at::text AS created_at
      FROM user_access_profiles uap
      JOIN users u ON u.id = uap.user_id
      LEFT JOIN LATERAL (
        SELECT id, token_prefix, label, active, last_used_at
        FROM integration_api_tokens
        WHERE user_id = u.id AND active = true AND revoked_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1
      ) t ON true
      WHERE uap.profile_id = @profileId
      ORDER BY u.name
    `,
    { profileId }
  );
}