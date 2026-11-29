import { json } from "@/lib/play/http";
import { allowFrom } from "@/lib/play/limiter";
import { getProfile } from "@/lib/play/rest";
import { currentPlayer } from "@/lib/play/session";
import { getHistory } from "@/lib/play/standings-rest";

export const dynamic = "force-dynamic";

/**
 * Моя історія гри за сезон (фаза 9d, профіль): GET /api/predictions/history?year=2026 — рік календаря сторінки; сезон у
 * відповіді може бути попереднім (ще не закритий після фіналу, див. chooseSeason). Лише для ввійшлого: свої прогнози з
 * очками й розбором (RLS), моє місце в сезоні й на етапах, титули. Email і user_id у відповідь не потрапляють. Без кешу.
 * Коди: 400 — кривий рік; 401 — не ввійшов; 404 — профілю (ніка) ще нема; 429 — ліміт; 503 — база чи вхід недоступні.
 */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("year") ?? "";
  if (!/^\d{4}$/.test(raw) || Number(raw) < 2026 || Number(raw) > 2100) return json(400, { error: "bad_request" });
  if (!allowFrom(request, "pred-history", 60, 60_000)) return json(429, { error: "rate_limited" });
  const state = await currentPlayer();
  if (!state || (state.unavailable && !state.user)) return json(503, { error: "unavailable" });
  if (!state.user) return json(401, { error: "unauthorized" });
  const profile = await getProfile(state.cfg, state.user.accessToken);
  if (!profile.ok) return json(503, { error: "unavailable" });
  if (!profile.profile) return json(404, { error: "no_profile" });
  const data = await getHistory(state.cfg, state.user.accessToken, Number(raw), profile.profile.publicName);
  if (!data) return json(503, { error: "unavailable" });
  return json(200, data);
}
