import { useId, useState } from "react";
import { money, printedMoney } from "../../lib/money";
import { cleanMoney, MoneyField, Row, Section, Sheet } from "../../ui";
import type { Catalog, FareRow } from "../fares";
import { myVotes, suggestion, useAddPrice, useProposals, useSuggest, useVote, VOTES_NEEDED, type Proposal } from "./votes";

function Change({ proposal }: { proposal: Proposal }) {
  const fare = proposal.fare;
  const parts = [
    fare && proposal.new_price !== fare.price ? "One way " + printedMoney(fare.price) + " → " + printedMoney(proposal.new_price) : null,
    proposal.new_round_trip ? "Round trip " + (printedMoney(fare?.round_trip) ?? "none") + " → " + printedMoney(proposal.new_round_trip) : null,
  ].filter(Boolean);
  return <span>{parts.join(" · ")}</span>;
}

/** One open vote: the change, how far it is from applying, and this phone's vote. */
export function VoteCard({ proposal }: { proposal: Proposal }) {
  const vote = useVote();
  const [problem, setProblem] = useState<string | null>(null);
  // Held in state: the phone's saved votes aren't React state, so a re-render alone wouldn't show the new vote.
  const [mine, setMine] = useState(() => myVotes()[proposal.id] ?? 0);
  const progress = Math.max(0, Math.min(1, proposal.votes / VOTES_NEEDED));
  const cast = (direction: 1 | -1) => vote(proposal, direction).then(next => { setMine(next); setProblem(null); }, (error: unknown) => setProblem(error instanceof Error ? error.message : "Try again."));
  return (
    <div className="px-4 py-3">
      {proposal.fare ? <p className="font-medium">{proposal.fare.from_place} → {proposal.fare.to_place}</p> : null}
      <p className="text-subhead text-label-2"><Change proposal={proposal} /></p>
      <div className="mt-2 flex items-center gap-3">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-fill" aria-hidden="true">
          <i className="block h-full rounded-full bg-tint" style={{ width: progress * 100 + "%" }} />
        </span>
        <span className="text-footnote tabular-nums text-label-2">{proposal.votes} of {VOTES_NEEDED} votes</span>
      </div>
      <div className="mt-2 flex gap-2">
        <button type="button" aria-pressed={mine === 1} onClick={() => void cast(1)} className="min-h-9 flex-1 rounded-full bg-fill font-medium text-tint aria-pressed:bg-tint aria-pressed:text-white">Agree</button>
        <button type="button" aria-pressed={mine === -1} onClick={() => void cast(-1)} className="min-h-9 flex-1 rounded-full bg-fill font-medium text-tint aria-pressed:bg-tint aria-pressed:text-white">Disagree</button>
      </div>
      {problem ? <p role="alert" className="mt-1.5 text-footnote text-red">{problem}</p> : null}
    </div>
  );
}

/** Vote on the open change for this price, or suggest one. */
export function SuggestSheet({ open, onClose, fare, route }: { open: boolean; onClose: () => void; fare: FareRow; route: string }) {
  const proposals = useProposals();
  const suggest = useSuggest();
  const pending = proposals.data?.find(p => p.fare_id === fare.id);
  const [oneWay, setOneWay] = useState("");
  const [round, setRound] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const post = () => {
    const change = suggestion(fare, oneWay, round);
    if (!change) return setProblem("Enter a new price");
    suggest(fare.id, change).then(() => setProblem(null), (error: unknown) => setProblem(error instanceof Error ? error.message : "Try again."));
  };
  return (
    <Sheet open={open} onClose={onClose} title="Suggest a price"
      trailing={pending ? undefined : <button type="button" onClick={post} className="min-h-tap px-2 font-semibold text-tint">Post</button>}>
      {pending ? (
        <Section header="Up for a vote">
          <VoteCard proposal={{ ...pending, fare: pending.fare ?? { from_place: fare.from_place, to_place: fare.to_place, price: fare.price, round_trip: fare.round_trip } }} />
        </Section>
      ) : (
        <Section header={route} footer={problem ?? undefined}>
          <MoneyField label="New one-way price" placeholder={String(printedMoney(fare.price)).replace("$", "")} value={oneWay} onChange={value => setOneWay(cleanMoney(value))} />
          <MoneyField label="New round-trip price" placeholder={fare.round_trip ? String(printedMoney(fare.round_trip)).replace("$", "") : "None"} value={round} onChange={value => setRound(cleanMoney(value))} />
        </Section>
      )}
    </Sheet>
  );
}

/** Every open vote, for the About sheet. */
export function VotesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const proposals = useProposals();
  const sorted = [...(proposals.data ?? [])].sort((a, b) => b.votes - a.votes);
  return (
    <Sheet open={open} onClose={onClose} title="Open votes">
      {proposals.isError ? <p role="alert" className="px-4 py-6 text-center text-label-2">Couldn’t load votes</p> : null}
      {proposals.data && !sorted.length ? <p className="px-4 py-6 text-center text-label-2">No open votes</p> : null}
      {sorted.length ? <Section>{sorted.map(p => <VoteCard key={p.id} proposal={p} />)}</Section> : null}
    </Sheet>
  );
}

/** A route the sheet doesn't have: add it as a community price, published at once as before. */
export function AddPriceSheet({ open, onClose, catalog, from, to }: { open: boolean; onClose: () => void; catalog: Catalog; from: string; to: string }) {
  const add = useAddPrice();
  const pickup = catalog.resolvePlace(from);
  const dropoff = catalog.resolvePlace(to);
  // Fares are listed from a base, so a route to a base is saved the other way round.
  const bases = catalog.topPlaces;
  const reverse = bases.includes(dropoff) && !bases.includes(pickup);
  const base = reverse ? dropoff : pickup;
  const categories = [...new Set(catalog.fares.filter(fare => fare.from_place === base).map(fare => fare.category).filter(Boolean)), "Other"];
  const [category, setCategory] = useState(categories[0] ?? "Other");
  const [oneWay, setOneWay] = useState("");
  const [round, setRound] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const categoryId = useId();
  const publish = () => {
    if (!(parseFloat(oneWay) > 0)) return setProblem("Enter the one-way price");
    add({
      from_place: reverse ? dropoff : pickup, to_place: reverse ? pickup : dropoff, category,
      price: money(Number(oneWay)), round_trip: parseFloat(round) > 0 ? money(Number(round)) : null,
    }).then(onClose, (error: unknown) => setProblem(error instanceof Error ? error.message : "Try again."));
  };
  return (
    <Sheet open={open} onClose={onClose} title="Add this price" trailing={<button type="button" onClick={publish} className="min-h-tap px-2 font-semibold text-tint">Publish</button>}>
      <Section header={pickup + " → " + dropoff} footer={problem ?? undefined}>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={categoryId} className="flex-1">Category</label>
          <select id={categoryId} value={category} onChange={event => setCategory(event.target.value)} className="bg-transparent text-right text-tint outline-none">
            {categories.map(option => <option key={option}>{option}</option>)}
          </select>
        </div>
        <MoneyField label="One-way price" value={oneWay} onChange={value => setOneWay(cleanMoney(value))} />
        <MoneyField label="Round-trip price" value={round} onChange={value => setRound(cleanMoney(value))} />
      </Section>
    </Sheet>
  );
}

export function SuggestRow({ fare, onOpen }: { fare: FareRow; onOpen: () => void }) {
  const proposals = useProposals();
  const pending = proposals.data?.find(p => p.fare_id === fare.id);
  return (
    <Section>
      <Row label={pending ? "Price vote" : "Suggest a price"} detail={pending ? pending.votes + " of " + VOTES_NEEDED : undefined} tint={!pending} onClick={onOpen} />
    </Section>
  );
}
