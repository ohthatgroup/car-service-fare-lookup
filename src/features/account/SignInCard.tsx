import { useState } from "react";
import { signIn, useAccount } from "./session";
import { Glass } from "../../ui";

/** For someone signed out: what an account of their own gives them, and the one way in. */
export function SignInCard() {
  const account = useAccount();
  const [failed, setFailed] = useState(false);
  if (account.status !== "signedOut") return null;
  return (
    <section aria-label="Your own account" className="mb-6 rounded-card bg-surface px-5 pt-5 pb-4">
      <h3 className="text-headline font-semibold">Your own account</h3>
      <p className="mt-1 text-subhead text-label-2">Jobs, drives and earnings, private to you.</p>
      <button type="button"
        onClick={() => {
          setFailed(false);
          signIn().then(({ error }) => setFailed(!!error), () => setFailed(true));
        }}
        data-glass-host="" className="mt-4 flex min-h-tap w-full items-center justify-center rounded-full bg-tint font-semibold text-white">
        <Glass tinted />
        Sign in with Google
      </button>
      {failed ? <p role="alert" className="mt-2 text-center text-footnote text-red">Sign-in didn’t start</p> : null}
    </section>
  );
}
