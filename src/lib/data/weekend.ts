// Результати сесій уікенду з OpenF1 для /api/weekend/<мова>/<рік>/<етап> (рішення 28.11: «все результати — якнайшвидше»).
// База й перезбірка сайту тут не беруть участі: сторінка статична, дані клієнт бере з маршруту (ISR 2 хв).
// Ліміти OpenF1 (3 запити/с, 30/хв): сесії року + пілоти уікенду + по запиту на кожну завершену сесію, по черзі.
// Помилка джерела по сесії (401 безкоштовного доступу, 429) — сесія «чекаємо», решта показується; виняток (ISR лишає
// попередню відповідь) — лише коли недоступний сам список сесій.
import "server-only";
import type { Locale } from "@/i18n/config";
import { makeMatcher, type OpenDriver, type OpenResult } from "@/lib/prelim";
import { findRaceSession, kindOfSessionName, WEATHER_FROM_YEAR, type OpenSession, type SessionKind } from "@/lib/weather";
import { sessionRows, sessionState, type WeekendResults, type WeekendSession } from "@/lib/weekend";
import { makeDriver, loadNames } from "./season-page";
import { openf1, UA, weekendSource } from "./weather";

const DAY = 86_400_000;
const FALLBACK_MIN: Record<SessionKind, number> = { FP1: 60, FP2: 60, FP3: 60, Q: 60, SQ: 45, SR: 35, R: 120 };
/** Пауза між запитами: не більше трьох за секунду. */
const GAP_MS = 350;

export class UpstreamError extends Error {}

async function upstream<T>(url: string, revalidate: number): Promise<T> {
  const res = await fetch(url, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(8000), next: { revalidate } }).catch(() => null);
  // OpenF1 відповідає 404 «No results found», коли даних ще нема, — це порожньо, а не збій.
  if (res?.status === 404) return [] as T;
  if (!res?.ok) throw new UpstreamError(`OpenF1 ${res?.status ?? "network"}: ${url}`);
  return (await res.json()) as T;
}

/** null — такого етапу нема або сезон раніше за 2023. */
export async function getWeekendResults(year: number, round: number, locale: Locale, now: number = Date.now()): Promise<WeekendResults | null> {
  if (!Number.isInteger(year) || !Number.isInteger(round) || year < WEATHER_FROM_YEAR) return null;
  const src = await weekendSource(year, round);
  if (!src) return null;
  const fresh = !src.date || now - Date.parse(`${src.date}T12:00:00Z`) < 3 * DAY;

  const all = await upstream<OpenSession[]>(`${openf1()}/sessions?year=${year}`, fresh ? 600 : DAY / 1000);
  const race = src.date ? findRaceSession(all, src.date) : null;
  const open = race ? all.filter((s) => s.meeting_key === race.meeting_key && !s.is_cancelled) : [];

  const plan = src.sessions.map((s) => {
    const o = open.find((x) => kindOfSessionName(x.session_name) === s.kind) ?? null;
    const startMs = o ? Date.parse(o.date_start) : s.real && s.at ? Date.parse(s.at) : NaN;
    const end = o ? Date.parse(o.date_end) : NaN;
    const endMs = Number.isFinite(end) ? end : startMs + FALLBACK_MIN[s.kind] * 60_000;
    return { kind: s.kind, key: o?.session_key ?? null, startMs, endMs };
  });
  const ended = plan.filter((p) => p.key !== null && p.endMs < now);

  // Збій джерела — окремо для кожної сесії (аудит 28.11): 401 безкоштовного OpenF1 (поки триває будь-яка сесія і ще 30 хв після)
  // чи 429 по щойно завершеній сесії не мають ховати вже відомі результати інших. Така сесія — «чекаємо», наступний перерахунок
  // ISR (2 хв) спробує знову. Виняток лишається лише для списку сесій — без нього нема плану вікенду.
  const soft = <T,>(e: unknown, empty: T): T => {
    if (e instanceof UpstreamError) return empty;
    throw e;
  };
  let drivers: OpenDriver[] = [];
  const results = new Map<number, OpenResult[]>();
  for (const p of ended) {
    await new Promise((r) => setTimeout(r, GAP_MS));
    // Щойно завершена сесія — перепитуємо часто; давня вже не зміниться (штрафи офіційно приходять із Jolpica).
    const url = `${openf1()}/session_result?session_key=${p.key}`;
    results.set(p.key!, await upstream<OpenResult[]>(url, now - p.endMs < 2 * DAY ? 120 : 30 * (DAY / 1000)).catch((e: unknown) => soft(e, [] as OpenResult[])));
  }
  if (ended.some((p) => results.get(p.key!)!.length > 0)) {
    await new Promise((r) => setTimeout(r, GAP_MS));
    // Без пілотів рядки були б «#81» — тоді краще «чекаємо» для всіх, ніж безіменна таблиця.
    drivers = await upstream<OpenDriver[]>(`${openf1()}/drivers?meeting_key=${race!.meeting_key}`, fresh ? 600 : 30 * (DAY / 1000)).catch((e: unknown) => {
      results.clear();
      return soft(e, [] as OpenDriver[]);
    });
  }

  const names = await loadNames();
  const match = makeMatcher([...names.values()].map((r) => ({ id: r.id, forename: r.forename, surname: r.surname, code: r.code })));
  const display = (id: string) => {
    const d = makeDriver(id, names, locale);
    return { name: d.name, slug: d.slug };
  };

  const sessions: WeekendSession[] = plan.map((p) => {
    const raw = p.key !== null ? (results.get(p.key) ?? []) : [];
    // Пілоти саме цієї сесії (у практиках бувають резервні під тими ж номерами); нема — з усього уікенду.
    const own = drivers.filter((d) => (d as OpenDriver & { session_key?: number }).session_key === p.key);
    const rows = raw.length ? sessionRows(p.kind, raw, own.length ? own : drivers, match, display) : [];
    const iso = (ms: number) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
    return { kind: p.kind, start: iso(p.startMs), end: iso(p.endMs), state: sessionState(p.startMs, p.endMs, now, rows.length), rows };
  });
  return { year, round, updated: new Date(now).toISOString(), sessions };
}
