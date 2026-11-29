import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import uk from "@/i18n/dictionaries/uk.json";
import type { PickDriver, PickTeam } from "@/lib/data/predictions";
import type { HistoryApi, SeasonRow, StandingsApi } from "@/lib/play/standings";
import { ProfileHistory } from "../profile-history";
import { RoundSummary } from "../round-summary";
import { SeasonBoard, TOWER_LIMIT } from "../season-board";
import type { PredictionsText } from "../types";

const account = vi.hoisted(() => ({ value: { status: "anon" } as Record<string, unknown> }));
vi.mock("@/components/auth/account-store", () => ({ useAccount: () => account.value }));
vi.mock("@/components/calendar/clock", async () => ({
  ...(await vi.importActual<typeof import("@/components/calendar/clock")>("@/components/calendar/clock")),
  useNow: () => Date.parse("2026-11-29T12:00:00Z"),
}));

const text = uk.predictions as unknown as PredictionsText;
const row = (player: string, place: number, points: number, rounds = 1, eligible = true): SeasonRow => ({ player, place, points, rounds, eligible });
const upcoming = [
  { round: 22, gp: "Гран-прі Катару", deadlineAt: "2026-11-28T15:55:00Z", href: "/uk/predictions/22" },
  { round: 24, gp: "Гран-прі Абу-Дабі", deadlineAt: "2026-12-05T13:55:00Z", href: "/uk/predictions/24" },
];

function serve(body: unknown, status = 200) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));
}
const standings = (over: Partial<StandingsApi> = {}): StandingsApi => ({ season: 2026, roundsCounted: 1, minRounds: 1, rows: [], champions: [], closed: false, ...over });

beforeEach(() => {
  account.value = { status: "anon" };
});
afterEach(() => vi.restoreAllMocks());

describe("SeasonBoard (/predictions)", () => {
  it("порожньо: пояснення з найближчим ВІДКРИТИМ етапом (Катар уже закрито) і кнопка; зал слави — «гра стартує»", async () => {
    const spy = serve(standings());
    render(<SeasonBoard text={text} locale="uk" year={2026} done={21} total={24} upcoming={upcoming} />);
    expect(await screen.findByText(text.standings.emptyBig)).toBeInTheDocument();
    expect(spy.mock.calls[0]![0]).toBe("/api/predictions/standings/2026");
    expect(screen.getByText("Гран-прі Абу-Дабі")).toBeInTheDocument();
    expect(screen.queryByText("Гран-прі Катару")).toBeNull();
    expect(screen.getByRole("link", { name: "Прогноз на етап 24" })).toHaveAttribute("href", "/uk/predictions/24");
    expect(screen.getByText("Сезон 2026 · гра стартує")).toBeInTheDocument();
  });
  it("перші 10 + «ви» нижче через «· · ·»; решта — під «Показати всіх»; місця нарівно позначено", async () => {
    account.value = { status: "user", nick: "Паддок", publicName: "Паддок", profile: true };
    const rows = Array.from({ length: 17 }, (_, i) => row(i === 14 ? "Паддок" : `p${i + 1}`, i < 2 ? 1 : i + 1, 100 - i * 5));
    serve(standings({ rows }));
    render(<SeasonBoard text={text} locale="uk" year={2026} done={24} total={24} upcoming={[]} />);
    const tables = await screen.findAllByRole("table");
    const main = within(tables[0]!);
    const body = main.getAllByRole("row").slice(1);
    expect(body).toHaveLength(TOWER_LIMIT + 1); // 10 + мій рядок; «· · ·» — декоративний (aria-hidden)
    expect(tables[0]!.querySelector(".pd-skip")).not.toBeNull();
    expect(body.at(-1)).toHaveClass("pd-me");
    expect(within(body.at(-1)!).getByText("(ви)")).toBeInTheDocument();
    expect(main.getAllByTitle(text.standings.tie)).toHaveLength(2);
    expect(screen.getByText("Показати всіх: 17 гравців")).toBeInTheDocument();
    // Повний список під «Показати всіх» — усі після першої десятки, з моїм рядком (рев'ю 29.11): 17 − 10.
    expect(within(tables[1]!).getAllByRole("row").slice(1)).toHaveLength(7);
    // Сезон закінчився (24 з 24), титул ще не оформлено: лідери нарівно.
    expect(screen.getByText("Сезон 2026 · етапи завершено, титул ще не оформлено")).toBeInTheDocument();
    expect(screen.getByText(/Лідери нарівно/)).toBeInTheDocument();
  });
  it("кілька етапів: колонки «Етапів» і «За титул», «ще N» для тих, хто не досяг мінімуму; кубок чемпіона минулого сезону", async () => {
    serve(
      standings({
        season: 2027,
        roundsCounted: 8,
        minRounds: 4,
        rows: [row("apex", 1, 312, 8), row("newbie", 2, 40, 3, false)],
        champions: [{ season: 2026, player: "apex", points: 81, roundsPlayed: 1, roundsCounted: 1 }],
      }),
    );
    render(<SeasonBoard text={text} locale="uk" year={2027} done={8} total={24} upcoming={[]} />);
    expect(await screen.findByRole("columnheader", { name: "За титул" })).toBeInTheDocument();
    expect(screen.getByText("у грі")).toBeInTheDocument();
    expect(screen.getByText("ще 1")).toBeInTheDocument();
    expect(screen.getByText("3/8").closest("tr")).toHaveClass("pd-out");
    expect(screen.getByTitle("Чемпіон гри 2026")).toBeInTheDocument();
    expect(screen.getByText("Сезон 2027 · триває, етап 8 з 24")).toBeInTheDocument();
    expect(screen.getByText("Чемпіон 2026")).toBeInTheDocument();
    expect(screen.getByText("81 очко · етапів 1 з 1")).toBeInTheDocument();
  });
  it("збій API — повідомлення й «Спробувати ще раз»", async () => {
    serve({}, 503);
    render(<SeasonBoard text={text} locale="uk" year={2026} done={0} total={24} upcoming={[]} />);
    expect(await screen.findByText(text.standings.unavailable)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: text.standings.retry })).toBeInTheDocument();
  });
});

describe("RoundSummary (/predictions/<етап>)", () => {
  const rows = [
    { player: "apex", q: 30, r: 51, qPending: false, rPending: false, total: 81, place: 1 },
    { player: "Паддок", q: 22, r: 53, qPending: false, rPending: false, total: 75, place: 2 },
    { player: "solo", q: null, r: 12, qPending: false, rPending: false, total: 12, place: 3 },
    { player: "later", q: 3, r: null, qPending: false, rPending: true, total: 3, place: 4 },
  ];
  it("«Ваш етап»: місце з N, очки й частини; посилання на розбір у профілі; «—» без прогнозу на частину", () => {
    render(<RoundSummary rows={rows} me="Паддок" text={text} locale="uk" profileHref="/uk/profile#r-24" />);
    expect(screen.getByText("місце з 4")).toBeInTheDocument();
    expect(screen.getByText("очок · кваліфікація 22 + гонка 53")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: text.summary.toProfile })).toHaveAttribute("href", "/uk/profile#r-24");
    expect(screen.getByText("solo").closest("tr")).toHaveTextContent("—");
    // Гонку ще не оцінено — «…», не «—» (рев'ю 29.11).
    expect(within(screen.getByText("later").closest("tr")!).getByTitle(text.summary.pending)).toHaveTextContent("…");
    expect(screen.getByText("Паддок").closest("tr")).toHaveClass("pd-me");
  });
  it("ще ніхто не оцінений — пояснення, без таблиці; гість — без плашки «Ваш етап»", () => {
    const { rerender } = render(<RoundSummary rows={[]} me={null} text={text} locale="uk" profileHref="/uk/profile" />);
    expect(screen.getByText(text.summary.emptyBig)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    rerender(<RoundSummary rows={rows} me={null} text={text} locale="uk" profileHref="/uk/profile" />);
    expect(screen.queryByText(text.summary.yourK)).toBeNull();
  });
});

describe("ProfileHistory (/profile)", () => {
  const drivers: PickDriver[] = [
    { id: 7, short: "Расселл", name: "Джордж Расселл", code: "RUS", number: 63, team: "mercedes", teamName: "Mercedes", color: "#27D9C2", position: 2 },
    { id: 5, short: "Норріс", name: "Ландо Норріс", code: "NOR", number: 4, team: "mclaren", teamName: "McLaren", color: "#FF8000", position: 1 },
  ];
  const teams: PickTeam[] = [{ id: 210, slug: "haas", name: "Haas", color: "#B6BABD" }];
  const ten = (...f: (number | null)[]) => [...f, ...Array(10 - f.length).fill(null)] as (number | null)[];
  const seasons = { 2026: [{ round: 23, gp: "Гран-прі Катару", done: true }, { round: 24, gp: "Гран-прі Абу-Дабі", done: true }] };
  const history = (over: Partial<HistoryApi> = {}): HistoryApi => ({
    season: 2026,
    publicName: "Паддок",
    standing: { place: 3, players: 17, points: 33, rounds: 1, roundsCounted: 2, minRounds: 1, eligible: true },
    predictions: [
      {
        round: 24,
        kind: "R",
        picks: ten(7, 5),
        dnfTeam: 210,
        allFinish: false,
        points: 23,
        breakdown: { slots: [{ slot: 1, driver: 7, actual: 1, points: 10 }, { slot: 2, driver: 5, actual: 3, points: 1 }, { slot: 3, driver: null, actual: null, points: 0 }], podiumBonus: 0, top10Bonus: 0, dnfBonus: 10 },
      },
      { round: 24, kind: "Q", picks: ten(7, 99), dnfTeam: null, allFinish: false, points: 10, breakdown: { slots: [{ slot: 1, driver: 7, actual: 1, points: 10 }, { slot: 2, driver: 99, actual: null, points: 0 }], podiumBonus: 0, top10Bonus: 0, dnfBonus: 0 } },
    ],
    roundPlaces: [{ round: 24, place: 3, players: 17 }],
    countedRounds: [24, 23],
    titles: [],
    names: { drivers: [{ id: 99, code: "SAR", name: "Sargeant" }], teams: [] },
    ...over,
  });
  const mount = () => render(<ProfileHistory text={text} locale="uk" year={2026} seasons={seasons} drivers={drivers} teams={teams} upcoming={[]} />);

  it("плитки, етапи (без прогнозу — «прогнозу не було»), розбір слотів і бонусів; єдиний оцінений етап відкрито", async () => {
    const spy = serve(history());
    mount();
    expect(await screen.findByText("Мій сезон 2026")).toBeInTheDocument();
    expect(spy.mock.calls[0]![0]).toBe("/api/predictions/history?year=2026");
    expect(screen.getByText("місце з 17")).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
    expect(screen.getByText("Гран-прі Катару").closest("li")).toHaveTextContent("прогнозу не було");
    const r24 = document.getElementById("r-24")!;
    expect(r24.querySelector("details")).toHaveAttribute("open");
    expect(within(r24).getByText("3 місце з 17")).toBeInTheDocument();
    const race = within(r24).getByRole("table", { name: "Гонка · 23 очки" });
    expect(within(race).getByText("RUS").closest("tr")).toHaveTextContent("точно");
    expect(within(race).getByText("NOR").closest("tr")).toHaveTextContent("у десятці");
    expect(within(race).getByText("«Не фінішує»: Haas").closest("tr")).toHaveTextContent("+10");
    expect(screen.getByText("титулів поки немає")).toBeInTheDocument();
    // Пілота вже немає на сітці — код з бази (names), а не «невідомо».
    expect(within(r24).getByRole("table", { name: /^Кваліфікація/ })).toHaveTextContent("SAR");
  });
  it("ще не оцінено: пояснення замість плиток; збій — повідомлення", async () => {
    serve(history({ standing: null, predictions: [], roundPlaces: [], countedRounds: [] }));
    const { unmount } = mount();
    expect(await screen.findByText(text.history.emptyBig)).toBeInTheDocument();
    unmount();
    vi.restoreAllMocks();
    serve({}, 503);
    mount();
    expect(await screen.findByText(text.history.unavailable)).toBeInTheDocument();
  });
  it("титули: рядок з кубком і плитка з кількістю", async () => {
    serve(history({ titles: [{ season: 2026, points: 81, roundsPlayed: 1, roundsCounted: 1 }] }));
    mount();
    expect(await screen.findByText("Чемпіон 2026 · 81 очко")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("титул")).toBeInTheDocument());
  });
});
