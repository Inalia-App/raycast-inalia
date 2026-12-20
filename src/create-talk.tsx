import {
  Action,
  ActionPanel,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { runAppleScript, useForm, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useState } from "react";
import { z } from "zod";
import { saveTalk } from "./api";
import { access } from "./auth";
import { attempt, ErrorView } from "./shared";
import { Talk } from "./model";

const event = z.object({ title: z.string(), date: z.string(), location: z.string().nullish() });
type Event = z.infer<typeof event>;
async function calendar() {
  const json = await runAppleScript(
    `const start = new Date(), end = new Date(Date.now()+30*86400000);
JSON.stringify(Application('Calendar').calendars().flatMap(c=>c.events.whose({_and:[{startDate:{_greaterThan:start}},{startDate:{_lessThan:end}}]})().map(e=>({title:e.summary(),date:e.startDate().toISOString(),location:e.location()}))))`,
    { language: "JavaScript", timeout: 30000 },
  );
  return event
    .array()
    .parse(JSON.parse(json))
    .sort((a, b) => a.date.localeCompare(b.date));
}
function Calendar({ choose }: { choose: (item: Event) => void }) {
  const { data, error, isLoading, revalidate } = usePromise(calendar);
  const { pop } = useNavigation();
  if (error) return <ErrorView error={error} retry={revalidate} />;
  return (
    <List
      searchBarPlaceholder="Search upcoming calendar events"
      navigationTitle="Next 30 Days"
      isLoading={isLoading}
    >
      {data?.map((e, i) => (
        <List.Item
          key={i}
          title={e.title}
          subtitle={new Date(e.date).toLocaleString()}
          actions={
            <ActionPanel>
              <Action
                icon={Icon.Calendar}
                title="Use Event"
                onAction={() => {
                  choose(e);
                  pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
type TalkFields = {
  title: string;
  description: string;
  date: Date | null;
  event: string;
  location: string;
  deck: string;
};
export default function CreateTalk({ talk, refresh }: { talk?: Talk; refresh?: () => unknown }) {
  const { error, isLoading, revalidate } = usePromise(async () => {
    await access();
  });
  const label = talk ? "Save Talk" : "Create Talk";
  const [busy, setBusy] = useState(false);
  const { handleSubmit, itemProps, reset } = useForm<TalkFields>({
    initialValues: {
      title: talk?.title ?? "",
      description: talk?.description ?? "",
      date: talk ? new Date(talk.instant) : new Date(),
      event: talk?.event_name ?? "",
      location: talk?.event_location ?? "",
      deck: talk?.deck_url ?? "",
    },
    validation: {
      title: (value) => (value?.trim() ? undefined : "Enter a talk title."),
      date: (value) => (value ? undefined : "Choose a date."),
    },
    onSubmit: async (values) => {
      await attempt(() => submit(values));
    },
  });
  const [key] = useState(randomUUID);
  const { pop } = useNavigation();
  async function submit({ title, description, date, event, location, deck }: TalkFields) {
    if (!date) return;
    if (
      busy ||
      !(await confirmAlert({
        title: `${label}?`,
        message: `${title} · ${date.toLocaleString()} · ${location}`,
      }))
    )
      return;
    setBusy(true);
    try {
      const saved = await saveTalk(
        {
          title: title.trim(),
          description: description.trim() || title.trim(),
          date,
          event_name: event.trim() || null,
          event_location: location.trim() || null,
          deck_url: deck.trim() || null,
        },
        key,
        talk,
      );
      pop();
      refresh?.();
      await showToast(Toast.Style.Success, talk ? "Talk updated" : "Talk created", saved.title);
    } finally {
      setBusy(false);
    }
  }
  if (error) return <ErrorView error={error} retry={revalidate} />;
  if (isLoading) return <Form isLoading />;
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={label} icon={talk ? Icon.Pencil : Icon.Plus} onSubmit={handleSubmit} />
          {!talk && (
            <Action.Push
              title="Choose Calendar Event"
              icon={Icon.Calendar}
              target={
                <Calendar
                  choose={(e) => {
                    reset({
                      title: e.title,
                      date: new Date(e.date),
                      location: e.location ?? "",
                      description: "",
                      event: "",
                      deck: "",
                    });
                  }}
                />
              }
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.title} title="Talk Title" placeholder="Building Accessible Apps" />
      <Form.TextArea
        {...itemProps.description}
        title="Description"
        placeholder="Defaults to the talk title"
      />
      <Form.DatePicker {...itemProps.date} title="Local Time" type={Form.DatePicker.Type.DateTime} />
      <Form.TextField {...itemProps.event} title="Event" />
      <Form.TextField {...itemProps.location} title="Location" placeholder="Room 204" />
      <Form.TextField {...itemProps.deck} title="Deck URL" />
      {!talk && <Form.Description text="Use Actions → Choose Calendar Event to prefill from Calendar." />}
    </Form>
  );
}
