"use client";

import { useEffect, useState } from "react";
import { useNowSeconds } from "@/components/calendar/clock";
import type { Locale } from "@/i18n/config";
import { gapTime, lapTime, raceTime } from "@/lib/race-math";
import type { SessionKind } from "@/lib/weather";
import { isQuali, isRace, type WeekendResults, type WeekendSession } from "@/lib/weekend";

/** Результати питаємо від п'ятниці (за 3 доби до старту гонки) і ще добу після неї. */
const BEFORE_MS = 3 * 86_400_000;
const AFTER_MS = 86_400_000;
const POLL_MS = 120_000;

/**
 * «Остання сесія» в панелі наступної гонки: перша трійка щойно завершеної практики чи кваліфікації (OpenF1, /api/weekend).
 * Поза гоночним вікендом — жодного запиту й порожньо.
 */
export function HmLatestSession({ lang, year, round, raceAt, names, title, driverBase }: { lang: Locale; year: number; round: number; raceAt: string; names: Record<SessionKind, string>; title: string; driverBase: string }) {
  // useNowSeconds — мілісекунди (кратні секунді), як і Date.parse (28.11: тут були секунди — блок не вмикався ніколи).
  const now = useNowSeconds();
  const race = Date.parse(raceAt);
  const due = now !== null && race - now < BEFORE_MS && now - race < AFTER_MS;
  const [last, setLast] = useState<WeekendSession | null>(null);

  useEffect(() => {
    if (!due) return;
    const ctl = new AbortController();
    const load = () => {
      fetch(`/api/weekend/${lang}/${year}/${round}`, { signal: ctl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<WeekendResults>) : null))
        .then((d) => {
          const done = d?.sessions.filter((s) => s.state === "done").at(-1);
          if (done) setLast(done);
        })
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      ctl.abort();
      clearInterval(timer);
    };
  }, [due, lang, year, round]);

  if (!due || !last) return null;
  return (
    <div className="hm-latest">
      <p>
        {title}: <b>{names[last.kind]}</b>
      </p>
      <ol>
        {last.rows.slice(0, 3).map((r) => (
          <li key={r.number}>
            <span className="num">{r.position ?? "—"}</span>
            {r.slug ? <a href={`${driverBase}/${r.slug}`}>{r.name}</a> : <span>{r.name}</span>}
            <span className="num">
              {r.timeMs !== null && (r.position === 1 || isQuali(last.kind))
                ? isRace(last.kind)
                  ? raceTime(r.timeMs)
                  : lapTime(r.timeMs)
                : r.gapMs !== null
                  ? gapTime(r.gapMs)
                  : "—"}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
