import { Fragment, type ReactNode } from "react";

/**
 * Підстановка вузлів (жирне число, час) у шаблон з {ключами}: «Оцінено етапів: {n}» → «Оцінено етапів: <b>8</b>». Звичайний
 * fill() дає лише рядок; тут шаблон ділиться на частини, тож переклад сам вирішує, де стоїть число.
 */
export function rich(template: string, values: Record<string, ReactNode>): ReactNode {
  const parts = template.split(/\{(\w+)\}/g);
  return parts.map((p, i) => (i % 2 === 1 ? <Fragment key={i}>{p in values ? values[p] : `{${p}}`}</Fragment> : p));
}

/** Кубок — значок титулу в таблицях і залі слави (декоративний: текст поруч каже те саме). */
export function Cup({ className = "pd-cup" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M4 1.5h8v2h2.5v1.2c0 2-1.4 3.4-3.2 3.7A4 4 0 0 1 9 10.6V12h2.5v2.5h-7V12H7v-1.4a4 4 0 0 1-2.3-2.2C2.9 8.1 1.5 6.7 1.5 4.7V3.5H4zm0 3.3H2.9c.1 1 .6 1.8 1.4 2.1A6 6 0 0 1 4 4.8zm8 0c0 .8-.1 1.5-.3 2.1.8-.3 1.3-1.1 1.4-2.1z" />
    </svg>
  );
}
