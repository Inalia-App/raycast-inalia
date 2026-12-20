import { LocalStorage, OAuth } from "@raycast/api";
import { z } from "zod";

const issuer = "https://oauth.inalia.app/oauth";
const redirect = "https://raycast.com/redirect?packageName=Extension";
const key = "oauth-client";
const tokens = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_in: z.number(),
  scope: z.string().optional(),
});

export class LoginRequired extends Error {
  constructor(command = "Log in to Inalia") {
    super(`Run ${command} to connect your Inalia account.`);
  }
}

async function registerPresenter() {
  const res = await fetch(`${issuer}/register`, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_name: "Inalia for Raycast",
      redirect_uris: [redirect],
      token_endpoint_auth_method: "none",
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error("Inalia could not register Raycast. Try again later.");
  const { client_id } = z.object({ client_id: z.string() }).parse(await res.json());
  await LocalStorage.setItem(key, client_id);
  return client_id;
}

// Passport separates API and MCP grants. Never share credentials or pending exchanges across them.
function session(providerId: string, scope: string, fixedClient?: string) {
  const vault = new OAuth.PKCEClient({
    providerName: fixedClient ? "Inalia – Manage Talks" : "Inalia",
    providerIcon: "inalia.png",
    providerId,
    redirectMethod: OAuth.RedirectMethod.Web,
  });
  const command = fixedClient ? "Manage Talks" : "Log in to Inalia";
  async function clear() {
    await vault.removeTokens();
    if (!fixedClient) await LocalStorage.removeItem(key);
  }
  async function grant(client: string, params: Record<string, string>) {
    const res = await fetch(`${issuer}/token`, {
      method: "POST",
      redirect: "error",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({ client_id: client, ...params }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      if (params.grant_type === "refresh_token" && (res.status === 400 || res.status === 401)) {
        const failure = await res.json().catch(() => null);
        if (failure?.error === "invalid_grant" || failure?.error === "invalid_client") {
          await clear();
          throw new LoginRequired(command);
        }
      }
      throw new Error(`Inalia authorization failed (HTTP ${res.status}). Please try again.`);
    }
    const result = tokens.parse(await res.json());
    await vault.setTokens(result);
    return result.access_token;
  }
  async function authorize(interactive: boolean) {
    const cached = await vault.getTokens();
    if (cached && !cached.isExpired()) return cached.accessToken;
    if (cached?.refreshToken) {
      const client = fixedClient ?? (await LocalStorage.getItem<string>(key));
      if (client) return grant(client, { grant_type: "refresh_token", refresh_token: cached.refreshToken });
    }
    if (!interactive) throw new LoginRequired(command);
    const clientId = fixedClient ?? (await registerPresenter());
    const request = await vault.authorizationRequest({
      endpoint: "https://api.inalia.app/oauth/mcp/authorize",
      clientId,
      scope,
    });
    const { authorizationCode } = await vault.authorize(request);
    return grant(clientId, {
      grant_type: "authorization_code",
      code: authorizationCode,
      code_verifier: request.codeVerifier,
      redirect_uri: request.redirectURI,
    });
  }
  let pending: Promise<string> | undefined;
  function access(interactive = true) {
    return (pending ??= authorize(interactive).finally(() => {
      pending = undefined;
    }));
  }
  return { access, clear };
}

export const { access, clear: disconnect } = session("inalia-mcp", "mcp:read mcp:write");
export const management = session("inalia-api", "api:read api:write", "6c0cdce1-dc5f-4f63-8936-96b449adf85f");
