import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./axe";

// Сторінка уікенду (28.11): результати практик і кваліфікації з OpenF1 (у e2e — scripts/dev/fake-services.mjs, етап 22).

test("/api/weekend: практика — відриви, кваліфікація — час останнього відрізка; невідомий етап — 404", async ({ request }) => {
  const res = await request.get("/api/weekend/uk/2026/22");
  expect(res.status()).toBe(200);
  const body = await res.json();
  const by = (k: string) => body.sessions.find((s: { kind: string }) => s.kind === k);
  expect(by("FP1").state).toBe("done");
  expect(by("FP1").rows).toHaveLength(4);
  expect(by("FP1").rows[1].gapMs).toBe(155);
  expect(by("Q").rows.map((r: { timeMs: number }) => r.timeMs)).toEqual([80500, 81600]);
  expect((await request.get("/api/weekend/uk/2026/99")).status()).toBe(404);
  expect((await request.get("/api/weekend/xx/2026/22")).status()).toBe(404);
});

for (const width of [320, 390, 1280]) {
  test(`/uk/weekend/22 (${width} px): сесії, перша трійка й «Усі результати», без прокрутки вбік`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/uk/weekend/22");
    const fp1 = page.locator(".wk-card").filter({ hasText: "Перше тренування" });
    await expect(fp1.locator(".wk-tbl").first().locator("tbody tr")).toHaveCount(3);
    await expect(fp1.locator(".wk-tbl").first()).toContainText("1:22.345");
    await fp1.locator("summary").click();
    await expect(fp1.locator("details tbody tr")).toHaveCount(1);
    await expect(page.locator(".wk-credit a[href='https://openf1.org']")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (width === 390) await expectNoA11yViolations(page);
  });
}
