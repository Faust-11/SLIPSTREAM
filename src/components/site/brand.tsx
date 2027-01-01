import Link from "next/link";
import type { StaticImageData } from "next/image";
import logoFile from "../../../public/brand/outlap-wordmark-for-dark.svg";

// Окремий файл з хешем у назві (кеш браузера назавжди), а не <Logo>: вектор у розмітці — 11,7 КБ × 4 (шапка й підвал, HTML і
// RSC-дані) на кожній з 5 тис. сторінок (замір 01.01.2027, ліміт Vercel Fast Origin Transfer). Тло шапки й підвалу завжди темне.
const logo = logoFile as StaticImageData;

/** Логотип-посилання на головну. `label` — доступна назва посилання (напр. «Outlap — головна»). `lazy` — для підвалу. */
export function Brand({ href, label, lazy = false }: { href: string; label: string; lazy?: boolean }) {
  return (
    <Link className="brand" href={href} prefetch={false} aria-label={label}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo" src={logo.src} width={329} height={100} alt="" loading={lazy ? "lazy" : undefined} decoding="async" />
    </Link>
  );
}
