import { useState, type ReactNode } from "react";
import { money, plainPrice } from "../../lib/money";
import { PullDown, Section, SwitchRow, type MenuItem } from "../../ui";
import { useAccount } from "../account";
import { useLedger } from "../ledger";
import { useSaveRoutePrice, type PriceKind } from "../prices";
import { withTolls, type Catalog, type FareMatch } from "../fares";
import { extrasLines, MINIVAN, miniVanAddition, quoteAmount, rateQuote, sheetOptions, sheetQuote, waitHoursOf, type PriceKey, type QuoteLine } from "../pricing";
import { formulaRows, type PublicFare } from "../share";
import type { Adjustments } from "./adjust";
import { AddOns } from "./AddOns";
import { useOwnRate, type RateDraft } from "./ownRate";
import { QuoteActions } from "./QuoteActions";
import { RateSheet } from "./RateSheet";
import { TripCosts } from "./TripCosts";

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
export function QuotePrice({ catalog, match: given, source, from, to, round, onRound, minivan, onMinivan, adjust, onAdjust, other, getPrice, corner, onSaved }: Props) {
  // The Tolls menu: on a calculated one-way price whose drive back has tolls, Trip and return prices both ways' tolls.
  const back = given.fare.origin === "calculated" && !round ? given.fare.tolls_back ?? 0 : 0;
  const tolls = back > 0 ? { trip: given.fare.tolls ?? 0, both: Math.round(((given.fare.tolls ?? 0) + back) * 100) / 100 } : null;
  const match = tolls && adjust.returnTolls ? withTolls(given, tolls.both) : given;
  const account = useAccount();
  const signedIn = account.status === "signedIn";
  const owner = signedIn && account.owner;
  const trip = round ? "round" : "oneway";
  // A route from a base takes that base's rules; any other takes the first base's, so the minivan addition is there on every trip.
  const rule = catalog.rulesByBase.get(match.fare.from_place) ?? catalog.rulesByBase.values().next().value;
  const options = sheetOptions(match, rule, trip);
  const minivanLabel = useLedger().data?.settings.minivanLabel;
  const quote = sheetQuote({ match, trip, minivan, minivanLabel, airport: false, customPrice: adjust.customPrice, extras: adjust.extras }, rule);
  const listPrice = plainPrice(round ? match.fare.round_trip : match.fare.price);

  // The owner's own rate, one tap away in More. Stays with this route until the stops change.
  const [useRate, setUseRate] = useState(false);
  const [draft, setDraft] = useState<RateDraft | null>(null);
  const [editingRate, setEditingRate] = useState(false);
  const [rateEdits, setRateEdits] = useState(0);
  const own = useOwnRate({ catalog, from, to, round, sheetTotal: quote.complex ? null : quote.total, draft, waitHours: waitHoursOf(adjust.extras), listed: match.fare });
  const rateKey: PriceKey = round ? "rate-round" : "rate-oneway";
  // Your rate takes the mini van addition as the sheet and calculated prices do, and the same More switch turns it off.
  const rateMinivan = minivan && options.minivan ? { rule, oneWay: plainPrice(match.fare.price), label: minivanLabel } : null;
  const rate = own.status === "ready" ? rateQuote(own.result.fare, adjust.customPrice, rateKey, adjust.extras, rateMinivan) : null;
  const rating = useRate && rate != null && own.status === "ready";

  const key: PriceKey = rating ? rateKey : trip;
  const custom = adjust.customPrice?.trip === key && adjust.customPrice.price > 0 ? adjust.customPrice.price : null;
  const listed = rating && own.status === "ready" ? own.result.fare : listPrice;
  const lines: QuoteLine[] = (rating ? rate.lines : quote.lines).filter(line => line.label !== "List price");
  const amount = rating ? money(rate.total) : quoteAmount(quote);
  const total = rating ? rate.total : quote.complex ? null : quote.total;
  const costs = own.status === "ready" && total != null ? own.at(total) : null;
  const perHour = costs?.effectivePerHour ?? null;
  const setPrice = (price: number) => onAdjust({ ...adjust, customPrice: price > 0 && price !== listed ? { trip: key, price } : null });

  const label = custom != null ? "Your price" : rating ? (own.result.hourly ? "By the hour" : "Your rate") : SOURCE_LABEL[source];
  const caption = [label, round ? "Return" : "One way", perHour != null ? money(perHour) + "/hr" : null].filter(Boolean).join(" · ");
  // Back to the price this one replaced, or the route's other price: what the quote comes to with it, add-ons and all.
  const totalWith = (with_: FareMatch) => {
    const other = sheetQuote({ match: with_, trip, minivan, minivanLabel, airport: false, customPrice: null, extras: adjust.extras }, rule);
    return other.complex ? "" : money(other.total);
  };
  // Gray rows under the price, one for each other price this quote can use: the one a typed price or your rate
  // replaced, the route's other price, and (the owner) your rate. A tap uses it.
  type Choice = { label: string; amount: ReactNode; onUse: () => void };
  const choices: Choice[] = [];
  const clear = () => onAdjust({ ...adjust, customPrice: null });
  if (custom != null || rating) choices.push({ label: SOURCE_LABEL[source], amount: totalWith(match), onUse: () => { setUseRate(false); clear(); } });
  if (other) choices.push({ label: other.label, amount: totalWith(other.match), onUse: () => { setUseRate(false); clear(); other.onUse(); } });
  if (getPrice) choices.push({ label: SOURCE_LABEL.calculated, amount: getPriceAmount(getPrice.state), onUse: () => { if (getPrice.state === "ready" || getPrice.state === "failed") getPrice.onPress(); } });
  if (own.status === "ready" && rate && !rating) choices.push({ label: "Your rate", amount: money(rate.total), onUse: () => { clear(); setUseRate(true); } });
  if (own.status === "needsInputs") choices.push({ label: "Your rate", amount: <span className="text-tint">Set</span>, onUse: () => { setRateEdits(count => count + 1); setEditingRate(true); } });

  // A typed price is saved on Share, for whom the menu says.
  const saveRoutePrice = useSaveRoutePrice();
  const [saveFor, setSaveFor] = useState<SaveFor>(source === "base" && owner ? "base" : "mine");
  const [removeFailed, setRemoveFailed] = useState(false);
  const canSave = signedIn && custom != null && !rating;
  const saving = canSave && saveFor !== "quote";
  const saveOptions = [
    { value: "quote" as const, label: "This quote" },
    { value: "mine" as const, label: "My price" },
    ...(owner ? [{ value: "base" as const, label: "Base price" }] : []),
  ];
  const save = async () => {
    if (custom == null || saveFor === "quote") return;
    await saveRoutePrice(from, to, round ? { round: custom } : { oneWay: custom }, saveFor);
    onAdjust({ ...adjust, customPrice: null });
    onSaved(saveFor);
  };
  const remove = (kind: PriceKind) => {
    setRemoveFailed(false);
    saveRoutePrice(from, to, { oneWay: null, round: null }, kind).catch(() => setRemoveFailed(true));
  };

  const shareLines = lines;
  const basis: PublicFare["basis"] = rating ? { source: "rate" } : custom != null ? { source: "custom" }
    : source === "mine" || source === "base" ? { source: "custom", price: listPrice }
    : match.fare.origin === "formula" || source === "calculated"
      ? { source: "formula", price: listPrice, oneWay: plainPrice(match.fare.price), miles: match.fare.miles ?? null, minutes: match.fare.minutes ?? null, tolls: match.fare.tolls ?? null }
      : { source: "sheet", price: listPrice };

  // The calculated price's formula, part by part, to show on the link with the rest of the breakdown.
  const formula = formulaRows(basis, round);
  const canShowBreakdown = lines.length > 1 || formula != null;
  // The More menu, in groups: your rate's miles and time, then this quote's options, then removing a saved price.
  const rateVanLine = rating ? rate.lines.find(line => line.label === (minivanLabel?.trim() || MINIVAN)) : undefined;
  const minivanAdd = !options.minivan ? null
    : rating ? (rateVanLine?.amount ?? miniVanAddition(round ? plainPrice(match.fare.price) : (custom ?? own.result.fare), rule, trip))
    : miniVanAddition(plainPrice(match.fare.price), rule, trip);
  // Your rate itself is a row under the price; changing its miles and time stays a tap away here.
  const rateItems: MenuItem[] = [
    ...(own.status === "ready" ? [{ label: "Edit miles and time", onSelect: () => { setRateEdits(count => count + 1); setEditingRate(true); } }] : []),
  ];
  const quoteItems: MenuItem[] = [
    ...(minivanAdd != null ? [{ label: "Mini van", detail: "+" + money(minivanAdd), checked: minivan, onSelect: () => onMinivan(!minivan) }] : []),
  ];
  const removeItems: MenuItem[] = [
    ...(signedIn && source === "mine" ? [{ label: "Remove my price", danger: true, onSelect: () => remove("mine") }] : []),
    ...(owner && source === "base" ? [{ label: "Remove base price", danger: true, onSelect: () => remove("base") }] : []),
  ];
  const more = [rateItems, quoteItems, removeItems].flatMap(group => group.map((item, index) => ({ ...item, group: index === 0 })));

  return (
    <>
      <section className="relative mb-6 rounded-card bg-surface px-5 pt-4 pb-4" aria-label="Price">
        {corner}
        <EditablePrice amount={amount} value={custom ?? listed} onChange={setPrice} />
        <p className="mt-1.5 text-subhead font-medium text-label-2">{caption}</p>
        {costs && (custom != null || extrasLines(adjust.extras).length > 0) ? <TripCosts trip={costs} /> : lines.length > 1 ? (
          <dl className="mt-4 border-t border-separator/60 pt-3 text-subhead">
            {lines.map((line, index) => (
              <div key={index} className="flex justify-between gap-3 py-0.5">
                <dt className="text-label-2">{line.label}</dt>
                <dd className="tabular-nums">{money(line.amount)}</dd>
              </div>
            ))}
          </dl>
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
      <AddOns adjust={adjust} onAdjust={onAdjust} round={{ checked: round, onChange: onRound }} route={{ from, to }} tolls={tolls} />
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
        perHour={perHour}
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
