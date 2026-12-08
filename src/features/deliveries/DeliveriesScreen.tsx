import { Screen } from "../../ui";

export default function DeliveriesScreen() {
  return (
    <Screen title="Deliveries">
      <section aria-labelledby="brooklyn-run-title" className="glass space-y-3 rounded-3xl p-4">
        <h2 id="brooklyn-run-title" className="text-xl font-semibold">Brooklyn Run</h2>
        <a
          className="inline-flex min-h-tap items-center justify-center rounded-full bg-tint px-4 font-semibold text-white"
          href="https://brooklyn-delivery-run.inbox405419.chatgpt.site"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open Brooklyn Run
        </a>
        <p className="text-sm text-label-2">
          If it opens without your progress, return to the original Brooklyn Run icon on your iPhone.
        </p>
      </section>
    </Screen>
  );
}
