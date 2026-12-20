import { afterEach, expect, it, vi } from "vitest";
import {
  answers,
  control,
  createPoll,
  engagement,
  getTalk,
  inbox,
  messages,
  questions,
  renamePoll,
  saveTalk,
  slidev,
  talks,
} from "../src/api";
import { talk } from "../src/model";

vi.mock("../src/auth", () => ({ access: async () => "api-access" }));
afterEach(() => vi.unstubAllGlobals());
const base = "https://api.inalia.app/v1";
const raw = {
  id: "987654321098765432",
  number: 4,
  title: "CSS",
  scheduled_at: "2030-01-02T18:00:00.000000Z",
  timezone: "Europe/Paris",
  description: "Grid",
  status: "running",
  demo_mode: false,
  audience_questions_enabled: true,
  feedback_enabled: true,
  live_reactions_enabled: false,
  urls: {
    admin: "https://example.com/t/4",
    tiny_overview: "https://example.com/o/1",
    tiny_feedback: "https://example.com/f/1",
  },
};
const t = talk.parse(raw);
const poll = { id: "22", number: 2, type: "text", question: "Why?", tiny_url: "https://example.com/q/abc" };
const page = (data: unknown[], next_cursor: string | null = null) =>
  Response.json({ data, meta: { next_cursor } });

it("uses only authenticated public API requests and preserves decimal IDs and cursors", async () => {
  const http = vi
    .fn()
    .mockResolvedValueOnce(page([raw], "a+/="))
    .mockResolvedValueOnce(page([]))
    .mockResolvedValueOnce(Response.json({ data: raw }))
    .mockResolvedValueOnce(page([poll]))
    .mockResolvedValueOnce(page([{ value: "Hi" }]))
    .mockResolvedValueOnce(Response.json({ data: { component: "<Poll />" } }));
  vi.stubGlobal("fetch", http);
  expect(await talks()).toEqual([t]);
  expect(await getTalk(t.id)).toEqual(t);
  expect(await questions(t.id)).toEqual([poll]);
  expect(await answers(poll.id)).toEqual([{ value: "Hi" }]);
  expect(await slidev(poll.id)).toBe("<Poll />");
  expect(http.mock.calls.map(([url]) => url)).toEqual([
    `${base}/talks`,
    `${base}/talks?cursor=a%2B%2F%3D`,
    `${base}/talks/${t.id}`,
    `${base}/talks/${t.id}/questions`,
    `${base}/questions/22/results`,
    `${base}/questions/22/slidev`,
  ]);
  for (const [, init] of http.mock.calls) {
    expect(init.redirect).toBe("error");
    expect(init.headers).toMatchObject({ Authorization: "Bearer api-access", "X-Inalia-Client": "raycast" });
  }
});

it("stops on repeated cursors", async () => {
  const http = vi.fn(async () => page([], "again"));
  vi.stubGlobal("fetch", http);
  await expect(talks()).rejects.toThrow("repeated page");
  expect(http).toHaveBeenCalledTimes(2);
});

it("loads engagement in one request and paginates private inboxes separately", async () => {
  const q = { id: "99", question: "How?", votes_count: 3, highlighted: false };
  const http = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        data: {
          audience_questions_count: 4,
          feedback_messages_count: 1,
          feedback_reactions: [{ emoji: "❤️", description: "Love", count: 2 }],
        },
      }),
    )
    .mockResolvedValueOnce(page([q]))
    .mockResolvedValueOnce(page([{ message: "Hello" }]));
  vi.stubGlobal("fetch", http);
  expect(await engagement(t.id)).toMatchObject({ questions: 4, messages: 1, reactions: 2 });
  expect(await inbox(t.id)).toEqual([q]);
  expect(await messages(t.id)).toEqual([{ message: "Hello" }]);
  expect(http.mock.calls.map(([url]) => url)).toEqual(
    ["engagement", "audience-questions", "feedback-messages"].map((path) => `${base}/talks/${t.id}/${path}`),
  );
});

it("uses participation routes and partial presentation changes", async () => {
  const http = vi.fn(async (_url, _init) => Response.json({ data: raw }));
  vi.stubGlobal("fetch", http);
  await control(t, "run");
  await control(t, "finish");
  await control(t, { demo_mode: true });
  await control(t, { highlighted_question_id: "88" });
  await control(t, { highlighted_question_id: null });
  expect(http.mock.calls.map(([url, init]) => [url, init.method, init.body])).toEqual([
    [`${base}/talks/${t.id}/run`, "POST", undefined],
    [`${base}/talks/${t.id}/finish`, "POST", undefined],
    ...[{ demo_mode: true }, { highlighted_question_id: "88" }, { highlighted_question_id: null }].map(
      (body) => [`${base}/talks/${t.id}/presentation`, "PATCH", JSON.stringify(body)],
    ),
  ]);
});

it("sends an instant, time zone and idempotency key on create but patches only changed fields", async () => {
  const http = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: raw }))
    .mockResolvedValueOnce(Response.json({ data: raw }))
    .mockResolvedValueOnce(Response.json({ data: poll }));
  vi.stubGlobal("fetch", http);
  const fields = { title: "CSS Grid", date: new Date(raw.scheduled_at), description: raw.description };
  await saveTalk(fields, "key");
  await saveTalk(fields, "key", t);
  await renamePoll(poll.id, " How? ");
  expect(http.mock.calls.map(([url, init]) => [url, init.method, JSON.parse(init.body)])).toEqual([
    [
      `${base}/talks`,
      "POST",
      expect.objectContaining({
        scheduled_at: fields.date.toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        idempotency_key: "key",
      }),
    ],
    [`${base}/talks/${t.id}`, "PATCH", { title: "CSS Grid" }],
    [`${base}/questions/22`, "PATCH", { question: "How?" }],
  ]);
});

it("defaults descriptions only on create and leaves empty fields alone on edit", async () => {
  const http = vi.fn(async (_url, _init) => Response.json({ data: raw }));
  vi.stubGlobal("fetch", http);
  const fields = {
    title: t.title,
    date: new Date(t.instant),
    description: "",
    event_location: "Room 1",
    deck_url: null,
  };
  await saveTalk(fields, "key");
  await saveTalk(fields, "key", { ...t, description: null });
  expect(JSON.parse(http.mock.calls[0][1].body).description).toBe(t.title);
  expect(JSON.parse(http.mock.calls[1][1].body)).toEqual({ event_location: "Room 1" });
});

it("directs presenters to check for a poll after a timeout without replaying it", async () => {
  const http = vi.fn().mockRejectedValue(new Error("timeout"));
  vi.stubGlobal("fetch", http);
  await expect(createPoll(t.id, "Ready?", "yes", "")).rejects.toThrow("Check Browse Questions");
  expect(http).toHaveBeenCalledOnce();
});

it("expands poll choices into public API options", async () => {
  const http = vi.fn(async (_url, init) => Response.json({ data: { ...poll, ...JSON.parse(init.body) } }));
  vi.stubGlobal("fetch", http);
  const created = await createPoll(t.id, "Which?", "multiple_select", "A\nB");
  expect(created.tiny_url).toBe(poll.tiny_url);
  const [url, init] = http.mock.calls[0];
  expect(url).toBe(`${base}/talks/${t.id}/questions`);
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

it("surfaces v1 field errors without retrying", async () => {
  const http = vi.fn(async () =>
    Response.json({ error: { fields: { question: ["Too long"] } } }, { status: 422 }),
  );
  vi.stubGlobal("fetch", http);
  await expect(renamePoll("22", "Change")).rejects.toThrow("Too long");
  expect(http).toHaveBeenCalledOnce();
});
