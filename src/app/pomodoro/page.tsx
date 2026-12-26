import type { Metadata } from "next";
import Link from "next/link";
import { AdSlot } from "@/components/AdSlot";
import { H2, SitePage } from "@/components/SitePage";

export const metadata: Metadata = {
  title: "Técnica Pomodoro",
  description: "O que é a técnica Pomodoro, como fazer um ciclo de 25 minutos, erros comuns e como o POMO-CITY ajuda a manter o foco.",
  alternates: { canonical: "/pomodoro" },
};

export default function PomodoroPage() {
  return (
    <SitePage title="Técnica Pomodoro: o que é e como usar">
      <p>
        A técnica Pomodoro é um método de organização do tempo criado por Francesco Cirillo no fim dos anos 1980. O nome vem do
        cronômetro de cozinha em forma de tomate (<em>pomodoro</em>, em italiano) que ele usava para estudar. A ideia é trabalhar em
        blocos curtos, com começo e fim claros, separados por pausas.
      </p>

      <H2>O passo a passo</H2>
      <ol className="list-decimal space-y-2 pl-5">
        <li>Escolha uma única tarefa.</li>
        <li>Marque 25 minutos no cronômetro.</li>
        <li>Trabalhe só nessa tarefa até o tempo acabar. Se lembrar de outra coisa, anote e continue.</li>
        <li>Faça uma pausa de 5 minutos, de preferência longe da tarefa.</li>
        <li>Depois de quatro blocos, faça uma pausa maior, de 15 a 30 minutos.</li>
      </ol>

      <H2>Por que dividir o tempo ajuda</H2>
      <p>
        Começar costuma ser a parte difícil, e 25 minutos assustam menos do que uma tarde inteira. O prazo curto também dá uma
        resposta simples às distrações: elas podem esperar até a pausa. Contar os blocos no fim do dia mostra quanto tempo cada
        tarefa realmente leva, o que melhora o planejamento da semana seguinte.
      </p>

      <H2>Erros comuns</H2>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>Pular as pausas.</strong> Elas fazem parte do método. Levante, beba água, descanse os olhos.
        </li>
        <li>
          <strong>Escolher uma tarefa vaga.</strong> “Estudar biologia” não tem fim; “resolver dez questões de genética” tem.
        </li>
        <li>
          <strong>Deixar as notificações ligadas.</strong> Coloque o celular no modo Não perturbe antes de começar.
        </li>
        <li>
          <strong>Tratar os 25 minutos como lei.</strong> Outros intervalos também funcionam. O importante é proteger o bloco e
          respeitar o descanso.
        </li>
      </ul>

      <AdSlot placement="guide" className="py-6" />

      <H2>Exemplo de uma manhã com quatro blocos</H2>
      <ul className="list-disc space-y-1 pl-5">
        <li>9h00: escrever a introdução do relatório.</li>
        <li>9h30: escrever a seção de resultados.</li>
        <li>10h00: revisar o texto e corrigir as referências.</li>
        <li>10h30: responder às mensagens acumuladas.</li>
        <li>10h55: pausa longa.</li>
      </ul>

      <H2>Onde entra o POMO-CITY</H2>
      <p>
        O jogo usa os mesmos tempos: 25 minutos de foco, 5 de pausa e 15 a cada quatro ciclos. A diferença é que cada bloco concluído
        faz uma cidade crescer, e a sequência sem abandono melhora o que ela produz. A pausa ganha uma atividade leve com hora para
        acabar, já que o relógio continua correndo enquanto você constrói.
      </p>
      <p>
        Veja{" "}
        <Link className="underline" href="/como-jogar">
          como jogar
        </Link>{" "}
        ou{" "}
        <Link className="underline" href="/">
          comece a sua cidade
        </Link>
        .
      </p>
    </SitePage>
  );
}
