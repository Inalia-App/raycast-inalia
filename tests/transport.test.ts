import { afterEach, expect, it, vi } from "vitest";
import { access, disconnect, LoginRequired } from "../src/auth";
import { account, engagement, renamePoll, talks } from "../src/api";
import login from "../src/login";
import { launch } from "../src/launch";
import { fallback } from "../src/widgets/shared";
import logout from "../src/disconnect";

const mocks = vi.hoisted(() => ({
  getTokens: vi.fn(),
  setTokens: vi.fn(),
  removeTokens: vi.fn(),
  authorizationRequest: vi.fn(),
  authorize: vi.fn(),
  failure: vi.fn(),
  confirm: vi.fn(),
  hud: vi.fn(),
  launchCommand: vi.fn(),
  toast: { hide: vi.fn(), title: "" },
}));
vi.mock("@raycast/api", () => ({
  showToast: async () => mocks.toast,
  confirmAlert: mocks.confirm,
  showHUD: mocks.hud,
  environment: { entryPointMode: "menu-bar" },
  launchCommand: mocks.launchCommand,
  LaunchType: { UserInitiated: "user" },
  Action: "action",
  ActionPanel: "panel",
  Icon: { Person: "person" },
  Toast: { Style: { Animated: 0, Success: 1 } },
  OAuth: {
    RedirectMethod: { Web: "web" },
    PKCEClient: class {
      getTokens = mocks.getTokens;
      setTokens = mocks.setTokens;
      removeTokens = mocks.removeTokens;
      authorizationRequest = mocks.authorizationRequest;
      authorize = mocks.authorize;
    },
  },
}));
vi.mock("@raycast/utils", () => ({ showFailureToast: mocks.failure }));
const valid = { accessToken: "valid", isExpired: () => false };
const expired = { refreshToken: "old", isExpired: () => true };
const credentials = { access_token: "valid", refresh_token: "rotated", expires_in: 3600 };
const user = { data: { username: "presenter" } };
const clientId = "6c0cdce1-dc5f-4f63-8936-96b449adf85f";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("never opens consent from reads, background refreshes or writes", async () => {
  const http = vi.fn();
  vi.stubGlobal("fetch", http);
  for (const work of [talks, () => engagement("123"), () => renamePoll("123", "Hello")]) {
    await expect(work()).rejects.toBeInstanceOf(LoginRequired);
  }
  expect(http).not.toHaveBeenCalled();
  expect(mocks.authorize).not.toHaveBeenCalled();
});

it.each([false, true])("only Login starts PKCE and verifies the account (revoked: %s)", async (revoked) => {
  const redirectURI = "https://raycast.com/redirect?packageName=Extension";
  const http = vi.fn();
  if (revoked) {
    mocks.getTokens.mockResolvedValueOnce(valid);
    http.mockResolvedValueOnce(new Response(null, { status: 401 }));
  } else mocks.getTokens.mockResolvedValueOnce(undefined);
  mocks.getTokens.mockResolvedValue(valid);
  mocks.authorizationRequest.mockResolvedValue({ redirectURI, codeVerifier: "verifier" });
  mocks.authorize.mockResolvedValue({ authorizationCode: "code" });
  http.mockResolvedValueOnce(Response.json(credentials)).mockResolvedValueOnce(Response.json(user));
  vi.stubGlobal("fetch", http);
  await login();
  expect(mocks.failure).not.toHaveBeenCalled();
  expect(mocks.authorizationRequest).toHaveBeenCalledWith({
    endpoint: "https://api.inalia.app/oauth/connect",
    clientId,
    scope: "api:read api:write api:audience",
  });
  expect(mocks.authorize).toHaveBeenCalledOnce();
  const [url, init] = http.mock.calls[revoked ? 1 : 0];
  expect(url).toBe("https://oauth.inalia.app/oauth/token");
  expect(Object.fromEntries(init.body)).toEqual({
    client_id: clientId,
    code: "code",
    redirect_uri: redirectURI,
    code_verifier: "verifier",
    grant_type: "authorization_code",
  });
  expect(mocks.setTokens).toHaveBeenCalledWith(credentials);
  expect(http).toHaveBeenLastCalledWith(
    "https://api.inalia.app/v1/me",
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer valid" }) }),
  );
  expect(mocks.toast.title).toContain("@presenter");
});

it("reports failed menu-bar launches with a HUD only", async () => {
  mocks.launchCommand.mockRejectedValue(new Error("Disabled"));
  await launch("login");
  expect(mocks.launchCommand).toHaveBeenCalledWith(expect.objectContaining({ name: "login", type: "user" }));
  expect(mocks.hud).toHaveBeenCalledOnce();
  expect(mocks.failure).not.toHaveBeenCalled();
});

it.each([true, false])("refreshes the widget only after a verified login (success: %s)", async (success) => {
  mocks.getTokens.mockResolvedValue(valid);
  vi.stubGlobal("fetch", async () => (success ? Response.json(user) : new Response(null, { status: 503 })));
  const refresh = vi.fn(async () => {});
  const { actions } = fallback(refresh, new LoginRequired());
  await actions.props.children[0].props.onAction();
  expect(refresh).toHaveBeenCalledTimes(success ? 1 : 0);
  expect(mocks.failure).toHaveBeenCalledTimes(success ? 0 : 1);
});

it("checks an existing session without consent and can sign out", async () => {
  mocks.getTokens.mockResolvedValue(valid);
  const http = vi.fn(async () => Response.json(user));
  vi.stubGlobal("fetch", http);
  await login();
  expect(http).toHaveBeenCalledOnce();
  expect(mocks.authorize).not.toHaveBeenCalled();
  await disconnect();
  expect(mocks.removeTokens).toHaveBeenCalledOnce();
});

it("reports a missing session without asking for confirmation", async () => {
  await logout();
  expect(mocks.hud).toHaveBeenCalledWith(expect.stringContaining("not logged in"));
  expect(mocks.confirm).not.toHaveBeenCalled();
  expect(mocks.removeTokens).not.toHaveBeenCalled();
});

it.each([false, true])(
  "previews the account and only logs out after confirmation (%s)",
  async (confirmed) => {
    mocks.getTokens.mockResolvedValue(valid);
    mocks.confirm.mockResolvedValue(confirmed);
    vi.stubGlobal("fetch", async () => Response.json(user));
    await logout();
    expect(mocks.confirm.mock.calls[0][0].message).toContain("@presenter");
    expect(mocks.confirm.mock.calls[0][0].message).toContain("Raycast AI");
    expect(mocks.removeTokens).toHaveBeenCalledTimes(confirmed ? 1 : 0);
    if (confirmed) expect(mocks.hud).toHaveBeenCalledWith(expect.stringContaining("@presenter"));
    else expect(mocks.hud).not.toHaveBeenCalled();
  },
);

it.each([expired, valid])("can log out locally without network access or token refresh", async (session) => {
  mocks.getTokens.mockResolvedValue(session);
  mocks.confirm.mockResolvedValue(true);
  const http = vi.fn().mockRejectedValue(new Error("Offline"));
  vi.stubGlobal("fetch", http);
  await logout();
  expect(http).toHaveBeenCalledTimes(session.isExpired() ? 0 : 1);
  expect(mocks.removeTokens).toHaveBeenCalledOnce();
  expect(mocks.hud).toHaveBeenCalledWith("Logged out of Inalia");
});

it("does not clear a new session or report success if credentials change during confirmation", async () => {
  mocks.getTokens.mockResolvedValueOnce(valid).mockResolvedValue({ ...valid, accessToken: "new" });
  mocks.confirm.mockResolvedValue(true);
  vi.stubGlobal("fetch", async () => Response.json(user));
  await logout();
  expect(mocks.removeTokens).not.toHaveBeenCalled();
  expect(mocks.failure).toHaveBeenCalledOnce();
  expect(mocks.hud).not.toHaveBeenCalled();
});

it("does not invalidate a rejected token when cancelling logout", async () => {
  mocks.getTokens.mockResolvedValue(valid);
  mocks.confirm.mockResolvedValue(false);
  vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
  await logout();
  expect(mocks.confirm).toHaveBeenCalledOnce();
  expect(mocks.removeTokens).not.toHaveBeenCalled();
});

it("shares a rotating refresh across concurrent reads", async () => {
  mocks.getTokens.mockResolvedValue(expired);
  const http = vi.fn(async () => Response.json(credentials));
  vi.stubGlobal("fetch", http);
  expect(await Promise.all([access(), access()])).toEqual(["valid", "valid"]);
  expect(http).toHaveBeenCalledOnce();
  expect(mocks.setTokens).toHaveBeenCalledWith(credentials);
  expect(mocks.authorize).not.toHaveBeenCalled();
});

it("requires Login after a rejected refresh without opening a browser", async () => {
  mocks.getTokens.mockResolvedValue(expired);
  vi.stubGlobal("fetch", async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  await expect(account()).rejects.toBeInstanceOf(LoginRequired);
  expect(mocks.removeTokens).toHaveBeenCalledOnce();
  expect(mocks.authorize).not.toHaveBeenCalled();
});

it("does not clear a newer login on a delayed API rejection", async () => {
  mocks.getTokens.mockResolvedValueOnce(valid).mockResolvedValue({ ...valid, accessToken: "new" });
  vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
  await expect(account()).rejects.toThrow("session changed");
  expect(mocks.removeTokens).not.toHaveBeenCalled();
});

it.each([true, false])(
  "does not overwrite a new session after a competing refresh (success: %s)",
  async (ok) => {
    mocks.getTokens.mockResolvedValueOnce(expired).mockResolvedValue({ ...valid, refreshToken: "new" });
    vi.stubGlobal("fetch", async () =>
      ok ? Response.json(credentials) : Response.json({ error: "invalid_grant" }, { status: 400 }),
    );
    await expect(access()).rejects.toThrow("session changed");
    expect(mocks.setTokens).not.toHaveBeenCalled();
    expect(mocks.removeTokens).not.toHaveBeenCalled();
  },
);

it("does not restore credentials when signed out during a refresh", async () => {
  mocks.getTokens.mockResolvedValueOnce(expired).mockResolvedValue(undefined);
  vi.stubGlobal("fetch", async () => Response.json(credentials));
  await expect(access()).rejects.toBeInstanceOf(LoginRequired);
  expect(mocks.setTokens).not.toHaveBeenCalled();
});

it.each([401, 403, 503])("never replays a rejected write (%i)", async (status) => {
  mocks.getTokens.mockResolvedValue(valid);
  const http = vi.fn(async () => new Response(null, { status }));
  vi.stubGlobal("fetch", http);
  await expect(renamePoll("22", "Changed")).rejects.toThrow();
  expect(mocks.removeTokens).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  expect(mocks.authorize).not.toHaveBeenCalled();
  expect(http).toHaveBeenCalledOnce();
});
