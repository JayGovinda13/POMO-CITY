"use client";

import { useEffect, useState } from "react";
import { enableNotifications, needsHomeScreenInstall, pushSupported, VAPID_PUBLIC_KEY } from "@/lib/push";
import { useGame } from "@/store/game";

/**
 * Ativa os avisos de fim do foco/pausa no celular, mesmo com o app fechado.
 * O pedido de permissão precisa vir de um toque (exigência do iPhone).
 */
export function NotifyButton() {
  const [perm, setPerm] = useState<NotificationPermission | "unsupported" | null>(null);
  useEffect(() => {
    setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  }, []);
  if (perm === null) return null;

  const install = needsHomeScreenInstall();
  const push = pushSupported() && !!VAPID_PUBLIC_KEY;

  if (perm === "granted") {
    return (
      <p className="px-1 text-[11px] text-emerald-300">
        🔔 Avisos ligados{push ? ": o celular avisa no fim do foco e da pausa, mesmo com o jogo fechado." : " (só com o jogo aberto)."}
      </p>
    );
  }
  if (install) {
    return (
      <p className="px-1 text-[11px] text-zinc-400">
        🔔 No iPhone, para receber avisos com o jogo fechado, toque em Compartilhar → <b>Adicionar à Tela de Início</b> e abra o
        POMO-CITY por lá.
      </p>
    );
  }
  if (perm === "denied") {
    return <p className="px-1 text-[11px] text-zinc-400">🔕 Avisos bloqueados: libere as notificações deste site nas configurações do navegador.</p>;
  }
  if (perm === "unsupported") return null;
  return (
    <button
      type="button"
      className="retro-button w-full"
      title="Avisa no fim do foco e da pausa, mesmo com o jogo fechado ou o celular bloqueado"
      onClick={async () => {
        const result = await enableNotifications();
        setPerm(result);
        if (result === "granted") useGame.getState().showToast("Avisos ligados!");
      }}
    >
      🔔 Avisar no fim do foco e da pausa
    </button>
  );
}
