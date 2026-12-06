import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Row, Section } from "../../ui";
import { signIn, signOut, useAccount } from "./session";

/** The signed-in driver's account in Settings, with sign-out. Someone signed out signs in from the card in About these prices. */
export function AccountSection() {
  const account = useAccount();
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  if (account.status === "loading") return null;
  if (account.status === "signedOut") {
    return (
      <Section header="Account" footer={failed ? "Sign-in didn’t start" : undefined}>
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
    <Section header="Account">
      <Row label={account.email || "Signed in"} />
      <Row
        label="Sign out"
        danger
        onClick={() => void signOut().finally(() => {
          // What this driver kept on the phone goes with them.
          for (const key of ["ledger", "aximote-status", "aximote", "drive-sync", "report-links"]) queryClient.removeQueries({ queryKey: [key] });
        })}
      />
    </Section>
  );
}
