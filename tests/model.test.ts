import { expect, it } from "vitest";
import {
  current,
  deckUrl,
  companionTalk,
  groups,
  counts,
  day,
  pollInput,
  question,
  talk,
  escapeText,
} from "../src/model";

const today = "2026-10-12";
const raw = {
  id: "1",
  number: 4,
  title: "Hello",
  status: "disabled",
  scheduled_at: new Date(2026, 9, 12, 12).toISOString(),
  demo_mode: false,
  live_reactions_enabled: true,
  feedback_enabled: true,
  audience_questions_enabled: true,
  urls: {
    admin: "https://inalia.app/app/org/talks/4",
    tiny_overview: "https://example.com/o/UkLWZg",
    tiny_feedback: "https://example.com/f/UkLWZg",
  },
};
const t = talk.parse(raw);
const live = { ...t, id: "3", state: "running" as const };
it("follows a talk through presentation day and moves on the next day", () => {
  const next = talk.parse({ ...raw, id: "2", scheduled_at: new Date(2026, 9, 14, 12).toISOString() });
  const finished = { ...t, state: "finished" as const };
  expect(companionTalk([next, t], "2026-10-11")).toBe(t);
  expect(companionTalk([next, t], today)).toBe(t);
  expect(companionTalk([next, t, live], today)).toBe(live);
  expect(companionTalk([next, finished], today)).toBe(finished);
  expect(companionTalk([next, finished], "2026-10-13")).toBe(next);
  expect(companionTalk([finished, t], "2026-10-13")).toBeUndefined();
});
it("does not guess between equally relevant talks", () => {
  expect(companionTalk([live, { ...live, id: "4" }], today)).toBe("multiple");
  expect(companionTalk([t, { ...t, id: "4" }], "2026-10-11")).toBe("multiple");
  expect(companionTalk([], today)).toBeUndefined();
});
it("prefers the only running talk and never guesses when ambiguous", () => {
  expect(current([t, live], today)).toBe(live);
  expect(current([live, { ...live, id: "4" }], today)).toBeUndefined();
  expect(current([t, { ...t, id: "4" }], today)).toBeUndefined();
  expect(current([t], today)).toBe(t);
  expect(current([t], "2026-10-13")).toBeUndefined();
});
it("prioritizes today's talk across shortcuts, menu and widget even with other talks running", () => {
  const others = ["10", "11", "12"].map((id) => ({ ...live, id, scheduled_at: "2026-10-10" }));
  for (const resolve of [current, companionTalk]) {
    expect(resolve([...others, t], today)).toBe(t);
    expect(resolve([...others, live], today)).toBe(live);
    expect(resolve([...others, t, live], today)).toBe(live);
    expect(resolve([others[0], t], today)).toBe(t);
  }
});
it("falls back to a single running talk but never guesses between today's talks", () => {
  const older = { ...live, scheduled_at: "2026-10-10" };
  expect(current([older, { ...t, state: "finished" }], today)).toBe(older);
  expect(current([older, t, { ...t, id: "8" }], today)).toBeUndefined();
  expect(current([live, { ...live, id: "8" }], today)).toBeUndefined();
});
it("uses local calendar days and keeps finished talks out of upcoming", () => {
  expect(day(new Date(2026, 9, 12, 23))).toBe(today);
  const done = { ...t, state: "finished" as const };
  expect(groups([done, live, t], today).map((g) => g.items)).toEqual([[live], [t], [done]]);
});
it("uses the server's poll URL and keeps large identifiers intact", () => {
  const q = {
    id: "987654321098765432",
    number: 1,
    question: "Ready?",
    type: "text",
    tiny_url: "https://example.com/q/new-format",
  };
  expect(question.parse(q)).toEqual(q);
  expect(() => question.parse({ ...q, tiny_url: "file:///tmp/x" })).toThrow();
});
it("orders same-day talks by time, including finished talks in reverse", () => {
  const early = talk.parse({ ...raw, id: "2", scheduled_at: new Date(2026, 9, 12, 8).toISOString() });
  expect(groups([t, early], today)[1].items).toEqual([early, t]);
  const finished = [early, t].map((item) => ({ ...item, state: "finished" as const }));
  expect(groups(finished, today)[2].items).toEqual(finished.reverse());
});
it("only opens web URLs for slides", () => {
  expect(deckUrl.safeParse("https://slides.example.org/demo").success).toBe(true);
  for (const url of ["file:///tmp/test", "otherapp://open", "https://", "not a URL"]) {
    expect(deckUrl.safeParse(url).success).toBe(false);
  }
});
it("rejects duplicate or missing choices", () => {
  expect(() => pollInput("X", "multiple_select", " a\na ")).toThrow();
  expect(() => pollInput(" ", "yes", "")).toThrow();
  expect(pollInput("Yes?", "yes", "")).toEqual({
    question: "Yes?",
    type: "single_select",
    choices: ["Yes", "No"],
  });
  expect(pollInput("Why?", "text", "")).toEqual({ question: "Why?", type: "text" });
});
it("counts selections and Unicode words without interpreting Markdown", () => {
  expect(counts([["a", "b"], "a"])).toEqual([
    ["a", 2],
    ["b", 1],
  ]);
  expect(counts(["Café café!"], true)).toEqual([["café", 2]]);
  expect(escapeText("![x](url)")).not.toContain("![x]");
});
it("rejects unsafe dashboard URLs and preserves the original instant", () => {
  expect(() => talk.parse({ ...raw, urls: { ...raw.urls, admin: "file:///tmp/x" } })).toThrow();
  expect(t.instant).toBe(raw.scheduled_at);
  expect(t.scheduled_at).toBe(today);
});
