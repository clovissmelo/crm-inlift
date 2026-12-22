"use client";

import { formatPhoneDisplay } from "@/lib/format";
import {
  contactLayerFromProfileTags,
  contactLayerLabel,
  parseContactProfileTags
} from "@/lib/script-flow-capture-contact-utils";

export type RegisteredCallContact = {
  id: number;
  name: string;
  job_title: string | null;
  phone: string | null;
  whatsapp: string | null;
  profile_tags: string[];
};

export const SIMULATION_REGISTERED_CONTACTS: RegisteredCallContact[] = [
  {
    id: -101,
    name: "Clóvis Melo",
    job_title: "Sócio",
    phone: "41999990000",
    whatsapp: null,
    profile_tags: ["PERFIL DECISOR"]
  },
  {
    id: -102,
    name: "Maria Oliveira",
    job_title: "Gerente financeira",
    phone: "41988880000",
    whatsapp: null,
    profile_tags: ["Outra pessoa"]
  }
];

export function normalizeRegisteredCallContact(raw: {
  id?: unknown;
  name?: unknown;
  job_title?: unknown;
  phone?: unknown;
  whatsapp?: unknown;
  profile_tags?: unknown;
}): RegisteredCallContact | null {
  const id = Number(raw.id);
  const name = String(raw.name ?? "").trim();
  if (!Number.isFinite(id) || !name) return null;
  return {
    id,
    name,
    job_title: raw.job_title == null ? null : String(raw.job_title),
    phone: raw.phone == null ? null : String(raw.phone),
    whatsapp: raw.whatsapp == null ? null : String(raw.whatsapp),
    profile_tags: parseContactProfileTags(raw.profile_tags)
  };
}

function contactPhone(contact: RegisteredCallContact): string | null {
  return contact.phone?.trim() || contact.whatsapp?.trim() || null;
}

export function CallRegisteredContactPicker({
  contacts,
  loading,
  selectedId,
  disabled,
  invalid,
  onPick,
  onNewContact
}: {
  contacts: RegisteredCallContact[];
  loading?: boolean;
  selectedId?: number | null;
  disabled?: boolean;
  invalid?: boolean;
  onPick: (contact: RegisteredCallContact) => void;
  onNewContact: () => void;
}) {
  return (
    <div className={invalid ? "field field--invalid call-reg-contact-picker" : "field call-reg-contact-picker"}>
      <span className="label">Contato na ligação *</span>
      <p className="call-reg-contact-picker-lead">Escolha um contato já cadastrado ou cadastre um novo.</p>
      {loading ? (
        <p className="muted" style={{ fontSize: "0.875rem", margin: 0 }}>
          Carregando contatos…
        </p>
      ) : contacts.length === 0 ? (
        <p className="muted" style={{ fontSize: "0.875rem", margin: 0 }}>
          Nenhum contato cadastrado neste cliente.
        </p>
      ) : (
        <div className="call-reg-contact-picker-list">
          {contacts.map((contact) => {
            const phone = contactPhone(contact);
            const layer = contactLayerFromProfileTags(contact.profile_tags);
            const active = selectedId === contact.id;
            return (
              <button
                key={contact.id}
                type="button"
                disabled={disabled}
                className={active ? "btn btn-primary call-reg-contact-choice is-active" : "btn btn-primary call-reg-contact-choice"}
                onClick={() => onPick(contact)}
              >
                <span className="call-reg-contact-choice-name">{contact.name}</span>
                <span className="call-reg-contact-choice-meta">
                  {[contactLayerLabel(layer), contact.job_title?.trim() || null, phone ? formatPhoneDisplay(phone) : null]
                    .filter(Boolean)
                    .join(" · ") || "Sem telefone"}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <button type="button" className="btn call-reg-contact-new" disabled={disabled} onClick={onNewContact}>
        Cadastrar novo contato
      </button>
      {invalid ? <p className="call-reg-invalid-hint">Selecione o contato na ligação.</p> : null}
    </div>
  );
}
