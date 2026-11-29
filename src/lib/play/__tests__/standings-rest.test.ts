import { afterEach, describe, expect, it, vi } from "vitest";
import { playConfig } from "../config";
import { getHistory, getRoundSummary, getStandings } from "../standings-rest";

vi.mock("server-only", () => ({}));

const cfg = playConfig({ SUPABASE_URL: "https://p.supabase.test", SUPABASE_ANON_KEY: "sb_publishable_x" })!;
afterEach(() => vi.restoreAllMocks());

type Route = { match: RegExp; body: unknown; status?: number; total?: number };
/** Фейковий PostgREST: відповідь за першим збігом шляху; усі запити записуються. */
function serve(routes: Route[]) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    const r = routes.find((x) => x.match.test(url));
    if (!r) return new Response("[]", { status: 404 });
    const headers: Record<string, string> = r.total === undefined ? {} : { "content-range": `0-0/${r.total}` };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers });
  });
}
const urls = (spy: ReturnType<typeof serve>) => spy.mock.calls.map((c) => decodeURIComponent(String(c[0])));
const init = (spy: ReturnType<typeof serve>, re: RegExp) => spy.mock.calls.find((c) => re.test(String(c[0])))![1]!;

const champ = { season_year: 2026, player: "apex", points: 81, rounds_played: 1, rounds_counted: 1 };
const row = (player: string, place: number, points: number, rounds = 1) => ({ player, points, rounds, place, rounds_counted: 1, eligible: true });

describe("getStandings", () => {
  it("сезон календаря; рядки сторінками до кінця; мінімум участі; кеш ISR, не no-store; лише схема play, без токена", async () => {
    const spy = serve([
      { match: /champions\?/, body: [] },
      { match: /season_standings\?select=season_year&/, body: [{ season_year: 2026 }] },
      { match: /season_standings\?select=player,points/, body: [row("a", 1, 30), row("b", 2, 10)], total: 2 },
    ]);
    const d = await getStandings(cfg, 2026);
    expect(d).toMatchObject({ season: 2026, roundsCounted: 1, minRounds: 1, closed: false, champions: [] });
    expect(d!.rows.map((r) => r.player)).toEqual(["a", "b"]);
    const st = init(spy, /season_standings\?select=player/);
    expect(st.cache).toBeUndefined();
    expect((st as { next?: { revalidate: number } }).next).toEqual({ revalidate: 60 });
    const h = st.headers as Record<string, string>;
    expect(h["accept-profile"]).toBe("play");
    expect(h.authorization).toBeUndefined();
    expect(urls(spy).find((u) => u.includes("select=player,points"))).toMatch(/season_year=eq\.2026&order=place\.asc,player\.asc&limit=1000&offset=0/);
  });
  it("календар уже 2027, а 2026 не закрито — таблиця 2026; закрито — 2027", async () => {
    let spy = serve([
      { match: /champions\?/, body: [] },
      { match: /season_standings\?select=season_year&/, body: [{ season_year: 2026 }] },
      { match: /season_standings\?select=player/, body: [row("a", 1, 30)], total: 1 },
    ]);
    expect((await getStandings(cfg, 2027))!.season).toBe(2026);
    expect(urls(spy).some((u) => u.includes("season_year=eq.2026&order"))).toBe(true);
    vi.restoreAllMocks();
    spy = serve([
      { match: /champions\?/, body: [champ] },
      { match: /season_standings\?select=season_year&/, body: [{ season_year: 2026 }] },
      { match: /season_standings\?select=player/, body: [], total: 0 },
    ]);
    const d = await getStandings(cfg, 2027);
    expect(d).toMatchObject({ season: 2027, rows: [], roundsCounted: 0, closed: false });
    expect(d!.champions).toEqual([{ season: 2026, player: "apex", points: 81, roundsPlayed: 1, roundsCounted: 1 }]);
  });
  it("0018: сезон закрито без видимого чемпіона (0 чемпіонів / профіль видалено) — показуємо сезон календаря; без подання (ще не застосовано) — за champions", async () => {
    const spy = serve([
      { match: /champions\?/, body: [] },
      { match: /closed_seasons\?/, body: [{ season_year: 2026 }] },
      { match: /season_standings\?select=season_year&/, body: [{ season_year: 2026 }] },
      { match: /season_standings\?select=player/, body: [], total: 0 },
    ]);
    expect((await getStandings(cfg, 2027))!.season).toBe(2027);
    expect((init(spy, /closed_seasons/).headers as Record<string, string>).authorization).toBeUndefined();
    vi.restoreAllMocks();
    serve([
      { match: /champions\?/, body: [] },
      { match: /closed_seasons\?/, body: { code: "42P01" }, status: 404 },
      { match: /season_standings\?select=season_year&/, body: [{ season_year: 2026 }] },
      { match: /season_standings\?select=player/, body: [row("a", 1, 30)], total: 1 },
    ]);
    expect(await getStandings(cfg, 2027)).toMatchObject({ season: 2026, closed: false });
  });
  it("збій бази — null", async () => {
    serve([{ match: /champions/, body: { message: "x" }, status: 503 }]);
    expect(await getStandings(cfg, 2026)).toBeNull();
  });
});

describe("getRoundSummary (публічне revealed_predictions)", () => {
  it("сума й місце за сумою; запит без прогнозів (лише player, kind, points); сторінки за Content-Range", async () => {
    const spy = serve([
      {
        match: /revealed_predictions/,
        body: [
          { player: "a", kind: "Q", points: 22 },
          { player: "a", kind: "R", points: 53 },
          { player: "b", kind: "R", points: 75 },
        ],
        total: 3,
      },
    ]);
    const res = await getRoundSummary(cfg, 2026, 24);
    expect(res).toEqual({
      ok: true,
      rows: [
        { player: "a", q: 22, r: 53, qPending: false, rPending: false, total: 75, place: 1 },
        { player: "b", q: null, r: 75, qPending: false, rPending: false, total: 75, place: 1 },
      ],
    });
    expect(urls(spy)[0]).toMatch(/select=player,kind,points&season_year=eq\.2026&round=eq\.24&order=id\.asc&limit=1000&offset=0/);
  });
  it("збій — ok: false; без загальної кількості (Content-Range) — теж (не мовчки неповна таблиця)", async () => {
    serve([{ match: /revealed/, body: {}, status: 500 }]);
    expect(await getRoundSummary(cfg, 2026, 24)).toEqual({ ok: false });
    vi.restoreAllMocks();
    serve([{ match: /revealed/, body: [{ player: "a", kind: "Q", points: 1 }] }]);
    expect(await getRoundSummary(cfg, 2026, 24)).toEqual({ ok: false });
  });
  it("max-rows менший за сторінку: дочитує, доки не набере загальну кількість", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const offset = Number(new URL(String(input)).searchParams.get("offset"));
      const body = offset === 0 ? [{ player: "a", kind: "Q", points: 5 }] : offset === 1 ? [{ player: "b", kind: "Q", points: 3 }] : [];
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-range": `${offset}-${offset}/2` } });
    });
    const res = await getRoundSummary(cfg, 2026, 24);
    expect(res.ok && res.rows.map((r) => r.player)).toEqual(["a", "b"]);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe("getHistory", () => {
  const breakdown = { exact: 1, near: 0, podium_bonus: 0, top10_bonus: 0, dnf_bonus: 10, slots: [{ slot: 1, driver: 7, actual: 1, points: 10 }] };
  it("свої прогнози під JWT; очки з вбудованого scores (об'єкт або масив); місце, етапи, титули — за публічним ім'ям", async () => {
    const spy = serve([
      { match: /champions\?/, body: [{ ...champ, player: "Паддок" }, champ] },
      { match: /season_standings\?select=season_year&/, body: [{ season_year: 2026 }] },
      {
        match: /\/predictions\?/,
        body: [
          { round: 24, kind: "R", picks: [7, null, null, null, null, null, null, null, null, null], dnf_team_id: 191, all_finish: false, scores: { points: 20, breakdown } },
          { round: 24, kind: "Q", picks: [7, null, null, null, null, null, null, null, null, null], dnf_team_id: null, all_finish: false, scores: [{ points: 10, breakdown }] },
          { round: 23, kind: "Q", picks: [7, null, null, null, null, null, null, null, null, null], dnf_team_id: null, all_finish: false, scores: null },
        ],
      },
      { match: /season_standings\?select=points/, body: [{ points: 30, rounds: 1, place: 3, rounds_counted: 1, eligible: true }] },
      { match: /season_standings\?select=player&/, body: [{ player: "x" }], total: 17 },
      { match: /round_standings\?select=round,place/, body: [{ round: 24, place: 3 }] },
      { match: /round_standings\?select=round&/, body: [{ round: 24 }, { round: 24 }, { round: 24 }, { round: 22 }], total: 4 },
      { match: /\/drivers\?/, body: [{ id: 7, code: null, surname: "Sargeant" }] },
      { match: /\/teams\?/, body: [{ id: 191, name: "Red Bull" }] },
    ]);
    const d = await getHistory(cfg, "TOK", 2026, "Паддок");
    expect(d).toMatchObject({
      season: 2026,
      publicName: "Паддок",
      standing: { place: 3, players: 17, points: 30, rounds: 1, roundsCounted: 1, minRounds: 1, eligible: true },
      roundPlaces: [{ round: 24, place: 3, players: 3 }],
      countedRounds: [24, 22],
      titles: [{ season: 2026, points: 81, roundsPlayed: 1, roundsCounted: 1 }],
      names: { drivers: [{ id: 7, code: "SAR", name: "Sargeant" }], teams: [{ id: 191, name: "Red Bull" }] },
    });
    // Назви пілотів і команд — зі схеми f1 (публічна), лише id з моїх прогнозів.
    expect((init(spy, /\/drivers\?/).headers as Record<string, string>)["accept-profile"]).toBe("f1");
    expect(urls(spy).find((u) => u.includes("/drivers?"))).toContain("id=in.(7)");
    expect(d!.predictions.map((p) => [p.round, p.kind, p.points, p.breakdown?.dnfBonus ?? null])).toEqual([
      [24, "R", 20, 10],
      [24, "Q", 10, 10],
      [23, "Q", null, null],
    ]);
    const own = init(spy, /\/predictions\?/).headers as Record<string, string>;
    expect(own.authorization).toBe("Bearer TOK");
    // Публічні таблиці — без токена; фільтр за ім'ям закодовано.
    expect((init(spy, /season_standings\?select=points/).headers as Record<string, string>).authorization).toBeUndefined();
    expect(spy.mock.calls.map((c) => String(c[0])).find((u) => u.includes("select=points"))).toContain(`player=eq.${encodeURIComponent("Паддок")}`);
  });
  it("ще без оцінених — standing null; збій свого читання — null", async () => {
    serve([
      { match: /champions\?/, body: [] },
      { match: /season_standings\?select=season_year&/, body: [] },
      { match: /\/predictions\?/, body: [] },
      { match: /season_standings\?select=points/, body: [] },
      { match: /season_standings\?select=player&/, body: [], total: 0 },
      { match: /round_standings/, body: [], total: 0 },
    ]);
    expect(await getHistory(cfg, "TOK", 2026, "x")).toMatchObject({ season: 2026, standing: null, predictions: [], roundPlaces: [], countedRounds: [], titles: [] });
    vi.restoreAllMocks();
    serve([
      { match: /champions\?/, body: [] },
      { match: /season_standings\?select=season_year&/, body: [] },
      { match: /\/predictions\?/, body: { code: "PGRST301" }, status: 401 },
    ]);
    expect(await getHistory(cfg, "TOK", 2026, "x")).toBeNull();
  });
});
