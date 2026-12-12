"use client";

import { useEffect, useRef, useState } from "react";
import { useGame } from "@/store/game";
import { DAILY_GOAL, DAILY_REWARD_CAP, constancyResearch, currentDayStreak, cyclesDoneToday, effectiveStreak, rankForStreak, utcDayKey } from "@/sim";
import { RankBadge } from "./ranks";
import { FireFlame } from "./icons";
import { ringBell } from "./Music";

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square"; // timbre 8-bit
    osc.frequency.value = 880;
    gain.gain.value = 0.05;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {}
}

function notify(title: string, body: string) {
  beep();
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      new Notification(title, { body });
    } catch {}
  }
}

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Timer anti-throttling: nunca acumula "ticks". O tempo restante é sempre
 * endsAt − Date.now(), então abas congeladas pelo navegador não atrasam o relógio.
 * O fim do ciclo também é validado pelo relógio do servidor.
 */
export function Timer() {
  const { phase, endsAt, busy, config, waiting } = useGame();
  const { startFocus, completeFocus, abandonFocus, skipBreak } = useGame.getState();
  const [now, setNow] = useState(() => Date.now());
  const lastAttempt = useRef(0);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    const onVis = () => setNow(Date.now());
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const remaining = endsAt ? endsAt - now : 0;

  // Sino: uma vez por fim de foco/pausa (o efeito abaixo pode repetir enquanto o servidor responde).
  const rung = useRef<number | null>(null);
  useEffect(() => {
    if (!endsAt || remaining > 0 || rung.current === endsAt) return;
    if (phase === "focus" || phase === "break") {
      rung.current = endsAt;
      ringBell(phase);
    }
  }, [phase, endsAt, remaining]);

  useEffect(() => {
    if (!endsAt || remaining > 0) return;
    if (phase === "focus" && !busy && now - lastAttempt.current > 3000) {
      lastAttempt.current = now;
      completeFocus().then(() => {
        if (useGame.getState().phase === "break") notify("Ciclo concluído!", "Hora da pausa: gerencie sua cidade.");
      });
    } else if (phase === "break" && !busy && now - lastAttempt.current > 3000) {
      // Fim da pausa: o foco só começa sozinho se o jogador mexeu no jogo durante a pausa.
      lastAttempt.current = now;
      if (useGame.getState().breakEnded()) notify("Foco!", "A pausa acabou: o próximo ciclo de foco começou.");
      else notify("Pausa encerrada", "Toque em Iniciar foco quando estiver pronto.");
    }
  }, [phase, endsAt, remaining, busy, now, completeFocus]);

  // Sinal de vida durante o foco (com a aba visível), para o servidor saber que o jogo seguia aberto.
  useEffect(() => {
    if (phase !== "focus") return;
    const ping = () => {
      if (document.visibilityState === "visible") void fetch("/api/session/ping", { method: "POST", cache: "no-store" }).catch(() => {});
    };
    ping();
    const id = setInterval(ping, 60_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [phase]);

  // Sem foco nem pausa (estado de transição): abre a pausa de planejamento.
  useEffect(() => {
    if (phase === "idle" && useGame.getState().screen === "game") void useGame.getState().enterBreak();
  }, [phase]);

  // Pausa sem relógio (esperando a fundação): assim que a cidade tem região, o relógio começa.
  const founded = useGame((s) => !!s.city?.regionId);
  useEffect(() => {
    if (phase === "break" && !endsAt && founded && !waiting) useGame.getState().enterBreak();
  }, [phase, endsAt, founded, waiting]);

  useEffect(() => {
    const label = phase === "focus" ? "🍅 Foco" : phase === "break" ? "☕ Pausa" : null;
    document.title = label && endsAt ? `${fmt(remaining)} ${label} — POMO-CITY` : "POMO-CITY";
  }, [phase, endsAt, remaining]);

  const focusMin = config ? Math.round(config.focusSeconds / 60) : 25;
  const city = useGame((s) => s.city);
  const pending = useGame((s) => s.pending.length);
  const nextRank = city ? rankForStreak(effectiveStreak(city, now) + 1) : null;
  const tour = useGame((s) => s.tour);
  const doneToday = city ? cyclesDoneToday(city, now) : 0;
  const capped = doneToday >= DAILY_REWARD_CAP;
  const dayStreak = city ? currentDayStreak(city, utcDayKey(now)) : 0;

  return (
    <div className="retro-panel pointer-events-auto mx-auto flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 px-2 py-1.5 sm:gap-3 sm:px-3 sm:py-2">
      <span className="text-zinc-300" title={phase === "break" && !waiting ? "Planeje a cidade: o foco começa sozinho quando o tempo acabar, se você estiver no jogo. Na pausa você pode sair sem prejuízo." : undefined}>
        {phase === "focus" ? "🍅 Foco" : phase === "break" && !waiting ? <>☕ Pausa<span className="hidden sm:inline"> · foco em</span></> : "Pronto"}
      </span>
      <span className="font-mono text-xl tabular-nums text-amber-300 sm:text-2xl">
        {phase === "idle" || phase === "loading" || waiting ? fmt((config?.focusSeconds ?? 1500) * 1000) : endsAt ? fmt(remaining) : "--:--"}
      </span>
      {phase === "focus" ? (
        <>
        <button
          type="button"
          className="retro-button"
          onClick={() => useGame.getState().setTour(tour === "car" ? "ped" : tour === "ped" ? "off" : "car")}
          title="Passeio: a câmera acompanha um carro ou pedestre pelas ruas (toque no mapa para soltar)"
          aria-label="Passeio da câmera"
        >
          🎥 {tour === "car" ? "Carro" : tour === "ped" ? "Pedestre" : "Livre"}
        </button>
        <button
          type="button"
          className="retro-button"
          disabled={busy}
          onClick={() => {
            if (confirm("Abandonar o ciclo? Sua sequência vai cair e a cidade sofrerá um desastre.")) abandonFocus();
          }}
        >
          Abandonar
        </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="retro-button retro-button-primary"
            disabled={busy || !!city?.ended || !founded}
            onClick={startFocus}
            title={city?.ended ? "O jogo terminou: golpe fascista" : "O foco começa sozinho quando a pausa acaba (se você mexeu no jogo na pausa); este botão começa agora."}
          >
            {phase === "break" && !waiting ? "Focar agora" : "Iniciar foco"}<span className="hidden sm:inline"> ({focusMin} min)</span>
          </button>

        </>
      )}
      {city && nextRank && (
        <span
          className="flex items-center gap-1 text-zinc-300"
          title={`Sequência de ${city.streak} ciclo(s)${city.streakFrozen ? " (guardada)" : ""} · ${city.cyclesToday} ciclo(s) hoje. O próximo lote sai com este Rank.`}
        >
          <FireFlame /> {city.streak} <RankBadge rank={nextRank} />
        </span>
      )}
      {city && dayStreak > 0 && (
        <span
          className="text-emerald-300"
          title={`Constância: ${dayStreak} dia(s) seguido(s) com a meta de ${DAILY_GOAL} focos (recorde: ${city.bestDayStreak ?? dayStreak}). Rende +${Math.round(constancyResearch({ dayStreak }) * 100)}% de pesquisa. Um dia sem a meta zera a constância.`}
        >
          📅 {dayStreak}
        </span>
      )}
      {city && (
        <span
          className={capped ? "text-amber-300" : "text-zinc-400"}
          title={`Ciclos de hoje: ${doneToday}/${DAILY_REWARD_CAP}. Depois do ${DAILY_REWARD_CAP}º, o ciclo conta para a sequência mas a cidade não rende (sem dinheiro nem recursos) até a meia-noite, horário de Brasília. O limite é do jogador: começar um novo jogo não o zera.`}
        >
          {doneToday}/{DAILY_REWARD_CAP}<span className="hidden sm:inline"> hoje</span>
        </span>
      )}
      {pending > 0 && (
        <span className="text-amber-300" title="Alterações feitas na pausa; são enviadas ao iniciar o próximo foco.">
          • {pending} pendente(s)
        </span>
      )}
    </div>
  );
}
