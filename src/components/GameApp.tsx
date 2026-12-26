"use client";

import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect } from "react";
import { useGame } from "@/store/game";
import { Hud } from "./Hud";
import { TitleScreen } from "./TitleScreen";
import { RegionPicker } from "./RegionPicker";
import { DisasterModal } from "./DisasterModal";
import { Tutorial } from "./Tutorial";
import { MusicController } from "./Music";
import { Icons } from "./icons";

// Phaser acessa window/canvas: carregamos apenas no cliente.
const PhaserGame = dynamic(() => import("@/game/PhaserGame"), { ssr: false });

export function GameApp() {
  const screen = useGame((s) => s.screen);
  const presence = useGame((s) => s.presence);

  useEffect(() => {
    useGame.getState().load();
  }, []);

  // O texto da página inicial (HomeIntro) só aparece no menu; o CSS o esconde durante a partida.
  useLayoutEffect(() => {
    document.documentElement.dataset.screen = screen;
    return () => {
      delete document.documentElement.dataset.screen;
    };
  }, [screen]);

  // Presença: qualquer interação conta (o foco só começa sozinho se o jogador mexeu na pausa).
  useEffect(() => {
    const mark = () => useGame.getState().markInput();
    const evs = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const ev of evs) window.addEventListener(ev, mark, { passive: true, capture: true });
    return () => {
      for (const ev of evs) window.removeEventListener(ev, mark, { capture: true });
    };
  }, []);

  // Sessão aberta: avisar o servidor se a página for fechada sem sair pelo menu.
  useEffect(() => {
    if (screen !== "game" && presence !== "playing") return;
    const onHide = (e: PageTransitionEvent) => {
      if (!e.persisted) navigator.sendBeacon("/api/session/leave");
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      // Só no foco: na pausa sair não tem custo, então não há por que perguntar.
      // O navegador mostra um aviso genérico de "sair da página?".
      if (useGame.getState().phase === "focus") e.preventDefault();
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [screen, presence]);

  if (screen === "menu")
    return (
      <Icons>
        <MusicController />
        <TitleScreen />
      </Icons>
    );

  return (
    <Icons>
    <main className="relative h-dvh w-full overflow-hidden">
      <MusicController />
      <PhaserGame />
      <Hud />
      <RegionPicker />
      <DisasterModal />
      <Tutorial />
    </main>
    </Icons>
  );
}
