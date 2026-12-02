import { Link } from "@tanstack/react-router";
import { CONTACT_WHATSAPP } from "../../lib/config";
import { ChevronLeft, ChevronRight, Screen, Section } from "../../ui";
import { findTopic, topics, type TopicId } from "./help";

const groups: { title: string; ids: TopicId[] }[] = [
  { title: "Get a quote", ids: ["get-a-rate", "share-a-price", "adjust-a-price"] },
  { title: "Find a missing price", ids: ["no-price", "flatbush", "your-rate"] },
  { title: "Troubleshooting", ids: ["if-something-goes-wrong"] },
  { title: "Public price list", ids: ["add-a-price", "suggest-a-price", "vote-on-a-price", "where-prices-come-from"] },
];

const related: Partial<Record<TopicId, TopicId[]>> = {
  "get-a-rate": ["share-a-price", "adjust-a-price", "no-price", "flatbush"],
  "share-a-price": ["adjust-a-price", "if-something-goes-wrong"],
  "adjust-a-price": ["share-a-price", "suggest-a-price"],
  "no-price": ["flatbush", "your-rate", "add-a-price"],
  "flatbush": ["get-a-rate", "no-price"],
  "your-rate": ["adjust-a-price", "share-a-price"],
  "add-a-price": ["adjust-a-price", "suggest-a-price"],
  "suggest-a-price": ["vote-on-a-price", "adjust-a-price"],
  "vote-on-a-price": ["suggest-a-price"],
  "where-prices-come-from": ["adjust-a-price", "suggest-a-price"],
  "if-something-goes-wrong": ["no-price", "share-a-price"],
};

const row = "flex min-h-tap items-center justify-between gap-3 px-4 py-2.5 active:bg-fill";

function TopicLink({ id }: { id: TopicId }) {
  return (
    <Link to="/help/$topic" params={{ topic: id }} className={row}>
      {topics[id].title}
      <ChevronRight className="size-3.5 shrink-0 text-label-3" />
    </Link>
  );
}

function ContactLink() {
  return (
    <a className={row + " text-tint"} href={CONTACT_WHATSAPP} target="_blank" rel="noreferrer">
      Message Shimmy
      <ChevronRight className="size-3.5 shrink-0 text-label-3" />
    </a>
  );
}

export function HelpHome() {
  return (
    <Screen title="Help Center" trailing={
      <Link to="/" search={{}} className="flex min-h-tap shrink-0 items-center font-semibold text-tint">Quote</Link>
    }>
      {groups.map(group => (
        <Section key={group.title} header={group.title}>
          {group.ids.map(id => <TopicLink key={id} id={id} />)}
        </Section>
      ))}
      <Section><ContactLink /></Section>
    </Screen>
  );
}

export function HelpTopic({ id }: { id: string }) {
  const topic = findTopic(id);
  const links = topic ? related[id as TopicId] : undefined;
  return (
    <Screen title={topic?.title ?? "Help topic unavailable"}>
      <Link to="/help" className="mb-3 inline-flex min-h-tap items-center gap-1.5 text-tint">
        <ChevronLeft className="size-4" />
        All help topics
      </Link>
      {!topic ? <p>Choose another topic from the Help Center.</p> : null}
      {topic?.steps.length ? (
        <ol className="mb-7 list-decimal space-y-2.5 rounded-card bg-surface py-4 pr-4 pl-10 leading-relaxed marker:font-semibold">
          {topic.steps.map((step, index) => <li key={index} className="pl-1">{step}</li>)}
        </ol>
      ) : null}
      {topic?.notes?.length ? (
        <section className="mb-7 space-y-4 rounded-card bg-surface p-4" aria-label={topic.steps.length ? "More help" : "Common problems"}>
          {topic.notes.map(note => (
            <div key={note.title}>
              <h2 className="font-semibold">{note.title}</h2>
              <p className="mt-0.5 leading-relaxed text-label-2">{note.body}</p>
            </div>
          ))}
        </section>
      ) : null}
      {links?.length ? (
        <Section header="Related help">
          {links.map(link => <TopicLink key={link} id={link} />)}
        </Section>
      ) : null}
      {id === "if-something-goes-wrong" || id === "no-price" ? <Section><ContactLink /></Section> : null}
    </Screen>
  );
}
