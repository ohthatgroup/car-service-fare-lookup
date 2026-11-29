import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { printedMoney } from "../../lib/money";
import { supabase } from "../../lib/supabase";
import { Row, Section } from "../../ui";
import { useCatalog } from "../fares";

type Change = { id: number; status: string; new_price: string; fare: { from_place: string; to_place: string } | null };

/** For the owner: community prices and price changes, each with Undo. */
export function CommunityChanges() {
  const queryClient = useQueryClient();
  const catalog = useCatalog();
  const [problem, setProblem] = useState<string | null>(null);
  const changes = useQuery({
    queryKey: ["proposals", "recent"],
    queryFn: async () => {
      const { data, error } = await supabase.from("proposals").select("id,status,new_price,fare:fares(from_place,to_place)")
        .in("status", ["open", "applied"]).order("created_at", { ascending: false }).limit(20);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Change[];
    },
  });
  const community = (catalog.data?.fares ?? []).filter(fare => fare.origin === "community");
  const undo = async (kind: "fare" | "proposal", id: number, what: string) => {
    // Undo changes the price list for every driver, so it asks first, in the phone's own alert.
    if (!window.confirm(what)) return;
    setProblem(null);
    const { error } = await supabase.rpc("fl_undo_community" as never, { p_kind: kind, p_id: id } as never);
    if (error) {
      setProblem(error.code === "PGRST202" ? "Undo isn’t switched on yet" : "Undo didn’t work");
      return;
    }
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["catalog"] }), queryClient.invalidateQueries({ queryKey: ["proposals"] })]);
  };
  if (!community.length && !changes.data?.length) return null;
  return (
    <Section header="Community changes" footer={problem ?? undefined}>
      {community.map(fare => (
        <Row key={"f" + fare.id} label={fare.from_place + " → " + fare.to_place} subtitle={"Added " + printedMoney(fare.price)} detail="Undo" onClick={() => void undo("fare", fare.id, "Remove " + fare.from_place + " → " + fare.to_place + " from the price list?")} />
      ))}
      {(changes.data ?? []).map(change => (
        <Row key={"p" + change.id} label={change.fare ? change.fare.from_place + " → " + change.fare.to_place : "Price change"}
          subtitle={(change.status === "applied" ? "Changed to " : "Vote: ") + printedMoney(change.new_price)}
          detail={change.status === "applied" ? "Undo" : "Close vote"} onClick={() => void undo("proposal", change.id, change.status === "applied" ? "Put back the old price?" : "Close this vote?")} />
      ))}
    </Section>
  );
}
