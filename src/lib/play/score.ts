/**
 * Очки прогнозу — та сама схема, що play.score_round у базі (supabase/migrations/0015_play_schema.sql, рішення користувача
 * 19.11): точний слот P1 10, P2 8, P3 6, P4–P10 по 3; +1 за пілота з фактичного топ-10 не на своєму слоті; +10 весь подіум
 * точно; +30 уся десятка точно; гонка — +10 за вгадану команду, що не фінішувала, або за «усі фінішують».
 * Тут — для ПОПЕРЕДНІХ очок з неофіційних даних OpenF1 (рішення користувача 29.11): офіційні рахує база після data-sync, і
 * вони завжди мають пріоритет. Тест src/lib/play/__tests__/score.test.ts тримає ті самі приклади, що й тести SQL.
 */
import type { PredictionKind } from "./predictions";

export type Actual = {
  /** Фактичне місце за id пілота (лише класифіковані: у гонці зійшли/не стартували/дискваліфіковані — відсутні). */
  position: Map<number, number>;
  /** Команди (id), що мали хоч один некласифікований болід (лише гонка). */
  dnfTeams: Set<number>;
};

const SLOT_POINTS = [10, 8, 6];

export function scorePrediction(kind: PredictionKind, picks: (number | null)[], dnfTeam: number | null, allFinish: boolean, actual: Actual): number {
  let points = 0;
  let exact = 0;
  let podium = 0;
  picks.forEach((driver, i) => {
    if (driver === null) return;
    const slot = i + 1;
    const pos = actual.position.get(driver);
    if (pos === undefined) return;
    if (pos === slot) {
      points += SLOT_POINTS[i] ?? 3;
      exact++;
      if (slot <= 3) podium++;
    } else if (pos <= 10) points += 1;
  });
  if (podium === 3) points += 10;
  if (exact === 10) points += 30;
  if (kind === "R" && ((allFinish && actual.dnfTeams.size === 0) || (dnfTeam !== null && actual.dnfTeams.has(dnfTeam)))) points += 10;
  return points;
}
