import { route } from "@/server/api";
import { withPlayer } from "@/server/repo";

/**
 * Sinal de vida durante o foco (a cada minuto, com a aba visível). Serve para distinguir quem
 * estava no jogo até o fim do foco (e só demorou a concluir) de quem fechou o jogo sem aviso.
 */
export const POST = route((id) =>
  withPlayer(id, (rec) => {
    if (rec.presence?.status === "playing" && rec.activeCycle) {
      rec.presence.lastSeen = Date.now();
      // A aba está aberta e visível: um aviso de "página fechada" anterior foi falso alarme.
      rec.presence.leftAt = null;
    }
    return new Response(null, { status: 204 });
  }),
);
