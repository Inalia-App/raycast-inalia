import { LoginRequired, management } from "./auth";
import { z } from "zod";
import { answer, pollInput, question } from "./model";

// v1 IDs are decimal strings, not presenter-facing numbers or JS integers.
const id = z.string().regex(/^[1-9]\d{0,17}$/);
const talk = z.object({
  id,
  title: z.string(),
  description: z.string().nullish(),
  scheduled_at: z.string(),
  event_name: z.string().nullish(),
  event_location: z.string().nullish(),
  deck_url: z.string().nullish(),
});
const poll = question.omit({ number: true }).extend({ id, talk_id: id });
export type ApiTalk = z.infer<typeof talk>;
export type ApiPoll = z.infer<typeof poll>;
const meta = z.object({ next_cursor: z.string().min(1).nullable() });

async function request(path: string, method = "GET", body?: object) {
  const token = await management.access(method === "GET" && path === "me");
  const response = await fetch(`https://api.inalia.app/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Inalia-Client": "raycast",
    },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      await management.clear();
      throw new LoginRequired("Manage Talks");
    }
    const errors: Record<number, string> = {
      402: "The public API requires Inalia Pro.",
      403: "Check account verification, Pro access and write permissions.",
      404: "This item is no longer available. Refresh the list.",
      429: "Too many requests. Wait a minute before refreshing.",
    };
    if (response.status === 422) {
      const details = z
        .object({ error: z.object({ fields: z.record(z.string(), z.array(z.string())) }) })
        .safeParse(await response.json().catch(() => null));
      if (details.success) throw new Error(Object.values(details.data.error.fields).flat().join("\n"));
    }
    throw new Error(errors[response.status] ?? `Inalia API returned HTTP ${response.status}`);
  }
  return response.json();
}

async function pages<T>(path: string, schema: z.ZodType<T>) {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const result = await request(cursor ? `${path}?${new URLSearchParams({ cursor })}` : path);
    items.push(...z.array(schema).parse(result.data));
    cursor = meta.parse(result.meta).next_cursor;
    if (cursor && seen.has(cursor)) throw new Error("Inalia returned a repeated page. Refresh the list.");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return items;
}

export async function listTalks() {
  const { username } = z.object({ username: z.string() }).parse((await request("me")).data);
  return { username, talks: await pages("talks", talk) };
}
export const listPolls = (talkId: string) => pages(`talks/${id.parse(talkId)}/questions`, poll);
export const listAnswers = (pollId: string) => pages(`questions/${id.parse(pollId)}/results`, answer);

export async function saveTalk(data: Omit<ApiTalk, "id">, original?: ApiTalk) {
  if (!original) return talk.parse((await request("talks", "POST", { ...data, color: "#a855f7" })).data);
  // Avoid overwriting fields changed elsewhere, especially the original time of day.
  const changes = Object.fromEntries(
    Object.entries(data).filter(([key, value]) => original[key as keyof ApiTalk] !== value),
  );
  return talk.parse((await request(`talks/${id.parse(original.id)}`, "PATCH", changes)).data);
}

export async function renamePoll(pollId: string, prompt: string) {
  const result = await request(`questions/${id.parse(pollId)}`, "PATCH", { question: prompt.trim() });
  return poll.parse(result.data);
}

export async function createPoll(talkId: string, prompt: string, kind: string, options: string) {
  const { question, type, choices } = pollInput(prompt, kind, options);
  const multiple = type === "multiple_select";
  const colors = ["#a855f7", "#16a34a", "#2563eb", "#ea580c", "#db2777", "#0891b2"];
  const result = await request(`talks/${id.parse(talkId)}/questions`, "POST", {
    question,
    type,
    options: {
      label: "Your answer",
      placeholder: choices ? "Choose an answer" : "Enter your answer…",
      ...(choices && {
        selection_type: multiple ? "checkbox" : "radio",
        chart_type: "bar",
        choices: choices.map((text, i) => ({ text, value: text, color: colors[i % colors.length] })),
        ...(multiple && { min_selections: 1, max_selections: choices.length }),
      }),
    },
  });
  return poll.parse(result.data);
}
