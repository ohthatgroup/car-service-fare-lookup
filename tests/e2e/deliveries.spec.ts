import { DRIVER_ID, emptyLedger, expect, mockDatabase, signInAs, signInAsOwner, test } from "./fixtures";

test("the owner can launch the private Brooklyn Run from a Deliveries tab", async ({ page }) => {
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAsOwner(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Sections" });
  await nav.getByRole("link", { name: "Deliveries" }).click();
  await expect(page).toHaveURL(/\/deliveries$/);
  const launcher = page.getByRole("link", { name: "Open Brooklyn Run" });
  await expect(launcher).toHaveAttribute("href", "https://brooklyn-delivery-run.inbox405419.chatgpt.site");
  await expect(launcher).toHaveAttribute("target", "_blank");
});

test("another driver cannot open the Deliveries tab or its direct URL", async ({ page }) => {
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAs(page, DRIVER_ID, "other.driver@example.com");
  await page.goto("/deliveries");
  await expect(page).toHaveURL(/\/$/);
  const nav = page.getByRole("navigation", { name: "Sections" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "Deliveries" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open Brooklyn Run" })).toHaveCount(0);
});

test("a signed-out visitor cannot open the direct Deliveries URL", async ({ mocked: page }) => {
  await page.goto("/deliveries");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Open Brooklyn Run" })).toHaveCount(0);
});
