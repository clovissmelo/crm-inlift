"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DashboardStatsPayload } from "@/lib/dashboard-stats-types";
import { ArrowUpRight, Calendar, Forward, Target, UserCheck } from "lucide-react";
import { FilterBar, FilterBarButton, FilterSelect } from "@/components/filter-bar";
import { WhatsAppShareModal } from "@/components/whatsapp-share-modal";
import { buildDashboardWhatsAppMessage } from "@/lib/dashboard-whatsapp-message";
import { LeadQualificationIcon } from "@/components/lead-qualification-picker";
import { LEAD_QUALIFICATION_LABELS, LEAD_QUALIFICATION_ORDER } from "@/lib/lead-qualification";
import { DashboardAnalytics } from "@/components/dashboard-analytics";
import { DashboardMetricListModal } from "@/components/dashboard-metric-list-modal";
import {
  DASHBOARD_METRIC_TITLES,
  type DashboardMetricKey
} from "@/lib/dashboard-metric-list-format";
import type { DashboardMetricListPayload } from "@/lib/dashboard-metric-lists";
import type { Product, User } from "@/lib/types";
import "./dashboard-home.css";

function periodFootnote(period: string) {
  if (period === "week") return "Esta semana";
  if (period === "7d") return "Últimos 7 dias";
  if (period === "30d") return "Últimos 30 dias";
  if (period === "today") return "Hoje";
  if (period === "yesterday") return "Ontem";
  return "Todo o período";
}

function QualDonut({ cold, warm, hot }: { cold: number; warm: number; hot: number }) {
  const total = cold + warm + hot;
  const safe = total || 1;
  const hotPct = (hot / safe) * 100;
  const warmPct = (warm / safe) * 100;
  const hotEnd = hotPct;
  const warmEnd = hotEnd + warmPct;

  const background =
    total === 0
      ? "#2d3643"
      : `conic-gradient(#f87171 0 ${hotEnd}%, #f39c12 ${hotEnd}% ${warmEnd}%, #2dd4bf ${warmEnd}% 100%)`;

  return (
    <div className="dash-donut" style={{ background }}>
      <div className="dash-donut-hole">
        <strong>{total}</strong>
        <span>clientes</span>
      </div>
    </div>
  );
}

export function DashboardView({
  products,
  bdrs,
  initialStats = null,
  initialError = null
}: {
  products: Product[];
  bdrs: User[];
  initialStats?: DashboardStatsPayload | null;
  initialError?: string | null;
}) {
  const [productId, setProductId] = useState("");
  const [bdrUserId, setBdrUserId] = useState("");
  const [period, setPeriod] = useState("7d");
  const [leadQualification, setLeadQualification] = useState("");
  const [callOrigin, setCallOrigin] = useState("");
  const [stats, setStats] = useState<DashboardStatsPayload | null>(initialStats);
  const [loading, setLoading] = useState(!initialStats && !initialError);
  const [error, setError] = useState<string | null>(initialError);
  const [waShareText, setWaShareText] = useState<string | null>(null);
  const [listMetric, setListMetric] = useState<DashboardMetricKey | null>(null);
  const [listInitialCommercialResult, setListInitialCommercialResult] = useState("");
  const [listAllDates, setListAllDates] = useState(false);
  const [listPayload, setListPayload] = useState<DashboardMetricListPayload | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const skipInitialFetch = useRef(Boolean(initialStats || initialError));

  const filterParams = useCallback(() => {
    const params = new URLSearchParams();
    if (productId) params.set("product_id", productId);
    if (bdrUserId) params.set("bdr_user_id", bdrUserId);
    if (leadQualification) params.set("lead_qualification", leadQualification);
    if (callOrigin) params.set("call_origin", callOrigin);
    params.set("period", period);
    return params;
  }, [productId, bdrUserId, period, leadQualification, callOrigin]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = filterParams();
    try {
      const res = await fetch(`/api/dashboard/stats?${params.toString()}`, { credentials: "same-origin" });
      const payload = (await res.json().catch(() => ({}))) as DashboardStatsPayload & { error?: string };
      if (!res.ok) {
        if (res.status === 401) {
          setError("Sessão expirada. Atualize a página ou faça login novamente.");
        } else {
          setError(payload.error ?? `Não foi possível carregar indicadores (HTTP ${res.status}).`);
        }
        setLoading(false);
        return;
      }
      setStats(payload);
    } catch {
      setError("Falha de rede ao carregar indicadores.");
    }
    setLoading(false);
  }, [filterParams]);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    void load();
  }, [load]);

  useEffect(() => {
    setListMetric(null);
    setListInitialCommercialResult("");
    setListAllDates(false);
    setListPayload(null);
    setListError(null);
  }, [productId, bdrUserId, period, leadQualification, callOrigin]);

  const openMetricList = useCallback(
    async (metric: DashboardMetricKey, commercialResult = "", allDates = false) => {
      setListMetric(metric);
      setListInitialCommercialResult(commercialResult);
      setListAllDates(allDates);
      setListPayload(null);
      setListError(null);
      setListLoading(true);
      const params = filterParams();
      if (allDates) params.set("period", "all");
      params.set("metric", metric);
      try {
        const res = await fetch(`/api/dashboard/metric-lists?${params.toString()}`, { credentials: "same-origin" });
        const payload = (await res.json().catch(() => ({}))) as DashboardMetricListPayload & { error?: string };
        if (!res.ok) {
          setListError(payload.error ?? `Não foi possível carregar a lista (HTTP ${res.status}).`);
          setListLoading(false);
          return;
        }
        setListPayload(payload);
      } catch {
        setListError("Falha de rede ao carregar a lista.");
      }
      setListLoading(false);
    },
    [filterParams]
  );

  const closeMetricList = useCallback(() => {
    setListMetric(null);
    setListInitialCommercialResult("");
    setListAllDates(false);
    setListPayload(null);
    setListError(null);
    setListLoading(false);
  }, []);

  const periodNote = periodFootnote(period);

  const bdrLabel = bdrUserId
    ? (bdrs.find((b) => String(b.id) === bdrUserId)?.name ?? "BDR")
    : "Todos os BDRs";
  const productLabel = productId ? (products.find((p) => String(p.id) === productId)?.name ?? "Produto") : "Todos";
  const allProductsSelected = !productId;
  const productsBreakdown =
    stats?.products_breakdown?.length
      ? stats.products_breakdown
      : allProductsSelected
        ? products.map((p) => ({
            product_id: p.id,
            product_name: p.name,
            clients_available: 0,
            leads_worked_period: 0,
            calls_made_period: 0
          }))
        : [];

  function shareWhatsAppReport() {
    if (!stats?.whatsapp_report) return;
    const text = buildDashboardWhatsAppMessage(stats.whatsapp_report, {
      bdr: bdrLabel,
      product: productLabel,
      period: periodNote,
      all_products: allProductsSelected,
      product_names: allProductsSelected ? productsBreakdown.map((p) => p.product_name) : undefined
    });
    setWaShareText(text);
  }

  return (
    <div className="dashboard-home">
      <FilterBar>
        <FilterSelect label="Produto" value={productId} onChange={(e) => setProductId(e.target.value)}>
          <option value="">Todos</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="BDR" value={bdrUserId} onChange={(e) => setBdrUserId(e.target.value)}>
          <option value="">Todas</option>
          {bdrs.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="Período" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="today">Hoje</option>
          <option value="yesterday">Ontem</option>
          <option value="week">Esta semana</option>
          <option value="7d">Últimos 7 dias</option>
          <option value="30d">Últimos 30 dias</option>
          <option value="all">Tudo</option>
        </FilterSelect>
        <FilterSelect label="Temperatura" value={leadQualification} onChange={(e) => setLeadQualification(e.target.value)}>
          <option value="">Todas</option>
          {LEAD_QUALIFICATION_ORDER.map((q) => (
            <option key={q} value={q}>
              {LEAD_QUALIFICATION_LABELS[q]}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="Origem" value={callOrigin} onChange={(e) => setCallOrigin(e.target.value)}>
          <option value="">Todos</option>
          <option value="manual">Manual</option>
          <option value="ia">IA</option>
        </FilterSelect>
        <FilterBarButton
          className="dash-wa-share-btn"
          title="Enviar fechamento comercial no WhatsApp"
          aria-label="Enviar fechamento comercial no WhatsApp"
          disabled={loading || !stats?.whatsapp_report}
          onClick={shareWhatsAppReport}
        >
          <Forward size={16} aria-hidden />
        </FilterBarButton>
      </FilterBar>

      {loading ? <p className="muted">Carregando…</p> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}

      {stats && !loading ? (
        <>
          <div className="dash-kpi-row">
            <div className="dash-kpi-card">
              <div className="dash-kpi-card-head">
                <p className="dash-kpi-title">Abordagens realizadas</p>
                <span className="dash-kpi-icon" style={{ color: "#4da6ff" }}>
                  <ArrowUpRight size={16} aria-hidden />
                </span>
              </div>
              <button
                type="button"
                className="dash-kpi-value dash-kpi-value-tone-blue dash-kpi-value-btn"
                onClick={() => void openMetricList("approaches")}
                aria-label={`Ver lista de ${DASHBOARD_METRIC_TITLES.approaches} (${stats.approaches_total})`}
              >
                {stats.approaches_total}
              </button>
              <p className="dash-kpi-foot">Ligações, WhatsApp e e-mails · {periodNote}</p>
            </div>
            <div className="dash-kpi-card">
              <div className="dash-kpi-card-head">
                <p className="dash-kpi-title">Clientes contatados</p>
                <span className="dash-kpi-icon" style={{ color: "#fff" }}>
                  <Target size={16} aria-hidden />
                </span>
              </div>
              <button
                type="button"
                className="dash-kpi-value dash-kpi-value-tone-white dash-kpi-value-btn"
                onClick={() => void openMetricList("unique_clients")}
                aria-label={`Ver lista de ${DASHBOARD_METRIC_TITLES.unique_clients} (${stats.unique_clients_attempted})`}
              >
                {stats.unique_clients_attempted}
              </button>
              <p className="dash-kpi-foot">Clientes únicos · {periodNote}</p>
            </div>
            <div className="dash-kpi-card">
              <div className="dash-kpi-card-head">
                <p className="dash-kpi-title">Contato com decisores</p>
                <span className="dash-kpi-icon" style={{ color: "#2dd4bf" }}>
                  <UserCheck size={16} aria-hidden />
                </span>
              </div>
              <button
                type="button"
                className="dash-kpi-value dash-kpi-value-tone-teal dash-kpi-value-btn"
                onClick={() => void openMetricList("decision_makers")}
                aria-label={`Ver lista de ${DASHBOARD_METRIC_TITLES.decision_makers} (${stats.decision_maker_contacts})`}
              >
                {stats.decision_maker_contacts}
              </button>
              <p className="dash-kpi-foot">Com decisor confirmado · {periodNote}</p>
            </div>
            <div className="dash-kpi-card">
              <div className="dash-kpi-card-head">
                <p className="dash-kpi-title">Reuniões marcadas</p>
                <span className="dash-kpi-icon" style={{ color: "#f39c12" }}>
                  <Calendar size={16} aria-hidden />
                </span>
              </div>
              <button
                type="button"
                className="dash-kpi-value dash-kpi-value-tone-orange dash-kpi-value-btn"
                onClick={() => void openMetricList("meetings")}
                aria-label={`Ver lista de ${DASHBOARD_METRIC_TITLES.meetings} (${stats.meetings_scheduled})`}
              >
                {stats.meetings_scheduled}
              </button>
              <p className="dash-kpi-foot">Agendadas · {periodNote}</p>
            </div>
          </div>

          <div className="dash-mid-row">
            <section className="dash-panel">
              <div className="dash-panel-head">
                <h2>Base para trabalhar</h2>
                <Link className="dash-panel-link" href="/prospeccao">
                  Leads para contato
                </Link>
              </div>
              <p className="dash-panel-sub" style={{ marginTop: 0 }}>
                Estoque atual · não muda com o período
              </p>
              <div className="dash-base-row">
                <div className="dash-base-stat">
                  <strong>{stats.clients_available_for_contact}</strong>
                  <span>Clientes disponíveis para contato</span>
                </div>
                <div className="dash-base-stat">
                  <strong>{stats.pending_returns}</strong>
                  <span>Clientes para retorno</span>
                </div>
                <div className="dash-base-stat">
                  {(stats.pending_complements ?? 0) >= 1 ? (
                    <button
                      type="button"
                      className="dash-base-stat-value-btn"
                      onClick={() => void openMetricList("approaches", "Complemento pendente", true)}
                      aria-label={`Ver Abordagens realizadas com complemento pendente (${stats.pending_complements})`}
                    >
                      {stats.pending_complements}
                    </button>
                  ) : (
                    <strong>{stats.pending_complements ?? 0}</strong>
                  )}
                  <span>Complemento pendente</span>
                </div>
              </div>
              {allProductsSelected && productsBreakdown.length > 0 ? (
                <div className="dash-products-panel">
                  <p className="dash-products-panel-title">Produtos na carteira</p>
                  <p className="dash-panel-sub dash-products-panel-sub">
                    Disponíveis agora · leads e ligações conforme {periodNote.toLowerCase()}
                  </p>
                  <ul className="dash-products-list">
                    {productsBreakdown.map((p) => (
                      <li key={p.product_id} className="dash-products-list-item">
                        <span className="dash-products-name">{p.product_name}</span>
                        <span className="dash-products-metrics">
                          <strong>{p.clients_available}</strong> disp.
                          <span className="dash-products-sep" aria-hidden>
                            ·
                          </span>
                          <strong>{p.leads_worked_period}</strong> leads
                          <span className="dash-products-sep" aria-hidden>
                            ·
                          </span>
                          <strong>{p.calls_made_period}</strong> ligações
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            <section className="dash-panel">
              <div className="dash-panel-head">
                <div>
                  <h2>Temperatura da carteira</h2>
                  <p className="dash-panel-sub">Estoque atual · não muda com o período</p>
                </div>
              </div>
              <div className="dash-temp-body">
                <QualDonut cold={stats.qualification.cold} warm={stats.qualification.warm} hot={stats.qualification.hot} />
                <ul className="dash-temp-legend">
                  <li>
                    <span className="dash-temp-legend-left">
                      <LeadQualificationIcon value="hot" size={16} className="lead-qual-icon--hot" />
                      Quentes
                    </span>
                    <strong>{stats.qualification.hot}</strong>
                  </li>
                  <li>
                    <span className="dash-temp-legend-left">
                      <LeadQualificationIcon value="warm" size={16} className="lead-qual-icon--warm" />
                      Mornos
                    </span>
                    <strong>{stats.qualification.warm}</strong>
                  </li>
                  <li>
                    <span className="dash-temp-legend-left">
                      <LeadQualificationIcon value="cold" size={16} className="lead-qual-icon--cold" />
                      Frios
                    </span>
                    <strong>{stats.qualification.cold}</strong>
                  </li>
                </ul>
              </div>
              <p className="dash-temp-foot">Clientes quentes podem ser priorizados na lista de prospecção.</p>
            </section>
          </div>

          <DashboardAnalytics
            data={{
              period,
              approaches_by_channel: stats.approaches_by_channel ?? [],
              approaches_timeline: stats.approaches_timeline ?? { labels: [], series: [] },
              unique_clients_attempted: stats.unique_clients_attempted,
              clients_reached: stats.clients_reached ?? 0,
              meetings_scheduled: stats.meetings_scheduled,
              deals_converted: stats.deals_converted,
              call_results: stats.call_results ?? [],
              bdr_activity: stats.bdr_activity ?? []
            }}
          />
        </>
      ) : null}

      <WhatsAppShareModal
        open={waShareText != null}
        title="Fechamento comercial"
        text={waShareText ?? ""}
        onClose={() => setWaShareText(null)}
      />

      <DashboardMetricListModal
        open={listMetric != null}
        loading={listLoading}
        error={listError}
        payload={listPayload}
        fallbackTitle={listMetric ? DASHBOARD_METRIC_TITLES[listMetric] : "Lista do indicador"}
        products={products}
        onClose={closeMetricList}
        initialCommercialResult={listInitialCommercialResult}
        onComplementSaved={() => {
          if (listMetric) void openMetricList(listMetric, listInitialCommercialResult, listAllDates);
          void load();
        }}
      />
    </div>
  );
}
