# Monetização: AdSense e doações

Tudo é **opcional e configurado por variáveis de ambiente**. Sem elas, nenhum anúncio é
carregado e o botão de doação não aparece em produção (em desenvolvimento aparecem marcadores
mostrando onde ficarão).

## Onde aparecem

| Item | Onde |
|------|------|
| Anúncio (AdSense) | Página inicial, no meio do texto abaixo do menu · Jornal da cidade (fim de cada ciclo), abaixo da manchete · Páginas de texto (guia, enciclopédia, Pomodoro) |
| Botão 💝 Apoiar | Tela inicial · Barra superior do jogo |
| Política de privacidade | `/privacidade` (link na tela inicial) |

Os anúncios ficam **longe dos botões** (o AdSense recomenda pelo menos 150 px entre o anúncio e o jogo)
e **nunca aparecem durante o foco**. O jornal só pede o anúncio quando a aba está visível.

## Google AdSense

**Antes de pedir a aprovação**

- **Domínio próprio.** O AdSense exige que você seja dono do site. Há relatos de recusa de endereços
  `*.vercel.app`, embora o Google não publique essa regra. Ligue o domínio em Vercel → Project →
  Settings → Domains e configure `NEXT_PUBLIC_SITE_URL` com ele.
- **Plano da Vercel.** O plano Hobby é só para uso pessoal ou não comercial (Termos de Serviço, seção 4).
  Com anúncios, conte com o plano Pro.
- **Contato.** Configure `NEXT_PUBLIC_CONTACT_EMAIL` com um e-mail que possa ficar público.

**Passo a passo**

1. Crie a conta em [adsense.google.com](https://adsense.google.com) e adicione o domínio do jogo.
2. Configure `NEXT_PUBLIC_ADSENSE_CLIENT` = seu ID de editor, `ca-pub-XXXXXXXXXXXXXXXX`
   (Vercel → Project → Settings → Environment Variables, ou `.env.local`).
3. Faça um deploy. O jogo passa a publicar a meta tag `google-adsense-account`, o arquivo **`/ads.txt`**
   e o script do AdSense.
4. No AdSense, verifique o site e peça a revisão.
5. **Deixe os Anúncios automáticos desativados** para o site. Eles escolhem a posição sozinhos e podem
   cobrir o mapa ou encostar nos botões.
6. **Consentimento:** em *Privacidade e mensagens*, ative a mensagem do Google (CMP certificada). Sem uma
   CMP certificada, não há anúncios personalizados no Espaço Econômico Europeu, no Reino Unido e na Suíça.
7. Depois de aprovado, crie **3 blocos de anúncio** (Display, responsivo), configure os IDs e faça outro deploy:
   - `NEXT_PUBLIC_ADSENSE_SLOT_TITLE`, para a página inicial;
   - `NEXT_PUBLIC_ADSENSE_SLOT_NEWSPAPER`, para o jornal;
   - `NEXT_PUBLIC_ADSENSE_SLOT_GUIDE`, para as páginas de texto.

Nunca clique nos próprios anúncios nem peça que cliquem: isso suspende a conta.

**Conteúdo para a revisão:** o AdSense não aceita anúncios em telas sem conteúdo. Como o jogo é desenhado
no navegador, estas páginas são renderizadas no servidor: a apresentação na página inicial, `/como-jogar`,
`/enciclopedia` (gerada das regras em `src/sim`), `/pomodoro`, `/sobre` e `/privacidade`. O `/sitemap.xml`
lista todas; envie-o no Google Search Console.

## Doações

Duas formas, que podem ser usadas juntas. Nenhuma passa dinheiro pelo servidor do jogo.

### Pix (recomendado no Brasil)

O jogo gera o **Pix copia e cola** e o **QR Code** no próprio navegador (padrão BR Code do Banco
Central), com valores sugeridos (R$ 5, 10, 25, 50) ou um valor livre. O dinheiro cai direto na
sua conta, sem taxa de intermediário.

1. No app do seu banco, crie uma **chave Pix aleatória**. Não use CPF, telefone ou e-mail: a chave
   fica visível para quem doa.
2. Configure as variáveis:
   - `NEXT_PUBLIC_PIX_KEY` = a chave aleatória;
   - `NEXT_PUBLIC_PIX_NAME` = seu nome como aparece no banco (até 25 letras);
   - `NEXT_PUBLIC_PIX_CITY` = sua cidade (até 15 letras).
3. Faça um deploy e teste pagando R$ 1 com outro aparelho.

As doações chegam com o identificador `POMOCITY` (campo *txid*), o que ajuda a separá-las no extrato.

### Cartão e doações internacionais

Use um link público de doação em `NEXT_PUBLIC_DONATE_URL`.

**Recomendado: Stripe Payment Link.**
- Crie a conta em [stripe.com](https://stripe.com).
- Vá em *Payment Links → Criar*, escolha um produto "Doação ao POMO-CITY" e marque **"Permitir que
  o cliente escolha o valor"**.
- Copie o link `https://buy.stripe.com/...` para a variável.
- Aceita cartão do mundo todo e, no Brasil, também Pix e boleto, se você ativar.

**Alternativas** que também funcionam como link:
- **Apoia.se** ou **Catarse**: apoio mensal, popular no Brasil;
- **Ko-fi**;
- **GitHub Sponsors**.

### Boas práticas

- **Doação não dá vantagem no jogo.** O foco é o único combustível da cidade, e é isso que
  dá sentido ao POMO-CITY. Uma ideia futura é dar um selo ou cosmético de "Apoiador", só
  visual.
- **Transparência:** vale publicar de vez em quando quanto entrou e para onde foi
  (servidor, domínio, arte).
- **Impostos:** doações recebidas como pessoa física podem precisar ser declaradas
  (e as do exterior, recolhidas pelo carnê-leão). Confirme com um contador.
