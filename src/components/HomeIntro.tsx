import Link from "next/link";
import { AdSlot } from "./AdSlot";
import { SiteLinks } from "./SitePage";
import { CREDITS } from "@/lib/credits";

/**
 * Apresentação do jogo, abaixo da tela inicial. É renderizada no servidor: buscadores e o AdSense
 * leem este texto mesmo sem abrir o jogo. O CSS a esconde durante a partida (data-screen no <html>).
 */
export function HomeIntro() {
  return (
    <div className="menu-only mx-auto max-w-3xl space-y-8 p-4 pb-10 text-sm leading-relaxed sm:p-6">
      <section className="space-y-3">
        <h1 className="text-xl font-bold text-amber-300">POMO-CITY: construa uma cidade enquanto você foca</h1>
        <p>
          O POMO-CITY é um jogo gratuito de construção de cidades em pixel art, jogado no navegador, que funciona como um
          cronômetro Pomodoro. Você trabalha ou estuda por 25 minutos; quando o ciclo termina, uma estação se passa na cidade:
          os bairros crescem, as fazendas colhem e os impostos entram no caixa. Na pausa, você vira prefeito e decide o que
          construir.
        </p>
        <p>
          Quanto mais ciclos seguidos sem abandonar, melhor o Rank dos recursos produzidos, de D até S. Sair no meio do foco
          causa um desastre na cidade, e é isso que ajuda a deixar as distrações para depois.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-amber-300">O que você administra</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Bairros e serviços:</strong> zonas residenciais, comerciais e industriais, estradas, energia, água, escolas,
            hospitais e parques.
          </li>
          <li>
            <strong>Economia:</strong> impostos, mercado de recursos, empréstimos, jornada de trabalho, aposentadoria e um ciclo
            econômico com prosperidade e crise.
          </li>
          <li>
            <strong>Política:</strong> uma câmara de vereadores eleita pelos moradores propõe leis, e você aprova ou veta.
          </li>
          <li>
            <strong>Pessoas:</strong> cada morador tem nome, família, emprego e humor, e aparece andando pelas ruas durante o foco.
          </li>
          <li>
            <strong>Duzentos anos de história:</strong> uma árvore de tecnologia que vai de 1900 a 2100, da máquina a vapor ao
            reator de fusão.
          </li>
        </ul>
      </section>

      <AdSlot placement="title" className="py-6" />

      <section className="space-y-3">
        <h2 className="text-base font-bold text-amber-300">Perguntas frequentes</h2>
        <h3 className="font-bold">Preciso pagar ou criar conta?</h3>
        <p>
          Não. O jogo é gratuito e você começa como convidado. Vincular um e-mail é opcional e serve para entrar na mesma cidade
          em outro aparelho.
        </p>
        <h3 className="font-bold">Preciso ficar olhando para o jogo durante o foco?</h3>
        <p>
          Não, a ideia é o contrário. Durante o foco as obras ficam bloqueadas. Deixe a cidade viva na tela e faça a sua tarefa;
          no celular, você pode bloquear a tela e voltar até 15 minutos depois do fim do ciclo.
        </p>
        <h3 className="font-bold">Funciona no celular?</h3>
        <p>
          Sim, no navegador do celular e do computador. Também dá para instalar na tela de início e receber um aviso no fim do
          foco e da pausa.
        </p>
        <p>
          Quer se aprofundar? Leia o{" "}
          <Link className="underline" href="/como-jogar">
            guia de como jogar
          </Link>
          , consulte a{" "}
          <Link className="underline" href="/enciclopedia">
            enciclopédia de construções e tecnologias
          </Link>{" "}
          ou entenda a{" "}
          <Link className="underline" href="/pomodoro">
            técnica Pomodoro
          </Link>
          .
        </p>
      </section>

      <footer className="space-y-3 border-t-2 border-zinc-700 pt-4 text-center">
        <SiteLinks />
        <p className="text-[11px] text-zinc-400">{CREDITS}</p>
      </footer>
    </div>
  );
}
