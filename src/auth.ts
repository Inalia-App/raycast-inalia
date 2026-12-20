import { OAuth } from "@raycast/api";
import { z } from "zod";

const clientId = "6c0cdce1-dc5f-4f63-8936-96b449adf85f";
const vault = new OAuth.PKCEClient({
  providerName: "Inalia",
  providerIcon: "inalia.png",
  providerId: "inalia-api",
  redirectMethod: OAuth.RedirectMethod.Web,
});
const tokens = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_in: z.number(),
  scope: z.string().optional(),
});

export class LoginRequired extends Error {
  constructor() {
    super("Run Log in to Inalia to connect your account.");
  }
}

export const disconnect = () => vault.removeTokens();

async function grant(params: Record<string, string>) {
  const res = await fetch("https://oauth.inalia.app/oauth/token", {
    method: "POST",
    redirect: "error",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({ client_id: clientId, ...params }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    if (params.grant_type === "refresh_token" && (res.status === 400 || res.status === 401)) {
      const failure = await res.json().catch(() => null);
      if (failure?.error === "invalid_grant" || failure?.error === "invalid_client") {
        await disconnect();
        throw new LoginRequired();
      }
    }
    throw new Error(`Inalia authorization failed (HTTP ${res.status}). Please try again.`);
  }
  const result = tokens.parse(await res.json());
  await vault.setTokens(result);
  return result.access_token;
}

// Only the explicit login command may open browser consent.
export async function authorize() {
  const request = await vault.authorizationRequest({
    endpoint: "https://api.inalia.app/oauth/connect",
    clientId,
    scope: "api:read api:write api:audience",
  });
  const { authorizationCode } = await vault.authorize(request);
  await grant({
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    redirect_uri: request.redirectURI,
  });
}

async function session() {
  const cached = await vault.getTokens();
  if (cached && !cached.isExpired()) return cached.accessToken;
  if (!cached?.refreshToken) throw new LoginRequired();
  return grant({ grant_type: "refresh_token", refresh_token: cached.refreshToken });
}

let pending: Promise<string> | undefined;
export function access() {
  return (pending ??= session().finally(() => {
    pending = undefined;
  }));
}
