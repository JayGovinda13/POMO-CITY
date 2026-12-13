"use client";

import { useState } from "react";
import { CITY_NAME_MAX, cityDisplayName, sanitizeCityName } from "@/sim";
import { useGame } from "@/store/game";
import { AccountButton } from "./AccountButton";
import { NotifyButton } from "./NotifyButton";
import { Menu, Xmark } from "./icons";

/** Menu do jogo: sair guardando a sequência ou começar um novo jogo (só com o foco encerrado). */
export function GameMenu() {
  const [open, setOpen] = useState(false);
  const phase = useGame((s) => s.phase);
  const busy = useGame((s) => s.busy);
  const { exit, newGame } = useGame.getState();
  const locked = phase === "focus";
  const confirmMode = useGame((s) => s.confirmMode);

  return (
    <>
      <button type="button" className="retro-button" onClick={() => setOpen(true)} title="Menu" aria-label="Menu">
        <Menu />
      </button>
      {open && (
        <div className="pointer-events-auto fixed inset-0 z-10 flex items-center justify-center bg-black/50 p-4">
          <section className="retro-panel w-full max-w-xs">
            <header className="retro-title flex">
              Menu
              <button type="button" className="ml-auto" aria-label="Fechar" onClick={() => setOpen(false)}>
                <Xmark />
              </button>
            </header>
            <div className="space-y-2 p-3 text-xs">
              {locked && <p className="text-red-300">Em foco: só é possível sair ou recomeçar com o foco encerrado.</p>}
              <button
                type="button"
                className="retro-button retro-button-primary w-full"
                disabled={locked || busy}
                onClick={async () => {
                  await exit();
                  setOpen(false);
                }}
              >
                ⏏ Sair e guardar a sequência
              </button>
              <button
                type="button"
                className="retro-button w-full"
                disabled={locked || busy}
                onClick={async () => {
                  if (!confirm("Começar um novo jogo? A cidade atual será substituída e a sequência de foco recomeça do primeiro ciclo.")) return;
                  await newGame();
                  setOpen(false);
                }}
              >
                ✚ Novo jogo
              </button>
              <label className="flex items-start gap-2 px-1" title="Cada toque no mapa vira uma proposta; você confirma, desfaz ou cancela antes de valer.">
                <input type="checkbox" className="mt-0.5" checked={confirmMode} onChange={(e) => useGame.getState().setConfirmMode(e.target.checked)} />
                <span>
                  Confirmar obras antes de construir
                  <span className="block text-zinc-400">Evita obras por toque acidental (ligado por padrão no celular).</span>
                </span>
              </label>
              <button
                type="button"
                className="retro-button w-full"
                onClick={() => {
                  setOpen(false);
                  useGame.getState().setTutorialOpen(true);
                }}
              >
                📖 Tutorial
              </button>
              <NotifyButton />
              <button
                type="button"
                className="retro-button w-full"
                disabled={locked}
                title={locked ? "Disponível com o foco encerrado" : undefined}
                onClick={() => {
                  const city = useGame.getState().city;
                  const name = prompt(`Novo nome da cidade (até ${CITY_NAME_MAX} letras):`, city ? cityDisplayName(city) : "");
                  if (name === null) return;
                  if (!sanitizeCityName(name)) return useGame.getState().showToast("Digite um nome para a cidade");
                  useGame.getState().queue({ type: "rename", name });
                  setOpen(false);
                }}
              >
                ✏️ Renomear a cidade
              </button>
              <div className="flex justify-center">
                <AccountButton />
              </div>
              <p className="text-center text-[10px] text-zinc-500">Criado por Juliano Amaral, Juba ou Jay Govinda. Jay Jay Sri Radhe!</p>
              <button type="button" className="retro-button w-full" onClick={() => setOpen(false)}>
                Voltar à cidade
              </button>
              <p className="text-[11px] text-zinc-500">
                Fechar o jogo sem sair por aqui causa desastre: normal durante o foco, leve depois de concluir um foco.
              </p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
