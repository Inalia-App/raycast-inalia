import {
  Action,
  ActionPanel,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useState } from "react";
import { day } from "./model";
import { PollInputs, PollResults, usePollForm } from "./polls";
import {
  ApiPoll,
  ApiTalk,
  createPoll,
  listAnswers,
  listPolls,
  listTalks,
  renamePoll,
  saveTalk,
} from "./public-api";
import { attempt, ErrorView } from "./shared";

type Refresh = () => unknown;
function RefreshAction({ refresh }: { refresh: Refresh }) {
  return (
    <Action
      title="Refresh"
      icon={Icon.TwoArrowsClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => {
        refresh();
      }}
    />
  );
}

function useSave(refresh: Refresh) {
  const [busy, setBusy] = useState(false);
  const { pop } = useNavigation();
  async function save(title: string, message: string, write: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await confirmAlert({ title, message }))) return;
      await write();
      pop();
      refresh();
      await showToast(Toast.Style.Success, "Saved in Inalia");
    } finally {
      setBusy(false);
    }
  }
  return { busy, save };
}

type TalkFields = {
  title: string;
  description: string;
  date: Date | null;
  event: string;
  location: string;
  deck: string;
};
function TalkEditor({ talk, refresh }: { talk?: ApiTalk; refresh: Refresh }) {
  const { busy, save } = useSave(refresh);
  const label = talk ? "Save Talk" : "Create Talk";
  const date = talk?.scheduled_at.slice(0, 10);
  const { handleSubmit, itemProps } = useForm<TalkFields>({
    initialValues: {
      title: talk?.title ?? "",
      description: talk?.description ?? "",
      date: date ? new Date(`${date}T12:00:00`) : new Date(),
      event: talk?.event_name ?? "",
      location: talk?.event_location ?? "",
      deck: talk?.deck_url ?? "",
    },
    validation: {
      title: (value) =>
        !value?.trim() || value.trim().length > 100 ? "Enter a title of 1–100 characters." : undefined,
      description: (value) =>
        !value?.trim() || value.trim().length > 255 ? "Enter a description of 1–255 characters." : undefined,
      date: (value) => (value ? undefined : "Choose a date."),
    },
    onSubmit: async (fields) => {
      if (!fields.date) return;
      const scheduled = day(fields.date);
      await attempt(() =>
        save(`${label}?`, `${fields.title} · ${scheduled}`, () =>
          saveTalk(
            {
              title: fields.title.trim(),
              description: fields.description.trim(),
              scheduled_at: talk && scheduled === date ? talk.scheduled_at : scheduled,
              event_name: fields.event.trim() || null,
              event_location: fields.location.trim() || null,
              deck_url: fields.deck.trim() || null,
            },
            talk,
          ),
        ),
      );
    },
  });
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={label} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.title} title="Title" />
      <Form.TextArea {...itemProps.description} title="Description" />
      <Form.DatePicker {...itemProps.date} title="Date" type={Form.DatePicker.Type.Date} />
      <Form.TextField {...itemProps.event} title="Event" />
      <Form.TextField {...itemProps.location} title="Location" />
      <Form.TextField {...itemProps.deck} title="Deck URL" />
    </Form>
  );
}

function PollEditor({ talk, poll, refresh }: { talk: ApiTalk; poll?: ApiPoll; refresh: Refresh }) {
  const { busy, save } = useSave(refresh);
  const label = poll ? "Edit Question" : "Create Poll";
  const { values, itemProps, handleSubmit } = usePollForm(async ({ prompt, kind, options }) => {
    await save(`${label} in ${talk.title}?`, prompt, () =>
      poll ? renamePoll(poll.id, prompt) : createPoll(talk.id, prompt, kind, options),
    );
  }, poll?.question);
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={label} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Talk" text={talk.title} />
      <PollInputs itemProps={itemProps} kind={values.kind} rename={!!poll} />
    </Form>
  );
}

function Polls({ talk }: { talk: ApiTalk }) {
  const { data, isLoading, error, revalidate } = usePromise(listPolls, [talk.id]);
  if (error) return <ErrorView error={error} retry={revalidate} />;
  const create = (
    <Action.Push
      title="Create Poll"
      icon={Icon.Plus}
      target={<PollEditor talk={talk} refresh={revalidate} />}
    />
  );
  return (
    <List isLoading={isLoading} navigationTitle={talk.title} searchBarPlaceholder="Search questions">
      {data?.map((q) => (
        <List.Item
          key={q.id}
          title={q.question}
          subtitle={q.type.replaceAll("_", " ")}
          actions={
            <ActionPanel>
              <Action.Push
                title="Show Results"
                icon={Icon.BarChart}
                target={<PollResults q={q} load={() => listAnswers(q.id)} />}
              />
              <Action.Push
                title="Edit Question"
                icon={Icon.Pencil}
                target={<PollEditor talk={talk} poll={q} refresh={revalidate} />}
              />
              {create}
              <RefreshAction refresh={revalidate} />
            </ActionPanel>
          }
        />
      ))}
      <List.Item
        title="Create Poll"
        icon={Icon.Plus}
        actions={
          <ActionPanel>
            {create}
            <RefreshAction refresh={revalidate} />
          </ActionPanel>
        }
      />
    </List>
  );
}

export default function ManageTalks() {
  const { data, isLoading, error, revalidate } = usePromise(listTalks);
  if (error) return <ErrorView error={error} retry={revalidate} />;
  const create = (
    <Action.Push title="Create Talk" icon={Icon.Plus} target={<TalkEditor refresh={revalidate} />} />
  );
  return (
    <List
      isLoading={isLoading}
      navigationTitle={data ? `Manage Talks · @${data.username}` : "Manage Talks"}
      searchBarPlaceholder="Search talks by title, event or location"
    >
      {data?.talks.map((t) => (
        <List.Item
          key={t.id}
          title={t.title}
          subtitle={t.event_name ?? undefined}
          keywords={[t.event_location ?? ""]}
          accessories={[{ text: t.scheduled_at.slice(0, 10) }]}
          actions={
            <ActionPanel>
              <Action.Push title="Browse Questions" icon={Icon.List} target={<Polls talk={t} />} />
              <Action.Push
                title="Edit Talk"
                icon={Icon.Pencil}
                target={<TalkEditor talk={t} refresh={revalidate} />}
              />
              {create}
              <RefreshAction refresh={revalidate} />
            </ActionPanel>
          }
        />
      ))}
      <List.Item
        title="Create Talk"
        icon={Icon.Plus}
        actions={
          <ActionPanel>
            {create}
            <RefreshAction refresh={revalidate} />
          </ActionPanel>
        }
      />
    </List>
  );
}
