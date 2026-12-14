import { afterEach, expect, it, vi } from "vitest";
import { createPoll, listAnswers, listPolls, listTalks, renamePoll, saveTalk } from "../src/public-api";

vi.mock("@raycast/api", () => ({ getPreferenceValues: () => ({ publicApiToken: "pro-test" }) }));
afterEach(() => vi.unstubAllGlobals());
const base = "https://api.inalia.app/v1";
const talk = {
  id: "987654321098765432",
  title: "CSS",
  scheduled_at: "2030-01-02T18:00:00Z",
  description: "Grid",
};
const poll = { id: "22", talk_id: talk.id, type: "text", question: "Why?" };

it("uses the v1 token only on the API host, preserving decimal IDs and opaque cursors", async () => {
  const http = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: [talk], meta: { next_cursor: "a+/=" } }))
    .mockResolvedValueOnce(Response.json({ data: [], meta: { next_cursor: null } }))
    .mockResolvedValueOnce(Response.json({ data: [poll], meta: { next_cursor: null } }))
    .mockResolvedValueOnce(Response.json({ data: [{ value: "Hi" }], meta: { next_cursor: null } }));
  vi.stubGlobal("fetch", http);
  expect(await listTalks()).toEqual([talk]);
  expect(await listPolls(talk.id)).toEqual([poll]);
  expect(await listAnswers(poll.id)).toEqual([{ value: "Hi" }]);
  expect(http.mock.calls.map(([url]) => url)).toEqual([
    `${base}/talks`,
    `${base}/talks?cursor=a%2B%2F%3D`,
    `${base}/talks/${talk.id}/questions`,
    `${base}/questions/22/results`,
  ]);
  for (const [, init] of http.mock.calls) {
    expect(init.redirect).toBe("error");
    expect(init.headers.Authorization).toBe("Bearer pro-test");
  }
});

it("stops on repeated cursors", async () => {
  const http = vi.fn(() => Response.json({ data: [], meta: { next_cursor: "again" } }));
  vi.stubGlobal("fetch", http);
  await expect(listTalks()).rejects.toThrow("repeated page");
  expect(http).toHaveBeenCalledTimes(2);
});

it("patches only changed fields, leaving the schedule and poll options alone", async () => {
  const http = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: talk }))
    .mockResolvedValueOnce(Response.json({ data: poll }));
  vi.stubGlobal("fetch", http);
  await saveTalk({ title: "CSS Grid", scheduled_at: talk.scheduled_at }, talk);
  await renamePoll(poll.id, " How? ");
  expect(http.mock.calls.map(([url, init]) => [url, init.method, JSON.parse(init.body)])).toEqual([
    [`${base}/talks/${talk.id}`, "PATCH", { title: "CSS Grid" }],
    [`${base}/questions/22`, "PATCH", { question: "How?" }],
  ]);
});

it("expands poll choices into v1 options instead of MCP shorthand", async () => {
  const http = vi.fn(async (_url, init) => Response.json({ data: { ...poll, ...JSON.parse(init.body) } }));
  vi.stubGlobal("fetch", http);
  await createPoll(talk.id, "Which?", "multiple_select", "A\nB");
  const [url, init] = http.mock.calls[0];
  expect(url).toBe(`${base}/talks/${talk.id}/questions`);
  expect(init.method).toBe("POST");
  expect(JSON.parse(init.body)).toMatchObject({
    type: "multiple_select",
    options: {
      selection_type: "checkbox",
      min_selections: 1,
      max_selections: 2,
      choices: [
        { value: "A", text: "A" },
        { value: "B", text: "B" },
      ],
    },
  });
});

it("surfaces field errors and never retries a write or falls back to MCP", async () => {
  const http = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ error: { fields: { title: ["Title too long"] } } }, { status: 422 }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", http);
  await expect(saveTalk({ title: "CSS", scheduled_at: talk.scheduled_at })).rejects.toThrow("Title too long");
  await expect(createPoll(talk.id, "Why?", "text", "")).rejects.toThrow("503");
  expect(http).toHaveBeenCalledTimes(2);
});
