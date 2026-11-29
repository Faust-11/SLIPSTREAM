import { beforeEach, describe, expect, it, vi } from "vitest";

const rest = vi.hoisted(() => ({ getStandings: vi.fn() }));
vi.mock("@/lib/play/standings-rest", () => rest);

import { GET, revalidate } from "../route";

const call = (year: string) => GET(new Request(`https://outlap.test/api/predictions/standings/${year}`), { params: Promise.resolve({ year }) });

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://p.supabase.test");
  vi.stubEnv("SUPABASE_ANON_KEY", "k");
  rest.getStandings.mockReset();
});

describe("GET /api/predictions/standings/<рік>", () => {
  it("ISR 60 с; публічні дані без жодних даних гравця", async () => {
    expect(revalidate).toBe(60);
    const data = { season: 2026, roundsCounted: 1, minRounds: 1, rows: [], champions: [], closed: false };
    rest.getStandings.mockResolvedValue(data);
    const res = await call("2026");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(data);
    expect(rest.getStandings).toHaveBeenCalledWith(expect.objectContaining({ url: "https://p.supabase.test" }), 2026);
  });
  it("кривий рік — 404 без запиту до бази", async () => {
    for (const y of ["abcd", "26", "1999", "20260"]) expect((await call(y)).status).toBe(404);
    expect(rest.getStandings).not.toHaveBeenCalled();
  });
  it("збій бази — виняток (ISR лишає попередню відповідь)", async () => {
    rest.getStandings.mockResolvedValue(null);
    await expect(call("2026")).rejects.toThrow(/база недоступна/);
  });
  it("вхід вимкнено (немає ключів) — 503 без кешу", async () => {
    vi.stubEnv("SUPABASE_ANON_KEY", "");
    const res = await call("2026");
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
