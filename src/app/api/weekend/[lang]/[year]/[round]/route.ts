import { isLocale } from "@/i18n/config";
import { getWeekendResults } from "@/lib/data/weekend";

// Результати сесій уікенду (OpenF1). ISR 2 хв: перший запит після спливу кеша перераховує, решта отримує готовий JSON; мова —
// частиною шляху. Збій OpenF1 по сесії — сесія «чекаємо» (src/lib/data/weekend.ts); виняток лише без списку сесій — тоді ISR лишає попередню відповідь. /api/ закрито в robots.txt.
export const revalidate = 120;
// Без generateStaticParams маршрут із параметрами в адресі Next рахує динамічним і revalidate не діє (аудит 28.11: на проді
// /api/prelim віддавав «max-age=0, must-revalidate», x-vercel-cache: MISS — кожен запит ішов у функцію, OpenF1 і базу).
// Порожній список: нічого не збираємо заздалегідь, кожна адреса кешується за першим запитом (ISR).
export function generateStaticParams() {
  return [];
}

export async function GET(_req: Request, { params }: { params: Promise<{ lang: string; year: string; round: string }> }) {
  const { lang, year, round } = await params;
  if (!isLocale(lang) || !/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(round)) return new Response("Not found", { status: 404 });
  const data = await getWeekendResults(Number(year), Number(round), lang);
  if (!data) return new Response("Not found", { status: 404 });
  return Response.json(data);
}
