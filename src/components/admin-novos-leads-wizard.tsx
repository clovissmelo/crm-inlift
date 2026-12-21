"use client";

import "./lead-gen-execution.css";
import { Info, Play, Radio, Trash2 } from "lucide-react";
import {
  AdminNovosLeadsCityPicker,
  type CitySelectionPayload,
  type UfOption
} from "@/components/admin-novos-leads-city-picker";
import { LeadGenFlowField } from "@/components/lead-gen-flow-field";
import {
  LeadGenAnpPreviewModal,
  type AnpPreviewPayload
} from "@/components/lead-gen-anp-preview-modal";
import {
  LeadGenExecutionOverlay,
  type LeadGenActivityLine
} from "@/components/lead-gen-execution-overlay";
import { LeadGenOverlayLayer } from "@/components/lead-gen-overlay-layer";
import { setLeadGenOverlayCloser } from "@/lib/lead-generation/lead-gen-overlay-control";
import { mergeRunRowByRecency } from "@/lib/lead-generation/merge-run-row";
import {
  NOVOS_LEADS_PAGE_SYNC_MOTOR_MS,
  NOVOS_LEADS_PAGE_SYNC_MS,
  useNovosLeadsPageSync,
  type NovosLeadsPageSyncPayload
} from "@/hooks/use-novos-leads-page-sync";
import { isGoogleQuotaPauseMessage } from "@/lib/lead-generation/quota-messages";
import { computeRunProgressPct, runProgressDetail } from "@/lib/lead-generation/run-progress";
import { formatRunResultsSummary } from "@/lib/lead-generation/run-outcome";
import type { LeadGenCounts } from "@/lib/lead-generation/types";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type RunFilters = {
  cities: string[];
  regions?: string[];
  all_cities_in_uf: boolean;
  segment: string;
};

type RunRow = {
  id: number;
  status: string;
  phase: string;
  uf: string;
  simulation: boolean;
  progress_pct: number;
  max_stations: number;
  max_google_calls: number;
  google_calls_used: number;
  product_id: number | null;
  bdr_user_id: number | null;
  filters_json: RunFilters;
  counts_json: Record<string, number>;
  error_message: string | null;
  created_at: string;
  updated_at?: string;
  requested_by_name?: string;
};

type RunDetail = RunRow;

type QuotaPanel = {
  google_configured: boolean;
  daily_limit: number;
  used_today: number;
  available_today: number;
  per_run_limit: number;
};

const PHASE_LABEL: Record<string, string> = {
  anp_load: "Carregando fonte",
  processing: "Enriquecimento",
  finalizing: "Finalizando",
  done: "Concluído"
};

const RUN_POLL_STATUSES = new Set(["queued", "running", "paused"]);
const HISTORY_PAGE_SIZE = 5;

const TICK_BUSY_PHASE_LINE =
  "Consultando ANP / Google… (cada ciclo pode levar até ~40s na nuvem)";

function runNeedsLeadGenDrain(run: { status: string; phase: string } | null | undefined): boolean {
  if (!run) return true;
  if (run.status === "queued" || run.status === "running") return true;
  if (run.status === "paused" && run.phase === "finalizing") return true;
  return false;
}

const RUN_STATUS_LABEL: Record<string, string> = {
  queued: "Na fila",
  running: "Em execução",
  paused: "Pausada",
  completed: "Concluída",
  partial: "Parcial",
  failed: "Insucesso",
  cancelled: "Cancelada"
};

function segmentLabel(segment: string, options: Array<{ slug: string; label: string }>): string {
  return options.find((o) => o.slug === segment)?.label ?? segment;
}

function formatRunGeo(filters: RunFilters, uf: string): { line: string; title?: string } {
  if (filters.all_cities_in_uf) return { line: `Todas as cidades (${uf})` };
  const cities = filters.cities ?? [];
  const regions = filters.regions ?? [];
  if (cities.length > 0) {
    return { line: `${cities.length} cidade${cities.length === 1 ? "" : "s"}`, title: cities.join(", ") };
  }
  if (regions.length > 0) {
    return { line: `${regions.length} zona${regions.length === 1 ? "" : "s"}`, title: regions.join(", ") };
  }
  return { line: "—" };
}

function LeadGenRunProgressBar({
  run,
  compact = false
}: {
  run: {
    phase: string;
    status: string;
    progress_pct: number;
    max_stations: number;
    counts_json: Record<string, number>;
  };
  compact?: boolean;
}) {
  const pct = computeRunProgressPct(run);
  const detail = runProgressDetail(run);
  return (
    <div className={`lead-gen-progress${compact ? " lead-gen-progress--compact" : ""}`}>
      <div className="lead-gen-progress-head">
        <span className="lead-gen-progress-pct">{pct}%</span>
        <span className="lead-gen-progress-detail muted">{detail}</span>
      </div>
      <div className="lead-gen-progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="lead-gen-progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function formatRunResults(counts: Record<string, number>): string {
  return formatRunResultsSummary(counts as unknown as LeadGenCounts);
}

function showRunResultColumn(r: RunRow): boolean {
  if (["completed", "partial", "failed"].includes(r.status)) return true;
  return (r.counts_json?.processed ?? 0) > 0;
}

export function AdminNovosLeadsWizard() {
  const pathname = usePathname();
  const onNovosLeadsPage = pathname === "/admin/novos-leads" || pathname.startsWith("/admin/novos-leads/");

  const [ufOptions, setUfOptions] = useState<UfOption[]>([]);
  const [uf, setUf] = useState("");
  const [allCities, setAllCities] = useState(false);
  const [citySelection, setCitySelection] = useState<CitySelectionPayload>({ municipalities: [], commercial_zone_ids: [] });
  const [segment, setSegment] = useState("all");
  const [segmentOptions, setSegmentOptions] = useState<Array<{ slug: string; label: string }>>([]);
  const [bdrUserId, setBdrUserId] = useState<number | "">("");
  const [productId, setProductId] = useState<number | "">("");
  const [quota, setQuota] = useState<QuotaPanel | null>(null);

  const [runs, setRuns] = useState<RunRow[]>([]);
  const [activeRunId, setActiveRunId] = useState<number | null>(null);
  const [activeRun, setActiveRun] = useState<RunDetail | null>(null);
  const [resultTab, setResultTab] = useState<"created" | "existing" | "ambiguous" | "errors">("created");
  const [resultItems, setResultItems] = useState<Array<{ id: number; cnpj: string; client_id: number | null; status: string; error_message: string | null }>>([]);

  const [bdrs, setBdrs] = useState<Array<{ id: number; name: string }>>([]);
  const [products, setProducts] = useState<
    Array<{ id: number; name: string; lead_gen_segment_slug: string | null; lead_gen_flow_id: number | null }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [finalizingNow, setFinalizingNow] = useState(false);
  const [leadsRequested, setLeadsRequested] = useState(1);
  const [execOverlayOpen, setExecOverlayOpen] = useState(false);
  const [backgroundRunNotice, setBackgroundRunNotice] = useState(false);
  const [activityFeed, setActivityFeed] = useState<LeadGenActivityLine[]>([]);
  const [phaseLine, setPhaseLine] = useState<string | null>(null);
  const [tickBusy, setTickBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [lastRefreshedLabel, setLastRefreshedLabel] = useState<string | null>(null);
  const [lastPageSyncLabel, setLastPageSyncLabel] = useState<string | null>(null);
  const [pageSyncBusy, setPageSyncBusy] = useState(false);
  const [motorTab, setMotorTab] = useState<"tempo_real" | "execucoes">("execucoes");
  const [historyVisibleCount, setHistoryVisibleCount] = useState(HISTORY_PAGE_SIZE);
  const [anpPreviewOpen, setAnpPreviewOpen] = useState(false);
  const [anpPreviewLoading, setAnpPreviewLoading] = useState(false);
  const [anpPreviewData, setAnpPreviewData] = useState<AnpPreviewPayload | null>(null);
  const [anpPreviewError, setAnpPreviewError] = useState<string | null>(null);
  const [flowPreview, setFlowPreview] = useState<{
    name: string;
    initial_source: string;
    steps: Array<{ step_key: string; label: string; enabled: boolean; on_fail: string; sort_order: number }>;
  } | null>(null);

  const maxLeadsRequested = quota?.per_run_limit ?? 100;

  const visibleHistoryRuns = useMemo(
    () => runs.slice(0, Math.min(historyVisibleCount, runs.length)),
    [runs, historyVisibleCount]
  );

  const historyHiddenCount = Math.max(0, runs.length - visibleHistoryRuns.length);

  useEffect(() => {
    setHistoryVisibleCount((c) => Math.min(c, runs.length || HISTORY_PAGE_SIZE));
  }, [runs.length]);

  const listActiveRun = useMemo(() => {
    const actives = runs.filter((r) => RUN_POLL_STATUSES.has(r.status));
    if (actives.length === 0) return null;
    if (activeRunId != null) {
      const match = actives.find((r) => r.id === activeRunId);
      if (match) return match;
    }
    return actives[0];
  }, [runs, activeRunId]);

  const shownRun = useMemo(() => {
    if (starting && activeRunId == null && activeRun?.id === 0) return activeRun;
    if (activeRunId != null && activeRunId > 0) {
      const fromList = runs.find((r) => r.id === activeRunId);
      if (fromList && activeRun?.id === activeRunId) {
        return mergeRunRowByRecency(fromList, activeRun);
      }
      if (fromList) return fromList;
      if (activeRun?.id === activeRunId) return activeRun;
      if (activeRun) return { ...activeRun, id: activeRunId };
    }
    if (listActiveRun) {
      if (activeRun?.id === listActiveRun.id) {
        return mergeRunRowByRecency(listActiveRun, activeRun);
      }
      return listActiveRun;
    }
    return activeRun;
  }, [activeRunId, runs, activeRun, listActiveRun, starting]);

  const shownRunActive = shownRun != null && ["queued", "running", "paused"].includes(shownRun.status);

  function clampLeadsRequested(value: number) {
    const max = maxLeadsRequested;
    if (!Number.isFinite(value)) return 1;
    return Math.min(max, Math.max(1, Math.floor(value)));
  }

  const hasGeoSelection = allCities || citySelection.municipalities.length > 0;

  const productNameById = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);
  const bdrNameById = useMemo(() => new Map(bdrs.map((b) => [b.id, b.name])), [bdrs]);
  const selectedProduct = useMemo(
    () => (productId !== "" ? products.find((p) => p.id === productId) : undefined),
    [productId, products]
  );
  const segmentLockedByProduct = Boolean(selectedProduct?.lead_gen_segment_slug);

  const fetchNoStore = useCallback((url: string) => fetch(url, { cache: "no-store" }), []);

  const loadMeta = useCallback(async () => {
    const [uRes, pRes, rRes, geoRes, quotaRes, segRes] = await Promise.all([
      fetchNoStore("/api/users"),
      fetchNoStore("/api/products"),
      fetchNoStore("/api/admin/lead-generation/runs"),
      fetchNoStore("/api/admin/lead-generation/geo"),
      fetchNoStore("/api/admin/lead-generation/quota"),
      fetchNoStore("/api/admin/lead-generation/segments?active=1")
    ]);
    if (uRes.ok) {
      const u = (await uRes.json()) as { users: Array<{ id: number; name: string; roles: string[] }> };
      setBdrs(u.users.filter((x) => x.roles.includes("bdr")).map((x) => ({ id: x.id, name: x.name })));
    }
    if (pRes.ok) {
      const p = (await pRes.json()) as {
        products: Array<{ id: number; name: string; lead_gen_segment_slug?: string | null; lead_gen_flow_id?: number | null }>;
      };
      setProducts(
        (p.products ?? []).map((row) => ({
          id: row.id,
          name: row.name,
          lead_gen_segment_slug: row.lead_gen_segment_slug ?? null,
          lead_gen_flow_id: row.lead_gen_flow_id ?? null
        }))
      );
    }
    if (rRes.ok) {
      const r = (await rRes.json()) as { runs: RunRow[] };
      const rows = r.runs ?? [];
      setRuns(rows);
      const active = rows.find((x) => RUN_POLL_STATUSES.has(x.status));
      if (active) {
        setActiveRunId((prev) => {
          if (prev != null && rows.some((x) => x.id === prev && RUN_POLL_STATUSES.has(x.status))) {
            return prev;
          }
          return active.id;
        });
      }
    }
    if (geoRes.ok) {
      const g = (await geoRes.json()) as { ufs: UfOption[] };
      setUfOptions(g.ufs ?? []);
    }
    if (quotaRes.ok) {
      const q = (await quotaRes.json()) as QuotaPanel;
      setQuota(q);
      setLeadsRequested((prev) => Math.min(Math.max(1, prev), q.per_run_limit));
    }
    if (segRes.ok) {
      const s = (await segRes.json()) as { segments?: Array<{ slug: string; label: string }> };
      const opts = s.segments ?? [];
      setSegmentOptions(opts);
      setSegment((prev) => (opts.some((o) => o.slug === prev) ? prev : (opts[0]?.slug ?? "all")));
    }
  }, [fetchNoStore]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    setLeadGenOverlayCloser(() => {
      pollGenerationRef.current += 1;
      setExecOverlayOpen(false);
      setAnpPreviewOpen(false);
    });
    return () => setLeadGenOverlayCloser(null);
  }, []);

  const applyPageSyncPayload = useCallback((payload: NovosLeadsPageSyncPayload) => {
    const rows = (payload.runs ?? []) as RunRow[];
    setRuns(rows);
    if (payload.quota) setQuota(payload.quota as QuotaPanel);
    try {
      setLastPageSyncLabel(
        new Date(payload.server_time).toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit"
        })
      );
    } catch {
      setLastPageSyncLabel(null);
    }
    const watch = payload.watch;
    if (watch?.run) {
      const run = watch.run as RunDetail;
      setActiveRun((prev) => mergeRunRowByRecency(prev, run));
      setRuns((prev) => prev.map((row) => (row.id === run.id ? mergeRunRowByRecency(row, run) : row)));
      if (watch.activity) setActivityFeed(watch.activity as LeadGenActivityLine[]);
      if (watch.phase_line !== undefined) setPhaseLine(watch.phase_line);
    }
    const active = rows.find((x) => RUN_POLL_STATUSES.has(x.status));
    if (active) {
      setActiveRunId((prev) => {
        if (prev != null && rows.some((x) => x.id === prev && RUN_POLL_STATUSES.has(x.status))) {
          return prev;
        }
        return active.id;
      });
    }
  }, []);

  const pageSyncWatchRunId = useMemo(() => {
    if (execOverlayOpen && activeRunId != null && activeRunId > 0) return activeRunId;
    if (backgroundRunNotice && activeRunId != null && activeRunId > 0) return activeRunId;
    if (listActiveRun) return listActiveRun.id;
    return null;
  }, [execOverlayOpen, backgroundRunNotice, activeRunId, listActiveRun]);

  const pageSyncWithFeed = execOverlayOpen || backgroundRunNotice;

  const pageSyncAdvanceMotor = useMemo(() => {
    const id = pageSyncWatchRunId;
    if (id == null || id <= 0) return false;
    const fromList = runs.find((r) => r.id === id);
    const status = fromList?.status ?? (activeRun?.id === id ? activeRun.status : null);
    return status != null && RUN_POLL_STATUSES.has(status);
  }, [pageSyncWatchRunId, runs, activeRun?.id, activeRun?.status]);

  const pullPageSyncNow = useCallback(
    async (opts?: { motor?: boolean; watchId?: number; feed?: boolean }) => {
      setPageSyncBusy(true);
      try {
        const watchId = opts?.watchId ?? pageSyncWatchRunId;
        const params = new URLSearchParams();
        if (watchId != null && watchId > 0) params.set("watch", String(watchId));
        const feed = opts?.feed ?? pageSyncWithFeed;
        if (feed) params.set("feed", "1");
        const motor = opts?.motor ?? pageSyncAdvanceMotor;
        if (motor) params.set("motor", "1");
        params.set("t", String(Date.now()));
        const res = await fetch(`/api/admin/lead-generation/page-sync?${params}`, { cache: "no-store" });
        if (res.ok) applyPageSyncPayload((await res.json()) as NovosLeadsPageSyncPayload);
      } finally {
        setPageSyncBusy(false);
      }
    },
    [applyPageSyncPayload, pageSyncWatchRunId, pageSyncWithFeed, pageSyncAdvanceMotor]
  );

  useNovosLeadsPageSync({
    enabled: onNovosLeadsPage,
    watchRunId: pageSyncWatchRunId,
    withFeed: pageSyncWithFeed,
    advanceMotor: pageSyncAdvanceMotor,
    intervalMs: pageSyncAdvanceMotor ? NOVOS_LEADS_PAGE_SYNC_MOTOR_MS : NOVOS_LEADS_PAGE_SYNC_MS,
    onPayload: applyPageSyncPayload
  });

  useEffect(() => {
    if (selectedProduct?.lead_gen_segment_slug) {
      setSegment(selectedProduct.lead_gen_segment_slug);
    }
  }, [productId, selectedProduct?.lead_gen_segment_slug]);

  useEffect(() => {
    void (async () => {
      const flowQuery =
        selectedProduct?.lead_gen_flow_id != null
          ? `flow_id=${selectedProduct.lead_gen_flow_id}`
          : `segment=${encodeURIComponent(segment)}`;
      const res = await fetch(`/api/admin/lead-generation/flows?${flowQuery}`);
      if (!res.ok) {
        setFlowPreview(null);
        return;
      }
      const data = (await res.json()) as {
        snapshot?: {
          name: string;
          initial_source: string;
          steps: Array<{ step_key: string; label: string; enabled: boolean; on_fail: string; sort_order: number }>;
        };
      };
      const snap = data.snapshot;
      if (!snap) {
        setFlowPreview(null);
        return;
      }
      setFlowPreview({
        name: snap.name,
        initial_source: snap.initial_source,
        steps: [...snap.steps].sort((a, b) => a.sort_order - b.sort_order).filter((s) => s.enabled)
      });
    })();
  }, [segment, selectedProduct?.lead_gen_flow_id]);

  const pollGenerationRef = useRef(0);

  const applyRunRow = useCallback((run: RunDetail) => {
    setActiveRun((prev) => mergeRunRowByRecency(prev, run));
    setRuns((prev) => {
      const existing = prev.find((row) => row.id === run.id);
      if (existing) {
        return prev.map((row) => (row.id === run.id ? mergeRunRowByRecency(row, run) : row));
      }
      return [run, ...prev];
    });
  }, []);

  const fetchRunDetail = useCallback(
    async (id: number, tab?: typeof resultTab, opts?: { feed?: boolean }) => {
      const params = new URLSearchParams();
      if (tab) params.set("tab", tab);
      if (opts?.feed) params.set("feed", "1");
      const q = params.toString() ? `?${params.toString()}` : "";
      const res = await fetch(`/api/admin/lead-generation/runs/${id}${q}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        run: RunDetail;
        items?: typeof resultItems;
        activity?: LeadGenActivityLine[];
        phase_line?: string | null;
      };
      applyRunRow(data.run);
      if (data.items) setResultItems(data.items as typeof resultItems);
      if (opts?.feed) {
        if (data.activity) setActivityFeed(data.activity);
        if (data.phase_line !== undefined) setPhaseLine(data.phase_line);
      }
    },
    [applyRunRow]
  );

  function openRunDetailOverlay(runId: number) {
    setActiveRunId(runId);
    setExecOverlayOpen(true);
    setBackgroundRunNotice(false);
    void fetchRunDetail(runId, resultTab, { feed: true });
  }

  const runsRef = useRef(runs);
  runsRef.current = runs;
  const activeRunRef = useRef(activeRun);
  activeRunRef.current = activeRun;

  const applyPollPayload = useCallback(
    (
      data: {
        run: RunDetail;
        activity?: LeadGenActivityLine[];
        phase_line?: string | null;
      },
      withFeed: boolean,
      pollGeneration: number
    ) => {
      if (pollGeneration !== pollGenerationRef.current) return;
      applyRunRow(data.run);
      if (!withFeed) return;
      if (data.activity !== undefined) setActivityFeed(data.activity);
      if (data.phase_line !== undefined) setPhaseLine(data.phase_line);
    },
    [applyRunRow]
  );

  const refreshRunProgress = useCallback(
    async (id: number, withFeed = false, pollGeneration = pollGenerationRef.current) => {
      if (id <= 0 || pollGeneration !== pollGenerationRef.current) return;
      const q = withFeed ? "?feed=1&refresh=1" : "?refresh=1";
      const res = await fetch(`/api/admin/lead-generation/runs/${id}${q}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        run: RunDetail;
        activity?: LeadGenActivityLine[];
        phase_line?: string | null;
      };
      applyPollPayload(data, withFeed, pollGeneration);
    },
    [applyPollPayload]
  );

  const pollRunProgress = useCallback(
    async (id: number, withFeed = false, pollGeneration = pollGenerationRef.current) => {
      if (id <= 0) return;
      if (pollGeneration !== pollGenerationRef.current) return;
      const snap =
        activeRunRef.current?.id === id
          ? activeRunRef.current
          : runsRef.current.find((r) => r.id === id);

      if (!runNeedsLeadGenDrain(snap)) {
        await refreshRunProgress(id, withFeed, pollGeneration);
        return;
      }

      setTickBusy(true);
      try {
        const q = withFeed ? "?feed=1" : "";
        const res = await fetch(`/api/admin/lead-generation/runs/${id}/tick${q}`, {
          method: "POST",
          cache: "no-store"
        });
        if (!res.ok) {
          await refreshRunProgress(id, withFeed, pollGeneration);
          return;
        }
        const data = (await res.json()) as {
          run: RunDetail;
          activity?: LeadGenActivityLine[];
          phase_line?: string | null;
        };
        applyPollPayload(data, withFeed, pollGeneration);
      } finally {
        setTickBusy(false);
      }
    },
    [applyPollPayload, refreshRunProgress]
  );

  const tickActiveRun = useCallback(
    async (id: number, withFeed = false) => {
      await pollRunProgress(id, withFeed);
    },
    [pollRunProgress]
  );

  function closeExecOverlay() {
    setExecOverlayOpen(false);
    if (shownRunActive) setBackgroundRunNotice(true);
  }

  function openExecOverlay() {
    setExecOverlayOpen(true);
    setBackgroundRunNotice(false);
    if (shownRun?.id) void pullPageSyncNow({ motor: true, watchId: shownRun.id, feed: true });
  }

  useEffect(() => {
    if (listActiveRun && activeRunId !== listActiveRun.id) {
      setActiveRunId(listActiveRun.id);
    }
  }, [listActiveRun, activeRunId]);

  const prevRunStatusRef = useRef<string | null>(null);

  useEffect(() => {
    if (!shownRun) return;
    const terminal = ["completed", "partial", "failed", "cancelled"].includes(shownRun.status);
    const wasActive =
      prevRunStatusRef.current != null && RUN_POLL_STATUSES.has(prevRunStatusRef.current);
    if (terminal && wasActive && !execOverlayOpen) {
      setBackgroundRunNotice(true);
    }
    prevRunStatusRef.current = shownRun.status;
  }, [shownRun, shownRun?.status, execOverlayOpen]);

  function leadGenSelectionPayload() {
    return {
      uf,
      municipalities: citySelection.municipalities,
      commercial_zone_ids: citySelection.commercial_zone_ids,
      all_cities_in_uf: allCities,
      segment,
      bdr_user_id: bdrUserId === "" ? null : bdrUserId,
      product_id: productId === "" ? null : productId,
      max_stations: clampLeadsRequested(leadsRequested)
    };
  }

  function validateBeforeLeadGen() {
    if (!uf || uf.length !== 2) {
      setError("Selecione uma UF.");
      return false;
    }
    if (!allCities && !hasGeoSelection) {
      setError("Selecione cidades, marque zonas (IBGE) ou marque todas da UF.");
      return false;
    }
    return true;
  }

  async function openAnpPreviewModal(maxStationsOverride?: number) {
    if (!validateBeforeLeadGen()) return;
    const meta = clampLeadsRequested(maxStationsOverride ?? leadsRequested);
    if (maxStationsOverride != null) setLeadsRequested(meta);
    setError(null);
    setAnpPreviewOpen(true);
    setAnpPreviewLoading(true);
    setAnpPreviewData(null);
    setAnpPreviewError(null);
    try {
      const res = await fetch("/api/admin/lead-generation/anp-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...leadGenSelectionPayload(), max_stations: meta })
      });
      const raw = await res.text();
      let data: (AnpPreviewPayload & { error?: string; message?: string }) | null = null;
      try {
        data = raw ? (JSON.parse(raw) as AnpPreviewPayload & { error?: string; message?: string }) : null;
      } catch {
        data = null;
      }
      if (!res.ok) {
        if (res.status === 504 || /an error occurred/i.test(raw)) {
          setAnpPreviewError(
            "A prévia ANP excedeu o tempo limite (muitas cidades). Reduza a seleção ou use Admin → ANP → Testar conexão."
          );
          return;
        }
        setAnpPreviewError(data?.error ?? data?.message ?? `Falha na prévia ANP (HTTP ${res.status}).`);
        return;
      }
      if (!data) {
        setAnpPreviewError("Resposta inválida da prévia ANP. Use Admin → ANP → Testar conexão.");
        return;
      }
      setAnpPreviewData(data);
    } catch (e) {
      const detail = e instanceof Error && e.message.trim() ? e.message.trim() : null;
      setAnpPreviewError(
        detail
          ? `Falha ao consultar a ANP. ${detail} Use Admin → ANP → Testar conexão.`
          : "Falha ao consultar a ANP. Use Admin → ANP → Testar conexão para diagnosticar."
      );
    } finally {
      setAnpPreviewLoading(false);
    }
  }

  async function startRun() {
    if (!validateBeforeLeadGen()) return;
    const meta = clampLeadsRequested(leadsRequested);
    if (
      anpPreviewData &&
      anpPreviewData.supported !== false &&
      (anpPreviewData.new_estimated ?? 0) < meta
    ) {
      setError("Volume estimado abaixo da meta. Ajuste cidades ou a meta antes de iniciar.");
      setAnpPreviewOpen(true);
      return;
    }
    if (productId !== "" && citySelection.municipalities.length > 0) {
      const indRes = await fetch("/api/admin/lead-generation/geo/indicators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: productId,
          ibge_codes: citySelection.municipalities.map((m) => m.ibge_code)
        })
      });
      if (indRes.ok) {
        const indData = (await indRes.json()) as {
          indicators?: Record<string, { status: string; last_at: string }>;
        };
        const prior = citySelection.municipalities.filter((m) => {
          const i = indData.indicators?.[String(m.ibge_code)];
          return i && (i.status === "completed" || i.status === "partial" || i.status === "failed");
        });
        if (prior.length > 0) {
          const lines = prior.slice(0, 8).map((m) => {
            const i = indData.indicators![String(m.ibge_code)]!;
            const d = new Date(i.last_at).toLocaleDateString("pt-BR");
            return `· ${m.name} (${i.status}, ${d})`;
          });
          const more = prior.length > 8 ? `\n… e mais ${prior.length - 8} cidade(s).` : "";
          const ok = window.confirm(
            `Algumas cidades já tiveram geração para este produto:\n${lines.join("\n")}${more}\n\nClientes já cadastrados não serão alterados. Deseja continuar?`
          );
          if (!ok) return;
        }
      }
    }
    setError(null);
    setMotorTab("tempo_real");
    setExecOverlayOpen(true);
    setBackgroundRunNotice(false);
    setActivityFeed([]);
    setPhaseLine("Criando execução…");
    setActiveRun({
      id: 0,
      status: "queued",
      phase: "anp_load",
      uf,
      simulation: false,
      progress_pct: 1,
      max_stations: clampLeadsRequested(leadsRequested),
      max_google_calls: 0,
      google_calls_used: 0,
      product_id: productId === "" ? null : productId,
      bdr_user_id: bdrUserId === "" ? null : bdrUserId,
      filters_json: {
        cities: citySelection.municipalities.map((m) => m.name),
        all_cities_in_uf: allCities,
        segment
      },
      counts_json: {
        cities_total: Math.max(
          1,
          allCities
            ? (anpPreviewData?.cities_total ?? anpPreviewData?.cities?.length ?? 0)
            : citySelection.municipalities.length,
          citySelection.municipalities.length
        ),
        cities_loaded: 0
      },
      error_message: null,
      created_at: new Date().toISOString()
    });
    setStarting(true);
    setAnpPreviewOpen(false);
    const res = await fetch("/api/admin/lead-generation/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(leadGenSelectionPayload())
    });
    const data = (await res.json()) as { id?: number; error?: string; run?: RunDetail };
    setStarting(false);
    if (!res.ok) {
      setError(data.error ?? "Falha ao iniciar");
      setExecOverlayOpen(false);
      setActiveRun(null);
      setPhaseLine(null);
      return;
    }
    if (data.id) {
      const newId = data.id;
      setActiveRunId(newId);
      if (data.run) {
        applyRunRow(data.run);
        setRuns((prev) => {
          const rest = prev.filter((r) => r.id !== newId);
          return [{ ...data.run! }, ...rest];
        });
      } else {
        setActiveRun((prev) => (prev ? { ...prev, id: newId } : null));
      }
      setPhaseLine(null);
      void loadMeta();
      void pullPageSyncNow({ motor: true, watchId: newId, feed: true });
    }
  }

  async function cancelRun(runId = activeRunId ?? listActiveRun?.id) {
    if (!runId) return;
    pollGenerationRef.current += 1;
    setCancelling(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/lead-generation/runs/${runId}/cancel`, {
        method: "POST",
        cache: "no-store"
      });
      let data: { error?: string; run?: RunDetail } = {};
      try {
        data = (await res.json()) as typeof data;
      } catch {
        setError("Resposta inválida ao cancelar. Tente atualizar a página.");
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Não foi possível cancelar");
        return;
      }
      if (data.run) {
        applyRunRow(data.run);
      } else {
        const base = activeRun?.id === runId ? activeRun : runs.find((r) => r.id === runId);
        if (base) {
          applyRunRow({
            ...base,
            status: "cancelled",
            phase: "done",
            progress_pct: 100,
            error_message: null
          });
        } else {
          await fetchRunDetail(runId);
        }
      }
      setExecOverlayOpen(false);
      setBackgroundRunNotice(false);
      setPhaseLine(null);
      setActivityFeed([]);
      void loadMeta();
    } finally {
      setCancelling(false);
    }
  }

  async function resumeRun(runId = activeRunId) {
    if (!runId) return;
    await fetch(`/api/admin/lead-generation/runs/${runId}/resume`, { method: "POST" });
    void tickActiveRun(runId);
  }

  async function finalizeRunNow(runId = activeRunId ?? listActiveRun?.id) {
    if (!runId) return;
    setFinalizingNow(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/lead-generation/runs/${runId}/finalize-now`, {
        method: "POST",
        cache: "no-store"
      });
      let data: { error?: string; run?: RunDetail } = {};
      try {
        data = (await res.json()) as typeof data;
      } catch {
        setError("Resposta inválida ao finalizar. Tente atualizar a página.");
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Não foi possível finalizar agora");
        return;
      }
      if (data.run) {
        applyRunRow(data.run);
      } else {
        await fetchRunDetail(runId);
      }
      setBackgroundRunNotice(false);
      void loadMeta();
      void pullPageSyncNow({ motor: false, watchId: runId, feed: true });
    } finally {
      setFinalizingNow(false);
    }
  }

  const manualRefreshRun = useCallback(
    async (runId: number) => {
      setRefreshBusy(true);
      try {
        await refreshRunProgress(runId, true);
        setLastRefreshedLabel(
          new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        );
      } finally {
        setRefreshBusy(false);
      }
    },
    [refreshRunProgress]
  );

  const forceTickRun = useCallback(
    (runId: number) => {
      void pollRunProgress(runId, true);
    },
    [pollRunProgress]
  );

  async function deleteHistoryRun(r: RunRow) {
    const when = new Date(r.created_at).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
    const ok = window.confirm(
      `Excluir do histórico a execução de ${r.uf} em ${when}?\n\nSerão removidos os dados desta execução na fila ANP. Clientes já cadastrados no CRM não são apagados.`
    );
    if (!ok) return;
    setError(null);
    const res = await fetch(`/api/admin/lead-generation/runs/${r.id}`, { method: "DELETE" });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Não foi possível excluir");
      return;
    }
    if (activeRunId === r.id) {
      setActiveRunId(null);
      setActiveRun(null);
    }
    void loadMeta();
  }

  const counts = shownRun?.counts_json ?? {};

  const showBackgroundBanner =
    shownRun != null && !execOverlayOpen && (backgroundRunNotice || shownRunActive);

  return (
    <div>
      {error ? <div className="alert alert-error">{error}</div> : null}

      {showBackgroundBanner && shownRun ? (
        <div className="lead-gen-bg-banner" role="status">
          <div>
            {shownRunActive ? (
              <>
                Geração em andamento em <strong>segundo plano</strong> ({computeRunProgressPct(shownRun)}% —{" "}
                {runProgressDetail(shownRun)}).
              </>
            ) : (
              <>
                Geração finalizada ({RUN_STATUS_LABEL[shownRun.status] ?? shownRun.status}).{" "}
                {formatRunResults(counts)}
              </>
            )}
          </div>
          <div className="lead-gen-bg-banner-actions">
            <button type="button" className="btn btn-sm btn-primary" onClick={openExecOverlay}>
              {shownRunActive ? "Ver progresso" : "Ver detalhes"}
            </button>
            {!shownRunActive ? (
              <button type="button" className="btn btn-sm" onClick={() => setBackgroundRunNotice(false)}>
                Dispensar
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {anpPreviewOpen || execOverlayOpen ? (
        <LeadGenOverlayLayer>
          {anpPreviewOpen ? (
            <LeadGenAnpPreviewModal
              open
              loading={anpPreviewLoading}
              data={anpPreviewData}
              error={anpPreviewError}
              leadsRequested={leadsRequested}
              onClose={() => setAnpPreviewOpen(false)}
              onConfirmStart={() => void startRun()}
              onAdjustMetaToEstimated={(estimated) => void openAnpPreviewModal(estimated)}
              starting={starting}
            />
          ) : null}

          {shownRun && execOverlayOpen ? (
            <LeadGenExecutionOverlay
              open
              run={shownRun}
              phaseLine={
                tickBusy && runNeedsLeadGenDrain(shownRun) ? TICK_BUSY_PHASE_LINE : phaseLine
              }
              activity={activityFeed}
              cancelling={cancelling}
              finalizingNow={finalizingNow}
              onClose={closeExecOverlay}
              onCancel={() => {
                if (shownRun.id > 0) void cancelRun(shownRun.id);
                else {
                  setExecOverlayOpen(false);
                  setActiveRun(null);
                  setStarting(false);
                }
              }}
              onResume={shownRun.status === "paused" ? () => void resumeRun(shownRun.id) : undefined}
              onFinalizeNow={
                shownRun.status === "paused" && isGoogleQuotaPauseMessage(shownRun.error_message)
                  ? () => void finalizeRunNow(shownRun.id)
                  : undefined
              }
              onRefresh={() => void manualRefreshRun(shownRun.id)}
              onForceTick={() => forceTickRun(shownRun.id)}
              refreshBusy={refreshBusy}
              tickBusy={tickBusy}
              lastRefreshedLabel={lastRefreshedLabel}
            />
          ) : null}
        </LeadGenOverlayLayer>
      ) : null}

      <div className="panel">
        <h3 className="panel-title">Parâmetros</h3>
        {quota ? (
          <div className="lead-gen-quota-panel">
            <div className="lead-gen-quota-stat">
              <strong>{quota.available_today}</strong>
              <span>Consultas disponíveis hoje</span>
            </div>
            <div className="lead-gen-quota-stat">
              <strong>{quota.used_today}</strong>
              <span>Usadas hoje</span>
            </div>
            <div className="lead-gen-quota-stat">
              <strong>{quota.daily_limit}</strong>
              <span>Limite diário (Admin)</span>
            </div>
            <div className="lead-gen-quota-stat">
              <strong>{quota.per_run_limit}</strong>
              <span>Máx. por execução (Admin)</span>
            </div>
          </div>
        ) : (
          <p className="muted">Carregando limites…</p>
        )}
        {!quota?.google_configured ? (
          <p className="muted" style={{ marginTop: 0 }}>
            Chave Google Places não configurada: a execução usará só ANP e cadastro, sem enriquecimento Google.
          </p>
        ) : null}

        <div className="lead-gen-params-grid">
          <div className="field">
            <label className="label" htmlFor="lead-segment">
              Segmento
            </label>
            <select
              id="lead-segment"
              className="input"
              value={segment}
              disabled={segmentLockedByProduct}
              title={segmentLockedByProduct ? "Definido no cadastro do produto" : undefined}
              onChange={(e) => setSegment(e.target.value)}
            >
              {segmentOptions.map((o) => (
                <option key={o.slug} value={o.slug}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label">Produto (opcional)</label>
            <select
              className="input"
              value={productId}
              onChange={(e) => {
                e.stopPropagation();
                setProductId(e.target.value ? Number(e.target.value) : "");
              }}
            >
              <option value="">—</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label">BDR responsável</label>
            <select
              className="input"
              value={bdrUserId}
              onChange={(e) => setBdrUserId(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">Sem responsável</option>
              {bdrs.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          {productId !== "" && flowPreview ? (
            <div className="lead-gen-params-flow">
              <LeadGenFlowField preview={flowPreview} />
            </div>
          ) : null}
        </div>

        <div className="lead-gen-form-section lead-gen-params-region">
          <span className="label">Região</span>
          <AdminNovosLeadsCityPicker
            uf={uf}
            ufOptions={ufOptions}
            onUfChange={setUf}
            allCities={allCities}
            onAllCitiesChange={setAllCities}
            onSelectionChange={setCitySelection}
            productId={productId}
          />
        </div>

        <div className="lead-gen-form-row lead-gen-form-row--start lead-gen-form-row--qty-only">
          <div className="field lead-gen-qty-field">
            <span className="label" id="lead-gen-qty-label">
              Novos leads a solicitar
            </span>
            <div className="qty-stepper" role="group" aria-labelledby="lead-gen-qty-label">
              <button
                type="button"
                className="qty-stepper-btn"
                aria-label="Diminuir quantidade"
                disabled={starting || leadsRequested <= 1}
                onClick={() => setLeadsRequested((n) => clampLeadsRequested(n - 1))}
              >
                −
              </button>
              <input
                className="input qty-stepper-input"
                type="number"
                min={1}
                max={maxLeadsRequested}
                value={leadsRequested}
                disabled={starting}
                onChange={(e) => setLeadsRequested(clampLeadsRequested(Number(e.target.value)))}
              />
              <button
                type="button"
                className="qty-stepper-btn"
                aria-label="Aumentar quantidade"
                disabled={starting || leadsRequested >= maxLeadsRequested}
                onClick={() => setLeadsRequested((n) => clampLeadsRequested(n + 1))}
              >
                +
              </button>
            </div>
            <span className="muted lead-gen-qty-hint">Máx. {maxLeadsRequested} por execução</span>
          </div>
          <p className="lead-gen-run-note muted" role="note">
            CNPJs já no CRM ou cadastros inválidos são ignorados na geração.
          </p>
        </div>
      </div>

      <div className="motor-screen-toolbar">
        <div className="motor-screen-toolbar__tabs">
          <button
            type="button"
            className={motorTab === "tempo_real" ? "btn motor-screen-tab-active" : "btn"}
            onClick={() => setMotorTab("tempo_real")}
          >
            <Radio size={16} aria-hidden />
            Em tempo real
          </button>
          <button
            type="button"
            className={motorTab === "execucoes" ? "btn motor-screen-tab-active" : "btn"}
            onClick={() => setMotorTab("execucoes")}
          >
            Execuções
          </button>
        </div>
        <div className="motor-screen-toolbar__actions">
          {shownRunActive && shownRun ? (
            <button
              className="btn lead-gen-cancel-exec-btn"
              type="button"
              disabled={cancelling}
              onClick={() => void cancelRun(shownRun.id)}
            >
              {cancelling ? "Cancelando…" : "Cancelar execução"}
            </button>
          ) : null}
          <button
            className="btn btn-brand motor-screen-primary-btn"
            type="button"
            disabled={starting || shownRunActive || anpPreviewLoading}
            onClick={() => void openAnpPreviewModal()}
          >
            {anpPreviewLoading ? (
              "Consultando ANP…"
            ) : (
              <>
                <Play size={18} aria-hidden />
                {starting ? "Iniciando…" : "Criação de leads"}
              </>
            )}
          </button>
        </div>
      </div>

      {motorTab === "tempo_real" ? (
        <div className="panel">
          {shownRun ? (
            <>
              <p style={{ marginTop: 0 }}>
                Execução #{shownRun.id} ·{" "}
                <span className={`lead-gen-status lead-gen-status--${shownRun.status}`}>
                  {RUN_STATUS_LABEL[shownRun.status] ?? shownRun.status}
                </span>
                {shownRunActive ? (
                  <span className="muted"> · {PHASE_LABEL[shownRun.phase] ?? shownRun.phase}</span>
                ) : null}
              </p>
              {shownRunActive || showRunResultColumn(shownRun) ? (
                <LeadGenRunProgressBar run={shownRun} compact={false} />
              ) : null}
              <p className="muted" style={{ marginBottom: "0.75rem" }}>
                {shownRunActive
                  ? formatRunResults(counts)
                  : formatRunResults(shownRun.counts_json ?? {})}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                <button type="button" className="btn btn-primary" onClick={openExecOverlay}>
                  {shownRunActive ? "Ver progresso ao vivo" : "Ver detalhes da execução"}
                </button>
                {shownRunActive && shownRun.status === "paused" ? (
                  <button type="button" className="btn" onClick={() => void resumeRun(shownRun.id)}>
                    Retomar
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Nenhuma geração em andamento. Ajuste os parâmetros acima e use <strong>Criação de leads</strong>.
            </p>
          )}
        </div>
      ) : null}

      {motorTab === "execucoes" ? (
      <div className="panel">
        <div className="lead-gen-history-head">
          <h3 className="panel-title">Execuções</h3>
          <div className="lead-gen-history-sync">
            {lastPageSyncLabel ? (
              <span className="muted lead-gen-history-sync-time">Atualizado às {lastPageSyncLabel}</span>
            ) : (
              <span className="muted lead-gen-history-sync-time">Sincronizando…</span>
            )}
            <button
              type="button"
              className="btn btn-sm"
              disabled={pageSyncBusy}
              onClick={() => void pullPageSyncNow()}
            >
              {pageSyncBusy ? "Atualizando…" : "Atualizar agora"}
            </button>
          </div>
        </div>
        {runs.length === 0 ? (
          <p className="muted">Nenhuma execução ainda.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table lead-gen-history-table">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Parâmetros</th>
                  <th>Resultado</th>
                  <th>Status</th>
                  <th>Solicitante</th>
                  <th className="lead-gen-history-actions-head" aria-label="Ações" />
                </tr>
              </thead>
              <tbody>
                {visibleHistoryRuns.map((r) => {
                  const filters = r.filters_json ?? {
                    cities: [],
                    all_cities_in_uf: false,
                    segment: "all"
                  };
                  const geo = formatRunGeo(filters, r.uf);
                  const active = ["queued", "running", "paused"].includes(r.status);
                  const bdrName = r.bdr_user_id ? bdrNameById.get(r.bdr_user_id) : null;
                  const productName = r.product_id ? productNameById.get(r.product_id) : null;
                  const isSelected = execOverlayOpen && activeRunId === r.id;
                  return (
                    <tr key={r.id} className={isSelected ? "is-selected" : undefined}>
                      <td className="lead-gen-history-when">
                        {new Date(r.created_at).toLocaleString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit"
                        })}
                      </td>
                      <td className="lead-gen-history-params">
                        <span className="lead-gen-history-line">
                          <strong>{r.uf}</strong> ·{" "}
                          {geo.title ? (
                            <span className="lead-gen-history-geo-hint" title={geo.title}>
                              {geo.line}
                            </span>
                          ) : (
                            geo.line
                          )}
                        </span>
                        <span className="lead-gen-history-sub muted">
                          {segmentLabel(filters.segment, segmentOptions)}
                        </span>
                        <span className="lead-gen-history-sub muted">
                          Solicitados: {r.max_stations} novo{r.max_stations === 1 ? "" : "s"}
                          {r.simulation
                            ? " · sem Google"
                            : ` · Google ${r.counts_json?.created ?? 0}/${r.max_google_calls} sucesso${r.max_google_calls === 1 ? "" : "s"}${
                                (r.counts_json?.google_api_attempts ?? 0) > 0
                                  ? ` · ${r.counts_json.google_api_attempts} consulta${r.counts_json.google_api_attempts === 1 ? "" : "s"}`
                                  : ""
                              }`}
                        </span>
                        {bdrName || productName ? (
                          <span className="lead-gen-history-sub muted">
                            {bdrName ? `BDR: ${bdrName}` : null}
                            {bdrName && productName ? " · " : null}
                            {productName ? `Produto: ${productName}` : null}
                          </span>
                        ) : null}
                      </td>
                      <td className="lead-gen-history-result">
                        <div className="lead-gen-history-result-row">
                          <span>
                            {showRunResultColumn(r) ? (
                              formatRunResults(r.counts_json ?? {})
                            ) : active ? (
                              <LeadGenRunProgressBar run={r} compact />
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </span>
                          {showRunResultColumn(r) || active ? (
                            <button
                              type="button"
                              className={`btn btn-icon-sm lead-gen-history-info${isSelected ? " is-active" : ""}`}
                              title="Detalhes da execução"
                              aria-label="Detalhes da execução"
                              onClick={() => openRunDetailOverlay(r.id)}
                            >
                              <Info size={15} aria-hidden />
                            </button>
                          ) : null}
                        </div>
                        {(r.counts_json?.items_total ?? 0) > 0 ? (
                          <span className="lead-gen-history-sub muted">{r.counts_json.items_total} itens ANP</span>
                        ) : null}
                      </td>
                      <td>
                        <span
                          className={`lead-gen-status lead-gen-status--${r.status}`}
                          title={active ? PHASE_LABEL[r.phase] ?? r.phase : undefined}
                        >
                          {RUN_STATUS_LABEL[r.status] ?? r.status}
                        </span>
                        {active ? (
                          <span className="lead-gen-history-sub muted">
                            {computeRunProgressPct(r)}% · {runProgressDetail(r)}
                          </span>
                        ) : null}
                      </td>
                      <td className="muted">{r.requested_by_name ?? "—"}</td>
                      <td className="lead-gen-history-actions">
                        {active ? (
                          <div className="lead-gen-history-active-actions">
                            {r.status === "paused" ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => {
                                  setActiveRunId(r.id);
                                  void resumeRun(r.id);
                                }}
                              >
                                Retomar
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setActiveRunId(r.id);
                                void cancelRun(r.id);
                              }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-icon-sm lead-gen-history-delete"
                            title="Excluir do histórico"
                            aria-label="Excluir do histórico"
                            onClick={() => void deleteHistoryRun(r)}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {runs.length > 0 && historyHiddenCount > 0 ? (
          <div className="lead-gen-history-more">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                setHistoryVisibleCount((c) => Math.min(c + HISTORY_PAGE_SIZE, runs.length))
              }
            >
              Ver mais {Math.min(HISTORY_PAGE_SIZE, historyHiddenCount)}
            </button>
            <span className="muted lead-gen-history-more-hint">
              Mostrando {visibleHistoryRuns.length} de {runs.length}
            </span>
          </div>
        ) : null}
      </div>
      ) : null}
    </div>
  );
}
