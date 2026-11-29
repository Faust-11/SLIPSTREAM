/**
 * Таблиці гри (фаза 9d): сезон, підсумок етапу, зал слави, історія гравця. Лише чисті функції й типи — їх ділять
 * сервер (src/lib/play/standings-rest.ts, обробники /api/predictions/*) і клієнт (компоненти таблиць).
 *
 * Джерела в базі (0015): play.season_standings (місце rank(): однакова сума — однакове місце 1, 1, 3; rounds_counted;
 * eligible — чи досяг гравець мінімуму участі ceil(N/2)), play.champions (закриті сезони), play.revealed_predictions
 * (очки кожного виду після дедлайну). Скрізь лише публічне ім'я (нік або «Гравець XXXX»), без user_id і пошти.
 */

export type SeasonRow = { player: string; points: number; rounds: number; place: number; eligible: boolean };

export type Champion = { season: number; player: string; points: number; roundsPlayed: number; roundsCounted: number };

/** Відповідь GET /api/predictions/standings/<рік>. */
export type StandingsApi = {
  /** Сезон, який показуємо (див. chooseSeason): після фіналу — ще минулий, поки його не закрито. */
  season: number;
  /** Етапів сезону, на які оцінено хоч один прогноз. */
  roundsCounted: number;
  /** Мінімум участі для титулу: ceil(roundsCounted / 2). */
  minRounds: number;
  rows: SeasonRow[];
  /** Усі чемпіони гри (усі сезони), новіші — спершу. */
  champions: Champion[];
  /** Сезон закрито (є чемпіони) — титул оформлено. */
  closed: boolean;
};

/**
 * Рядок підсумку етапу: очки за кваліфікацію й гонку. null — прогнозу на цю частину не було; qPending/rPending — прогноз є, але
 * ще не оцінений (play.score_round оцінює кожен вид, щойно є його результати: кваліфікацію можуть оцінити раніше за гонку).
 */
export type RoundRow = { player: string; q: number | null; r: number | null; qPending: boolean; rPending: boolean; total: number; place: number };

/** Розбір очок прогнозу (play.scores.breakdown, 0015). actual: null — пілот не класифікований / немає в результатах. */
export type SlotScore = { slot: number; driver: number | null; actual: number | null; points: number };
export type Breakdown = { slots: SlotScore[]; podiumBonus: number; top10Bonus: number; dnfBonus: number };

/** Мій прогноз з очками (історія в профілі). points: null — ще не оцінено. */
export type HistoryPrediction = {
  round: number;
  kind: "Q" | "R";
  picks: (number | null)[];
  dnfTeam: number | null;
  allFinish: boolean;
  points: number | null;
  breakdown: Breakdown | null;
};

/** Відповідь GET /api/predictions/history?year=. */
export type HistoryApi = {
  season: number;
  publicName: string;
  /** Моє місце в таблиці сезону; null — оцінених прогнозів ще нема. */
  standing: { place: number; players: number; points: number; rounds: number; roundsCounted: number; minRounds: number; eligible: boolean } | null;
  predictions: HistoryPrediction[];
  /** Моє місце на етапі й кількість гравців етапу (players: null — не вдалося порахувати). */
  roundPlaces: { round: number; place: number; players: number | null }[];
  /** Етапи сезону, на які в грі оцінено хоч один прогноз (для рядків «прогнозу не було»); [] — не вдалося прочитати. */
  countedRounds: number[];
  titles: { season: number; points: number; roundsPlayed: number; roundsCounted: number }[];
  /** Назви з бази для пілотів і команд моїх прогнозів — для тих, кого вже немає на сітці (заміни в сезоні, минулий сезон). */
  names: { drivers: { id: number; code: string; name: string }[]; teams: { id: number; name: string }[] };
};

export const minRoundsFor = (counted: number) => Math.ceil(counted / 2);

/**
 * Який сезон показувати. Календар (а з ним `year` сторінки) перемикається на наступний рік одразу після фіналу, а сезон гри
 * закривається (play.close_season) за кілька днів, коли устоються пізні зміни результатів. Тож: якщо в базі є таблиця
 * старішого сезону, ще не закритого, — показуємо її; інакше — сезон календаря.
 */
export function chooseSeason(calendarYear: number, latestScored: number | null, closedSeasons: ReadonlySet<number>): number {
  if (latestScored !== null && latestScored < calendarYear && !closedSeasons.has(latestScored)) return latestScored;
  return calendarYear;
}

/**
 * Місця за сумою оцінених частин: однакова сума — однакове місце (1, 1, 3), як rank() у play.round_standings. points: null —
 * прогноз ще не оцінений. Жодної оціненої частини в етапі — порожньо (підсумку ще нема). Порядок — місце, потім ім'я.
 */
export function rankRound(rows: { player: string; kind: "Q" | "R"; points: number | null }[]): RoundRow[] {
  if (!rows.some((x) => x.points !== null)) return [];
  const by = new Map<string, { q: number | null; r: number | null; qPending: boolean; rPending: boolean }>();
  for (const x of rows) {
    const cur = by.get(x.player) ?? { q: null, r: null, qPending: false, rPending: false };
    if (x.kind === "Q") {
      if (x.points === null) cur.qPending = true;
      else cur.q = (cur.q ?? 0) + x.points;
    } else if (x.points === null) cur.rPending = true;
    else cur.r = (cur.r ?? 0) + x.points;
    by.set(x.player, cur);
  }
  const list = [...by].map(([player, v]) => ({ player, ...v, total: (v.q ?? 0) + (v.r ?? 0) }));
  list.sort((a, b) => b.total - a.total || cmpName(a.player, b.player));
  let place = 0;
  return list.map((x, i) => {
    if (i === 0 || x.total !== list[i - 1]!.total) place = i + 1;
    return { ...x, place };
  });
}

/** Порівняння імен, однакове на сервері й у браузері (без Intl у клієнті — src/lib/fmt.ts): за кодовими точками, без регістру. */
export function cmpName(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Скільки гравців ділять це місце (позначка «=» біля місця). */
export function tiedCount<T extends { place: number }>(rows: readonly T[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of rows) m.set(r.place, (m.get(r.place) ?? 0) + 1);
  return m;
}

/** Роки титулів кожного гравця (значок-кубок у таблицях), новіші — спершу. */
export function titlesBy(champions: readonly Champion[]): Map<string, number[]> {
  const m = new Map<string, number[]>();
  for (const c of champions) m.set(c.player, [...(m.get(c.player) ?? []), c.season].sort((a, b) => b - a));
  return m;
}

/** Чемпіони за сезонами, новіші — спершу (зал слави). */
export function championsBySeason(champions: readonly Champion[]): { season: number; players: Champion[] }[] {
  const m = new Map<number, Champion[]>();
  for (const c of champions) m.set(c.season, [...(m.get(c.season) ?? []), c]);
  return [...m]
    .sort((a, b) => b[0] - a[0])
    .map(([season, players]) => ({ season, players: players.sort((a, b) => cmpName(a.player, b.player)) }));
}

// ---------------------------------------------------------------------------
// Розбір відповідей бази (захисно: чужа форма рядка — рядок пропускається, а не падає сторінка)
// ---------------------------------------------------------------------------

const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

export function parseSeasonRow(r: Record<string, unknown>): SeasonRow | null {
  const points = int(r.points);
  const rounds = int(r.rounds);
  const place = int(r.place);
  if (typeof r.player !== "string" || points === null || rounds === null || place === null) return null;
  return { player: r.player, points, rounds, place, eligible: r.eligible === true };
}

export function parseChampion(r: Record<string, unknown>): Champion | null {
  const season = int(r.season_year);
  const points = int(r.points);
  const played = int(r.rounds_played);
  const counted = int(r.rounds_counted);
  if (typeof r.player !== "string" || season === null || points === null || played === null || counted === null) return null;
  return { season, player: r.player, points, roundsPlayed: played, roundsCounted: counted };
}

export function parseBreakdown(v: unknown): Breakdown | null {
  if (!v || typeof v !== "object") return null;
  const b = v as Record<string, unknown>;
  if (!Array.isArray(b.slots)) return null;
  const slots: SlotScore[] = [];
  for (const s of b.slots as unknown[]) {
    if (!s || typeof s !== "object") continue;
    const o = s as Record<string, unknown>;
    const slot = int(o.slot);
    const points = int(o.points);
    if (slot === null || points === null) continue;
    slots.push({ slot, driver: int(o.driver), actual: int(o.actual), points });
  }
  slots.sort((a, c) => a.slot - c.slot);
  return { slots, podiumBonus: int(b.podium_bonus) ?? 0, top10Bonus: int(b.top10_bonus) ?? 0, dnfBonus: int(b.dnf_bonus) ?? 0 };
}
