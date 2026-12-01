import Link from "next/link";
import type { Metadata } from "next";
import { ApiDocsCatalogTables } from "@/components/api-docs-catalog-tables";
import { ApiDocsFieldList } from "@/components/api-docs-field-tip";
import {
  buildC3FilaFields,
  buildC3LigacaoFields,
  buildC3NextActionFields
} from "@/lib/integration-api/c3-docs-fields";
import { INTEGRATION_3C_API_PREFIX } from "@/lib/integration-api/integration-3c-api-path";
import { loadC3DocsReference } from "@/lib/integration-api/load-c3-docs-reference";

export const metadata: Metadata = {
  title: "API de integração — CRM Inlift",
  description: "Documentação da API 3C (português)"
};

export const dynamic = "force-dynamic";

const BASE = INTEGRATION_3C_API_PREFIX;

export default async function ApiDocsPage() {
  const ref = await loadC3DocsReference();
  const filaFields = buildC3FilaFields(ref);
  const ligacaoFields = buildC3LigacaoFields(ref);
  const nextActionFields = buildC3NextActionFields(ref);

  return (
    <main className="api-docs">
      <header className="api-docs-header">
        <h1>API de integração 3C</h1>
        <p className="muted">
          CRM Inlift · versão 1 · idioma português. Consumo via HTTPS com token Bearer gerado no Admin.
        </p>
        <p className="muted api-docs-hint">
          Passe o mouse sobre cada <strong>nome de campo</strong> para ver a explicação e, quando houver catálogo no
          banco, as <strong>opções atuais</strong> (id ou slug).
        </p>
        <p>
          <Link href="/login">Entrar no CRM</Link>
        </p>
      </header>

      <section>
        <h2>Referência OpenAPI</h2>
        <p>
          <a href={`${BASE}/openapi`}>{`${BASE}/openapi`}</a> (JSON, sem autenticação; rota antiga <code>/c3/</code> redireciona)
        </p>
      </section>

      <section>
        <h2>GET {BASE}/status</h2>
        <p>Teste rápido do token Bearer (retorna usuário técnico associado).</p>
      </section>

      <section>
        <h2>Autenticação</h2>
        <p>
          Todas as requisições exigem cabeçalho <code>Authorization: Bearer &lt;token&gt;</code>. O token é criado em{" "}
          <strong>Admin → Integração API (3C)</strong>. Tokens revogados retornam HTTP 401.
        </p>
      </section>

      <section>
        <h2>Base URL</h2>
        <p>
          Use o domínio público do CRM (ex.: <code>https://api.inliftcrm.com.br</code>) + caminhos abaixo. O subdomínio{" "}
          <code>api.</code> aponta para o mesmo deploy que o site principal.
        </p>
      </section>

      <section>
        <h2>GET {BASE}/catalogos</h2>
        <p>Catálogos de resultado técnico, contato realizado, resultado comercial e associações válidas.</p>
        <p>Use os <code>id</code> retornados ao registrar ligações em <code>POST …/ligacoes</code>.</p>
      </section>

      <section>
        <h2>GET {BASE}/fila-prospeccao</h2>
        <p>
          Mesma fila da tela <strong>Leads para contato</strong> (pull). Resposta: <code>items</code> +{" "}
          <code>total</code>.
        </p>
        <h3 className="api-docs-sub">Parâmetros de query</h3>
        <ApiDocsFieldList fields={filaFields} />
        <p className="muted">
          Leads enviados pela tela <strong>Organizar leads → Enviar para BDR IA (3C)</strong> ficam na fila do produto
          escolhido, com <code>bdr_user_id</code> da BDR IA configurada no Admin. A 3C pode filtrar só esses leads com{" "}
          <code>bdr_user_id</code> na query.
        </p>
      </section>

      <section>
        <h2>GET {BASE}/clientes/[id]/contexto-discagem</h2>
        <p>
          Telefones elegíveis, sugestão de discagem e regras de ciclo (respeite <code>eligible_now</code>). Query opcional:{" "}
          <code>product_id</code> (use os ids da tabela de produtos).
        </p>
      </section>

      <section>
        <h2>POST {BASE}/ligacoes</h2>
        <p>Registra ligação concluída (origem <strong>IA</strong>). Idempotência via <code>external_call_id</code>.</p>
        <h3 className="api-docs-sub">Corpo JSON</h3>
        <ApiDocsFieldList fields={ligacaoFields} />
        <h3 className="api-docs-sub">Objeto next_action</h3>
        <ApiDocsFieldList fields={nextActionFields} />
        <p>
          Resposta <strong>201</strong>: <code>{"{ ok: true, approach_id: number }"}</code>. Conflito{" "}
          <strong>409</strong> se <code>external_call_id</code> já existir. Erros de validação das 3 camadas:{" "}
          <strong>400</strong> com mensagem em português.
        </p>
        <p>
          A abordagem é atribuída ao BDR dono do lead (<code>clients.bdr_user_id</code>) quando existir. Alimenta dashboard
          (filtro IA), tentativas e fila de prospecção como ligação manual equivalente.
        </p>
      </section>

      <section>
        <h2>Fluxo recomendado</h2>
        <ol>
          <li>
            <code>GET /catalogos</code> (cache local)
          </li>
          <li>
            <code>GET /fila-prospeccao?product_id=…</code>
          </li>
          <li>
            <code>GET /clientes/{`{id}`}/contexto-discagem?product_id=…</code>
          </li>
          <li>Discar fora do CRM (3C)</li>
          <li>
            <code>POST /ligacoes</code> com classificação completa
          </li>
        </ol>
      </section>

      <ApiDocsCatalogTables
        technical={ref.technicalOptions}
        contact={ref.contactOptions}
        commercial={ref.commercialOptions}
        products={ref.productOptions}
        priorities={ref.priorityOptions}
        pauseReasons={ref.pauseReasonOptions}
        closeReasons={ref.closeReasonOptions}
        associations={ref.associationRows}
      />

      <style>{`
        .api-docs {
          max-width: 52rem;
          margin: 0 auto;
          padding: 2rem 1.25rem 4rem;
          line-height: 1.65;
        }
        .api-docs-header {
          margin-bottom: 2rem;
          padding-bottom: 1rem;
          border-bottom: 1px solid var(--border, #333);
        }
        .api-docs-hint {
          font-size: 0.92rem;
        }
        .api-docs h1 {
          margin: 0 0 0.5rem;
        }
        .api-docs section {
          margin-bottom: 2rem;
        }
        .api-docs h2 {
          font-size: 1.15rem;
          margin-bottom: 0.5rem;
        }
        .api-docs-sub {
          font-size: 1rem;
          margin: 1rem 0 0.35rem;
          font-weight: 600;
        }
        .api-docs code {
          font-size: 0.9em;
        }
        .api-docs ul, .api-docs ol {
          padding-left: 1.25rem;
        }
        .api-docs-field-list {
          list-style: none;
          padding-left: 0;
          margin: 0.5rem 0 0;
        }
        .api-docs-field-list li {
          margin-bottom: 0.35rem;
        }
        .api-docs-field-tip {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          vertical-align: middle;
        }
        .api-docs-field-tip__name {
          cursor: help;
          border-bottom: 1px dotted var(--muted, #888);
        }
        .api-docs-field-tip__name:focus-visible {
          outline: 2px solid var(--brand, #e86b2a);
          outline-offset: 2px;
        }
        .api-docs-field-tip__req {
          font-size: 0.72rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--brand, #e86b2a);
          font-weight: 600;
        }
        .api-docs-field-tip__count {
          font-size: 0.72rem;
          color: var(--muted, #999);
        }
        .api-docs-field-tip__bubble {
          display: none;
          position: absolute;
          left: 0;
          top: calc(100% + 6px);
          z-index: 20;
          width: min(24rem, 92vw);
          max-height: min(20rem, 50vh);
          overflow: auto;
          padding: 0.55rem 0.65rem;
          font-size: 0.85rem;
          line-height: 1.45;
          font-family: inherit;
          color: var(--fg, #eee);
          background: var(--panel, #1a1a1a);
          border: 1px solid var(--border, #404040);
          border-radius: 6px;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
          pointer-events: none;
          text-align: left;
        }
        .api-docs-field-tip__options {
          display: block;
          margin-top: 0.45rem;
          padding-top: 0.45rem;
          border-top: 1px solid var(--border, #404040);
        }
        .api-docs-field-tip__options ul {
          margin: 0.35rem 0 0;
          padding-left: 1.1rem;
        }
        .api-docs-field-tip__options li {
          margin-bottom: 0.2rem;
        }
        .api-docs-field-tip:hover .api-docs-field-tip__bubble,
        .api-docs-field-tip:focus-within .api-docs-field-tip__bubble {
          display: block;
        }
        .api-docs-catalogs {
          margin-top: 2.5rem;
          padding-top: 1.5rem;
          border-top: 1px solid var(--border, #333);
        }
        .api-docs-catalog-grid {
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
          margin-top: 1rem;
        }
        .api-docs-catalog h3 {
          font-size: 0.98rem;
          margin: 0 0 0.5rem;
        }
        .api-docs-catalog-scroll {
          overflow: auto;
          max-height: 16rem;
          border: 1px solid var(--border, #333);
          border-radius: 6px;
        }
        .api-docs-catalog-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.85rem;
        }
        .api-docs-catalog-table th,
        .api-docs-catalog-table td {
          padding: 0.35rem 0.55rem;
          border-bottom: 1px solid var(--border, #333);
          text-align: left;
          vertical-align: top;
        }
        .api-docs-catalog-table thead th {
          position: sticky;
          top: 0;
          background: var(--panel, #1a1a1a);
        }
      `}</style>
    </main>
  );
}