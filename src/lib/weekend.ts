/**
 * Результати сесій уікенду (практики, кваліфікації, спринт, гонка) з OpenF1 — чисті функції без мережі. Збирання запитів і
 * кеш — src/lib/data/weekend.ts; відображення — src/components/weekend/. Дані неофіційні: офіційні приходять із Jolpica.
 */
import { buildRows, type DriverMatcher, type OpenDriver, type OpenResult, type PrelimRow } from "./prelim";
import type { SessionKind, WeatherData } from "./weather";

export type WeekendState = "upcoming" | "live" | "waiting" | "done";
export type WeekendSession = { kind: SessionKind; start: string | null; end: string | null; state: WeekendState; rows: PrelimRow[] };
export type WeekendResults = { year: number; round: number; updated: string; sessions: WeekendSession[] };

export const isQuali = (k: SessionKind) => k === "Q" || k === "SQ";
export const isRace = (k: SessionKind) => k === "R" || k === "SR";

/** Стан сесії на момент `now`; "waiting" — вже завершилась, а результатів ще нема. */
export function sessionState(startMs: number, endMs: number, now: number, rows: number): WeekendState {
  if (!Number.isFinite(startMs) || now < startMs) return "upcoming";
  if (now <= endMs) return "live";
  return rows > 0 ? "done" : "waiting";
}

/** Рядки сесії: у кваліфікації кожному показуємо власний найкращий час останнього відрізка (а не відрив). */
export function sessionRows(kind: SessionKind, results: OpenResult[], drivers: OpenDriver[], match: DriverMatcher, display: (id: string) => { name: string; slug: string }): PrelimRow[] {
  const rows = buildRows(results, drivers, match, display);
  if (!isQuali(kind)) return rows;
  const best = new Map(
    results.map((r) => {
      const d = Array.isArray(r.duration) ? [...r.duration].reverse().find((x) => typeof x === "number") : r.duration;
      return [r.driver_number, typeof d === "number" ? Math.round(d * 1000) : null] as const;
    }),
  );
  return rows.map((r) => ({ ...r, timeMs: r.status === "dsq" ? null : (best.get(r.number) ?? null), gapMs: null, lapsDown: null }));
}

/** Коротко про погоду сесії: середня температура повітря й «мокро» (дощ у замірах або опади в прогнозі). */
export function briefWeather(d: WeatherData): { temp: number; wet: boolean } {
  const wet = d.rainShare !== null ? d.rainShare > 0 : d.condition === "rain" || d.condition === "heavyrain" || d.condition === "thunder" || (d.mm ?? 0) >= 0.1;
  return { temp: Math.round((d.air[0] + d.air[1]) / 2), wet };
}
