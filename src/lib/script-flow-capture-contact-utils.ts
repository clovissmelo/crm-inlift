import type { CallScriptCaptureNote } from "@/lib/call-script-log";
import type { ScriptScreen } from "@/lib/script-flow-screens";
import { screenContactTag, screenCreatesContact } from "@/lib/script-flow-screens";

const NAME_KEYS = new Set(["nome", "name", "contacted_person_name"]);
const PHONE_KEYS = new Set(["telefone", "phone", "whatsapp", "tel", "celular"]);
const JOB_KEYS = new Set(["cargo", "funcao", "job_title", "funcao_cargo"]);

export function parseContactProfileTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim()).filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed.map((t) => String(t).trim()).filter(Boolean);
    } catch {
      return [raw.trim()];
    }
  }
  return [];
}

export function mergeProfileTags(existing: string[], add: string): string[] {
  const tag = add.trim();
  if (!tag) return existing;
  const set = new Set(existing.map((t) => t.trim()).filter(Boolean));
  set.add(tag);
  return [...set];
}

function foldProfileTag(tag: string): string {
  return tag
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Contato cadastrado: tag com “decisor” indica perfil de decisão. */
export function contactLayerFromProfileTags(raw: unknown): "decisor" | "outra" {
  const tags = parseContactProfileTags(raw);
  return tags.some((tag) => foldProfileTag(tag).includes("decisor")) ? "decisor" : "outra";
}

export function contactLayerLabel(layer: "decisor" | "outra"): string {
  return layer === "decisor" ? "Decisor" : "Outra pessoa";
}

export function contactPayloadFromCaptureNotes(notes: CallScriptCaptureNote[]): {
  name: string;
  phone: string | null;
  jobTitle: string | null;
  extraNotes: string | null;
} | null {
  let name = "";
  let phone: string | null = null;
  let jobTitle: string | null = null;
  const extras: string[] = [];

  for (const n of notes) {
    const val = n.value.trim();
    if (!val) continue;
    const key = (n.field_key ?? "").trim().toLowerCase();
    if (NAME_KEYS.has(key) || (!key && /nome/i.test(n.label))) {
      name = val;
      continue;
    }
    if (PHONE_KEYS.has(key) || (!key && /telefone|whatsapp|celular/i.test(n.label))) {
      phone = val;
      continue;
    }
    if (JOB_KEYS.has(key) || (!key && /cargo|função|funcao/i.test(n.label))) {
      jobTitle = val;
      continue;
    }
    extras.push(`${n.label}: ${val}`);
  }

  if (!name.trim()) return null;
  return {
    name: name.trim(),
    phone,
    jobTitle,
    extraNotes: extras.length ? extras.join("\n") : null
  };
}

/** @deprecated use screenCreatesContact */
export function captureStepCreatesContact(screen: ScriptScreen | null | undefined): boolean {
  return screen ? screenCreatesContact(screen) : false;
}

/** @deprecated use screenContactTag */
export function captureStepContactTag(screen: ScriptScreen | null | undefined): string | null {
  return screen ? screenContactTag(screen) : null;
}

export { screenContactTag, screenCreatesContact };
