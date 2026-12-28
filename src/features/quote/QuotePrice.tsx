import { useState, type ReactNode } from "react";
import { money, plainPrice } from "../../lib/money";
import { PullDown, Section, SwitchRow, type MenuItem } from "../../ui";
import { useAccount } from "../account";
import { useLedger } from "../ledger";
import { useSaveRoutePrice, type PriceKind } from "../prices";
import { priceParts, withParts, type Catalog, type FareMatch, type PartEdits, type PriceParts } from "../fares";
import { MINIVAN, quoteAmount, rateQuote, sheetOptions, sheetQuote, usePricing, waitHoursOf, type PriceKey, type QuoteLine } from "../pricing";
import { formulaRows, type PublicFare } from "../share";
import type { Adjustments } from "./adjust";
import { AddOns } from "./AddOns";
import { BASE_LABEL, driveStatus } from "./BaseRows";
import { emptyDrives, type BaseDrives } from "./bases";
import { useOwnRate, type RateDraft } from "./ownRate";
import { QuoteActions } from "./QuoteActions";
import { RateSheet } from "./RateSheet";
import { QuoteLines } from "./QuoteLines";
import { TakeHomeBar } from "./TakeHomeBar";

/** Where the price came from: the formula from Google's drive, a saved price, or the fare sheet when there's no drive. */
export type PriceSource = "calculated" | "mine" | "base" | "sheet";
export const SOURCE_LABEL: Record<PriceSource, string> = { calculated: "Calculated", mine: "My price", base: "Base price", sheet: "Fare sheet" };

type SaveFor = "quote" | PriceKind;

type Props = {
  catalog: Catalog;
  /** The route's price, with a round trip price always there. */
  match: FareMatch;
  source: PriceSource;
  from: string;
  to: string;
  round: boolean;
  onRound: (round: boolean) => void;
  minivan: boolean;
  onMinivan: (minivan: boolean) => void;
  adjust: Adjustments;
  onAdjust: (value: Adjustments) => void;
  /** The other price for this route, in a gray row under this one: tap to quote it instead. */
  other?: { label: string; match: FareMatch; onUse: () => void };
  /** No calculated price yet: a gray Calculated row whose press asks Google, then says found or Not found. */
  getPrice?: GetPrice;
  /** The bases set on the Map, whose drives count in what the trip costs the driver. */
  bases: BaseDrives;
  /** A small button on the price card, such as the route's map. */
  corner?: ReactNode;
  /** After the price is saved, so the quote shows the saved price. */
  onSaved: (kind: PriceKind) => void;
};

export type GetPrice = { state: "ready" | "busy" | "notFound" | "failed"; onPress: () => void };

/** What the Calculated row reads before Google has the route: Get price, then Checking, then the answer. */
export function getPriceAmount(state: GetPrice["state"]): ReactNode {
  return state === "ready" ? <span className="text-tint">Get price</span>
    : state === "busy" ? "Checking…"
    : <span className="text-red">{state === "notFound" ? "Not found" : "Didn’t work · Try again"}</span>;
}

/**
 * A route's quote. The big price is the one to read out or share; tap it to type another. A typed price can be
 * saved for this quote only, as My price, or (the owner) as the Base price everyone sees. Add-ons sit below.
 */
export function QuotePrice({ catalog, match: given, source, from, to, round, onRound, minivan, onMinivan, adjust, onAdjust, other, getPrice, bases, corner, onSaved }: Props) {
  const pricing = usePricing();
  // A calculated price is priced here from its parts, with what was typed over them. On a one-way price whose drive
  // back has tolls, the Tolls line counts one way or both.
  const calculated = given.fare.origin === "calculated";
  const back = calculated && !round ? given.fare.tolls_back ?? 0 : 0;
  const tolls = back > 0 ? { trip: given.fare.tolls ?? 0, both: Math.round(((given.fare.tolls ?? 0) + back) * 100) / 100 } : null;
  const both = tolls != null && !!adjust.returnTolls;
  const driven = tolls && both ? { ...given.fare, tolls: tolls.both } : given.fare;
  const edits = (calculated && adjust.parts) || {};
  const typed = Object.values(edits).some(value => value != null);
  const parts = calculated ? priceParts(driven, edits, round, pricing) : null;
  const ownParts = calculated ? priceParts(driven, {}, round, pricing) : null;
  const plain = ownParts ? withParts(given, ownParts, both, pricing) : given;
  const match = parts ? withParts(given, parts, both, pricing) : given;
  const account = useAccount();
  const signedIn = account.status === "signedIn";
  const owner = signedIn && account.owner;
  const trip = round ? "round" : "oneway";
  // A route from a base takes that base's rules; any other takes the first base's, so the minivan addition is there on every trip.
  const rule = catalog.rulesByBase.get(match.fare.from_place) ?? catalog.rulesByBase.values().next().value;
  const options = sheetOptions(match, rule, trip);
  const minivanLabel = useLedger().data?.settings.minivanLabel;
  const vanLabel = minivanLabel?.trim() || MINIVAN;
  const quote = sheetQuote({ match, trip, minivan, minivanLabel, minivanAmount: adjust.vanAmount, airport: false, customPrice: adjust.customPrice, extras: adjust.extras }, rule);
  const listPrice = plainPrice(round ? match.fare.round_trip : match.fare.price);

  // The owner's own rate, one tap away in More. Stays with this route until the stops change.
  const [useRate, setUseRate] = useState(false);
  const [draft, setDraft] = useState<RateDraft | null>(null);
  const [editingRate, setEditingRate] = useState(false);
  const [rateEdits, setRateEdits] = useState(0);
  const own = useOwnRate({ catalog, from, to, round, sheetTotal: quote.complex ? null : quote.total, draft, waitHours: waitHoursOf(adjust.extras), listed: match.fare, typed: edits.miles != null || edits.minutes != null, empty: emptyDrives(bases) });
  const rateKey: PriceKey = round ? "rate-round" : "rate-oneway";
  // Your rate takes the mini van addition as the sheet and calculated prices do, and taking the line off takes it off both.
  const rateMinivan = minivan && options.minivan ? { rule, oneWay: plainPrice(match.fare.price), label: minivanLabel, amount: adjust.vanAmount } : null;
  const rate = own.status === "ready" ? rateQuote(own.result.fare, adjust.customPrice, rateKey, adjust.extras, rateMinivan) : null;
  const rating = useRate && rate != null && own.status === "ready";

  const key: PriceKey = rating ? rateKey : trip;
  const custom = adjust.customPrice?.trip === key && adjust.customPrice.price > 0 ? adjust.customPrice.price : null;
  const listed = rating && own.status === "ready" ? own.result.fare : listPrice;
  const lines: QuoteLine[] = (rating ? rate.lines : quote.lines).filter(line => line.label !== "List price");
  const amount = rating ? money(rate.total) : quoteAmount(quote);
  const total = rating ? rate.total : quote.complex ? null : quote.total;
  const costs = own.status === "ready" && total != null ? own.at(total) : null;
  const setPrice = (price: number) => onAdjust({ ...adjust, customPrice: price > 0 && price !== listed ? { trip: key, price } : null });

  const label = custom != null ? "Your price" : rating ? (own.result.hourly ? "By the hour" : "Your rate") : typed ? "Your price" : SOURCE_LABEL[source];
  const caption = label + " · " + (round ? "Return" : "One way");
  // Back to the price this one replaced, or the route's other price: what the quote comes to with it, add-ons and all.
  const totalWith = (with_: FareMatch) => {
    const other = sheetQuote({ match: with_, trip, minivan, minivanLabel, airport: false, customPrice: null, extras: adjust.extras }, rule);
    return other.complex ? "" : money(other.total);
  };
  // Gray rows under the price, one for each other price this quote can use: the one a typed price or your rate
  // replaced, the route's other price, and (the owner) your rate. A tap uses it.
  type Choice = { label: string; amount: ReactNode; onUse: () => void };
  const choices: Choice[] = [];
  const clear = () => onAdjust({ ...adjust, customPrice: null, parts: undefined, vanAmount: undefined });
  if (custom != null || rating || typed || adjust.vanAmount != null) choices.push({ label: SOURCE_LABEL[source], amount: totalWith(plain), onUse: () => { setUseRate(false); clear(); } });
  if (other) choices.push({ label: other.label, amount: totalWith(other.match), onUse: () => { setUseRate(false); clear(); other.onUse(); } });
  if (getPrice) choices.push({ label: SOURCE_LABEL.calculated, amount: getPriceAmount(getPrice.state), onUse: () => { if (getPrice.state === "ready" || getPrice.state === "failed") getPrice.onPress(); } });
  if (own.status === "ready" && rate && !rating) choices.push({ label: "Your rate", amount: money(rate.total), onUse: () => { onAdjust({ ...adjust, customPrice: null }); setUseRate(true); } });
  if (own.status === "needsInputs") choices.push({ label: "Your rate", amount: <span className="text-tint">Set</span>, onUse: () => { setRateEdits(count => count + 1); setEditingRate(true); } });

  // A base whose drive isn't in yet (Return moved where the trip ends, or Google gave none): not in the costs until it is.
  for (const end of ["start", "end"] as const) {
    const { base, state, ask } = bases[end];
    if (signedIn && base && state !== "ready") choices.push({ label: BASE_LABEL[end], amount: driveStatus(state), onUse: () => { if (state === "ask" || state === "failed") ask(); } });
  }

  // A typed price is saved on Share, for whom the menu says; one with a part typed over is for this quote unless it says otherwise.
  const saveRoutePrice = useSaveRoutePrice();
  const [saveChoice, setSaveFor] = useState<SaveFor | null>(null);
  const saveFor: SaveFor = saveChoice ?? (custom == null ? "quote" : source === "base" && owner ? "base" : "mine");
  const [removeFailed, setRemoveFailed] = useState(false);
  const priced = custom ?? (typed ? listPrice : null);
  const canSave = signedIn && priced != null && !rating;
  const saving = canSave && saveFor !== "quote";
  const saveOptions = [
    { value: "quote" as const, label: "This quote" },
    { value: "mine" as const, label: "My price" },
    ...(owner ? [{ value: "base" as const, label: "Base price" }] : []),
  ];
  const save = async () => {
    if (priced == null || saveFor === "quote") return;
    await saveRoutePrice(from, to, round ? { round: priced } : { oneWay: priced }, saveFor);
    onAdjust({ ...adjust, customPrice: null, parts: undefined });
    onSaved(saveFor);
  };
  const remove = (kind: PriceKind) => {
    setRemoveFailed(false);
    saveRoutePrice(from, to, { oneWay: null, round: null }, kind).catch(() => setRemoveFailed(true));
  };

  const shareLines = lines;
  const basis: PublicFare["basis"] = rating ? { source: "rate" } : custom != null ? { source: "custom" }
    : typed ? { source: "custom", price: listPrice }
    : source === "mine" || source === "base" ? { source: "custom", price: listPrice }
    : match.fare.origin === "formula" || source === "calculated"
      ? { source: "formula", price: listPrice, oneWay: plainPrice(match.fare.price), miles: match.fare.miles ?? null, minutes: match.fare.minutes ?? null, tolls: match.fare.tolls ?? null }
      : { source: "sheet", price: listPrice };

  // The calculated price's formula, part by part, to show on the link with the rest of the breakdown.
  const formula = formulaRows(basis, round);
  const canShowBreakdown = lines.length > 1 || formula != null;
  // The More menu, in groups: your rate's miles and time, then removing a saved price.
  // Your rate itself is a row under the price; changing its miles and time stays a tap away here.
  const rateItems: MenuItem[] = [
    ...(own.status === "ready" ? [{ label: "Edit miles and time", onSelect: () => { setRateEdits(count => count + 1); setEditingRate(true); } }] : []),
  ];
  const removeItems: MenuItem[] = [
    ...(signedIn && source === "mine" ? [{ label: "Remove my price", danger: true, onSelect: () => remove("mine") }] : []),
    ...(owner && source === "base" ? [{ label: "Remove base price", danger: true, onSelect: () => remove("base") }] : []),
  ];
  const more = [rateItems, removeItems].flatMap(group => group.map((item, index) => ({ ...item, group: index === 0 })));

  return (
    <>
      <section className="relative mb-6 rounded-card bg-surface px-5 pt-4 pb-4" aria-label="Price">
        {corner}
        <EditablePrice amount={amount} value={custom ?? listed} onChange={setPrice} />
        {costs ? <TakeHomeBar trip={costs} /> : <p className="mt-1.5 text-subhead font-medium text-label-2">{caption}</p>}
        {total != null ? (
          <QuoteLines
            name={costs || lines.length > 1 ? label : null}
            lines={lines}
            parts={custom == null && !rating ? parts : null}
            onParts={change => onAdjust({ ...adjust, parts: changedParts({ ...edits, ...change }, ownParts) })}
            tolls={tolls ? {
              both, typed: edits.tolls != null, oneWay: tolls.trip, bothWays: tolls.both,
              onChange: next => onAdjust({ ...adjust, returnTolls: next, parts: { ...edits, tolls: undefined } }),
            } : null}
            van={options.minivan ? {
              label: vanLabel, on: minivan,
              onAmount: value => onAdjust({ ...adjust, vanAmount: value }),
              onToggle: on => { if (adjust.vanAmount != null) onAdjust({ ...adjust, vanAmount: undefined }); onMinivan(on); },
            } : null}
          />
        ) : null}
        {canSave ? (
          <div className="-mx-5 mt-3 flex min-h-tap items-center gap-3 border-t border-separator/60 px-5 pt-2">
            <span className="flex-1">Save for</span>
            <span className="text-tint"><PullDown label="Save for" title={saveOptions.find(option => option.value === saveFor)?.label ?? ""} value={saveFor} options={saveOptions} onChange={setSaveFor} /></span>
          </div>
        ) : null}
        {choices.some(choice => choice.amount) ? (
          <div className="-mx-5 -mb-4 mt-3 overflow-hidden rounded-b-card">
            {choices.filter(choice => choice.amount).map(choice => (
              <button key={choice.label} type="button" onClick={choice.onUse} className="flex min-h-tap w-full items-center gap-3 border-t border-separator/60 px-5 py-2.5 text-left text-label-2 active:bg-fill">
                <span className="flex-1">{choice.label}</span>
                <span className="tabular-nums">{choice.amount}</span>
              </button>
            ))}
          </div>
        ) : null}
        {match.fare.note ? <p className="mt-3 text-footnote text-label-2">{match.fare.note}</p> : null}
      </section>
      {removeFailed ? <p role="alert" className="px-4 pb-3 text-footnote text-red">Your price wasn’t removed. Try again.</p> : null}
      <AddOns adjust={adjust} onAdjust={onAdjust} round={{ checked: round, onChange: onRound }} route={{ from, to }} />
      {canShowBreakdown ? (
        <Section>
          <SwitchRow label="Breakdown on link" checked={adjust.shareBreakdown} onChange={shareBreakdown => onAdjust({ ...adjust, shareBreakdown })} />
        </Section>
      ) : null}
      {own.status === "ready" || own.status === "needsInputs" ? (
        <RateSheet key={rateEdits} open={editingRate} onClose={() => setEditingRate(false)}
          inputs={own.status === "ready" ? own.inputs : (draft ?? {})} rates={own.status === "ready" ? own.result.rates : own.rates}
          endsAtHub={own.endsAtHub} round={round} onChange={next => { setDraft(next); setUseRate(true); }} />
      ) : null}
      <QuoteActions
        fare={{ from, to, round, amount, lines: shareLines, showLines: adjust.shareBreakdown, ...(adjust.shareBreakdown && formula ? { showFormula: true } : {}), basis }}
        trip={key}
        listPrice={listed}
        listLabel={label}
        hasBreakdown={canShowBreakdown}
        adjust={adjust}
        onAdjust={onAdjust}
        logFare={own.status === "hidden" ? undefined : total}
        more={more}
        adjustable={false}
        shareLabel={saving ? "Save and share" : "Share"}
        alongShare={saving ? save : undefined}
      />
    </>
  );
}

/** What was typed over the parts, less any number typed back to what it was. */
function changedParts(edits: PartEdits, own: PriceParts | null): PartEdits {
  return Object.fromEntries(Object.entries(edits).filter(([part, value]) => value != null && value !== own?.[part as keyof PartEdits]));
}

/**
 * The big price, with a faint dotted line under it that says it can be changed. A tap turns it into the
 * price to type, in place; the add-ons go on top of what's typed.
 */
function EditablePrice({ amount, value, onChange }: { amount: string; value: number | null; onChange: (price: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value != null ? String(value) : "");
  const big = "font-rounded text-[3.5rem] leading-none font-bold tracking-tight tabular-nums";
  if (editing) {
    return (
      <label className={"flex items-baseline pr-12 " + big}>
        <span aria-hidden="true">$</span>
        <input
          aria-label="Price"
          inputMode="decimal"
          autoFocus
          value={text}
          onChange={event => {
            const next = event.target.value.replace(/[^\d.]/g, "");
            setText(next);
            onChange(parseFloat(next) || 0);
          }}
          onBlur={() => setEditing(false)}
          onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
          className="w-full min-w-0 bg-transparent caret-tint outline-none"
        />
      </label>
    );
  }
  return (
    <button type="button" onClick={() => { setText(value != null ? String(value) : ""); setEditing(true); }} aria-label={"Price " + amount + ", change it"} className={"pr-12 text-left " + big}>
      <span aria-live="polite" className="underline decoration-label-3 decoration-dotted decoration-2 underline-offset-[0.18em]">{amount}</span>
    </button>
  );
}
