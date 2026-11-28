import type { Metadata } from "next";
import { LocalTime } from "@/components/calendar/local-time";
import { SessionResults, SessionWeatherLine, WeekendCredit, WeekendLive } from "@/components/weekend/weekend-live";
import { locales } from "@/i18n/config";
import { fill } from "@/i18n/fill";
import { getDictionary } from "@/i18n/get-dictionary";
import { localizedPath } from "@/i18n/paths";
import { requireLocale } from "@/i18n/require-locale";
import { getCalendarPage } from "@/lib/data/calendar";
import { getRaceKeys } from "@/lib/data/race-page";
import { pageMetadata } from "@/lib/seo";
import { sessionsFromCalendar } from "@/lib/weather";

type Props = { params: Promise<{ lang: string; round: string }> };

// Етапи поточного сезону: розклад із бази, а результати й погоду клієнт бере з /api (OpenF1) одразу після сесій — без перезбірки.
export const dynamicParams = false;
export async function generateStaticParams() {
  const { cards } = await getCalendarPage("en");
  return locales.flatMap((lang) => cards.map((c) => ({ lang, round: String(c.round) })));
}

async function load(props: Props) {
  const { lang: raw, round } = await props.params;
  const lang = requireLocale(raw);
  const [dict, calendar] = await Promise.all([getDictionary(lang), getCalendarPage(lang)]);
  const card = calendar.cards.find((c) => String(c.round) === round);
  if (!card) throw new Error(`Етап ${round}: немає в календарі ${calendar.season}`);
  return { lang, dict, season: calendar.season, card };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { lang, dict, season, card } = await load(props);
  const t = dict.weekendPage;
  return pageMetadata({
    locale: lang,
    path: `/weekend/${card.round}`,
    title: fill(t.metaTitle, { gp: card.gp, season }),
    description: fill(t.metaDescription, { gp: card.gp, season }),
  });
}

export default async function WeekendPage(props: Props) {
  const { lang, dict, season, card } = await load(props);
  const t = dict.weekendPage;
  const rp = dict.racePage;
  const done = (await getRaceKeys()).some((k) => k.year === season && k.round === card.round);
  const sessions = sessionsFromCalendar(card.sessions.map((s) => ({ kind: s.kind, at: s.at, real: s.real })));
  return (
    <div className="wk-page" data-section="weekend">
      <div className="wrap">
        <h1 className="display">{card.gp}</h1>
        <p className="wk-sub">
          {fill(t.sub, { round: card.round, season })} · {card.place}. {t.lead}
        </p>
        <WeekendLive
          year={season}
          round={card.round}
          lang={lang}
          driverBase={localizedPath("/drivers", lang)}
          labels={{ ...t.live, dnf: rp.status.retired, dns: rp.status.dns, dsq: rp.status.dsq, lapsDown: rp.lapsDown }}
        >
          <ol className="wk-list" role="list">
            {sessions.map((s) => (
              <li key={s.kind} className="wk-card">
                <h2 className="display">{rp.session[s.kind]}</h2>
                {s.at && s.real && (
                  <span className="wk-when">
                    <LocalTime iso={s.at} locale={lang} />
                  </span>
                )}
                <SessionWeatherLine kind={s.kind} />
                <SessionResults kind={s.kind} name={rp.session[s.kind]} />
              </li>
            ))}
          </ol>
          <WeekendCredit />
        </WeekendLive>
        <p className="wk-links">
          {done && <a href={localizedPath(`/seasons/${season}/${card.round}`, lang)}>{t.raceLink}</a>}
          <a href={localizedPath("/calendar", lang)}>{t.calendarLink}</a>
          {card.circuitSlug && <a href={localizedPath(`/circuits/${card.circuitSlug}`, lang)}>{t.circuitLink}</a>}
        </p>
      </div>
    </div>
  );
}
