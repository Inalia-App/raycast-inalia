import { Action, ActionPanel, Icon, LaunchType, launchCommand } from "@raycast/api";
import { SignedOutError } from "../auth";
import { day, Talk } from "../model";

export function schedule(t: Talk) {
  const date = t.scheduled_at.slice(0, 10);
  return date === day() ? "Today" : date;
}

function command(name: string, title: string, icon: Icon, talk?: Talk) {
  return (
    <Action
      title={title}
      icon={icon}
      onAction={() => launchCommand({ name, type: LaunchType.UserInitiated, context: { talkId: talk?.id } })}
    />
  );
}

export function fallback(error?: Error, title = "No upcoming talks") {
  const signedOut = error instanceof SignedOutError;
  return {
    title: signedOut ? "Sign in to Inalia" : error ? "Could not load talks" : title,
    subtitle: signedOut ? "Open Search Talks to connect" : "Open Search Talks",
    actions: (
      <ActionPanel>
        {command("search-talks", signedOut ? "Sign In to Inalia" : "Search Talks", Icon.MagnifyingGlass)}
        {!error && command("create-talk", "Create Talk", Icon.Plus)}
      </ActionPanel>
    ),
  };
}

export function talkActions(t: Talk) {
  return (
    <ActionPanel>
      {t.state === "running"
        ? command("audience", "Audience Questions", Icon.SpeechBubble, t)
        : t.state === "finished"
          ? command("feedback", "Review Feedback", Icon.Heart, t)
          : command("current-talk", "Open Talk", Icon.Microphone, t)}
      {t.state === "disabled" && command("start-talk", "Start Talk…", Icon.Play, t)}
      {t.deck_url && <Action.OpenInBrowser title="Open Slides" url={t.deck_url} />}
      <Action.OpenInBrowser title="Open Dashboard" url={`${t.urls.admin}/dashboard`} />
      {t.state === "finished" ? (
        <Action.CopyToClipboard title="Copy Feedback Link" content={t.urls.tiny_feedback} />
      ) : (
        <>
          {command("show-qr", "Show QR Code", Icon.BarCode, t)}
          <Action.CopyToClipboard title="Copy Audience Link" content={t.urls.tiny_overview} />
        </>
      )}
      {t.state === "running" && (
        <>
          {command("quick-poll", "Create Quick Poll", Icon.Plus, t)}
          {command("feedback", "Feedback Inbox", Icon.Heart, t)}
          {command("end-talk", "End Talk…", Icon.Stop, t)}
        </>
      )}
      {command("search-talks", "Search Talks", Icon.MagnifyingGlass)}
    </ActionPanel>
  );
}
