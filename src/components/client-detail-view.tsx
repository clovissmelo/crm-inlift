"use client";

import { Mail, Pencil, Phone, Plus, Search, Star, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ClientOpportunityOption } from "@/components/client-engagement-context-modal";
import { ClientEngagementLinkModal } from "@/components/client-engagement-link-modal";
import { ClientScheduleIntentModal } from "@/components/client-schedule-intent-modal";
import type { ClientEngagementContext } from "@/lib/engagement-context";
import { ApproachWorkflowModal } from "@/components/approach-workflow-modal";
import { ScheduleContactModal } from "@/components/schedule-contact-modal";
import { CadastroModal, requestCadastroDelete } from "@/components/cadastro-ui";
import { ClientDetailHeader } from "@/components/client-detail-header";
import type { ContactDialOption } from "@/components/client-contact-shortcuts";
import { MeetingFormModal } from "@/components/meeting-form-modal";
import { ClientTimeline } from "@/components/client-timeline";
import { ClientDialPhonesPanel } from "@/components/client-dial-phones-panel";
import { ClientPanelHead } from "@/components/client-section-title";
import { compactTechnicalFailureLabel } from "@/lib/technical-failure-display";
import { ClientReconsultModal } from "@/components/client-reconsult-modal";
import { formatSpDateTime } from "@/lib/datetime";
import {
  displayContactProfileTags,
  formatProfileTagsForInput,
  parseProfileTagsInput
} from "@/lib/contact-profile-tags";
import { externalWebHref, formatCnpj, formatPhoneDisplay, instagramHref } from "@/lib/format";
import { buildSocioDiscoverySearchUrl, isSocioJobTitle } from "@/lib/socio-discovery-search";
import { LeadQualificationPicker } from "@/components/lead-qualification-picker";
import { parseLeadQualification, type LeadQualification } from "@/lib/lead-qualification";
import { CONTACT_ORIGIN, formatContactOrigin } from "@/lib/contact-origin";
import type { ContactLastCallAttempt } from "@/lib/contact-last-call";
import {
  formatParticipatesInBrandNetwork,
  resolveClientFuelDisplay
} from "@/lib/client-fuel-display";
import { VERIFICATION_LABELS, type ContactVerification, type Product, type User } from "@/lib/types";

export type ClientContact = {
  id: number;
  name: string;
  job_title: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  verification_status: ContactVerification;
  is_primary_phone?: boolean;
  origin?: string | null;
  profile_tags?: string[];
  phone_outdated?: boolean;
  whatsapp_outdated?: boolean;
};

function sortContactsForDisplay(list: ClientContact[]) {
  return [...list].sort((a, b) => {
    const pa = a.is_primary_phone ? 1 : 0;
    const pb = b.is_primary_phone ? 1 : 0;
    if (pb !== pa) return pb - pa;
    return a.name.localeCompare(b.name, "pt-BR");
  });
}

function pickPrimaryContact(list: ClientContact[]) {
  const sorted = sortContactsForDisplay(list);
  return (
    sorted.find((c) => c.is_primary_phone) ??
    sorted.find((c) => (c.phone?.trim() && !c.phone_outdated) || (c.whatsapp?.trim() && !c.whatsapp_outdated)) ??
    sorted[0]
  );
}

type ClientOpportunityListItem = {
  product_name: string;
  title: string;
  stage_name: string | null;
  outcome: string;
  engagement_status?: string;
  owner_name: string | null;
  created_at: string;
};

function formatOpportunityListDate(iso: string) {
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(iso));
  return formatted.replace(", ", " ");
}

function formatOpportunityListLine(o: ClientOpportunityListItem) {
  const product = o.product_name.trim().toUpperCase();
  const title = o.title.trim() || "Sem título";
  const stage = o.stage_name?.trim() || "—";
  const status =
    o.engagement_status === "closed"
      ? "Encerrada"
      : o.outcome === "open"
        ? "Aberta"
        : o.outcome === "won"
          ? "Ganha"
          : "Perdida";
  const owner = o.owner_name?.trim();
  const when = formatOpportunityListDate(o.created_at);
  const middle = [title, stage, status, owner].filter(Boolean).join(" · ");
  return `${product}: ${middle} ${when}`;
}

type Client = {
  id: number;
  cnpj: string | null;
  legal_name: string | null;
  trade_name: string | null;
  segment: string | null;
  city: string | null;
  uf: string | null;
  address: string | null;
  website: string | null;
  instagram: string | null;
  notes: string | null;
  lead_generation_run_id?: number | null;
  google_place_id?: string | null;
  anp_fuel_brand?: string | null;
  anp_white_flag?: boolean | null;
  anp_products_summary?: string | null;
  bdr_user_id: number | null;
  lead_qualification?: string | null;
  in_prospeccao_queue?: boolean;
  is_existing_customer?: boolean;
};

function hasText(value: string | null | undefined) {
  return Boolean(value?.trim());
}

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="client-detail-field">
      <dt className="client-detail-field__label muted">{label}</dt>
      <dd className="client-detail-field__value">{children}</dd>
    </div>
  );
}

export function ClientDetailView({
  initialClient,
  initialContacts,
  linkedProducts,
  bdr,
  allProducts,
  bdrs,
  allUsers,
  followUpId,
  openMeetingForm,
  opportunities,
  hasApproach = false,
  canReconsult,
  contactLastCalls = {}
}: {
  initialClient: Client;
  initialContacts: ClientContact[];
  contactLastCalls?: Record<number, ContactLastCallAttempt>;
  linkedProducts: Array<{ product_id: number; name: string }>;
  bdr: { id: number; name: string } | null;
  allProducts: Product[];
  bdrs: User[];
  allUsers: User[];
  followUpId?: number;
  openMeetingForm?: boolean;
  opportunities: Array<{
    id: number;
    product_id: number;
    product_name: string;
    title: string;
    temperature: string | null;
    outcome: string;
    engagement_status?: string;
    stage_name: string | null;
    owner_name: string | null;
    owner_user_id: number | null;
    row_version: number;
    created_at: string;
  }>;
  hasApproach?: boolean;
  canReconsult?: boolean;
}) {
  const router = useRouter();
  const [contacts, setContacts] = useState<ClientContact[]>(initialContacts);
  const [oppList, setOppList] = useState(opportunities);
  const [newOppProductId, setNewOppProductId] = useState("");
  const [newOppTitle, setNewOppTitle] = useState("");
  const [newOppBdrId, setNewOppBdrId] = useState("");
  const [oppModalOpen, setOppModalOpen] = useState(false);
  const [engagementLinkOpen, setEngagementLinkOpen] = useState(false);
  const [engagementLinkMode, setEngagementLinkMode] = useState<"approach" | "pick" | null>(null);
  const [scheduleWizardOpen, setScheduleWizardOpen] = useState(false);
  const [engagementContext, setEngagementContext] = useState<ClientEngagementContext | null>(null);
  const [detailTab, setDetailTab] = useState<"contacts" | "dial" | "history">("contacts");
  const contextPickRef = useRef<((ctx: ClientEngagementContext) => void) | null>(null);
  const [productLinkModalOpen, setProductLinkModalOpen] = useState(false);
  const [linkProductId, setLinkProductId] = useState("");
  const [linkProductCreateOpp, setLinkProductCreateOpp] = useState(false);
  const [savingProductLink, setSavingProductLink] = useState(false);
  const [returnToProspeccao, setReturnToProspeccao] = useState(false);
  const [showAllOpportunities, setShowAllOpportunities] = useState(false);
  const [oppTitleEditId, setOppTitleEditId] = useState<number | null>(null);
  const [oppTitleDraft, setOppTitleDraft] = useState("");
  const [savingOppTitle, setSavingOppTitle] = useState(false);
  const [inProspeccao, setInProspeccao] = useState(Boolean(initialClient.in_prospeccao_queue ?? true));
  const [prospeccaoModalOpen, setProspeccaoModalOpen] = useState(false);
  const [prospeccaoProductId, setProspeccaoProductId] = useState("");
  const [prospeccaoBdrId, setProspeccaoBdrId] = useState("");
  const [savingProspeccao, setSavingProspeccao] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approachOpen, setApproachOpen] = useState(!!followUpId);
  const [scheduleContactOpen, setScheduleContactOpen] = useState(false);
  const [meetingOpen, setMeetingOpen] = useState(!!openMeetingForm);
  const [meetingProductId, setMeetingProductId] = useState<number | undefined>();
  const [editingMeetingId, setEditingMeetingId] = useState<number | null>(null);
  const [scheduledMeeting, setScheduledMeeting] = useState<{
    id: number;
    starts_at: string;
    label: string;
    product_name: string | null;
  } | null>(null);
  const [reconsultOpen, setReconsultOpen] = useState(false);
  const [editEmpresa, setEditEmpresa] = useState(false);
  const [addingContact, setAddingContact] = useState(false);
  const [contactEditDraft, setContactEditDraft] = useState<ClientContact | null>(null);
  const [savingContactEdit, setSavingContactEdit] = useState(false);
  const [savingClient, setSavingClient] = useState(false);
  const [leadQualification, setLeadQualification] = useState<LeadQualification>(
    parseLeadQualification(initialClient.lead_qualification)
  );
  const [savingQualification, setSavingQualification] = useState(false);
  const [isExistingCustomer, setIsExistingCustomer] = useState(Boolean(initialClient.is_existing_customer));
  const [savingExistingCustomer, setSavingExistingCustomer] = useState(false);
  const [deletingClient, setDeletingClient] = useState(false);

  const [clientDraft, setClientDraft] = useState({
    cnpj: initialClient.cnpj ?? "",
    legal_name: initialClient.legal_name ?? "",
    trade_name: initialClient.trade_name ?? "",
    segment: initialClient.segment ?? "",
    city: initialClient.city ?? "",
    uf: initialClient.uf ?? "",
    address: initialClient.address ?? "",
    website: initialClient.website ?? "",
    instagram: initialClient.instagram ?? "",
    notes: initialClient.notes ?? "",
    bdr_user_id: initialClient.bdr_user_id ? String(initialClient.bdr_user_id) : "",
    product_ids: linkedProducts.map((p) => p.product_id),
    lead_qualification: parseLeadQualification(initialClient.lead_qualification) as LeadQualification
  });

  const fuelDisplay = useMemo(() => resolveClientFuelDisplay(initialClient), [initialClient]);

  const clientDisplayName = initialClient.trade_name || initialClient.legal_name || "Cliente";
  const primaryContact = pickPrimaryContact(contacts);
  const primaryPhone =
    (primaryContact?.phone && !primaryContact.phone_outdated ? primaryContact.phone : null) ??
    contacts.map((c) => (c.phone?.trim() && !c.phone_outdated ? c.phone : null)).find(Boolean) ??
    null;
  const sortedContacts = sortContactsForDisplay(contacts);
  const contactDialOptions = sortedContacts.flatMap((c) => {
    const opts: ContactDialOption[] = [];
    if (c.phone?.trim() && !c.phone_outdated) {
      opts.push({ contactId: c.id, contactName: c.name, phone: c.phone, label: "Telefone" });
    }
    if (c.whatsapp?.trim() && c.whatsapp !== c.phone && !c.whatsapp_outdated) {
      opts.push({ contactId: c.id, contactName: c.name, phone: c.whatsapp, label: "Telefone adicional" });
    }
    return opts;
  });
  const primaryWhatsapp =
    (primaryContact?.whatsapp && !primaryContact.whatsapp_outdated
      ? primaryContact.whatsapp
      : primaryContact?.phone && !primaryContact.phone_outdated
        ? primaryContact.phone
        : null) ??
    contacts
      .map((c) =>
        c.whatsapp?.trim() && !c.whatsapp_outdated
          ? c.whatsapp
          : c.phone?.trim() && !c.phone_outdated
            ? c.phone
            : null
      )
      .find(Boolean) ??
    null;
  const primaryEmail = primaryContact?.email ?? contacts.map((c) => c.email).find(Boolean) ?? null;

  useEffect(() => {
    if (followUpId) setApproachOpen(true);
  }, [followUpId]);

  useEffect(() => {
    if (openMeetingForm) setMeetingOpen(true);
  }, [openMeetingForm]);

  const loadScheduledMeeting = useCallback(async () => {
    const res = await fetch(`/api/clients/${initialClient.id}/upcoming-agendas`, { credentials: "same-origin" });
    if (!res.ok) {
      setScheduledMeeting(null);
      return null;
    }
    const data = (await res.json()) as {
      items?: Array<{ kind: string; id: number; label: string; scheduled_at: string; product_name?: string | null }>;
    };
    const meeting = (data.items ?? []).find((item) => item.kind === "meeting");
    const next = meeting
      ? {
          id: meeting.id,
          starts_at: meeting.scheduled_at,
          label: meeting.label,
          product_name: meeting.product_name ?? null
        }
      : null;
    setScheduledMeeting(next);
    return next;
  }, [initialClient.id]);

  useEffect(() => {
    void loadScheduledMeeting();
  }, [loadScheduledMeeting]);

  useEffect(() => {
    setOppList(opportunities);
  }, [opportunities]);

  useEffect(() => {
    setContacts(initialContacts);
  }, [initialContacts]);

  useEffect(() => {
    const q = parseLeadQualification(initialClient.lead_qualification);
    setLeadQualification(q);
    setClientDraft((d) => ({ ...d, lead_qualification: q }));
  }, [initialClient.lead_qualification]);

  useEffect(() => {
    setInProspeccao(Boolean(initialClient.in_prospeccao_queue ?? true));
  }, [initialClient.in_prospeccao_queue]);

  useEffect(() => {
    setIsExistingCustomer(Boolean(initialClient.is_existing_customer));
  }, [initialClient.is_existing_customer]);

  useEffect(() => {
    if (!oppModalOpen || linkedProducts.length === 0) return;
    setNewOppProductId(String(linkedProducts[0]!.product_id));
  }, [oppModalOpen, linkedProducts]);

  const visibleOpportunities = useMemo(() => {
    if (showAllOpportunities) return oppList;
    return oppList.filter((o) => (o.engagement_status ?? "active") === "active" || o.outcome !== "open");
  }, [oppList, showAllOpportunities]);

  const hasHiddenInactiveOpportunities = useMemo(
    () => oppList.some((o) => o.outcome === "open" && (o.engagement_status ?? "active") === "inactive"),
    [oppList]
  );

  const opportunityProductOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const o of oppList) {
      if (o.outcome === "open" && (o.engagement_status ?? "active") !== "active") continue;
      map.set(o.product_id, o.product_name);
    }
    return [...map.entries()]
      .map(([product_id, name]) => ({ product_id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [oppList]);

  const [newContact, setNewContact] = useState({
    name: "",
    job_title: "",
    phone: "",
    whatsapp: "",
    email: "",
    profile_tags: [] as string[]
  });
  const [newContactTagsText, setNewContactTagsText] = useState("");
  const [newContactSecondPhone, setNewContactSecondPhone] = useState(false);
  const [primarySavingId, setPrimarySavingId] = useState<number | null>(null);

  async function addContact(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch(`/api/clients/${initialClient.id}/contacts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...newContact,
        whatsapp: newContactSecondPhone ? newContact.whatsapp || null : null,
        profile_tags: newContact.profile_tags,
        verification_status: "unverified"
      })
    });
    const data = (await res.json()) as { error?: string; id?: number };
    if (!res.ok) {
      setError(data.error ?? "Erro ao adicionar contato");
      return;
    }
    setContacts((list) => [
      ...list,
      {
        id: data.id ?? Date.now(),
        name: newContact.name,
        job_title: newContact.job_title || null,
        phone: newContact.phone || null,
        whatsapp: newContact.whatsapp || null,
        email: newContact.email || null,
        notes: null,
        verification_status: "unverified",
        origin: CONTACT_ORIGIN.manual,
        profile_tags: newContact.profile_tags
      }
    ]);
    setNewContact({ name: "", job_title: "", phone: "", whatsapp: "", email: "", profile_tags: [] });
    setNewContactTagsText("");
    setNewContactSecondPhone(false);
    setAddingContact(false);
    router.refresh();
  }

  async function markPrimaryPhone(contactId: number) {
    setPrimarySavingId(contactId);
    setError(null);
    const res = await fetch(`/api/contacts/${contactId}/set-primary-phone`, { method: "POST" });
    const data = (await res.json()) as { error?: string };
    setPrimarySavingId(null);
    if (!res.ok) {
      setError(data.error ?? "Não foi possível marcar o telefone principal.");
      return;
    }
    setContacts((list) =>
      sortContactsForDisplay(list.map((c) => ({ ...c, is_primary_phone: c.id === contactId })))
    );
    router.refresh();
  }

  async function saveContact(contact: ClientContact) {
    setError(null);
    const res = await fetch(`/api/contacts/${contact.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(contact)
    });
    if (!res.ok) {
      setError("Erro ao salvar contato.");
      return false;
    }
    const previous = contacts.find((c) => c.id === contact.id);
    const phoneChanged =
      (previous?.phone ?? "").replace(/\D/g, "") !== (contact.phone ?? "").replace(/\D/g, "");
    const whatsappChanged =
      (previous?.whatsapp ?? "").replace(/\D/g, "") !== (contact.whatsapp ?? "").replace(/\D/g, "");
    const saved: ClientContact = {
      ...contact,
      phone_outdated: phoneChanged ? false : Boolean(contact.phone_outdated ?? previous?.phone_outdated),
      whatsapp_outdated: whatsappChanged
        ? false
        : Boolean(contact.whatsapp_outdated ?? previous?.whatsapp_outdated)
    };
    setContacts((list) => list.map((c) => (c.id === contact.id ? saved : c)));
    router.refresh();
    return true;
  }

  function openContactEdit(contact: ClientContact) {
    setContactEditDraft({ ...contact });
  }

  async function submitContactEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!contactEditDraft) return;
    setSavingContactEdit(true);
    const ok = await saveContact(contactEditDraft);
    setSavingContactEdit(false);
    if (ok) setContactEditDraft(null);
  }

  async function saveClient(e: React.FormEvent) {
    e.preventDefault();
    setSavingClient(true);
    setError(null);
    const res = await fetch(`/api/clients/${initialClient.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cnpj: clientDraft.cnpj || null,
        legal_name: clientDraft.legal_name || null,
        trade_name: clientDraft.trade_name || null,
        segment: clientDraft.segment || null,
        city: clientDraft.city || null,
        uf: clientDraft.uf || null,
        address: clientDraft.address || null,
        website: clientDraft.website || null,
        instagram: clientDraft.instagram || null,
        notes: clientDraft.notes || null,
        bdr_user_id: clientDraft.bdr_user_id ? Number(clientDraft.bdr_user_id) : null,
        product_ids: clientDraft.product_ids,
        lead_qualification: clientDraft.lead_qualification
      })
    });
    setSavingClient(false);
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Erro ao salvar empresa");
      return;
    }
    setEditEmpresa(false);
    router.refresh();
  }

  function cancelEmpresaEdit() {
    setEditEmpresa(false);
    setClientDraft({
      cnpj: initialClient.cnpj ?? "",
      legal_name: initialClient.legal_name ?? "",
      trade_name: initialClient.trade_name ?? "",
      segment: initialClient.segment ?? "",
      city: initialClient.city ?? "",
      uf: initialClient.uf ?? "",
      address: initialClient.address ?? "",
      website: initialClient.website ?? "",
      instagram: initialClient.instagram ?? "",
      notes: initialClient.notes ?? "",
      bdr_user_id: initialClient.bdr_user_id ? String(initialClient.bdr_user_id) : "",
      product_ids: linkedProducts.map((p) => p.product_id),
      lead_qualification: parseLeadQualification(initialClient.lead_qualification)
    });
  }

  async function changeLeadQualification(next: LeadQualification) {
    if (next === leadQualification || savingQualification) return;
    setSavingQualification(true);
    setError(null);
    const prev = leadQualification;
    setLeadQualification(next);
    const res = await fetch(`/api/clients/${initialClient.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lead_qualification: next })
    });
    setSavingQualification(false);
    if (!res.ok) {
      setLeadQualification(prev);
      setError("Erro ao atualizar qualificação.");
      return;
    }
    router.refresh();
  }

  async function changeExistingCustomer(next: boolean) {
    if (next === isExistingCustomer || savingExistingCustomer) return;
    setSavingExistingCustomer(true);
    setError(null);
    const prev = isExistingCustomer;
    setIsExistingCustomer(next);
    const res = await fetch(`/api/clients/${initialClient.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_existing_customer: next })
    });
    setSavingExistingCustomer(false);
    if (!res.ok) {
      setIsExistingCustomer(prev);
      setError("Erro ao atualizar “Já é cliente”.");
      return;
    }
    router.refresh();
  }

  function cancelContactsEdit() {
    setAddingContact(false);
    setContactEditDraft(null);
    setContacts(initialContacts);
    setNewContact({ name: "", job_title: "", phone: "", whatsapp: "", email: "", profile_tags: [] });
    setNewContactTagsText("");
    setNewContactSecondPhone(false);
  }

  function openProductLinkModal() {
    setError(null);
    const available = allProducts.filter((p) => !linkedProducts.some((lp) => lp.product_id === p.id));
    setLinkProductId(available[0] ? String(available[0].id) : allProducts[0] ? String(allProducts[0].id) : "");
    setLinkProductCreateOpp(false);
    setProductLinkModalOpen(true);
  }

  async function confirmProductLink() {
    if (!linkProductId) {
      setError("Selecione o produto.");
      return;
    }
    setSavingProductLink(true);
    setError(null);
    const res = await fetch(`/api/clients/${initialClient.id}/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: Number(linkProductId),
        create_opportunity: linkProductCreateOpp
      })
    });
    const data = (await res.json()) as { error?: string };
    setSavingProductLink(false);
    if (!res.ok) {
      setError(data.error ?? "Erro ao associar produto");
      return;
    }
    setProductLinkModalOpen(false);
    router.refresh();
  }

  function openOppModal() {
    setError(null);
    if (linkedProducts.length === 0) {
      setError("Vincule ao menos um produto em Empresa antes de criar a oportunidade.");
      return;
    }
    setNewOppProductId(String(linkedProducts[0]!.product_id));
    const defaultBdr =
      initialClient.bdr_user_id ?? bdr?.id ?? (bdrs[0]?.id != null ? bdrs[0].id : null);
    setNewOppBdrId(defaultBdr != null ? String(defaultBdr) : "");
    setReturnToProspeccao(true);
    setOppModalOpen(true);
  }

  const engagementProductId = useMemo(() => {
    if (engagementContext?.kind === "opportunity") return engagementContext.productId;
    return undefined;
  }, [engagementContext]);

  const pickEngagementContext = useCallback((_actionLabel: string) => {
    return new Promise<ClientEngagementContext>((resolve) => {
      contextPickRef.current = resolve;
      setEngagementLinkMode("pick");
      setEngagementLinkOpen(true);
    });
  }, []);

  const resolveEngagementForContact = useCallback(async () => {
    const ctx = await pickEngagementContext("contato rápido");
    setEngagementContext(ctx);
    if (ctx.kind === "opportunity") {
      return { productId: ctx.productId, productName: ctx.productName };
    }
    return { productId: null, productName: null };
  }, [pickEngagementContext]);

  function onEngagementLinkContinue(ctx: ClientEngagementContext) {
    setEngagementContext(ctx);
    const mode = engagementLinkMode;
    setEngagementLinkOpen(false);
    setEngagementLinkMode(null);
    if (mode === "pick") {
      contextPickRef.current?.(ctx);
      contextPickRef.current = null;
      return;
    }
    if (mode === "approach") setApproachOpen(true);
  }

  function closeEngagementLinkModal() {
    setEngagementLinkOpen(false);
    setEngagementLinkMode(null);
    contextPickRef.current = null;
  }

  function openOppModalFromContext() {
    closeEngagementLinkModal();
    setScheduleWizardOpen(false);
    openOppModal();
  }

  function onScheduleWizardContinue(intent: "schedule" | "meeting", ctx: ClientEngagementContext) {
    setEngagementContext(ctx);
    setScheduleWizardOpen(false);
    const productId = ctx.kind === "opportunity" ? ctx.productId : linkedProducts[0]?.product_id;
    if (intent === "schedule") setScheduleContactOpen(true);
    else {
      setMeetingProductId(productId ?? undefined);
      setEditingMeetingId(null);
      setMeetingOpen(true);
    }
  }

  function openEnrollProspeccaoModal() {
    setError(null);
    if (!opportunityProductOptions.length) {
      setError("Cadastre uma oportunidade antes de colocar o cliente em prospecção.");
      return;
    }
    setProspeccaoProductId(String(opportunityProductOptions[0].product_id));
    const defaultBdr =
      initialClient.bdr_user_id ?? bdr?.id ?? (bdrs[0]?.id != null ? bdrs[0].id : null);
    setProspeccaoBdrId(defaultBdr != null ? String(defaultBdr) : "");
    setProspeccaoModalOpen(true);
  }

  async function confirmEnrollProspeccao() {
    if (!prospeccaoProductId) {
      setError("Selecione o produto.");
      return;
    }
    if (!prospeccaoBdrId) {
      setError("Selecione a BDR.");
      return;
    }
    setSavingProspeccao(true);
    setError(null);
    const res = await fetch(`/api/clients/${initialClient.id}/prospeccao-queue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: Number(prospeccaoProductId),
        bdr_user_id: Number(prospeccaoBdrId)
      })
    });
    const data = (await res.json()) as { error?: string };
    setSavingProspeccao(false);
    if (!res.ok) {
      setError(data.error ?? "Erro ao entrar na prospecção");
      return;
    }
    setInProspeccao(true);
    setProspeccaoModalOpen(false);
    router.refresh();
  }

  async function createOpportunity() {
    setError(null);
    const productId = Number(newOppProductId) || linkedProducts[0]?.product_id;
    if (!productId) {
      setError("Vincule um produto ao cliente em Empresa.");
      return;
    }
    const bdrId = Number(newOppBdrId) || initialClient.bdr_user_id || bdr?.id;
    if (!bdrId) {
      setError("Selecione a BDR responsável pela oportunidade.");
      return;
    }
    const res = await fetch("/api/opportunities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: initialClient.id,
        product_id: productId,
        title: newOppTitle || undefined,
        origin_bdr_user_id: bdrId ?? undefined,
        owner_user_id: bdrId ?? undefined,
        return_to_prospection: returnToProspeccao
      })
    });
    const data = (await res.json()) as { error?: string; id?: number };
    if (!res.ok) {
      setError(data.error ?? "Erro ao criar oportunidade");
      return;
    }
    setNewOppTitle("");
    setOppModalOpen(false);
    router.refresh();
  }

  function startOpportunityTitleEdit(opp: (typeof oppList)[0]) {
    setOppTitleEditId(opp.id);
    setOppTitleDraft(opp.title.trim());
  }

  function cancelOpportunityTitleEdit() {
    setOppTitleEditId(null);
    setOppTitleDraft("");
  }

  async function saveOpportunityTitle(opp: (typeof oppList)[0]) {
    const title = oppTitleDraft.trim();
    if (!title) {
      setError("Informe a descrição da oportunidade.");
      return;
    }
    setSavingOppTitle(true);
    setError(null);
    const res = await fetch(`/api/opportunities/${opp.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, expected_version: opp.row_version })
    });
    const data = (await res.json()) as {
      error?: string;
      opportunity?: { title?: string; row_version?: number };
    };
    setSavingOppTitle(false);
    if (!res.ok) {
      setError(data.error ?? "Erro ao salvar descrição");
      return;
    }
    const nextTitle = data.opportunity?.title?.trim() ?? title;
    const nextVersion = data.opportunity?.row_version ?? opp.row_version + 1;
    setOppList((list) =>
      list.map((o) => (o.id === opp.id ? { ...o, title: nextTitle, row_version: nextVersion } : o))
    );
    cancelOpportunityTitleEdit();
    router.refresh();
  }

  async function patchOpportunityOwner(opp: (typeof oppList)[0], ownerUserId: number) {
    setError(null);
    const res = await fetch(`/api/opportunities/${opp.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ owner_user_id: ownerUserId, expected_version: opp.row_version })
    });
    const data = (await res.json()) as { error?: string; owner_user_id?: number | null; row_version?: number };
    if (!res.ok) {
      setError(data.error ?? "Erro ao atualizar BDR da oportunidade");
      return;
    }
    setOppList((list) =>
      list.map((o) =>
        o.id === opp.id
          ? {
              ...o,
              owner_user_id: ownerUserId,
              owner_name: bdrs.find((b) => b.id === ownerUserId)?.name ?? o.owner_name,
              row_version: data.row_version ?? o.row_version + 1
            }
          : o
      )
    );
    router.refresh();
  }

  async function removeOpportunity(opp: (typeof oppList)[0]) {
    if (!(await requestCadastroDelete(opp.title))) return;
    setError(null);
    const res = await fetch(`/api/opportunities/${opp.id}`, { method: "DELETE" });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Não foi possível excluir a oportunidade");
      return;
    }
    setOppList((list) => list.filter((o) => o.id !== opp.id));
    router.refresh();
  }

  async function removeClient() {
    const label = clientDisplayName;
    const ok = window.confirm(
      `Excluir o cliente “${label}”?\n\nSerão removidos contatos, abordagens, oportunidades, agendamentos e demais registros vinculados a este lead. Esta ação não pode ser desfeita.`
    );
    if (!ok) return;
    setDeletingClient(true);
    setError(null);
    const res = await fetch(`/api/clients/${initialClient.id}`, { method: "DELETE" });
    const data = (await res.json()) as { error?: string };
    setDeletingClient(false);
    if (!res.ok) {
      setError(data.error ?? "Não foi possível excluir o cliente");
      return;
    }
    router.push("/clientes");
    router.refresh();
  }

  async function updateVerification(contactId: number, status: ContactVerification) {
    const contact = contacts.find((c) => c.id === contactId);
    if (!contact) return;
    const res = await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...contact, verification_status: status })
    });
    if (!res.ok) {
      setError("Não foi possível atualizar verificação.");
      return;
    }
    setContacts((list) => list.map((c) => (c.id === contactId ? { ...c, verification_status: status } : c)));
    router.refresh();
  }

  const localLabel = [initialClient.city, initialClient.uf].filter(Boolean).join(" / ");
  const websiteHref = externalWebHref(initialClient.website);
  const instagramLink = instagramHref(initialClient.instagram);
  /** Produtos do cadastro do cliente (oportunidade sempre vinculada a eles). */
  const oppProductOptions = linkedProducts;
  const productOptions =
    linkedProducts.length > 0 ? linkedProducts : allProducts.map((p) => ({ product_id: p.id, name: p.name }));

  return (
    <div>
      <ClientDetailHeader
        clientDisplayName={clientDisplayName}
        legalName={initialClient.legal_name}
        isExistingCustomer={isExistingCustomer}
        savingExistingCustomer={savingExistingCustomer}
        onChangeExistingCustomer={(next) => void changeExistingCustomer(next)}
        inProspeccao={inProspeccao}
        leadQualification={leadQualification}
        savingQualification={savingQualification}
        onChangeLeadQualification={(q) => void changeLeadQualification(q)}
        bdrName={bdr?.name ?? null}
        contactShortcuts={{
          clientName: clientDisplayName,
          contactName: primaryContact?.name,
          phone: primaryPhone,
          whatsapp: primaryWhatsapp,
          email: primaryEmail,
          productId: linkedProducts[0]?.product_id,
          productName: linkedProducts[0]?.name,
          clientId: initialClient.id,
          contactId: primaryContact?.id,
          dialOptions: contactDialOptions,
          resolveEngagement: resolveEngagementForContact
        }}
        linkedProducts={linkedProducts}
        onAssociateProduct={openProductLinkModal}
        onRegisterApproach={() => {
          setEngagementLinkMode("approach");
          setEngagementLinkOpen(true);
        }}
        onSchedule={() => setScheduleWizardOpen(true)}
        onNewOpportunity={openOppModal}
        onEnrollProspeccao={!inProspeccao ? openEnrollProspeccaoModal : undefined}
        canReconsult={canReconsult}
        onReconsult={() => setReconsultOpen(true)}
        onDeleteClient={() => void removeClient()}
        deletingClient={deletingClient}
      />

      <ClientReconsultModal
        open={reconsultOpen}
        clientId={initialClient.id}
        onClose={() => setReconsultOpen(false)}
        onApplied={() => router.refresh()}
      />

      <ClientEngagementLinkModal
        open={engagementLinkOpen}
        title={engagementLinkMode === "pick" ? "Contexto do contato" : "Registrar abordagem"}
        clientDisplayName={clientDisplayName}
        actionHint={
          engagementLinkMode === "pick"
            ? "Escolha o vínculo para este contato."
            : "Onde deseja registrar este contato?"
        }
        opportunities={oppList as ClientOpportunityOption[]}
        onClose={closeEngagementLinkModal}
        onContinue={onEngagementLinkContinue}
        onCreateOpportunity={openOppModalFromContext}
      />
      <ClientScheduleIntentModal
        open={scheduleWizardOpen}
        clientDisplayName={clientDisplayName}
        opportunities={oppList as ClientOpportunityOption[]}
        onClose={() => setScheduleWizardOpen(false)}
        onContinue={onScheduleWizardContinue}
        onCreateOpportunity={openOppModalFromContext}
      />

      <MeetingFormModal
        open={meetingOpen}
        onClose={() => {
          setMeetingOpen(false);
          setEditingMeetingId(null);
        }}
        onSaved={() => {
          void loadScheduledMeeting();
        }}
        meetingId={editingMeetingId ?? undefined}
        clientId={initialClient.id}
        clientName={clientDisplayName}
        contacts={contacts}
        products={allProducts.filter((p) => linkedProducts.some((lp) => lp.product_id === p.id) || linkedProducts.length === 0)}
        bdrs={bdrs}
        allUsers={allUsers}
        defaultBdrUserId={
          engagementContext?.kind === "opportunity" && engagementContext.ownerUserId
            ? engagementContext.ownerUserId
            : initialClient.bdr_user_id ?? bdrs[0]?.id
        }
        defaultProductId={meetingProductId ?? engagementProductId ?? linkedProducts[0]?.product_id}
        defaultContactId={primaryContact?.id}
      />
      <ApproachWorkflowModal
        open={approachOpen}
        onClose={() => setApproachOpen(false)}
        clientId={initialClient.id}
        clientName={clientDisplayName}
        contacts={contacts}
        products={allProducts.filter((p) => linkedProducts.some((lp) => lp.product_id === p.id) || linkedProducts.length === 0)}
        defaultChannel="call"
        defaultContactId={primaryContact?.id}
        defaultProductId={engagementProductId ?? linkedProducts[0]?.product_id}
        followUpId={followUpId}
      />
      <ScheduleContactModal
        open={scheduleContactOpen}
        onClose={() => setScheduleContactOpen(false)}
        clientId={initialClient.id}
        clientName={clientDisplayName}
        products={allProducts.filter((p) => linkedProducts.some((lp) => lp.product_id === p.id) || linkedProducts.length === 0)}
        defaultProductId={engagementProductId ?? linkedProducts[0]?.product_id}
        inProspeccao={inProspeccao}
        bdrUserId={initialClient.bdr_user_id}
        bdrs={bdrs.map((b) => ({ id: b.id, name: b.name }))}
      />

      <CadastroModal
        open={prospeccaoModalOpen}
        title="Entrar na prospecção"
        onClose={() => !savingProspeccao && setProspeccaoModalOpen(false)}
      >
        <p className="muted" style={{ marginTop: 0, marginBottom: 12, fontSize: "0.875rem" }}>
          O cliente voltará à fila de prospecção. Escolha o produto (das oportunidades deste cliente) e a BDR responsável.
        </p>
        <div className="field">
          <label className="label">Produto</label>
          <select
            className="select"
            value={prospeccaoProductId}
            onChange={(e) => setProspeccaoProductId(e.target.value)}
            disabled={savingProspeccao}
          >
            <option value="">Selecione</option>
            {opportunityProductOptions.map((p) => (
              <option key={p.product_id} value={p.product_id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label">BDR</label>
          <select
            className="select"
            value={prospeccaoBdrId}
            onChange={(e) => setProspeccaoBdrId(e.target.value)}
            disabled={savingProspeccao}
          >
            <option value="">Selecione</option>
            {bdrs.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            className="btn"
            disabled={savingProspeccao}
            onClick={() => setProspeccaoModalOpen(false)}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={savingProspeccao}
            onClick={() => void confirmEnrollProspeccao()}
          >
            {savingProspeccao ? "Salvando…" : "Confirmar"}
          </button>
        </div>
      </CadastroModal>

      <CadastroModal
        open={productLinkModalOpen}
        title="Associar produto ao cliente"
        onClose={() => !savingProductLink && setProductLinkModalOpen(false)}
      >
        <p className="muted" style={{ marginTop: 0, fontSize: "0.875rem" }}>
          O produto é adicionado ao cadastro; os já vinculados permanecem.
        </p>
        <div className="field">
          <label className="label">Produto</label>
          <select
            className="select"
            value={linkProductId}
            onChange={(e) => setLinkProductId(e.target.value)}
            disabled={savingProductLink}
          >
            <option value="">Selecione</option>
            {allProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {linkedProducts.some((lp) => lp.product_id === p.id) ? " (já vinculado)" : ""}
              </option>
            ))}
          </select>
        </div>
        <label style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "flex-start" }}>
          <input
            type="checkbox"
            checked={linkProductCreateOpp}
            onChange={(e) => setLinkProductCreateOpp(e.target.checked)}
            disabled={savingProductLink}
            style={{ marginTop: 4 }}
          />
          <span>Criar oportunidade aberta para este produto</span>
        </label>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn" disabled={savingProductLink} onClick={() => setProductLinkModalOpen(false)}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" disabled={savingProductLink} onClick={() => void confirmProductLink()}>
            {savingProductLink ? "Salvando…" : "Confirmar"}
          </button>
        </div>
      </CadastroModal>

      <CadastroModal open={oppModalOpen} title="Nova oportunidade" onClose={() => setOppModalOpen(false)}>
        <div className="field">
          <label className="label">Produto</label>
          {oppProductOptions.length === 1 ? (
            <p style={{ margin: "0.35rem 0 0", fontWeight: 600 }}>{oppProductOptions[0]!.name}</p>
          ) : (
            <select className="select" value={newOppProductId} onChange={(e) => setNewOppProductId(e.target.value)}>
              {oppProductOptions.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <p className="muted" style={{ fontSize: "0.8125rem", marginTop: 6, marginBottom: 0 }}>
            Produto(s) vinculado(s) ao cadastro da empresa.
          </p>
        </div>
        <div className="field">
          <label className="label">Título (opcional)</label>
          <input className="input" value={newOppTitle} onChange={(e) => setNewOppTitle(e.target.value)} />
        </div>
        <div className="field">
          <label className="label">BDR responsável</label>
          <select className="select" value={newOppBdrId} onChange={(e) => setNewOppBdrId(e.target.value)}>
            <option value="">Selecione</option>
            {bdrs.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <p className="muted" style={{ fontSize: "0.8125rem", marginTop: 6, marginBottom: 0 }}>
            Cada oportunidade pode ter uma BDR diferente — linha de prospecção por produto.
          </p>
        </div>
        <label style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "flex-start" }}>
          <input
            type="checkbox"
            checked={returnToProspeccao}
            onChange={(e) => setReturnToProspeccao(e.target.checked)}
            style={{ marginTop: 4 }}
          />
          <span>
            Retornar o cliente para a lista de prospecção (nova ligação)
            <span className="muted" style={{ display: "block", fontSize: "0.8125rem", marginTop: 4 }}>
              {hasApproach
                ? "Como já houve tentativa de contato, ele entrará na fila como Retorno."
                : "Entrará na prospecção para primeiro contato."}
            </span>
          </span>
        </label>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={() => setOppModalOpen(false)}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void createOpportunity()}>
            Criar oportunidade
          </button>
        </div>
      </CadastroModal>

      {error ? <div className="alert alert-error">{error}</div> : null}

      {scheduledMeeting ? (
        <div className="client-scheduled-meeting">
          <p>
            Agendada reunião para{" "}
            {new Intl.DateTimeFormat("pt-BR", {
              timeZone: "America/Sao_Paulo",
              day: "2-digit",
              month: "2-digit",
              year: "numeric"
            }).format(new Date(scheduledMeeting.starts_at))}{" "}
            - {scheduledMeeting.product_name?.trim() || scheduledMeeting.label}
          </p>
          <div className="client-scheduled-meeting-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setEditingMeetingId(scheduledMeeting.id);
                setMeetingOpen(true);
              }}
            >
              Editar
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void (async () => {
                  const ok = await requestCadastroDelete(
                    `reunião de ${scheduledMeeting.product_name?.trim() || scheduledMeeting.label}`
                  );
                  if (!ok) return;
                  const meetingId = scheduledMeeting.id;
                  const res = await fetch(`/api/meetings/${meetingId}/cancel`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ scope: "all" })
                  });
                  const remaining = await loadScheduledMeeting();
                  if (remaining?.id === meetingId) {
                    setError(res.ok ? "Não foi possível excluir a reunião." : "Não foi possível excluir a reunião.");
                  }
                })();
              }}
            >
              Excluir
            </button>
          </div>
        </div>
      ) : null}

      <div className="panel client-detail-section">
        <ClientPanelHead
          title="Dados da empresa"
          actions={
            !editEmpresa ? (
              <button type="button" className="btn btn-sm" onClick={() => setEditEmpresa(true)}>
                Editar
              </button>
            ) : (
              <button type="button" className="btn btn-sm" onClick={cancelEmpresaEdit}>
                Cancelar
              </button>
            )
          }
        />

        {!editEmpresa ? (
          <dl className="client-detail-dl">
            {hasText(initialClient.cnpj) ? <DetailField label="CNPJ">{formatCnpj(initialClient.cnpj)}</DetailField> : null}
            {hasText(initialClient.legal_name) ? <DetailField label="Razão social">{initialClient.legal_name}</DetailField> : null}
            {hasText(initialClient.segment) ? <DetailField label="Segmento">{initialClient.segment}</DetailField> : null}
            {hasText(localLabel) ? <DetailField label="Cidade / UF">{localLabel}</DetailField> : null}
            {hasText(initialClient.address) ? <DetailField label="Endereço">{initialClient.address}</DetailField> : null}
            {hasText(initialClient.website) && websiteHref ? (
              <DetailField label="Site">
                <a className="app-text-link" href={websiteHref} target="_blank" rel="noreferrer noopener">
                  {initialClient.website}
                </a>
              </DetailField>
            ) : null}
            {hasText(initialClient.instagram) && instagramLink ? (
              <DetailField label="Instagram">
                <a className="app-text-link" href={instagramLink} target="_blank" rel="noreferrer noopener">
                  {initialClient.instagram}
                </a>
              </DetailField>
            ) : null}
            {hasText(fuelDisplay.fuelBrand) ? <DetailField label="Bandeira">{fuelDisplay.fuelBrand}</DetailField> : null}
            {formatParticipatesInBrandNetwork(fuelDisplay.participatesInBrandNetwork) ? (
              <DetailField label="Participa de grupo">
                {formatParticipatesInBrandNetwork(fuelDisplay.participatesInBrandNetwork)}
              </DetailField>
            ) : null}
            {fuelDisplay.anpProducts.length > 0 ? (
              <DetailField label="Produtos ANP">
                <ul className="client-detail-anp-list">
                  {fuelDisplay.anpProducts.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </DetailField>
            ) : null}
            {hasText(fuelDisplay.userNotes) ? <DetailField label="Observações">{fuelDisplay.userNotes}</DetailField> : null}
          </dl>
        ) : (
          <form onSubmit={saveClient} style={{ marginTop: "0.75rem" }}>
            <div className="field">
              <label className="label">CNPJ</label>
              <input className="input" value={clientDraft.cnpj} onChange={(e) => setClientDraft((d) => ({ ...d, cnpj: e.target.value }))} />
            </div>
            <div className="field">
              <label className="label">Razão social</label>
              <input className="input" value={clientDraft.legal_name} onChange={(e) => setClientDraft((d) => ({ ...d, legal_name: e.target.value }))} />
            </div>
            <div className="field">
              <label className="label">Nome fantasia</label>
              <input className="input" value={clientDraft.trade_name} onChange={(e) => setClientDraft((d) => ({ ...d, trade_name: e.target.value }))} />
            </div>
            <div className="field">
              <label className="label">Qualificação do lead</label>
              <LeadQualificationPicker
                value={clientDraft.lead_qualification}
                showCurrentLabel={false}
                onChange={(lead_qualification) => {
                  setClientDraft((d) => ({ ...d, lead_qualification }));
                  setLeadQualification(lead_qualification);
                }}
              />
            </div>
            <div className="filters-row">
              <div className="field">
                <label className="label">Segmento</label>
                <input className="input" value={clientDraft.segment} onChange={(e) => setClientDraft((d) => ({ ...d, segment: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">Cidade</label>
                <input className="input" value={clientDraft.city} onChange={(e) => setClientDraft((d) => ({ ...d, city: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">UF</label>
                <input className="input" maxLength={2} value={clientDraft.uf} onChange={(e) => setClientDraft((d) => ({ ...d, uf: e.target.value }))} />
              </div>
            </div>
            <div className="field">
              <label className="label">Endereço</label>
              <input className="input" value={clientDraft.address} onChange={(e) => setClientDraft((d) => ({ ...d, address: e.target.value }))} />
            </div>
            <div className="filters-row">
              <div className="field">
                <label className="label">Site</label>
                <input className="input" value={clientDraft.website} onChange={(e) => setClientDraft((d) => ({ ...d, website: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">Instagram</label>
                <input className="input" value={clientDraft.instagram} onChange={(e) => setClientDraft((d) => ({ ...d, instagram: e.target.value }))} />
              </div>
            </div>
            <div className="field">
              <label className="label">BDR</label>
              <select className="select" value={clientDraft.bdr_user_id} onChange={(e) => setClientDraft((d) => ({ ...d, bdr_user_id: e.target.value }))}>
                <option value="">—</option>
                {bdrs.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span className="label">Produtos vinculados</span>
              {allProducts.map((p) => (
                <label key={p.id} style={{ display: "block", marginBottom: 4 }}>
                  <input
                    type="checkbox"
                    checked={clientDraft.product_ids.includes(p.id)}
                    onChange={() =>
                      setClientDraft((d) => ({
                        ...d,
                        product_ids: d.product_ids.includes(p.id) ? d.product_ids.filter((id) => id !== p.id) : [...d.product_ids, p.id]
                      }))
                    }
                  />{" "}
                  {p.name}
                </label>
              ))}
            </div>
            <div className="field">
              <label className="label">Observações</label>
              <textarea className="textarea" value={clientDraft.notes} onChange={(e) => setClientDraft((d) => ({ ...d, notes: e.target.value }))} />
            </div>
            <button className="btn btn-primary" type="submit" disabled={savingClient}>
              {savingClient ? "Salvando…" : "Salvar empresa"}
            </button>
          </form>
        )}
      </div>

      <div className="panel client-detail-section">
        <ClientPanelHead
          title="Oportunidades"
          actions={
            <>
              {hasHiddenInactiveOpportunities ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowAllOpportunities((v) => !v)}
                >
                  {showAllOpportunities ? "Só ativas" : "Ver todas"}
                </button>
              ) : null}
              <button type="button" className="btn btn-primary btn-sm" onClick={openOppModal}>
                <Plus size={16} aria-hidden /> Nova oportunidade
              </button>
            </>
          }
        />
        {visibleOpportunities.length === 0 ? (
          <p className="muted client-detail-empty">Nenhuma negociação registrada.</p>
        ) : null}
        {visibleOpportunities.length > 0 ? (
          <ul className="client-opp-cards">
            {visibleOpportunities.map((o) => (
              <li key={o.id} className="client-opp-card panel">
                <div className="client-opp-card__main">
                  <strong className="client-opp-card__product">{o.product_name}</strong>
                  {o.stage_name ? <span className="client-opp-card__stage badge">{o.stage_name}</span> : null}
                  {o.outcome === "open" && o.engagement_status === "inactive" ? (
                    <span className="client-opp-card__stage badge">Inativa</span>
                  ) : null}
                  <div className="client-opp-card__title-row">
                    {oppTitleEditId === o.id ? (
                      <>
                        <input
                          className="input input-sm client-opp-card__title-input"
                          value={oppTitleDraft}
                          onChange={(e) => setOppTitleDraft(e.target.value)}
                          placeholder="Descrição da oportunidade"
                          aria-label="Descrição da oportunidade"
                          disabled={savingOppTitle}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void saveOpportunityTitle(o);
                            if (e.key === "Escape") cancelOpportunityTitleEdit();
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={savingOppTitle}
                          onClick={() => void saveOpportunityTitle(o)}
                        >
                          {savingOppTitle ? "…" : "Salvar"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={savingOppTitle}
                          onClick={cancelOpportunityTitleEdit}
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="client-opp-card__title muted">{o.title.trim() || "Sem descrição"}</p>
                        <button
                          type="button"
                          className="btn btn-icon-sm client-opp-card__title-edit"
                          aria-label={`Editar descrição da oportunidade ${o.product_name}`}
                          title="Editar descrição"
                          onClick={() => startOpportunityTitleEdit(o)}
                        >
                          <Pencil size={15} aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="client-opp-card__bdr">
                  <span className="muted client-opp-card__bdr-label">BDR</span>
                  <select
                    className="input input-sm client-opp-bdr-select"
                    value={o.owner_user_id ?? ""}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      if (id) void patchOpportunityOwner(o, id);
                    }}
                  >
                    <option value="">—</option>
                    {bdrs.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  className="btn btn-icon-sm btn-danger-outline"
                  title="Excluir oportunidade"
                  aria-label={`Excluir oportunidade ${o.title}`}
                  onClick={() => void removeOpportunity(o)}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="client-detail-tabs ui-segment" role="tablist" aria-label="Detalhes do cliente">
        <button
          type="button"
          role="tab"
          className={`ui-segment-btn${detailTab === "contacts" ? " is-active" : ""}`}
          aria-selected={detailTab === "contacts"}
          onClick={() => setDetailTab("contacts")}
        >
          Contatos
        </button>
        <button
          type="button"
          role="tab"
          className={`ui-segment-btn${detailTab === "dial" ? " is-active" : ""}`}
          aria-selected={detailTab === "dial"}
          onClick={() => setDetailTab("dial")}
        >
          Estratégia de ligação
        </button>
        <button
          type="button"
          role="tab"
          className={`ui-segment-btn${detailTab === "history" ? " is-active" : ""}`}
          aria-selected={detailTab === "history"}
          onClick={() => setDetailTab("history")}
        >
          Histórico
        </button>
      </div>

      {detailTab === "contacts" ? (
      <div className="panel client-detail-section">
        <ClientPanelHead
          title="Contatos"
          actions={
            !addingContact ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddingContact(true)}>
                Novo
              </button>
            ) : (
              <button type="button" className="btn btn-sm" onClick={cancelContactsEdit}>
                Cancelar
              </button>
            )
          }
        />
        {contacts.length === 0 && !addingContact ? (
          <p className="muted" style={{ marginTop: "0.75rem" }}>
            Nenhum contato cadastrado.
          </p>
        ) : null}

        {sortedContacts.map((contact) => (
          <ContactReadOnly
            key={contact.id}
            contact={contact}
            companyName={clientDisplayName}
            companyCity={initialClient.city}
            companyUf={initialClient.uf}
            lastCall={contactLastCalls[contact.id]}
            onEdit={() => openContactEdit(contact)}
            onSetPrimary={() => void markPrimaryPhone(contact.id)}
            settingPrimary={primarySavingId === contact.id}
          />
        ))}

        <CadastroModal
          open={contactEditDraft !== null}
          title={contactEditDraft ? `Editar contato — ${contactEditDraft.name}` : "Editar contato"}
          onClose={() => setContactEditDraft(null)}
        >
          {contactEditDraft ? (
            <form onSubmit={(e) => void submitContactEdit(e)}>
              <ContactEditor
                contact={contactEditDraft}
                onChange={setContactEditDraft}
                onVerify={async (status) => {
                  const updated = { ...contactEditDraft, verification_status: status };
                  setContactEditDraft(updated);
                  const ok = await saveContact(updated);
                  if (ok) setContacts((list) => list.map((c) => (c.id === updated.id ? updated : c)));
                }}
                hideSaveButton
              />
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: "0.75rem" }}>
                <button type="button" className="btn" onClick={() => setContactEditDraft(null)} disabled={savingContactEdit}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingContactEdit}>
                  {savingContactEdit ? "Salvando…" : "Salvar contato"}
                </button>
              </div>
            </form>
          ) : null}
        </CadastroModal>

        {addingContact ? (
          <form
            onSubmit={addContact}
            style={{
              marginTop: "0.75rem",
              paddingTop: "0.75rem",
              borderTop: contacts.length ? "1px solid var(--border)" : undefined
            }}
          >
            <h4 style={{ marginTop: 0 }}>Novo contato</h4>
            <ContactFormFields
              name={newContact.name}
              job_title={newContact.job_title}
              phone={newContact.phone}
              email={newContact.email}
              profileTagsText={newContactTagsText}
              onProfileTagsTextChange={(text) => {
                setNewContactTagsText(text);
                setNewContact((c) => ({ ...c, profile_tags: parseProfileTagsInput(text) }));
              }}
              secondPhone={newContact.whatsapp}
              includeSecondPhone={newContactSecondPhone}
              onIncludeSecondPhoneChange={(open) => {
                setNewContactSecondPhone(open);
                if (!open) setNewContact((c) => ({ ...c, whatsapp: "" }));
              }}
              onChange={(patch) => setNewContact((c) => ({ ...c, ...patch }))}
              nameRequired
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-primary" type="submit">
                Salvar contato
              </button>
              <button type="button" className="btn" onClick={() => setAddingContact(false)}>
                Fechar
              </button>
            </div>
          </form>
        ) : null}
      </div>
      ) : null}

      {detailTab === "dial" ? (
        <ClientDialPhonesPanel clientId={initialClient.id} />
      ) : null}

      {detailTab === "history" ? (
      <div className="panel client-detail-section">
        <ClientPanelHead title="Histórico" />
        <ClientTimeline clientId={initialClient.id} />
      </div>
      ) : null}
    </div>
  );
}

function LastCallSummary({ attempt }: { attempt: ContactLastCallAttempt }) {
  const { display, fullTitle } = compactTechnicalFailureLabel(attempt.result_label);
  return (
    <span className="client-contact-last-call" title="Última tentativa de ligação">
      {formatSpDateTime(attempt.occurred_at)} —{" "}
      <span className={fullTitle ? "client-last-call-technical" : undefined} title={fullTitle ?? undefined}>
        {display}
      </span>
    </span>
  );
}

function ContactReadOnly({
  contact,
  companyName,
  companyCity,
  companyUf,
  lastCall,
  onEdit,
  onSetPrimary,
  settingPrimary
}: {
  contact: ClientContact;
  companyName: string;
  companyCity: string | null;
  companyUf: string | null;
  lastCall?: ContactLastCallAttempt;
  onEdit: () => void;
  onSetPrimary: () => void;
  settingPrimary?: boolean;
}) {
  const canBePrimary = hasText(contact.phone) || hasText(contact.whatsapp);
  const isPrimary = Boolean(contact.is_primary_phone);
  const displayTags = displayContactProfileTags(contact);
  const showJobTitle = hasText(contact.job_title) && !isSocioJobTitle(contact.job_title);
  const showSocioSearch = isSocioJobTitle(contact.job_title) && hasText(contact.name);
  const socioSearchHref = showSocioSearch
    ? buildSocioDiscoverySearchUrl({
        socioName: contact.name,
        companyName,
        city: companyCity,
        uf: companyUf
      })
    : null;

  return (
    <div className="client-contact-readonly">
      <div className="client-contact-readonly-body">
        <div className="client-contact-name-row">
          <strong>{contact.name}</strong>
          {showSocioSearch && socioSearchHref ? (
            <a
              href={socioSearchHref}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-icon-sm client-contact-socio-search"
              title="Buscar nome do sócio + empresa no Google (notícias, redes, contatos)"
              aria-label={`Buscar ${contact.name} no Google`}
            >
              <Search size={16} aria-hidden />
            </a>
          ) : null}
          {showJobTitle ? <span className="muted"> · {contact.job_title}</span> : null}
          {isPrimary ? (
            <span className="badge badge-contact-primary" title="Usado em Ligar e prospecção">
              <Star size={11} aria-hidden />
              Principal
            </span>
          ) : null}
          {contact.verification_status === "confirmed" ? (
            <span className="badge badge-verified client-contact-badge-gap">
              Verificado
            </span>
          ) : null}
          {displayTags.map((tag) => (
            <span key={tag} className="badge badge-contact-profile-tag client-contact-badge-gap" title="Tag de perfil">
              {tag}
            </span>
          ))}
        </div>
        <div className="client-contact-readonly-meta">
          {hasText(contact.phone) ? (
            <span className={contact.phone_outdated ? "client-contact-phone-outdated" : undefined}>
              <Phone size={14} aria-hidden />{" "}
              <span className={contact.phone_outdated ? "client-contact-phone-struck" : undefined}>
                {formatPhoneDisplay(contact.phone)}
              </span>
              {contact.phone_outdated ? <span className="muted"> (desatualizado)</span> : null}
            </span>
          ) : null}
          {lastCall ? (
            <LastCallSummary attempt={lastCall} />
          ) : null}
          {hasText(contact.whatsapp) && contact.whatsapp !== contact.phone ? (
            <span className={contact.whatsapp_outdated ? "client-contact-phone-outdated" : undefined}>
              <Phone size={14} aria-hidden />{" "}
              <span className={contact.whatsapp_outdated ? "client-contact-phone-struck" : undefined}>
                {formatPhoneDisplay(contact.whatsapp)}
              </span>
              <span className="muted"> (telefone adicional)</span>
              {contact.whatsapp_outdated ? <span className="muted"> (desatualizado)</span> : null}
            </span>
          ) : null}
          {hasText(contact.email) ? (
            <span>
              <Mail size={14} aria-hidden /> {contact.email}
            </span>
          ) : null}
          <span className="muted">Origem: {formatContactOrigin(contact.origin)}</span>
        </div>
      </div>
      <div className="client-contact-readonly-actions">
        {canBePrimary && !isPrimary ? (
          <button
            type="button"
            className="btn"
            disabled={settingPrimary}
            onClick={onSetPrimary}
            title="Usar este contato em Ligar, WhatsApp rápido e lista de prospecção"
          >
            {settingPrimary ? "Salvando…" : "Marcar telefone principal"}
          </button>
        ) : null}
        <button type="button" className="btn client-contact-edit-btn" onClick={onEdit}>
          Editar
        </button>
      </div>
    </div>
  );
}

type ContactFormPatch = {
  name?: string;
  job_title?: string;
  phone?: string;
  email?: string;
  whatsapp?: string;
  profile_tags?: string[];
};

function ContactFormFields({
  name,
  job_title,
  phone,
  email,
  profileTagsText,
  onProfileTagsTextChange,
  secondPhone,
  includeSecondPhone,
  onIncludeSecondPhoneChange,
  onChange,
  nameRequired,
  phoneOutdated,
  secondPhoneOutdated
}: {
  name: string;
  job_title: string;
  phone: string;
  email: string;
  profileTagsText: string;
  onProfileTagsTextChange: (text: string) => void;
  secondPhone: string;
  includeSecondPhone: boolean;
  onIncludeSecondPhoneChange: (open: boolean) => void;
  onChange: (patch: ContactFormPatch) => void;
  nameRequired?: boolean;
  phoneOutdated?: boolean;
  secondPhoneOutdated?: boolean;
}) {
  return (
    <>
      <div className="field">
        <label className="label">Nome</label>
        <input
          className="input"
          value={name}
          onChange={(e) => onChange({ name: e.target.value })}
          required={nameRequired}
        />
      </div>
      <div className="field">
        <label className="label">Cargo</label>
        <input className="input" value={job_title} onChange={(e) => onChange({ job_title: e.target.value })} />
      </div>
      <div className="field">
        <label className="label">Tags</label>
        <input
          className="input"
          value={profileTagsText}
          onChange={(e) => onProfileTagsTextChange(e.target.value)}
          placeholder="Ex.: Sócio, Decisor — separadas por vírgula"
        />
      </div>
      <div className="field">
        <label className="label">
          Telefone
          {phoneOutdated ? <span className="muted"> (desatualizado)</span> : null}
        </label>
        <input
          className={phoneOutdated ? "input client-contact-phone-struck" : "input"}
          value={phone}
          onChange={(e) => onChange({ phone: e.target.value })}
        />
      </div>
      <div className="field">
        <label className="label">E-mail</label>
        <input className="input" type="email" value={email} onChange={(e) => onChange({ email: e.target.value })} />
      </div>
      {!includeSecondPhone ? (
        <button type="button" className="btn contact-add-phone-btn" onClick={() => onIncludeSecondPhoneChange(true)}>
          + Incluir outro telefone
        </button>
      ) : (
        <div className="field">
          <div className="contact-second-phone-head">
            <label className="label" style={{ marginBottom: 0 }}>
              Telefone adicional
              {secondPhoneOutdated ? <span className="muted"> (desatualizado)</span> : null}
            </label>
            <button type="button" className="btn contact-second-phone-remove" onClick={() => onIncludeSecondPhoneChange(false)}>
              Remover
            </button>
          </div>
          <input
            className={secondPhoneOutdated ? "input client-contact-phone-struck" : "input"}
            value={secondPhone}
            onChange={(e) => onChange({ whatsapp: e.target.value })}
            placeholder="Opcional"
          />
        </div>
      )}
    </>
  );
}

function ContactEditor({
  contact,
  onChange,
  onSave,
  onVerify,
  hideSaveButton
}: {
  contact: ClientContact;
  onChange: (c: ClientContact) => void;
  onSave?: () => void;
  onVerify: (s: ContactVerification) => void | Promise<void>;
  hideSaveButton?: boolean;
}) {
  const [includeSecondPhone, setIncludeSecondPhone] = useState(() => hasText(contact.whatsapp));
  const [profileTagsText, setProfileTagsText] = useState(() => formatProfileTagsForInput(contact.profile_tags));

  useEffect(() => {
    setIncludeSecondPhone(hasText(contact.whatsapp));
    setProfileTagsText(formatProfileTagsForInput(contact.profile_tags));
  }, [contact.id, contact.whatsapp, contact.profile_tags]);

  return (
    <div>
      <ContactFormFields
        name={contact.name}
        job_title={contact.job_title ?? ""}
        phone={contact.phone ?? ""}
        phoneOutdated={Boolean(contact.phone_outdated)}
        secondPhoneOutdated={Boolean(contact.whatsapp_outdated)}
        email={contact.email ?? ""}
        profileTagsText={profileTagsText}
        onProfileTagsTextChange={(text) => {
          setProfileTagsText(text);
          onChange({ ...contact, profile_tags: parseProfileTagsInput(text) });
        }}
        secondPhone={contact.whatsapp ?? ""}
        includeSecondPhone={includeSecondPhone}
        onIncludeSecondPhoneChange={(open) => {
          setIncludeSecondPhone(open);
          if (!open) onChange({ ...contact, whatsapp: "" });
        }}
        onChange={(patch) => {
          const next = { ...contact, ...patch };
          if (patch.phone != null) {
            const changed = (contact.phone ?? "").replace(/\D/g, "") !== patch.phone.replace(/\D/g, "");
            if (changed) next.phone_outdated = false;
          }
          if (patch.whatsapp != null) {
            const changed = (contact.whatsapp ?? "").replace(/\D/g, "") !== patch.whatsapp.replace(/\D/g, "");
            if (changed) next.whatsapp_outdated = false;
          }
          onChange(next);
        }}
      />
      <p className="muted" style={{ margin: "0.5rem 0 0", fontSize: "0.875rem" }}>
        Origem: {formatContactOrigin(contact.origin)}
      </p>
      {contact.verification_status === "confirmed" ? <span className="badge badge-verified">Verificado</span> : null}
      <div className="field" style={{ maxWidth: 280, marginTop: 8 }}>
        <label className="label">Verificação do número</label>
        <select className="select" value={contact.verification_status} onChange={(e) => onVerify(e.target.value as ContactVerification)}>
          {Object.entries(VERIFICATION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {!hideSaveButton && onSave ? (
        <button className="btn" type="button" onClick={onSave}>
          Salvar contato
        </button>
      ) : null}
    </div>
  );
}
