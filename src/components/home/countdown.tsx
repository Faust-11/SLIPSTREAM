"use client";

import { timeLeftSeconds, useNowSeconds } from "@/components/calendar/clock";
import { fill } from "@/i18n/fill";

export type CountdownLabels = { label: string; days: string; hours: string; minutes: string; seconds: string; started: string; live: string; then: string };
export type CountdownRound = { round: number; gp: string; raceAt: string };

/**
 * Відлік до старту наступної гонки (з секундами, крок — 1 с: clock.ts useNowSeconds). Як календар (NextRace): клієнт бере перший етап, що ще не
 * стартував, — дані оновлюються після фінішу, і до того збірка вважала б наступною вже стартовану (рев'ю PR #25).
 * Сервер і перший кадр — «—» (без розбіжності гідратації). Сітка відліку завжди тієї ж висоти — без зсуву розкладки.
 * Поки гонка показаного етапу йде (від старту до endAt — next-race.ts raceEndAt), картка цього Гран-прі не відлічує до
 * наступного етапу, а пише «гонка триває» (відгук користувача 29.11, Катар); після endAt головна сама перемикається на
 * панель наступного етапу (HmNextSwitch), а відлік «далі — етап N» лишається лише запасним, коли такої панелі нема.
 */
export function HmCountdown({ rounds, shown, endAt, labels }: { rounds: CountdownRound[]; shown: number; endAt: number | null; labels: CountdownLabels }) {
  const now = useNowSeconds();
  const live = now !== null && endAt !== null && now < endAt && rounds.some((r) => r.round === shown && Date.parse(r.raceAt) <= now);
  if (live) {
    return (
      <div className="hm-count-wrap">
        <p className="hm-count-note">{labels.live}</p>
      </div>
    );
  }
  const next = now === null ? rounds.find((r) => r.round === shown) : rounds.find((r) => Date.parse(r.raceAt) > now);
  const startedShown = now !== null && rounds.some((r) => r.round === shown && Date.parse(r.raceAt) <= now);
  const c = next && now !== null ? timeLeftSeconds(Date.parse(next.raceAt) - now - 1) : null;
  return (
    <div className="hm-count-wrap">
      {startedShown && (
        <p className="hm-count-note">
          {labels.started}
          {next && ` ${fill(labels.then, { round: next.round, gp: next.gp })}`}
        </p>
      )}
      {(next || !startedShown) && (
        <div className="hm-count" role="timer" aria-label={labels.label}>
          {(
            [
              [c?.d, labels.days],
              [c?.h, labels.hours],
              [c?.m, labels.minutes],
              [c?.s, labels.seconds],
            ] as const
          ).map(([v, l], i) => (
            <div key={l}>
              {/* Хвилини й секунди — завжди дві цифри, щоб ширина не стрибала щосекунди. */}
              <b className="num">{v === undefined ? "—" : i >= 2 ? String(v).padStart(2, "0") : v}</b>
              <span>{l}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
