import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "API de integração — CRM Inlift",
  description: "Documentação da API C3 (português)"
};

const BASE = "/api/v1/integrations/c3";

export default function ApiDocsPage() {
  return (
    <main className="api-docs">
      <header className="api-docs-header">
        <h1>API de integração C3</h1>
        <p className="muted">
          CRM Inlift · versão 1 · idioma português. Consumo via HTTPS com token Bearer gerado no Admin.
        </p>
        <p>
          <Link href="/login">Entrar no CRM</Link>
        </p>
      </header>

      <section>
        <h2>Referência OpenAPI</h2>
        <p>
          <a href="/api/v1/integrations/c3/openapi">/api/v1/integrations/c3/openapi</a> (JSON, sem autenticação)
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
          <strong>Admin → Integração API (C3)</strong>. Tokens revogados retornam HTTP 401.
        </p>
      </section>

      <section>
        <h2>Base URL</h2>
        <p>
          Use o domínio público do CRM (ex.: <code>https://api.suaempresa.com.br</code> ou o host Vercel) + caminhos
          abaixo. Recomendamos subdomínio <code>api.</code> apontando para o mesmo deploy.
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
          Mesma fila da tela <strong>Leads para contato</strong> (pull). <strong>Obrigatório:</strong>{" "}
          <code>product_id</code>.
        </p>
        <p>
          Query opcional: <code>limit</code>, <code>offset</code>, <code>uf</code>, <code>city</code>,{" "}
          <code>bdr_user_id</code>, <code>prioridade</code>, <code>search</code>.
        </p>
        <p className="muted">
          Leads enviados pela tela <strong>Organizar leads → Enviar para BDR IA (C3)</strong> ficam na fila do produto
          escolhido, com <code>bdr_user_id</code> da BDR IA configurada no Admin. A C3 pode filtrar só esses leads com{" "}
          <code>bdr_user_id</code> na query.
        </p>
      </section>

      <section>
        <h2>GET {BASE}/clientes/[id]/contexto-discagem</h2>
        <p>
          Telefones elegíveis, sugestão de discagem e regras de ciclo (respeite <code>eligible_now</code>). Query opcional:{" "}
          <code>product_id</code>.
        </p>
      </section>

      <section>
        <h2>POST {BASE}/ligacoes</h2>
        <p>Registra ligação concluída (origem <strong>IA</strong>). Idempotência: <code>external_call_id</code> único.</p>
        <p>Campos principais (JSON):</p>
        <ul>
          <li>
            <code>external_call_id</code>, <code>client_id</code>, <code>product_id</code> (obrigatórios)
          </li>
          <li>
            <code>call_technical_result_type_id</code>, <code>contact_outcome_type_id</code>,{" "}
            <code>result_type_id</code> — IDs do catálogo
          </li>
          <li>
            <code>contact_id</code>, <code>client_phone_id</code>, <code>occurred_at</code>,{" "}
            <code>spoke_with_decision_maker</code>, dados da pessoa contatada
          </li>
          <li>
            <code>next_action</code> — mesmo formato do CRM: <code>none</code>, <code>schedule_return</code>,{" "}
            <code>schedule_meeting</code>, <code>pause</code>, <code>close</code>
          </li>
          <li>
            Opcional: <code>duration_seconds</code>, <code>recording_url</code>, <code>transcript</code>,{" "}
            <code>summary</code>, <code>notes</code>
          </li>
        </ul>
        <p>
          Resposta 201: <code>{"{ ok: true, approach_id: number }"}</code>. Conflito 409 se{" "}
          <code>external_call_id</code> já existir.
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
          <li>Discar fora do CRM (C3)</li>
          <li>
            <code>POST /ligacoes</code> com classificação completa
          </li>
        </ol>
      </section>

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
        .api-docs code {
          font-size: 0.9em;
        }
        .api-docs ul, .api-docs ol {
          padding-left: 1.25rem;
        }
      `}</style>
    </main>
  );
}