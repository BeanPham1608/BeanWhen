import { test, expect } from "@playwright/test";
import { analyse } from "./shared";
test("duration requires the same people", () => {
  const a = analyse({
    id: "x",
    title: "Test",
    date: "2026-12-12",
    zone: "UTC",
    start: 18,
    end: 22,
    duration: 2,
    guests: [
      { name: "A", slots: [18, 20, 21] },
      { name: "B", slots: [19, 20, 21] },
    ],
  });
  expect([a.best, a.score]).toEqual([20, 2]);
});
test("live mobile and desktop meeting", async ({ browser, page }) => {
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto(process.env.BASE_URL || "http://localhost:8787");
  await page.getByPlaceholder("e.g. Maths assignment").fill("Study");
  await page.keyboard.press("Enter");
  await page.getByPlaceholder("e.g. Bean").fill("Bean", { timeout: 5000 });
  await page.keyboard.press("Enter");
  const first = page.locator('[data-i="18"]');
  await first.click({ timeout: 5000 });
  await expect(first).toHaveClass(/yellow/);
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await phone.goto(page.url());
  await phone.getByPlaceholder("e.g. Bean").fill("Alex");
  await phone.keyboard.press("Enter");
  await phone.locator('[data-i="18"]').tap();
  await expect(first).toHaveClass(/green/);
  await phone.locator('[data-i="19"]').tap();
  await page.locator('[data-i="19"]').click();
  await expect(phone.locator(".best")).toContainText("2 of 2");
  expect(
    await phone.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await phone.close();
  await page.reload();
  await page.getByPlaceholder("e.g. Bean").fill("bean");
  await page.keyboard.press("Enter");
  await expect(page.locator(".person")).toHaveCount(2);
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await first.click();
  await expect(first).toHaveClass(/yellow/);
});

test("agenda hands off automatically and persists both topics", async ({
  browser,
  page,
}) => {
  await page.goto(process.env.BASE_URL || "http://localhost:8787");
  await page.getByLabel("Meeting name").fill("Study group");
  await page.keyboard.press("Enter");
  await page.getByLabel("Your nickname").fill("Bean");
  await page.getByRole("button", { name: "Join meeting" }).click();
  const plus = page.getByRole("button", { name: "Add agenda item" });
  await plus.click();
  const input = page.getByLabel("Agenda topic");
  await input.fill("Discuss assignment");
  const other = await browser.newPage({
    viewport: { width: 320, height: 720 },
    isMobile: true,
    hasTouch: true,
  });
  await other.goto(page.url());
  await other.getByLabel("Your nickname").fill("Alex");
  await other.getByRole("button", { name: "Join meeting" }).tap();
  const secondPlus = other.getByRole("button", { name: "Add agenda item" });
  await secondPlus.tap();
  await expect(other.getByRole("status")).toContainText("Bean is adding");
  const next = other.getByLabel("Agenda topic");
  await expect(next).toHaveCount(0);
  await input.press("Enter");
  await expect(next).toBeVisible({ timeout: 8000 });
  await expect(other.getByText("Discuss assignment")).toBeVisible();
  await next.fill("Water the plant");
  expect(
    await other.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await other.getByRole("button", { name: "Add", exact: true }).tap();
  await expect(page.getByText("Water the plant")).toBeVisible();
  await plus.click();
  await expect(input).toBeVisible();
  await secondPlus.tap();
  await expect(other.getByRole("status")).toContainText("Retrying");
  await input.press("Escape");
  await expect(next).toBeVisible({ timeout: 8000 });
  await other.getByRole("button", { name: "Cancel" }).tap();
  await other.close();
  await page.reload();
  await page.getByRole("button", { name: "Join meeting" }).click();
  await expect(page.locator(".agenda li span")).toHaveText([
    "Discuss assignment",
    "Water the plant",
  ]);
});
