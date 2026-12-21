import { getApi4comConfig } from "@/lib/api4com/config";
import { fetchApi4comExtensionsWithToken } from "@/lib/api4com/fetch-extensions-detail";
import { normalizeApi4comExtension } from "@/lib/api4com/phone";
import { normalizeSipDomain } from "@/lib/api4com/sip-domain-shared";
import { getApi4comTokenPolicy } from "@/lib/api4com/token-policy";
import { normalizeApi4comApiToken } from "@/lib/api4com/token-normalize";
import {
  resolveApi4comApiTokenForUser,
  resolveApi4comTokenForAdminApiOperations
} from "@/lib/api4com/user-token";
import { get } from "@/lib/db";
import type { User } from "@/lib/types";

export type LiveSipCredentials = {
  domain: string | null;
  username: string;
  password: string;
};

type SippulseRamal = {
  domain: string | null;
  username: string;
  password: string | null;
};

async function readStoredUserToken(userId: number): Promise<string | null> {
  const row = await get<{ api4com_api_token: string | null }>(
    "SELECT api4com_api_token FROM users WHERE id = @id",
    { id: userId }
  );
  const raw = row?.api4com_api_token?.trim();
  return raw ? normalizeApi4comApiToken(raw) : null;
}

function parseSippulsePayload(payload: unknown): SippulseRamal | null {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { data?: unknown }).data)
      ? ((payload as { data: unknown[] }).data)
      : [];

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as { gateway?: unknown; metadata?: unknown };
    if (String(row.gateway ?? "") !== "sippulse") continue;
    const meta = row.metadata && typeof row.metadata === "object" ? (row.metadata as Record<string, unknown>) : null;
    if (!meta) continue;
    const username = normalizeApi4comExtension(String(meta.username ?? meta.ramal ?? ""));
    if (!username) continue;
    const passwordRaw = meta.password ?? meta.senha;
    const password = passwordRaw != null ? String(passwordRaw).trim() : "";
    const domainRaw = meta.domain != null ? String(meta.domain).trim() : "";
    return {
      domain: domainRaw ? normalizeSipDomain(domainRaw) : null,
      username,
      password: password || null
    };
  }
  return null;
}

async function fetchSippulseRamal(apiToken: string): Promise<SippulseRamal | null> {
  const cfg = await getApi4comConfig();
  const url = new URL(`${cfg.baseUrl}/api/v1/integrations`);
  url.searchParams.set("filter[where][gateway]", "sippulse");
  const res = await fetch(url, {
    headers: { Authorization: apiToken, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000)
  });
  if (!res.ok) return null;
  const body = (await res.json().catch(() => null)) as unknown;
  return parseSippulsePayload(body);
}

async function credentialsFromExtensionList(
  apiToken: string,
  extension: string
): Promise<LiveSipCredentials | null> {
  const listed = await fetchApi4comExtensionsWithToken(apiToken);
  if (!listed.ok) return null;
  const row = listed.extensions.find((item) => normalizeApi4comExtension(item.ramal ?? "") === extension);
  const password = row?.senha?.trim();
  if (!row || !password) return null;
  const domain = row.domain?.trim() ? normalizeSipDomain(row.domain) : listed.sip_domain;
  return { domain, username: extension, password };
}

/**
 * Senha e domínio SIP atuais do ramal na API4COM.
 * A senha do portal pode mudar; o valor salvo no CRM sozinho não basta para registrar.
 */
export async function fetchLiveSipCredentials(input: {
  sessionUser: User;
  targetUserId: number;
  extension: string;
}): Promise<LiveSipCredentials | { mismatch: string } | null> {
  const tokens: string[] = [];
  const personal = await readStoredUserToken(input.targetUserId);
  if (personal) tokens.push(personal);

  const policy = await getApi4comTokenPolicy();
  if (policy === "per_bdr") {
    const targetToken = await resolveApi4comApiTokenForUser(input.targetUserId);
    if (targetToken) tokens.push(targetToken);
  }

  if (input.sessionUser.roles.includes("admin")) {
    const adminToken = await resolveApi4comTokenForAdminApiOperations(input.sessionUser.id);
    if (adminToken) tokens.push(adminToken);
  } else {
    const ownToken = await resolveApi4comApiTokenForUser(input.sessionUser.id);
    if (ownToken) tokens.push(ownToken);
  }

  const uniqueTokens = [...new Set(tokens.filter(Boolean))];
  let personalMismatch: string | null = null;

  for (const token of uniqueTokens) {
    try {
      const sippulse = await fetchSippulseRamal(token);
      if (sippulse?.password) {
        if (sippulse.username !== input.extension) {
          if (token === personal) {
            personalMismatch = `O ramal cadastrado (${input.extension}) não confere com o ramal do token deste usuário (${sippulse.username}).`;
          }
        } else {
          return {
            domain: sippulse.domain,
            username: sippulse.username,
            password: sippulse.password
          };
        }
      }
    } catch {
      /* tenta a lista de ramais */
    }

    try {
      const fromList = await credentialsFromExtensionList(token, input.extension);
      if (fromList) return fromList;
    } catch {
      /* mantém a senha já salva no CRM */
    }
  }

  if (personalMismatch) return { mismatch: personalMismatch };
  return null;
}
