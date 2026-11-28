"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { HomeDay } from "@/lib/data/home-day";
import { fill } from "@/i18n/fill";

export type HomeOtdLabels = {
  title: string;
  tags: { race: string; born: string; died: string };
  all: string;
  more: string;
  loading: string;
  error: string;
  nearest: string;
  nav: string;
  /** Телефон: гортання подій (29.11). */
  slider: { label: string; prev: string; next: string; item: string };
  months: string[];
};

const pad = (n: number) => String(n).padStart(2, "0");
/** Ключ сьогоднішнього дня за годинником відвідувача; на сервері — null (дата невідома, головна статична). */
const clientToday = () => {
  const now = new Date();
  return `${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};
const noSubscribe = () => () => {};
const serverToday = () => null;
const label = (key: string, months: string[]) => `${Number(key.slice(3))} ${months[Number(key.slice(0, 2)) - 1]}`;

/**
 * «Цей день у Формулі-1» у шапці головної. Сама головна статична й дати не знає: після гідратації беремо день за
 * годинником відвідувача (без Intl — fmt.ts) і підвантажуємо готовий JSON дня з /api/on-this-day (статичні файли).
 * Дата й число з'являються одразу, події — після відповіді; поки чекаємо, лишається заглушка тієї ж висоти (без зсуву
 * розкладки), а без JavaScript — заголовок і посилання на перелік усіх дат.
 */
export function HmOnThisDay({ locale, base, labels }: { locale: string; base: string; labels: HomeOtdLabels }) {
  const today = useSyncExternalStore<string | null>(noSubscribe, clientToday, serverToday);
  const [data, setData] = useState<HomeDay | "error" | null>(null);

  useEffect(() => {
    if (!today) return;
    const ctl = new AbortController();
    fetch(`/api/on-this-day/${locale}/${today}`, { signal: ctl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<HomeDay>) : Promise.reject(new Error(String(r.status)))))
      .then(setData)
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setData("error");
      });
    return () => ctl.abort();
  }, [locale, today]);

  const shown = data && data !== "error" ? data.key : today;
  const ok = data && data !== "error" ? data : null;
  const href = (key: string) => `${base}/${key}`;

  // Телефон (рішення користувача 29.11): події — горизонтальна стрічка зі scroll-snap, під нею стрілки й крапки.
  // На ширшому екрані стрічки нема (CSS): список вертикальний, кнопки сховані. Активну подію рахуємо з прокрутки.
  const list = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);
  const count = ok?.events.length ?? 0;
  const onScroll = () => {
    const el = list.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const step = first.offsetWidth + parseFloat(getComputedStyle(el).columnGap || "0");
    setActive(Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / step))));
  };
  const go = (i: number) => {
    const el = list.current;
    const item = el?.children[i] as HTMLElement | undefined;
    if (!el || !item) return;
    setActive(i);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: item.offsetLeft - el.offsetLeft, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <aside className="hm-otd" aria-labelledby="hm-otd-h">
      <div className="hm-otd-top">
        <b className="hm-otd-num display num" aria-hidden="true">
          {shown ? Number(shown.slice(3)) : "·"}
        </b>
        <div>
          <h2 className="display" id="hm-otd-h">
            {labels.title}
          </h2>
          <p className="hm-otd-date">
            {shown ? label(shown, labels.months) : " "}
            {ok && !ok.exact ? ` · ${labels.nearest}` : ""}
          </p>
        </div>
      </div>
      {ok ? (
        <ol className="hm-otd-list" role="list" ref={list} onScroll={onScroll} aria-label={labels.slider.label}>
          {ok.events.map((e) => (
            <li key={`${e.kind}-${e.href}`} className={`hm-otd-ev hm-otd-${e.kind}`}>
              <span className="hm-otd-yr display num">{e.year}</span>
              <div>
                <span className="hm-otd-tag">{labels.tags[e.kind]}</span>
                <a className="hm-otd-name" href={e.href}>
                  {e.title}
                </a>
                {e.sub && <span className="hm-otd-sub">{e.sub}</span>}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="hm-otd-list hm-otd-wait" aria-busy={data === null} role={data === "error" ? "status" : undefined}>
          {data === "error" ? <p>{labels.error}</p> : <p className="hm-sr">{labels.loading}</p>}
          {data === "error" ? null : [0, 1, 2].map((i) => <span key={i} className="hm-otd-sk" aria-hidden="true" />)}
        </div>
      )}
      {/* Місце під стрілки є завжди (і поки дані йдуть) — без зсуву розкладки на телефоні. */}
      <div className="hm-otd-ctl">
        {count > 1 && (
          <>
            <button type="button" className="hm-otd-arrow" aria-label={labels.slider.prev} disabled={active === 0} onClick={() => go(active - 1)}>
              ←
            </button>
            <div className="hm-otd-dots">
              {ok!.events.map((e, i) => (
                <button
                  key={`${e.kind}-${e.href}`}
                  type="button"
                  aria-label={fill(labels.slider.item, { n: i + 1, total: count })}
                  aria-current={active === i ? "true" : undefined}
                  onClick={() => go(i)}
                />
              ))}
            </div>
            <button type="button" className="hm-otd-arrow" aria-label={labels.slider.next} disabled={active === count - 1} onClick={() => go(active + 1)}>
              →
            </button>
          </>
        )}
      </div>
      <nav className="hm-otd-nav" aria-label={labels.nav}>
        <a className="hm-otd-all" href={ok ? href(ok.key) : base}>
          {labels.all}
          {ok && ok.more > 0 ? ` (${fill(labels.more, { n: ok.more })})` : ""} →
        </a>
        {ok && (
          <>
            <a href={href(ok.prev)} rel="prev">
              ← {label(ok.prev, labels.months)}
            </a>
            <a href={href(ok.next)} rel="next">
              {label(ok.next, labels.months)} →
            </a>
          </>
        )}
      </nav>
    </aside>
  );
}
