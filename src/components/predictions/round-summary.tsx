"use client";

import Link from "next/link";
import { useId } from "react";
import type { Locale } from "@/i18n/config";
import { fill } from "@/i18n/fill";
import { tiedCount, type RoundRow } from "@/lib/play/standings";
import { plural } from "@/lib/plural";
import type { PredictionsText } from "./types";

/**
 * Підсумок етапу (фаза 9d) — над «Вашим прогнозом» на сторінці етапу, лише коли прогнози закрито. Офіційні очки
 * (play.scores після data-sync): місце за сумою, кваліфікація й гонка окремо. Порожньо — ще ніхто не оцінений: пояснюємо,
 * коли з'явиться (попередні очки OpenF1 — у таблицях прогнозів нижче, тут лише офіційні).
 */
export function RoundSummary({ rows, me, text, locale, profileHref }: {
  rows: RoundRow[];
  /** Моє публічне ім'я — жовтий рядок і плашка «Ваш етап». */
  me: string | null;
  text: PredictionsText;
  locale: Locale;
  /** Профіль з якорем етапу (розбір очок). */
  profileHref: string;
}) {
  const t = text.summary;
  const cap = useId();
  const ties = tiedCount(rows);
  const mine = me === null ? undefined : rows.find((r) => r.player === me);
  const cell = (v: number | null, pending: boolean) =>
    v !== null ? v : pending ? (
      <span title={t.pending}>
        …<span className="sr-only"> ({t.pending})</span>
      </span>
    ) : (
      "—"
    );
  const part = (v: number | null, pending: boolean) => (v !== null ? v : pending ? "…" : "—");
  return (
    <section className="pd-standings pd-summary" aria-labelledby="pd-summary-h">
      <div className="pd-st-head">
        <h2 className="au-h" id="pd-summary-h">
          {t.h}
        </h2>
      </div>
      {rows.length === 0 ? (
        <div className="pd-empty">
          <p className="pd-empty-big">{t.emptyBig}</p>
          <p>{t.emptyText}</p>
        </div>
      ) : (
        <>
          {mine ? (
            <div className="pd-you-strip">
              <p>
                <span className="pd-you-k">{t.yourK}</span>
                <b className="pd-you-place">{mine.place}</b>
                <span>{fill(t.placeOf, { n: rows.length })}</span>
              </p>
              <p>
                <b className="pd-you-pts">{mine.total}</b>
                <span>
                  {plural(mine.total, locale, t.pointsWord)} · {fill(t.parts, { q: part(mine.q, mine.qPending), r: part(mine.r, mine.rPending) })}
                </span>
              </p>
              <Link className="btn btn-ghost" href={profileHref}>
                {t.toProfile}
              </Link>
            </div>
          ) : null}
          <div role="region" tabIndex={0} aria-labelledby={cap} className="pd-scroll">
            <table className="pd-table pd-tower">
              <caption id={cap} className="sr-only">
                {t.caption}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="pd-num">
                    {text.standings.place}
                  </th>
                  <th scope="col">{text.standings.player}</th>
                  <th scope="col" className="pd-num">
                    {t.q}
                  </th>
                  <th scope="col" className="pd-num">
                    {t.r}
                  </th>
                  <th scope="col" className="pd-num">
                    {t.total}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const isMe = r === mine;
                  const cls = [isMe ? "pd-me" : "", r.place === 1 ? "pd-p1" : ""].filter(Boolean).join(" ") || undefined;
                  return (
                    <tr key={i} className={cls}>
                      <td className="pd-num pd-pos">
                        <span>{r.place}</span>
                        {(ties.get(r.place) ?? 0) > 1 ? (
                          <i title={text.standings.tie}>
                            =<span className="sr-only"> ({text.standings.tie})</span>
                          </i>
                        ) : null}
                      </td>
                      <th scope="row">
                        {r.player}
                        {isMe ? <span className="pd-you"> ({text.round.revealed.you})</span> : null}
                      </th>
                      <td className="pd-num">{cell(r.q, r.qPending)}</td>
                      <td className="pd-num">{cell(r.r, r.rPending)}</td>
                      <td className="pd-num pd-pts">{r.total}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="pd-meta">{t.note}</p>
        </>
      )}
    </section>
  );
}
