import "server-only";
import type { PlayConfig } from "./config";
import { isRowId, normalizePicks } from "./predictions";
import {
  chooseSeason,
  minRoundsFor,
  parseBreakdown,
  parseChampion,
  parseSeasonRow,
  rankRound,
  type Champion,
  type HistoryApi,
  type HistoryPrediction,
  type RoundRow,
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
type Opts = { token?: string | null; isr?: boolean; count?: boolean; schema?: "play" | "f1" };
type Page = { rows: Record<string, unknown>[]; total: number | null };

const ISR_S = 60;

async function get(cfg: PlayConfig, path: string, o: Opts = {}): Promise<Page | null> {
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/rest/v1/${path}`, {
      headers: {
        apikey: cfg.key,
        accept: "application/json",
        "accept-profile": o.schema ?? "play",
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
 * Усі рядки сторінками: PostgREST мовчки обрізає відповідь на max-rows (у Supabase типово 1000, але може бути й менше), тому
 * кінець — за загальною кількістю з Content-Range (Prefer: count=exact), а не за «коротка сторінка». Запит мусить мати order=.
 * Більше `maxPages` сторінок або немає загальної кількості — null (не мовчки неповна таблиця).
 */
async function getAll(cfg: PlayConfig, path: string, o: Opts = {}, pageSize = 1000, maxPages = 5): Promise<Record<string, unknown>[] | null> {
  if (!/(^|&|\?)order=/.test(path)) throw new Error(`getAll(${path}): потрібен order=`);
  const all: Record<string, unknown>[] = [];
  for (let i = 0; i < maxPages; i++) {
    const page = await get(cfg, `${path}&limit=${pageSize}&offset=${all.length}`, { ...o, count: true });
    if (!page || page.total === null) return null;
    all.push(...page.rows);
    if (all.length >= page.total || page.rows.length === 0) return all;
  }
  return null;
}

const eq = (v: string) => `eq.${encodeURIComponent(v)}`;

/**
 * Чемпіони всіх сезонів, закриті сезони й сезон для показу (chooseSeason). Закритий сезон — з play.closed_seasons (0018): він
 * закритий і тоді, коли видимого чемпіона немає (0 чемпіонів, чемпіона заблоковано чи він видалив профіль). Поки 0018 не
 * застосовано (подання ще нема — 404), закриті сезони — за рядками champions, як раніше.
 */
async function resolveSeason(cfg: PlayConfig, year: number, isr: boolean): Promise<{ season: number; champions: Champion[]; closed: Set<number> } | null> {
  const [champs, latest, closures] = await Promise.all([
    get(cfg, "champions?select=season_year,player,points,rounds_played,rounds_counted&order=season_year.desc,player.asc&limit=500", { isr }),
    get(cfg, "season_standings?select=season_year&order=season_year.desc&limit=1", { isr }),
    get(cfg, "closed_seasons?select=season_year&order=season_year.desc&limit=500", { isr }),
  ]);
  if (!champs || !latest) return null;
  const champions = champs.rows.map(parseChampion).filter((c): c is Champion => c !== null);
  const closed = new Set(champions.map((c) => c.season));
  for (const r of closures?.rows ?? []) if (typeof r.season_year === "number") closed.add(r.season_year);
  const top = latest.rows[0]?.season_year;
  const season = chooseSeason(year, typeof top === "number" ? top : null, closed);
  return { season, champions, closed };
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
    closed: base.closed.has(base.season),
  };
}

/**
 * Підсумок етапу (фаза 9d) з публічного подання revealed_predictions (лише після дедлайну): очки кожного гравця за кваліфікацію
 * й гонку, місце за сумою оцінених частин — як play.round_standings (rank(), заблоковані відфільтровані поданням). Неоцінений
 * прогноз (points null) — «ще не оцінено», а не «прогнозу не було». Порядок за id — унікальний, сторінки стабільні.
 */
export async function getRoundSummary(cfg: PlayConfig, year: number, round: number): Promise<{ ok: true; rows: RoundRow[] } | { ok: false }> {
  const raw = await getAll(cfg, `revealed_predictions?select=player,kind,points&season_year=eq.${year}&round=eq.${round}&order=id.asc`);
  if (!raw) return { ok: false };
  const rows = raw.flatMap((r) =>
    typeof r.player === "string" && (r.kind === "Q" || r.kind === "R")
      ? [{ player: r.player, kind: r.kind as "Q" | "R", points: typeof r.points === "number" && Number.isFinite(r.points) ? r.points : null }]
      : [],
  );
  return { ok: true, rows: rankRound(rows) };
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
  const predictions = mine.rows.map(parseMine).filter((p): p is HistoryPrediction => p !== null);
  const names = await pickNames(cfg, predictions);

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
    predictions,
    roundPlaces: places.rows.flatMap((r) =>
      typeof r.round === "number" && typeof r.place === "number" ? [{ round: r.round, place: r.place, players: perRound ? (sizes.get(r.round) ?? null) : null }] : [],
    ),
    countedRounds: [...sizes.keys()].sort((a, b) => b - a),
    titles: base.champions
      .filter((c) => c.player === publicName)
      .map((c) => ({ season: c.season, points: c.points, roundsPlayed: c.roundsPlayed, roundsCounted: c.roundsCounted })),
    names,
  };
}

/**
 * Код і прізвище пілотів та назви команд з моїх прогнозів (схема f1, публічна) — для розбору в профілі, коли пілота чи команди вже
 * немає на поточній сітці. Збій — порожні списки: розбір лишається, лише з позначкою «невідомо».
 */
async function pickNames(cfg: PlayConfig, list: HistoryPrediction[]): Promise<HistoryApi["names"]> {
  const ids = [...new Set(list.flatMap((p) => [...p.picks, ...(p.breakdown?.slots.map((x) => x.driver) ?? [])]).filter((x): x is number => x !== null))];
  const teamIds = [...new Set(list.flatMap((p) => (p.dnfTeam === null ? [] : [p.dnfTeam])))];
  const [d, t] = await Promise.all([
    ids.length ? get(cfg, `drivers?select=id,code,surname&id=in.(${ids.join(",")})`, { schema: "f1" }) : null,
    teamIds.length ? get(cfg, `teams?select=id,name&id=in.(${teamIds.join(",")})`, { schema: "f1" }) : null,
  ]);
  return {
    drivers: (d?.rows ?? []).flatMap((r) =>
      typeof r.id === "number" && typeof r.surname === "string"
        ? [{ id: r.id, code: (typeof r.code === "string" && r.code ? r.code : r.surname.slice(0, 3)).toUpperCase(), name: r.surname }]
        : [],
    ),
    teams: (t?.rows ?? []).flatMap((r) => (typeof r.id === "number" && typeof r.name === "string" ? [{ id: r.id, name: r.name }] : [])),
  };
}
