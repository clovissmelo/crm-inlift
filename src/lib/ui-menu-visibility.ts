import { getSystemSetting } from "@/lib/system-settings";
import type { MenuKey } from "@/lib/access-menu";
import {
  MENU_KEY_BY_FEATURE,
  UI_MENU_SETTINGS,
  settingImpliesVisible
} from "@/lib/ui-menu-visibility-shared";

export {
  UI_MENU_SETTINGS,
  UI_MENU_FEATURE_LABELS,
  MENU_KEY_BY_FEATURE
} from "@/lib/ui-menu-visibility-shared";

export async function isUiMenuFeatureVisible(feature: keyof typeof UI_MENU_SETTINGS): Promise<boolean> {
  const row = await getSystemSetting(UI_MENU_SETTINGS[feature]);
  return settingImpliesVisible(feature, row?.value);
}

/** Itens do menu lateral ocultos pelas flags globais (independente do perfil de acesso). */
export async function getGloballyHiddenMenuKeys(): Promise<Set<MenuKey>> {
  const hidden = new Set<MenuKey>();
  const features = Object.keys(UI_MENU_SETTINGS) as Array<keyof typeof UI_MENU_SETTINGS>;
  await Promise.all(
    features.map(async (feature) => {
      if (!(await isUiMenuFeatureVisible(feature))) {
        hidden.add(MENU_KEY_BY_FEATURE[feature]);
      }
    })
  );
  return hidden;
}