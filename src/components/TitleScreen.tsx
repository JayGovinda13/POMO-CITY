"use client";

import { BIOMES, REGION_BY_ID, cityDisplayName, cityPeriodLabel, isPristine, weatherAt } from "@/sim";
import { useGame } from "@/store/game";
import { DisasterModal } from "./DisasterModal";
import { AdSlot } from "./AdSlot";
import { DonateButton } from "./DonateButton";
import { MusicButton } from "./Music";
import { Logo } from "./Logo";
import { City, Coins, FireFlame, Group } from "./icons";

/** Tela inicial: Continuar a cidade salva ou começar um novo jogo. */
export function TitleScreen() {
  const city = useGame((s) => s.serverState);
  const busy = useGame((s) => s.busy);
  const toast = useGame((s) => s.toast);
  const loadError = useGame((s) => s.loadError);
  const { enter, newGame } = useGame.getState();

  if (!city) {
    if (loadError) {
      return (
        <div className="grid h-dvh place-items-center p-4 text-sm">
          <section className="retro-panel w-full max-w-sm space-y-3 p-4 text-center">
            <p className="text-red-300">Não foi possível carregar o POMO-CITY.</p>
            <p className="break-words text-zinc-400">{loadError}</p>
            <button type="button" className="retro-button" onClick={() => useGame.getState().load()}>
              Tentar de novo
            </button>
          </section>
        </div>
      );
    }
    return <div className="grid h-dvh place-items-center text-sm">Carregando POMO-CITY…</div>;
  }

  const fresh = isPristine(city) && !city.regionId;
  const region = city.regionId ? REGION_BY_ID[city.regionId] : null;
  const weather = weatherAt(city);

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <section className="retro-panel w-full max-w-md">
        <header className="retro-title flex items-center justify-center gap-3 text-lg tracking-[0.3em] text-amber-300">
          <Logo size={34} />
          POMO-CITY
        </header>
        <div className="flex justify-center pt-4">
          <Logo size={136} />
        </div>
        <div className="space-y-4 p-4 text-sm">
          <p className="text-center text-zinc-400">Sua cidade cresce enquanto você foca.</p>

          {!fresh && (
            <div className="space-y-1 border-2 border-zinc-700 bg-zinc-900/60 p-3">
              <p className="text-zinc-400">Cidade salva</p>
              <p className="text-base text-amber-300">
                <City /> {cityDisplayName(city)}
              </p>
              <p>
                {region ? `${region.name} · ${BIOMES[city.biome].name}` : BIOMES[city.biome].name} — {cityPeriodLabel(city)}
                {weather && ` (${weather.season})`}
              </p>
              <p>
                <Group /> {city.population} · <Coins /> ${city.money} · <FireFlame /> sequência {city.streak}

              </p>
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              className="retro-button retro-button-primary w-full py-2 text-base"
              disabled={busy}
              onClick={enter}
            >
              {fresh ? "▶ Começar" : "▶ Continuar"}
            </button>
            {!fresh && (
              <button
                type="button"
                className="retro-button w-full py-2"
                disabled={busy}
                onClick={() => {
                  if (confirm("Começar um novo jogo? A cidade atual será substituída e a sequência de foco recomeça do primeiro ciclo.")) {
                    newGame();
                  }
                }}
              >
                ✚ Novo jogo
              </button>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-zinc-500">
            Foco e pausa se alternam sozinhos enquanto você estiver no jogo. Na <strong>pausa</strong> você pode sair quando quiser, sem prejuízo; sair
            no meio do <strong>foco</strong> quebra o ciclo e causa um desastre (bloquear o celular e voltar até 15 min depois
            do fim do foco não conta). Ao voltar no mesmo dia, a sequência continua; num dia novo, ela recomeça do primeiro ciclo (Rank D).
          </p>
          <MusicButton variant="full" />
          <DonateButton variant="full" />
          {toast && <p className="text-amber-300">{toast}</p>}
          {/* Anúncio na tela inicial, abaixo dos botões. */}
          <AdSlot placement="title" className="pt-2" />
          <p className="text-center text-[10px] text-zinc-500">
            <a className="underline" href="/privacidade">
              Privacidade e cookies
            </a>{" "}
            · Ícones:{" "}
            <a className="underline" href="https://game-icons.net" target="_blank" rel="noopener noreferrer">
              game-icons.net
            </a>{" "}
            (CC BY 3.0)
          </p>
          <p className="text-center text-[11px] text-amber-200/80">Criado por Juliano Amaral, Juba ou Jay Govinda. Jay Jay Sri Radhe!</p>
        </div>
      </section>
      <DisasterModal />
    </main>
  );
}
