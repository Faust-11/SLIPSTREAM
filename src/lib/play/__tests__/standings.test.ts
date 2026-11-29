import { describe, expect, it } from "vitest";
import { championsBySeason, chooseSeason, cmpName, minRoundsFor, parseBreakdown, parseChampion, parseSeasonRow, rankRound, tiedCount, titlesBy } from "../standings";

describe("chooseSeason: після фіналу — ще минулий сезон, поки його не закрито", () => {
  it("таблиці ще нема — сезон календаря", () => {
    expect(chooseSeason(2026, null, new Set())).toBe(2026);
  });
  it("календар уже 2027, 2026 не закрито — показуємо 2026", () => {
    expect(chooseSeason(2027, 2026, new Set())).toBe(2026);
  });
  it("2026 закрито — сезон календаря (2027, порожня таблиця)", () => {
    expect(chooseSeason(2027, 2026, new Set([2026]))).toBe(2027);
  });
  it("таблиця поточного сезону — він і є", () => {
    expect(chooseSeason(2027, 2027, new Set([2026]))).toBe(2027);
  });
});

describe("rankRound: як rank() у play.round_standings", () => {
  it("однакова сума — однакове місце (1, 1, 3); кваліфікація й гонка окремо; без прогнозу на частину — null", () => {
    const rows = rankRound([
      { player: "b", kind: "Q", points: 10 },
      { player: "b", kind: "R", points: 20 },
      { player: "a", kind: "R", points: 30 },
      { player: "c", kind: "Q", points: 5 },
    ]);
    expect(rows).toEqual([
      { player: "a", q: null, r: 30, qPending: false, rPending: false, total: 30, place: 1 },
      { player: "b", q: 10, r: 20, qPending: false, rPending: false, total: 30, place: 1 },
      { player: "c", q: 5, r: null, qPending: false, rPending: false, total: 5, place: 3 },
    ]);
    expect(tiedCount(rows).get(1)).toBe(2);
  });
  it("порожньо — порожньо; нічого ще не оцінено — теж порожньо (підсумку ще нема)", () => {
    expect(rankRound([])).toEqual([]);
    expect(rankRound([{ player: "a", kind: "Q", points: null }])).toEqual([]);
  });
  it("кваліфікацію оцінено, гонку ще ні (рев'ю 29.11): гонка — «ще не оцінено», а не «прогнозу не було»", () => {
    const rows = rankRound([
      { player: "a", kind: "Q", points: 21 },
      { player: "a", kind: "R", points: null },
      { player: "b", kind: "R", points: null },
    ]);
    expect(rows).toEqual([
      { player: "a", q: 21, r: null, qPending: false, rPending: true, total: 21, place: 1 },
      { player: "b", q: null, r: null, qPending: false, rPending: true, total: 0, place: 2 },
    ]);
  });
});

describe("допоміжне", () => {
  it("мінімум участі — половина етапів угору", () => {
    expect([1, 2, 3, 8, 23].map(minRoundsFor)).toEqual([1, 1, 2, 4, 12]);
  });
  it("імена порівнюються без регістру й без Intl", () => {
    expect(["b", "A", "a", "Б"].sort(cmpName)).toEqual(["A", "a", "b", "Б"]);
  });
  it("чемпіони: за сезонами (новіші спершу), титули гравця", () => {
    const c = [
      { season: 2026, player: "x", points: 81, roundsPlayed: 1, roundsCounted: 1 },
      { season: 2026, player: "Лусаїл", points: 81, roundsPlayed: 1, roundsCounted: 1 },
      { season: 2027, player: "x", points: 500, roundsPlayed: 20, roundsCounted: 24 },
    ];
    expect(championsBySeason(c).map((s) => [s.season, s.players.map((p) => p.player)])).toEqual([
      [2027, ["x"]],
      [2026, ["x", "Лусаїл"]],
    ]);
    expect(titlesBy(c).get("x")).toEqual([2027, 2026]);
  });
});

describe("розбір відповідей бази", () => {
  it("рядок таблиці сезону; чужа форма — null", () => {
    expect(parseSeasonRow({ player: "x", points: 10, rounds: 1, place: 1, eligible: true })).toEqual({ player: "x", points: 10, rounds: 1, place: 1, eligible: true });
    expect(parseSeasonRow({ player: "x", points: "10", rounds: 1, place: 1 })).toBeNull();
    expect(parseChampion({ season_year: 2026, player: "x", points: 1, rounds_played: 1, rounds_counted: 1 })).toMatchObject({ season: 2026 });
    expect(parseChampion({ player: "x" })).toBeNull();
  });
  it("breakdown play.scores (0015): слоти за порядком, бонуси; кривий — null", () => {
    const b = parseBreakdown({
      exact: 1,
      near: 1,
      podium_bonus: 0,
      top10_bonus: 0,
      dnf_bonus: 10,
      slots: [
        { slot: 2, driver: 5, actual: 4, points: 1 },
        { slot: 1, driver: 7, actual: 1, points: 10 },
        { slot: 3, driver: null, actual: null, points: 0 },
        "сміття",
      ],
    });
    expect(b).toEqual({
      slots: [
        { slot: 1, driver: 7, actual: 1, points: 10 },
        { slot: 2, driver: 5, actual: 4, points: 1 },
        { slot: 3, driver: null, actual: null, points: 0 },
      ],
      podiumBonus: 0,
      top10Bonus: 0,
      dnfBonus: 10,
    });
    expect(parseBreakdown(null)).toBeNull();
    expect(parseBreakdown({ slots: "x" })).toBeNull();
  });
});
