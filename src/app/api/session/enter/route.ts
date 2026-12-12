import { utcDayKey } from "@/sim";
import { route, snapshot } from "@/server/api";
import { withPlayer } from "@/server/repo";
import { settlePresence } from "@/server/presence";

/**
 * "Continuar": entra no jogo salvo (aplicando antes o que ficou pendente de uma saída sem menu).
 * Voltar num dia novo recomeça a sequência (o primeiro ciclo sai com Rank D). Voltar no mesmo
 * dia mantém a sequência, que só sofre o decaimento normal por inatividade (−2 depois de 90 min).
 */
export const POST = route((id) =>
  withPlayer(id, (rec, tx) => {
    const { disaster, report } = settlePresence(id, rec, Date.now(), tx);
    if (rec.presence.status !== "playing") {
      rec.presence = { status: "playing", leftAt: null, cyclesThisSession: 0 };
      // Sessão nova (não é recarregar a página): num dia novo, a sequência recomeça do primeiro ciclo;
      // no mesmo dia ela continua, com o decaimento normal por inatividade.
      if (!rec.activeCycle) {
        const sameDay = rec.state.dayKey === utcDayKey(Date.now());
        rec.state = { ...rec.state, streak: sameDay ? rec.state.streak : 0, streakFrozen: false, version: rec.state.version + 1 };
      }
    }
    rec.presence.leftAt = null;
    return snapshot(rec, { disaster, report });
  }),
);
