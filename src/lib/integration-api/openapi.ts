import { INTEGRATION_3C_API_PREFIX } from "@/lib/integration-api/integration-3c-api-path";

const API_PREFIX = INTEGRATION_3C_API_PREFIX;

export function build3cOpenApiDocument(baseUrl: string) {
  const server = baseUrl.replace(/\/$/, "");
  return {
    openapi: "3.0.3",
    info: {
      title: "CRM Inlift — Integração 3C",
      version: "1.0.0",
      description: "API de leitura da fila de prospecção e registro de ligações IA."
    },
    servers: [{ url: server }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "integration-token"
        }
      }
    },
    paths: {
      [`${API_PREFIX}/status`]: {
        get: {
          summary: "Verifica token e conectividade",
          responses: { "200": { description: "OK" }, "401": { description: "Token inválido" } }
        }
      },
      [`${API_PREFIX}/catalogos`]: {
        get: {
          summary: "Catálogos de classificação (técnico, contato, comercial)",
          responses: { "200": { description: "JSON com ids para POST ligacoes" } }
        }
      },
      [`${API_PREFIX}/fila-prospeccao`]: {
        get: {
          summary: "Fila Leads para contato",
          parameters: [
            { name: "product_id", in: "query", required: true, schema: { type: "integer" } },
            { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
            { name: "offset", in: "query", schema: { type: "integer", default: 0 } }
          ],
          responses: { "200": { description: "items + total" } }
        }
      },
      [`${API_PREFIX}/clientes/{id}/contexto-discagem`]: {
        get: {
          summary: "Telefones elegíveis do lead",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
          responses: { "200": { description: "phones, suggested, lead_status" } }
        }
      },
      [`${API_PREFIX}/ligacoes`]: {
        post: {
          summary: "Registra ligação 3C (origem IA)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "external_call_id",
                    "client_id",
                    "product_id",
                    "call_technical_result_type_id",
                    "contact_outcome_type_id",
                    "result_type_id",
                    "next_action"
                  ],
                  properties: {
                    external_call_id: { type: "string" },
                    client_id: { type: "integer" },
                    product_id: { type: "integer" },
                    contact_id: { type: "integer" },
                    call_technical_result_type_id: { type: "integer" },
                    contact_outcome_type_id: { type: "integer" },
                    result_type_id: { type: "integer" },
                    next_action: { type: "object" }
                  }
                }
              }
            }
          },
          responses: {
            "201": { description: "approach_id criado" },
            "409": { description: "external_call_id duplicado" }
          }
        }
      }
    }
  };
}

/** @deprecated use build3cOpenApiDocument */
export const buildC3OpenApiDocument = build3cOpenApiDocument;

export function publicApiBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}