import { isLocale } from "@/i18n/config";
import { getWeekendResults } from "@/lib/data/weekend";

// Результати сесій уікенду (OpenF1). ISR 2 хв: перший запит після спливу кеша перераховує, решта отримує готовий JSON; мова —
// частиною шляху. Помилка джерела — виняток, тоді Next лишає попередню відповідь. /api/ закрито в robots.txt.
export const revalidate = 120;

export async function GET(_req: Request, { params }: { params: Promise<{ lang: string; year: string; round: string }> }) {
  const { lang, year, round } = await params;
  if (!isLocale(lang) || !/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(round)) return new Response("Not found", { status: 404 });
  const data = await getWeekendResults(Number(year), Number(round), lang);
  if (!data) return new Response("Not found", { status: 404 });
  return Response.json(data);
}
