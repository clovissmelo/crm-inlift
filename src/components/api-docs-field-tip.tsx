import type { C3DocOption } from "@/lib/integration-api/load-c3-docs-reference";

const MAX_OPTIONS_IN_BUBBLE = 10;

function formatOptionsPreview(options: C3DocOption[]): string {
  const head = options.slice(0, MAX_OPTIONS_IN_BUBBLE);
  const lines = head.map((o) => `${o.id} — ${o.label}`);
  if (options.length > MAX_OPTIONS_IN_BUBBLE) {
    lines.push(`… e mais ${options.length - MAX_OPTIONS_IN_BUBBLE} (veja tabela abaixo).`);
  }
  return lines.join("\n");
}

/** Campo de documentação com dica no hover (página /docs, sem JS). */
export function ApiDocsFieldTip({
  name,
  required,
  tip,
  options
}: {
  name: string;
  required?: boolean;
  tip: string;
  options?: C3DocOption[];
}) {
  const titleText =
    options?.length && options.length <= 6
      ? `${tip}\n\nOpções:\n${formatOptionsPreview(options)}`
      : options?.length
        ? `${tip}\n\n${options.length} opções — passe o mouse ou veja tabela de catálogos.`
        : tip;

  return (
    <span className="api-docs-field-tip">
      <code className="api-docs-field-tip__name" title={titleText} tabIndex={0}>
        {name}
      </code>
      {required ? <span className="api-docs-field-tip__req">obrig.</span> : null}
      {options?.length ? <span className="api-docs-field-tip__count">{options.length} opções</span> : null}
      <span className="api-docs-field-tip__bubble" role="tooltip">
        <span className="api-docs-field-tip__tip">{tip}</span>
        {options?.length ? (
          <span className="api-docs-field-tip__options">
            <strong>Opções atuais no CRM:</strong>
            <ul>
              {options.slice(0, MAX_OPTIONS_IN_BUBBLE).map((o) => (
                <li key={`${o.id}-${o.label}`}>
                  <code>{o.id}</code> {o.label}
                  {o.meta ? <span className="muted"> ({o.meta})</span> : null}
                </li>
              ))}
            </ul>
            {options.length > MAX_OPTIONS_IN_BUBBLE ? (
              <p className="muted" style={{ margin: "0.35rem 0 0" }}>
                … e mais {options.length - MAX_OPTIONS_IN_BUBBLE}. Tabela completa no fim da página.
              </p>
            ) : null}
          </span>
        ) : null}
      </span>
    </span>
  );
}

export type ApiDocsFieldEntry = {
  name: string;
  required?: boolean;
  tip: string;
  options?: C3DocOption[];
};

export function ApiDocsFieldList({ fields }: { fields: ApiDocsFieldEntry[] }) {
  return (
    <ul className="api-docs-field-list">
      {fields.map((f) => (
        <li key={f.name}>
          <ApiDocsFieldTip name={f.name} required={f.required} tip={f.tip} options={f.options} />
        </li>
      ))}
    </ul>
  );
}