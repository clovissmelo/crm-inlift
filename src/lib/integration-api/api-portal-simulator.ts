import { z } from "zod";
import { c3LigacaoSchema } from "@/lib/integration-api/c3-schema";
import { INTEGRATION_3C_API_PREFIX } from "@/lib/integration-api/integration-3c-api-path";

export type SimulatorPresetId =
  | "status"
  | "catalogos"
  | "fila"
  | "ligacoes"
  | "contexto"
  | "custom";

export type SimulatorPreset = {
  id: SimulatorPresetId;
  label: string;
  description: string;
  method: "GET" | "POST";
  path: string;
  query: string;
  body: string;
};

const LIGACAO_EXAMPLE = `{
  "external_call_id": "simulador-${"{"}timestamp${"}"}",
  "client_id": 1,
  "product_id": 1,
  "channel": "call",
  "occurred_at": "${new Date(0).toISOString().replace("1970", "____")}",
  "call_technical_result_type_id": 1,
  "contact_outcome_type_id": 1,
  "result_type_id": 1,
  "duration_seconds": 0,
  "summary": "Teste via simulador do portal — não usar em produção sem ajustar IDs do catálogo.",
  "next_action": { "type": "none" }
}`.replace(`"simulador-${"{"}timestamp${"}"}"`, `"simulador-exemplo"`).replace(
  new Date(0).toISOString().replace("1970", "____"),
  new Date().toISOString()
);

export const SIMULATOR_PRESETS: SimulatorPreset[] = [
  {
    id: "status",
    label: "GET /status",
    description: "Confere se o Bearer está aceito pela API.",
    method: "GET",
    path: `${INTEGRATION_3C_API_PREFIX}/status`,
    query: "",
    body: ""
  },
  {
    id: "catalogos",
    label: "GET /catalogos",
    description: "Lista IDs de resultados, produtos e associações.",
    method: "GET",
    path: `${INTEGRATION_3C_API_PREFIX}/catalogos`,
    query: "",
    body: ""
  },
  {
    id: "fila",
    label: "GET /fila-prospeccao",
    description: "Consulta fila — product_id é obrigatório na query.",
    method: "GET",
    path: `${INTEGRATION_3C_API_PREFIX}/fila-prospeccao`,
    query: "product_id=1&limit=5",
    body: ""
  },
  {
    id: "contexto",
    label: "GET /clientes/{id}/contexto-discagem",
    description: "Telefones elegíveis e sugestão de discagem para um cliente.",
    method: "GET",
    path: `${INTEGRATION_3C_API_PREFIX}/clientes/1/contexto-discagem`,
    query: "",
    body: ""
  },
  {
    id: "ligacoes",
    label: "POST /ligacoes",
    description: "Registra ligação — valida o JSON contra o mesmo esquema da API.",
    method: "POST",
    path: `${INTEGRATION_3C_API_PREFIX}/ligacoes`,
    query: "",
    body: LIGACAO_EXAMPLE
  },
  {
    id: "custom",
    label: "Personalizado",
    description: "Monte método, path e corpo manualmente (somente rotas 3C).",
    method: "GET",
    path: `${INTEGRATION_3C_API_PREFIX}/status`,
    query: "",
    body: ""
  }
];

export type ValidationIssue = {
  level: "error" | "warn";
  field?: string;
  message: string;
};

function zodIssuesToValidation(issues: z.ZodIssue[]): ValidationIssue[] {
  return issues.map((i) => ({
    level: "error" as const,
    field: i.path.length ? i.path.join(".") : undefined,
    message: i.message
  }));
}

function normalizePath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http")) {
    try {
      return new URL(trimmed).pathname;
    } catch {
      return trimmed;
    }
  }
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

const ALLOWED_PREFIX = INTEGRATION_3C_API_PREFIX;

export function validateSimulatorRequest(input: {
  method: string;
  path: string;
  query: string;
  body: string;
}): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const method = input.method.toUpperCase();
  const path = normalizePath(input.path);
  const query = input.query.trim().replace(/^\?/, "");
  const body = input.body.trim();

  if (method !== "GET" && method !== "POST") {
    issues.push({ level: "error", message: "Use apenas GET ou POST neste simulador." });
  }

  if (!path) {
    issues.push({ level: "error", field: "path", message: "Informe o path da rota (ex.: /api/v1/integrations/3c/status)." });
  } else if (!path.startsWith(ALLOWED_PREFIX)) {
    issues.push({
      level: "error",
      field: "path",
      message: `O path deve começar com ${ALLOWED_PREFIX} — por segurança não chamamos outras rotas do CRM.`
    });
  } else if (path.includes("..")) {
    issues.push({ level: "error", field: "path", message: "Path inválido (sequência .. não permitida)." });
  }

  if (method === "GET" && body) {
    issues.push({
      level: "warn",
      field: "body",
      message: "GET não envia corpo JSON — o conteúdo do campo corpo será ignorado."
    });
  }

  if (method === "POST" && !body) {
    issues.push({ level: "error", field: "body", message: "POST exige um corpo JSON." });
  }

  if (body) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "JSON inválido";
      issues.push({
        level: "error",
        field: "body",
        message: `Corpo não é JSON válido: ${msg}. Verifique vírgulas, aspas e chaves.`
      });
      parsed = undefined;
    }

    if (parsed !== undefined && method === "POST" && path.endsWith("/ligacoes")) {
      const parsedLig = c3LigacaoSchema.safeParse(parsed);
      if (!parsedLig.success) {
        issues.push(...zodIssuesToValidation(parsedLig.error.issues));
        issues.push({
          level: "warn",
          message:
            "Dica: rode GET /catalogos para obter IDs válidos de resultados técnicos, contato e comercial; use GET /fila-prospeccao para client_id."
        });
      } else if (!parsedLig.data.product_id) {
        issues.push({ level: "error", field: "product_id", message: "product_id é obrigatório no POST /ligacoes." });
      }
    }
  }

  if (method === "GET" && path.endsWith("/fila-prospeccao")) {
    const params = new URLSearchParams(query);
    const productId = params.get("product_id");
    if (!productId || !Number.isFinite(Number(productId))) {
      issues.push({
        level: "error",
        field: "query",
        message: "Inclua product_id na query (ex.: product_id=1). É obrigatório para a fila."
      });
    }
  }

  if (method === "GET" && path.includes("/clientes/") && path.endsWith("/contexto-discagem")) {
    const match = /\/clientes\/(\d+)\/contexto-discagem/.exec(path);
    if (!match) {
      issues.push({
        level: "error",
        field: "path",
        message: "Use /clientes/{id numérico}/contexto-discagem — substitua {id} pelo ID do lead."
      });
    } else if (!Number.isFinite(Number(match[1])) || Number(match[1]) <= 0) {
      issues.push({ level: "error", field: "path", message: "ID do cliente deve ser um número inteiro positivo." });
    }
  }

  return issues;
}

export function buildSendCommandPreview(input: {
  method: string;
  path: string;
  query: string;
  body: string;
  tokenMasked: string;
}): string {
  const method = input.method.toUpperCase();
  const path = normalizePath(input.path);
  const qs = input.query.trim().replace(/^\?/, "");
  const target = qs ? `${path}?${qs}` : path;
  const lines = [`${method} ${target}`, `Authorization: Bearer ${input.tokenMasked}`, `Accept: application/json`];
  if (method === "POST") {
    lines.push(`Content-Type: application/json`);
    if (input.body.trim()) {
      lines.push("");
      try {
        lines.push(JSON.stringify(JSON.parse(input.body), null, 2));
      } catch {
        lines.push(input.body.trim());
      }
    }
  }
  return lines.join("\n");
}

export function interpretApiResponse(status: number, bodyText: string): {
  ok: boolean;
  title: string;
  hints: string[];
  parsed: unknown;
} {
  let parsed: unknown = null;
  try {
    parsed = bodyText ? JSON.parse(bodyText) : null;
  } catch {
    parsed = bodyText;
  }

  const hints: string[] = [];
  const errObj = parsed && typeof parsed === "object" && "error" in parsed ? String((parsed as { error: unknown }).error) : null;

  if (status === 401) {
    hints.push("O Bearer está ausente, revogado ou incorreto. Abra «Meu token» e copie o token ativo.");
    hints.push("Confirme que o header é exatamente: Authorization: Bearer {seu_token}");
  } else if (status === 400) {
    hints.push(errObj ? `A API recusou o payload: ${errObj}` : "Requisição malformada (400).");
    if (status === 400 && errObj?.includes("product_id")) {
      hints.push("Em POST /ligacoes e GET /fila-prospeccao o product_id precisa ser um número válido do CRM.");
    }
  } else if (status === 403) {
    hints.push("Sem permissão para esta operação com este usuário de integração.");
  } else if (status === 404) {
    hints.push("Rota ou recurso não encontrado — confira o path e IDs (cliente, etc.).");
  } else if (status === 201 || status === 200) {
    hints.push("Comando aceito pela API. Compare o JSON de resposta com o esperado na documentação.");
  } else if (status >= 500) {
    hints.push("Erro interno no servidor. Se persistir, contate o administrador Inlift.");
  }

  const title =
    status === 401
      ? "Não autenticado"
      : status === 400
        ? "Comando rejeitado (dados inválidos)"
        : status >= 200 && status < 300
          ? "Resposta OK"
          : status >= 400
            ? `Erro HTTP ${status}`
            : `HTTP ${status}`;

  return { ok: status >= 200 && status < 300, title, hints, parsed };
}