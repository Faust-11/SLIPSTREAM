/**
 * Фактичні результати для ПОПЕРЕДНІХ очок з неофіційних даних OpenF1 (/api/weekend): рядки сесії → місця за id пілота
 * прогнозів і команди, що не фінішували. Пілот зіставляється за номером машини поточного сезону (у прогнозах — PickDriver
 * .number, у OpenF1 — driver_number), команда — через пілота.
 * Відмінності від офіційних (play.qualifying_classification / race_classification), через які очки й «попередні»:
 * штрафи після фінішу; у гонці OpenF1 позначає «dnf» і того, хто зійшов після 90 % дистанції (офіційно він класифікований).
 */
import type { PickDriver, PickTeam } from "@/lib/data/predictions";
import type { PrelimRow } from "@/lib/prelim";
import type { Actual } from "./score";

export function prelimActual(rows: PrelimRow[], drivers: PickDriver[], teams: PickTeam[], race: boolean): Actual {
  const byNumber = new Map(drivers.filter((d) => d.number !== null).map((d) => [d.number!, d]));
  const teamId = new Map(teams.map((t) => [t.slug, t.id]));
  const position = new Map<number, number>();
  const dnfTeams = new Set<number>();
  for (const r of rows) {
    const d = byNumber.get(r.number);
    if (!d) continue;
    const out = r.status !== "finished";
    if (race && out) {
      const t = d.team ? teamId.get(d.team) : undefined;
      if (t !== undefined) dnfTeams.add(t);
      continue;
    }
    if (r.position !== null && !(r.status === "dsq")) position.set(d.id, r.position);
  }
  return { position, dnfTeams };
}
