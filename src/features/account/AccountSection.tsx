import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Row, Section } from "../../ui";
import { signIn, signOut, useAccount } from "./session";

/** Sign-in for the driver who owns the ledger. Everyone else keeps the price list as it is. */
export function AccountSection() {
  const account = useAccount();
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  if (account.status === "loading") return null;
  if (account.status === "signedOut") {
    return (
      <Section header="Driver" footer={failed ? "Sign-in didn’t start. Check your signal and try again." : "For the driver who keeps a ledger here. The price list needs no sign-in."}>
        <Row
          label="Sign in with Google"
          tint
          onClick={() => {
            setFailed(false);
            signIn().then(({ error }) => setFailed(!!error), () => setFailed(true));
          }}
        />
      </Section>
    );
  }
  return (
    <Section
      header="Driver"
      footer={account.owner ? "Your rate and job logging show on every quote." : "This account has no ledger here. The price list works as before."}
    >
      <Row label={account.email || "Signed in"} subtitle="Signed in with Google" />
      <Row
        label="Sign out"
        tint
        onClick={() => void signOut().finally(() => queryClient.removeQueries({ queryKey: ["ledger"] }))}
      />
    </Section>
  );
}
