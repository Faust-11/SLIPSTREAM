"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import { LocalTime } from "@/components/calendar/local-time";
import { useAccount } from "@/components/auth/account-store";
import { useNow } from "@/components/calendar/clock";
import type { Locale } from "@/i18n/config";
import { fill } from "@/i18n/fill";
import { championsBySeason, tiedCount, titlesBy, type SeasonRow, type StandingsApi } from "@/lib/play/standings";
import { plural } from "@/lib/plural";
import { Cup, rich } from "./rich";
import type { PredictionsText } from "./types";

/** Скільки рядків таблиці сезону видно одразу; решта — під «Показати всіх». */
export const TOWER_LIMIT = 10;

type Upcoming = { round: number; gp: string; deadlineAt: string | null; href: string };

/**
 * Таблиця сезону й зал слави на /predictions (фаза 9d, рішення користувача 29.11: блоками між етапами й правилами).
 * Сторінка статична, тож дані — з /api/predictions/standings/<рік> після гідратації (ISR 60 с, однакові для всіх);
 * «ви» підсвічує браузер за публічним ім'ям з /api/session (account-store), сервер про гравця тут нічого не знає.
 */
export function SeasonBoard({ text, locale, year, done, total, upcoming }: {
  text: PredictionsText;
  locale: Locale;
  /** Сезон календаря сторінки. */
  year: number;
  /** Етапів календаря з результатами і всього (для «триває, етап N з M»). */
  done: number;
  total: number;
  /** Етапи без результатів (для порожньої таблиці — найближчий відкритий). */
  upcoming: Upcoming[];
}) {
  const [data, setData] = useState<StandingsApi | null>(null);
  const [failed, setFailed] = useState(false);
  const account = useAccount();
  const now = useNow();
  // Найближчий ВІДКРИТИЙ етап — за годинником браузера: статична сторінка може бути старшою за дедлайн найближчого.
  const next = upcoming.find((r) => r.deadlineAt !== null && (now === null || Date.parse(r.deadlineAt) > now)) ?? null;
  const me = account.status === "user" ? (account.publicName ?? account.nick) : null;

  const load = useCallback(() => {
    return fetch(`/api/predictions/standings/${year}`)
      .then((r) => (r.ok ? (r.json() as Promise<StandingsApi>) : null))
      .then((d) => (d && Array.isArray(d.rows) && Array.isArray(d.champions) ? d : null))
      .catch(() => null);
  }, [year]);

  useEffect(() => {
    let alive = true;
    void load().then((d) => {
      if (!alive) return;
      if (d) setData(d);
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [load]);

  const retry = () => {
    setFailed(false);
    void load().then((d) => (d ? setData(d) : setFailed(true)));
  };
  const s = text.standings;
  const season = data?.season ?? year;

  return (
    <>
      <section className="pd-standings" aria-labelledby="pd-table-h" aria-busy={data === null && !failed}>
        <div className="pd-st-head">
          <h2 className="au-h" id="pd-table-h">
            {fill(s.h, { season })}
          </h2>
          {data && data.rows.length > 0 ? <Meta data={data} text={text} locale={locale} /> : null}
        </div>
        {data === null ? (
          failed ? (
            <div role="alert">
              <p className="au-err">{s.unavailable}</p>
              <button className="btn btn-ghost au-btn" type="button" onClick={retry}>
                {s.retry}
              </button>
            </div>
          ) : (
            <p className="au-note" role="status">
              {s.loading}
            </p>
          )
        ) : data.rows.length === 0 ? (
          <div className="pd-empty pd-empty-st">
            <p className="pd-empty-big">{s.emptyBig}</p>
            <p>
              {next?.deadlineAt ? <>{rich(s.emptyNext, { gp: <b>{next.gp}</b>, deadline: <b><LocalTime iso={next.deadlineAt} locale={locale} /></b> })} </> : null}
              {s.emptyScore}
            </p>
            {next ? (
              <Link className="btn au-btn" href={next.href}>
                {fill(s.cta, { n: next.round })}
              </Link>
            ) : null}
          </div>
        ) : (
          <Tower data={data} me={me} text={text} locale={locale} />
        )}
      </section>
      {data ? <Hall data={data} year={year} done={done} total={total} text={text} locale={locale} /> : null}
    </>
  );
}

function Meta({ data, text, locale }: { data: StandingsApi; text: PredictionsText; locale: Locale }) {
  const s = text.standings;
  return (
    <p className="pd-meta">
      {rich(s.counted, { n: <b>{data.roundsCounted}</b> })} · {rich(s.players, { n: <b>{data.rows.length}</b> })}
      {data.roundsCounted > 1 ? <> · {rich(plural(data.minRounds, locale, s.minRounds), { n: <b>{data.minRounds}</b> })}</> : null} · {s.ties}
    </p>
  );
}

function Tower({ data, me, text, locale }: { data: StandingsApi; me: string | null; text: PredictionsText; locale: Locale }) {
  const s = text.standings;
  const cap = useId();
  const { rows, roundsCounted: counted, minRounds } = data;
  const wide = counted > 1;
  const leader = rows[0]?.points ?? 0;
  const ties = tiedCount(rows);
  const titles = titlesBy(data.champions);
  const visible = rows.slice(0, TOWER_LIMIT);
  const mineAt = me === null ? -1 : rows.findIndex((r) => r.player === me);
  const mine = mineAt >= TOWER_LIMIT ? rows[mineAt] : undefined;
  // «· · ·» — лише коли між першими 10 і моїм рядком справді є пропущені; повний список під «Показати всіх» — з моїм рядком.
  const gap = mineAt > TOWER_LIMIT;
  const rest = rows.slice(TOWER_LIMIT);
  const caption = fill(s.h, { season: data.season });

  const head = (
    <tr>
      <th scope="col" className="pd-num">
        {s.place}
      </th>
      <th scope="col">{s.player}</th>
      <th scope="col" className="pd-num">
        {s.pts}
      </th>
      <th scope="col" className="pd-num">
        {s.gap}
      </th>
      {wide ? (
        <>
          <th scope="col" className="pd-num">
            {s.rounds}
          </th>
          <th scope="col">{s.title}</th>
        </>
      ) : null}
    </tr>
  );
  // Ключ — позиція в таблиці, не нік: приховані модератором ніки («Гравець XXXX», 4 hex) теоретично можуть збігтися.
  const tr = (r: SeasonRow, key: string) => {
    const isMe = r.player === me;
    const out = wide && r.rounds < minRounds;
    const cls = [isMe ? "pd-me" : "", r.place === 1 ? "pd-p1" : "", out ? "pd-out" : ""].filter(Boolean).join(" ") || undefined;
    return (
      <tr key={key} className={cls}>
        <td className="pd-num pd-pos">
          <span>{r.place}</span>
          {(ties.get(r.place) ?? 0) > 1 ? (
            <i title={s.tie}>
              =<span className="sr-only"> ({s.tie})</span>
            </i>
          ) : null}
        </td>
        <th scope="row">
          {r.player}
          {(titles.get(r.player) ?? []).slice(0, 3).map((y) => (
            <span className="pd-champ" key={y} title={fill(s.champion, { year: y })}>
              <Cup />
              <span>{y}</span>
              <span className="sr-only"> — {fill(s.champion, { year: y })}</span>
            </span>
          ))}
          {isMe ? <span className="pd-you"> ({text.round.revealed.you})</span> : null}
        </th>
        <td className="pd-num pd-pts">{r.points}</td>
        <td className="pd-num pd-gap">{r.points === leader ? "—" : `−${leader - r.points}`}</td>
        {wide ? (
          <>
            <td className="pd-num">
              {r.rounds}/{counted}
            </td>
            <td>
              {r.eligible ? (
                <span className="pd-chip-ok">{s.inGame}</span>
              ) : (
                <span className="pd-chip-no" title={fill(s.shortHint, { n: minRounds - r.rounds })}>
                  {fill(plural(minRounds - r.rounds, locale, s.short), { n: minRounds - r.rounds })}
                </span>
              )}
            </td>
          </>
        ) : null}
      </tr>
    );
  };

  return (
    <>
      <div role="region" tabIndex={0} aria-labelledby={cap} className="pd-scroll">
        <table className="pd-table pd-tower">
          <caption id={cap} className="sr-only">
            {caption}
          </caption>
          <thead>{head}</thead>
          <tbody>
            {visible.map((r, i) => tr(r, `v${i}`))}
            {mine ? (
              <>
                {gap ? (
                  <tr className="pd-skip" aria-hidden="true">
                    <td colSpan={wide ? 6 : 4}>· · ·</td>
                  </tr>
                ) : null}
                {tr(mine, "me")}
              </>
            ) : null}
          </tbody>
        </table>
      </div>
      {rest.length > 0 ? (
        <details className="pd-more">
          <summary>{fill(plural(rows.length, locale, s.showAll), { n: rows.length })}</summary>
          <div role="region" tabIndex={0} aria-label={s.rest} className="pd-scroll">
            <table className="pd-table pd-tower">
              <thead>{head}</thead>
              <tbody>{rest.map((r, i) => tr(r, `r${i}`))}</tbody>
            </table>
          </div>
        </details>
      ) : null}
    </>
  );
}

function Hall({ data, year, done, total, text, locale }: { data: StandingsApi; year: number; done: number; total: number; text: PredictionsText; locale: Locale }) {
  const h = text.hall;
  const pts = (n: number) => fill(plural(n, locale, text.points), { n });
  const closedSeasons = championsBySeason(data.champions);
  const leaders = data.rows.filter((r) => r.place === 1);
  const ended = data.season < year || (total > 0 && done >= total);
  const names = (list: { player: string }[]) =>
    list.map((x, i) => (
      <span key={x.player}>
        {i > 0 ? (i === list.length - 1 ? ` ${h.and} ` : ", ") : null}
        <b>{x.player}</b>
      </span>
    ));
  const leaderLine =
    leaders.length === 0 ? null : leaders.length === 1 ? (
      rich(h.leader, { names: names(leaders), points: pts(leaders[0]!.points) })
    ) : (
      rich(h.leaders, { names: names(leaders), points: pts(leaders[0]!.points) })
    );

  return (
    <section className="pd-hall" aria-labelledby="pd-hall-h">
      <h2 className="au-h" id="pd-hall-h">
        {h.h}
      </h2>
      <ol className="pd-hall-list">
        {!data.closed ? (
          <li className="pd-hall-row pd-hall-open">
            <span className="pd-hall-year" aria-hidden="true">
              {data.season}
            </span>
            <div>
              <p className="pd-hall-k">
                {data.rows.length === 0
                  ? fill(h.startK, { season: data.season })
                  : ended
                    ? fill(h.endK, { season: data.season })
                    : fill(h.liveK, { season: data.season, done, total })}
              </p>
              {data.rows.length === 0 ? <p className="pd-hall-v">{h.startV}</p> : null}
              {leaderLine ? <p className="pd-hall-v">{leaderLine}</p> : null}
              {data.rows.length > 0 && ended ? <p className="pd-hall-v">{h.endV}</p> : null}
            </div>
          </li>
        ) : null}
        {closedSeasons.map(({ season, players }) => (
          <li className="pd-hall-row" key={season}>
            <span className="pd-hall-year" aria-hidden="true">
              {season}
            </span>
            <div>
              <p className="pd-hall-k">{players.length > 1 ? fill(h.champsK, { season }) : fill(h.champK, { season })}</p>
              <p className="pd-hall-names">
                {players.map((c, i) => (
                  <span className="pd-hall-name" key={c.player}>
                    {i > 0 ? <span className="pd-hall-sep">{h.and}</span> : null}
                    <Cup />
                    <b>{c.player}</b>
                  </span>
                ))}
              </p>
              <p className="pd-hall-v">
                {players.length > 1
                  ? fill(h.champsV, { points: pts(players[0]!.points), counted: players[0]!.roundsCounted })
                  : fill(h.champV, { points: pts(players[0]!.points), played: players[0]!.roundsPlayed, counted: players[0]!.roundsCounted })}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
