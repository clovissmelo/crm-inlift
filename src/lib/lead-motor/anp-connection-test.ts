import { fetchAnpMunicipalityPage } from "@/lib/lead-motor/anp";
import { ANP_API_BASE, REQUEST_TIMEOUT_MS } from "@/lib/lead-motor/motor-config";

export type AnpConnectionProbe = {
  ok: boolean;
  name: string;
  detail: string;
  latency_ms: number;
};

export type AnpConnectionTestResult = {
  ok: boolean;
  message: string;
  probes: AnpConnectionProbe[];
};

/** Cidade pequena e estável só para ping da API pública de revendedores. */
const RETAIL_PROBE = { uf: "RS", municipio: "CANOAS", label: "Canoas/RS" };

async function probeRetailApi(): Promise<AnpConnectionProbe> {
  const started = Date.now();
  try {
    const page = await fetchAnpMunicipalityPage(RETAIL_PROBE.municipio, RETAIL_PROBE.uf, 1);
    const latency_ms = Date.now() - started;
    const rows = page.data.length;
    return {
      ok: true,
      name: "Revendedores (API pública)",
      detail: `OK em ${latency_ms} ms — ${rows} registro(s) na 1ª página (${RETAIL_PROBE.label}). Base: ${ANP_API_BASE}`,
      latency_ms
    };
  } catch (e) {
    const latency_ms = Date.now() - started;
    const msg = e instanceof Error ? e.message : "Falha desconhecida";
    return {
      ok: false,
      name: "Revendedores (API pública)",
      detail: `Falhou em ${latency_ms} ms — ${msg}. URL: ${ANP_API_BASE}`,
      latency_ms
    };
  }
}

async function probeDistributorsCsv(): Promise<AnpConnectionProbe> {
  const started = Date.now();
  const url = process.env.ANP_DISTRIBUTORS_DATA_URL?.trim();
  if (!url) {
    return {
      ok: true,
      name: "Distribuidoras (CSV)",
      detail: "ANP_DISTRIBUTORS_DATA_URL não configurada — etapa de distribuidoras fica indisponível (esperado se só usa postos).",
      latency_ms: 0
    };
  }
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "text/csv,text/plain,*/*", "User-Agent": "InliftCRM/1.0" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const latency_ms = Date.now() - started;
    if (!res.ok) {
      return {
        ok: false,
        name: "Distribuidoras (CSV)",
        detail: `HTTP ${res.status} em ${latency_ms} ms — ${url}`,
        latency_ms
      };
    }
    const text = await res.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim()).length;
    return {
      ok: true,
      name: "Distribuidoras (CSV)",
      detail: `OK em ${latency_ms} ms — ~${lines} linha(s) no CSV.`,
      latency_ms
    };
  } catch (e) {
    const latency_ms = Date.now() - started;
    const msg = e instanceof Error ? e.message : "Falha desconhecida";
    return {
      ok: false,
      name: "Distribuidoras (CSV)",
      detail: `Falhou em ${latency_ms} ms — ${msg}`,
      latency_ms
    };
  }
}

/** Testa API de revendedores e, se houver, o CSV de distribuidoras. */
export async function testAnpConnection(): Promise<AnpConnectionTestResult> {
  const probes = await Promise.all([probeRetailApi(), probeDistributorsCsv()]);
  const retail = probes[0]!;
  const ok = retail.ok;
  const failed = probes.filter((p) => !p.ok);
  const message = ok
    ? failed.length
      ? `API de revendedores OK. Atenção: ${failed.map((p) => p.name).join(", ")}.`
      : "Conexão ANP OK (revendedores)."
    : `Falha na API de revendedores ANP. ${retail.detail}`;
  return { ok, message, probes };
}
