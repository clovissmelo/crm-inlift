import type { C3DocOption } from "@/lib/integration-api/load-c3-docs-reference";

function OptionsTable({ title, options, idLabel = "id" }: { title: string; options: C3DocOption[]; idLabel?: string }) {
  if (!options.length) {
    return (
      <section className="api-docs-catalog">
        <h3>{title}</h3>
        <p className="muted">Nenhum registro ativo.</p>
      </section>
    );
  }
  return (
    <section className="api-docs-catalog">
      <h3>{title}</h3>
      <div className="api-docs-catalog-scroll">
        <table className="api-docs-catalog-table">
          <thead>
            <tr>
              <th>{idLabel}</th>
              <th>Nome</th>
              <th>Detalhe</th>
            </tr>
          </thead>
          <tbody>
            {options.map((o) => (
              <tr key={`${idLabel}-${o.id}-${o.label}`}>
                <td>
                  <code>{o.id}</code>
                </td>
                <td>{o.label}</td>
                <td className="muted">{o.meta ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ApiDocsCatalogTables(props: {
  technical: C3DocOption[];
  contact: C3DocOption[];
  commercial: C3DocOption[];
  products: C3DocOption[];
  priorities: C3DocOption[];
  pauseReasons: C3DocOption[];
  closeReasons: C3DocOption[];
  associations: Array<{
    id: number;
    technical_id: number;
    commercial_id: number;
    technical_name: string;
    commercial_name: string;
  }>;
}) {
  return (
    <div className="api-docs-catalogs">
      <h2>Catálogos vigentes no CRM</h2>
      <p className="muted">
        Valores ativos no banco no momento do carregamento desta página. A integração também pode chamar{" "}
        <code>GET /api/v1/integrations/c3/catalogos</code> (com token).
      </p>
      <div className="api-docs-catalog-grid">
        <OptionsTable title="Resultado técnico (call_technical_result_type_id)" options={props.technical} />
        <OptionsTable title="Contato realizado (contact_outcome_type_id)" options={props.contact} />
        <OptionsTable title="Resultado comercial (result_type_id)" options={props.commercial} />
        <OptionsTable title="Produtos (product_id)" options={props.products} />
        <OptionsTable title="Prioridade na fila (query prioridade)" options={props.priorities} idLabel="slug" />
        <OptionsTable title="Motivo pause (next_action.reason_id)" options={props.pauseReasons} />
        <OptionsTable title="Motivo close (next_action.reason_id)" options={props.closeReasons} />
      </div>
      {props.associations.length > 0 ? (
        <section className="api-docs-catalog">
          <h3>Associações técnico → comercial (pares válidos)</h3>
          <div className="api-docs-catalog-scroll">
            <table className="api-docs-catalog-table">
              <thead>
                <tr>
                  <th>Técnico</th>
                  <th>Comercial</th>
                </tr>
              </thead>
              <tbody>
                {props.associations.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <code>{a.technical_id}</code> — {a.technical_name}
                    </td>
                    <td>
                      <code>{a.commercial_id}</code> — {a.commercial_name}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}