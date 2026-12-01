import { get, run } from "@/lib/db";
import { getSystemSetting, updateSystemSettings } from "@/lib/system-settings";

export const C3_BDR_USER_SETTING_KEY = "c3_bdr_user_id";

export async function getConfiguredC3BdrUserId(): Promise<number | null> {
  const row = await getSystemSetting(C3_BDR_USER_SETTING_KEY);
  const n = Number(row?.value?.trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  const user = await get<{ id: number }>("SELECT id FROM users WHERE id = @id AND status = 'active'", { id: n });
  return user?.id ?? null;
}

export async function getConfiguredC3BdrUserSummary(): Promise<{ id: number; name: string; email: string } | null> {
  const id = await getConfiguredC3BdrUserId();
  if (!id) return null;
  const user = await get<{ id: number; name: string; email: string }>(
    "SELECT id, name, email FROM users WHERE id = @id",
    { id }
  );
  return user ?? null;
}

export async function setConfiguredC3BdrUserId(userId: number | null, actorUserId: number) {
  if (userId == null) {
    await updateSystemSettings([{ key: C3_BDR_USER_SETTING_KEY, value: "" }], actorUserId);
    return;
  }
  const user = await get<{ id: number }>("SELECT id FROM users WHERE id = @id AND status = 'active'", { id: userId });
  if (!user) throw new Error("Usuário inválido.");
  await updateSystemSettings([{ key: C3_BDR_USER_SETTING_KEY, value: String(userId) }], actorUserId);
}