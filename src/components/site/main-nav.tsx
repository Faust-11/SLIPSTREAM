"use client";

import Link from "next/link";
import type { MenuItem } from "./mobile-menu";
import { useActiveNav } from "./use-active-nav";

export function MainNav({ items, label }: { items: readonly MenuItem[]; label: string }) {
  const active = useActiveNav();
  return (
    <nav className="nav" aria-label={label}>
      <ul>
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              // Меню є на кожній сторінці: передзавантаження 10 розділів з кожного перегляду — це читання ISR і
              // Fast Origin Transfer (ліміт Hobby 10 ГБ; 02.12.2026 через нього сайт стояв місяць).
              prefetch={false}
              aria-current={active === item.key ? "page" : undefined}
              className={item.accent === "yellow" ? "is-accent" : undefined}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
