type Page = {
  querySelector: (selectors: string) => unknown;
  activeElement: { matches: (selectors: string) => boolean } | null;
  body: unknown;
};

/** A sheet is open, or the cursor is in a field: reloading now would lose what the driver is doing. */
export function busy(page: Page = document): boolean {
  if (page.querySelector("dialog[open]")) return true;
  const active = page.activeElement;
  return !!active && active !== page.body && active.matches("input, textarea, select, [contenteditable=''], [contenteditable='true']");
}
