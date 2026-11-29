import { playConfig } from "@/lib/play/config";
import { getStandings } from "@/lib/play/standings-rest";

// Таблиця сезону гри й зал слави (фаза 9d) — публічні дані, однакові для всіх: ISR 60 с, як /api/weekend (перший запит після
// спливу кешу перечитує базу, решта отримує готовий JSON з CDN). Очки з'являються після data-sync раз на години — хвилина
// затримки непомітна, а база не отримує запит на кожен перегляд /predictions. Жодних даних гравця тут немає: «ви» в таблиці
// підсвічує браузер за своїм публічним ім'ям з /api/session. /api/ закрито в robots.txt.
export const revalidate = 60;
// Без generateStaticParams маршрут з параметром в адресі Next рахує динамічним і revalidate не діє (аудит 28.11, /api/prelim).
export function generateStaticParams() {
  return [];
}

export async function GET(_req: Request, { params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  if (!/^\d{4}$/.test(year) || Number(year) < 2026 || Number(year) > 2100) return new Response("Not found", { status: 404 });
  const cfg = playConfig();
  if (!cfg) return Response.json({ error: "unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  const data = await getStandings(cfg, Number(year));
  // Збій бази — виняток: ISR лишає попередню відповідь (клієнт без неї показує «тимчасово недоступно»).
  if (!data) throw new Error(`Таблиця сезону ${year}: база недоступна`);
  return Response.json(data);
}
