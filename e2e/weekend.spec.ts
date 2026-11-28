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
  // Джерело відмовило по одній сесії (401) — вона «чекаємо», а не 500 і не порожній вікенд.
  expect(by("FP2").state).toBe("waiting");
  expect(by("FP2").rows).toHaveLength(0);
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

test("/uk/weekend/22 (390 px): результати, що приходять із затримкою, не зсувають сторінку (CLS < 0.1)", async ({ page }) => {
  await page.route("**/api/weekend/**", async (route) => {
    await new Promise((r) => setTimeout(r, 900));
    await route.continue();
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/uk/weekend/22", { waitUntil: "load" });
  await expect(page.locator(".wk-card .wk-tbl").first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.1);
});

test("/api/weekend, /api/prelim, /api/weather кешуються (ISR), а не рахуються на кожен запит; /weekend поза індексом", async ({ request, page }) => {
  // Аудит 28.11: без generateStaticParams маршрути з параметрами були динамічними, і revalidate не діяв (на проді — x-vercel-cache: MISS).
  for (const url of ["/api/weekend/uk/2026/22", "/api/prelim/uk/2026/21", "/api/weather/2025/24"]) {
    await request.get(url);
    const again = await request.get(url);
    expect(again.headers()["x-nextjs-cache"], url).toMatch(/HIT|STALE/);
  }
  await page.goto("/uk/weekend/22");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  expect(await (await request.get("/sitemap.xml")).text()).not.toContain("/weekend/");
});
