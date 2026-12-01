import type { MenuKey } from "@/lib/access-menu";

/** Chaves em system_settings — valor "1" = visível, "0" = oculto (exceto negócios convertidos: só "1" exibe). */
export const UI_MENU_SETTINGS = {
  agendamentos: "ui_menu_agendamentos",
  aquecedor_leads: "ui_menu_aquecedor_leads",
  negocios_convertidos: "ui_menu_negocios_convertidos"
} as const;

export const MENU_KEY_BY_FEATURE: Record<keyof typeof UI_MENU_SETTINGS, MenuKey> = {
  agendamentos: "agendamentos",
  aquecedor_leads: "aquecedor_leads",
  negocios_convertidos: "negocios_convertidos"
};

export function settingImpliesVisible(
  feature: keyof typeof UI_MENU_SETTINGS,
  raw: string | null | undefined
): boolean {
  const v = (raw ?? "").trim();
  if (feature === "negocios_convertidos") return v === "1";
  if (v === "0") return false;
  return true;
}

export const UI_MENU_FEATURE_LABELS: Record<keyof typeof UI_MENU_SETTINGS, string> = {
  agendamentos: "Agendamentos",
  aquecedor_leads: "Aquecedor de leads",
  negocios_convertidos: "Negócios convertidos"
};