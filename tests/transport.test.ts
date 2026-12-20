import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { access, disconnect } from "../src/auth";
import { call, getTalk, inbox } from "../src/api";
const mocks = vi.hoisted(() => ({
  getTokens: vi.fn(),
  setTokens: vi.fn(),
  removeTokens: vi.fn(),
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  open: vi.fn(),
}));
vi.mock("@raycast/api", () => ({
  LocalStorage: mocks,
  open: mocks.open,
  OAuth: {
    RedirectMethod: { Web: "web" },
    PKCEClient: class {
      getTokens = mocks.getTokens;
      setTokens = mocks.setTokens;
      removeTokens = mocks.removeTokens;
    },
  },
}));
const realFetch = globalThis.fetch;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it("never opens the browser during menu bar refresh", async () => {
  await expect(access(false)).rejects.toThrow("Search Talks");
  expect(mocks.open).not.toHaveBeenCalled();
});
it("checks loopback state and exchanges a matching PKCE verifier once", async () => {
  let redirect = "",
    challenge = "";
  const http = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith("/register")) {
      redirect = JSON.parse(String(options.body)).redirect_uris[0];
      return Response.json({ client_id: "test-client" });
    }
    const form = new URLSearchParams(String(options.body));
    expect(form.get("redirect_uri")).toBe(redirect);
    expect(form.get("code")).toBe("auth-code");
    expect(createHash("sha256").update(form.get("code_verifier")!).digest("base64url")).toBe(challenge);
    return Response.json({ access_token: "test-access", refresh_token: "test-refresh", expires_in: 3600 });
  });
  vi.stubGlobal("fetch", http);
  mocks.open.mockImplementation(async (url: string) => {
    const params = new URL(url).searchParams;
    challenge = params.get("code_challenge")!;
    expect(params.get("redirect_uri")).toBe(redirect);
    expect(new URL(redirect).hostname).toBe("127.0.0.1");
    expect((await realFetch(`${redirect}?code=wrong&state=wrong`)).status).toBe(400);
    await realFetch(`${redirect}?code=auth-code&state=${params.get("state")}`);
  });
  expect(await Promise.all([access(), access()])).toEqual(["test-access", "test-access"]);
  expect(http).toHaveBeenCalledTimes(2);
  expect(mocks.setTokens).toHaveBeenCalledOnce();
  await disconnect();
  expect(mocks.removeTokens).toHaveBeenCalledOnce();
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
  expect(mocks.open).not.toHaveBeenCalled();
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
