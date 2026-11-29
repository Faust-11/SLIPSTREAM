"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type ResultTab = { id: string; label: string; panel: ReactNode };

/**
 * Результати вікенду вкладками (рішення користувача 29.11): спринт-кваліфікація, спринт, кваліфікація, гонка — замість
 * таблиць одна під одною (телефон) і двох колонок різної висоти (ПК). Шаблон ARIA «Tabs»: стрілки, Home/End.
 * Сервер віддає відкритою останню вкладку (гонку), решта — hidden: без зсуву розкладки. Без JavaScript <noscript>
 * показує всі таблиці підряд і ховає перемикач.
 */
export function ResultTabs({ tabs, label }: { tabs: ResultTab[]; label: string }) {
  const [active, setActive] = useState(tabs.length - 1);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  if (tabs.length === 1) return <div className="rc-tabpanel">{tabs[0]!.panel}</div>;

  const onKey = (e: KeyboardEvent) => {
    const last = tabs.length - 1;
    const to = e.key === "ArrowRight" ? (active + 1) % tabs.length : e.key === "ArrowLeft" ? (active + last) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
    if (to < 0) return;
    e.preventDefault();
    setActive(to);
    refs.current[to]?.focus();
  };

  return (
    <>
      <noscript>
        <style>{".rc-tablist{display:none}.rc-tabpanel[hidden]{display:block}"}</style>
      </noscript>
      <div className="rc-tablist" role="tablist" aria-label={label} onKeyDown={onKey}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${t.id}-tab`}
            aria-controls={`${t.id}-panel`}
            aria-selected={active === i}
            tabIndex={active === i ? 0 : -1}
            onClick={() => setActive(i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div key={t.id} className="rc-tabpanel" role="tabpanel" id={`${t.id}-panel`} aria-labelledby={`${t.id}-tab`} hidden={active !== i}>
          {t.panel}
        </div>
      ))}
    </>
  );
}
