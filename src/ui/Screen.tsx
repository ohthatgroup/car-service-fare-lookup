import type { ReactNode } from "react";

/** A root screen with an iOS large title, or the app's wordmark in its place. Content sits inside the safe areas, above the tab bar. */
export function Screen({ title, trailing, children }: { title: ReactNode; trailing?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+6rem+var(--tab-bar,0px))]">
      <header className="mb-3 flex min-h-tap items-end justify-between gap-3">
        <h1 className="text-large-title leading-(--text-large-title--line-height) font-bold tracking-tight">{title}</h1>
        {trailing}
      </header>
      {children}
    </main>
  );
}
