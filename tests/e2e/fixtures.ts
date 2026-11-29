import { test as base, type Page } from "@playwright/test";
import catalog from "../fixtures/catalog.json";

/** Answers the app's database reads from the fixture catalog. */
export async function mockDatabase(page: Page) {
  await page.route("**/rest/v1/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith("/fares") ? catalog.fares : path.endsWith("/grid_cells") ? catalog.grid : path.endsWith("/base_rules") ? catalog.rules : [];
    await route.fulfill({ json: body });
  });
}

export const test = base.extend<{ mocked: Page }>({
  mocked: async ({ page }, use) => {
    await mockDatabase(page);
    await use(page);
  },
});
export { expect } from "@playwright/test";
