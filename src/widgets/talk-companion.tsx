import { Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { engagement, talks } from "../api";
import { companionTalk } from "../model";
import { fallback, schedule, talkActions } from "./shared";

async function companion() {
  const talk = companionTalk(await talks(false));
  if (!talk || talk === "multiple") return talk;
  const stats = talk.state === "disabled" ? undefined : await engagement(talk.id).catch(() => undefined);
  return { talk, stats };
}

export default function TalkCompanion() {
  const { data, error, isLoading, revalidate } = usePromise(companion, [], { onError: () => {} });
  const live = data && data !== "multiple" && data.talk.state === "running";
  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => void revalidate(), live ? 15000 : 60000);
    return () => clearTimeout(timer);
  }, [live, isLoading, revalidate]);

  if (error || !data || data === "multiple") {
    return (
      <Widget.Status
        isLoading={isLoading}
        {...fallback(error, data === "multiple" ? "Choose a talk" : undefined)}
      />
    );
  }
  const { talk, stats } = data;
  const state = live ? "Live" : talk.state === "finished" ? "Finished" : "Up next";
  const subtitle =
    talk.state === "disabled"
      ? [schedule(talk), talk.event_name, talk.event_location].filter(Boolean).join(" · ")
      : stats
        ? `💬 ${stats.questions}   ✉️ ${stats.messages}   ❤️ ${stats.reactions}`
        : "Engagement unavailable";
  return (
    <Widget.Status
      isLoading={isLoading}
      title={`${state}${talk.demo_mode ? " · Demo" : ""} · ${talk.title}`}
      subtitle={subtitle}
      actions={talkActions(talk)}
    />
  );
}
