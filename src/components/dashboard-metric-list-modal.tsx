"use client";

import Link from "next/link";
import { useEffect } from "react";
import { CadastroModal } from "@/components/cadastro-ui";
import type { DashboardMetricListPayload } from "@/lib/dashboard-metric-lists";

const COLUMNS = [
  "Data/Hora",
  "Empresa",
  "Cidade/UF",
  "BDR",
  "Produto",
  "Qualificação",
  "Contato",
  "Resultado Comercial"
] as const;

export function DashboardMetricListModal({
  open,
  loading,
  error,
  payload,
  fallbackTitle,
  onClose
}: {
  open: boolean;
  loading: boolean;
  error: string | null;
  payload: DashboardMetricListPayload | null;
  fallbackTitle: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const title = payload ? `${payload.title} · ${payload.count}` : fallbackTitle;

  return (
    <CadastroModal open={open} title={title} onClose={onClose} extraWide panelClassName="dash-metric-list-panel">
      {loading ? <p className="muted">Carregando lista…</p> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      {!loading && !error && payload && payload.items.length === 0 ? (
        <p className="muted dash-metric-list-empty">Nenhum registro com os filtros atuais.</p>
      ) : null}
      {!loading && !error && payload && payload.items.length > 0 ? (
        <>
          {payload.truncated ? (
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
                {payload.items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.occurred_at_label}</td>
                    <td>
                      <Link href={`/clientes/${item.client_id}`}>{item.company_name}</Link>
                    </td>
                    <td>{item.city_uf}</td>
                    <td>{item.bdr_name}</td>
                    <td>{item.product_name}</td>
                    <td>{item.qualification}</td>
                    <td>{item.contact}</td>
                    <td>{item.commercial_result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="dash-metric-list-cards">
            {payload.items.map((item) => (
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
                    <dd>{item.qualification}</dd>
                  </div>
                  <div>
                    <dt>Contato</dt>
                    <dd>{item.contact}</dd>
                  </div>
                  <div>
                    <dt>Resultado Comercial</dt>
                    <dd>{item.commercial_result}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </CadastroModal>
  );
}
