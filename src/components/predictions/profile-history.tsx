"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LocalTime } from "@/components/calendar/local-time";
import { useNow } from "@/components/calendar/clock";
import type { Locale } from "@/i18n/config";
import { fill } from "@/i18n/fill";
import type { PickDriver, PickTeam } from "@/lib/data/predictions";
import type { HistoryApi, HistoryPrediction } from "@/lib/play/standings";
import { plural } from "@/lib/plural";
import { Cup, rich } from "./rich";
import type { PredictionsText } from "./types";

export type HistoryRound = { round: number; gp: string; done: boolean };
type Upcoming = { round: number; gp: string; deadlineAt: string | null; href: string };

/**
 * «Мій сезон» у профілі (фаза 9d): місце, етапи, очки, титули й розбір кожного етапу «за що» (слоти, бонуси). Дані — з
 * /api/predictions/history (лише свої: RLS бази), сторінка профілю статична. Якір #r-<етап> (з підсумку етапу) відкриває
 * розбір цього етапу.
 */
export function ProfileHistory({ text, locale, year, seasons, drivers, teams, upcoming }: {
  text: PredictionsText;
  locale: Locale;
  /** Сезон календаря (рік запиту; сезон відповіді може бути попереднім — ще не закритий). */
  year: number;
  /** Назви етапів сезону календаря й попереднього. */
  seasons: Record<number, HistoryRound[]>;
  drivers: PickDriver[];
  teams: PickTeam[];
  upcoming: Upcoming[];
}) {
  const h = text.history;
  const [data, setData] = useState<HistoryApi | null>(null);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const now = useNow();
  const scrolled = useRef(false);

  useEffect(() => {
    const ctl = new AbortController();
    fetch(`/api/predictions/history?year=${year}`, { cache: "no-store", credentials: "same-origin", signal: ctl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<HistoryApi>) : null))
      .then((d) => (d && Array.isArray(d.predictions) && Array.isArray(d.roundPlaces) ? d : null))
      .catch(() => null)
      .then((d) => {
        if (ctl.signal.aborted) return;
        if (!d) return setFailed(true);
        // Якір етапу (#r-23, з підсумку етапу): відкрити його розбір.
        const m = /^#r-(\d{1,2})$/.exec(window.location.hash);
        if (m) setTarget(Number(m[1]));
        setData(d);
      });
    return () => ctl.abort();
  }, [year]);

  // …і прокрутити до нього — один раз, коли розбір уже в DOM.
  useEffect(() => {
    if (!data || target === null || scrolled.current) return;
    scrolled.current = true;
    document.getElementById(`r-${target}`)?.scrollIntoView({ block: "start" });
  }, [data, target]);

  if (data === null) {
    return failed ? (
      <p className="au-err au-card" role="alert">
        {h.unavailable}
      </p>
    ) : (
      <p className="au-note au-card" role="status">
        {h.loading}
      </p>
    );
  }

  const names = new Map((seasons[data.season] ?? []).map((r) => [r.round, r]));
  const pts = (n: number) => fill(plural(n, locale, text.points), { n });
  const byRound = new Map<number, { Q?: HistoryPrediction; R?: HistoryPrediction }>();
  for (const p of data.predictions) byRound.set(p.round, { ...byRound.get(p.round), [p.kind]: p });
  const places = new Map(data.roundPlaces.map((r) => [r.round, r]));
  // Етапи гри: з моїм прогнозом або вже оцінені в грі (тоді — «прогнозу не було»).
  const counted = new Set(data.roundPlaces.map((r) => r.round));
  const list = [...new Set([...byRound.keys(), ...data.countedRounds, ...counted])].sort((a, b) => b - a);
  const scoredRounds = list.filter((n) => [byRound.get(n)?.Q, byRound.get(n)?.R].some((p) => p?.points !== null && p?.points !== undefined));
  const next = upcoming.find((r) => r.deadlineAt !== null && (now === null || Date.parse(r.deadlineAt) > now)) ?? null;
  const st = data.standing;

  return (
    <>
      <section className="pd-standings pf-season" aria-labelledby="pf-h">
        <div className="pd-st-head">
          <h2 className="au-h" id="pf-h">
            {fill(h.h, { season: data.season })}
          </h2>
        </div>
        {st ? (
          <ul className="pd-tiles pf-tiles">
            <li>
              <b className="num">{st.place}</b>
              <p>{fill(h.tilePlace, { n: st.players })}</p>
            </li>
            <li>
              <b className="num">
                {st.rounds}/{st.roundsCounted}
              </b>
              <p>{st.roundsCounted > 1 ? fill(h.tileRoundsMin, { n: st.minRounds }) : h.tileRounds}</p>
            </li>
            <li>
              <b className="num">{st.points}</b>
              <p>{plural(st.points, locale, h.tilePoints)}</p>
            </li>
            <li>
              <b className="num">{data.titles.length > 0 ? data.titles.length : "—"}</b>
              <p>{data.titles.length > 0 ? plural(data.titles.length, locale, h.tileTitles) : h.tileNoTitles}</p>
            </li>
          </ul>
        ) : (
          <div className="pd-empty">
            <p className="pd-empty-big">{h.emptyBig}</p>
            <p>{next?.deadlineAt ? rich(h.emptyNext, { gp: <b>{next.gp}</b>, deadline: <b><LocalTime iso={next.deadlineAt} locale={locale} /></b> }) : h.emptyNone}</p>
            {next ? (
              <Link className="btn au-btn" href={next.href}>
                {h.make}
              </Link>
            ) : null}
          </div>
        )}

        {list.length > 0 ? (
          <>
            <h3 className="pf-h3">{h.roundsH}</h3>
            <ol className="pf-rounds">
              {list.map((n) => {
                const gp = names.get(n)?.gp ?? fill(h.roundGp, { n });
                const mine = byRound.get(n);
                if (!mine) {
                  return (
                    <li className="pf-round pf-skip" key={n} id={`r-${n}`}>
                      <span className="pf-no">{n}</span>
                      <span className="pf-gp">{gp}</span>
                      <span className="pf-miss">{h.noPrediction}</span>
                    </li>
                  );
                }
                const q = mine.Q?.points ?? null;
                const r = mine.R?.points ?? null;
                const scored = q !== null || r !== null;
                const place = places.get(n);
                const open = target === n || (target === null && scoredRounds.length === 1 && scoredRounds[0] === n);
                return (
                  <li className="pf-round" key={n} id={`r-${n}`}>
                    <details open={open || undefined}>
                      <summary>
                        <span className="pf-no">{n}</span>
                        <span className="pf-gp">{gp}</span>
                        <span className="pf-parts">
                          {mine.Q ? (
                            <span>
                              {h.q} <b>{q ?? "…"}</b>
                            </span>
                          ) : null}
                          {mine.R ? (
                            <span>
                              {h.r} <b>{r ?? "…"}</b>
                            </span>
                          ) : null}
                        </span>
                        <span className="pf-sum">
                          {scored ? (
                            <>
                              <b>{(q ?? 0) + (r ?? 0)}</b>
                              {place ? (place.players !== null ? fill(h.sum, { place: place.place, n: place.players }) : fill(h.sumNoCount, { place: place.place })) : null}
                            </>
                          ) : (
                            h.pending
                          )}
                        </span>
                      </summary>
                      <div className="pf-detail">
                        {(["Q", "R"] as const).map((kind) => {
                          const p = mine[kind];
                          if (!p) return null;
                          return p.breakdown && p.points !== null ? (
                            <Slots key={kind} p={p} text={text} locale={locale} drivers={drivers} teams={teams} names={data.names ?? { drivers: [], teams: [] }} />
                          ) : (
                            <p className="pd-meta" key={kind}>
                              {fill(h.notScored, { kind: text.round.kinds[kind].h })}
                            </p>
                          );
                        })}
                        {scored ? <p className="pd-meta">{h.rule}</p> : null}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ol>
          </>
        ) : null}
      </section>

      {data.titles.length > 0 ? (
        <section className="pf-titles" aria-labelledby="pf-t-h">
          <h2 className="au-h" id="pf-t-h">
            {h.titlesH}
          </h2>
          <ul className="pf-title-list">
            {data.titles.map((t) => (
              <li key={t.season}>
                <Cup />
                <span>{fill(h.titleRow, { season: t.season, points: pts(t.points) })}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** Розбір одного виду: слот → мій вибір → фактичне місце → як зараховано → очки; далі бонуси. */
function Slots({ p, text, locale, drivers, teams, names }: {
  p: HistoryPrediction;
  text: PredictionsText;
  locale: Locale;
  drivers: PickDriver[];
  teams: PickTeam[];
  names: HistoryApi["names"];
}) {
  const h = text.history;
  const b = p.breakdown!;
  // Спершу поточна сітка (прізвище мовою сторінки), далі — назви з бази для тих, кого на сітці вже немає.
  const byId = new Map<number, { code: string; name: string }>([...names.drivers.map((d) => [d.id, d] as const), ...drivers.map((d) => [d.id, d] as const)]);
  const teamName = (id: number) => teams.find((t) => t.id === id)?.name ?? names.teams.find((t) => t.id === id)?.name ?? text.round.goneTeam;
  const label = `${text.round.kinds[p.kind].h} · ${fill(plural(p.points!, locale, text.points), { n: p.points! })}`;
  const signed = (n: number) => (n > 0 ? `+${n}` : "0");
  const bonuses: { t: string; v: number }[] = [
    { t: h.podium, v: b.podiumBonus },
    { t: h.top10, v: b.top10Bonus },
  ];
  if (p.kind === "R" && (p.dnfTeam !== null || p.allFinish)) bonuses.push({ t: p.allFinish ? h.allFinish : fill(h.dnf, { team: teamName(p.dnfTeam!) }), v: b.dnfBonus });
  return (
    <div role="region" tabIndex={0} aria-label={label} className="pd-scroll">
      <table className="pd-table pd-break">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col" className="pd-num">
              {h.slot}
            </th>
            <th scope="col">{h.pick}</th>
            <th scope="col" className="pd-num">
              {h.actual}
            </th>
            <th scope="col">{h.how}</th>
            <th scope="col" className="pd-num">
              {h.pts}
            </th>
          </tr>
        </thead>
        <tbody>
          {b.slots.map((s) => {
            const d = s.driver === null ? undefined : byId.get(s.driver);
            const how = s.driver === null ? "empty" : s.actual === s.slot ? "exact" : s.actual !== null && s.actual <= 10 ? "near" : "out";
            const cls = how === "exact" ? "pd-hit" : how === "near" ? "pd-near" : "pd-miss";
            return (
              <tr key={s.slot} className={cls}>
                <td className="pd-num">P{s.slot}</td>
                <th scope="row" title={d?.name}>
                  {s.driver === null ? "·" : (d?.code ?? text.round.revealed.unknown)}
                </th>
                <td className="pd-num">{s.actual === null ? "—" : `P${s.actual}`}</td>
                <td>{h[how]}</td>
                <td className="pd-num pd-pts">{signed(s.points)}</td>
              </tr>
            );
          })}
          {bonuses.map((x) => (
            <tr className="pd-bonus" key={x.t}>
              <td />
              <th scope="row" colSpan={3}>
                {x.t}
              </th>
              <td className="pd-num pd-pts">{signed(x.v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
