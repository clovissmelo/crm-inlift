import { requireAdminApi } from "@/lib/admin";
import { requireApiUser } from "@/lib/auth";
import { UI_MENU_SETTINGS, isUiMenuFeatureVisible } from "@/lib/ui-menu-visibility";
import { updateSystemSettings } from "@/lib/system-settings";
import { z } from "zod";

type FeatureKey = keyof typeof UI_MENU_SETTINGS;

const patchSchema = z.object({
  settings: z.array(
    z.object({
      key: z.enum([
        UI_MENU_SETTINGS.agendamentos,
        UI_MENU_SETTINGS.aquecedor_leads,
        UI_MENU_SETTINGS.negocios_convertidos
      ]),
      value: z.enum(["0", "1"])
    })
  )
});

export async function GET() {
  const user = await requireApiUser();
  const denied = await requireAdminApi(user);
  if (denied) return denied;

  const features = {} as Record<FeatureKey, boolean>;
  const keys = Object.keys(UI_MENU_SETTINGS) as FeatureKey[];
  await Promise.all(
    keys.map(async (feature) => {
      features[feature] = await isUiMenuFeatureVisible(feature);
    })
  );

  return Response.json({ features });
}

export async function PATCH(request: Request) {
  const user = await requireApiUser();
  const denied = await requireAdminApi(user);
  if (denied) return denied;

  const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  }

  await updateSystemSettings(
    parsed.data.settings.map((s) => ({ key: s.key, value: s.value })),
    user!.id
  );

  const features = {} as Record<FeatureKey, boolean>;
  const keys = Object.keys(UI_MENU_SETTINGS) as FeatureKey[];
  await Promise.all(
    keys.map(async (feature) => {
      features[feature] = await isUiMenuFeatureVisible(feature);
    })
  );

  return Response.json({ ok: true, features });
}