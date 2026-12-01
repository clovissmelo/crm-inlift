/**
 * Smoke test da API 3C. Uso:
 *   set C3_API_TOKEN=...
 *   set C3_BASE_URL=https://crm-inlift.vercel.app
 *   node scripts/c3-api-smoke.mjs
 */

const base = (process.env.C3_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const token = process.env.C3_API_TOKEN?.trim();
const productId = process.env.C3_PRODUCT_ID ?? "1";

if (!token) {
  console.error("Defina C3_API_TOKEN.");
  process.exit(1);
}

async function req(path, init = {}) {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(init.headers ?? {})
    }
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

async function main() {
  const steps = [
    ["GET /status", () => req("/api/v1/integrations/3c/status")],
    ["GET /catalogos", () => req("/api/v1/integrations/3c/catalogos")],
    [
      "GET /fila-prospeccao",
      () => req(`/api/v1/integrations/3c/fila-prospeccao?product_id=${productId}&limit=3`)
    ]
  ];

  let failed = false;
  for (const [label, fn] of steps) {
    const { status, body } = await fn();
    const ok = status >= 200 && status < 300;
    console.log(`${ok ? "OK" : "FAIL"} ${label} → HTTP ${status}`);
    if (!ok) {
      console.log(body);
      failed = true;
    }
  }

  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});