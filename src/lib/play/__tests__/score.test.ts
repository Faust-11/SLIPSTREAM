import { describe, expect, it } from "vitest";
import type { PickDriver, PickTeam } from "@/lib/data/predictions";
import type { PrelimRow } from "@/lib/prelim";
import { prelimActual } from "../prelim-actual";
import { scorePrediction, type Actual } from "../score";

// Ті самі сценарії, що в scripts/db/test_play.py (play.score_round): попередні очки мусять рахуватись так само, як офіційні.
const top = (ids: number[], dnfTeams: number[] = []): Actual => ({ position: new Map(ids.map((d, i) => [d, i + 1])), dnfTeams: new Set(dnfTeams) });
const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe("scorePrediction — паритет з play.score_round", () => {
  it("ідеальна гонка + вгадана команда, що не фінішувала = 95", () => {
    expect(scorePrediction("R", ten, 5, false, top(ten, [5]))).toBe(95);
  });
  it("ідеальна кваліфікація = 85 (бонусу за сходи в кваліфікації нема)", () => {
    expect(scorePrediction("Q", ten, null, false, top(ten, [5]))).toBe(85);
  });
  it("пілоти поза топ-10 → 0", () => {
    expect(scorePrediction("R", [11, 12, 13, null, null, null, null, null, null, null], null, false, top([...ten, 11, 12, 13]))).toBe(0);
  });
  it("d2/d1 переставлені (+1 +1), d3 точно (6) = 8, подіуму нема", () => {
    expect(scorePrediction("R", [2, 1, 3, null, null, null, null, null, null, null], null, false, top(ten))).toBe(8);
  });
  it("десять «близьких» = 10", () => {
    expect(scorePrediction("R", [2, 3, 4, 5, 6, 7, 8, 9, 10, 1], null, false, top(ten))).toBe(10);
  });
  it("лише подіум = 34; «усі фінішують» при сходах — без бонусу; хибна команда — без бонусу", () => {
    const podium = [1, 2, 3, null, null, null, null, null, null, null];
    expect(scorePrediction("R", podium, null, false, top(ten, [5]))).toBe(34);
    expect(scorePrediction("R", podium, null, true, top(ten, [5]))).toBe(34);
    expect(scorePrediction("R", podium, 7, false, top(ten, [5]))).toBe(34);
  });
  it("«усі фінішують» без сходів = +10", () => {
    expect(scorePrediction("R", [1, 2, 3, null, null, null, null, null, null, null], null, true, top(ten))).toBe(44);
  });
});

describe("prelimActual — рядки OpenF1 → місця й команди", () => {
  const drivers = [
    { id: 101, number: 63, team: "mercedes" },
    { id: 102, number: 12, team: "mercedes" },
    { id: 103, number: 1, team: "mclaren" },
    { id: 104, number: 14, team: "aston-martin" },
  ] as PickDriver[];
  const teams = [
    { id: 9, slug: "mercedes" },
    { id: 1, slug: "mclaren" },
    { id: 117, slug: "aston-martin" },
  ] as PickTeam[];
  const row = (number: number, position: number | null, status: PrelimRow["status"] = "finished") => ({ number, position, status }) as PrelimRow;

  it("гонка: зійшов — не класифікований, його команда — серед тих, що не фінішували; невідомий номер ігнорується", () => {
    const a = prelimActual([row(63, 1), row(12, 2), row(1, 3), row(14, null, "dnf"), row(99, 4)], drivers, teams, true);
    expect([...a.position]).toEqual([
      [101, 1],
      [102, 2],
      [103, 3],
    ]);
    expect([...a.dnfTeams]).toEqual([117]);
  });
  it("кваліфікація: усі з місцем (і без часу), крім дискваліфікованих; команд «без фінішу» нема", () => {
    const a = prelimActual([row(63, 1), row(12, 2), row(1, 3, "dsq"), row(14, 22, "dns")], drivers, teams, false);
    expect([...a.position]).toEqual([
      [101, 1],
      [102, 2],
      [104, 22],
    ]);
    expect(a.dnfTeams.size).toBe(0);
  });
});
