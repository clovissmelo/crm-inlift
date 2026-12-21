import { formatPhoneDisplay } from "@/lib/format";
import { prepareWhatsAppMessage, WA } from "@/lib/whatsapp-format";

export type MeetingScheduledWhatsAppInput = {
  productName: string | null | undefined;
  companyName: string | null | undefined;
  city: string | null | undefined;
  uf: string | null | undefined;
  contactName: string | null | undefined;
  contactPhone: string | null | undefined;
  email: string | null | undefined;
  /** Data local SP `YYYY-MM-DD` */
  date: string;
  /** Hora local SP `HH:mm` */
  time: string;
  notes: string | null | undefined;
};

function formatWhenLabel(date: string, time: string): string {
  const [y, m, d] = date.split("-");
  if (!y || !m || !d) return [date, time].filter(Boolean).join(" ").trim() || "—";
  return `${d}/${m}/${y} ${time}`.trim();
}

function formatLocation(city: string | null | undefined, uf: string | null | undefined): string {
  const c = city?.trim() ?? "";
  const u = uf?.trim() ?? "";
  if (c && u) return `${c}/${u}`;
  return c || u || "—";
}

function formatContactLine(name: string | null | undefined, phone: string | null | undefined): string {
  const n = name?.trim() || "—";
  const p = formatPhoneDisplay(phone) || phone?.trim() || "";
  return p ? `${n} - ${p}` : n;
}

/** Texto para colar no grupo do WhatsApp após registrar reunião agendada. */
export function buildMeetingScheduledGroupMessage(input: MeetingScheduledWhatsAppInput): string {
  const when = formatWhenLabel(input.date, input.time);
  const obs = input.notes?.trim() ?? "";
  const lines = [
    `${WA.alert} Reunião agendada ${WA.alert}`,
    "",
    `Produto: ${input.productName?.trim() || "—"}`,
    `Empresa: ${input.companyName?.trim() || "—"}`,
    `Local: ${formatLocation(input.city, input.uf)}`,
    `Contato: ${formatContactLine(input.contactName, input.contactPhone)}`,
    `E-mail: ${input.email?.trim() || "—"}`,
    `Quando: ${when || "—"}`,
    `Obs.:${obs ? ` ${obs}` : ""}`
  ];
  return prepareWhatsAppMessage(lines.join("\n"));
}
