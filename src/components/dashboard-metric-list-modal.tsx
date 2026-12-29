"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Pencil } from "lucide-react";
import { Api4comCallResultModal } from "@/components/api4com-call-result-modal";
import { CadastroModal } from "@/components/cadastro-ui";
import { FilterBar, FilterBarButton, FilterInput, FilterSelect } from "@/components/filter-bar";
import { LeadQualificationBadge } from "@/components/lead-qualification-picker";
import type { DashboardMetricListItem, DashboardMetricListPayload } from "@/lib/dashboard-metric-lists";
import { LEAD_QUALIFICATION_LABELS, LEAD_QUALIFICATION_ORDER } from "@/lib/lead-qualification";
import type { Product } from "@/lib/types";

const COLUMNS = [
  "Data/Hora",
  "Empresa",
  "Cidade/UF",
  "BDR",
  "Produto",
  "Qualificação",
  "Contato",
  "Resultado Comercial",
  ""
] as const;

const EMPTY_FILTERS = {
  company: "",
  city_uf: "",
  bdr: "",
  product: "",
  qualification: "",
  contact: "",
  commercial_result: ""
};

type ListFilters = typeof EMPTY_FILTERS;

function uniqueSorted(values: string[]) {
  return [...new Set(values.filter((value) => value && value !== "—"))].sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );
}

function matchesFilter(item: DashboardMetricListItem, filters: ListFilters) {
  const company = filters.company.trim().toLocaleLowerCase("pt-BR");
  const cityUf = filters.city_uf.trim().toLocaleLowerCase("pt-BR");
  if (company && !item.company_name.toLocaleLowerCase("pt-BR").includes(company)) return false;
  if (cityUf && !item.city_uf.toLocaleLowerCase("pt-BR").includes(cityUf)) return false;
  if (filters.bdr && item.bdr_name !== filters.bdr) return false;
  if (filters.product && item.product_name !== filters.product) return false;
  if (filters.qualification && item.qualification !== filters.qualification) return false;
  if (filters.contact && item.contact !== filters.contact) return false;
  if (filters.commercial_result && item.commercial_result !== filters.commercial_result) return false;
  return true;
}

function hasActiveFilters(filters: ListFilters) {
  return Object.values(filters).some((value) => value.trim() !== "");
}

function CommercialResultCell({ item }: { item: DashboardMetricListItem }) {
  if (!item.complement_pending) return item.commercial_result;
  return (
    <span className="dash-metric-list-pending">
      <AlertTriangle size={14} strokeWidth={2.25} aria-hidden />
      {item.commercial_result}
    </span>
  );
}

export function DashboardMetricListModal({
  open,
  loading,
  error,
  payload,
  fallbackTitle,
  products,
  initialCommercialResult = "",
  onClose,
  onComplementSaved
}: {
  open: boolean;
  loading: boolean;
  error: string | null;
  payload: DashboardMetricListPayload | null;
  fallbackTitle: string;
  products: Product[];
  initialCommercialResult?: string;
  onClose: () => void;
  onComplementSaved: () => void;
}) {
  const [filters, setFilters] = useState<ListFilters>(EMPTY_FILTERS);
  const [complement, setComplement] = useState<{ callId: number; approachId: number | null } | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (complement) return;
      if (document.querySelector(".dash-metric-list-panel .filter-chip-trigger.is-open")) return;
      onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, complement]);

  useEffect(() => {
    if (!open) {
      setFilters(EMPTY_FILTERS);
      return;
    }
    const commercialResult = initialCommercialResult.trim();
    setFilters(commercialResult ? { ...EMPTY_FILTERS, commercial_result: commercialResult } : EMPTY_FILTERS);
  }, [open, payload?.metric, initialCommercialResult]);

  const title = payload ? `${payload.title} · ${payload.count}` : fallbackTitle;
  const items = payload?.items ?? [];
  const filteredItems = useMemo(() => items.filter((item) => matchesFilter(item, filters)), [items, filters]);
  const bdrOptions = useMemo(() => uniqueSorted(items.map((item) => item.bdr_name)), [items]);
  const productOptions = useMemo(() => uniqueSorted(items.map((item) => item.product_name)), [items]);
  const contactOptions = useMemo(() => uniqueSorted(items.map((item) => item.contact)), [items]);
  const resultOptions = useMemo(() => uniqueSorted(items.map((item) => item.commercial_result)), [items]);
  const filtersActive = hasActiveFilters(filters);

  function updateFilter(patch: Partial<ListFilters>) {
    setFilters((current) => ({ ...current, ...patch }));
  }

  function canOpenComplement(item: DashboardMetricListItem) {
    return item.call_id != null;
  }

  function openComplement(item: DashboardMetricListItem) {
    if (item.call_id == null) return;
    setComplement({ callId: item.call_id, approachId: item.approach_id });
  }

  return (
    <>
    <CadastroModal open={open} title={title} onClose={onClose} extraWide panelClassName="dash-metric-list-panel">
      {loading ? <p className="muted">Carregando lista…</p> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      {!loading && !error && payload ? (
        <>
          <FilterBar className="dash-metric-list-filters">
            <FilterInput
              label="Empresa"
              className="filter-chip-grow"
              value={filters.company}
              onChange={(e) => updateFilter({ company: e.target.value })}
              placeholder="Nome…"
            />
            <FilterInput
              label="Cidade/UF"
              value={filters.city_uf}
              onChange={(e) => updateFilter({ city_uf: e.target.value })}
              placeholder="Cidade ou UF"
            />
            <FilterSelect label="BDR" value={filters.bdr} onChange={(e) => updateFilter({ bdr: e.target.value })}>
              <option value="">Todas</option>
              {bdrOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Produto"
              value={filters.product}
              onChange={(e) => updateFilter({ product: e.target.value })}
            >
              <option value="">Todos</option>
              {productOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Qualificação"
              value={filters.qualification}
              onChange={(e) => updateFilter({ qualification: e.target.value })}
            >
              <option value="">Todas</option>
              {LEAD_QUALIFICATION_ORDER.map((q) => (
                <option key={q} value={LEAD_QUALIFICATION_LABELS[q]}>
                  {LEAD_QUALIFICATION_LABELS[q]}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Contato"
              value={filters.contact}
              onChange={(e) => updateFilter({ contact: e.target.value })}
            >
              <option value="">Todos</option>
              {contactOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Resultado Comercial"
              value={filters.commercial_result}
              onChange={(e) => updateFilter({ commercial_result: e.target.value })}
            >
              <option value="">Todos</option>
              {resultOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </FilterSelect>
            <FilterBarButton type="button" onClick={() => setFilters(EMPTY_FILTERS)} disabled={!filtersActive}>
              Limpar
            </FilterBarButton>
          </FilterBar>

          {filteredItems.length === 0 ? (
            <p className="muted dash-metric-list-empty">Nenhum registro com os filtros atuais.</p>
          ) : (
            <>
              {payload.truncated && !filtersActive ? (
                <p className="muted dash-metric-list-note">
                  Exibindo os {payload.items.length} mais recentes de {payload.count}.
                </p>
              ) : null}
              <div className="table-wrap dash-metric-list-table-wrap">
                <table className="data-table dash-metric-list-table">
                  <thead>
                    <tr>
                      {COLUMNS.map((col) => (
                        <th key={col}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((item) => (
                      <tr key={item.id}>
                        <td>{item.occurred_at_label}</td>
                        <td>
                          <Link href={`/clientes/${item.client_id}`}>{item.company_name}</Link>
                        </td>
                        <td>{item.city_uf}</td>
                        <td>{item.bdr_name}</td>
                        <td>{item.product_name}</td>
                        <td>
                          <LeadQualificationBadge value={item.lead_qualification} />
                        </td>
                        <td>{item.contact}</td>
                        <td>
                          <CommercialResultCell item={item} />
                        </td>
                        <td className="dash-metric-list-edit">
                          {canOpenComplement(item) ? (
                            <button
                              type="button"
                              className="dash-metric-list-edit-btn"
                              aria-label={`Ajustar complemento de ${item.company_name}`}
                              title="Ajustar complemento"
                              onClick={() => openComplement(item)}
                            >
                              <Pencil size={14} aria-hidden />
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="dash-metric-list-cards">
                {filteredItems.map((item) => (
                  <li key={item.id} className="dash-metric-list-card">
                    <p className="dash-metric-list-card-time">{item.occurred_at_label}</p>
                    <p className="dash-metric-list-card-company">
                      <Link href={`/clientes/${item.client_id}`}>{item.company_name}</Link>
                    </p>
                    <dl>
                      <div>
                        <dt>Cidade/UF</dt>
                        <dd>{item.city_uf}</dd>
                      </div>
                      <div>
                        <dt>BDR</dt>
                        <dd>{item.bdr_name}</dd>
                      </div>
                      <div>
                        <dt>Produto</dt>
                        <dd>{item.product_name}</dd>
                      </div>
                      <div>
                        <dt>Qualificação</dt>
                        <dd>
                          <LeadQualificationBadge value={item.lead_qualification} />
                        </dd>
                      </div>
                      <div>
                        <dt>Contato</dt>
                        <dd>{item.contact}</dd>
                      </div>
                      <div>
                        <dt>Resultado Comercial</dt>
                        <dd>
                          <CommercialResultCell item={item} />
                        </dd>
                      </div>
                    </dl>
                    {canOpenComplement(item) ? (
                      <button
                        type="button"
                        className="dash-metric-list-edit-btn dash-metric-list-card-edit"
                        aria-label={`Ajustar complemento de ${item.company_name}`}
                        title="Ajustar complemento"
                        onClick={() => openComplement(item)}
                      >
                        <Pencil size={14} aria-hidden />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : null}
    </CadastroModal>
      <Api4comCallResultModal
        open={complement != null}
        callId={complement?.callId ?? null}
        approachId={complement?.approachId ?? null}
        products={products}
        onClose={() => {
          setComplement(null);
          onComplementSaved();
        }}
        onCompleted={() => {
          setComplement(null);
          onComplementSaved();
        }}
      />
    </>
  );
}
