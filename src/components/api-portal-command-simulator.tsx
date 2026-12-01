"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SimulatorPresetId } from "@/lib/integration-api/api-portal-simulator";
import {
  SIMULATOR_PRESETS,
  buildSendCommandPreview,
  interpretApiResponse,
  validateSimulatorRequest,
  type ValidationIssue
} from "@/lib/integration-api/api-portal-simulator";

type Props = {
  initialPreset?: SimulatorPresetId;
};

const PRESET_IDS = new Set<SimulatorPresetId>(["status", "catalogos", "fila", "ligacoes", "contexto", "custom"]);

export function ApiPortalCommandSimulator({ initialPreset }: Props) {
  const applyPreset = useCallback((id: SimulatorPresetId) => {
    const p = SIMULATOR_PRESETS.find((x) => x.id === id) ?? SIMULATOR_PRESETS[0];
    setPresetId(id);
    setMethod(p.method);
    setPath(p.path);
    setQuery(p.query);
    setBody(p.body);
    setValidationIssues(null);
    setResponseStatus(null);
    setResponseBody(null);
    setResponseMeta(null);
    setRunError(null);
  }, []);

  const [presetId, setPresetId] = useState<SimulatorPresetId>(() =>
    initialPreset && PRESET_IDS.has(initialPreset) ? initialPreset : "status"
  );
  const initial = SIMULATOR_PRESETS.find((x) => x.id === (initialPreset && PRESET_IDS.has(initialPreset) ? initialPreset : "status")) ?? SIMULATOR_PRESETS[0];
  const [method, setMethod] = useState<"GET" | "POST">(initial.method);
  const [path, setPath] = useState(initial.path);
  const [query, setQuery] = useState(initial.query);
  const [body, setBody] = useState(initial.body);
  const [tokenMask, setTokenMask] = useState("••••••••••••");
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[] | null>(null);
  const [sending, setSending] = useState(false);
  const [responseStatus, setResponseStatus] = useState<number | null>(null);
  const [responseBody, setResponseBody] = useState<string | null>(null);
  const [responseMeta, setResponseMeta] = useState<{ title: string; hints: string[]; ok: boolean } | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  useEffect(() => {
    if (initialPreset && PRESET_IDS.has(initialPreset)) {
      applyPreset(initialPreset);
    }
  }, [initialPreset, applyPreset]);

  const sendPreview = useMemo(
    () =>
      buildSendCommandPreview({
        method,
        path,
        query,
        body,
        tokenMasked: tokenMask
      }),
    [method, path, query, body, tokenMask]
  );

  const receivePreview = useMemo(() => {
    if (responseBody === null && responseStatus === null) {
      return "HTTP/1.1 —\n\n(execute «Validar e enviar» para ver a resposta da API)";
    }
    const statusLine = responseStatus !== null ? `HTTP/1.1 ${responseStatus}` : "HTTP/1.1 —";
    const bodyPart = responseBody ?? "";
    return `${statusLine}\nContent-Type: application/json\n\n${bodyPart}`;
  }, [responseBody, responseStatus]);

  function runValidation(): ValidationIssue[] {
    return validateSimulatorRequest({ method, path, query, body });
  }

  async function validateAndSend() {
    setRunError(null);
    const issues = runValidation();
    setValidationIssues(issues);
    const blocking = issues.filter((i) => i.level === "error");
    if (blocking.length) return;

    setSending(true);
    setResponseStatus(null);
    setResponseBody(null);
    setResponseMeta(null);

    const tokenRes = await fetch("/api/integration-api/me/token");
    const tokenData = (await tokenRes.json()) as { token?: string | null; error?: string; token_prefix?: string };
    if (!tokenRes.ok || !tokenData.token) {
      setSending(false);
      setRunError(tokenData.error ?? "Não há token ativo. Gere «Novo token» no admin ou abra «Meu token».");
      return;
    }

    const prefix = tokenData.token_prefix?.trim();
    setTokenMask(prefix ? `…${prefix}` : "••••••••••••");

    const qs = query.trim().replace(/^\?/, "");
    const url = qs ? `${path}?${qs}` : path;

    try {
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${tokenData.token}`,
          Accept: "application/json",
          ...(method === "POST" ? { "Content-Type": "application/json" } : {})
        },
        body: method === "POST" ? body : undefined
      });

      const text = await res.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        /* texto bruto */
      }

      setResponseStatus(res.status);
      setResponseBody(formatted || "(corpo vazio)");
      const interpreted = interpretApiResponse(res.status, text);
      setResponseMeta({ title: interpreted.title, hints: interpreted.hints, ok: interpreted.ok });
    } catch (e) {
      setRunError(e instanceof Error ? e.message : "Falha de rede ao chamar a API.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="api-portal-simulator">
      <div className="api-portal-panel" style={{ marginBottom: "1rem" }}>
        <h2>Simulador de comandos</h2>
        <p className="api-portal-simulator__lead">
          Monte o <strong>comando de envio</strong> (como em HTTP), valide o JSON e veja o{" "}
          <strong>comando de recebimento</strong> (status + corpo). Só rotas{" "}
          <code>/api/v1/integrations/3c/*</code>.
        </p>

        <label className="api-portal-simulator__label" htmlFor="sim-preset">
          Modelo
        </label>
        <select
          id="sim-preset"
          className="api-portal-simulator__select"
          value={presetId}
          onChange={(e) => applyPreset(e.target.value as SimulatorPresetId)}
        >
          {SIMULATOR_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label} — {p.description}
            </option>
          ))}
        </select>
      </div>

      <div className="api-portal-simulator__grid">
        <section className="api-portal-panel api-portal-simulator__col">
          <h3 className="api-portal-simulator__h3">Comando de envio</h3>

          <SimulatorFields
            method={method}
            path={path}
            query={query}
            body={body}
            onMethod={(m) => {
              setMethod(m);
              setPresetId("custom");
            }}
            onPath={(v) => {
              setPath(v);
              setPresetId("custom");
            }}
            onQuery={(v) => {
              setQuery(v);
              setPresetId("custom");
            }}
            onBody={(v) => {
              setBody(v);
              setPresetId("custom");
            }}
          />

          <label className="api-portal-simulator__label">Pré-visualização (Bearer mascarado)</label>
          <pre className="api-portal-simulator__preview">{sendPreview}</pre>

          <div className="api-portal-simulator__actions">
            <button type="button" className="api-portal-simulator__btn" disabled={sending} onClick={() => setValidationIssues(runValidation())}>
              Só validar
            </button>
            <button type="button" className="login-submit" style={{ width: "auto" }} disabled={sending} onClick={() => void validateAndSend()}>
              {sending ? "Enviando…" : "Validar e enviar"}
            </button>
          </div>
        </section>

        <section className="api-portal-panel api-portal-simulator__col">
          <h3 className="api-portal-simulator__h3">Comando de recebimento</h3>

          {validationIssues && validationIssues.length > 0 ? (
            <ValidationList issues={validationIssues} />
          ) : validationIssues ? (
            <div className="api-portal-simulator__ok">Validação local OK — pode enviar.</div>
          ) : null}

          {runError ? <div className="login-error">{runError}</div> : null}

          {responseMeta ? (
            <div
              className={
                responseMeta.ok
                  ? "api-portal-simulator__result api-portal-simulator__result--ok"
                  : "api-portal-simulator__result api-portal-simulator__result--err"
              }
            >
              <strong>{responseMeta.title}</strong>
              <ul>
                {responseMeta.hints.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <pre className="api-portal-simulator__preview api-portal-simulator__preview--tall">{receivePreview}</pre>
        </section>
      </div>
    </div>
  );
}

function SimulatorFields({
  method,
  path,
  query,
  body,
  onMethod,
  onPath,
  onQuery,
  onBody
}: {
  method: "GET" | "POST";
  path: string;
  query: string;
  body: string;
  onMethod: (m: "GET" | "POST") => void;
  onPath: (v: string) => void;
  onQuery: (v: string) => void;
  onBody: (v: string) => void;
}) {
  return (
    <>
      <div className="api-portal-simulator__row">
        <label className="api-portal-simulator__label" htmlFor="sim-method">
          Método
        </label>
        <select
          id="sim-method"
          className="api-portal-simulator__select api-portal-simulator__select--short"
          value={method}
          onChange={(e) => onMethod(e.target.value as "GET" | "POST")}
        >
          <option value="GET">GET</option>
          <option value="POST">POST</option>
        </select>
      </div>

      <label className="api-portal-simulator__label" htmlFor="sim-path">
        Path
      </label>
      <input id="sim-path" className="api-portal-simulator__input" value={path} onChange={(e) => onPath(e.target.value)} spellCheck={false} />

      <label className="api-portal-simulator__label" htmlFor="sim-query">
        Query string
      </label>
      <input
        id="sim-query"
        className="api-portal-simulator__input"
        placeholder="product_id=1&limit=5"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        spellCheck={false}
      />

      {method === "POST" ? (
        <>
          <label className="api-portal-simulator__label" htmlFor="sim-body">
            Corpo JSON
          </label>
          <textarea
            id="sim-body"
            className="api-portal-simulator__textarea"
            rows={14}
            value={body}
            onChange={(e) => onBody(e.target.value)}
            spellCheck={false}
          />
        </>
      ) : null}
    </>
  );
}

function ValidationList({ issues }: { issues: ValidationIssue[] }) {
  const errors = issues.filter((i) => i.level === "error");
  const warns = issues.filter((i) => i.level === "warn");
  return (
    <div className="api-portal-simulator__validation">
      {errors.length > 0 ? (
        <>
          <p className="api-portal-simulator__validation-title">Corrija antes de enviar:</p>
          <ul className="api-portal-simulator__validation-list api-portal-simulator__validation-list--error">
            {errors.map((i, idx) => (
              <li key={`e-${idx}`}>
                {i.field ? (
                  <>
                    <code>{i.field}</code>: {i.message}
                  </>
                ) : (
                  i.message
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {warns.length > 0 ? (
        <>
          <p className="api-portal-simulator__validation-title">Avisos:</p>
          <ul className="api-portal-simulator__validation-list api-portal-simulator__validation-list--warn">
            {warns.map((i, idx) => (
              <li key={`w-${idx}`}>{i.message}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}