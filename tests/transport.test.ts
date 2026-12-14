import { afterEach, expect, it, vi } from "vitest";
import { access, disconnect, management } from "../src/auth";
import { call, connectPresenter, getTalk, inbox } from "../src/api";
const mocks = vi.hoisted(() => ({
  getTokens: vi.fn(),
  setTokens: vi.fn(),
  removeTokens: vi.fn(),
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  authorizationRequest: vi.fn(),
  authorize: vi.fn(),
}));
vi.mock("@raycast/api", () => ({
  LocalStorage: mocks,
  OAuth: {
    RedirectMethod: { Web: "web" },
    PKCEClient: class {
      authorizationRequest = mocks.authorizationRequest;
      authorize = mocks.authorize;
      getTokens = mocks.getTokens;
      setTokens = mocks.setTokens;
      removeTokens = mocks.removeTokens;
    },
  },
}));
const redirectURI = "https://raycast.com/redirect?packageName=Extension";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it("never opens the browser during menu bar refresh", async () => {
  await expect(access(false)).rejects.toThrow("Log in to Inalia");
  expect(mocks.authorize).not.toHaveBeenCalled();
});
it("uses Raycast PKCE and exchanges the matching verifier once", async () => {
  mocks.authorizationRequest.mockResolvedValue({ redirectURI, codeVerifier: "verifier" });
  mocks.authorize.mockResolvedValue({ authorizationCode: "auth-code" });
  const http = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith("/register")) {
      expect(JSON.parse(String(options.body)).redirect_uris).toEqual([redirectURI]);
      return Response.json({ client_id: "test-client" });
    }
    const form = new URLSearchParams(String(options.body));
    expect(form.get("redirect_uri")).toBe(redirectURI);
    expect(form.get("code")).toBe("auth-code");
    expect(form.get("code_verifier")).toBe("verifier");
    return Response.json({ access_token: "test-access", refresh_token: "test-refresh", expires_in: 3600 });
  });
  vi.stubGlobal("fetch", http);
  expect(await Promise.all([access(), access()])).toEqual(["test-access", "test-access"]);
  expect(mocks.authorizationRequest).toHaveBeenCalledWith(
    expect.objectContaining({ clientId: "test-client", scope: "mcp:read mcp:write" }),
  );
  expect(http).toHaveBeenCalledTimes(2);
  expect(mocks.setTokens).toHaveBeenCalledOnce();
  await disconnect();
  expect(mocks.removeTokens).toHaveBeenCalledOnce();
});
it("uses the registered public client for Manage Talks without registering or mixing scopes", async () => {
  const clientId = "6c0cdce1-dc5f-4f63-8936-96b449adf85f";
  mocks.authorizationRequest.mockResolvedValue({ redirectURI, codeVerifier: "api-verifier" });
  mocks.authorize.mockResolvedValue({ authorizationCode: "api-code" });
  const http = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe("https://oauth.inalia.app/oauth/token");
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
      client_id: clientId,
      grant_type: "authorization_code",
      code: "api-code",
      code_verifier: "api-verifier",
      redirect_uri: redirectURI,
    });
    return Response.json({ access_token: "api-access", refresh_token: "refresh", expires_in: 3600 });
  });
  vi.stubGlobal("fetch", http);
  expect(await management.access()).toBe("api-access");
  expect(mocks.authorizationRequest).toHaveBeenCalledWith(
    expect.objectContaining({ clientId, scope: "api:read api:write" }),
  );
  expect(http).toHaveBeenCalledOnce();
  expect(mocks.setItem).not.toHaveBeenCalled();
});
it("verifies an existing login without opening the browser or listing every talk", async () => {
  mocks.getTokens.mockResolvedValue({ accessToken: "valid", isExpired: () => false });
  const http = vi.fn(async (_url: string, init: RequestInit) => {
    expect(JSON.parse(String(init.body)).params).toEqual({
      name: "query_talks",
      arguments: { action: "list", per_page: 1 },
    });
    return Response.json({ result: { structuredContent: { talks: [] } } });
  });
  vi.stubGlobal("fetch", http);
  await connectPresenter();
  expect(http).toHaveBeenCalledOnce();
  expect(mocks.authorize).not.toHaveBeenCalled();
  expect(mocks.removeTokens).not.toHaveBeenCalled();
});
it.each([401, 403, 503])("reconnects only on rejected credentials (HTTP %i)", async (status) => {
  mocks.getTokens.mockResolvedValueOnce({ accessToken: "test", isExpired: () => false });
  const http = vi.fn(async () => new Response(null, { status }));
  vi.stubGlobal("fetch", http);
  await expect(connectPresenter()).rejects.toThrow();
  expect(mocks.removeTokens).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  expect(http).toHaveBeenCalledTimes(status === 401 ? 2 : 1);
  if (status === 401)
    expect(http).toHaveBeenLastCalledWith("https://oauth.inalia.app/oauth/register", expect.anything());
});
it("routes rejected refresh tokens to login without prompting in the menu bar", async () => {
  mocks.getTokens.mockResolvedValue({ refreshToken: "old", isExpired: () => true });
  mocks.getItem.mockResolvedValue("client");
  vi.stubGlobal("fetch", async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  await expect(access(false)).rejects.toThrow("Log in to Inalia");
  expect(mocks.authorize).not.toHaveBeenCalled();
});
it("rotates expired credentials without opening a browser", async () => {
  mocks.getTokens.mockResolvedValue({ refreshToken: "old", isExpired: () => true });
  mocks.getItem.mockResolvedValue("client");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ access_token: "access", refresh_token: "rotated", expires_in: 1200 })),
  );
  expect(await access(false)).toBe("access");
  expect(mocks.setTokens).toHaveBeenCalledWith(expect.objectContaining({ refresh_token: "rotated" }));
  expect(mocks.authorize).not.toHaveBeenCalled();
});
it("loads every MCP page with the talk ID", async () => {
  mocks.getTokens.mockResolvedValue({ accessToken: "test", isExpired: () => false });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options: RequestInit) => {
      expect(url).toBe("https://mcp.inalia.app/mcp");
      expect(new Headers(options.headers).get("X-Inalia-Client")).toBe("raycast");
      const { params } = JSON.parse(String(options.body));
      expect(params.name).toBe("query_results");
      expect(params.arguments.talk_id).toBe(17);
      return Response.json({
        result: {
          structuredContent: {
            pagination: { last_page: 2, total: 2 },
            items: [{ id: params.arguments.page, question: "Hello", highlighted: false, votes_count: 1 }],
          },
        },
      });
    }),
  );
  expect((await inbox(17)).map((q) => q.id)).toEqual([1, 2]);
});
it("reloads the selected talk by database ID with updated presentation controls", async () => {
  mocks.getTokens.mockResolvedValue({ accessToken: "test", isExpired: () => false });
  const talk = {
    id: 17,
    number: 2,
    title: "CSS Grid",
    scheduled_at: "2030-05-04",
    state: "disabled",
    demo_mode: false,
    audience_questions_enabled: true,
    live_reactions_enabled: true,
    feedback_enabled: false,
    urls: {
      admin: "https://example.com/admin",
      tiny_overview: "https://example.com/o/17",
      tiny_feedback: "https://example.com/f/17",
    },
  };
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    expect(JSON.parse(String(options.body)).params).toEqual({
      name: "query_talks",
      arguments: { action: "get", talk_id: 17 },
    });
    return Response.json({ result: { structuredContent: { talk } } });
  });
  expect(await getTalk(17)).toEqual(talk);
  Object.assign(talk, { state: "running", demo_mode: true, feedback_enabled: true });
  expect(await getTalk(17)).toEqual(talk);
});
it("does not retry uncertain writes", async () => {
  mocks.getTokens.mockResolvedValue({ accessToken: "test", isExpired: () => false });
  const http = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", http);
  await expect(call("manage_questions", { action: "create" })).rejects.toThrow("503");
  expect(http).toHaveBeenCalledOnce();
});
