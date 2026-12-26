import type { Metadata } from "next";
import { Contact } from "@/components/Contact";
import { H2, SitePage } from "@/components/SitePage";
import { adsEnabled } from "@/lib/ads";

export const metadata: Metadata = {
  title: "Privacidade",
  description: "Como o POMO-CITY trata seus dados, cookies e anúncios.",
  alternates: { canonical: "/privacidade" },
};

/** Política de privacidade (exigida pelo AdSense; renderizada no servidor). */
export default function PrivacyPage() {
  return (
    <SitePage title="Política de privacidade">
      <p>
        O POMO-CITY é um jogo de construção de cidades movido a ciclos de foco (Pomodoro). Esta página explica quais dados
        usamos e por quê.
      </p>
      <H2>Dados do jogo</H2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Guardamos o estado da sua cidade e o histórico dos seus ciclos de foco para validar o progresso e evitar trapaças.</li>
        <li>Você joga como convidado (conta anônima). Se vincular um e-mail, ele serve só para entrar na sua conta.</li>
        <li>
          A localização do navegador, se você permitir, é usada apenas no seu aparelho para escolher a região climática. Só o
          identificador da região é enviado; nunca suas coordenadas.
        </li>
        <li>
          Se você ativar os avisos de fim de foco e de pausa, guardamos o endereço de notificação do seu navegador para enviá-los.
          Ele deixa de ser usado quando você desativa os avisos.
        </li>
        <li>Preferências locais (como o tutorial já visto) ficam no armazenamento do seu navegador.</li>
      </ul>
      <p>
        O ranking online é público e mostra somente dados do jogo: o nome que você deu à cidade, a região, a era e a pontuação. Nenhum dado
        pessoal aparece nele.
      </p>

      <p>
        O jogo fica hospedado na Vercel e o banco de dados, no Supabase. Esses serviços processam dados técnicos, como o endereço IP,
        para manter o site no ar e seguro.
      </p>

      <H2>Cookies</H2>
      <p>
        Usamos cookies próprios, necessários para manter você conectado à sua cidade. Os cookies de publicidade, descritos abaixo,
        são de terceiros.
      </p>

      <H2>Anúncios</H2>
      <p>
        {adsEnabled ? "Exibimos" : "Podemos exibir"} anúncios do Google AdSense. Fornecedores
        terceirizados, incluindo o Google, usam cookies para exibir anúncios com base em visitas anteriores a este e a outros sites.
        Os cookies de publicidade do Google permitem que ele e seus parceiros façam isso; endereço IP e identificadores do navegador
        também podem ser usados. Você pode desativar a publicidade personalizada nas{" "}
        <a className="underline" href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">
          Configurações de anúncios do Google
        </a>
        , desativar a de outros fornecedores em{" "}
        <a className="underline" href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">
          aboutads.info
        </a>{" "}
        e saber mais em{" "}
        <a className="underline" href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener noreferrer">
          policies.google.com/technologies/ads
        </a>
        . Os anúncios nunca aparecem durante o foco.
      </p>
      <H2>Doações</H2>
      <p>
        Doações por Pix são feitas no app do seu banco e por cartão na plataforma de pagamento escolhida; o POMO-CITY não recebe
        nem armazena dados de pagamento. Doações não dão vantagem no jogo.
      </p>
      <H2>Créditos</H2>
      <p>Criado por Juliano Amaral, Juba ou Jay Govinda. Jay Jay Sri Radhe!</p>
      <p>
        Ícones de{" "}
        <a className="underline" href="https://game-icons.net" target="_blank" rel="noopener noreferrer">
          game-icons.net
        </a>{" "}
        (Lorc, Delapouite e colaboradores), sob a licença{" "}
        <a className="underline" href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">
          CC BY 3.0
        </a>
        . Músicas e sprites originais do POMO-CITY.
      </p>
      <H2>Seus direitos (LGPD)</H2>
      <p>
        Você pode pedir acesso, correção ou exclusão dos seus dados. A exclusão da conta remove a cidade e o histórico de ciclos.
        Contato: <Contact />.
      </p>
    </SitePage>
  );
}
