import type { Metadata } from "next";
import { ProfilePanel } from "@/components/auth/profile-panel";
import { ProfileHistory, type HistoryRound } from "@/components/predictions/profile-history";
import { getDictionary } from "@/i18n/get-dictionary";
import { localizedPath } from "@/i18n/paths";
import { requireLocale } from "@/i18n/require-locale";
import { getPredictionsData } from "@/lib/data/predictions";
import { getSeasonPage } from "@/lib/data/season-page";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lang = requireLocale((await params).lang);
  const t = (await getDictionary(lang)).auth.profile;
  return { title: t.title, description: t.description, robots: { index: false, follow: false } };
}

export default async function ProfilePage({ params }: Props) {
  const lang = requireLocale((await params).lang);
  const dict = await getDictionary(lang);
  const { auth } = dict;
  const { profile } = auth;
  // «Мій сезон» гри (фаза 9d): назви етапів сезону календаря й попереднього (після фіналу показується ще він, поки не закритий),
  // сітка пілотів і команд — для розбору очок. Усе під час збірки; самі очки — з API після входу.
  const data = await getPredictionsData(lang);
  const prev = await getSeasonPage(data.season - 1, lang).catch(() => null);
  const seasons: Record<number, HistoryRound[]> = {
    [data.season]: data.rounds.map((r) => ({ round: r.round, gp: r.gp, done: r.state === "done" })),
    ...(prev ? { [prev.year]: prev.calendar.flatMap((r) => (r.round === null ? [] : [{ round: r.round, gp: r.gp, done: r.done }])) } : {}),
  };
  const upcoming = data.rounds
    .filter((r) => r.state !== "done")
    .map((r) => ({ round: r.round, gp: r.gp, deadlineAt: r.deadlineAt, href: localizedPath(`/predictions/${r.round}`, lang) }));
  return (
    <div className="au-page">
      <section className="au-hero">
        <div className="wrap">
          <p className="au-stamp">{profile.stamp}</p>
          <h1 className="display">{profile.h1}</h1>
        </div>
      </section>
      <div className="wrap au-body">
        <ProfilePanel
          text={profile}
          nick={auth.nick}
          loginHref={localizedPath("/login", lang)}
          homeHref={localizedPath("/", lang)}
          history={
            <ProfileHistory
              text={dict.predictions}
              locale={lang}
              year={data.season}
              seasons={seasons}
              drivers={data.drivers}
              teams={data.teams}
              upcoming={upcoming}
            />
          }
        />
      </div>
    </div>
  );
}
