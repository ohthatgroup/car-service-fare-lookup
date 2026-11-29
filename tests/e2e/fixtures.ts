import { test as base, type Page } from "@playwright/test";
import catalog from "../fixtures/catalog.json";

/**
 * Answers the app's database calls from the fixture catalog. Fares shared during the test are kept in
 * `saved`, keyed by code, and the shared-fare lookup reads them back.
 */
export async function mockDatabase(page: Page, saved = new Map<string, unknown>()) {
  await page.route("**/rest/v1/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/shares") && request.method() === "POST") {
      const row = request.postDataJSON() as { code: string; public_fare: unknown };
      saved.set(row.code, row.public_fare);
      await route.fulfill({ status: 201, body: "" });
      return;
    }
    if (path.endsWith("/rpc/fl_get_public_fare")) {
      const { p_code } = request.postDataJSON() as { p_code: string };
      await route.fulfill({ json: saved.get(p_code) ?? null });
      return;
    }
    const body = path.endsWith("/fares") ? catalog.fares : path.endsWith("/grid_cells") ? catalog.grid : path.endsWith("/base_rules") ? catalog.rules : [];
    await route.fulfill({ json: body });
  });
  return saved;
}

/** Records what the share sheet was given instead of opening it. */
export async function captureShareSheet(page: Page) {
  await page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { __shared: shared });
    Object.defineProperty(navigator, "share", { configurable: true, value: async (data: { url: string }) => void shared.push(data.url) });
  });
  return async () => page.evaluate(() => (window as unknown as { __shared: string[] }).__shared);
}

export const test = base.extend<{ mocked: Page }>({
  mocked: async ({ page }, use) => {
    await mockDatabase(page);
    await use(page);
  },
});
export { expect } from "@playwright/test";
