import { describe, expect, it } from "vitest";
import { makeMatcher, type OpenDriver, type OpenResult } from "../prelim";
import { briefWeather, sessionRows, sessionState } from "../weekend";

// Справжня відповідь OpenF1 /session_result кваліфікації Катару 2026 (session_key 11424, знято 28.11 19:31 UTC; п'ять рядків із 22):
// duration і gap_to_leader — масиви [Q1, Q2, Q3], null — відрізок, у якому пілот уже не їхав.
const Q: OpenResult[] = [
  {
    position: 1,
    driver_number: 63,
    dnf: false,
    dns: false,
    dsq: false,
    duration: [82.557, 82.079, 81.695],
    gap_to_leader: [0.0, 0.0, 0.0],
  },
  {
    position: 10,
    driver_number: 30,
    dnf: false,
    dns: false,
    dsq: false,
    duration: [84.1, 83.127, 83.134],
    gap_to_leader: [1.543, 1.048, 1.439],
  },
  {
    position: 11,
    driver_number: 87,
    dnf: false,
    dns: false,
    dsq: false,
    duration: [83.819, 83.367, null],
    gap_to_leader: [1.262, 1.288, null],
  },
  {
    position: 16,
    driver_number: 27,
    dnf: false,
    dns: false,
    dsq: false,
    duration: [83.867, 83.899, null],
    gap_to_leader: [1.31, 1.82, null],
  },
  {
    position: 22,
    driver_number: 11,
    dnf: false,
    dns: false,
    dsq: false,
    duration: [85.799, null, null],
    gap_to_leader: [3.242, null, null],
  },
];
const DRIVERS: OpenDriver[] = [
  {
    driver_number: 63,
    first_name: "George",
    last_name: "Russell",
    name_acronym: "RUS",
    team_name: "Mercedes",
    team_colour: "00D7B6",
  },
  {
    driver_number: 30,
    first_name: "Liam",
    last_name: "Lawson",
    name_acronym: "LAW",
    team_name: "Racing Bulls",
    team_colour: "6C98FF",
  },
  {
    driver_number: 87,
    first_name: "Oliver",
    last_name: "Bearman",
    name_acronym: "BEA",
    team_name: "Haas F1 Team",
    team_colour: "9C9FA2",
  },
  {
    driver_number: 27,
    first_name: "Nico",
    last_name: "Hulkenberg",
    name_acronym: "HUL",
    team_name: "Audi",
    team_colour: "F50537",
  },
  {
    driver_number: 11,
    first_name: "Sergio",
    last_name: "Perez",
    name_acronym: "PER",
    team_name: "Cadillac",
    team_colour: "909090",
  },
];
const match = makeMatcher([
  { id: "russell", forename: "George", surname: "Russell", code: "RUS" },
  { id: "hulkenberg", forename: "Nico", surname: "Hülkenberg", code: "HUL" },
]);
const display = (id: string) => ({ name: id.toUpperCase(), slug: id });

describe("sessionRows на справжніх даних OpenF1", () => {
  it("кваліфікація: час останнього відрізка, у якому пілот їхав (Q3 для 1–10, Q2 для 11–16, Q1 далі), без відривів", () => {
    const rows = sessionRows("Q", Q, DRIVERS, match, display);
    expect(rows.map((r) => [r.position, r.number, r.timeMs, r.gapMs])).toEqual([
      [1, 63, 81_695, null],
      [10, 30, 83_134, null],
      [11, 87, 83_367, null],
      [16, 27, 83_899, null],
      [22, 11, 85_799, null],
    ]);
    // Зіставлення з нашими пілотами (посилання) — і з діакритикою (Hülkenberg), невідомі лишаються без посилання.
    expect(rows[0]!.slug).toBe("russell");
    expect(rows[3]!.slug).toBe("hulkenberg");
    expect(rows[1]!.slug).toBeNull();
  });

  it("практика: число duration, відрив у секундах → мс (справжня FP3 Катару, session_key 11423)", () => {
    const fp: OpenResult[] = [
      {
        position: 1,
        driver_number: 63,
        dnf: false,
        dns: false,
        dsq: false,
        duration: 82.4,
        gap_to_leader: 0,
      },
      {
        position: 2,
        driver_number: 27,
        dnf: false,
        dns: false,
        dsq: false,
        duration: 82.649,
        gap_to_leader: 0.249,
      },
    ];
    const rows = sessionRows("FP3", fp, DRIVERS, match, display);
    expect(rows[0]!.timeMs).toBe(82_400);
    expect(rows[1]!.gapMs).toBe(249);
  });
});

describe("sessionState", () => {
  const start = Date.parse("2026-11-28T18:00:00Z");
  const end = Date.parse("2026-11-28T19:00:00Z");
  it("до старту — upcoming, під час — live, після без рядків — waiting, з рядками — done", () => {
    expect(sessionState(start, end, start - 1, 0)).toBe("upcoming");
    expect(sessionState(start, end, start + 1, 0)).toBe("live");
    expect(sessionState(start, end, end + 1, 0)).toBe("waiting");
    expect(sessionState(start, end, end + 1, 22)).toBe("done");
    expect(sessionState(NaN, end, end + 1, 22)).toBe("upcoming");
  });
});

describe("briefWeather", () => {
  it("середня температура повітря; мокро — за часткою дощу, а без замірів — за прогнозом", () => {
    const base = {
      air: [23.5, 24.6] as [number, number],
      track: null,
      humidity: null,
      wind: null,
      mm: null,
      condition: null,
    };
    expect(briefWeather({ ...base, rainShare: 0 })).toEqual({
      temp: 24,
      wet: false,
    });
    expect(briefWeather({ ...base, rainShare: 0.2 })).toEqual({
      temp: 24,
      wet: true,
    });
    expect(
      briefWeather({ ...base, rainShare: null, condition: "rain" }),
    ).toEqual({ temp: 24, wet: true });
    expect(briefWeather({ ...base, rainShare: null, mm: 0.1 })).toEqual({
      temp: 24,
      wet: true,
    });
    expect(
      briefWeather({ ...base, rainShare: null, condition: "clear" }),
    ).toEqual({ temp: 24, wet: false });
  });
});
