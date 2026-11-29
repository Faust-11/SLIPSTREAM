"use client";

import { Children, useRef, useState, type ReactNode } from "react";
import { fill } from "@/i18n/fill";

export type CarouselLabels = { label: string; prev: string; next: string; item: string };

/**
 * Стрічка карток, що гортається вбік (scroll-snap), зі стрілками й крапками під нею (29.11: історії на головній — і на
 * телефоні, і на ПК). Скільки карток видно — задає CSS (.hm-car-list > li); крапка — на картку, активна — перша видима.
 * Без JavaScript стрічку гортають пальцем або Shift+коліщатком, кнопки неактивні.
 */
export function HmCarousel({ labels, className, children }: { labels: CarouselLabels; className?: string; children: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const items = Children.toArray(children);
  const count = items.length;
  const [active, setActive] = useState(0);
  const [end, setEnd] = useState(count <= 1);

  const step = () => {
    const el = list.current;
    const first = el?.firstElementChild as HTMLElement | null;
    return el && first ? first.offsetWidth + parseFloat(getComputedStyle(el).columnGap || "0") : 0;
  };
  const onScroll = () => {
    const el = list.current;
    const s = step();
    if (!el || !s) return;
    setActive(Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / s))));
    setEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
  };
  const go = (i: number) => {
    const el = list.current;
    const item = el?.children[i] as HTMLElement | undefined;
    if (!el || !item) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: item.offsetLeft - el.offsetLeft, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className={className ? `hm-car ${className}` : "hm-car"}>
      <ul ref={list} className="hm-car-list" role="list" aria-label={labels.label} onScroll={onScroll}>
        {items.map((child, i) => (
          <li key={i}>{child}</li>
        ))}
      </ul>
      {count > 1 && (
        <div className="hm-car-ctl">
          <button type="button" className="hm-car-arrow" aria-label={labels.prev} disabled={active === 0} onClick={() => go(active - 1)}>
            ←
          </button>
          <div className="hm-car-dots">
            {items.map((_, i) => (
              <button key={i} type="button" aria-label={fill(labels.item, { n: i + 1, total: count })} aria-current={active === i ? "true" : undefined} onClick={() => go(i)} />
            ))}
          </div>
          <button type="button" className="hm-car-arrow" aria-label={labels.next} disabled={end} onClick={() => go(active + 1)}>
            →
          </button>
        </div>
      )}
    </div>
  );
}
