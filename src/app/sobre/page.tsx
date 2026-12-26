import type { Metadata } from "next";
import { Contact } from "@/components/Contact";
import { H2, SitePage } from "@/components/SitePage";

export const metadata: Metadata = {
  title: "Sobre e contato",
  description: "Quem faz o POMO-CITY, como o jogo se mantém e como falar com a gente.",
  alternates: { canonical: "/sobre" },
};

export default function AboutPage() {
  return (
    <SitePage title="Sobre o POMO-CITY">
      <p>
        O POMO-CITY junta duas coisas: a técnica Pomodoro, para organizar o tempo de estudo e trabalho, e os jogos de construção de
        cidades em pixel art dos anos 90. O foco na vida real é o único combustível da cidade.
      </p>
      <p>
        O jogo é criado por Juliano Amaral, Juba ou Jay Govinda. Os sprites e as 48 músicas são originais; as músicas são
        sintetizadas na hora pelo navegador, no estilo dos consoles de 16 bits.
      </p>

      <H2>Como o jogo se mantém</H2>
      <p>
        O POMO-CITY é gratuito e pode ser mantido por anúncios e por doações. Nenhum dos dois dá vantagem na cidade, e nunca
        mostramos anúncios durante o foco.
      </p>

      <H2>Contato</H2>
      <p>
        Dúvidas, erros, sugestões e pedidos sobre os seus dados: <Contact />.
      </p>
    </SitePage>
  );
}
