"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CadastroModal } from "@/components/cadastro-ui";
import {
  ClientEngagementContextModal,
  type ClientOpportunityOption
} from "@/components/client-engagement-context-modal";
import type { ClientEngagementContext } from "@/lib/engagement-context";
import type { LeadQualification } from "@/lib/lead-qualification";
import type { Product } from "@/lib/types";
import { formatPhoneDisplay } from "@/lib/format";
import {
  applyThreeLayerSuggestions,
  CallThreeLayerRegistrationFields,
  resolveCallTechnicalSlug,
  type CommercialOption,
  type ContactOutcomeOption
} from "@/components/call-three-layer-registration-fields";
import type { OperationalAction } from "@/lib/attendance/operational-actions";
import {
  listAnsweredCommercialOptions,
  resolveAllowedCommercialIds,
  resolveEffectiveBdrRules
} from "@/lib/attendance/bdr-registration";
import { isDiscardRegistrationSlug } from "@/lib/attendance/discard-registration";
import { isOutdatedPhoneSlug } from "@/lib/attendance/outdated-phone";
import type { TechnicalResultTypeRow } from "@/lib/classifications/technical-result-match";
import {
  contactIdFromScriptLog,
  contactLayerFromScriptLog,
  formatCallScriptLogForNotes,
  meetingScheduleFromScriptLog,
  returnScheduleFromScriptLog,
  normalizeCallScriptLog,
  personFromScriptLog,
  type CallScriptLogEntry
} from "@/lib/call-script-log";
import { isoToSpDateAndTime } from "@/lib/datetime";
import { ApproachMinimalScheduleField } from "@/components/approach-minimal-schedule-field";
import { ApproachNextStepField } from "@/components/approach-next-step-field";
import {
  defaultNextTypeForResult,
  nextActionRequiresSchedule,
  resolveAllowedNextActions,
  resolveSubmittedNextType,
  shouldShowNextStepField,
  validateNextActionChoice,
  type ApproachNextActionKey
} from "@/lib/approach-next-actions";
import {
  contactSlugForLayerChoice,
  contactLayerRequiresPersonName,
  layerChoiceFromContactSlug,
  resolveContactLayerOptions,
  spokeWithDecisionMakerForChoice,
  type ContactLayerChoice
} from "@/lib/attendance/call-contact-layer";
import { CallRegistrationHeader } from "@/components/call-registration-header";
import {
  normalizeRegisteredCallContact,
  SIMULATION_REGISTERED_CONTACTS,
  type RegisteredCallContact
} from "@/components/call-registered-contact-picker";
import { contactLayerFromProfileTags } from "@/lib/script-flow-capture-contact-utils";
import { ComplementObservationsTextarea } from "@/components/complement-observations-textarea";
import { confirmProceedIfClientHasAgenda } from "@/lib/client-agenda-warning";
import {
  callRequiresComplementRegistration,
  callTelephonyResultLabel
} from "@/lib/api4com/call-registration";
import { answerConfirmationFromMetadata, callAnswerStillUnconfirmed } from "@/lib/api4com/answer-signals";
import {
  buildSimulatedRegisteredCallTimelineItem,
  type SimulatedClientTimelineItem
} from "@/lib/simulation-client-timeline-preview";
import { buildMeetingScheduledGroupMessage } from "@/lib/meeting-scheduled-whatsapp-message";
import { WhatsAppShareModal } from "@/components/whatsapp-share-modal";

type CallDetail = {
  id: number;
  api4com_call_id: string | null;
  client_id: number | null;
  contact_id: number | null;
  product_id: number | null;
  phone_dialed: string;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  hangup_cause_code: string | null;
  hangup_cause_label: string | null;
  answered_at: string | null;
  technical_display_name?: string | null;
  technical_slug?: string | null;
  technical_provider_code?: string | null;
  technical_provider_label?: string | null;
  client_name: string | null;
  contact_name: string | null;
  record_url: string | null;
  script_flow_log?: unknown;
  approach_id?: number | null;
  metadata_json?: string | null;
};

type ResultType = {
  id: number;
  slug: string;
  name: string;
  suggest_follow_up: boolean;
  lead_qualification: LeadQualification | null;
  collect_notes: boolean;
  require_schedule_return: boolean;
  require_final_registration: boolean;
  ask_decision_maker?: boolean;
  mark_phone_verified?: boolean;
  allowed_next_actions?: unknown;
  requires_meeting?: boolean;
};

type AttendanceRuleLite = {
  id: number;
  answered: boolean;
  name: string;
  operational_action: OperationalAction;
  commercial_result_type_id: number | null;
};

type ClosureReason = { id: number; name: string; kind: "pause" | "close" };

type StrategyPhone = {
  client_phone_id: number;
  phone: string;
  phone_display: string;
  origin: string;
  position: number;
  total: number;
  status: string;
  attempt_label: string;
  next_eligible_at: string | null;
  last_attempt_at: string | null;
  last_bucket: string | null;
  eligible_now: boolean;
  primary_contact_id: number | null;
  counter_line: string | null;
  counter_lines: string[];
  needs_review: boolean;
};

type DialOption = {
  contact_id: number;
  contact_name: string | null;
  phone: string;
  phone_display: string;
  kind: "phone" | "whatsapp";
  strategy?: StrategyPhone;
};

type DialContext = {
  call: CallDetail;
  session_root_id: number;
  remaining: DialOption[];
  skipped: Array<{ contact_id: number | null; phone: string; created_at: string }>;
  session_calls: Array<{
    id: number;
    contact_id: number | null;
    phone_dialed: string;
    ended_at: string | null;
    duration_seconds: number | null;
  }>;
  client_product_ids: number[];
  call_strategy?: {
    phones: StrategyPhone[];
    suggested: StrategyPhone | null;
    waiting_next_at: string | null;
    lead_status: string;
    phone_summary: string;
  } | null;
  current_phone?: StrategyPhone | null;
};

function spInputToIso(date: string, time: string) {
  return new Date(`${date}T${time}:00-03:00`).toISOString();
}

export type CallRegistrationSimulation = {
  /** Pré-seleciona um resultado comercial (teste pontual). */
  initialCommercialResultId?: number;
  /** Cenário de telefonia escolhido no simulador admin. */
  telephony?: {
    technicalSlug: string;
    technicalDisplayName: string;
    answeredAt: string | null;
    durationSeconds: number;
  };
  productId?: number;
  scriptFlowLog?: CallScriptLogEntry[];
  /** Roteiro usado na simulação (para prévia de contatos cadastrados). */
  scriptBody?: string | null;
  /** Após validar o complemento, devolve prévia do histórico do cliente. */
  onRegistrationComplete?: (
    item: SimulatedClientTimelineItem,
    extras?: { whatsappText?: string | null }
  ) => void;
};

export type { SimulatedClientTimelineItem };

type ResultFormProps = {
  callId: number | null;
  active: boolean;
  layout: "modal" | "panel";
  onClose: () => void;
  onCompleted: () => void;
  products: Product[];
  onModalTitleChange?: (title: string) => void;
  /** Mesmo complemento da ligação, com cliente fictício — não persiste abordagem. */
  simulation?: CallRegistrationSimulation;
  /** Abordagem já gravada: o complemento atualiza o registro em vez de criar outro. */
  approachId?: number | null;
};

export function Api4comCallResultForm({
  callId,
  active,
  layout,
  onClose,
  onCompleted,
  products,
  onModalTitleChange,
  simulation,
  approachId = null
}: ResultFormProps) {
  const [editingApproachId, setEditingApproachId] = useState<number | null>(approachId);
  const isSimulation = Boolean(simulation);
  const [ctx, setCtx] = useState<DialContext | null>(null);
  const [step, setStep] = useState<"next_dial" | "result">("result");
  const [resultTypes, setResultTypes] = useState<ResultType[]>([]);
  const [resultTypeId, setResultTypeId] = useState("");
  const [productId, setProductId] = useState("");
  const [notes, setNotes] = useState("");
  const [contextLoading, setContextLoading] = useState(false);
  const [nextType, setNextType] = useState<ApproachNextActionKey>("none");
  const [reasonId, setReasonId] = useState("");
  const [closureReasons, setClosureReasons] = useState<ClosureReason[]>([]);
  const [nextDate, setNextDate] = useState("");
  const [nextTime, setNextTime] = useState("");
  const [loading, setLoading] = useState(false);
  const [dialLoading, setDialLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultLockedByIntegration, setResultLockedByIntegration] = useState(false);
  const [contactLocked, setContactLocked] = useState(false);
  const [contactLayerChoice, setContactLayerChoice] = useState<ContactLayerChoice | null>(null);
  const [contactLayerLocked, setContactLayerLocked] = useState(false);
  const [, setTechnicalTypes] = useState<TechnicalResultTypeRow[]>([]);
  const [contactTypes, setContactTypes] = useState<ContactOutcomeOption[]>([]);
  const [compatMap, setCompatMap] = useState<Record<string, number[]>>({});
  const [attendanceRules, setAttendanceRules] = useState<AttendanceRuleLite[]>([]);
  const [contactOutcomeId, setContactOutcomeId] = useState("");
  const autoSettleRef = useRef<number | null>(null);
  const scriptContactPrefillKeyRef = useRef("");
  const scriptRegisteredContactAppliedRef = useRef(false);
  const scriptPersonPrefillRef = useRef("");
  const scriptMeetingPrefillRef = useRef("");
  const [technicalSlug, setTechnicalSlug] = useState<string | null>(null);
  const [technicalLabel, setTechnicalLabel] = useState("");
  const [contactedPersonName, setContactedPersonName] = useState("");
  const [contactedPersonJobTitle, setContactedPersonJobTitle] = useState("");
  const [contactedPersonPhone, setContactedPersonPhone] = useState("");
  const [personFieldsFromScript, setPersonFieldsFromScript] = useState(false);
  const [personFieldsEditing, setPersonFieldsEditing] = useState(false);
  const [registeredContacts, setRegisteredContacts] = useState<RegisteredCallContact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [selectedRegisteredContactId, setSelectedRegisteredContactId] = useState<number | null>(null);
  const [simulationFeedback, setSimulationFeedback] = useState<string | null>(null);
  const [waShareText, setWaShareText] = useState<string | null>(null);
  const [meetingShareExtras, setMeetingShareExtras] = useState<{
    city: string | null;
    uf: string | null;
    email: string | null;
  } | null>(null);
  const [waCopiedInline, setWaCopiedInline] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    commercial?: boolean;
    contact?: boolean;
    notes?: boolean;
    personName?: boolean;
    nextSchedule?: boolean;
  }>({});

  type UnlinkedManualPhase = "ask" | "pick_client" | "pick_context";
  const [unlinkedPhase, setUnlinkedPhase] = useState<UnlinkedManualPhase>("ask");
  const [clientSearch, setClientSearch] = useState("");
  const [clientHits, setClientHits] = useState<
    Array<{ id: number; trade_name: string | null; legal_name: string | null; city: string | null; uf: string | null }>
  >([]);
  const [clientSearchLoading, setClientSearchLoading] = useState(false);
  const [pendingLinkClientId, setPendingLinkClientId] = useState<number | null>(null);
  const [pendingOpportunities, setPendingOpportunities] = useState<ClientOpportunityOption[]>([]);
  const [linkClientProducts, setLinkClientProducts] = useState<Array<{ product_id: number; name: string }>>([]);
  const [pendingClientBdrId, setPendingClientBdrId] = useState<number | null>(null);
  const [newOppModalOpen, setNewOppModalOpen] = useState(false);
  const [newOppProductId, setNewOppProductId] = useState("");
  const [newOppTitle, setNewOppTitle] = useState("");
  const [linkLoading, setLinkLoading] = useState(false);

  const call = ctx?.call ?? null;

  function applyCallContext(
    ctxData: DialContext,
    activeResults: ResultType[],
    techTypes: TechnicalResultTypeRow[],
    contacts: ContactOutcomeOption[],
    commercial: CommercialOption[]
  ) {
    setCtx(ctxData);
    const autoProductId =
      ctxData.call.product_id ??
      (ctxData.client_product_ids.length > 0 ? ctxData.client_product_ids[0] : null);
    setProductId(autoProductId != null ? String(autoProductId) : "");

    const slug = resolveCallTechnicalSlug(techTypes, {
      technical_slug: ctxData.call.technical_slug,
      hangup_cause_code: ctxData.call.hangup_cause_code ?? null,
      hangup_cause_label: ctxData.call.hangup_cause_label ?? null,
      duration_seconds: ctxData.call.duration_seconds,
      answered_at: ctxData.call.answered_at ?? null
    });
    setTechnicalSlug(slug);
    const techRow =
      techTypes.find((t) => t.slug === slug) ??
      (ctxData.call.technical_display_name
        ? { display_name: ctxData.call.technical_display_name, slug: slug ?? "" }
        : null);
    setTechnicalLabel(
      callTelephonyResultLabel(
        slug,
        ctxData.call.technical_display_name ??
          (techRow && "display_name" in techRow ? techRow.display_name : null)
      )
    );

    const suggestions = applyThreeLayerSuggestions({
      technicalSlug: slug,
      contactTypes: contacts,
      commercialTypes: commercial
    });
    setContactOutcomeId(suggestions.contactId);
    setResultTypeId(suggestions.commercialId);
    setContactLocked(suggestions.lockContact);
    setResultLockedByIntegration(suggestions.lockCommercial);
    const initialChoice = layerChoiceFromContactSlug(
      contacts.find((c) => String(c.id) === suggestions.contactId)?.slug
    );
    setContactLayerChoice(initialChoice);
    setContactLayerLocked(suggestions.lockContact);

    setStep("result");
  }

  const loadContext = useCallback(async () => {
    if (!callId && !simulation) return;
    setError(null);
    setSimulationFeedback(null);
    setContextLoading(true);
    try {
      if (simulation) {
        const [classRes, crRes, attRes] = await Promise.all([
          fetch("/api/approach-classifications"),
          fetch("/api/closure-reason-types"),
          fetch("/api/attendance-rules")
        ]);
        if (attRes.ok) {
          const att = (await attRes.json()) as { items?: AttendanceRuleLite[] };
          setAttendanceRules(att.items ?? []);
        } else {
          setAttendanceRules([]);
        }
        if (crRes.ok) {
          const cr = (await crRes.json()) as { items?: ClosureReason[] };
          setClosureReasons(cr.items ?? []);
        }
        const classJson = (await classRes.json()) as {
          technical?: TechnicalResultTypeRow[];
          contact?: ContactOutcomeOption[];
          commercial?: CommercialOption[];
          contact_commercial_compat?: Record<string, number[]>;
          error?: string;
        };
        const techTypes = classRes.ok ? (classJson.technical ?? []) : [];
        const contacts = classRes.ok ? (classJson.contact ?? []) : [];
        const commercialRaw = classRes.ok ? (classJson.commercial ?? []) : [];
        type CommercialFromApi = CommercialOption & {
          suggest_follow_up?: boolean;
          lead_qualification?: string | null;
          require_final_registration?: boolean;
          ask_decision_maker?: boolean;
          allowed_next_actions?: unknown;
          requires_meeting?: boolean;
        };
        const activeResults: ResultType[] = (commercialRaw as CommercialFromApi[]).map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          suggest_follow_up: Boolean(c.suggest_follow_up),
          lead_qualification:
            c.lead_qualification === "warm" || c.lead_qualification === "hot" || c.lead_qualification === "cold"
              ? c.lead_qualification
              : null,
          collect_notes: c.collect_notes === true,
          require_schedule_return: c.require_schedule_return === true,
          require_final_registration: c.require_final_registration !== false,
          ask_decision_maker: c.ask_decision_maker === true,
          mark_phone_verified: (c as { mark_phone_verified?: boolean }).mark_phone_verified === true,
          allowed_next_actions: c.allowed_next_actions,
          requires_meeting: c.requires_meeting === true
        }));
        if (!classRes.ok) {
          setError(classJson.error ?? "Não foi possível carregar classificações.");
        }
        setTechnicalTypes(techTypes);
        setContactTypes(contacts);
        setCompatMap(classJson.contact_commercial_compat ?? {});
        setResultTypes(activeResults);

        const mockProductId = simulation.productId ?? products[0]?.id ?? null;
        const now = new Date().toISOString();
        const tel = simulation.telephony;
        const mockCall: CallDetail = {
          id: -1,
          api4com_call_id: "simulation",
          client_id: 1,
          contact_id: 1,
          product_id: mockProductId,
          phone_dialed: "5511999990000",
          started_at: now,
          ended_at: now,
          duration_seconds: tel?.durationSeconds ?? 36,
          hangup_cause_code: null,
          hangup_cause_label: "NORMAL_CLEARING",
          answered_at: tel?.answeredAt ?? now,
          technical_display_name: tel?.technicalDisplayName ?? "Atendeu",
          technical_slug: tel?.technicalSlug ?? "answered",
          client_name: "Empresa Exemplo Ltda",
          contact_name: "Clóvis Melo",
          record_url: null,
          script_flow_log: simulation.scriptFlowLog ?? null
        };
        const ctxData: DialContext = {
          call: mockCall,
          session_root_id: -1,
          remaining: [],
          skipped: [],
          session_calls: [],
          client_product_ids: mockProductId != null ? [mockProductId] : [],
          current_phone: {
            client_phone_id: 0,
            phone: mockCall.phone_dialed,
            phone_display: mockCall.phone_dialed,
            origin: "simulation",
            position: 1,
            total: 1,
            status: "active",
            attempt_label: "Simulação",
            next_eligible_at: null,
            last_attempt_at: now,
            last_bucket: "simulation",
            eligible_now: true,
            primary_contact_id: 1,
            counter_line: null,
            counter_lines: [],
            needs_review: false
          }
        };
        applyCallContext(ctxData, activeResults, techTypes, contacts, commercialRaw);
        if (simulation.initialCommercialResultId != null) {
          setResultTypeId(String(simulation.initialCommercialResultId));
          setContactOutcomeId("");
          setContactLayerChoice(null);
          setContactLayerLocked(false);
          setContactLocked(false);
          setResultLockedByIntegration(false);
        }
        setStep("result");
        return;
      }

      const [ctxRes, classRes, basicRes, crRes, attRes] = await Promise.all([
        fetch(`/api/api4com/calls/${callId}/dial-context`),
        fetch("/api/approach-classifications"),
        fetch(`/api/api4com/calls/${callId}`),
        fetch("/api/closure-reason-types"),
        fetch("/api/attendance-rules")
      ]);
      if (attRes.ok) {
        const att = (await attRes.json()) as {
          items?: AttendanceRuleLite[];
          max_no_contact_attempts?: number;
        };
        setAttendanceRules(att.items ?? []);
      } else {
        setAttendanceRules([]);
      }
      if (crRes.ok) {
        const cr = (await crRes.json()) as { items?: ClosureReason[] };
        setClosureReasons(cr.items ?? []);
      }

      const classJson = (await classRes.json()) as {
        technical?: TechnicalResultTypeRow[];
        contact?: ContactOutcomeOption[];
        commercial?: CommercialOption[];
        contact_commercial_compat?: Record<string, number[]>;
        error?: string;
      };
      const techTypes = classRes.ok ? (classJson.technical ?? []) : [];
      const contacts = classRes.ok ? (classJson.contact ?? []) : [];
      const commercialRaw = classRes.ok ? (classJson.commercial ?? []) : [];
      type CommercialFromApi = CommercialOption & {
        suggest_follow_up?: boolean;
        lead_qualification?: string | null;
        require_final_registration?: boolean;
        ask_decision_maker?: boolean;
        allowed_next_actions?: unknown;
      };
      const activeResults: ResultType[] = (commercialRaw as CommercialFromApi[]).map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        suggest_follow_up: Boolean(c.suggest_follow_up),
        lead_qualification:
          c.lead_qualification === "warm" || c.lead_qualification === "hot" || c.lead_qualification === "cold"
            ? c.lead_qualification
            : null,
        collect_notes: c.collect_notes === true,
        require_schedule_return: c.require_schedule_return === true,
        require_final_registration: c.require_final_registration !== false,
        ask_decision_maker: c.ask_decision_maker === true,
        mark_phone_verified: (c as { mark_phone_verified?: boolean }).mark_phone_verified === true,
        allowed_next_actions: c.allowed_next_actions,
        requires_meeting: (c as { requires_meeting?: boolean }).requires_meeting === true
      }));
      if (!classRes.ok) {
        setError(classJson.error ?? "Não foi possível carregar classificações.");
      }
      setTechnicalTypes(techTypes);
      setContactTypes(contacts);
      setCompatMap(classJson.contact_commercial_compat ?? {});
      setResultTypes(activeResults);

      const ctxJson = (await ctxRes.json()) as DialContext & { error?: string };
      let ctxData: DialContext | null = ctxRes.ok && ctxJson.call ? ctxJson : null;

      if (!ctxData && basicRes.ok) {
        const basic = (await basicRes.json()) as { call?: CallDetail };
        if (basic.call) {
          ctxData = {
            call: basic.call,
            session_root_id: basic.call.id,
            remaining: [],
            skipped: [],
            session_calls: [],
            client_product_ids: []
          };
        }
      }

      if (!ctxData?.call) {
        setError(ctxJson.error ?? "Chamada não encontrada");
        setCtx(null);
        setStep("result");
        return;
      }

      if (ctxData.client_product_ids.length === 0 && ctxData.call.client_id) {
        const cpRes = await fetch(`/api/clients/${ctxData.call.client_id}`);
        if (cpRes.ok) {
          const cp = (await cpRes.json()) as { products?: Array<{ product_id: number }> };
          ctxData = {
            ...ctxData,
            client_product_ids: cp.products?.map((p) => p.product_id) ?? []
          };
        }
      }

      applyCallContext(ctxData, activeResults, techTypes, contacts, commercialRaw);
      const existingApproachId = approachId ?? ctxData.call.approach_id ?? null;
      setEditingApproachId(existingApproachId);
      if (existingApproachId) {
        const approachRes = await fetch(`/api/approaches/${existingApproachId}`);
        if (approachRes.ok) {
          const approachJson = (await approachRes.json()) as {
            approach?: {
              result_type_id: number | null;
              contact_outcome_type_id: number | null;
              contact_id: number | null;
              product_id: number | null;
              contacted_person_name: string | null;
              contacted_person_job_title: string | null;
              spoke_with_decision_maker: boolean | null;
              notes: string | null;
            };
          };
          const saved = approachJson.approach;
          if (saved) {
            if (saved.result_type_id) setResultTypeId(String(saved.result_type_id));
            if (saved.contact_outcome_type_id) {
              setContactOutcomeId(String(saved.contact_outcome_type_id));
              const savedContact = contacts.find((item) => item.id === saved.contact_outcome_type_id);
              const layer = layerChoiceFromContactSlug(savedContact?.slug);
              if (layer) setContactLayerChoice(layer);
            }
            if (saved.product_id) setProductId(String(saved.product_id));
            if (saved.contact_id) setSelectedRegisteredContactId(saved.contact_id);
            if (saved.contacted_person_name) setContactedPersonName(saved.contacted_person_name);
            if (saved.contacted_person_job_title) setContactedPersonJobTitle(saved.contacted_person_job_title);
            if (saved.notes) setNotes(saved.notes);
            setContactLocked(false);
            setResultLockedByIntegration(false);
            setContactLayerLocked(false);
          }
        }
      }
    } finally {
      setContextLoading(false);
    }
  }, [callId, simulation, products, approachId]);

  useEffect(() => {
    if (!active || (!callId && !simulation)) return;
    setCtx(null);
    setResultTypes([]);
    setResultTypeId("");
    setResultLockedByIntegration(false);
    setContactLocked(false);
    setContactOutcomeId("");
    setContactLayerChoice(null);
    setContactLayerLocked(false);
    setTechnicalSlug(null);
    setTechnicalLabel("");
    setNotes("");
    setNextType("none");
    setReasonId("");
    setNextDate("");
    setNextTime("");
    setContactedPersonName("");
    setContactedPersonJobTitle("");
    setContactedPersonPhone("");
    setPersonFieldsFromScript(false);
    setPersonFieldsEditing(false);
    setRegisteredContacts([]);
    setSelectedRegisteredContactId(null);
    setStep("result");
    setUnlinkedPhase("ask");
    setClientSearch("");
    setClientHits([]);
    setPendingLinkClientId(null);
    setPendingOpportunities([]);
    setLinkClientProducts([]);
    setNewOppModalOpen(false);
    setEditingApproachId(approachId);
    void loadContext();
  }, [active, callId, simulation, loadContext, approachId]);

  useEffect(() => {
    autoSettleRef.current = null;
    scriptContactPrefillKeyRef.current = "";
    scriptRegisteredContactAppliedRef.current = false;
    scriptPersonPrefillRef.current = "";
    scriptMeetingPrefillRef.current = "";
  }, [callId, simulation?.scriptFlowLog]);

  const callWasAnswered = useMemo(() => {
    if (!call) return false;
    return callRequiresComplementRegistration({
      answered_at: call.answered_at,
      technical_slug: technicalSlug ?? call.technical_slug,
      duration_seconds: call.duration_seconds
    });
  }, [call, technicalSlug]);

  const answerUnconfirmed = Boolean(
    call &&
      !callWasAnswered &&
      callAnswerStillUnconfirmed({
        answeredAt: call.answered_at,
        hangupCauseLabel: call.hangup_cause_label,
        hangupCauseCode: call.hangup_cause_code,
        confirmation: answerConfirmationFromMetadata(call.metadata_json)
      })
  );

  const isUnlinkedManualCall = Boolean(callWasAnswered && call && !call.client_id && !isSimulation);

  useEffect(() => {
    if (!call?.client_id || !callWasAnswered) {
      setRegisteredContacts([]);
      setContactsLoading(false);
      return;
    }
    if (isSimulation) {
      setRegisteredContacts(SIMULATION_REGISTERED_CONTACTS);
      setContactsLoading(false);
      return;
    }
    let cancelled = false;
    setContactsLoading(true);
    void fetch(`/api/clients/${call.client_id}/contacts`, { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data: { contacts?: Array<Record<string, unknown>> }) => {
        if (cancelled) return;
        const list = Array.isArray(data.contacts) ? data.contacts : [];
        setRegisteredContacts(
          list
            .map((c) => normalizeRegisteredCallContact(c))
            .filter((c): c is RegisteredCallContact => Boolean(c))
        );
      })
      .catch(() => {
        if (!cancelled) setRegisteredContacts([]);
      })
      .finally(() => {
        if (!cancelled) setContactsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [call?.client_id, callWasAnswered, isSimulation]);

  useEffect(() => {
    if (!call || contactsLoading || scriptRegisteredContactAppliedRef.current) return;
    const contactId = contactIdFromScriptLog(normalizeCallScriptLog(call.script_flow_log));
    if (!contactId) {
      scriptRegisteredContactAppliedRef.current = true;
      return;
    }
    const contact = registeredContacts.find((c) => c.id === contactId);
    if (!contact) return;
    scriptRegisteredContactAppliedRef.current = true;
    const layer = contactLayerFromProfileTags(contact.profile_tags);
    setSelectedRegisteredContactId(contact.id);
    setContactLayerChoice(layer);
    setContactLayerLocked(layer === "decisor" || layer === "outra");
    setContactedPersonName((prev) => prev.trim() || contact.name);
    setContactedPersonJobTitle((prev) => prev.trim() || contact.job_title?.trim() || "");
    setContactedPersonPhone((prev) => prev.trim() || contact.phone?.trim() || contact.whatsapp?.trim() || "");
    setPersonFieldsFromScript(true);
    setPersonFieldsEditing(false);
  }, [call, contactsLoading, registeredContacts, resultTypeId]);

  useEffect(() => {
    if (unlinkedPhase !== "pick_client") return;
    const q = clientSearch.trim();
    if (q.length < 2) {
      setClientHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setClientSearchLoading(true);
      void fetch(`/api/clients?search=${encodeURIComponent(q)}&limit=15`)
        .then((r) => r.json())
        .then((d: { items?: typeof clientHits }) => setClientHits(d.items ?? []))
        .catch(() => setClientHits([]))
        .finally(() => setClientSearchLoading(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [clientSearch, unlinkedPhase]);

  const modalTitle =
    step === "next_dial"
      ? "Ligar para outro contato?"
      : !callWasAnswered && call
        ? "Resultado da ligação"
        : isUnlinkedManualCall && unlinkedPhase === "ask"
        ? "Atendimento da ligação"
        : isUnlinkedManualCall && unlinkedPhase === "pick_client"
          ? "Vincular ao cliente"
          : isUnlinkedManualCall && unlinkedPhase === "pick_context"
            ? "Contexto do contato"
            : "COMPLEMENTO DE REGISTRO";

  useEffect(() => {
    onModalTitleChange?.(modalTitle);
  }, [modalTitle, onModalTitleChange]);

  const selectedResultBase = resultTypes.find((r) => String(r.id) === resultTypeId);
  const allowedCommercialIds = useMemo(() => {
    const ids = resolveAllowedCommercialIds(
      attendanceRules,
      resultTypes.map((r) => ({ id: r.id, slug: r.slug, name: r.name })),
      null,
      compatMap
    );
    const extra = resultTypes.filter(
      (r) => isDiscardRegistrationSlug(r.slug) || isOutdatedPhoneSlug(r.slug)
    );
    if (ids == null) return ids;
    const missing = extra.filter((r) => !ids.includes(r.id)).map((r) => r.id);
    return missing.length ? [...ids, ...missing] : ids;
  }, [attendanceRules, resultTypes, compatMap]);

  useEffect(() => {
    if (isSimulation) return;
    if (!active || !callId || contextLoading || !call || step !== "result") return;
    if (callWasAnswered || answerUnconfirmed) return;
    if (autoSettleRef.current === callId) return;
    autoSettleRef.current = callId;

    void (async () => {
      try {
        const settleRes = await fetch(`/api/api4com/calls/${callId}/auto-settle`, { method: "POST" });
        if (settleRes.ok) {
          const data = (await settleRes.json()) as { registered?: boolean };
          // Não atendeu: mantém o status na tela até o BDR finalizar o atendimento.
          if (data.registered) void loadContext();
        }
      } catch {
        /* mantém o complemento aberto para o BDR registrar */
      }
    })();
  }, [active, callId, contextLoading, call, callWasAnswered, answerUnconfirmed, step, isSimulation, loadContext]);

  const bdrResultTypes = useMemo(() => {
    const discard = resultTypes.find((r) => isDiscardRegistrationSlug(r.slug));
    const outdated = resultTypes.find((r) => isOutdatedPhoneSlug(r.slug));
    const base = listAnsweredCommercialOptions(
      attendanceRules,
      resultTypes.map((r) => ({ id: r.id, slug: r.slug, name: r.name }))
    );
    const listed =
      attendanceRules.length === 0
        ? resultTypes
        : resultTypes.filter((r) => base.some((b) => b.id === r.id));
    const rest = listed.filter(
      (r) => !isDiscardRegistrationSlug(r.slug) && !isOutdatedPhoneSlug(r.slug)
    );
    return [...rest, ...(outdated ? [outdated] : []), ...(discard ? [discard] : [])];
  }, [resultTypes, attendanceRules]);

  const selectedResult = useMemo(() => {
    if (!selectedResultBase) return undefined;
    const effective = resolveEffectiveBdrRules(selectedResultBase, attendanceRules);
    return {
      ...selectedResultBase,
      collect_notes: effective.collect_notes,
      require_schedule_return: effective.require_schedule_return,
      require_final_registration: effective.require_final_registration,
      ask_decision_maker: effective.ask_decision_maker,
      mark_phone_verified: effective.mark_phone_verified,
      requires_meeting: effective.requires_meeting,
      allowed_next_actions: effective.allowed_next_actions,
      suggest_follow_up: selectedResultBase.suggest_follow_up
    };
  }, [selectedResultBase, attendanceRules]);

  const nenhumContatoType = useMemo(
    () => contactTypes.find((c) => c.slug === "nenhum_contato"),
    [contactTypes]
  );

  useEffect(() => {
    if (!resultTypeId || resultLockedByIntegration || !callWasAnswered) return;
    const commercial = resultTypes.find((r) => String(r.id) === resultTypeId);
    if (!commercial) return;

    if (commercial.slug === "sem_contato" && nenhumContatoType) {
      setContactLayerChoice("ninguem");
      setContactOutcomeId(String(nenhumContatoType.id));
      setContactLayerLocked(true);
      return;
    }

    const scriptLayer = contactLayerFromScriptLog(normalizeCallScriptLog(call?.script_flow_log));
    if (scriptLayer !== "decisor" && scriptLayer !== "outra") {
      setContactLayerLocked(false);
    }
    const options = resolveContactLayerOptions({
      callAnswered: callWasAnswered,
      commercialSlug: commercial.slug,
      nenhumContatoTypeId: nenhumContatoType?.id ?? null,
      commercialTypeId: commercial.id,
      compatMap
    });
    setContactLayerChoice((prev) => {
      if (prev && !options.includes(prev)) {
        setContactOutcomeId("");
        return null;
      }
      return prev;
    });
  }, [resultTypeId, resultTypes, resultLockedByIntegration, callWasAnswered, nenhumContatoType, compatMap, call?.script_flow_log]);

  useEffect(() => {
    if (!contactLayerChoice) return;
    const slug = contactSlugForLayerChoice(contactLayerChoice);
    const contact = contactTypes.find((c) => c.slug === slug);
    if (contact) setContactOutcomeId(String(contact.id));
  }, [contactLayerChoice, contactTypes]);

  useEffect(() => {
    if (!call || contextLoading || !callWasAnswered || contactLocked) return;
    const commercial = resultTypes.find((r) => String(r.id) === resultTypeId);
    if (!commercial || commercial.slug === "sem_contato") return;
    const layer = contactLayerFromScriptLog(normalizeCallScriptLog(call.script_flow_log));
    if (!layer) return;
    const options = resolveContactLayerOptions({
      callAnswered: callWasAnswered,
      commercialSlug: commercial.slug,
      nenhumContatoTypeId: nenhumContatoType?.id ?? null,
      commercialTypeId: commercial.id,
      compatMap
    });
    if (!options.includes(layer)) return;
    const logLen = normalizeCallScriptLog(call.script_flow_log).length;
    const key = `${call.id}:${logLen}:${layer}:${resultTypeId}`;
    if (scriptContactPrefillKeyRef.current === key) return;
    scriptContactPrefillKeyRef.current = key;
    setContactLayerChoice(layer);
    setContactLayerLocked(layer === "decisor" || layer === "outra");
  }, [
    call,
    callWasAnswered,
    contextLoading,
    contactLocked,
    resultTypeId,
    resultTypes,
    nenhumContatoType,
    compatMap,
    call?.script_flow_log
  ]);

  useEffect(() => {
    if (!call || contextLoading || personFieldsEditing) return;
    const log = normalizeCallScriptLog(call.script_flow_log);
    const { name, jobTitle } = personFromScriptLog(log);
    if (!name.trim() && !jobTitle.trim()) return;
    const key = `${call.id}:${log.length}:${name}:${jobTitle}:${resultTypeId}`;
    if (scriptPersonPrefillRef.current === key) return;
    scriptPersonPrefillRef.current = key;
    if (name.trim()) setContactedPersonName(name);
    if (jobTitle.trim()) setContactedPersonJobTitle(jobTitle);
    if (name.trim()) {
      setPersonFieldsFromScript(true);
      setPersonFieldsEditing(false);
    }
  }, [call, call?.script_flow_log, contextLoading, personFieldsEditing, resultTypeId]);

  useEffect(() => {
    if (!call || contextLoading || !callWasAnswered) return;
    const log = normalizeCallScriptLog(call.script_flow_log);
    const meetIso = meetingScheduleFromScriptLog(log);
    const key = `${call.id}:m:${meetIso ?? ""}`;
    if (!meetIso) {
      scriptMeetingPrefillRef.current = "";
      return;
    }
    if (scriptMeetingPrefillRef.current === key) return;
    scriptMeetingPrefillRef.current = key;
    const reuniao = resultTypes.find((r) => r.slug === "reuniao_agendada");
    if (reuniao) {
      setResultTypeId(String(reuniao.id));
      setResultLockedByIntegration(false);
    }
    setNextType("schedule_meeting");
    const { date, time } = isoToSpDateAndTime(meetIso);
    setNextDate(date);
    setNextTime(time);
  }, [call, call?.script_flow_log, callWasAnswered, contextLoading, resultTypes]);

  const scriptReturnPrefillRef = useRef("");
  useEffect(() => {
    if (!call || contextLoading || !callWasAnswered) return;
    const log = normalizeCallScriptLog(call.script_flow_log);
    if (meetingScheduleFromScriptLog(log)) return;
    const iso = returnScheduleFromScriptLog(log);
    const key = `${call.id}:r:${iso ?? ""}`;
    if (!iso) {
      scriptReturnPrefillRef.current = "";
      return;
    }
    if (scriptReturnPrefillRef.current === key) return;
    scriptReturnPrefillRef.current = key;
    const retorno = resultTypes.find((r) => r.slug === "pediu_retorno");
    if (retorno) {
      setResultTypeId(String(retorno.id));
      setResultLockedByIntegration(false);
    }
    setNextType("schedule_return");
    const { date, time } = isoToSpDateAndTime(iso);
    setNextDate(date);
    setNextTime(time);
  }, [call, call?.script_flow_log, callWasAnswered, contextLoading, resultTypes]);

  const effectiveProductId = useMemo(() => {
    if (call?.product_id != null) return call.product_id;
    const ids = ctx?.client_product_ids ?? [];
    if (ids.length > 0) return ids[0];
    if (productId) return Number(productId);
    return null;
  }, [call?.product_id, ctx?.client_product_ids, productId]);

  const productDisplayName = useMemo(() => {
    if (effectiveProductId == null) return null;
    return products.find((p) => p.id === effectiveProductId)?.name ?? null;
  }, [effectiveProductId, products]);

  const showNotesField = selectedResult?.collect_notes === true;
  const showRegistrationSteps = selectedResult?.require_final_registration !== false;
  const showNextStepField = Boolean(selectedResult && shouldShowNextStepField(selectedResult));
  // Data de retorno mesmo se o resultado estiver em registro simplificado:
  // senão o envio pede data e hora sem mostrar o campo.
  const showReturnSchedule =
    !showNextStepField && selectedResult?.require_schedule_return === true;
  const isMeetingScheduledResult =
    selectedResult?.slug === "reuniao_agendada" || selectedResult?.requires_meeting === true;
  // Data/hora da reunião: no bloco de próximo passo, ou sozinha se o resultado “não exige complemento”.
  const showMeetingSchedule =
    isMeetingScheduledResult && !(showRegistrationSteps && showNextStepField)
      ? true
      : !showNextStepField && selectedResult?.requires_meeting === true;
  const spokeWithDecisionMaker = spokeWithDecisionMakerForChoice(contactLayerChoice);

  useEffect(() => {
    if (!selectedResult) return;
    if (isMeetingScheduledResult || selectedResult.requires_meeting) {
      setNextType("schedule_meeting");
      return;
    }
    if (selectedResult.require_schedule_return) {
      setNextType("schedule_return");
      return;
    }
    const allowed = resolveAllowedNextActions(selectedResult);
    setNextType((prev) => (allowed.includes(prev) ? prev : defaultNextTypeForResult(selectedResult)));
  }, [selectedResult, isMeetingScheduledResult, resultTypeId]);

  useEffect(() => {
    if (!isMeetingScheduledResult || !call?.client_id) {
      setMeetingShareExtras(null);
      return;
    }
    let cancelled = false;
    void resolveMeetingShareExtras(call.client_id).then((extras) => {
      if (!cancelled) setMeetingShareExtras(extras);
    });
    return () => {
      cancelled = true;
    };
    // resolveMeetingShareExtras is stable enough for this form lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMeetingScheduledResult, call?.client_id, isSimulation]);

  const meetingWhatsAppPreview = useMemo(() => {
    if (!isMeetingScheduledResult || !call || !nextDate.trim() || !nextTime.trim()) return null;
    const extras =
      meetingShareExtras ??
      (isSimulation
        ? { city: "Florianópolis", uf: "SC", email: "contato@empresaexemplo.com.br" }
        : { city: null, uf: null, email: null });
    return buildMeetingScheduledGroupMessage({
      productName: productDisplayName,
      companyName: call.client_name,
      city: extras.city,
      uf: extras.uf,
      contactName: contactedPersonName.trim() || call.contact_name?.trim() || null,
      contactPhone: call.phone_dialed,
      email: extras.email,
      date: nextDate,
      time: nextTime,
      notes: notes.trim() || null
    });
  }, [
    isMeetingScheduledResult,
    call,
    nextDate,
    nextTime,
    meetingShareExtras,
    isSimulation,
    productDisplayName,
    contactedPersonName,
    notes
  ]);

  const nextDial = useMemo(() => {
    const s = ctx?.call_strategy?.suggested;
    if (s) {
      return {
        contact_id: s.primary_contact_id ?? ctx?.call?.contact_id ?? 0,
        contact_name: null as string | null,
        phone: s.phone,
        phone_display: s.phone_display,
        kind: "phone" as const,
        strategy: s
      };
    }
    return ctx?.remaining[0] ?? null;
  }, [ctx]);

  const currentPhone = ctx?.current_phone ?? null;

  async function dismissPending(skipConfirm = false) {
    if (!callId) return;
    if (
      !skipConfirm &&
      !window.confirm(
        "Dispensar este registro pendente? A ligação permanece no histórico, mas deixa de exigir resultado comercial."
      )
    ) {
      return;
    }
    setLoading(true);
    const res = await fetch(`/api/api4com/calls/${callId}/dismiss`, { method: "POST" });
    setLoading(false);
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Não foi possível dispensar");
      return;
    }
    onClose();
    onCompleted();
  }

  async function linkCallToClient(body: { client_id: number; product_id?: number | null }) {
    if (!callId) return false;
    setLinkLoading(true);
    setError(null);
    const res = await fetch(`/api/api4com/calls/${callId}/link-client`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    setLinkLoading(false);
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Não foi possível vincular a ligação ao cliente.");
      return false;
    }
    setPendingLinkClientId(null);
    setPendingOpportunities([]);
    setUnlinkedPhase("ask");
    await loadContext();
    return true;
  }

  async function onManualClientPicked(clientId: number) {
    setLinkLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/opportunities`);
      if (!res.ok) {
        setError("Não foi possível carregar os dados do cliente.");
        return;
      }
      const data = (await res.json()) as {
        opportunities?: ClientOpportunityOption[];
        products?: Array<{ product_id: number; name: string }>;
        client?: { bdr_user_id: number | null };
      };
      const opps = data.opportunities ?? [];
      const openOpps = opps.filter(
        (o) => o.outcome === "open" && (o.engagement_status ?? "active") === "active"
      );
      if (openOpps.length === 1) {
        await linkCallToClient({ client_id: clientId, product_id: openOpps[0]!.product_id });
        return;
      }
      setPendingLinkClientId(clientId);
      setPendingOpportunities(opps);
      setLinkClientProducts(data.products ?? []);
      setPendingClientBdrId(data.client?.bdr_user_id ?? null);
      setUnlinkedPhase("pick_context");
    } finally {
      setLinkLoading(false);
    }
  }

  async function onManualEngagementChosen(ctx: ClientEngagementContext) {
    if (!pendingLinkClientId) return;
    const productId = ctx.kind === "opportunity" ? ctx.productId : null;
    await linkCallToClient({ client_id: pendingLinkClientId, product_id: productId });
  }

  function openNewOpportunityFromManualLink() {
    setError(null);
    if (linkClientProducts.length === 0) {
      setError("Vincule ao menos um produto ao cadastro da empresa antes de criar a oportunidade.");
      return;
    }
    setNewOppProductId(String(linkClientProducts[0]!.product_id));
    setNewOppTitle("");
    setNewOppModalOpen(true);
  }

  async function createOpportunityFromManualLink() {
    if (!pendingLinkClientId) return;
    setError(null);
    const productId = Number(newOppProductId) || linkClientProducts[0]?.product_id;
    if (!productId) {
      setError("Selecione o produto da oportunidade.");
      return;
    }
    let bdrId = pendingClientBdrId;
    if (!bdrId) {
      const meRes = await fetch("/api/users/me");
      if (meRes.ok) {
        const me = (await meRes.json()) as { user?: { id: number } };
        bdrId = me.user?.id ?? null;
      }
    }
    if (!bdrId) {
      setError("Não foi possível definir a BDR responsável.");
      return;
    }
    setLinkLoading(true);
    const res = await fetch("/api/opportunities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: pendingLinkClientId,
        product_id: productId,
        title: newOppTitle.trim() || undefined,
        origin_bdr_user_id: bdrId,
        owner_user_id: bdrId,
        return_to_prospection: false
      })
    });
    const data = (await res.json()) as { error?: string };
    setLinkLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Erro ao criar oportunidade");
      return;
    }
    setNewOppModalOpen(false);
    await linkCallToClient({ client_id: pendingLinkClientId, product_id: productId });
  }

  async function skipNextDial() {
    if (!callId || !nextDial || !call?.client_id) return;
    setDialLoading(true);
    setError(null);
    const res = await fetch(`/api/api4com/calls/${callId}/dial-skip`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contact_id: nextDial.contact_id, phone: nextDial.phone })
    });
    setDialLoading(false);
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Erro ao registrar");
      return;
    }
    await loadContext();
  }

  async function dialNext() {
    if (!callId || !nextDial || !call?.client_id || !ctx) return;
    setDialLoading(true);
    setError(null);
    const res = await fetch("/api/api4com/calls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: call.client_id,
        contact_id: nextDial.contact_id,
        product_id: productId ? Number(productId) : call.product_id,
        phone: nextDial.phone,
        dial_session_root_id: ctx.session_root_id
      })
    });
    setDialLoading(false);
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Erro ao discar");
      return;
    }
    onClose();
    onCompleted();
  }

  function buildSessionNotes() {
    if (!ctx) return notes.trim();
    const lines: string[] = [];
    if (ctx.skipped.length > 0) {
      lines.push(
        "Números pulados nesta sessão:",
        ...ctx.skipped.map((s) => `· ${formatPhoneDisplay(s.phone)} (pulado)`)
      );
    }
    if (ctx.session_calls.length > 1) {
      lines.push(
        "Ligações nesta sessão:",
        ...ctx.session_calls.map(
          (c) =>
            `· ${formatPhoneDisplay(c.phone_dialed)}${
              c.duration_seconds != null ? ` (${Math.floor(c.duration_seconds / 60)}:${String(c.duration_seconds % 60).padStart(2, "0")})` : ""
            }`
        )
      );
    }
    const scriptNotes = call?.script_flow_log
      ? formatCallScriptLogForNotes(normalizeCallScriptLog(call.script_flow_log))
      : null;
    if (scriptNotes) lines.unshift(scriptNotes);
    const base = showNotesField ? notes.trim() : "";
    if (lines.length === 0) return base;
    return [base, lines.join("\n\n")].filter(Boolean).join("\n\n");
  }

  function validateFinalForm(): string | null {
    const err: typeof fieldErrors = {};
    let msg: string | null = null;
    const mark = (m: string) => {
      if (!msg) msg = m;
    };

    if (!call?.client_id) mark("Esta ligação não está vinculada a um cliente no CRM.");
    if (!resultTypeId) {
      err.commercial = true;
      mark("Selecione o resultado comercial.");
    }
    const skipCallContact = isOutdatedPhoneSlug(selectedResult?.slug);
    if (!skipCallContact && (!contactLayerChoice || !contactOutcomeId)) {
      err.contact = true;
      mark("Selecione o contato na ligação.");
    }
    if (!skipCallContact && contactLayerRequiresPersonName(contactLayerChoice) && !contactedPersonName.trim()) {
      err.personName = true;
      mark("Informe o nome para o histórico.");
    }
    if (selectedResult?.collect_notes === true && !notes.trim()) {
      err.notes = true;
      mark("Informe as observações exigidas para este resultado.");
    }
    const submittedNextType = selectedResult
      ? resolveSubmittedNextType(selectedResult, nextType)
      : nextType;
    if (selectedResult && showRegistrationSteps) {
      const nextErr = validateNextActionChoice(selectedResult, submittedNextType);
      if (nextErr) mark(nextErr);
    }
    const needsSchedule =
      nextActionRequiresSchedule(submittedNextType) || showReturnSchedule || showMeetingSchedule;
    if (needsSchedule && (!nextDate.trim() || !nextTime.trim())) {
      err.nextSchedule = true;
      mark(isMeetingScheduledResult ? "Informe data e hora da reunião." : "Informe data e hora.");
    }

    setFieldErrors(err);
    return msg;
  }

  async function resolveMeetingShareExtras(clientId: number | null): Promise<{
    city: string | null;
    uf: string | null;
    email: string | null;
  }> {
    if (isSimulation) {
      return {
        city: "Florianópolis",
        uf: "SC",
        email: "contato@empresaexemplo.com.br"
      };
    }
    if (!clientId) return { city: null, uf: null, email: null };
    try {
      const clientRes = await fetch(`/api/clients/${clientId}`);
      if (!clientRes.ok) return { city: null, uf: null, email: null };
      const detail = (await clientRes.json()) as {
        client?: { city?: string | null; uf?: string | null };
        contacts?: Array<{ id: number; email?: string | null }>;
      };
      const contacts = detail.contacts ?? [];
      const preferred =
        (call?.contact_id != null ? contacts.find((c) => c.id === call.contact_id) : null) ??
        contacts.find((c) => c.email?.trim()) ??
        contacts[0];
      return {
        city: detail.client?.city ?? null,
        uf: detail.client?.uf ?? null,
        email: preferred?.email?.trim() || null
      };
    } catch {
      return { city: null, uf: null, email: null };
    }
  }

  async function openMeetingWhatsAppShare() {
    if (!call || !nextDate.trim() || !nextTime.trim()) return;
    const extras = await resolveMeetingShareExtras(call.client_id);
    const contactName =
      contactedPersonName.trim() || call.contact_name?.trim() || null;
    const text = buildMeetingScheduledGroupMessage({
      productName: productDisplayName,
      companyName: call.client_name,
      city: extras.city,
      uf: extras.uf,
      contactName,
      contactPhone: call.phone_dialed,
      email: extras.email,
      date: nextDate,
      time: nextTime,
      notes: notes.trim() || null
    });
    setWaShareText(text);
  }

  function finishAfterMeetingShare() {
    setWaShareText(null);
    onClose();
    onCompleted();
  }

  async function saveRegistration(registrationStatus: "draft" | "final") {
    if (registrationStatus === "final") {
      const validationMsg = validateFinalForm();
      if (validationMsg) {
        setError(validationMsg);
        return;
      }
    } else {
      setFieldErrors({});
    }
    const skipCallContact = isOutdatedPhoneSlug(
      resultTypes.find((r) => String(r.id) === resultTypeId)?.slug
    );
    const nenhumContatoId = contactTypes.find((c) => c.slug === "nenhum_contato")?.id;
    const resolvedContactOutcomeId =
      contactOutcomeId || (skipCallContact && nenhumContatoId ? String(nenhumContatoId) : "");
    if (!call || !call.client_id || !resultTypeId || !resolvedContactOutcomeId) return;

    setLoading(true);
    setError(null);
    setFieldErrors({});

    const finalNotes = buildSessionNotes();

    if (isSimulation && registrationStatus === "final") {
      const commercialRow = resultTypes.find((r) => String(r.id) === resultTypeId);
      const contactRow = contactTypes.find((c) => String(c.id) === resolvedContactOutcomeId);
      const commercialRules = commercialRow
        ? resolveEffectiveBdrRules(commercialRow, attendanceRules)
        : null;
      const effectiveNextType =
        isMeetingScheduledResult || nextType === "schedule_meeting"
          ? ("schedule_meeting" as const)
          : commercialRules
            ? resolveSubmittedNextType(commercialRules, nextType)
            : nextType;
      let nextScheduledAtIso: string | null = null;
      if (
        (effectiveNextType === "schedule_return" || effectiveNextType === "schedule_meeting") &&
        nextDate &&
        nextTime
      ) {
        nextScheduledAtIso = spInputToIso(nextDate, nextTime);
      }
      const preview = buildSimulatedRegisteredCallTimelineItem({
        phoneDialed: call.phone_dialed,
        durationSeconds: call.duration_seconds,
        technicalLabel: callTelephonyResultLabel(technicalSlug ?? call.technical_slug, technicalLabel),
        productName: productDisplayName,
        commercialResultName: commercialRow?.name ?? "—",
        contactOutcomeName: contactRow?.name ?? "—",
        contactedPersonName: contactedPersonName.trim() || null,
        spokeWithDecisionMaker: spokeWithDecisionMaker,
        notes: finalNotes || null,
        scriptFlowLog: call.script_flow_log,
        scriptBody: simulation?.scriptBody ?? null,
        nextType: effectiveNextType,
        nextScheduledAtIso,
        userName: "Simulação",
        occurredAt: call.ended_at ?? call.started_at ?? new Date().toISOString()
      });
      setSimulationFeedback(null);
      setLoading(false);
      // Entrega o texto ao painel do simulador — o form desmonta ao mudar de fase.
      const whatsappText = isMeetingScheduledResult ? meetingWhatsAppPreview : null;
      simulation?.onRegistrationComplete?.(preview, { whatsappText });
      return;
    }

    const resolvedProductId = effectiveProductId ?? call.product_id;

    const effectiveNextType: ApproachNextActionKey = isMeetingScheduledResult
      ? "schedule_meeting"
      : selectedResult
        ? resolveSubmittedNextType(selectedResult, nextType)
        : nextType;

    let next_action: Record<string, unknown> = { type: "none" };
    if (nextActionRequiresSchedule(effectiveNextType)) {
      if (!nextDate || !nextTime) {
        setError(isMeetingScheduledResult ? "Informe data e hora da reunião." : "Informe data e hora.");
        setLoading(false);
        return;
      }
      const proceed = await confirmProceedIfClientHasAgenda(call.client_id);
      if (!proceed) {
        setLoading(false);
        return;
      }
      next_action = {
        type: effectiveNextType,
        scheduled_at: spInputToIso(nextDate, nextTime),
        contact_id: call.contact_id,
        product_id: resolvedProductId,
        notes: null
      };
    } else if (effectiveNextType === "pause" || effectiveNextType === "close") {
      if (!resolvedProductId) {
        setError("Produto não identificado para este registro.");
        setLoading(false);
        return;
      }
      const kind = effectiveNextType === "pause" ? "pause" : "close";
      const autoReason =
        reasonId ||
        String(closureReasons.find((r) => r.kind === kind)?.id ?? "");
      if (!autoReason) {
        setError("Nenhum motivo de encerramento configurado no sistema.");
        setLoading(false);
        return;
      }
      next_action = {
        type: effectiveNextType,
        product_id: resolvedProductId,
        reason_id: Number(autoReason)
      };
    }

    let approachContactId = skipCallContact
      ? call.contact_id
      : selectedRegisteredContactId && selectedRegisteredContactId > 0
        ? selectedRegisteredContactId
        : call.contact_id;

    if (
      !skipCallContact &&
      registrationStatus === "final" &&
      contactLayerChoice &&
      contactLayerChoice !== "ninguem" &&
      !(selectedRegisteredContactId && selectedRegisteredContactId > 0) &&
      contactedPersonName.trim()
    ) {
      const created = await fetch(`/api/clients/${call.client_id}/contacts`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: contactedPersonName.trim(),
          job_title: contactedPersonJobTitle.trim() || null,
          phone: contactedPersonPhone.trim() || call.phone_dialed || null,
          verification_status: "unverified",
          origin: "Complemento de registro",
          profile_tags: contactLayerChoice === "decisor" ? ["PERFIL DECISOR"] : []
        })
      });
      const createdData = (await created.json().catch(() => ({}))) as { id?: number; error?: string };
      if (!created.ok || !createdData.id) {
        setError(createdData.error ?? "Não foi possível cadastrar o contato.");
        setLoading(false);
        return;
      }
      approachContactId = createdData.id;
      setSelectedRegisteredContactId(createdData.id);
    }

    if (next_action.type === "schedule_return" || next_action.type === "schedule_meeting") {
      next_action.contact_id = approachContactId;
    }

    const res = await fetch(editingApproachId ? `/api/approaches/${editingApproachId}` : "/api/approaches", {
      method: editingApproachId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: call.client_id,
        contact_id: approachContactId,
        product_id: resolvedProductId,
        channel: "call",
        occurred_at: call.ended_at ?? call.started_at,
        result_type_id: Number(resultTypeId),
        contact_outcome_type_id: Number(resolvedContactOutcomeId),
        api4com_call_row_id: call.id,
        contacted_person_name: contactedPersonName.trim() || null,
        contacted_person_job_title: contactedPersonJobTitle.trim() || null,
        contacted_person_notes: null,
        registration_status: registrationStatus,
        notes: finalNotes || null,
        external_call_id: call.api4com_call_id,
        spoke_with_decision_maker: spokeWithDecisionMaker,
        next_action
      })
    });
    const data = (await res.json()) as { id?: number; error?: string };
    if (!res.ok) {
      setLoading(false);
      setError(data.error ?? "Erro ao registrar abordagem");
      return;
    }

    const savedApproachId = data.id ?? editingApproachId;
    if (savedApproachId && !editingApproachId) {
      await fetch(`/api/api4com/calls/${call.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approach_id: savedApproachId })
      });
    }

    setLoading(false);
    if (registrationStatus === "draft") {
      onClose();
      return;
    }
    if (isMeetingScheduledResult) {
      await openMeetingWhatsAppShare();
      return;
    }

    const noContactResult = selectedResult?.slug === "sem_contato";
    if (noContactResult && call.client_id) {
      const ctxRes = await fetch(`/api/api4com/calls/${call.id}/dial-context`);
      if (ctxRes.ok) {
        const fresh = (await ctxRes.json()) as DialContext;
        if (fresh.call) {
          setCtx(fresh);
          if (fresh.call_strategy?.suggested) {
            setStep("next_dial");
            return;
          }
        }
      }
    }
    onClose();
    onCompleted();
  }

  async function discardRegistration(discardTypeId: number) {
    if (!call?.client_id) {
      setError("Esta ligação não está vinculada a um cliente no CRM.");
      return;
    }
    if (isSimulation) {
      onCompleted();
      onClose();
      return;
    }

    const nenhum = contactTypes.find((c) => c.slug === "nenhum_contato");
    const outcomeId = contactOutcomeId || (nenhum ? String(nenhum.id) : "");
    if (!outcomeId) {
      setError("Não foi possível guardar o descarte no histórico.");
      return;
    }

    setLoading(true);
    setError(null);
    const resolvedProductId = effectiveProductId ?? call.product_id;
    const notesText = [buildSessionNotes(), "Registro descartado. Ligação não contabilizada na estratégia."]
      .filter(Boolean)
      .join("\n\n");

    try {
      const res = await fetch("/api/approaches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: call.client_id,
          contact_id: null,
          product_id: resolvedProductId,
          channel: "call",
          occurred_at: call.ended_at ?? call.started_at,
          result_type_id: discardTypeId,
          contact_outcome_type_id: Number(outcomeId),
          api4com_call_row_id: call.id,
          contacted_person_name: contactedPersonName.trim() || null,
          contacted_person_job_title: contactedPersonJobTitle.trim() || null,
          contacted_person_notes: null,
          registration_status: "final",
          notes: notesText,
          external_call_id: call.api4com_call_id,
          spoke_with_decision_maker: null,
          next_action: { type: "none" }
        })
      });
      const data = (await res.json().catch(() => ({}))) as { id?: number; error?: string };
      if (!res.ok || !data.id) {
        setError(data.error ?? "Não foi possível descartar o registro.");
        return;
      }

      await fetch(`/api/api4com/calls/${call.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approach_id: data.id })
      });

      onClose();
      onCompleted();
    } catch {
      setError("Não foi possível descartar o registro.");
    } finally {
      setLoading(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await saveRegistration("final");
  }

  async function confirmAnswer(answered: boolean) {
    if (!callId || isSimulation) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/api4com/calls/${callId}/confirm-answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answered })
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; registered?: boolean };
      if (!res.ok) {
        setError(data.error ?? "Não foi possível confirmar o atendimento.");
        return;
      }
      if (answered) {
        await loadContext();
        return;
      }
      if (!data.registered) {
        setError("A ligação ainda não pôde ser registrada. Tente de novo.");
        return;
      }
      onCompleted();
      onClose();
    } catch {
      setError("Não foi possível confirmar o atendimento.");
    } finally {
      setLoading(false);
    }
  }

  async function finalizeUnansweredCall() {
    if (isSimulation) {
      onCompleted();
      onClose();
      return;
    }
    if (!callId) return;
    setLoading(true);
    setError(null);
    try {
      const settleRes = await fetch(`/api/api4com/calls/${callId}/auto-settle`, { method: "POST" });
      const data = (await settleRes.json().catch(() => ({}))) as {
        registered?: boolean;
        requires_complement?: boolean;
        error?: string;
      };
      if (!settleRes.ok) {
        setError(data.error ?? "Não foi possível finalizar o atendimento.");
        return;
      }
      if (data.requires_complement) {
        await loadContext();
        return;
      }
      if (!data.registered) {
        setError("A ligação ainda não pôde ser registrada. Tente finalizar de novo.");
        return;
      }
      onCompleted();
      onClose();
    } catch {
      setError("Não foi possível finalizar o atendimento.");
    } finally {
      setLoading(false);
    }
  }

  const duration =
    call?.duration_seconds != null
      ? `${Math.floor(call.duration_seconds / 60)}:${String(call.duration_seconds % 60).padStart(2, "0")}`
      : "—";

  if (!active || (!callId && !simulation)) return null;

  const inner = (
    <>
      {isSimulation ? (
        <p className="call-reg-simulation-note muted" role="status">
          Modo teste — mesmo fluxo da ligação real; nada é gravado no banco.
        </p>
      ) : null}
      {simulationFeedback ? (
        <div className="alert" style={{ marginBottom: 12 }}>
          {simulationFeedback}
        </div>
      ) : null}
      {call ? (
        <CallRegistrationHeader
          clientName={call.client_name}
          contactName={call.contact_name}
          productName={productDisplayName}
          phoneDialed={call.phone_dialed}
          endedAt={call.ended_at}
          durationLabel={duration}
          callAnswered={callWasAnswered}
          technicalSlug={technicalSlug ?? call.technical_slug}
          technicalLabel={technicalLabel}
          hangupCauseLabel={call.hangup_cause_label}
          recordUrl={call.record_url}
          callId={call.id}
          hideRecording={isSimulation}
          lastAttemptAt={currentPhone?.last_attempt_at}
          lastAttemptBucket={currentPhone?.last_bucket}
          waitingNextAt={
            ctx?.call_strategy?.lead_status === "aguardando_intervalo"
              ? ctx.call_strategy.waiting_next_at
              : null
          }
        />
      ) : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      {contextLoading ? <p className="muted">Carregando dados da ligação…</p> : null}

      {step === "next_dial" && nextDial ? (
        <div>
          <p style={{ marginTop: 0 }}>
            Próximo número sugerido para este lead (a ligação não é disparada automaticamente). Você pode ligar, pular ou
            fechar.
          </p>
          <div className="panel" style={{ padding: 12, marginBottom: 12 }}>
            <strong>{nextDial.contact_name ?? "Próximo telefone"}</strong>
            <div>{formatPhoneDisplay(nextDial.phone_display || nextDial.phone)}</div>
            {nextDial.strategy ? (
              <div className="muted" style={{ fontSize: "0.75rem" }}>
                Telefone {nextDial.strategy.position} de {nextDial.strategy.total} · Origem: {nextDial.strategy.origin} ·{" "}
                {nextDial.strategy.attempt_label}
              </div>
            ) : (
              <div className="muted" style={{ fontSize: "0.75rem" }}>
                {nextDial.kind === "whatsapp" ? "WhatsApp / alternativo" : "Telefone"}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button type="button" className="btn" disabled={dialLoading} onClick={onClose}>
              Fechar
            </button>
            <button type="button" className="btn" disabled={dialLoading} onClick={() => void skipNextDial()}>
              Pular este número
            </button>
            <button type="button" className="btn" disabled={dialLoading} onClick={() => setStep("result")}>
              Registrar resultado
            </button>
            <button type="button" className="btn btn-primary" disabled={dialLoading} onClick={() => void dialNext()}>
              {dialLoading ? "Discando…" : "Ligar agora"}
            </button>
          </div>
        </div>
      ) : null}

      {step === "result" && !contextLoading && answerUnconfirmed ? (
        <div>
          <p className="call-reg-unanswered-lead">
            A telefonia encerrou no discador <strong>sem confirmar se houve atendimento</strong>. A duração inclui o
            tempo chamando e, sozinha, não prova conversa.
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 16 }}>
            <button
              type="button"
              className="btn"
              disabled={loading}
              onClick={() => void confirmAnswer(false)}
            >
              {loading ? "Registrando…" : "Não foi atendida"}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={loading}
              onClick={() => void confirmAnswer(true)}
            >
              {loading ? "Abrindo…" : "Foi atendida — registrar resultado"}
            </button>
          </div>
        </div>
      ) : null}

      {step === "result" && !contextLoading && !callWasAnswered && !answerUnconfirmed ? (
        <div>
          <p className="call-reg-unanswered-lead">
            {(technicalSlug ?? call?.technical_slug) === "no_answer" ? (
              <>
                <strong>Chamou e não atendeu.</strong> O CRM registra a tentativa sem contato —{" "}
                <strong>sem</strong> complemento comercial manual.
              </>
            ) : (technicalSlug ?? call?.technical_slug) === "call_failed" ? (
              <>
                A operadora encerrou a ligação <strong>sem atendimento</strong>. Finalize para registrar a tentativa e seguir
                para a próxima ligação. O CRM grava sem contato — <strong>sem</strong> complemento comercial.
              </>
            ) : (
              <>
                A ligação foi feita, mas <strong>não houve atendimento</strong>. Confira o status e finalize o atendimento. O
                CRM registra a tentativa sem contato — <strong>sem</strong> complemento comercial.
              </>
            )}
          </p>
          <div className="panel call-reg-unanswered-summary">
            <p style={{ margin: "0 0 6px" }}>
              <span className="label" style={{ display: "inline", marginRight: 6 }}>
                Resultado da ligação
              </span>
              <strong>
                {callTelephonyResultLabel(technicalSlug ?? call?.technical_slug, technicalLabel)}
              </strong>
            </p>
            <p style={{ margin: 0 }}>
              <span className="label" style={{ display: "inline", marginRight: 6 }}>
                Registro comercial
              </span>
              <strong>
                {resultTypes.find((r) => String(r.id) === resultTypeId)?.name ?? "Sem contato"}
              </strong>
              <span className="muted"> · automático</span>
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 16 }}>
            {isSimulation ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  setSimulationFeedback(
                    "Encerramento automático simulado — registro técnico e tentativa sem contato, sem gravação no banco."
                  )
                }
              >
                Simular encerramento automático
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-primary"
              disabled={loading}
              onClick={() => void finalizeUnansweredCall()}
            >
              {loading ? "Finalizando…" : "Finalizar atendimento"}
            </button>
          </div>
        </div>
      ) : null}

      {step === "result" && !contextLoading && callWasAnswered && isUnlinkedManualCall && unlinkedPhase === "ask" ? (
        <div>
          <p style={{ marginTop: 0 }}>
            Esta ligação foi feita pelo discador <strong>sem vínculo com um lead</strong>. Deseja registrar o atendimento
            comercial no CRM?
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "100%" }}
              disabled={loading || linkLoading}
              onClick={() => setUnlinkedPhase("pick_client")}
            >
              Sim, registrar chamada
            </button>
            <button
              type="button"
              className="btn"
              style={{ width: "100%" }}
              disabled={loading || linkLoading}
              onClick={() => void dismissPending(true)}
            >
              {loading ? "Encerrando…" : "Não — finalizar atendimento"}
            </button>
          </div>
        </div>
      ) : null}

      {step === "result" && !contextLoading && callWasAnswered && isUnlinkedManualCall && unlinkedPhase === "pick_client" ? (
        <div>
          <p className="muted" style={{ marginTop: 0, fontSize: "0.875rem" }}>
            Busque e selecione o cliente para vincular esta ligação antes do complemento de registro.
          </p>
          <div className="field">
            <label className="label">Cliente</label>
            <input
              className="input"
              value={clientSearch}
              onChange={(e) => setClientSearch(e.target.value)}
              placeholder="Nome, razão social ou CNPJ…"
              autoFocus
            />
          </div>
          {clientSearchLoading ? <p className="muted">Buscando…</p> : null}
          {clientSearch.trim().length >= 2 && !clientSearchLoading && clientHits.length === 0 ? (
            <p className="muted">Nenhum cliente encontrado.</p>
          ) : null}
          <ul className="manual-call-client-hits" style={{ listStyle: "none", padding: 0, margin: "12px 0 0" }}>
            {clientHits.map((c) => {
              const label = c.trade_name?.trim() || c.legal_name?.trim() || `Cliente #${c.id}`;
              const place = [c.city, c.uf].filter(Boolean).join("/");
              return (
                <li key={c.id} style={{ marginBottom: 6 }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ width: "100%", textAlign: "left" }}
                    disabled={linkLoading}
                    onClick={() => void onManualClientPicked(c.id)}
                  >
                    <strong>{label}</strong>
                    {place ? <span className="muted"> · {place}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
          <div style={{ marginTop: 16 }}>
            <button type="button" className="btn" disabled={linkLoading} onClick={() => setUnlinkedPhase("ask")}>
              Voltar
            </button>
          </div>
        </div>
      ) : null}

      <ClientEngagementContextModal
        open={isUnlinkedManualCall && unlinkedPhase === "pick_context" && pendingLinkClientId != null}
        actionLabel="registrar esta ligação"
        opportunities={pendingOpportunities}
        onClose={() => {
          setUnlinkedPhase("pick_client");
          setPendingLinkClientId(null);
        }}
        onChoose={(ctx) => void onManualEngagementChosen(ctx)}
        onCreateOpportunity={openNewOpportunityFromManualLink}
      />

      <CadastroModal open={newOppModalOpen} title="Nova oportunidade" onClose={() => setNewOppModalOpen(false)}>
        <div className="field">
          <label className="label">Produto</label>
          {linkClientProducts.length === 1 ? (
            <p style={{ margin: "0.35rem 0 0", fontWeight: 600 }}>{linkClientProducts[0]!.name}</p>
          ) : (
            <select className="select" value={newOppProductId} onChange={(e) => setNewOppProductId(e.target.value)}>
              {linkClientProducts.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="field">
          <label className="label">Título (opcional)</label>
          <input className="input" value={newOppTitle} onChange={(e) => setNewOppTitle(e.target.value)} />
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button type="button" className="btn" onClick={() => setNewOppModalOpen(false)}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={linkLoading}
            onClick={() => void createOpportunityFromManualLink()}
          >
            {linkLoading ? "Salvando…" : "Criar e continuar"}
          </button>
        </div>
      </CadastroModal>

      {step === "result" && !contextLoading && callWasAnswered && call?.client_id ? (
        <form className="call-reg-complement-form" onSubmit={submit}>
          <CallThreeLayerRegistrationFields
            callAnswered={callWasAnswered}
            technicalSlug={technicalSlug ?? call?.technical_slug}
            technicalLabel={technicalLabel}
            contactTypes={contactTypes}
            contactLayerChoice={contactLayerChoice}
            onContactLayerChoiceChange={(v) => {
              setContactLayerChoice(v);
              setFieldErrors((e) => ({ ...e, contact: false, personName: false }));
            }}
            contactLayerLocked={contactLayerLocked || contactLocked}
            contactLayerLockedHint={
              contactLayerLocked && (contactLayerChoice === "decisor" || contactLayerChoice === "outra")
                ? "Definido no roteiro da ligação."
                : undefined
            }
            commercialTypes={bdrResultTypes.map((r) => {
              const effective = resolveEffectiveBdrRules(r, attendanceRules);
              return {
                id: r.id,
                slug: r.slug,
                name: r.name,
                description: null,
                collect_notes: effective.collect_notes,
                require_schedule_return: effective.require_schedule_return
              };
            })}
            allowedCommercialIds={allowedCommercialIds}
            commercialId={resultTypeId}
            registeredContacts={registeredContacts}
            contactsLoading={contactsLoading}
            selectedRegisteredContactId={selectedRegisteredContactId}
            onPickRegisteredContact={(contact) => {
              const layer = contactLayerFromProfileTags(contact.profile_tags);
              scriptRegisteredContactAppliedRef.current = true;
              setSelectedRegisteredContactId(contact.id);
              setContactLayerChoice(layer);
              setContactedPersonName(contact.name);
              setContactedPersonJobTitle(contact.job_title?.trim() ?? "");
              setContactedPersonPhone(contact.phone?.trim() || contact.whatsapp?.trim() || "");
              setPersonFieldsFromScript(false);
              setPersonFieldsEditing(false);
              setFieldErrors((e) => ({ ...e, contact: false, personName: false }));
            }}
            onStartNewRegisteredContact={() => {
              scriptRegisteredContactAppliedRef.current = true;
              setSelectedRegisteredContactId(null);
              setContactLayerChoice(null);
              setContactedPersonName("");
              setContactedPersonJobTitle("");
              setContactedPersonPhone(call?.phone_dialed ?? "");
              setPersonFieldsFromScript(false);
              setPersonFieldsEditing(true);
            }}
            onCommercialChange={(id) => {
              const row = resultTypes.find((r) => String(r.id) === id);
              if (row && isDiscardRegistrationSlug(row.slug)) {
                void discardRegistration(row.id);
                return;
              }
              setResultTypeId(id);
              setFieldErrors((e) => ({ ...e, commercial: false, nextSchedule: false }));
              if (row) {
                const effective = resolveEffectiveBdrRules(row, attendanceRules);
                setNextType(
                  defaultNextTypeForResult({
                    ...row,
                    requires_meeting:
                      effective.requires_meeting || row.slug === "reuniao_agendada",
                    require_schedule_return: effective.require_schedule_return,
                    allowed_next_actions: effective.allowed_next_actions
                  })
                );
              }
              const scriptLog = normalizeCallScriptLog(call?.script_flow_log);
              const scriptLayer = contactLayerFromScriptLog(scriptLog);
              const scriptPerson = personFromScriptLog(scriptLog);
              const scriptContactId = contactIdFromScriptLog(scriptLog);
              const keepScriptContact =
                row?.slug !== "sem_contato" &&
                (scriptLayer === "decisor" ||
                  scriptLayer === "outra" ||
                  Boolean(scriptPerson.name.trim()) ||
                  scriptContactId != null);
              if (keepScriptContact) {
                // O contato já foi escolhido no roteiro: não pedir de novo ao trocar o resultado.
                scriptContactPrefillKeyRef.current = "";
                scriptPersonPrefillRef.current = "";
                scriptRegisteredContactAppliedRef.current = false;
                if (scriptLayer === "decisor" || scriptLayer === "outra") {
                  setContactLayerChoice(scriptLayer);
                  setContactLayerLocked(true);
                }
                if (scriptContactId != null) setSelectedRegisteredContactId(scriptContactId);
                if (scriptPerson.name.trim()) {
                  setContactedPersonName(scriptPerson.name);
                  setPersonFieldsFromScript(true);
                  setPersonFieldsEditing(false);
                }
                if (scriptPerson.jobTitle.trim()) setContactedPersonJobTitle(scriptPerson.jobTitle);
              } else if (!resultLockedByIntegration) {
                setSelectedRegisteredContactId(null);
                setContactLayerChoice(null);
                setContactOutcomeId("");
                setContactLayerLocked(false);
                setContactedPersonName("");
                setContactedPersonJobTitle("");
                setContactedPersonPhone("");
              }
            }}
            commercialLocked={resultLockedByIntegration}
            compatMap={compatMap}
            contactedPersonName={contactedPersonName}
            onContactedPersonNameChange={(v) => {
              setPersonFieldsFromScript(false);
              setContactedPersonName(v);
            }}
            contactedPersonJobTitle={contactedPersonJobTitle}
            onContactedPersonJobTitleChange={(v) => {
              setPersonFieldsFromScript(false);
              setContactedPersonJobTitle(v);
            }}
            contactedPersonPhone={contactedPersonPhone}
            onContactedPersonPhoneChange={setContactedPersonPhone}
            personFieldsCompact={personFieldsFromScript && !personFieldsEditing}
            onEditPersonFields={() => setPersonFieldsEditing(true)}
            invalidFields={fieldErrors}
            disabled={loading}
          />
          {showNotesField ? (
            <div className={fieldErrors.notes ? "field field--invalid" : "field"}>
              <label className="label">Observações</label>
              <ComplementObservationsTextarea
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setFieldErrors((f) => ({ ...f, notes: false }));
                }}
                required
              />
              {fieldErrors.notes ? <p className="call-reg-invalid-hint">Preencha as observações.</p> : null}
            </div>
          ) : null}
          {showRegistrationSteps && showNextStepField ? (
            <ApproachNextStepField
              result={selectedResult}
              nextType={nextType}
              onNextTypeChange={(v) => {
                setNextType(v);
                setFieldErrors((f) => ({ ...f, nextSchedule: false }));
              }}
              nextDate={nextDate}
              nextTime={nextTime}
              onNextDateChange={(v) => {
                setNextDate(v);
                setFieldErrors((f) => ({ ...f, nextSchedule: false }));
              }}
              onNextTimeChange={(v) => {
                setNextTime(v);
                setFieldErrors((f) => ({ ...f, nextSchedule: false }));
              }}
              closureReasons={closureReasons}
              reasonId={reasonId}
              onReasonIdChange={setReasonId}
              invalidSchedule={fieldErrors.nextSchedule}
            />
          ) : null}
          {showMeetingSchedule ? (
            <ApproachMinimalScheduleField
              mode="meeting"
              nextDate={nextDate}
              nextTime={nextTime}
              onNextDateChange={(v) => {
                setNextDate(v);
                setFieldErrors((f) => ({ ...f, nextSchedule: false }));
              }}
              onNextTimeChange={(v) => {
                setNextTime(v);
                setFieldErrors((f) => ({ ...f, nextSchedule: false }));
              }}
              invalidSchedule={fieldErrors.nextSchedule}
            />
          ) : null}
          {showReturnSchedule && !showMeetingSchedule ? (
            <ApproachMinimalScheduleField
              mode="return"
              nextDate={nextDate}
              nextTime={nextTime}
              onNextDateChange={(v) => {
                setNextDate(v);
                setFieldErrors((f) => ({ ...f, nextSchedule: false }));
              }}
              onNextTimeChange={(v) => {
                setNextTime(v);
                setFieldErrors((f) => ({ ...f, nextSchedule: false }));
              }}
              invalidSchedule={fieldErrors.nextSchedule}
            />
          ) : null}
          {!showRegistrationSteps && !showMeetingSchedule && !showReturnSchedule ? (
            <p className="muted" style={{ fontSize: "0.8125rem" }}>
              Este resultado não exige complemento de registro — confirme para concluir a ligação.
            </p>
          ) : null}
          {meetingWhatsAppPreview ? (
            <div className="field call-reg-wa-share" style={{ marginTop: 12 }}>
              <div className="copy-field">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 6
                  }}
                >
                  <label className="label" htmlFor="meeting-wa-preview" style={{ margin: 0 }}>
                    Texto para o grupo do WhatsApp
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      void (async () => {
                        try {
                          await navigator.clipboard.writeText(meetingWhatsAppPreview);
                          setWaCopiedInline(true);
                          window.setTimeout(() => setWaCopiedInline(false), 2000);
                        } catch {
                          setWaShareText(meetingWhatsAppPreview);
                        }
                      })();
                    }}
                  >
                    {waCopiedInline ? "Copiado" : "Copiar"}
                  </button>
                </div>
                <textarea
                  id="meeting-wa-preview"
                  className="textarea"
                  readOnly
                  rows={10}
                  value={meetingWhatsAppPreview}
                  style={{ fontSize: "0.8125rem", lineHeight: 1.45 }}
                />
                <p className="muted" style={{ fontSize: "0.75rem", margin: "6px 0 0" }}>
                  Copie e cole no grupo. Ao finalizar, o mesmo texto abre de novo para confirmar.
                </p>
              </div>
            </div>
          ) : null}
          <div style={{ display: "flex", justifyContent: "stretch", marginTop: 16 }}>
            <button
              className="btn btn-primary"
              type="submit"
              style={{ width: "100%" }}
              disabled={loading || !call?.client_id || resultTypes.length === 0}
            >
              {loading ? "Salvando…" : isSimulation ? "Simular registro no histórico" : "Finalizar atendimento"}
            </button>
          </div>
        </form>
      ) : null}
    </>
  );

  return (
    <>
      {inner}
      <WhatsAppShareModal
        open={waShareText != null}
        title="Copiar para o WhatsApp"
        text={waShareText ?? ""}
        onClose={() => {
          if (isSimulation) {
            setWaShareText(null);
            return;
          }
          finishAfterMeetingShare();
        }}
      />
    </>
  );
}

export function Api4comCallResultModal({
  callId,
  open,
  onClose,
  onCompleted,
  products,
  approachId = null
}: {
  callId: number | null;
  open: boolean;
  onClose: () => void;
  onCompleted: () => void;
  products: Product[];
  approachId?: number | null;
}) {
  const [modalTitle, setModalTitle] = useState("COMPLEMENTO DE REGISTRO");

  return (
    <CadastroModal open={open} title={modalTitle} onClose={onClose} rootClassName="dash-complement-modal-root">
      <Api4comCallResultForm
        callId={callId}
        active={open}
        layout="modal"
        products={products}
        approachId={approachId}
        onClose={onClose}
        onCompleted={onCompleted}
        onModalTitleChange={setModalTitle}
      />
    </CadastroModal>
  );
}
