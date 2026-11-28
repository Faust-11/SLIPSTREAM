"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useWeather, type WeatherPayload } from "@/components/weather/use-weather";
import type { Locale } from "@/i18n/config";
import { fill } from "@/i18n/fill";
import { plural } from "@/lib/plural";
import type { PrelimRow } from "@/lib/prelim";
import { gapTime, lapTime, raceTime } from "@/lib/race-math";
import type { SessionKind } from "@/lib/weather";
import { briefWeather, isQuali, isRace, type WeekendResults } from "@/lib/weekend";

export type WeekendLabels = {
  dry: string;
  wet: string;
  forecast: string;
  live: string;
  waiting: string;
  all: string;
  pos: string;
  driver: string;
  time: string;
  dnf: string;
  dns: string;
  dsq: string;
  lapsDown: Parameters<typeof plural>[2];
  credit: string;
};

type Live = { wx: WeatherPayload | "error" | null; res: WeekendResults | null; lang: Locale; labels: WeekendLabels; driverBase: string };
const Ctx = createContext<Live | null>(null);

/** Поки уікенд триває, перепитуємо результати кожні 2 хв (стільки ж живе кеш маршруту) — без перезавантаження сторінки. */
const POLL_MS = 120_000;
const ACTIVE_MS = 4 * 86_400_000;

function useResults(lang: Locale, year: number, round: number, enabled: boolean): WeekendResults | null {
  const [data, setData] = useState<WeekendResults | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    const load = () => {
      fetch(`/api/weekend/${lang}/${year}/${round}`, { signal: ctl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<WeekendResults>) : null))
        .catch(() => null)
        .then((d) => {
          if (ctl.signal.aborted) return;
          if (d) setData(d);
          const open = d?.sessions.some((s) => s.state !== "done" && s.start && Math.abs(Date.parse(s.start) - Date.now()) < ACTIVE_MS);
          // Джерело недоступне (триває сесія) — кілька повторів; уікенд активний — доки сторінка відкрита.
          if (open || (!d && ++tries < 30)) timer = setTimeout(load, POLL_MS);
        });
    };
    load();
    return () => {
      ctl.abort();
      clearTimeout(timer);
    };
  }, [lang, year, round, enabled]);
  return data;
}

/**
 * Обгортка списку сесій: один запит погоди й один — результатів на всі рядки. Рядки лишаються серверними.
 * results=false — результати вже є в базі (сторінка гонки, де в кожної сесії є найкращий), тоді OpenF1 не питаємо зовсім:
 * інакше кожна сторінка гонки з 2023 року робила б запити до OpenF1 (ліміт 30/хв), результати яких ніде не показуються.
 */
export function WeekendLive({ year, round, lang, labels, driverBase, results = true, children }: { year: number; round: number; lang: Locale; labels: WeekendLabels; driverBase: string; results?: boolean; children: ReactNode }) {
  const wx = useWeather(year, round);
  const res = useResults(lang, year, round, results);
  return <Ctx.Provider value={{ wx, res, lang, labels, driverBase }}>{children}</Ctx.Provider>;
}

/** Погода сесії одним рядком: «24 °C · сухо». Місце зарезервоване (без зсуву розкладки); даних нема — рядок порожній. */
export function SessionWeatherLine({ kind }: { kind: SessionKind }) {
  const live = useContext(Ctx);
  const s = live?.wx && live.wx !== "error" ? live.wx.sessions.find((x) => x.kind === kind) : undefined;
  const w = s?.data ? briefWeather(s.data) : null;
  return (
    <span className="wk-wx">
      {w && live && (
        <>
          <b className="num">{w.temp} °C</b> · {w.wet ? live.labels.wet : live.labels.dry}
          {s!.state === "forecast" && <small> ({live.labels.forecast})</small>}
        </>
      )}
    </span>
  );
}

function cell(kind: SessionKind, r: PrelimRow, labels: WeekendLabels, lang: Locale): string {
  if (r.status === "dsq") return labels.dsq;
  if (isQuali(kind)) return r.timeMs !== null ? lapTime(r.timeMs) : r.status === "dns" ? labels.dns : "—";
  if (r.status === "dnf") return labels.dnf;
  if (r.status === "dns") return labels.dns;
  if (r.position === 1 && r.timeMs !== null) return isRace(kind) ? raceTime(r.timeMs) : lapTime(r.timeMs);
  if (r.gapMs !== null) return gapTime(r.gapMs);
  if (r.lapsDown !== null) return fill(plural(r.lapsDown, lang, labels.lapsDown), { n: r.lapsDown });
  return "—";
}

/** Результати сесії: перша трійка одразу, решта — під «Усі результати». */
export function SessionResults({ kind, name }: { kind: SessionKind; name: string }) {
  const live = useContext(Ctx);
  const s = live?.res?.sessions.find((x) => x.kind === kind);
  if (!live || !s || s.state === "upcoming") return null;
  const { labels, lang, driverBase } = live;
  if (s.state !== "done") return <p className="wk-note">{s.state === "live" ? labels.live : labels.waiting}</p>;
  const line = (r: PrelimRow) => (
    <tr key={r.number} style={r.color ? ({ "--c": r.color } as React.CSSProperties) : undefined}>
      <td className="num">{r.position ?? "—"}</td>
      <th scope="row">{r.slug ? <a href={`${driverBase}/${r.slug}`}>{r.name}</a> : r.name}</th>
      <td className="num">{cell(kind, r, labels, lang)}</td>
    </tr>
  );
  const table = (rows: PrelimRow[], caption: string) => (
    <table className="wk-tbl">
      <caption className="sr-only">{caption}</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">{labels.pos}</th>
          <th scope="col">{labels.driver}</th>
          <th scope="col">{labels.time}</th>
        </tr>
      </thead>
      <tbody>{rows.map(line)}</tbody>
    </table>
  );
  return (
    <div className="wk-res">
      {table(s.rows.slice(0, 3), name)}
      {s.rows.length > 3 && (
        <details>
          <summary>{labels.all}</summary>
          {table(s.rows.slice(3), `${name} — ${labels.all}`)}
        </details>
      )}
    </div>
  );
}

/** Підпис джерел — лише коли щось із них показано. */
export function WeekendCredit() {
  const live = useContext(Ctx);
  const any = (live?.wx && live.wx !== "error" && live.wx.sessions.some((s) => s.data)) || live?.res?.sessions.some((s) => s.state === "done");
  if (!live || !any) return null;
  return (
    <p className="wk-credit">
      {live.labels.credit}{" "}
      <a href="https://openf1.org" rel="noopener">
        OpenF1
      </a>
      {", "}
      <a href="https://www.met.no/en" rel="noopener">
        MET Norway
      </a>
      .
    </p>
  );
}
