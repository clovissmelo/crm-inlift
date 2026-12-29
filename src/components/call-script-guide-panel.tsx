"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, PanelRightClose, PanelRightOpen, X } from "lucide-react";
import {
  contactLayerFromScriptLog,
  normalizeCallScriptLog,
  scriptLogReachedEnd,
  type CallScriptLogEntry
} from "@/lib/call-script-log";
import { ApproachMinimalScheduleField } from "@/components/approach-minimal-schedule-field";
import {
  branchChoiceContactLayer,
  branchChoiceScheduleMeeting,
  captureFieldRegistrationLabel,
  contactRegisterFields,
  inputFieldsOnScreen,
  parseCallScriptBody,
  screenHasFillableFields,
  screenAllowsSkip,
  renderStepContent,
  screenCreatesContact,
  screenHasScheduleBlock,
  screenHasScheduleReturnBlock,
  screenRequiresScheduleInput,
  sequentialNext,
  type ScriptCallFlow,
  type ScriptScreen
} from "@/lib/script-flow";
import { spLocalDateTimeToIso } from "@/lib/datetime";
import { formatPhoneDisplay } from "@/lib/format";
import {
  contactLayerFromProfileTags,
  contactLayerLabel,
  parseContactProfileTags
} from "@/lib/script-flow-capture-contact-utils";
import { CallDialContextBanner } from "@/components/call-dial-context-banner";
import { CallLiveControls } from "@/components/call-live-controls";
import { callScriptMayAdvance } from "@/lib/api4com/call-registration";
import "./call-script-guide.css";

type ScriptPickerContact = {
  id: number;
  name: string;
  job_title: string | null;
  phone: string | null;
  whatsapp: string | null;
  profile_tags: string[];
};

const SIMULATION_SCRIPT_CONTACTS: ScriptPickerContact[] = [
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

function contactPickerPhone(contact: ScriptPickerContact): string | null {
  return contact.phone?.trim() || contact.whatsapp?.trim() || null;
}

export type ActiveCallForScript = {
  id: number;
  client_id: number | null;
  product_id: number | null;
  client_name: string | null;
  product_name: string | null;
  contact_name: string | null;
  /** Preenchido no cliente com o usuário logado (quem conduz o script). */
  user_name?: string | null;
  status: string;
  answered_at?: string | null;
  script_flow_log?: unknown;
};

type Props = {
  call: ActiveCallForScript;
  scriptBody: string | null;
  /** Evita handoff antes do fetch do script (null ≠ “sem script”). */
  scriptReady?: boolean;
  onCollapse?: () => void;
  collapsed?: boolean;
  onExpand?: () => void;
  onLogUpdated?: (log: CallScriptLogEntry[]) => void;
  /** Ao concluir o roteiro, abre o complemento de registro no painel lateral. */
  onScriptFlowComplete?: () => void;
  /** Simulador: encerra o painel (ex.: ao lado de Reiniciar etapas). */
  onCloseSimulator?: () => void;
  /** Simulador: BDR encerra sem abrir o complemento agora (registro depois). */
  onDeferRegistration?: () => void;
  embedded?: boolean;
};

export function callScriptStatusLabel(status: string) {
  if (status === "in_progress") return "Em chamada";
  if (status === "ringing") return "Chamando…";
  return "Ligação iniciada";
}

function stepIdFromLog(log: CallScriptLogEntry[], flow: ScriptCallFlow): string {
  if (log.length === 0) return flow.start;
  const last = log[log.length - 1]!;
  if (last.action === "restart") return flow.start;
  if (last.next_step_id && flow.screens[last.next_step_id]) return last.next_step_id;
  if (last.step_id && flow.screens[last.step_id]) return last.step_id;
  return flow.start;
}

export function CallScriptGuidePanel({
  call,
  scriptBody,
  scriptReady = true,
  collapsed,
  onCollapse,
  onExpand,
  onLogUpdated,
  onScriptFlowComplete,
  onCloseSimulator,
  onDeferRegistration,
  embedded = false
}: Props) {
  const handoffSentRef = useRef(false);
  const [handoffPending, setHandoffPending] = useState(false);
  const flow = useMemo(() => (scriptBody ? parseCallScriptBody(scriptBody) : null), [scriptBody]);
  const incomingLog = useMemo(() => normalizeCallScriptLog(call.script_flow_log), [call.script_flow_log]);
  const [savedLog, setSavedLog] = useState(incomingLog);
  const savedLogRef = useRef(savedLog);
  const hydratedCallIdRef = useRef<number | null>(null);
  const logOwnedRef = useRef(false);
  const [stepId, setStepId] = useState<string | null>(null);
  const [scriptCompleted, setScriptCompleted] = useState(() => scriptLogReachedEnd(incomingLog));
  const scriptCompletedRef = useRef(scriptCompleted);
  scriptCompletedRef.current = scriptCompleted;
  const [logCount, setLogCount] = useState(incomingLog.length);

  savedLogRef.current = savedLog;

  function adoptLog(nextLog: CallScriptLogEntry[], owned = false) {
    if (owned) logOwnedRef.current = true;
    savedLogRef.current = nextLog;
    setSavedLog(nextLog);
    setLogCount(nextLog.length);
  }
  const [captureDraft, setCaptureDraft] = useState<Record<string, string>>({});
  const [pendingMeeting, setPendingMeeting] = useState<{ next: string | null; label: string } | null>(null);
  const [meetingDate, setMeetingDate] = useState("");
  const [meetingTime, setMeetingTime] = useState("");
  const [meetingInvalid, setMeetingInvalid] = useState(false);
  const [captureContactNotice, setCaptureContactNotice] = useState<string | null>(null);
  const [contactPickMode, setContactPickMode] = useState<"pick" | "new">("pick");
  const [newContactLayer, setNewContactLayer] = useState<"decisor" | "outra" | null>(null);
  const [clientContacts, setClientContacts] = useState<ScriptPickerContact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [localAnswered, setLocalAnswered] = useState(false);
  const [answerPrompt, setAnswerPrompt] = useState<"ask" | "wait" | null>(null);
  const [answerBusy, setAnswerBusy] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const answerConfirmedRef = useRef(false);
  const pendingAdvanceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    handoffSentRef.current = false;
    setHandoffPending(false);
    answerConfirmedRef.current = false;
    pendingAdvanceRef.current = null;
    setLocalAnswered(false);
    setAnswerPrompt(null);
    setAnswerBusy(false);
    setAnswerError(null);
  }, [call.id]);

  useEffect(() => {
    if (!callScriptMayAdvance(call)) return;
    answerConfirmedRef.current = true;
    setLocalAnswered(true);
    setAnswerPrompt(null);
    pendingAdvanceRef.current = null;
  }, [call.id, call.status, call.answered_at]);

  useEffect(() => {
    setPendingMeeting(null);
    setMeetingDate("");
    setMeetingTime("");
    setMeetingInvalid(false);
    setContactPickMode("pick");
    setNewContactLayer(null);
    setCaptureContactNotice(null);
  }, [stepId]);

  const telephonyAnswered = call.id < 0 || localAnswered || callScriptMayAdvance(call);
  const shownStatus =
    telephonyAnswered && (call.status === "ringing" || call.status === "initiating") ? "in_progress" : call.status;
  const currentScreenForContacts = flow && stepId ? (flow.screens[stepId] ?? null) : null;

  function callAlreadyAnswered() {
    return call.id < 0 || answerConfirmedRef.current || callScriptMayAdvance(call);
  }

  function guardAdvance(action: () => void) {
    if (callAlreadyAnswered()) {
      action();
      return;
    }
    pendingAdvanceRef.current = action;
    setAnswerError(null);
    setAnswerPrompt("ask");
  }

  async function confirmAnsweredYes() {
    if (call.id < 0 || answerBusy) return;
    setAnswerBusy(true);
    setAnswerError(null);
    try {
      const res = await fetch(`/api/api4com/calls/${call.id}/confirm-answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answered: true })
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setAnswerError(data.error ?? "Não foi possível confirmar o atendimento.");
        return;
      }
      answerConfirmedRef.current = true;
      setLocalAnswered(true);
      setAnswerPrompt(null);
      const pending = pendingAdvanceRef.current;
      pendingAdvanceRef.current = null;
      pending?.();
    } catch {
      setAnswerError("Não foi possível confirmar o atendimento.");
    } finally {
      setAnswerBusy(false);
    }
  }

  function confirmAnsweredNo() {
    pendingAdvanceRef.current = null;
    setAnswerError(null);
    setAnswerPrompt("wait");
  }
  const needsContactPicker = Boolean(currentScreenForContacts && screenCreatesContact(currentScreenForContacts));

  useEffect(() => {
    if (!needsContactPicker) {
      setClientContacts([]);
      setContactsLoading(false);
      return;
    }
    if (call.id < 0) {
      setClientContacts(SIMULATION_SCRIPT_CONTACTS);
      setContactsLoading(false);
      return;
    }
    if (!call.client_id) {
      setClientContacts([]);
      setContactsLoading(false);
      return;
    }
    let cancelled = false;
    setContactsLoading(true);
    void fetch(`/api/clients/${call.client_id}/contacts`, { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data: { contacts?: Array<Partial<ScriptPickerContact> & { profile_tags?: unknown }> }) => {
        if (cancelled) return;
        const list = Array.isArray(data.contacts) ? data.contacts : [];
        setClientContacts(
          list
            .filter((c) => c && Number.isFinite(Number(c.id)) && String(c.name ?? "").trim())
            .map((c) => ({
              id: Number(c.id),
              name: String(c.name).trim(),
              job_title: c.job_title ?? null,
              phone: c.phone ?? null,
              whatsapp: c.whatsapp ?? null,
              profile_tags: parseContactProfileTags(c.profile_tags)
            }))
        );
      })
      .catch(() => {
        if (!cancelled) setClientContacts([]);
      })
      .finally(() => {
        if (!cancelled) setContactsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [needsContactPicker, stepId, call.id, call.client_id]);

  useEffect(() => {
    const callChanged = hydratedCallIdRef.current !== call.id;
    if (callChanged) {
      hydratedCallIdRef.current = call.id;
      logOwnedRef.current = false;
      adoptLog(incomingLog);
      setScriptCompleted(scriptLogReachedEnd(incomingLog));
      return;
    }
    // Depois do primeiro Próximo, o painel manda no roteiro. O poll pode trazer o log anterior ou vazio.
    if (incomingLog.length > savedLogRef.current.length) {
      adoptLog(incomingLog);
      if (scriptLogReachedEnd(incomingLog)) setScriptCompleted(true);
      return;
    }
    if (logOwnedRef.current) return;
    if (savedLogRef.current.length === 0 && incomingLog.length > 0) {
      adoptLog(incomingLog);
      setScriptCompleted(scriptLogReachedEnd(incomingLog));
    }
  }, [call.id, incomingLog]);

  useEffect(() => {
    setLogCount(savedLog.length);
    if (scriptCompletedRef.current || scriptLogReachedEnd(savedLog)) {
      setScriptCompleted(true);
      setStepId(null);
      return;
    }
    if (!flow) {
      setStepId(null);
      return;
    }
    if (call.id < 0) {
      setStepId(savedLog.length === 0 ? flow.start : stepIdFromLog(savedLog, flow));
      return;
    }
    setStepId(stepIdFromLog(savedLog, flow));
  }, [flow, call.id, scriptBody, savedLog, scriptCompleted]);

  useEffect(() => {
    if (!stepId || !flow) {
      setCaptureDraft({});
      return;
    }
    const current = flow.screens[stepId];
    if (!current || !screenHasFillableFields(current)) {
      setCaptureDraft({});
      return;
    }
    const fields = inputFieldsOnScreen(current);
    const lastForStep = [...savedLog]
      .reverse()
      .find((e) => e.step_id === stepId && e.action === "capture");
    if (!lastForStep?.capture_notes?.length) {
      setCaptureDraft({});
      return;
    }
    const draft: Record<string, string> = {};
    for (const note of lastForStep.capture_notes) {
      const field = fields.find((f) => f.label === note.label || f.key === note.field_key);
      if (field) draft[field.key] = note.value;
    }
    setCaptureDraft(draft);
  }, [stepId, flow, savedLog]);

  useEffect(() => {
    if (!scriptReady) return;
    if (!scriptBody || !flow) {
      if (call.id < 0) maybeOpenRegistrationHandoff();
      return;
    }
  }, [scriptReady, scriptBody, flow, call.id]);

  function maybeOpenRegistrationHandoff() {
    if (handoffSentRef.current) return;
    handoffSentRef.current = true;
    setScriptCompleted(true);
    setStepId(null);
    // Simulador abre o complemento na hora. Na ligação real o painel permanece
    // no roteiro concluído até o desligamento — senão o script remonta do início.
    if (call.id < 0) {
      setHandoffPending(true);
      onScriptFlowComplete?.();
    }
  }

  const vars = useMemo(
    () => ({
      contato_nome: call.contact_name,
      cliente_nome: call.client_name,
      produto_nome: call.product_name,
      usuario_nome: call.user_name
    }),
    [call.contact_name, call.client_name, call.product_name, call.user_name]
  );

  async function persistLog(entry: Omit<CallScriptLogEntry, "at"> & { capture_notes?: CallScriptLogEntry["capture_notes"] }) {
    const payload: Omit<CallScriptLogEntry, "at"> = { ...entry };
    const screenForLog =
      flow && entry.step_id ? (flow.screens[entry.step_id] ?? null) : null;
    if (
      entry.action === "choice" &&
      choiceLabelFromEntry(entry) &&
      screenForLog?.navigation.mode === "branch"
    ) {
      const layer = branchChoiceContactLayer(screenForLog, choiceLabelFromEntry(entry)!);
      if (layer) payload.contact_layer = layer;
    }

    if (call.id < 0) {
      const prev = savedLogRef.current;
      const nextLog: CallScriptLogEntry[] = [...prev, { ...payload, at: new Date().toISOString() }];
      adoptLog(nextLog, true);
      onLogUpdated?.(nextLog);
      return;
    }

    const res = await fetch(`/api/api4com/calls/${call.id}/script-log`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      log?: CallScriptLogEntry[];
      contact_created?: { id: number; step_id: string };
    };
    // Respostas fora de ordem não podem encolher o roteiro já avançado na tela.
    if (data.log && data.log.length >= savedLogRef.current.length) {
      adoptLog(data.log, true);
      onLogUpdated?.(data.log);
    }
    if (data.contact_created?.id) {
      setCaptureContactNotice(`Contato #${data.contact_created.id} salvo na ficha do cliente.`);
    } else if (payload.contact_register_mode === "existing" && payload.selected_contact_id) {
      setCaptureContactNotice("Contato já cadastrado selecionado para esta ligação.");
    }
  }

  function choiceLabelFromEntry(entry: Omit<CallScriptLogEntry, "at">) {
    return entry.choice_label?.trim() || null;
  }

  if (collapsed) {
    return (
      <div className={embedded ? "call-script-collapsed call-script-collapsed--embedded" : "call-script-collapsed"}>
        <button type="button" className="btn btn-primary" onClick={onExpand} title="Abrir script da ligação">
          <PanelRightOpen size={18} aria-hidden />
          Script da ligação
        </button>
        {onCloseSimulator ? (
          <button
            type="button"
            className="btn btn-icon-sm call-script-collapsed-close"
            onClick={onCloseSimulator}
            title="Fechar"
            aria-label="Fechar simulador"
          >
            <X size={16} aria-hidden />
          </button>
        ) : null}
      </div>
    );
  }

  const screen: ScriptScreen | null =
    !scriptCompleted && flow && stepId ? (flow.screens[stepId] ?? null) : null;
  const isSimulation = call.id < 0;
  const showStepTitleBanner = isSimulation && screen;
  const canGoBack = savedLog.length > 0;
  const scriptContactLayer = contactLayerFromScriptLog(savedLog);

  async function syncFullLog(nextLog: CallScriptLogEntry[]) {
    if (call.id < 0) {
      adoptLog(nextLog, true);
      onLogUpdated?.(nextLog);
      return;
    }
    const res = await fetch(`/api/api4com/calls/${call.id}/script-log`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ log: nextLog })
    });
    if (!res.ok) return;
    const data = (await res.json()) as { log?: CallScriptLogEntry[] };
    if (data.log) {
      adoptLog(data.log, true);
      onLogUpdated?.(data.log);
    }
  }

  function goBack() {
    if (screen && screenCreatesContact(screen) && contactPickMode === "new") {
      setContactPickMode("pick");
      setNewContactLayer(null);
      setCaptureDraft((draft) => {
        const next = { ...draft };
        delete next.nome;
        delete next.cargo;
        delete next.telefone;
        return next;
      });
      return;
    }
    if (!flow || !canGoBack) return;
    handoffSentRef.current = false;
    setHandoffPending(false);
    scriptCompletedRef.current = false;
    setScriptCompleted(false);
    const prev = savedLogRef.current;
    const trimmed = prev.slice(0, -1);
    adoptLog(trimmed, true);
    onLogUpdated?.(trimmed);
    void syncFullLog(trimmed);
    setStepId(stepIdFromLog(trimmed, flow));
  }

  function goNext(
    next: string | null,
    action: "next" | "choice" | "capture" | "skip",
    choiceLabel?: string,
    captureNotes?: CallScriptLogEntry["capture_notes"],
    scheduledMeetingAt?: string | null,
    scheduledReturnAt?: string | null,
    contactMeta?: {
      selected_contact_id?: number;
      contact_register_mode?: "existing" | "new";
      contact_layer?: "decisor" | "outra" | "ninguem";
    }
  ) {
    if (!screen || !stepId) return;
    if (!callAlreadyAnswered()) {
      guardAdvance(() =>
        goNext(next, action, choiceLabel, captureNotes, scheduledMeetingAt, scheduledReturnAt, contactMeta)
      );
      return;
    }
    const payload: Omit<CallScriptLogEntry, "at"> = {
      step_id: stepId,
      step_title: screen.title,
      action,
      choice_label: choiceLabel ?? null,
      next_step_id: next,
      capture_notes: captureNotes,
      scheduled_meeting_at: scheduledMeetingAt ?? null,
      scheduled_return_at: scheduledReturnAt ?? null,
      selected_contact_id: contactMeta?.selected_contact_id,
      contact_register_mode: contactMeta?.contact_register_mode
    };
    if (contactMeta?.contact_layer) payload.contact_layer = contactMeta.contact_layer;
    if (action === "choice" && choiceLabel?.trim() && screen.navigation.mode === "branch") {
      const layer = branchChoiceContactLayer(screen, choiceLabel.trim());
      if (layer) payload.contact_layer = layer;
    }

    if (call.id < 0) {
      const prev = savedLogRef.current;
      const nextLog: CallScriptLogEntry[] = [...prev, { ...payload, at: new Date().toISOString() }];
      adoptLog(nextLog, true);
      onLogUpdated?.(nextLog);
      if (next && flow?.screens[next]) setStepId(next);
      else {
        maybeOpenRegistrationHandoff();
      }
      return;
    }

    const optimisticLog: CallScriptLogEntry[] = [
      ...savedLogRef.current,
      { ...payload, at: new Date().toISOString() }
    ];
    adoptLog(optimisticLog, true);
    onLogUpdated?.(optimisticLog);
    void persistLog(payload);
    if (next && flow?.screens[next]) setStepId(next);
    else {
      maybeOpenRegistrationHandoff();
    }
  }

  function restartFlow() {
    if (!flow || !callAlreadyAnswered()) return;
    handoffSentRef.current = false;
    setHandoffPending(false);
    scriptCompletedRef.current = false;
    setScriptCompleted(false);
    const restartEntry: CallScriptLogEntry = {
      at: new Date().toISOString(),
      step_id: stepId ?? flow.start,
      step_title: screen?.title ?? "Roteiro",
      action: "restart",
      next_step_id: flow.start
    };
    const nextLog = [...savedLogRef.current, restartEntry];
    adoptLog(nextLog, true);
    onLogUpdated?.(nextLog);
    void persistLog({
      step_id: restartEntry.step_id,
      step_title: restartEntry.step_title,
      action: "restart",
      next_step_id: flow.start
    });
    setStepId(flow.start);
  }

  function onBranchChoice(next: string | null, label: string) {
    if (screen?.navigation.mode === "branch" && branchChoiceScheduleMeeting(screen, label)) {
      setPendingMeeting({ next, label });
      return;
    }
    goNext(next, "choice", label);
  }

  function confirmPendingMeeting() {
    if (!pendingMeeting) return;
    if (!meetingDate.trim() || !meetingTime.trim()) {
      setMeetingInvalid(true);
      return;
    }
    setMeetingInvalid(false);
    const iso = spLocalDateTimeToIso(meetingDate, meetingTime);
    goNext(pendingMeeting.next, "choice", pendingMeeting.label, undefined, iso);
    setPendingMeeting(null);
  }

  function buildCaptureNotes(scr: ScriptScreen) {
    const notes: CallScriptLogEntry["capture_notes"] = [];
    for (const block of scr.blocks) {
      if (block.kind === "notes") {
        for (const f of block.fields) {
          const value = (captureDraft[f.key] ?? "").trim();
          if (!value) continue;
          notes.push({
            label: captureFieldRegistrationLabel(f, scriptContactLayer),
            value,
            field_key: f.key
          });
        }
      }
      if (block.kind === "contact_register") {
        for (const f of contactRegisterFields(block)) {
          const value = (captureDraft[f.key] ?? "").trim();
          if (!value) continue;
          notes.push({
            label: captureFieldRegistrationLabel(f, scriptContactLayer),
            value,
            field_key: f.key
          });
        }
      }
    }
    return notes;
  }

  function skipSequential() {
    if (!screen || !flow || !stepId || !screenAllowsSkip(screen)) return;
    const next = sequentialNext(flow, stepId);
    goNext(next, "skip");
  }

  function advanceSequential() {
    if (!screen || !flow || !stepId) return;
    const next = sequentialNext(flow, stepId);
    let meetingIso: string | null = null;
    let returnIso: string | null = null;
    if (screenRequiresScheduleInput(screen)) {
      if (!meetingDate.trim() || !meetingTime.trim()) {
        setMeetingInvalid(true);
        return;
      }
      setMeetingInvalid(false);
      const iso = spLocalDateTimeToIso(meetingDate, meetingTime);
      if (screenHasScheduleBlock(screen)) meetingIso = iso;
      if (screenHasScheduleReturnBlock(screen)) returnIso = iso;
    }
    const notes = buildCaptureNotes(screen);
    const shouldCapture =
      screenHasFillableFields(screen) && (notes.length > 0 || screenCreatesContact(screen));
    if (shouldCapture) {
      goNext(
        next,
        "capture",
        undefined,
        notes.length ? notes : undefined,
        meetingIso,
        returnIso,
        screenCreatesContact(screen)
          ? { contact_register_mode: "new", contact_layer: newContactLayer ?? undefined }
          : undefined
      );
      return;
    }
    goNext(next, "next", undefined, undefined, meetingIso, returnIso);
  }

  function captureNotesFromExistingContact(scr: ScriptScreen, contact: ScriptPickerContact) {
    const notes: NonNullable<CallScriptLogEntry["capture_notes"]> = [];
    for (const block of scr.blocks) {
      if (block.kind === "notes") {
        for (const f of block.fields) {
          const value = (captureDraft[f.key] ?? "").trim();
          if (!value) continue;
          notes.push({
            label: captureFieldRegistrationLabel(f, scriptContactLayer),
            value,
            field_key: f.key
          });
        }
      }
      if (block.kind === "contact_register") {
        const phone = contactPickerPhone(contact);
        const values: Record<string, string> = {
          nome: contact.name.trim(),
          cargo: contact.job_title?.trim() ?? "",
          telefone: phone ?? ""
        };
        for (const f of contactRegisterFields(block)) {
          const value = (values[f.key] ?? "").trim();
          if (!value) continue;
          notes.push({
            label: captureFieldRegistrationLabel(f, scriptContactLayer),
            value,
            field_key: f.key
          });
        }
      }
    }
    return notes;
  }

  function chooseExistingContact(contact: ScriptPickerContact) {
    if (!screen || !flow || !stepId) return;
    const notes = captureNotesFromExistingContact(screen, contact);
    const next = sequentialNext(flow, stepId);
    goNext(next, "capture", undefined, notes, undefined, undefined, {
      contact_register_mode: "existing",
      selected_contact_id: contact.id,
      contact_layer: contactLayerFromProfileTags(contact.profile_tags)
    });
  }

  function chooseNewContactLayer(layer: "decisor" | "outra") {
    if (!screen || !flow || !stepId) return;
    if (!(captureDraft.nome ?? "").trim()) {
      setCaptureContactNotice("Informe o nome do contato.");
      return;
    }
    setNewContactLayer(layer);
    setCaptureContactNotice(null);
    const notes = buildCaptureNotes(screen);
    const next = sequentialNext(flow, stepId);
    goNext(next, "capture", undefined, notes.length ? notes : undefined, undefined, undefined, {
      contact_register_mode: "new",
      contact_layer: layer
    });
  }

  const seqNext = screen && flow && stepId ? sequentialNext(flow, stepId) : null;
  const hasNextScreen = Boolean(seqNext && flow?.screens[seqNext]);
  const canSkipStep = Boolean(screen && screenAllowsSkip(screen));
  const contactPickerActive = Boolean(screen && screenCreatesContact(screen) && contactPickMode === "pick");
  const contactNewFormActive = Boolean(screen && screenCreatesContact(screen) && contactPickMode === "new");
  const canUseBack = canGoBack || Boolean(screen && screenCreatesContact(screen) && contactPickMode === "new");

  function renderNavRow(nextButton: ReactNode) {
    return (
      <div className={`call-script-nav-row${canSkipStep ? " call-script-nav-row--with-skip" : ""}`}>
        <button type="button" className="btn call-script-btn-back" disabled={!canUseBack} onClick={goBack}>
          <ChevronLeft size={18} aria-hidden />
          Voltar
        </button>
        {canSkipStep ? (
          <button type="button" className="btn call-script-btn-skip" onClick={skipSequential}>
            Pular
          </button>
        ) : null}
        {nextButton}
      </div>
    );
  }

  return (
    <>
      {embedded ? null : <div className="call-script-backdrop" aria-hidden />}
      <aside
        className={embedded ? "call-script-panel call-script-panel--embedded" : "call-script-panel"}
        aria-label="Script da ligação"
      >
        <header className="call-script-panel-head">
          <div>
            <h2>{callScriptStatusLabel(shownStatus)}</h2>
            <p className="call-script-panel-meta">
              {[call.client_name, call.product_name].filter(Boolean).join(" · ") || "Cliente"}
            </p>
          </div>
          <div className="call-script-panel-head-actions">
            <CallLiveControls callId={call.id} callStatus={call.status} />
            <button type="button" className="btn btn-icon-sm" onClick={onCollapse} title="Recolher script">
              <PanelRightClose size={18} aria-hidden />
            </button>
          </div>
        </header>

        <div className="call-script-panel-body">
          {showStepTitleBanner ? (
            <div className="panel call-script-step-banner">{screen!.title}</div>
          ) : (
            <CallDialContextBanner callId={call.id} compact />
          )}
          {scriptCompleted ? (
            <div>
              <p className="muted">
                Roteiro concluído. A ligação continua até você desligar; o complemento de registro abre em seguida.
              </p>
              <div className="call-script-nav-row">
                <button type="button" className="btn call-script-btn-back" disabled={!canGoBack} onClick={goBack}>
                  <ChevronLeft size={18} aria-hidden />
                  Voltar
                </button>
              </div>
            </div>
          ) : !flow || !screen ? (
            <p className="muted">
              {!scriptBody
                ? "Nenhum script de ligação ativo para este produto. Cadastre em Abordagens."
                : "Abrindo complemento de registro…"}
            </p>
          ) : screen.navigation.mode === "branch" && pendingMeeting ? (
            <div className="call-script-meeting-pick">
              <p className="muted" style={{ fontSize: "0.875rem", margin: "0 0 8px" }}>
                Opção: <strong>{pendingMeeting.label}</strong> — informe data e hora da reunião.
              </p>
              <ApproachMinimalScheduleField
                mode="meeting"
                nextDate={meetingDate}
                nextTime={meetingTime}
                onNextDateChange={setMeetingDate}
                onNextTimeChange={setMeetingTime}
                invalidSchedule={meetingInvalid}
              />
              <div className="call-script-nav-row">
                <button type="button" className="btn" onClick={() => setPendingMeeting(null)}>
                  Voltar
                </button>
                <button type="button" className="btn btn-primary call-script-btn-next" onClick={confirmPendingMeeting}>
                  Confirmar reunião
                  <ChevronRight size={18} aria-hidden />
                </button>
              </div>
            </div>
          ) : (
            <>
              {!showStepTitleBanner ? <h3 className="call-script-step-title">{screen.title}</h3> : null}
              {screen.blocks.map((block) => {
                if (block.kind === "text") {
                  const text = renderStepContent(block.content, vars);
                  if (!text.trim()) return null;
                  return (
                    <p key={block.id} className="call-script-step-content">
                      {text}
                    </p>
                  );
                }
                if (block.kind === "notes") {
                  return (
                    <div key={block.id} className="call-script-capture-fields">
                      {block.fields.map((field) => (
                        <label key={field.key} className="call-script-capture-field">
                          <span className="label">
                            {captureFieldRegistrationLabel(field, scriptContactLayer)}
                          </span>
                          {field.input === "textarea" ? (
                            <textarea
                              className="textarea"
                              rows={3}
                              placeholder={field.placeholder}
                              value={captureDraft[field.key] ?? ""}
                              onChange={(e) =>
                                setCaptureDraft((d) => ({ ...d, [field.key]: e.target.value }))
                              }
                            />
                          ) : (
                            <input
                              className="input"
                              type={field.input === "tel" ? "tel" : "text"}
                              placeholder={field.placeholder}
                              value={captureDraft[field.key] ?? ""}
                              onChange={(e) =>
                                setCaptureDraft((d) => ({ ...d, [field.key]: e.target.value }))
                              }
                            />
                          )}
                        </label>
                      ))}
                    </div>
                  );
                }
                if (block.kind === "contact_register") {
                  if (contactPickMode === "pick") {
                    return (
                      <div key={block.id} className="call-script-contact-picker">
                        <p className="call-script-contact-picker-lead">
                          Escolha um contato já cadastrado ou cadastre um novo.
                        </p>
                        {contactsLoading ? (
                          <p className="muted" style={{ fontSize: "0.875rem", margin: 0 }}>
                            Carregando contatos…
                          </p>
                        ) : clientContacts.length === 0 ? (
                          <p className="muted" style={{ fontSize: "0.875rem", margin: 0 }}>
                            Nenhum contato cadastrado neste cliente.
                          </p>
                        ) : (
                          <div className="call-script-actions call-script-contact-picker-list">
                            {clientContacts.map((contact) => {
                              const phone = contactPickerPhone(contact);
                              return (
                                <button
                                  key={contact.id}
                                  type="button"
                                  className="btn btn-primary call-script-btn-choice call-script-contact-choice"
                                  onClick={() => chooseExistingContact(contact)}
                                >
                                  <span className="call-script-contact-choice-name">{contact.name}</span>
                                  <span className="call-script-contact-choice-meta">
                                    {[
                                      contactLayerLabel(contactLayerFromProfileTags(contact.profile_tags)),
                                      contact.job_title?.trim() || null,
                                      phone ? formatPhoneDisplay(phone) : null
                                    ]
                                      .filter(Boolean)
                                      .join(" · ") || "Sem telefone"}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <button
                          type="button"
                          className="btn call-script-btn-choice call-script-contact-new"
                          onClick={() => setContactPickMode("new")}
                        >
                          Cadastrar novo contato
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div key={block.id} className="call-script-capture-fields call-script-contact-register-fields">
                      {contactRegisterFields(block).map((field) => (
                        <label key={field.key} className="call-script-capture-field">
                          <span className="label">
                            {field.key === "nome" ? "Nome *" : captureFieldRegistrationLabel(field, null)}
                          </span>
                          <input
                            className="input"
                            type={field.input === "tel" ? "tel" : "text"}
                            placeholder={field.placeholder}
                            value={captureDraft[field.key] ?? ""}
                            onChange={(e) =>
                              setCaptureDraft((d) => ({ ...d, [field.key]: e.target.value }))
                            }
                          />
                        </label>
                      ))}
                      <div className="call-script-contact-picker">
                        <p className="call-script-branch-q">Este contato é o decisor?</p>
                        <div className="call-script-actions call-script-contact-picker-list">
                          <button
                            type="button"
                            className="btn btn-primary call-script-btn-choice"
                            onClick={() => chooseNewContactLayer("decisor")}
                          >
                            Sim, é o decisor
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary call-script-btn-choice"
                            onClick={() => chooseNewContactLayer("outra")}
                          >
                            Não, é outra pessoa
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }
                if (block.kind === "schedule_meeting" || block.kind === "schedule_return") {
                  return (
                    <div key={block.id} className="call-script-meeting-pick">
                      <p className="muted" style={{ fontSize: "0.875rem", margin: "0 0 8px" }}>
                        {block.prompt?.trim() ||
                          (block.kind === "schedule_meeting"
                            ? "Agendar reunião — informe data e hora."
                            : "Agendar retorno — informe data e hora.")}
                      </p>
                      <ApproachMinimalScheduleField
                        mode={block.kind === "schedule_meeting" ? "meeting" : "return"}
                        nextDate={meetingDate}
                        nextTime={meetingTime}
                        onNextDateChange={setMeetingDate}
                        onNextTimeChange={setMeetingTime}
                        invalidSchedule={meetingInvalid}
                      />
                    </div>
                  );
                }
                return null;
              })}
              {screenHasFillableFields(screen) ? (
                <p className="muted call-script-capture-hint">
                  {contactPickerActive
                    ? "Clique no contato para usar nesta ligação. O cadastro novo só aparece se essa opção for escolhida."
                    : "Dados ficam na ligação e no complemento de registro."}
                  {contactNewFormActive ? (
                    <> Informe o nome e diga se este contato é o decisor.</>
                  ) : null}
                  {!contactPickerActive && !contactNewFormActive && screenCreatesContact(screen) ? (
                    <>
                      {" "}
                      Com nome preenchido, cria/atualiza contato no cliente
                      {isSimulation ? " (simulação — não grava.)" : "."}
                    </>
                  ) : null}
                </p>
              ) : null}
              {captureContactNotice ? (
                <p className="call-script-capture-hint" style={{ color: "var(--success, #86efac)" }}>
                  {captureContactNotice}
                </p>
              ) : null}
              {screen.navigation.mode === "branch" ? (
                <>
                  <div className="call-script-actions">
                    <p className="call-script-branch-q">{screen.navigation.question}</p>
                    {screen.navigation.choices.map((choice) => (
                      <button
                        key={choice.label}
                        type="button"
                        className="btn btn-primary call-script-btn-choice"
                        onClick={() => onBranchChoice(choice.next, choice.label)}
                      >
                        {choice.label}
                      </button>
                    ))}
                  </div>
                  <div className="call-script-nav-row">
                    <button type="button" className="btn call-script-btn-back" disabled={!canUseBack} onClick={goBack}>
                      <ChevronLeft size={18} aria-hidden />
                      Voltar
                    </button>
                  </div>
                </>
              ) : contactPickerActive || contactNewFormActive ? (
                <div className={`call-script-nav-row${canSkipStep ? " call-script-nav-row--with-skip" : ""}`}>
                  <button type="button" className="btn call-script-btn-back" disabled={!canUseBack} onClick={goBack}>
                    <ChevronLeft size={18} aria-hidden />
                    Voltar
                  </button>
                  {canSkipStep ? (
                    <button type="button" className="btn call-script-btn-skip" onClick={skipSequential}>
                      Pular
                    </button>
                  ) : null}
                </div>
              ) : hasNextScreen || screenHasFillableFields(screen) ? (
                renderNavRow(
                  <button type="button" className="btn btn-primary call-script-btn-next" onClick={() => advanceSequential()}>
                    {screenHasFillableFields(screen)
                      ? hasNextScreen
                        ? "Salvar e continuar"
                        : "Salvar e concluir"
                      : "Próximo"}
                    <ChevronRight size={18} aria-hidden />
                  </button>
                )
              ) : (
                <>
                  {handoffPending ? (
                    <p className="muted" style={{ fontSize: "0.875rem", margin: "0 0 8px" }}>
                      Abrindo complemento de registro…
                    </p>
                  ) : null}
                  {renderNavRow(
                    <button
                      type="button"
                      className="btn btn-primary call-script-btn-next"
                      disabled={handoffPending}
                      onClick={() => advanceSequential()}
                    >
                      Concluir e registrar
                      <ChevronRight size={18} aria-hidden />
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {answerPrompt === "ask" ? (
            <div className="call-script-answer-confirm">
              <p className="call-script-answer-confirm-q">Ligação foi atendida?</p>
              <div className="call-script-answer-confirm-actions">
                <button type="button" className="btn btn-primary" disabled={answerBusy} onClick={() => void confirmAnsweredYes()}>
                  Sim
                </button>
                <button type="button" className="btn" disabled={answerBusy} onClick={confirmAnsweredNo}>
                  Não
                </button>
              </div>
              {answerError ? <p className="call-script-answer-confirm-error">{answerError}</p> : null}
            </div>
          ) : null}
          {answerPrompt === "wait" ? (
            <p className="call-script-answer-wait">Aguarde a ligação ser atendida para avançar.</p>
          ) : null}
        </div>

        <footer className="call-script-panel-foot">
          <div className="call-script-panel-foot-actions">
            <button type="button" className="btn" disabled={!flow || !telephonyAnswered} onClick={restartFlow}>
              Reiniciar etapas
            </button>
            {onDeferRegistration ? (
              <button type="button" className="btn" onClick={onDeferRegistration} title="Simula fechar o roteiro e preencher o complemento depois">
                Preenchido posteriormente
              </button>
            ) : null}
            {onCloseSimulator ? (
              <button type="button" className="btn" onClick={onCloseSimulator}>
                Fechar
              </button>
            ) : null}
          </div>
          <span className="muted" style={{ fontSize: "0.75rem" }}>
            {logCount > 0 ? `${logCount} registro(s) na ligação` : "Seleções gravadas na ligação"}
          </span>
        </footer>
      </aside>
    </>
  );
}
