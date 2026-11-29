-- Фаза 9d (рев'ю 29.11): публічний прапорець «сезон закрито».
--
-- Сайт визначав закритий сезон за рядками play.champions, але play.close_season може закрити сезон БЕЗ видимого чемпіона:
--   • ніхто не набрав мінімуму участі ceil(N/2) — чемпіонів 0, а запис у season_closures є;
--   • чемпіон заблокований (подання champions його ховає) або видалив профіль (season_champions — каскадом).
-- Тоді після переходу календаря на новий рік сайт показував би минулий сезон як «титул ще не оформлено», доки не оцінено перший
-- етап нового. Тут — лише службові числа закриття (без жодних даних гравців), тож подання публічне, як champions.
-- Ідемпотентно: create or replace; права — явно (0004: прав за замовчуванням немає).

create or replace view play.closed_seasons as
select season_year, closed_at, rounds_counted, min_rounds, champions
from play.season_closures;

revoke all on play.closed_seasons from public, anon, authenticated;
grant select on play.closed_seasons to anon, authenticated;
grant all on play.closed_seasons to service_role;
