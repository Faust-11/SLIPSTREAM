import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ currentPlayer: vi.fn() }));
const profile = vi.hoisted(() => ({ getProfile: vi.fn() }));
const rest = vi.hoisted(() => ({ getHistory: vi.fn() }));
vi.mock("@/lib/play/session", () => session);
vi.mock("@/lib/play/rest", () => profile);
vi.mock("@/lib/play/standings-rest", () => rest);

import { GET } from "../route";

const CFG = { url: "https://p.supabase.test", key: "k", issuer: "i", jwks: "j" };
const player = { cfg: CFG, user: { userId: "u1", accessToken: "TOK" }, unavailable: false };
const get = (qs = "year=2026") => GET(new Request(`https://outlap.test/api/predictions/history?${qs}`));

beforeEach(() => {
  Object.values({ ...session, ...profile, ...rest }).forEach((f) => f.mockReset());
  session.currentPlayer.mockResolvedValue(player);
  profile.getProfile.mockResolvedValue({ ok: true, profile: { nick: "Max", publicName: "Гравець AB12" } });
});

describe("GET /api/predictions/history", () => {
  it("ввійшов: історія за публічним ім'ям (не за ніком); без кешу; без user_id у відповіді", async () => {
    rest.getHistory.mockResolvedValue({ season: 2026, publicName: "Гравець AB12", standing: null, predictions: [], roundPlaces: [], countedRounds: [], titles: [] });
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(rest.getHistory).toHaveBeenCalledWith(CFG, "TOK", 2026, "Гравець AB12");
    expect(JSON.stringify(await res.json())).not.toMatch(/u1|TOK/);
  });
  it("коди: кривий рік 400, не ввійшов 401, без ніка 404, збій 503", async () => {
    expect((await get("year=x")).status).toBe(400);
    session.currentPlayer.mockResolvedValueOnce({ cfg: CFG, user: null, unavailable: false });
    expect((await get()).status).toBe(401);
    session.currentPlayer.mockResolvedValueOnce(null);
    expect((await get()).status).toBe(503);
    profile.getProfile.mockResolvedValueOnce({ ok: true, profile: null });
    expect((await get()).status).toBe(404);
    profile.getProfile.mockResolvedValueOnce({ ok: false });
    expect((await get()).status).toBe(503);
    rest.getHistory.mockResolvedValueOnce(null);
    expect((await get()).status).toBe(503);
  });
});
