import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { money, printedMoney } from "../../lib/money";
import { supabase } from "../../lib/supabase";

/** A change to a sheet price that the community votes on. It applies at 10 net votes, as before. */
export const VOTES_NEEDED = 10;

export const Proposal = z.object({
  id: z.coerce.number(),
  fare_id: z.coerce.number(),
  new_price: z.string(),
  new_round_trip: z.string().nullable(),
  votes: z.coerce.number(),
  status: z.string(),
  fare: z.object({ from_place: z.string(), to_place: z.string(), price: z.string(), round_trip: z.string().nullable() }).nullable(),
});
export type Proposal = z.infer<typeof Proposal>;

export async function fetchProposals(): Promise<Proposal[]> {
  const { data, error } = await supabase.from("proposals")
    .select("id,fare_id,new_price,new_round_trip,votes,status,fare:fares(from_place,to_place,price,round_trip)")
    .eq("status", "open").order("created_at", { ascending: false });
  if (error) throw new Error("Couldn’t load open votes.");
  return z.array(Proposal).parse(data);
}

export function useProposals() {
  return useQuery({ queryKey: ["proposals"], queryFn: fetchProposals, staleTime: 60_000 });
}

/** One id per phone, kept where the old app kept it, so a vote cast there still counts as this phone's. */
export function voterId(storage: Storage = localStorage): string {
  let id = storage.getItem("fl_voter");
  if (!id) {
    id = "v-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    storage.setItem("fl_voter", id);
  }
  return id;
}

export function myVotes(storage: Storage = localStorage): Record<string, number> {
  try {
    const value = JSON.parse(storage.getItem("fl_my_votes") ?? "{}") as unknown;
    return value && typeof value === "object" ? (value as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function setMyVote(id: number, value: number, storage: Storage = localStorage) {
  const votes = Object.entries(myVotes(storage)).filter(([key]) => key !== String(id));
  if (value) votes.push([String(id), value]);
  storage.setItem("fl_my_votes", JSON.stringify(Object.fromEntries(votes)));
}

/** Vote up or down; the same vote again takes it back. Resolves to this phone's vote now. */
export function useVote() {
  const queryClient = useQueryClient();
  return async (proposal: Proposal, direction: 1 | -1): Promise<number> => {
    const current = myVotes()[proposal.id] ?? 0;
    const next = current === direction ? 0 : direction;
    const { error } = await supabase.rpc("cast_vote", { p_proposal_id: proposal.id, p_voter_id: voterId(), p_value: next });
    if (error) throw new Error(error.message.includes("too many") ? "Too many votes from this phone. Try again later." : "Your vote didn’t go through. Try again.");
    setMyVote(proposal.id, next);
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["proposals"] }), queryClient.invalidateQueries({ queryKey: ["catalog"] })]);
    return next;
  };
}

/** The new prices as they'll read on the sheet; null when nothing would change. */
export function suggestion(fare: { price: string; round_trip: string | null }, oneWay: string, roundTrip: string): { new_price: string; new_round_trip: string | null } | null {
  const price = oneWay ? money(Number(oneWay)) : fare.price;
  const round = roundTrip ? money(Number(roundTrip)) : null;
  const newPrice = printedMoney(price) === printedMoney(fare.price) ? fare.price : price;
  const newRound = round && printedMoney(round) !== printedMoney(fare.round_trip) ? round : null;
  return newPrice === fare.price && !newRound ? null : { new_price: newPrice, new_round_trip: newRound };
}

export function useSuggest() {
  const queryClient = useQueryClient();
  return async (fareId: number, change: { new_price: string; new_round_trip: string | null }) => {
    const { error } = await supabase.from("proposals").insert({ fare_id: fareId, ...change });
    // 409: someone already suggested a change for this price; their vote is open instead.
    if (error && error.code !== "23505") throw new Error(error.message.includes("too many") ? "Too many suggestions right now. Try again later." : "Your suggestion didn’t go through. Try again.");
    await queryClient.invalidateQueries({ queryKey: ["proposals"] });
  };
}

/** A new route, published to the sheet at once as a community price, as before. */
export function useAddPrice() {
  const queryClient = useQueryClient();
  return async (fare: { from_place: string; to_place: string; category: string; price: string; round_trip: string | null }) => {
    const { error } = await supabase.from("fares").insert({ ...fare, origin: "community" });
    if (error && error.code !== "23505") throw new Error(error.message.includes("too many") ? "Too many new prices right now. Try again later." : "The price didn’t save. Try again.");
    await queryClient.invalidateQueries({ queryKey: ["catalog"] });
  };
}
