import "server-only";
import type { PlayConfig } from "./config";
import { isRowId, normalizePicks } from "./predictions";
import {
  chooseSeason,
  minRoundsFor,
  parseBreakdown,
  parseChampion,
  parseSeasonRow,
  type Champion,
  type HistoryApi,
  type HistoryPrediction,
  type SeasonRow,
  type StandingsApi,
} from "./standings";

/**
 * Читання таблиць гри (фаза 9d) з PostgREST схеми play. Публічні подання (season_standings, round_standings, champions) —
 * роль anon, ключ publishable у apikey; свої прогнози з очками — під JWT гравця (RLS predictions_own_select /
 * scores_own_select). Міграцій не потрібно: усе вже є в 0015.
 *
 * `isr: true` — запит для маршруту з ISR (кеш відповіді на CDN): тоді fetch без no-store, інакше Next рахує маршрут динамічним.
 */
type Opts = { token?: string | null; isr?: boolean; count?: boolean };
type Page = { rows: Record<string, unknown>[]; total: number | null };

const ISR_S = 60;

async function get(cfg: PlayConfig, path: string, o: Opts = {}): Promise<Page | null> {
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/rest/v1/${path}`, {
      headers: {
        apikey: cfg.key,
        accept: "application/json",
        "accept-profile": "play",
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
        ...(o.count ? { prefer: "count=exact" } : {}),
      },
      ...(o.isr ? { next: { revalidate: ISR_S } } : { cache: "no-store" as const }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const body = (await res.json().catch(() => null)) as unknown;
  if (!Array.isArray(body)) return null;
  const range = /\/(\d+)$/.exec(res.headers.get("content-range") ?? "");
  return { rows: body.filter((r) => r && typeof r === "object") as Record<string, unknown>[], total: range ? Number(range[1]) : null };
}

/**
 * Усі рядки сторінками: PostgREST Supabase мовчки обрізає відповідь на max-rows (1000). Запит мусить мати order=.
 * Більше `maxPages` сторінок — null (захист від безкінечного читання; гравців гри стільки поки немає).
 */
async function getAll(cfg: PlayConfig, path: string, o: Opts = {}, pageSize = 1000, maxPages = 5): Promise<Record<string, unknown>[] | null> {
  if (!/(^|&|\?)order=/.test(path)) throw new Error(`getAll(${path}): потрібен order=`);
  const all: Record<string, unknown>[] = [];
  for (let i = 0; i < maxPages; i++) {
    const page = await get(cfg, `${path}&limit=${pageSize}&offset=${all.length}`, { ...o, count: true });
    if (!page) return null;
    all.push(...page.rows);
    if (page.rows.length < pageSize || (page.total !== null && all.length >= page.total)) return all;
  }
  return null;
}

const eq = (v: string) => `eq.${encodeURIComponent(v)}`;

/** Чемпіони всіх сезонів і сезон для показу (chooseSeason). */
async function resolveSeason(cfg: PlayConfig, year: number, isr: boolean): Promise<{ season: number; champions: Champion[] } | null> {
  const [champs, latest] = await Promise.all([
    get(cfg, "champions?select=season_year,player,points,rounds_played,rounds_counted&order=season_year.desc,player.asc&limit=500", { isr }),
    get(cfg, "season_standings?select=season_year&order=season_year.desc&limit=1", { isr }),
  ]);
  if (!champs || !latest) return null;
  const champions = champs.rows.map(parseChampion).filter((c): c is Champion => c !== null);
  const top = latest.rows[0]?.season_year;
  const season = chooseSeason(year, typeof top === "number" ? top : null, new Set(champions.map((c) => c.season)));
  return { season, champions };
}

/** Таблиця сезону + зал слави (публічно; для маршруту з ISR). */
export async function getStandings(cfg: PlayConfig, year: number): Promise<StandingsApi | null> {
  const base = await resolveSeason(cfg, year, true);
  if (!base) return null;
  const raw = await getAll(cfg, `season_standings?select=player,points,rounds,place,rounds_counted,eligible&season_year=eq.${base.season}&order=place.asc,player.asc`, {
    isr: true,
  });
  if (!raw) return null;
  const rows = raw.map(parseSeasonRow).filter((r): r is SeasonRow => r !== null);
  const counted = typeof raw[0]?.rounds_counted === "number" ? raw[0].rounds_counted : 0;
  return {
    season: base.season,
    roundsCounted: counted,
    minRounds: minRoundsFor(counted),
    rows,
    champions: base.champions,
    closed: base.champions.some((c) => c.season === base.season),
  };
}

function parseMine(r: Record<string, unknown>): HistoryPrediction | null {
  const round = r.round;
  const kind = r.kind;
  const picks = normalizePicks(r.picks);
  if (typeof round !== "number" || (kind !== "Q" && kind !== "R") || !picks) return null;
  // Вбудований рядок play.scores: PostgREST віддає об'єкт (зв'язок один-до-одного: prediction_id — первинний ключ) або масив.
  const s = (Array.isArray(r.scores) ? r.scores[0] : r.scores) as Record<string, unknown> | null | undefined;
  const points = typeof s?.points === "number" ? s.points : null;
  return {
    round,
    kind,
    picks,
    dnfTeam: isRowId(r.dnf_team_id) ? r.dnf_team_id : null,
    allFinish: r.all_finish === true,
    points,
    breakdown: points === null ? null : parseBreakdown(s?.breakdown),
  };
}

/**
 * Історія гравця за сезон: свої прогнози з очками й розбором (RLS), місце в сезоні, місця на етапах, титули. Чужого тут
 * нічого — лише публічні таблиці, відфільтровані за моїм публічним ім'ям. Без кешу (маршрут динамічний).
 */
export async function getHistory(cfg: PlayConfig, token: string, year: number, publicName: string): Promise<HistoryApi | null> {
  const base = await resolveSeason(cfg, year, false);
  if (!base) return null;
  const s = base.season;
  const me = eq(publicName);
  const [mine, standing, players, places, perRound] = await Promise.all([
    get(cfg, `predictions?select=round,kind,picks,dnf_team_id,all_finish,scores(points,breakdown)&season_year=eq.${s}&order=round.desc,kind.asc&limit=200`, { token }),
    get(cfg, `season_standings?select=points,rounds,place,rounds_counted,eligible&season_year=eq.${s}&player=${me}&limit=1`),
    get(cfg, `season_standings?select=player&season_year=eq.${s}&limit=1`, { count: true }),
    get(cfg, `round_standings?select=round,place&season_year=eq.${s}&player=${me}&order=round.desc&limit=100`),
    getAll(cfg, `round_standings?select=round&season_year=eq.${s}&order=round.asc,player.asc`, {}, 1000, 10),
  ]);
  if (!mine || !standing || !players || !places) return null;

  const st = standing.rows[0];
  const counted = typeof st?.rounds_counted === "number" ? st.rounds_counted : 0;
  const row = st ? parseSeasonRow({ ...st, player: publicName }) : null;
  const sizes = new Map<number, number>();
  for (const r of perRound ?? []) if (typeof r.round === "number") sizes.set(r.round, (sizes.get(r.round) ?? 0) + 1);

  return {
    season: s,
    publicName,
    standing: row
      ? { place: row.place, players: players.total ?? row.place, points: row.points, rounds: row.rounds, roundsCounted: counted, minRounds: minRoundsFor(counted), eligible: row.eligible }
      : null,
    predictions: mine.rows.map(parseMine).filter((p): p is HistoryPrediction => p !== null),
    roundPlaces: places.rows.flatMap((r) =>
      typeof r.round === "number" && typeof r.place === "number" ? [{ round: r.round, place: r.place, players: perRound ? (sizes.get(r.round) ?? null) : null }] : [],
    ),
    countedRounds: [...sizes.keys()].sort((a, b) => b - a),
    titles: base.champions
      .filter((c) => c.player === publicName)
      .map((c) => ({ season: c.season, points: c.points, roundsPlayed: c.roundsPlayed, roundsCounted: c.roundsCounted })),
  };
}
