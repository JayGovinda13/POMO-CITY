import type { Metadata } from "next";
import Link from "next/link";
import { AdSlot } from "@/components/AdSlot";
import { H2, SitePage } from "@/components/SitePage";

export const metadata: Metadata = {
  title: "Como jogar",
  description: "Guia do POMO-CITY: ciclos de foco, Ranks, zonas, energia, recursos, orçamento, câmara e dicas para a primeira cidade.",
  alternates: { canonical: "/como-jogar" },
};

export default function HowToPlayPage() {
  return (
    <SitePage title="Como jogar POMO-CITY">
      <p>
        No POMO-CITY, o tempo da cidade só anda quando você se concentra na vida real. Este guia explica as regras e termina com um
        roteiro para a primeira cidade.
      </p>

      <H2>1. Foco e pausa</H2>
      <p>
        Um ciclo tem 25 minutos de foco e 5 de pausa. A cada quatro ciclos, a pausa é de 15 minutos. Ao fim de cada foco, uma
        estação (três meses) se passa na cidade, então quatro ciclos equivalem a um ano. O jornal da cidade conta o que aconteceu.
      </p>
      <ul className="list-disc space-y-1 pl-5">
        <li>Durante o foco, a cidade fica só para olhar: as obras são feitas na pausa.</li>
        <li>Se você mexeu no jogo durante a pausa, o próximo foco começa sozinho. Se não mexeu, o jogo espera por você.</li>
        <li>Na pausa, você pode sair quando quiser, sem prejuízo.</li>
        <li>
          Abandonar o foco ou fechar o jogo no meio dele causa um desastre. Bloquear o celular não conta, desde que você volte até
          15 minutos depois do fim.
        </li>
      </ul>

      <H2>2. Sequência e Rank</H2>
      <p>
        Ciclos seguidos sem abandono formam a sequência, que define a qualidade dos recursos produzidos. Recursos de Rank alto
        rendem mais, algumas construções só aceitam material de Rank S, e um Rank melhor faz mais lotes crescerem por ciclo.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-center text-xs">
          <thead>
            <tr>
              {["Sequência", "1", "2", "3", "4", "5 ou mais"].map((h) => (
                <th key={h} className="border border-zinc-600 p-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {["Rank", "D", "C", "B", "A", "S"].map((h) => (
                <td key={h} className="border border-zinc-600 p-2">
                  {h}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Passar mais de 90 minutos sem concluir um ciclo reduz a sequência em 2. Num dia novo, ela recomeça. Fazer quatro focos por
        dia, em dias seguidos, forma a constância, que soma 3% de pesquisa por dia, até 30%.
      </p>

      <H2>3. Zonas, estradas e energia</H2>
      <p>
        Comece por uma estrada ligada à prefeitura. Depois arraste para marcar zonas residenciais (moradia), comerciais e
        industriais (empregos). Os prédios nascem sozinhos quando há demanda, energia e uma estrada a até três quadrados. As barras
        R, C e I, no topo, mostram o que a cidade está pedindo.
      </p>
      <p>
        A prefeitura gera 20 MW. Quando a cidade crescer, construa usinas e leve a energia com linhas de transmissão. Se faltar
        luz, os lotes declinam e as construções trabalham pela metade.
      </p>

      <AdSlot placement="guide" className="py-6" />

      <H2>4. Recursos e mercado</H2>
      <p>
        Os moradores comem, usam lenha no frio e consomem bens. As obras gastam madeira, tábuas e metal. O que falta a cidade compra
        automaticamente, mas produzir sai mais barato e protege o caixa quando uma seca ou um inverno rigoroso sobe os preços. No
        Mercado, você decide o que fazer com o que sobra.
      </p>

      <H2>5. Orçamento</H2>
      <p>
        Imposto alto arrecada mais, porém espanta moradores e empresas. Estradas sem verba se desgastam. Títulos trazem dinheiro
        rápido em troca de juros: emita quando a economia estiver em prosperidade, porque a taxa fica travada na emissão. O
        livro-caixa mostra a projeção do próximo ciclo antes de você decidir.
      </p>

      <H2>6. Moradores e política</H2>
      <p>
        Cada morador tem idade, família, emprego e humor. Crianças precisam de escola, idosos precisam de hospital e renda, adultos
        querem emprego e segurança. A partir de 30 moradores, a cidade elege uma câmara de vereadores que propõe leis. O que falta à
        população aparece nas urnas: bairros perigosos, desemprego e poluição mudam o voto. Vale cuidar disso, porque uma crise
        prolongada fortalece o partido extremista, e ele pode dar um golpe e encerrar o jogo.
      </p>

      <H2>Roteiro para a primeira cidade</H2>
      <ol className="list-decimal space-y-2 pl-5">
        <li>Faça uma estrada curta a partir da prefeitura e marque uma zona residencial pequena de um lado dela.</li>
        <li>Do outro lado, marque um pouco de comércio e indústria, para os moradores terem onde trabalhar.</li>
        <li>Construa uma fazenda cedo: comida é o gasto mais constante da cidade.</li>
        <li>Guarde parte do caixa. Um evento ruim no começo pesa muito mais do que depois.</li>
        <li>Prefira fazer quatro focos seguidos a oito espalhados: o Rank alto compensa.</li>
        <li>Escolha uma pesquisa antes de cada foco. Os pontos acumulam a cada ciclo concluído.</li>
      </ol>
      <p>
        Para custos e efeitos de cada item, veja a{" "}
        <Link className="underline" href="/enciclopedia">
          enciclopédia
        </Link>
        .
      </p>
    </SitePage>
  );
}
