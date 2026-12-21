# Liame — Plano: o planejamento de conteúdo e as campanhas que nascem dele

> **Proposta de 27/11/2026, aprovada pelo dono em 28/11/2026**, com as decisões D-PC-1 a D-PC-18 como recomendadas (seção 10). Tela nova só depois do protótipo aprovado (seção 11); o que não tem tela nova (a PC4) começa já.
>
> **Pedido do dono (27/11/2026):**
> - um planejamento de posts, ou de posts, Stories e Reels misturados, para uma semana ou um mês, já deixado programado;
> - o planejamento parte do que o Instagram da marca já tem (cores, modelos, formatos e jeitos de postar) e de uma base de fotos e vídeos da marca;
> - lê as datas especiais e as tendências do dia;
> - a pessoa escolhe o intervalo e, se quiser, o objetivo (força da marca, engajamento, seguidores, divulgar um produto);
> - sugere ideias novas do mercado;
> - usa a montagem de vídeo do Liame e a API das plataformas para tirar o máximo do material;
> - o mesmo recurso é a base das campanhas, com métricas, foco e objetivo, inclusive a partir dos posts já publicados, e das campanhas de produto, promoção ou evento, com sugestões tiradas do cardápio da loja.
>
> **No mesmo dia, mais dois pedidos:**
> - uma lista de dados e resultados para o **Mister do Regem** apresentar ao presidente (desempenho dos planos e das postagens, dicas e sugestões para continuar ou mudar o planejamento): seção 9;
> - a pesquisa do mercado, os dados e as **bibliotecas de código aberto** (GitHub e Hugging Face): seções 3, 4 e 12.
>
> As fontes de cada fato estão na base de conhecimento, **§20** (nova). Este plano diz o que fazer com elas.
>
> **Revisão de 02/12/2026 (seção 18): a IA cria com você.** A pedido do dono, o fundamento muda. O plano chega completo, já com o material. Também passam a valer:
> - mais de um objetivo;
> - a conferência do material antes do calendário, com o pedido do que faltar;
> - três níveis de uso da IA na mídia ("Só os originais", "Ajustes com IA" e "Liberdade de criação"), sempre dentro dos limites L1 a L6;
> - a decisão item a item: ver, analisar, aceitar, editar, pedir alteração, recusar e excluir.
>
> A seção 18 vale sobre o que as seções 2, 7, 12.3 e 14 diziam da IA na imagem e no vídeo (D-A6-82). As decisões novas são a D-PC-66 a D-PC-82. O protótipo P51 (versão 2) foi aprovado pelo dono em 04/12/2026.
>
> **Revisão de 12/12/2026 (seção 19): o plano completo. Aprovada pelo dono em 14/12/2026**, com o P51, versão 3, as decisões D-PC-83 a D-PC-96 e as rodadas pagas desta frente até US$ 15. A pedido do dono, o plano chega o mais completo possível, só para a pessoa aprovar. Passam a valer:
> - cinco formas de criar as peças, de "Só os originais" a "Tudo pela IA", no lugar dos três níveis da seção 18;
> - a direção do plano (uma história, um enredo, um modelo de postagens ou as dicas coladas de outra ferramenta), com "O que o Liame entendeu";
> - "Pedir alteração" do post e do dia;
> - os Stories só com a função ligada, com a pergunta escrita na imagem.
>
> A seção 19 vale sobre o que a seção 18 dizia dos níveis, do pedido para a IA no plano e dos Stories. As decisões novas são a D-PC-83 a D-PC-96. O protótipo P51 (versão 3) espera a aprovação do dono.

## 1. De onde partimos (código, documentos e dados lidos em 27/11/2026, `origin/main` 6b65be3b)

### 1.1 O que o Liame já tem

| Onde | Já existe | Falta para o pedido |
| --- | --- | --- |
| **Pauta e Agenda** | O Estrategista faz a pauta da semana (um item por dia), a oferta e o plano de 90 dias, com o calendário comercial (§16.5). O Social media transforma o item do dia em post, para amanhã e depois de amanhã, às 19h (Z6, `posts_sugeridos`). A Agenda mostra o que vai ao ar | Um plano para um intervalo escolhido (até um mês), com vários itens por dia, formato, hora, objetivo e a mídia de cada um |
| **Publicar** | Post com foto e Story no Instagram e na Página, na hora marcada e só o que foi aprovado (Z5, Z13); vídeo como Reels (Z10) | **Carrossel** (o Instagram aceita até 20 itens pela API, base §2.2; o Liame só lê) |
| **Vídeo montado** | 4 modelos em Remotion sobre a foto e o vídeo reais da loja (Z15), e os melhores momentos com os cortes do Social media (Z16) | Modelos com as cores da marca (hoje as cores são as do Liame, `packages/video-modelos/src/estilo.ts`); carrossel e capa de Reels montados por código |
| **Fotos e vídeos da marca** | A biblioteca (Fotos, Z4 e Z10): enviar, ver, apagar, com produto e descrição escritos pela pessoa | Etiquetas automáticas, busca, duplicados, qualidade, "quando foi usada" e os trechos bons de cada vídeo |
| **Do seu Instagram** | O que a loja publicou, lido uma vez por dia, com alcance, visualizações, curtidas, comentários, salvos e envios (Z10, parte 5); os números de cada post (Z7); os seguidores por dia, quem seguiu e deixou de seguir, os toques nos botões e a cidade dos seguidores (R4, D-RG-40) | A leitura é dos **50 posts mais novos**; nenhuma análise junta esses números (formato, hora, dia, tema, cor, modelo) |
| **Minha marca** | O dossiê (identidade, voz, produtos, ofertas, provas, o que não pode dizer, concorrentes, região, datas e sazonalidade) | A identidade visual: cores, fontes e modelos que a marca já usa |
| **Datas** | O calendário comercial (tabela `commercial_date`, feriados nacionais e datas do varejo, §16.5) e a seção "datas" do dossiê | Os eventos da cidade e as tendências do dia (o Pulso do Hub DMS tem os dois; seção 6) |
| **Campanhas** | Campanha nova na Meta, inclusive a partir de um Reels já publicado (X5, parte 6), e no Google (Y9); o ritmo da semana (R7); a verba do mês | Campanha a partir de foto e carrossel publicados; a sugestão de qual post impulsionar e de qual produto anunciar |
| **Cardápio e vendas (Regem)** | Os pedidos e os itens de cada pedido (`order_item_fact`), o custo quando o Regem tem, os mais vendidos no dossiê | O ranking de produtos para conteúdo e campanha (vendas, margem, tendência, produto que nunca apareceu no Instagram) |
| **Regem (Mister)** | O Liame lê o Regem pela porta de integração (pedidos, catálogo, clientes) e cria cupom nele | Nada do marketing chega ao Regem: o Mister não sabe o que o Liame planejou, publicou nem o que trouxe |

### 1.2 Os números da Mister Burgers (lidos na nuvem em 27/11/2026, só leitura e só agregados)

- **O que foi lido:** os 50 posts mais novos, de 14/09 a 26/11/2026.
- **Publicações pelo Liame:** só 3, em novembro, nos testes. Quem publica é a própria loja.
- **Biblioteca:** 22 fotos e vídeos em Fotos.

| Formato | Posts | Alcance médio | Alcance mediano | Visualizações médias | Envios por mil alcançados | Salvos por mil alcançados |
| --- | --- | --- | --- | --- | --- | --- |
| Foto | 39 | 814 | 518 | 1.653 | 2,1 | 0,7 |
| Carrossel | 7 | 864 | 636 | 2.333 | 2,5 | 0,6 |
| Reels | 4 | **3.009** | **1.813** | 4.761 | **5,7** | 0,6 |

**O que esses números mostram:**
- **Reels:** o Reels alcança cerca de 3,7 vezes a foto (pela média) e 3,5 vezes (pela mediana), e é enviado de uma pessoa para outra 2,7 vezes mais. Mesmo assim, foram só 4 em 10 semanas, e o último saiu em 16/10.
- **Horário:** 32 dos 50 posts saíram entre 17h e 18h59. Nenhum saiu numa quarta-feira.
- **Frequência:** de 2 a 6 posts por semana.
- **Alcance de novembro:** caiu. As semanas de 16/11 e 23/11 ainda estão contando, porque os números do Instagram atrasam até 48 horas.
- **Nomes dos produtos:** os mais vendidos dos últimos 28 dias aparecem com o nome de cada canal ("TRIO 08", "Numero 07", "Trio 01 + Batata + Refri Lata"). A sugestão de produto tem de juntar pelo produto do Regem (o código do produto), não pelo nome escrito no pedido.

Com 4 Reels, a diferença ainda é um indício, não uma prova. O plano trata assim: o primeiro mês testa mais Reels e mede (seção 7, regra R3).

## 2. O que muda para quem usa

1. **Pedir o plano.** Na Agenda, "Planejar conteúdo". A pessoa escolhe:
   - o intervalo (de uma semana a um mês);
   - o objetivo (força da marca, engajamento, seguidores, divulgar um produto ou "deixar o Liame sugerir");
   - o que destacar, se quiser: um produto do cardápio, uma oferta aprovada ou um evento.

   O Liame sugere quantos posts, carrosséis, Reels e Stories cabem, pela análise e pelo objetivo, e a pessoa ajusta.
2. **O Liame olha o que já existe.** Ele monta o raio-x do Instagram da marca (seção 5) e a biblioteca (seção 6), e olha as datas e as tendências do período (seção 6.3).
3. **O calendário chega em Aprovações.** Cada item tem dia, hora, formato, tema, objetivo, a mídia escolhida da biblioteca, o modelo de montagem e o porquê. Quando falta foto ou vídeo, o item vira "Foto a produzir", com o que fotografar. A pessoa aprova tudo, troca itens ou pede outro plano.
4. **As peças ficam prontas antes.** O Social media escreve o texto e escolhe a mídia; o código monta o vídeo e o carrossel com as cores da marca. Cada semana de peças chega em Aprovações e é aprovada de uma vez, com o código do app (D-PC-3).
   - **Revisto em 02/12/2026 (seção 18):** o plano chega completo, com as peças prontas junto do calendário.
   - Antes do calendário, o material é conferido; o que falta é montado pelo Liame, ajustado ou criado com IA no nível escolhido, ou pedido à loja.
   - A pessoa decide item a item, e uma aprovação com o código agenda tudo o que foi aceito.
5. **Tudo sai sozinho na hora marcada**, pelo trilho que já existe (só o aprovado, uma vez).
6. **O resultado volta.** Cada item é medido contra o objetivo dele. Toda semana, o Liame diz o que funcionou e o que mudar, e propõe o ajuste do resto do plano (seção 7).
7. **As campanhas nascem do plano.** O post que foi bem vira sugestão de impulsionar. O produto, a oferta ou o evento destacado vira uma campanha com objetivo, verba e métrica (seção 8).
8. **O presidente acompanha pelo Mister**, no Regem: o resumo, os resultados e as sugestões (seção 9).

## 3. Como o mercado faz

*(Resumo da pesquisa de 27/11/2026; ferramentas, fontes e datas na base §20.1.)*

Foram olhadas 23 ferramentas:
- de fora: Later, Planoly, Buffer, Hootsuite, Sprout Social, Metricool, Predis.ai, Ocoya, FeedHive, SocialBee, Vista Social, Publer, Canva, Meta Business Suite e Adobe Express;
- do Brasil: mLabs, Etus, Postgrain e Reportei;
- feitas para restaurante: Popmenu, Toast, Owner.com e BentoBox.

**O que o mercado já faz:**

| Recurso | Quem faz | Como |
| --- | --- | --- |
| Plano gerado de uma vez | Predis.ai, SocialBee, Ocoya, Popmenu, Toast | Predis monta a semana inteira e publica; SocialBee vai de categorias para a grade e da grade para os posts; Popmenu monta um mês de posts sobre os pratos, os eventos e as avaliações, e o dono aprova ou edita |
| Melhor horário pela própria conta | Later, Buffer, Hootsuite, Sprout, Metricool, mLabs | Later usa 6 meses de dados e marca no calendário; mLabs cruza o perfil, o pico do segmento e a frequência dos concorrentes |
| Identidade visual tirada da conta | Predis.ai, Canva, Ocoya | Predis tira as cores, as fontes e o logo do site e dos posts antigos; Canva tem o Brand Kit |
| Aprovação | mLabs, Reportei, Sprout, Later, Buffer | mLabs e Reportei aprovam por e-mail, WhatsApp ou link, com histórico; no Sprout, o post que não foi aprovado até a hora é rejeitado e não sai |
| Post vira anúncio | Hootsuite, Vista Social, Meta Business Suite, mLabs, Etus | Hootsuite impulsiona por regra (acima da média de engajamento, com teto de verba); a Meta mostra posts, Stories, Reels e anúncios no mesmo calendário |
| Datas comemorativas | mLabs, Etus, Publer, Toast, Hootsuite | mLabs tem calendário por segmento (arquivo .ics); Toast tem campanhas prontas de feriado |
| Relatório que diz o que mudar | Reportei, Buffer | Reportei escreve a análise com IA; Buffer mostra os formatos e a frequência que funcionam |
| Plano a partir das vendas | **Toast** e **Popmenu** | Toast usa os dados de venda e do cardápio; Popmenu usa os pratos mais populares |
| Plano a partir de um objetivo | Quase ninguém | O mais perto é o Hootsuite, que calcula o horário "pelas suas metas" |

**O que o Liame copia** (e onde entra neste plano):
1. **Plano em etapas:** pilares de conteúdo → grade com dia e hora → peças (SocialBee e Later). Seções 7.1 e 7.2.
2. **Melhor horário da própria conta, com o período de dados à mostra e marcado no calendário** (Later), **cruzado com o pico do segmento** (mLabs). No delivery, o pico do segmento é a hora em que a loja vende. Seção 5.1.
3. **O que a IA agenda passa pela mesma aprovação do post feito à mão** (mLabs; "a IA nunca publica por você", Hootsuite). Já é o trilho do Liame.
4. **Aprovação que vence:** sem aprovação até a hora, o post não sai (Sprout). Também já é a regra do Liame.
5. **Um mês de posts a partir dos pratos, dos eventos e das avaliações; o dono só aprova ou edita** (Popmenu). É a PC5.
6. **O plano usa as vendas do caixa** (Toast). Seção 6.2, e o Liame vai além: soma a margem e o "nunca apareceu".
7. **Reciclar o que funcionou, mostrando no calendário onde a repetição cai** (Publer), e **apontar o post que devia ter ido bem e não foi** (FeedHive). Seções 6.1 e 7.5.
8. **Impulsionar por regra, acima da média da conta, com teto de verba** (Hootsuite), **conferindo pela API se o post pode virar anúncio antes de mostrar o botão** (a Meta tem a consulta para isso; base §20.2). Seção 8.
9. **Posts, Stories, Reels e anúncios no mesmo calendário** (Meta Business Suite). Agenda do P47.
10. **Identidade tirada dos posts antigos** (Predis), usada só nos modelos sobre a mídia real. Seção 5.4.
11. **Relatório com a recomendação prática do que mudar** (Reportei). Seções 7.5 e 9.
12. **O custo de IA visível, e refazer os pilares sem custo** (Later). Seção 14.
13. **A prévia de como o feed vai ficar** (Planoly e Adobe Express). P47.

**O que o Liame não copia:**
- **Imagem gerada por IA** (Predis, Ocoya, Reportei Flux, Publer): bate com a D-A6-82, e prato "inventado" engana o cliente.
- **Horário de estudo de mercado no lugar do dado da conta** (o Metricool usa quando falta dado): no delivery, pesa a hora do pedido.
- **Piloto automático sem aprovação** (Predis publica sozinho; Popmenu "manda sem o dono escrever ou agendar").
- **Música de fora no vídeo montado:** a música só entra no Reels pela API de áudio da Meta, depois de conferir o que uma conta comercial pode usar (seção 4.1 e D-PC-16).

**Onde o Liame é diferente:** nenhuma das ferramentas olhadas junta, no mesmo plano, a análise da conta, o objetivo, a mídia real da loja e o pedido confirmado no caixa. Toast e Popmenu chegam perto nas vendas, mas sem a análise da conta e sem o resultado de cada post no caixa.

## 4. O que o Instagram permite e o que ele valoriza

*(Resumo da documentação oficial e dos estudos de mercado de 2025–2026; fontes na base §20.2 e §20.3.)*

### 4.1 O que a API publica (Graph API v27.0, de 04/11/2026; o Liame está na v26.0)

| Formato | Pela API | Limites e cuidados |
| --- | --- | --- |
| **Foto** | Sim | Só JPEG, até 8 MB, proporção de 4:5 a 1,91:1; texto alternativo (`alt_text`) de até 1.000 caracteres |
| **Carrossel** | Sim | **Até 20 itens**, fotos e vídeos misturados; todos são cortados na proporção do primeiro; os itens não têm números próprios, só o carrossel inteiro |
| **Reels** | Sim | De 3 s a 15 min (até 3 min pode ser recomendado a quem não segue); capa por imagem própria ou pelo ponto do vídeo; `share_to_feed` decide se vai também à grade |
| **Story** | Sim | Foto, ou vídeo de 3 a 60 s. **Figurinhas não saem pela API** (link, enquete, local) |
| **Colaboração** | Sim | Até 3 contas convidadas (`collaborators`), em foto, Reels e carrossel; não em Story |
| **Trial Reels** | Sim | O Reels vai primeiro só para quem não segue e fica fora da grade; com `SS_PERFORMANCE`, passa a valer para todos se for bem |
| **Música** | **Só no Reels**, desde 01/06/2026 | A API de áudio busca as músicas e, sem termo de busca, devolve **as faixas em alta**; vai no Reels pelo `audio_configuration`, só pelo login do Facebook (o do Liame); não tem prévia, e a escolha "pode variar do app" |
| **Agendamento** | **Não existe** | O sistema guarda o post e publica na hora (o Liame já faz assim) |
| **Quantos por dia** | — | A Meta escreve 100 publicações a cada 24 horas no guia e 50 na referência do mesmo recurso: o Liame lê a cota real (`content_publishing_limit`) antes de montar o calendário e trabalha com folga |
| **Legenda** | — | Até 2.200 caracteres; o Instagram limita a **5 hashtags** por post desde dezembro de 2025 (a API ainda documenta 30: o Liame usa até 5) |

### 4.2 O que a API lê

- **De cada post:** visualizações, alcance, curtidas, comentários, salvos, envios, interações e reposts. No feed, também seguidores ganhos e visitas ao perfil. No Reels, também o tempo médio assistido, o tempo total e a **taxa de quem pulou** (`reels_skip_rate`).
- **Do Story:** navegação, respostas e cliques no link. O número do Story **só pode ser lido nas 24 horas** em que ele fica no ar: o Liame lê antes de sumir (há um aviso da Meta para isso). Story com menos de 5 pessoas não tem número.
- **Atraso e guarda:** os números atrasam até 48 horas e ficam guardados por 2 anos. A leitura vai até as 10 mil publicações mais novas.
- **Métricas que saíram (o Liame não usa):** `impressions`, `plays` e `video_views`.
- **Da conta:** alcance, visualizações, contas engajadas, seguidores ganhos e perdidos, toques nos botões e a audiência por cidade, idade e gênero (com 100 seguidores ou mais; o Liame já lê parte disso, D-RG-40). As **horas em que os seguidores estão no Instagram** (`online_followers`, últimos 30 dias) aparecem nas limitações da documentação, mas não estão confirmadas na tabela de hoje: o raio-x usa se vier, e usa o resultado dos posts por hora se não vier.
- **O que não existe:** o Explorar, as hashtags em alta e as tendências. A busca por hashtag existe, mas só 30 hashtags diferentes a cada 7 dias, e pede um acesso à parte.

### 4.3 O que o algoritmo valoriza (pela própria Meta)

- **Cada lugar do app tem o seu ranking.** No Feed, pesam a relação com quem posta, o tempo no post, passar o carrossel inteiro e enviar por mensagem. No Story, a proximidade e quem toca, responde ou pula. No Reels, o áudio, a imagem, assistir até o fim e reenviar. No Explorar, a popularidade.
- **Os três sinais principais**, segundo o chefe do Instagram (janeiro de 2025): tempo assistido, curtidas e envios. As curtidas pesam mais para quem já segue; os envios, para quem não segue. A recomendação dele é medir os envios e as curtidas **por alcance**, como o raio-x faz.
- **Originalidade:** Reels com marca d'água de outro app, baixa resolução, sem som, com bordas ou já postado perdem distribuição. Desde 30/04/2026, a regra vale também para foto e carrossel repostados sem transformação. O vídeo montado pelo Liame sobre a mídia da loja é original; o repost de outra conta, não.
- **Frequência:** a Meta pede constância, sem número oficial.

### 4.4 O que os estudos de mercado mostram (2025–2026)

Cada estudo mede de um jeito; os números servem de ponto de partida, e a conta de cada loja corrige.
- **Formatos:**
  - o Reels é o que mais alcança (Buffer: 2,25 vezes a imagem);
  - o carrossel é o que mais engaja e mais é salvo (Socialinsider: 0,55% contra 0,52% do Reels e 0,37% da imagem; Metricool: 9 vezes os salvos da imagem);
  - a imagem única está caindo em todos os estudos;
  - no Brasil, o carrossel às vezes passa o Reels em alcance (HypeAuditor e Metricool, setembro de 2026).
- **Frequência:** de 3 a 5 posts de feed por semana é o ponto de equilíbrio (Buffer, 2,1 milhões de posts), mais os Stories do dia. O ramo de comida e bebida posta cerca de 5 por semana e engaja mais que a média (Dash Social, 1º semestre de 2026).
- **Horário:** os estudos não concordam. Para comida, aparecem 11h–13h nos dias úteis (Sprout) e quarta 11h–15h (Hootsuite). No Brasil, o pico no Instagram é das 18h às 22h, todos os dias (Comscore). O certo é o da própria conta (seção 5).

### 4.5 O que muda no plano por causa disso

1. **O mix padrão** (quando a conta ainda não tem dado):
   - Reels para alcançar quem não segue;
   - carrossel para engajar e ser salvo;
   - Stories para quem já segue;
   - foto única só como complemento;
   - de 3 a 5 posts de feed por semana, mais Stories.
2. **O Story não leva link automático:** a figurinha não sai pela API. Quando o objetivo é venda, o Story chama para o link do perfil e para o cupom. O Story com a figurinha de link vai como pacote pronto (Z8), para a pessoa pôr no app.
3. **Música no Reels:** pela API de áudio, com as faixas em alta como uma das fontes de tendência (seção 6.3). Antes do código, conferir quais músicas uma conta comercial pode usar (D-PC-16).
4. **Trial Reels** entra como a forma de testar uma ideia com quem não segue sem mexer na grade, bom para o objetivo de seguidores.
5. **Colaboração** com até 3 contas (fornecedor, parceiro, evento) entra como item possível do plano.
6. **A medida** é por alcance (envios, salvos e curtidas por alcançado) e, no Reels, também o tempo assistido e a taxa de quem pulou. O Story é lido antes de 24 horas.
7. **O código barra** o que perde distribuição: repost de outra conta, marca d'água de outro app e vídeo em baixa resolução.
8. **Até 5 hashtags** e o texto alternativo em toda foto.

## 5. O raio-x do Instagram da marca

O raio-x é o ponto de partida de todo plano. Primeiro o código, depois a IA só no que o código não resolve, como nos outros raio-x do Liame.

### 5.1 O que o código calcula (sem IA, sem custo)

- **Formatos:** quantos posts de cada formato, e o alcance, as visualizações, os envios, os salvos e os comentários de cada um, por mil alcançados. Mostra a média e a mediana: um post que estoura não pode decidir sozinho.
- **Quando:** os dias e as faixas de hora em que a loja posta e o resultado de cada faixa, os dias sem post e o espaço entre os posts. Junta com as horas em que a loja vende (`DemandaDaLoja`, D-RG-107) e, se a API devolver, com as horas em que os seguidores estão no Instagram (§20.2).
- **O que funcionou:** os 5 posts que mais trouxeram envios e salvos por alcance, os 5 que menos trouxeram e os que trouxeram pedidos pelo link (Z7).
- **Tendência:** as últimas 4 semanas contra as 4 anteriores, com o aviso dos números que ainda estão contando (até 48 horas).
- **Legenda:** o tamanho, as chamadas para ação, as perguntas, as hashtags e as menções a produto que se repetem.
- **Mais do que 50 posts:** a leitura passa a ir até 12 meses ou 300 posts, o que vier primeiro (D-PC-6). A primeira leitura é feita uma vez; depois, só os novos e os números dos últimos 30 dias.

### 5.2 O que o código lê das imagens (bibliotecas abertas, em CPU, sem custo de IA)

- **Paleta de cores:** as cores que dominam as fotos e as capas, agrupadas na marca inteira (as 5 ou 6 que mais se repetem).
- **Modelos repetidos:** posts muito parecidos entre si (a mesma moldura, a mesma faixa de preço), achados pela impressão digital da imagem (hash perceptual) e pelo texto escrito na arte (leitura de texto, OCR).
- **Texto na arte:** quanto da imagem é texto e se há preço escrito.

As bibliotecas estão na seção 12.

### 5.3 O que a IA olha (desligado por padrão, com o preço ao lado)

A IA olha as miniaturas dos 30 posts que contam a história da conta: os melhores, os piores e um de cada modelo. Ela descreve:
- o estilo das fotos (luz, enquadramento, close do produto, pessoas, ambiente);
- os temas que se repetem (bastidor, produto, promoção, cliente, data);
- o tom das legendas;
- o que parece ser o "jeito da marca".

Ela não inventa número: os números do raio-x vêm do código e vão escritos para ela.

### 5.4 O que sai do raio-x

- **O cartão "Raio-x do Instagram"**, em Minha marca, com cada número, a fonte e a data.
- **Uma identidade visual proposta:** as cores (com o código de cada uma), os modelos que a marca já usa e as observações de estilo. A pessoa confirma ou corrige, e o que for confirmado entra no dossiê e nos modelos de vídeo e de carrossel.
- **O ponto de partida do plano:** o mix de formatos, as horas, a frequência e os temas que funcionaram.

## 6. A base do material: biblioteca, datas e tendências

### 6.1 A biblioteca da marca (Fotos, ampliada)

- **Etiquetas automáticas** ao subir a foto ou o vídeo: o produto (ligado ao produto do cardápio do Regem quando der), a cena (produto, ambiente, equipe, cliente, bastidor), se há pessoas, se há texto escrito, a orientação e se serve a 9:16, 4:5 e 1:1 sem cortar o principal.
- **Busca por texto** ("batata com cheddar de perto", "fachada à noite").
- **Duplicados e quase duplicados** avisados, para não repetir a mesma foto em semanas seguidas.
- **Qualidade:** foto escura, tremida ou pequena demais é avisada antes de virar post.
- **Uso:** onde e quando cada foto saiu, e o resultado de cada vez. A foto que foi bem pode voltar depois de um tempo; a que foi mal fica de lado.
- **Trechos de vídeo:** o vídeo longo vira trechos marcados pela troca de cena; o Social media escolhe os melhores (a Z16 já faz para um vídeo de cada vez).
- **Trazer do Instagram:** os posts da própria conta podem entrar na biblioteca, com a origem marcada. O vídeo com música licenciada do Instagram não vem (a API não entrega o arquivo).
- **"Foto a produzir":** quando o plano precisa de algo que a biblioteca não tem, vira uma lista de fotos e vídeos a fazer, com o que mostrar, o formato e o prazo.

### 6.2 Os produtos do cardápio

O ranking que o plano e as campanhas usam, sempre pelo produto do Regem (o código do produto), nunca pelo nome escrito no pedido:
- **Vendas:** quantidade e receita dos últimos 28 dias.
- **Margem:** quando o Regem tem o custo (escopo `custos.ler`).
- **Tendência:** subindo ou caindo contra os 28 dias anteriores.
- **"Vende bem e nunca apareceu":** produto que está entre os mais vendidos e não foi citado na legenda de nenhum post nem etiquetado numa foto que saiu em post (D-PC-35; até a biblioteca ter as etiquetas, conta só a legenda). A foto que só está em Fotos é material, não aparição.
- **"Margem boa, pouca venda":** candidato a destaque ou promoção.

### 6.3 Datas e tendências

| Fonte | O que traz | Custo | Já existe? |
| --- | --- | --- | --- |
| Calendário comercial do Liame | Feriados nacionais e datas do varejo | Nenhum | Sim (§16.5) |
| Dossiê, "Datas e sazonalidade" | As datas da própria marca (aniversário da loja, festas do bairro) | Nenhum | Sim |
| **Pulso** (Hub DMS) | Os eventos da cidade, de fontes públicas: os feriados e os pontos facultativos do estado e da cidade, os jogos, as estreias e o dinheiro no bolso, com as notícias e tendências do ramo | Nenhum para o Liame (o Pulso já roda) | **Sim, desde a PC4, parte 2** (D-PC-50); falta ligar |
| Datas de nicho do food service | Dia do Hambúrguer, Dia da Pizza e afins, com a fonte de cada uma | Nenhum | **Pelo Pulso** (D-PC-50): as 11 datas que aparecem em mais de um calendário do setor, com a curadoria da DMS (base §20.4) |
| Tendências de busca | O que está em alta no Brasil e no estado | Nenhum (§20.4) | **Pelo "Em alta" do Pulso** (D-PC-50): só assunto com manchete de portal brasileiro; o termo do Google nunca sai cru |
| Áudio em alta do Instagram | As faixas em alta da API de áudio (só para Reels, pelo login do Facebook; seção 4.1) | Nenhum | Não |
| Tendências do Explorar, do Instagram e do TikTok | — | — | **Não há API** (§20.2): o Liame não promete e não raspa |

As datas sempre vêm de uma tabela ou de uma fonte com data, nunca da memória do modelo (a mesma regra do calendário comercial).

## 7. O plano em si

### 7.1 Quem faz o quê na equipe

- **Estrategista:** monta o calendário a partir do raio-x, do objetivo, da biblioteca, das datas, das tendências, do ranking de produtos e das campanhas no ar.
- **Social media:** escreve cada peça (o texto de cada canal, a escolha da mídia, o modelo de montagem, a capa do Reels).
- **Compliance:** confere as regras de sempre (marca, comida e bebida, o que não pode dizer).
- **Código:** confere os limites antes de qualquer item chegar à pessoa. A IA propõe; o código decide o que pode.
- **Analista:** explica os resultados.
- **Gestor de tráfego:** recebe as sugestões de campanha.

### 7.2 Cada item do calendário

O item traz:
- o dia e a hora no fuso da loja;
- o formato (foto, carrossel, Reels, Story);
- o pilar de conteúdo (produto, bastidor, prova, oferta, data, comunidade);
- o objetivo do item e a métrica que vai medi-lo;
- a mídia da biblioteca (ou "Foto a produzir");
- o modelo de montagem;
- a ideia do texto e a chamada para ação;
- o link rastreado do cardápio, quando houver;
- o produto, a oferta, a data ou a tendência ligados;
- o porquê, com o número que sustenta.

### 7.3 As regras que o código confere

- **R1 · Hora:** o post sai entre 8h e 22h (a regra que já existe) e, de preferência, perto das horas em que os seguidores estão no Instagram e antes das horas em que a loja vende.
- **R2 · Limites:** a cota de publicações lida na API antes de montar o calendário (a Meta escreve 100 e 50 a cada 24 horas, §20.2; na prática, o Liame fica muito abaixo). Um teto por dia que a pessoa ajusta, o espaço mínimo entre dois posts do feed e até 5 hashtags por post.
- **R3 · Mix pelo objetivo:** o objetivo decide a proporção de formatos (tabela abaixo), e o raio-x corrige pelo que funciona na conta. Um formato sem dado suficiente (menos de 5 posts) entra como teste, e o plano diz isso.
- **R4 · Repetição:** a mesma foto não volta em menos de 21 dias, nem a mesma ideia na mesma semana.
- **R5 · Mídia que serve** (revista em 02/12/2026, §18): todo item tem mídia que serve ao formato. Ela pode ser da marca, montada pelo Liame, ou ajustada ou criada no nível de IA escolhido, sempre dentro dos limites L1 a L6. Sem isso, o item vira pedido de material. *Antes: "Mídia real: … Nada é gerado por IA (D-A6-82)".*
- **R8 · Mídia do formato** (nova em 02/12/2026, §18.5): o calendário confere o tipo da mídia pelo formato. O Reels com fotos só vale como montagem (o vídeo com fotos, Z15); com uma foto só, vira pedido de material.
- **R6 · Datas:** só as datas das fontes da seção 6.3, com a fonte.
- **R7 · Produto:** o produto citado existe no cardápio e está à venda (o Regem diz se está pausado).

| Objetivo | O que pesa mais | Medido por |
| --- | --- | --- |
| **Força da marca** | Reels com o jeito da casa, carrossel de história, bastidor | Alcance, visualizações, quem viu pela primeira vez, buscas pela marca |
| **Engajamento** | Carrossel, pergunta no texto, Stories | Envios, salvos e comentários por mil alcançados |
| **Seguidores** | Reels originais, colaborações, conteúdo que se compartilha | Seguidores ganhos e visitas ao perfil |
| **Divulgar um produto** | O produto em Reels, carrossel e Stories (o Story chama para o link do perfil e o cupom, seção 4.5), depois campanha | Pedidos e receita pelo link e pelo cupom, no caixa do Regem |

### 7.4 A aprovação e a publicação

O calendário vai a Aprovações como um pedido só. As peças vão por semana, num lote aprovado com um código (D-PC-3). A pessoa pode tirar ou trocar qualquer item antes de aprovar.

O que foi aprovado sai pelo trilho de hoje:
- na hora marcada, uma vez só;
- se a pessoa mexer no post depois de aprovado, a aprovação cai;
- se ninguém aprovar a tempo, o item fica parado e avisa; nada sai sem aprovação.

### 7.5 Medir e ajustar

Cada item é medido 48 horas e 7 dias depois, contra a métrica do objetivo dele e contra a média da conta (do raio-x).

Toda semana, o Liame:
- diz o que funcionou e o que não funcionou, sempre com o número;
- aplica as regras do "o que mudar". Exemplos: o formato que ficou abaixo da média da conta por 3 semanas perde espaço; a hora que rendeu mais ganha espaço; o tema que foi bem volta com outra foto;
- propõe o ajuste do resto do plano, que vai a Aprovações como um pedido novo. O que já foi aprovado só muda com outra aprovação.

### 7.6 Como o calendário é montado: semana a semana (correção de 02/12/2026; migration 0189)

**Por quê.** Em 02/12/2026, a Mister Burgers pediu um plano de 04/12 a 31/12 (28 dias, objetivo engajamento, 40 peças: 4 fotos, 8 Reels, 8 carrosséis e 20 Stories). As quatro tentativas do Estrategista escreveram exatamente os 8.000 tokens do limite de saída da rota (migration 0182), em cerca de 55 segundos e US$ 0,11 cada, e a resposta veio cortada: o JSON não fechava, o registro dizia `resposta_invalida`, e cada tentativa repetia o mesmo pedido. O plano mede perto de 200 a 230 tokens por item, e um plano de 31 dias pode pedir mais de 100 itens: uma resposta só não cabe, nem com o limite maior (a latência também cresce).

**Como.**
- **As partes.** O calendário é montado por partes, uma por semana do período (de segunda a domingo, cortadas no começo e no fim, a mesma conta das peças da semana). O mix do plano é repartido pelo código entre as semanas, pelas vagas de cada uma (a régua da R2: o teto do dia menos o que já está agendado): os posts do feed pelas vagas no feed, os Stories pelas vagas de Stories, pelo maior resto, e os formatos do feed numa fila que os espalha por igual. A soma das partes é exatamente o mix pedido, e nenhuma semana recebe mais do que as vagas dela quando o pedido cabe no período. A semana sem nada pedido não vira pedido. O plano de uma semana (ou menos) é uma parte só, como antes.
- **O pedido de cada parte.** O mesmo prompt (`estrategista.conteudo` v3) e o mesmo contexto, montado pela mesma função, só com o período e o mix da parte. O que as partes de antes puseram entra como "já agendado" (o mesmo caminho do que já está agendado na conta) e prende as fotos delas pela R4 (a mesma foto, ou a quase igual, não volta em menos de 21 dias entre semanas).
- **A conferência.** Cada parte passa pela conferência de sempre (o formato, R1 a R7, o Compliance, os números e os 75% do que ela pediu). Com todas prontas, o calendário inteiro passa de novo pelas regras que cruzam as semanas (R1 a R7 com o mix inteiro, o teto de cada dia e a mesma foto entre semanas), pelo Compliance, pela foto que saiu de Fotos entre uma volta e outra e pelos 75% do plano. Os números de cada item ficam conferidos na parte dele, contra o contexto que o Estrategista leu. O Reels de teste fica no máximo um por semana, e o prazo da "Foto a produzir" é recalculado no dia em que o calendário fica pronto. Se o calendário inteiro não passa, as partes se refazem na próxima tentativa.
- **O resumo.** A tela mostra um parágrafo só ("O que o Estrategista propõe"), com até 600 caracteres. Com uma parte, o resumo é o dela, como antes. Com mais, o código junta o resumo de cada parte com o período dela ("De 07/12 a 13/12: …"), na ordem, enquanto cabe, e fecha com "O resto está no calendário, semana a semana." quando não cabe tudo. O resumo de uma parte só (o da primeira semana) diria "Cinco peças na semana" num plano de quatro semanas.
- **Durável.** Cada parte fica gravada em `content_plan_part` antes da próxima, com os itens, o resumo, o custo e a chamada. O worker que cai no meio, ou a tentativa seguinte depois de uma recusa, continua da parte que falta: a parte pronta não volta ao modelo nem ao custo. As partes são repartidas na primeira volta e ficam as mesmas até o plano sair de `montando`.
- **A resposta cortada.** O gateway distingue a resposta cortada pelo limite de saída (o motivo de parada do fornecedor, `length`) da resposta fora do formato: o uso grava `resposta_cortada`, e o erro vai marcado (para quem não olha a marca, continua o `indisponivel` de sempre). A parte cortada não se repete igual: vira as duas metades da semana, uma vez. A semana que pede mais de 28 itens já nasce nas duas metades, sem esperar o corte (28 itens dão perto de 6.500 tokens). A metade que também volta cortada encerra o plano, com a mensagem: "Uma semana do plano tem posts demais para o Estrategista montar de uma vez, mesmo dividida em duas partes. Peça o plano de novo com menos posts em "Quantos de cada formato, por semana" ou com um número menor em "O teto por dia"."
- **O custo.** O teto de custo da rota continua por chamada, e o limite de saída também (não mudam: são da distribuição). Cada chamada, a pronta, a recusada e a cortada, soma o custo dela ao plano (`ai_cost_usd_micros`) na hora, uma vez só. O teto da empresa (`ai_budget`, ou a franquia, ou o padrão de US$ 2 por dia) é conferido pelo gateway antes de cada chamada, com o que já foi gasto: as partes contam. Barrado no meio, o plano espera sem contar tentativa e continua da parte que falta. As chamadas também contam no limite por pessoa (30 por hora, de quem pediu).
- **A mensagem quando falha.** A quinta tentativa recusada pelas regras mantém a frase de antes ("…um calendário que passe nas regras do Liame. Peça o plano de novo, com outro mix ou outro período."). A que ficou sem resposta do serviço de IA (ou caiu por uma falha nossa) diz: "O Estrategista ficou sem resposta nas tentativas, por uma falha passageira. Peça o plano de novo daqui a algumas horas; o mesmo pedido pode ser usado."

**Quanto custa (estimativa, Sonnet 5.5 nos Estados Unidos: US$ 2,20 por milhão de tokens de entrada e US$ 11 por milhão de saída, com os 10% da região).** Pelas medidas de 02/12/2026 (perto de 9,3 mil tokens de entrada por chamada e 200 de saída por item): o plano de 28 dias com 40 peças, em 5 partes, fica perto de US$ 0,19 (US$ 0,03 a 0,05 por chamada, cada uma com 4 a 10 itens, perto de 2 mil tokens de saída no máximo), contra os US$ 0,43 das quatro tentativas cortadas, que não entregaram nada. O plano de 31 dias com o teto padrão inteiro (1 post do feed e 3 Stories por dia, 124 itens) fica perto de US$ 0,40.

## 8. As campanhas que nascem do plano

- **Impulsionar o que foi bem.** O post orgânico que ficou entre os 20% melhores da conta (envios e salvos por alcance) ou que trouxe pedidos vira sugestão de campanha a partir do próprio post. A X5, parte 6, já faz isso com o Reels; o plano estende à foto e ao carrossel. A sugestão traz o objetivo, a verba, o raio e o tempo, e vai a Aprovações como qualquer campanha nova.
- **Campanha de produto, de promoção ou de evento.** Quando o plano destaca um produto, uma oferta ou um evento, ele propõe junto o conteúdo orgânico e a campanha, com o objetivo, a verba (dentro da verba do mês), a métrica e o cupom exclusivo quando der. Exemplo: 2 Reels, 1 carrossel e os Stories do produto, mais uma campanha de 5 dias com o melhor deles.
- **Sugestão pelo cardápio.** O ranking da seção 6.2 indica qual produto anunciar e por quê: o que vende bem e nunca apareceu, o que tem margem boa e pouca venda, o que está subindo.
- **Objetivo da campanha:** os objetivos que a X5 e a R6 já têm (pedidos, conversas, reconhecimento e seguidores), com as métricas do caixa do Regem.
- **Ritmo da semana:** a campanha nascida do plano entra no ritmo (R7) como as outras.

Nada disso cria campanha sozinho: tudo vai a Aprovações, e vale o teto de verba (D-A7-11).

## 9. O que o Mister do Regem recebe e apresenta ao presidente

### 9.1 Para que serve

O presidente da loja não precisa abrir o Liame para saber como vai o marketing. O Mister responde quando ele pergunta ("como foram os posts da semana?", "o que eu mudo no plano?"), manda o resumo da semana e avisa quando algo pede atenção. O Mister é IA (regra do dono de 25/11): recebe os dados e as sugestões com o motivo de cada uma e conversa com eles, sem frase pronta.

### 9.2 A lista dos dados

| Bloco | O que vai | Para quê |
| --- | --- | --- |
| **A · O plano em andamento** | O intervalo, o objetivo, o que estava planejado e o que saiu (por formato), o que atrasou ou falhou, o que espera aprovação (com o prazo) e os próximos 7 dias da Agenda | Saber se o plano está sendo cumprido |
| **B · O desempenho do conteúdo** | Alcance, visualizações, envios, salvos, comentários, seguidores ganhos e visitas ao perfil, por formato; os 3 melhores e os 3 piores posts (com o link); a semana contra a anterior e contra a média de 4 semanas | Saber o que funciona |
| **C · O que virou venda** | Pedidos e receita pelo link dos posts e dos Stories, os cupons do plano usados, e as vendas do produto destacado antes e durante | Ligar o post ao caixa |
| **D · As campanhas** | Verba gasta e planejada, pedidos confirmados, receita, custo por pedido e retorno no caixa, as campanhas que nasceram de posts e a situação do ritmo da semana | Saber se o dinheiro voltou |
| **E · O objetivo** | A meta e o realizado (por exemplo, seguidores: meta +150, realizado +90), e a situação: no caminho, abaixo ou acima | Saber se o plano cumpre o que prometeu |
| **F · O material** | Fotos e vídeos novos, os itens parados por falta de mídia e a lista "Foto a produzir" | Saber o que a loja precisa fazer |
| **G · O que vem aí** | As datas, os eventos da cidade e as tendências dos próximos 14 dias, com a sugestão do que fazer em cada um | Antecipar |
| **H · As sugestões** | Continuar, ajustar ou mudar, cada uma com o número que a sustenta. Exemplos: "o Reels alcança 3,7 vezes a foto e não sai Reels há 6 semanas: trocar 2 fotos por 2 Reels"; "o TRIO 08 é o mais vendido e nunca apareceu no Instagram"; "o post do dia 20 foi o melhor do mês: impulsionar com R$ 30 por 5 dias" | Decidir |
| **I · Os avisos** | Conta do Instagram ou da Meta desconectada, publicação que falhou, aprovação vencendo, plano acabando sem o próximo | Agir rápido |

**O que nunca vai:** dado de cliente (nome, telefone), texto de comentário ou de Direct, segredo ou token. Só números agregados, os links dos posts da própria marca e as sugestões.

### 9.3 Como chega

- **O Liame calcula e envia.** Os números saem do código (nunca da IA) e as sugestões, das regras da seção 7.5. O Liame monta o resumo da semana (toda segunda de manhã), uma atualização diária pequena e os avisos na hora. O envio vai ao Regem pela porta de integração, com um escopo novo de escrita, `marketing.resumo.enviar`, que o dono da loja autoriza na ligação, como os outros.
- **O Regem guarda.** O resumo fica numa tabela só da nuvem (`marketing_resumo`, com `tenant_id` e a loja; classificada no sync como só nuvem, V21 do Regem). O Mister lê dali e não chama o Liame no meio da conversa.
- **O Mister usa:**
  - uma ferramenta de leitura nova ("o marketing da loja");
  - um bloco no resumo da semana;
  - os avisos do bloco I pelos destinos que o presidente já escolheu (o "para onde vai" de cada aviso).
- **Quem vê:** o presidente. O gerente, só se o presidente liberar, e sem os blocos de dinheiro (C e D), seguindo a matriz do Regem (D-PC-13).
- **Agir:** o Mister não aprova nada no Liame, porque a aprovação do Liame pede o código do app do Liame. Ele manda o link da tela certa. Numa segunda fase, a decisão do presidente na conversa ("troca 2 fotos por Reels") vira um pedido no Liame, que segue para Aprovações (D-PC-14).

## 10. Decisões do dono (aprovadas em 28/11/2026, todas como recomendadas)

| Decisão | Pergunta | Recomendação |
| --- | --- | --- |
| **D-PC-1** | Onde fica o recurso? | Na **Agenda**, com o botão "Planejar conteúdo"; o raio-x em Minha marca; a biblioteca continua em Fotos. Sem item novo no menu |
| **D-PC-2** | Quem monta? | O **Estrategista** faz o calendário; o **Social media** faz as peças; o código confere. É a divisão que já existe na pauta |
| **D-PC-3** | Como se aprova? | O **calendário uma vez** e as **peças por semana, num lote**, com um código só. A pessoa pode tirar ou trocar item antes. Cada peça continua com o "só sai o aprovado" |
| **D-PC-4** | Qual o intervalo máximo? | **Até 31 dias.** As peças ficam prontas até 5 dias antes de cada semana, para dar tempo de aprovar e de fotografar o que falta |
| **D-PC-5** | Quais formatos entram? | Foto, **carrossel (novo no trilho)**, Reels e Story, no Instagram e na Página. Threads e o Perfil no Google entram como cópia do post, se a pessoa marcar |
| **D-PC-6** | Até onde vai a leitura do Instagram? | **12 meses ou 300 posts**, o que vier primeiro, na primeira vez; depois, só os novos e os números dos últimos 30 dias |
| **D-PC-7** | A análise das imagens é por código ou por IA? | **Código primeiro** (cores, modelos repetidos e texto na arte, por bibliotecas abertas em CPU, sem custo). A **IA só nas 30 miniaturas** que contam a história, **desligada por padrão e com o preço ao lado** (regra do custo mínimo) |
| **D-PC-8** | As etiquetas da biblioteca: modelo aberto no servidor ou a IA da Anthropic? | **O modelo aberto SigLIP2 no worker** (Apache-2.0, em CPU, sem custo por foto), medido na VPS antes; as etiquetas como texto e o `pgvector` só se a busca livre provar valor (seção 12.4). A IA da Anthropic, só nas 30 miniaturas do raio-x e nos casos de dúvida |
| **D-PC-9** | Trazer os posts antigos do Instagram para a biblioteca? | **Sim**, só os da própria conta, com a origem marcada; o vídeo com música licenciada não vem |
| **D-PC-10** | De onde vêm as tendências? | **Pulso** (eventos e notícias do ramo) e as **tendências de busca abertas** (seção 6.3). Nada de raspar o Instagram ou o TikTok, que as regras deles proíbem |
| **D-PC-11** | As cores da marca entram nos modelos de vídeo e de carrossel? | **Sim**, depois de a pessoa confirmar a identidade proposta pelo raio-x; até lá, as cores de hoje |
| **D-PC-12** | Como o resumo chega ao Mister? | **O Liame envia** ao Regem pelo escopo novo `marketing.resumo.enviar`; o Regem guarda e o Mister lê do próprio banco. A alternativa, o Regem consultar o Liame na hora da conversa, deixa o Mister lento e dependente do Liame no ar |
| **D-PC-13** | Quem vê o marketing no Regem? | O **presidente**. O gerente, só se o presidente liberar, e sem os blocos de dinheiro |
| **D-PC-14** | O Mister pode pedir mudança no plano? | **Numa segunda fase:** a fala do presidente vira um pedido no Liame, que vai a Aprovações como qualquer outro. Na primeira fase, o Mister mostra e manda o link |
| **D-PC-15** | Quem define a meta do objetivo? | O **código propõe** pela média das últimas 4 semanas da conta (por exemplo, +20% de envios) e a pessoa ajusta |
| **D-PC-16** | E a música e o áudio em alta? | **Pela API de áudio no Reels** (desde 01/06/2026), com as faixas em alta como fonte de tendência, **depois de conferir** quais músicas uma conta comercial pode usar e o que acontece com a música que sai do catálogo. Até lá, e em foto, carrossel e Story, o Reels com música vai como pacote pronto (Z8) |
| **D-PC-17** | Trial Reels e colaboração entram? | **Sim, como itens possíveis do plano:** o Trial Reels para testar ideias com quem não segue (objetivo de seguidores) e a colaboração com até 3 contas (fornecedor, parceiro, evento), sempre com aprovação |
| **D-PC-18** | As datas de feriado estadual e municipal: a biblioteca date-holidays (dados CC BY-SA 4.0, que pedem atribuição) ou uma tabela própria? | **Tabela própria**, com a fonte de cada data (a regra do §16.5), e a BrasilAPI para conferir os nacionais. A date-holidays só depois de conferir com o advogado o que a CC BY-SA pede de quem mostra os dados a clientes |

**Decisões do código (PC4, parte 2; 28/11/2026).** Seguidas como recomendadas: o dono mandou seguir as recomendações.

| Decisão | Pergunta | Recomendação |
| --- | --- | --- |
| **D-PC-50** | De onde vêm as datas de nicho, os feriados do estado e da cidade e as tendências? | **Do Pulso.** Ele já lê as fontes públicas brasileiras, confere os dias de comida em mais de um calendário do setor e tem a curadoria de uma pessoa da DMS. O "Em alta" dele só traz assunto com manchete de portal brasileiro. A tabela do Liame fica com os feriados nacionais e as datas do varejo (D-PC-18 segue: o estadual e o municipal chegam do Pulso, cada um com a fonte). Sai a leitura própria do RSS do Google: o termo cru do Google é sinal interno no Pulso e nunca sai (ERR-002 do Pulso). Uma fonte só para os produtos da DMS, sem duas listas para conferir |
| **D-PC-51** | O que o Liame manda ao Pulso? | **Só a lista somada dos municípios** (o código IBGE das lojas no mapa) das empresas com a função `plano_conteudo` ligada, e o ramo. Nada de loja, marca, empresa ou pessoa; sem temas por ora. A rotina manda na subida e a cada 6 horas (o `PUT` substitui a lista). A leitura das datas é na hora, com a memória de uma hora por município e período |

**Decisões dos protótipos (aprovadas pelo dono em 28/11/2026, "aprovados", todas como recomendadas).** O texto inteiro de cada uma fica no painel do pé de cada protótipo.

| Decisão | Pergunta | Recomendação aprovada |
| --- | --- | --- |
| **D-PC-19** | Quem pede e quem aprova? | As permissões de hoje (criar post e aprovar post), sem permissão nova |
| **D-PC-20** | Quantos planos por marca? | Um por vez; o próximo começa depois do fim do atual |
| **D-PC-21** | O mix e o teto por dia? | O mix sai do objetivo e do raio-x, e a pessoa muda com − e +. O teto é de 1 post no feed e 3 Stories por dia, com 3 horas entre posts do feed. Sem o raio-x pronto, o pedido espera; a conta com menos de 10 posts usa o padrão do mercado, marcado como teste |
| **D-PC-22** | Como se aprova (a leitura da D-PC-3)? | O calendário com um clique, porque não publica nada nem gasta verba; o lote da semana com a chave de acesso ou o código do app |
| **D-PC-23** | Trocar e tirar um item? | Trocar traz 3 alternativas, até 20 trocas por plano; tirar não tem limite e dá para desfazer até aprovar |
| **D-PC-24** | O prazo da "Foto a produzir"? | Até a véspera do lote (5 dias antes da semana); na 1ª semana, até a véspera do item às 14h. Sem a foto, outra da biblioteca; sem nenhuma que sirva, o item sai |
| **D-PC-25** | O lote da semana? | Chega até 5 dias antes (a 1ª semana, em até 24 horas); aprova tudo ou tira peças; a peça que espera foto entra depois, sozinha; sem aprovação, não sai |
| **D-PC-26** | A prévia do feed? | Mostra o publicado e o planejado; o Reels de teste e o Story não entram |
| **D-PC-27** | Como se mede cada item? | Em 48 horas e em 7 dias, contra a conta no mesmo formato; "acima" ou "abaixo" com diferença de 20% ou mais; o Story é lido antes de 24 horas |
| **D-PC-28** | O ajuste da semana e o fim do plano? | Chega toda segunda às 9h e só mexe nas semanas cujo lote ainda não foi aprovado; sem resposta, o plano segue; o aviso do fim sai 5 dias antes |
| **D-PC-29** | O custo de IA? | A estimativa no pedido e o gasto real no plano; a função nasce desligada para as outras marcas |
| **D-PC-30** | Onde o raio-x mora? | Uma página em Minha marca › Raio-x do Instagram, aberta por um cartão, com Lite e Pro |
| **D-PC-31** | A identidade visual no dossiê? | Uma parte nova do dossiê, "Identidade visual", com versões; só o Dono e o Administrador confirmam, sem o código do app |
| **D-PC-32** | O contraste das cores da marca? | O código confere o contraste (4,5:1); a cor que não alcança usa a tinta legível e avisa, sem barrar a confirmação |
| **D-PC-33** | Quando a IA lê as miniaturas? | Ao ligar e a cada 30 dias; "Ler de novo" uma vez por semana, com o custo anotado |
| **D-PC-34** | Custo zero vindo do Regem? | Conta como "sem custo" (ERR-250; no ar desde o #605 e o #607) |
| **D-PC-35** | O ranking e o "nunca apareceu"? | O ranking fica no fim do raio-x, sempre pelo produto do Regem. "Apareceu" é a legenda de um post ou a foto etiquetada que saiu em post; até as etiquetas, só a legenda. O item sem o produto do Regem fica fora do ranking, com a contagem |
| **D-PC-36** | As etiquetas da biblioteca? | Por lista fixa, "a conferir" na dúvida, e a correção da pessoa vence |
| **D-PC-37** | Duplicados e qualidade? | Avisar, nunca apagar sozinho; as fotos quase iguais descansam juntas os 21 dias (R4) |
| **D-PC-38** | Trazer do Instagram? | Um por um ou "todos os que dá"; o carrossel entra item por item; o Reels sem arquivo fica de fora, com o motivo |
| **D-PC-39** | Onde mora "Foto a produzir"? | Na aba "A produzir" de Fotos, alimentada pelo plano e pela busca |
| **D-PC-40** | A permissão nova no Regem? | Opcional e desligada: "Resumo do marketing para o Mister · Mandar ao Regem o resumo do marketing: os números do plano de conteúdo, das postagens e das campanhas, as sugestões e os avisos. Sem dado de cliente." A versão do texto da autorização sobe |
| **D-PC-41** | Onde ela aparece na autorização? | Num grupo próprio, "O que o Liame envia ao seu Regem" (a única que grava no Regem); "O que o Liame não pode" ganha "Falar pelo Mister" |
| **D-PC-42** | O resumo é por loja ou da empresa? | Por loja ligada; o presidente vê as lojas somadas, o gerente só a dele |
| **D-PC-43** | Onde o presidente libera ao gerente? | Um ajuste da empresa em Mister › Avisos e relatórios, desligado; os blocos C e D cortados no servidor |
| **D-PC-44** | Para onde vão os avisos? | O grupo "Marketing (Liame)" com cinco avisos para o WhatsApp do presidente: quatro do Liame e "o Liame parou de mandar o resumo", que vai também ao suporte da DMS |
| **D-PC-45** | O marketing entra no resumo do Mister? | Num bloco no fim do resumo da semana, com ajuste para tirar; o resumo do dia não leva |
| **D-PC-46** | Quando o número é velho? | O Mister sempre diz a data; "velho" com a atualização do dia acima de 36 horas ou o resumo da semana acima de 8 dias; com 8 dias sem nada, abre o aviso |
| **D-PC-47** | O link para mudar o plano? | Vem pronto do Liame; o Regem só aceita link do endereço do Liame |
| **D-PC-48** | Desligar só o resumo? | "Parar de receber o resumo" em Aplicativos conectados tira só essa permissão |
| **D-PC-49** | Por quanto tempo o Regem guarda? | 13 meses; sem a permissão ou com a ligação revogada, os resumos daquela ligação saem em 30 dias |

**Decisões do P50 (propostas em 30/11/2026; aprovadas pelo dono no mesmo dia, todas na recomendada: "aprovado com recomendados protótipo p50").** Vale a recomendada de cada uma (a primeira), como o protótipo `mockups/prototipo-campanhas-do-plano.html` (§11). Cada uma tem as alternativas, a recomendada primeiro; o texto inteiro e o porquê ficam no painel do pé do protótipo. A numeração começa na D-PC-52: a D-PC-50 e a D-PC-51 já são decisões do código da PC4, parte 2.

| Decisão | Pergunta | Recomendada (primeiro) e as alternativas |
| --- | --- | --- |
| **D-PC-52** | Onde a sugestão aparece? | **Um cartão "Sugestões de campanha" na página Agenda › Calendário de conteúdo**, com uma linha no cartão do plano na Agenda; sem plano em andamento, o cartão fica na própria Agenda. Alternativas: uma faixa em Criativos; direto em Aprovações, como pedido do Gestor de tráfego. Por quê: a sugestão mora ao lado da medida que a justifica; Aprovações é a fila do que age quando aprovado, e a sugestão pularia a gaveta do P42 |
| **D-PC-53** | Quantas sugestões? | **No máximo 2 abertas ao mesmo tempo e 3 novas por semana** (de segunda a domingo, no fuso da loja), na ordem: o post que trouxe pedidos, o melhor por envios e salvos, o cardápio; a que passa do limite espera a vez. A do destaque entra sempre e não conta na semana. Alternativas: uma por semana; sem limite |
| **D-PC-54** | Quanto tempo dura o "Agora não"? | **O post não volta** (a janela de 7 dias o vence); **o produto do cardápio volta em 28 dias**, se continuar no ranking com o mesmo porquê; "Desfazer" na linha; sem motivo obrigatório. Alternativas: 7 dias para os dois; pedir o motivo a cada vez |
| **D-PC-55** | A verba, o tempo e o raio padrão? | **R$ 30 no total: R$ 6 por dia, por 5 dias** (o exemplo do bloco H, lido como o total); o raio de entrega com o objetivo de pedidos, 5 km nos outros. Dentro do teto por campanha e do que sobra no mês: a verba diária baixa para o que cabe; abaixo do mínimo diário da Meta (a conferir), a sugestão espera o mês seguinte, se o post ainda estiver na janela. Alternativas: R$ 30 por dia, por 5 dias (R$ 150); 10% do que sobra no mês |
| **D-PC-56** | O objetivo da campanha? | **Pelo objetivo do plano:** Engajamento e Força da marca → "Ser conhecido no raio"; Seguidores → "Seguidores no Instagram"; Divulgar um produto → "Pedidos pelo cardápio". O post que trouxe pedidos e o destaque de oferta ou produto vão como pedidos; alcance e seguidores respeitam o teto de 25% (D-RG-49). Alternativas: sempre pedidos; sem objetivo marcado |
| **D-PC-57** | A janela do post? | **De 24 horas a 7 dias depois de publicado**, com o número da leitura do dia; até 48 horas, "ainda contando", e o Liame confere de novo antes de abrir a campanha nova. Alternativas: de 48 horas a 7 dias; até 14 dias |
| **D-PC-58** | "Acima da conta" e "trouxe pedidos"? | **Entre os 20% melhores dos últimos 50 posts lidos** (todos os formatos, por envios e salvos por mil alcançados) **ou 3 pedidos confirmados ou mais** no caixa do Regem, pelo link rastreado ou pelo cupom do post. Alternativas: 1 pedido basta; acima da mediana dos posts com link (que ainda não existe: só 3 posts saíram pelo Liame, §1.2) |
| **D-PC-59** | Quando a campanha do destaque é proposta? | **Com destaque (produto, oferta ou evento) ou o objetivo "Divulgar um produto"**, o calendário ganha o item "Campanha · escolhe o melhor post da semana" depois dos posts do destaque da 1ª semana; a escolha sai na segunda às 9h, com o ajuste da semana, e vira sugestão. Uma por plano; sem post acima, passa para a semana seguinte. Os posts do destaque daquela semana esperam a escolha. Alternativas: uma por semana com destaque; só no fim do plano |
| **D-PC-60** | Como o melhor post do destaque é escolhido? | **Entre os que a Meta deixa impulsionar (o Story não entra), os "Acima da conta" na medida de 48 horas da PC8** (`content_plan_measure.result = 'acima'`); empate → mais pedidos confirmados; depois, a maior diferença (`diff_pct`); nenhum acima → sem campanha naquela semana. Alternativas: o de mais pedidos, mesmo na média; a pessoa escolhe |
| **D-PC-61** | O cupom exclusivo? | **Um cupom só da campanha, criado no Regem pelo caminho dos cupons de campanha (F6)**, com o mesmo desconto da oferta (nunca um novo), no mesmo pedido de Aprovações; só com a ligação que cria cupom (`cupons.criar`); sem ela, o link rastreado. Alternativas: o cupom da própria oferta; sem cupom |
| **D-PC-62** | A sugestão pelo cardápio? | **A ordem do ranking** (`vende_bem_nunca_apareceu` → `margem_boa_pouca_venda` → `subindo`, depois a posição); **o anúncio sai sempre de um post medido**: sem ele, "fazer o post antes" ("Pôr no próximo ajuste" com mídia em Fotos; "Pedir a foto" sem nenhuma, em Fotos › A produzir). A margem só com o custo do Regem (D-PC-34). Alternativas: anunciar direto com a foto de Fotos e um texto do Criativo; só mostrar o ranking |
| **D-PC-63** | Quem vê e quem usa? | **As permissões de hoje:** `campanhas.operar` usa e dispensa; `campanhas.ver` vê sem os botões; sem `campanhas.ver`, o cartão não aparece e o resumo mostra só quantas campanhas. Alternativas: a permissão de aprovar post; uma permissão nova |
| **D-PC-64** | O quadrinho do resumo (bloco D)? | **No cartão "O plano", quantas campanhas, a verba e os pedidos; e o cartão "As campanhas do plano"** com o post de origem, o objetivo, as datas, a verba, os pedidos, a receita, o custo por pedido, o retorno no caixa, o cupom, a situação e o ritmo da semana (alcance e seguidores sem pedido, D-RG-52). Os mesmos números vão ao Mister (PC10). Alternativas: só quantas e a verba; um cartão em Resultados |
| **D-PC-65** | O porquê guardado no pedido? | **A origem e o porquê, com o número e a data da leitura, congelados no pedido de Aprovações e na campanha**; no Pro, o número de agora ao lado. Alternativas: só um selo "do plano"; o porquê recalculado na hora |

## 11. Protótipos (antes do código de tela; P47, P48 e P49 aprovados em 28/11/2026; o P50, aprovado em 30/11/2026)

- **P47 · Planejar conteúdo**, na Agenda: o pedido (intervalo, objetivo, destaque, mix sugerido); o calendário em semana e em mês, com cada item e o porquê dele; o "Foto a produzir"; a aprovação do calendário e do lote da semana; o resultado de cada item e o ajuste proposto.
- **P48 · Raio-x do Instagram e biblioteca:** o cartão do raio-x em Minha marca; a identidade visual proposta para confirmar; a biblioteca com etiquetas, busca, duplicados, qualidade, uso e os trechos de vídeo.
- **P49 · No Regem, o Mister com o marketing:** as conversas (pergunta, resumo da semana, sugestão, aviso) e a autorização do escopo novo na ligação Regem–Liame, no modelo do `mockups/regem-mister.html` do Regem.
- **P50 · As campanhas que nascem do plano** (`mockups/prototipo-campanhas-do-plano.html`, versão 1 de 30/11/2026, **aprovado pelo dono em 30/11/2026**, com as decisões D-PC-52 a D-PC-65 na recomendada): as telas das partes 2 e 3 da PC9 (§8, §13 e os blocos D e H da §9.2). O cartão "Sugestões de campanha" no Calendário de conteúdo, com "Impulsionar o que foi bem" (calculada por código, sem IA) e a sugestão pelo cardápio, cada uma com o objetivo, a verba, o raio, o tempo e o porquê com o número; "Usar a sugestão" (abre a gaveta do P42, pré-preenchida), "Agora não" e o limite da semana; a gaveta com o que o sistema conferiu e, no Pro, os números da conta; o produto sem post ("fazer o post antes", ligado a Fotos › A produzir); a campanha do destaque no calendário, a escolha do melhor post pela medida da PC8 e o cupom exclusivo; a linha das sugestões na Agenda; a origem "sugerida pelo plano" e o porquê no pedido de Aprovações; e o quadrinho do resumo com as campanhas que nasceram de posts. 27 estados, com o vazio, a Meta que não deixa, a verba acabando, quem só vê, sem a conta de anúncios, carregando, erro e a função desligada.

## 12. Bibliotecas de código aberto

*(Pesquisa de 27/11/2026 no GitHub e no Hugging Face; a licença, a versão e a data de cada uma na base §20.5.)*

### 12.1 Como foi escolhido

- **O servidor do Liame:** Node e TypeScript. A VPS só tem CPU, e o worker roda as filas (pg-boss).
- **Licença:** cada biblioteca precisa servir a um SaaS comercial. Ficam de fora a AGPL, a GPL ligada ao código e as licenças "não comercial" ou "só pesquisa".
- **Abandono:** ficam de fora os projetos sem atualização há mais de 18 meses.
- **Ordem de preferência:** primeiro o que roda em Node (pacote npm, ONNX ou WASM); Python só num worker à parte, e só se não houver jeito em Node.
- **Tempos:** os de CPU são estimativas da pesquisa, não medidas. A regra é medir na VPS antes de decidir (a parte 0 da PC2 e da PC3).

### 12.2 A pilha recomendada

| # | Para quê | Biblioteca ou modelo | Licença | Onde roda |
| --- | --- | --- | --- | --- |
| 1 | Base de toda imagem: reduzir, recortar, tirar quadros, cor dominante, nitidez e exposição (`stats()`) | **sharp** (já no Liame) | Apache-2.0 (a libvips, LGPL-3.0, ligada de forma dinâmica) | Node |
| 2 | Rodar os modelos abertos dentro do worker | **transformers.js** (`@huggingface/transformers`) + **onnxruntime-node** | Apache-2.0 e MIT | Node |
| 3 | Etiquetas e busca escritas em português, agrupar os modelos repetidos, achar a foto "parecida no sentido", nota de qualidade por pares de frases e pré-filtro dos quadros de vídeo | **SigLIP2 base** (Google, `google/siglip2-base-patch16-224`, versão ONNX) | Apache-2.0 | Node (transformers.js) |
| 4 | Duplicado exato ou quase exato | **O pHash escrito sobre o sharp** (escolhido pela medida da PC2, §12.5; o imghash era a outra opção), com o **mapa de cores 4 × 4** para os modelos repetidos | Apache-2.0 (o sharp) | Node |
| 5 | Paleta de cada post, com o peso de cada cor; a paleta da marca sai do agrupamento de todas | **A paleta escrita sobre o sharp** (escolhida pela medida, §12.5; o node-vibrant e o extract-colors eram as outras opções) | Apache-2.0 (o sharp) | Node |
| 6 | Texto na arte e onde a marca põe o texto (o "modelo" repetido) | **tesseract.js** com o português do pacote (escolhido pela medida, §12.5), com o **PaddleOCR** pelos modelos ONNX (`@gutenye/ocr-node`) de reserva | Apache-2.0 / MIT / Apache-2.0 | Node |
| 7 | Troca de cena e energia do som, para achar os melhores trechos do vídeo | **ffmpeg** (`scdet`, `ebur128`, `silencedetect`), chamado pela linha de comando; o **PySceneDetect** (BSD-3) só se precisar de mais precisão | Licença do ffmpeg instalado, sem ligar código | Linha de comando |
| 8 | Legenda do Reels pela fala ("legendas sempre", base §7.3) | **whisper.cpp** pelo `@remotion/install-whisper-cpp` + `@remotion/captions` | MIT (os pesos do Whisper também) | Node + binário |
| 9 | Datas | Tabela própria (o calendário comercial, ampliado com as datas de nicho), com a **BrasilAPI** (MIT) para conferir os feriados nacionais; a **date-holidays** só com atribuição, porque os dados dela são CC BY-SA 4.0 (D-PC-18) | MIT / ISC + CC BY-SA | Node |
| 10 | Tendências | **O "Em alta" do Pulso** (D-PC-50), que já lê o RSS do Google Trends e só entrega o assunto com manchete de portal brasileiro; **nada de pytrends** (arquivado) | Os termos de cada fonte, conferidos no Pulso | Node (a porta do Pulso) |
| 11 | Recorrência e exportar o calendário (.ics) | **rrule-temporal** + **ical-generator** | MIT | Node |
| 12 | Melhor horário e previsão | Primeiro, SQL com a média por dia e hora puxada para a média geral quando há poucos posts, mais o **simple-statistics** (ISC); o **statsforecast** (Apache-2.0, Python) só depois de uns 3 meses de dados | ISC / Apache-2.0 | Node; Python depois |

**O vídeo continua no Remotion**, que já monta os vídeos do Liame (Z15). A licença é grátis para empresa de até 3 pessoas (memória da decisão de 11/11/2026). Com 4 pessoas ou mais, vale a licença de empresa: US$ 0,01 por vídeo, mínimo de US$ 100 por mês. A licença muda no Remotion 5.0; reconferir quando sair. As alternativas abertas olhadas (Revideo, Motion Canvas, editly) estão paradas ou feitas para o navegador.

### 12.3 O que fica de fora, e por quê

| Biblioteca ou modelo | Por quê |
| --- | --- |
| MobileCLIP e MobileCLIP2 (Apple) | Os pesos são "exclusivamente para pesquisa" |
| pyiqa / IQA-PyTorch, CLIP-IQA, aesthetic-predictor-v2-5 | Licença não comercial (PolyForm Noncommercial, S-Lab) ou AGPL. O **método** do CLIP-IQA (pares de frases) é refeito sobre o SigLIP2 |
| RMBG da Bria, @imgly/background-removal-node | CC BY-NC, contrato com a Bria, ou AGPL. Para recortar o fundo da foto real, fica o **BiRefNet lite** (MIT, ONNX), opcional |
| Real-ESRGAN, UpscalerJS e outros ampliadores por IA | Inventam detalhe na foto, e no produto isso fere a L1 (§18.1; D-PC-80, que segue a D-A6-82 nesse ponto). Para ampliar, o sharp (lanczos com nitidez) |
| Postiz (agendador aberto) | AGPL-3.0: serve para estudar a arquitetura, sem copiar código. O Mixpost Lite (MIT) e o social-media-agent da LangChain (MIT, agente → aprovação humana → agenda) também servem de estudo |
| pytrends, TransNetV2, editly, colorgram.py, NIMA | Abandonados ou arquivados |
| Raspadores do TikTok e do Instagram | Contra os termos das plataformas (D-PC-10) |

### 12.4 Onde guardar o que os modelos calculam

- **Fase 1:** as etiquetas viram texto, numa lista fixa tirada do cardápio do Regem e das cenas, escolhida pelo SigLIP2 sem treino ("zero-shot"). A busca é por essas etiquetas.
- **Fase 2:** os vetores do SigLIP2 só vão para o banco quando a busca livre ("batata de perto à noite") provar valor. A regra da revisão do plano mestre é: `pgvector` no próprio Postgres, sem banco de vetores à parte. A extensão `vector` 0.8.2 está disponível no Supabase do Liame e não está instalada (lido em 27/11/2026).

A recomendação da D-PC-8 sai daqui: **SigLIP2 no worker**, sem custo por foto, com a IA da Anthropic só na descrição das 30 miniaturas (D-PC-7) e nos casos em que o modelo aberto fica em dúvida.

### 12.5 A medida da parte 0 da PC2 (29/11/2026)

Medido **nesta máquina de desenvolvimento**, não na VPS: Intel Core i5-12450H (12 linhas de execução), 20 GB, Windows 11, Node 22.23.4 (a imagem do servidor usa o Node 24.22.1). Doze miniaturas 4:5 geradas pelo sharp a partir de SVG (quatro artes de hamburgueria, com texto e preço escritos, em 320, 480 e 640 px; nada do Instagram), três voltas depois de uma de aquecimento, cada candidato num processo próprio. O pico é o `maxRSS` do processo, com o Node e o sharp carregados (uns 48 MB sozinhos).

| Para quê | Candidato (versão, licença) | Carga | Por imagem (320 / 640 px) | Pico de memória | Peso na imagem | Escolha |
| --- | --- | --- | --- | --- | --- | --- |
| Texto | **tesseract.js 7.0.0** (Apache-2.0) + português 4.0.0_best_int (`@tesseract.js-data/por` 1.0.0, MIT; o modelo do tessdata, Apache-2.0) | 0,2 a 1,2 s | 70 / 105 ms numa passada | 130 MB | uns 58 MB (o WebAssembly em 6 variações, 44 MB; o português, 8 MB; as dependências) | ✅ |
| Texto | PaddleOCR v4 em ONNX: `@gutenye/ocr-node` 1.4.9 (MIT) + `onnxruntime-node` 1.31.1 (MIT) | 0,6 a 0,9 s | 137 / 360 ms com 1 linha; 190 / 530 ms com 12 | 600 MB | uns 370 MB (o `onnxruntime-node` tem 294 MB com todas as plataformas, 71 MB só o Linux; os modelos, 16 MB; o OpenCV em JS, 12 MB; um segundo sharp, 28 MB) | reserva |
| Paleta | **escrita sobre o sharp** (48 px, caixas de 5 bits, juntadas em Lab com ΔE abaixo de 15) | — | 5 / 6 ms | 64 MB | 0 | ✅ |
| Paleta | extract-colors 4.2.1 (MIT) | 3 ms | 13 / 12 ms | 77 MB | 0,2 MB | parado desde 04/08/2025 (passa de 18 meses em 02/2027) |
| Paleta | node-vibrant 4.0.4 (MIT) | 128 ms | 12 / 34 ms | 130 MB | uns 15 MB (o Jimp e os decodificadores) | sem o peso da área de cada cor |
| Impressão digital | **pHash escrito sobre o sharp** (a DCT 32 × 32, o bloco 8 × 8) | — | 3 / 3 ms | 53 MB | 0 | ✅ |
| Impressão digital | imghash 1.1.5 (MIT; é o blockhash, não o pHash) | 77 ms | 3 / 10 ms | 102 MB | jpeg-js, image-type e @canvas/image | |

- **O acerto da leitura de texto.** Nas quatro artes limpas, os dois acharam o preço ("R$ 34,90", "R$ 19,90") e nada na foto sem texto; o PaddleOCR perdeu os acentos e os espaços ("Abrimosas18h", "Promocao"), porque o modelo é o do chinês e do inglês. Em três artes difíceis (fonte de pincel sobre a foto, texto de 18 px, texto inclinado), o Tesseract leu o preço na fonte de pincel ("R$ 29940": o padrão do Real conta) e o texto pequeno e perdeu o inclinado; o PaddleOCR leu o inclinado ("RS 15") e o pequeno e perdeu o da fonte de pincel ("R车2990"). Empate no acerto; o Tesseract ganha no tempo, na memória e no peso, e não tem binário nativo.
- **A leitura final é em duas passadas.** Numa passada só, o Tesseract perdeu o preço escuro sobre o selo claro quando a arte tinha também texto claro sobre a faixa (o teste de verdade da PC2 reprovou). A imagem como é acha a letra clara sobre a cor; a invertida em cinza, a letra escura sobre o fundo claro; as palavras repetidas contam uma vez. Medida do caminho inteiro do worker (o download à parte; o build do servidor, as 12 miniaturas): **0,17 a 0,21 s por imagem** (a leitura de texto, 0,15 a 0,18 s; a maior, 0,45 s), **pico de 215 MB** no processo que já tinha 124 MB com o servidor carregado.
- **Os modelos repetidos pelo mapa de cores.** O pHash sozinho confundia os modelos: entre fotos do mesmo modelo de arte, de 4 a 22 bits de diferença; entre modelos diferentes, a partir de 10. O mapa de cores (a imagem em 4 × 4 quadros, a cor média de cada um em Lab) separou: de 0,3 a 7,9 dentro do modelo; entre modelos, a mediana de 67 e a menor de 3,3 (a foto com e sem o texto por cima, que o lugar do texto separa). O pHash fica para a mesma imagem de novo (até 4 bits, com o mapa até 1,5).
- **O que ficou de fora e por quê.** O PaddleOCR: quatro vezes mais memória e seis vezes mais peso na imagem, e o `@gutenye/ocr-node` traz o `js-clipper` (licença Boost, fora da lista do CI) e um sharp 0.34.5 próprio, que quebrou na entrada crua ("colourspace: parameter space not set") e só rodou com o 0.35.5 do Liame no lugar. O extract-colors e o node-vibrant: a conta escrita sobre o sharp é mais rápida, sem dependência e sem o risco do abandono. O imghash: não é o pHash e traz três dependências.
- **Nada da internet em produção:** o WebAssembly e o português vêm nos pacotes do `pnpm-lock.yaml` (a leitura usa `langPath` na pasta do pacote, sem cache em disco); o `postinstall` do tesseract.js (a mensagem de doação) fica desligado no `allowBuilds`.
- **A VPS mede de verdade pelo item 4 da PC2:** cada imagem grava o tempo (`took_ms`, `ocr_ms`) e a memória do processo do worker (`rss_mb`) na leitura, e a rota `GET /v1/content/instagram-xray/images` devolve a mediana, o maior tempo e a maior memória (`reading`). Os números acima valem até a primeira leitura na Mister Burgers depois de ligar a função.

### 12.6 A medida da qualidade da biblioteca (PC3, parte 1; 30/11/2026)

Medido nesta máquina de desenvolvimento, por código sobre o sharp (sem biblioteca a mais e sem IA). Quatro cenas de hamburgueria desenhadas pelo sharp a partir de SVG (o lanche no fundo escuro, o jeito mais comum da Mister Burgers; a batata no fundo claro; a fachada; a arte com a faixa), com o grão de um sensor somado, na cópia que o Liame guarda (o lado maior em 2.048 px, JPEG 85). As variações: a exposição em luz linear (de 0 a 3 pontos abaixo, como a câmera), o desfoque gaussiano e o tremido na horizontal na cópia. A conta é a do servidor: a largura reduzida a 1.080 px (a do Instagram), em cinza. Nada do Instagram nem de cliente; nada gerado por IA. Os números abaixo são do script da medida; o teste `test/fotos-qualidade.spec.ts` refaz as cenas com o mesmo desenho (`apps/server/test/helpers/fotos-geradas.ts`) e confere os limiares nelas, pela função do servidor.

| Para quê | A conta | O que mediu | O limiar |
| --- | --- | --- | --- |
| Escura | A parte mais clara: o nível que só os 5% de pixels mais claros passam, de 0 a 100 | A exposição certa e meio ponto abaixo: de 51,4 a 99,6 nas quatro cenas. Três pontos abaixo: de 22,4 a 38,8. No meio, depende da cena, como no olho: o lanche no fundo escuro fica abaixo de 40 com um ponto e meio a menos (37,3); a batata no fundo claro, só com três (38,8) | **Abaixo de 40** |
| A média não decide | A luz média, de 0 a 100 (a tela mostra) | O lanche no fundo escuro bem exposto tem a média de 21,4, abaixo da batata clara com dois pontos a menos (49,0): pela média, o jeito da marca seria "escuro" | Só mostra |
| Tremida | A nitidez pelo "efeito do desfoque" (Crété-Roffet e outros, 2007): a imagem borrada de novo por uma média de 9 pixels perde pouca variação quando já estava borrada; a nitidez é 1 menos o desfoque | Nítida: de 0,782 a 0,818. Desfoque de 0,75 e 1,5 px na cópia (menos de 1 px no celular): de 0,635 a 0,778. Desfoque de 3 px ou mais: de 0,185 a 0,464. Tremida por 17 px ou mais: de 0,205 a 0,434. A foto pequena (900 px) nítida: de 0,737 a 0,798 | **Abaixo de 0,55** (o meio do vão entre 0,464 e 0,635) |
| Sem bordas | A variação média por pixel (de 255) | A imagem de uma cor só: 0. As borradas, a partir de 0,34 | Abaixo de 0,1, a nitidez não é medida (sem aviso) |
| Pequena | A largura da cópia | É a régua da rede (ADR-021; ERR-152: pela largura, nunca pelo lado menor), não uma medida em imagem | **Abaixo de 1.080 px** (a regra que Fotos já tinha) |

**O quase igual** usa a régua da PC2 para "a mesma imagem de novo" (o pHash até 4 bits e o mapa de cores até 1,5; §12.5), pela mesma redução da imagem. Na medida, ela pega a mesma foto salva de novo, a reduzida a 1.080 px e a do WhatsApp (640 px) nas três cenas medidas (pHash de 0 a 2, mapa de 0,21 a 1,14), e às vezes o recorte de 3% em volta e a foto seguinte da rajada (deslocada 2%; pHash 4, mapa de 0,61 a 1,44); não pega a foto clareada meio ponto (o mapa passa de 5), a girada 2 graus, a espelhada nem o recorte de 8%; e nunca juntou duas fotos diferentes (o outro lanche: pHash 24; a outra batata: pHash 20; a arte com a faixa azul: pHash 2, mas o mapa 20,25). **A procura não compara todas com todas:** o pHash vai ao banco em 5 pedaços (13, 13, 13, 13 e 12 bits), cada um com o lugar dele, num índice GIN; duas imagens a até 4 bits de distância sempre dividem um pedaço (5 pedaços, 4 bits trocados), então a candidata nunca fica de fora, e a conta inteira só roda nas que o banco devolve. O teste confere 3.000 pares sorteados.

**O vídeo:** a conta lê a capa (um quadro que a tela tira do vídeo). A luz vale; a nitidez não (o quadro de um vídeo tem o borrão do movimento, que é do vídeo), e o tamanho também não (o vídeo vai como a loja gravou: Fotos já não avisa a nitidez do vídeo). O vídeo sem a capa espera a capa; a capa nova o põe de volta na fila.

**O tempo:** a análise de cada foto lê a cópia guardada do armazenamento e passa pelo sharp (a redução de 640 px da impressão digital, a mesma da PC2, e o cinza de 1.080 px da luz e da nitidez). Medida nesta máquina (Intel Core i5-12450H, Node 22.23.4), pela função do servidor, em 16 cópias geradas no tamanho que o Liame guarda (1.638 × 2.048 e 2.048 × 1.536), três voltas depois de uma de aquecimento: **de 279 a 426 ms por foto (a mediana, 340 ms), com o pico de 181 MB no processo**. Em lotes de 10, a biblioteca de mil fotos leva uns 6 minutos de worker, atrás das fotos novas. Cada análise anota o tempo (`took_ms`), para conferir na VPS depois de ligar.

### 12.7 A medida dos trechos de vídeo (PC3, parte 4; 30/11/2026)

**O ffmpeg que vem com o Remotion** (o do serviço `liame-render`; o FFmpeg 7.1 do `@remotion/compositor-win32-x64-msvc` 4.0.539, conferido nesta máquina em 30/11/2026 pelo mesmo caminho do `chamarPeloRemotion`) é compilado com `--disable-filters` e uma lista de 43 filtros. Dos três que o item 7 do §12.2 previa, só o `silencedetect` existe; o `scdet` e o `ebur128` não, nem o `select`, o `showinfo`, o `astats`, o `volumedetect` e o `fps`. Existem o `scale`, o `format`, o `split`, o `crop`, o `zscale`, o `tonemap`, o `aresample` e o `loudnorm`. Por isso o ffmpeg só entrega a imagem reduzida e o som em PCM pela saída padrão, e as contas são feitas no Node, iguais às dos filtros. Nada de outro ffmpeg nem de PySceneDetect. O pacote do Linux da mesma versão (`@remotion/compositor-linux-x64-gnu` 4.0.539, o da imagem do `liame-render`) traz a mesma lista de `--enable-filter` na configuração gravada no `libavfilter.so` (lido do pacote, sem instalar), com o `split`, o `scale`, o `zscale` e o `tonemap`.

**A leitura** (`apps/server/src/video/trechos.ts`): uma decodificação só (em 2 linhas, os 2 núcleos do serviço), com a imagem girada como aparece e nas cores do SDR (o HDR do celular convertido, como nos quadros dos cortes), reduzida ao lado menor de 320 px e lida a 5 quadros por segundo em YUV 4:2:0 cru. Com o `split`, a mesma imagem sai também a 1 quadro por segundo, pequena e em JPEG, numa pasta temporária: a miniatura de cada trecho é a do segundo mais perto do meio dele. O som sai à parte, em PCM mono de 24 kHz.

**A hora de cada quadro.** Sem o filtro `fps`, quem tira 5 quadros por segundo é o `-r` da saída. No padrão dele (`-frame_drop_threshold` -1,1), o quadro de cada vez chegava até 0,3 s atrasado no vídeo de 10 quadros por segundo: a troca de cena em 2,0 s aparecia em 2,4 s. Com o limiar em 0,01, cada vez pega o quadro da própria hora. Conferido com 10, 24, 30 e 60 quadros por segundo. A troca fica no meio dos dois quadros que a mostram, a até 0,1 s da troca de verdade.

Medido em vídeos gerados pelo próprio ffmpeg do Remotion (`apps/server/test/helpers/videos-gerados.ts`): cores lisas e texturas de manchas pequenas e densas, paradas ou com a câmera andando de lado (o recorte de uma imagem larga que anda a cada quadro), com o seno de força conhecida em cada cena. Nada do Instagram nem de cliente; nada gerado por IA. O teste `test/video-trechos.spec.ts` › "a régua da cena" refaz a medida e imprime os números.

| Para quê | A conta | O que mediu | O limiar |
| --- | --- | --- | --- |
| Troca de cena | A nota do `scdet` (`vf_scdet.c` do FFmpeg): a diferença média por pixel entre dois quadros seguidos, nos três planos, de 0 a 100, e a nota é a menor entre ela e o quanto ela mudou desde o par anterior. A câmera que anda o tempo todo tem a diferença alta e constante: a nota fica baixa | Nas trocas, de 10,7 a 33,7 (a câmera parada ou devagar). Sem troca, até 0,34, também com a câmera andando a 30 e a 200 px/s. A troca com a câmera andando rápido para uma cor ficou em 3,0 | **10** (o padrão do `scdet`) |
| Troca de cor | O histograma dos dois quadros (32 faixas na luz e 16 em cada cor): a metade da soma das diferenças de cada faixa, na média dos três planos, de 0 a 100. A câmera andando pela mesma cena muda pouco as cores | Nas trocas de cor, de 30,6 a 100 (a câmera rápida para uma cor: 91,5). Sem troca, até 3,2. A troca para uma cena com o mesmo fundo ficou em 8,1, e essa o `scdet` pega (20,1) | **25** (há troca quando uma das duas passa do limiar dela; a nota do corte é a maior das duas) |
| Movimento | A parte do plano da luz que muda mais de 10 de 255 a cada 0,2 s, na média dos pares dentro do trecho (sem o par do corte), de 0 a 100 | A textura parada: 0. A câmera andando a 15 px/s: 20. A 200 px/s: 85 | **"Mais movimento" a partir de 70**; abaixo, "Calmo" |
| Som | A energia média das janelas de 100 ms no miolo do trecho (sem 0,2 s de cada ponta), em dBFS. No meio do espectro, fica perto do LUFS do `ebur128`: o seno de 1 kHz dá o mesmo número | O seno de amplitude 0,9 mediu -3,9 dB; o de 0,05, -29,0; o de 0,005, -49,0 (a conta dá -3,9, -29,0 e -49,0). O silêncio em AAC mediu perto de -89 | **Sem som** abaixo de -60 (o ruído de fundo padrão do `silencedetect`) ou sem a faixa de som; **baixo** até -40; **médio** até -23 (o volume de referência da EBU R128); **forte** a partir de -23 |
| Tamanho | O mais curto que 1 s se junta ao vizinho (sai o corte mais fraco em volta dele, o mais curto primeiro). O mais longo que 12 s se divide em partes iguais de até 10 s, e cada corte vai para a maior mudança a até 1 s do ponto | O vídeo de 15 minutos parado vira 90 trechos, nenhum com mais de 12 s | **De 1 a 12 s; até 100 trechos** (com mais, saem os cortes mais fracos, e um trecho pode passar de 12 s) |

**O som no miolo do trecho.** O corte fica a até 0,1 s da troca, e uma janela de 100 ms do trecho vizinho, mais alto, puxava a média: o trecho médio depois de um forte media forte. Com 0,2 s de cada ponta fora da conta, o teste mede certo; contando as pontas, ele reprova.

**O tempo e a memória** nesta máquina (Intel Core i5-12450H, 20 GB, Windows 11, Node 22.23.4), pela função do servidor (`lerTrechosDoVideo`), em vídeos gerados de 1.080 × 1.920 a 30 quadros por segundo (H.264, do tamanho de um arquivo de celular), com cenas de textura de 10 s, a câmera andando em metade delas, e o som em AAC. O pico de memória é o do processo do Node, com o Remotion e o sharp carregados, e o da soma dos `ffmpeg` vivos:

| Vídeo | A leitura inteira | Trechos | Pico do Node | Pico do ffmpeg |
| --- | --- | --- | --- | --- |
| 60 s (6,2 MB) | 6,4 s | 6 | 201 MB | 93 MB |
| 15 minutos (93 MB; o teto de `brand_photo.duration_ms`) | 84 s | 90 | 206 MB | 97 MB |
| 60 s em 4K HEVC (2.160 × 3.840) | 31,6 s | 6 | 187 MB | 248 MB |

Antes, com uma busca no vídeo (`-ss`) para a miniatura de cada trecho, o de 60 s levava 10,1 s, o de 15 minutos 135 s, e o 4K pedia 528 MB ao ffmpeg. O vídeo de Fotos entra com até 90 s (D-A6-68), então a leitura de cada vídeo leva segundos. Cada leitura anota o tempo (`segments_took_ms`, que o Pro mostra), para conferir na VPS depois de ligar.

- **O que a medida não pega.** A troca de cena com a câmera andando rápido para uma cena de cores parecidas fica abaixo dos dois limiares: no vídeo de 60 s gerado (texturas de cores sorteadas, que se parecem no histograma), 3 das 5 trocas viraram corte; nas outras duas, o trecho de 20 s foi dividido pelo tamanho. A fusão lenta entre duas cenas também não corta. A força do som é em dBFS, sem a ponderação K do LUFS. Os limiares valem até a primeira leitura dos vídeos da Mister Burgers depois de ligar: a rota devolve os números de cada trecho (no Pro) para conferir.

## 13. Entregas propostas

Cada entrega:
- nasce desligada e passa primeiro na Mister Burgers;
- tem protótipo aprovado antes de tela nova;
- atualiza o jurídico no mesmo PR quando mudar o que ele diz.

| Entrega | O que faz | Depende de | Tamanho |
| --- | --- | --- | --- |
| **PC1 · Raio-x por código** | A leitura de até 12 meses (D-PC-6), os números da seção 5.1 e o cartão em Minha marca | P48 | M |
| **PC2 · Raio-x das imagens** | Paleta, modelos repetidos e texto na arte (5.2); a IA nas miniaturas, desligada (5.3); a identidade proposta para confirmar | PC1, D-PC-7 | M |
| **PC3 · Biblioteca inteligente** | Etiquetas, busca, duplicados, qualidade, uso, trechos de vídeo e trazer do Instagram (6.1) | D-PC-8, D-PC-9, P48 | G |
| **PC4 · Produtos e datas** | O ranking de produtos pelo código do Regem (6.2); as datas de nicho; a leitura do Pulso e das tendências de busca (6.3) | — | M |
| **PC5 · O plano de conteúdo** | O pedido, o calendário do Estrategista, as regras do código (7.3) e a aprovação do calendário | PC1, PC4, P47 | G |
| **PC6 · As peças** | O Social media faz cada peça; os modelos com as cores da marca; a capa do Reels; o lote da semana em Aprovações | PC5, PC2 (cores) | G |
| **PC7 · Carrossel no trilho** | Publicar o carrossel no Instagram e na Página (montado por código ou com as fotos da biblioteca) | Base reconferida antes (§2.2) | M |
| **PC8 · Medir e ajustar** | A medida de cada item, o relatório da semana, as regras do "o que mudar" e o ajuste proposto | PC5 | M |
| **PC9 · Campanhas do plano, parte 1** | Impulsionar foto e carrossel publicados: a X5, parte 6, estendida, pela gaveta do P42 e pelo "Usar como base de um anúncio" de Fotos › Do seu Instagram. **Sem tela nova** | X5 | P |
| **PC9 · Campanhas do plano, partes 2 e 3** | As sugestões ("Impulsionar o que foi bem", calculada por código, e a sugestão pelo cardápio) e a campanha de produto, oferta e evento junto do plano, com a escolha do melhor post e o cupom exclusivo; a origem no pedido de Aprovações e as campanhas no resumo do plano (bloco D). **Pelo P50** (aprovado em 30/11/2026) | PC4, PC8, PC9 parte 1, P50 | M |
| **PC10 · O resumo para o Mister (Liame)** | O conjunto dos blocos A a I (seção 9.2), calculado por código, e o envio ao Regem | PC8; o escopo novo na porta do Regem | M |
| **PC11 · O marketing no Mister (Regem)** | O escopo `marketing.resumo.enviar` na porta, a tabela `marketing_resumo` (só nuvem), a ferramenta do Mister, o bloco no resumo da semana e os avisos | P49; plano no Regem | M |

**Ordem recomendada:** PC1 e PC4 (dado, sem gastar nada) → PC5 com os formatos de hoje → PC7 e PC6 → PC8 → PC2 e PC3 → PC9 → PC10 e PC11.

O plano funciona desde a PC5, mesmo sem as imagens analisadas. A biblioteca inteligente e a análise das imagens melhoram o plano depois, sem segurar o resto.

## 14. Cuidados

- **A IA na imagem e no vídeo, pelos limites L1 a L6** (revisto em 02/12/2026, §18.1; D-PC-66):
  - o produto vendido é o de verdade;
  - as pessoas de verdade não são inventadas nem alteradas;
  - tudo o que a IA mexeu fica marcado;
  - nada sai sem aprovação;
  - o custo aparece antes;
  - a liberdade é sobre um catálogo fechado de ferramentas.

  *Antes: "Nada gerado por IA na imagem nem no vídeo (D-A6-72, D-A6-82)".*
- **Direito de imagem:** a foto e o vídeo enviados são da empresa (Termos); a biblioteca avisa quando há pessoas na imagem.
- **Música:** só no Reels, pela API de áudio da Meta, e só depois de conferir o que a conta comercial pode usar (D-PC-16). Música de outro lugar nunca entra no vídeo montado.
- **Comida e bebida:** o texto segue o §6.2 e a D-A4-34 (bebida alcoólica).
- **Custo:** a análise com IA e as tendências pagas nascem desligadas, com o preço ao lado. O custo de cada plano (IA) é medido na primeira rodada na Mister Burgers e mostrado antes de ligar para os outros.
- **Data dos números:** o raio-x e o resumo do Mister mostram a data da leitura; número velho aparece como velho.
- **Permissões:** a leitura dos números da conta e dos posts usa as permissões que o piloto já tem; para clientes de fora, entram na análise da Meta do fim do roteiro (base §19.7).
- **Conferir antes do código** (o que a §20 marcou como não confirmado):
  - se `online_followers` segue na tabela de hoje (PC1);
  - quais músicas da API de áudio uma conta comercial pode usar (D-PC-16);
  - se o Story conta na cota de publicações e o que acontece com mais de 5 hashtags pela API (PC5);
  - o carrossel na v26.0 do Liame (PC7; conferido em 28/11/2026, base §2.2: a v27.0 não muda o carrossel, e as contradições ficaram anotadas);
  - o tempo e a memória do SigLIP2 e do OCR na VPS (PC2 e PC3, parte 0). O OCR foi medido na máquina de desenvolvimento em 29/11/2026 (§12.5); na VPS, a PC2 anota a medida de cada imagem a partir da primeira leitura.

## 15. Documentos jurídicos que mudam (`CLAUDE.md` §6)

| Entrega | O que muda |
| --- | --- |
| PC1 a PC3 | **Política de Privacidade:** a análise dos posts e das imagens da própria conta (números, cores, modelos e, com a IA ligada, a descrição das miniaturas pelo provedor de IA que já está na lista de fornecedores); as fotos trazidas do Instagram para a biblioteca, com o mesmo prazo e expurgo das fotos enviadas |
| PC4 | **Política:** os dados públicos do Pulso e das tendências de busca (sem dado pessoal) |
| PC5 a PC7 | Nada novo: é a publicação aprovada dos Termos 2.6 |
| PC10 e PC11 | **Política e Contrato de Dados:** o envio do resumo de marketing ao sistema ligado (o Regem), só agregado, sem dado de cliente. No Regem, a política dele ganha o recebimento |

## 16. O que depende de você

1. ~~Aprovar o plano e as decisões D-PC-1 a D-PC-18~~: **feito em 28/11/2026**, todas como recomendadas.
2. ~~Aprovar os protótipos P47, P48 e P49~~: **feito em 28/11/2026**, com as decisões D-PC-19 a D-PC-49 como recomendadas.
3. Ligar as funções na Mister Burgers quando cada entrega estiver pronta (eu preparo a linha).
4. Ligar a análise com IA (D-PC-7) depois de ver o preço medido.
5. ~~Aprovar o protótipo P50 (`mockups/prototipo-campanhas-do-plano.html`) e as decisões D-PC-52 a D-PC-65~~: **feito em 30/11/2026**, todas como recomendadas.
6. **A revisão de 02/12/2026 (seção 18):**
   - ~~aprovar o protótipo P51 (`mockups/prototipo-plano-cria-com-ia.html`)~~: **feito em 04/12/2026** (versão 2);
   - aprovar as decisões D-PC-66 a D-PC-82, seguidas na recomendada até lá;
   - o resto está na §18.15.

## 17. Andamento

| Entrega | Situação |
| --- | --- |
| Plano | Proposto em 27/11/2026 e aprovado pelo dono em 28/11/2026, com as decisões D-PC-1 a D-PC-18 como recomendadas |
| Protótipos P47, P48 e P49 | **Aprovados pelo dono em 28/11/2026**, com as decisões D-PC-19 a D-PC-49 como recomendadas. O P47 e o P48 estão em `mockups/prototipo-plano-conteudo.html` e `mockups/prototipo-raio-x-biblioteca.html`; o P49, no Regem (`mockups/regem-mister-marketing.html`, com o plano da PC11 em `docs/plano-mister-marketing.md`) |
| PC4 · Produtos e datas | **Parte 1 (28/11/2026; migration 0171):** o ranking dos produtos pelo código do Regem, em `GET /v1/content/products`, com a função `plano_conteudo` desligada. **Parte 2 (28/11/2026; sem migration):** as datas e as tendências pelo Pulso, em `GET /v1/content/dates` (D-PC-50 e D-PC-51). O Pulso fica desligado até a ligação do Liame ser criada no console do Pulso. **Ajuste pela D-PC-35 (28/11/2026):** o item sem o código do Regem fica fora do ranking, e "apareceu" é só a legenda do post |
| PC1 · Raio-x por código | **Parte 1 (28/11/2026; sem migration):** a leitura até 300 publicações ou 12 meses com a função `plano_conteudo` (D-PC-6), os números em lotes de 60 por volta e a regra de reler com o mínimo de 20 horas. **Parte 2 (28/11/2026; sem migration):** os números do raio-x (§5.1) em `GET /v1/content/instagram-xray`, com os pedidos da loja por hora. **Parte 3 (28/11/2026; sem migration e sem mudança no servidor):** a página Minha marca › Raio-x do Instagram (P48, D-PC-30), aberta pelo cartão com os três números em Minha marca, com Lite e Pro, os estados da leitura e, no fim, os produtos para o conteúdo pelo código do Regem, com os destaques e o "sem código" (D-PC-35). A PC2 (as imagens) e a identidade visual ficam para depois |
| PC5 · O plano | **Parte 1 (28/11/2026; migration 0172):** o pedido no servidor (`content_plan`, `content_plan_item`), pedir, ver e cancelar, e as regras R1 a R7 (`conteudo/regras.ts`). **Parte 2 (28/11/2026; migration 0173):** o Estrategista monta o calendário (a tarefa `estrategista_conteudo`, a fila, a conferência pelas regras, pelo Compliance e pelos números, e a avaliação gravada); liga com a rodada da avaliação com modelo de verdade e a rota de modelo. **Parte 3a (28/11/2026, sem migration):** aprovar com um clique (D-PC-22, com o hash do que a pessoa viu), recusar, tirar e voltar item (D-PC-23) e encerrar o plano que passou do fim. **Parte 3b (28/11/2026; migration 0174):** trocar item por uma de 3 alternativas do Estrategista, conferidas como o calendário, até 20 por plano (D-PC-23). **Parte 4 (28/11/2026; sem migration e sem mudança no servidor):** a tela do P47: o cartão do plano na Agenda, a gaveta "Planejar conteúdo" e a página Agenda › Calendário de conteúdo (`/agenda/plano`), com o resumo, as regras conferidas, o calendário semana a semana, tirar, voltar e trocar item, "Foto a produzir" e aprovar com um clique, recusar e cancelar. As peças e o lote da semana ficam para a PC6, e o ajuste do plano, para a PC8. **A rota de modelo (30/11/2026; migration 0182):** a 7ª e a 8ª rodada pagas da avaliação aprovaram com 28 de 28, com o mesmo prompt (`estrategista.conteudo` v3; as oito rodadas custaram US$ 6,22); a tarefa `estrategista_conteudo` passa a chamar o Sonnet 5.5, esforço baixo, só nos Estados Unidos, até 8.000 tokens de saída e US$ 0,15 por chamada. Sem a função `plano_conteudo` ligada, nada muda. **O calendário semana a semana (02/12/2026; migration 0189; §7.6):** a correção de produção do plano de 28 dias com 40 peças da Mister Burgers, cortado pelo limite de saída nas quatro tentativas: o calendário é montado por partes, uma por semana, com o mix repartido pelo código, o que as partes de antes puseram como já agendado, a conferência por parte e no calendário inteiro e cada parte gravada antes da próxima (`content_plan_part`); o gateway grava `resposta_cortada` e marca o erro, a semana cortada vira as duas metades (uma vez) e a metade cortada encerra o plano com a mensagem do corte; o custo de cada chamada soma ao plano na hora; a falta de resposta do serviço de IA tem mensagem própria. O mesmo prompt, a mesma rota e o mesmo teto. **A meta proposta pelo código (07/12/2026; sem migration, sem IA; D-PC-15; P47):** `GET /v1/content/plans/goal-proposal` dá uma proposta por objetivo, a média das 4 semanas completas até ontem da conta do Instagram (a do raio-x) mais 20%, com a base e o período, ou o motivo de não propor; o pedido recusa a meta em outra métrica (422 `meta-fora-do-objetivo`) e o alvo que não é maior que zero (422 `meta-invalida`), os dois no serviço e antes de gravar — o contrato do pedido aceita o que aceitava antes, sem quebra (V97; as respostas novas da meta com texto no lugar de `enum`, V23), e guarda o alvo e a base; o realizado, do primeiro dia do plano até ontem no fuso da loja, sai no detalhe (`goal_progress`) e no bloco E do resumo do Mister pela mesma função (`meta-do-plano.ts`, V74). Na tela, "A meta" na gaveta "Planejar conteúdo", "Meta" no resumo do calendário e a meta no cartão do plano. **O plano na semana da Agenda (07/12/2026; sem migration e sem rota nova; P47 e P50):** as peças que ainda não viraram post, tracejadas, com a situação das Peças da semana e o caminho para a peça, e as campanhas do plano no dia delas. Ficam de fora o Mês e o Feed do P47 (detalhes em `andamento.md`) |
| PC7 · Carrossel no trilho | **Parte 1 (28/11/2026; migration 0175; base §2.2 reconferida no mesmo dia):** o servidor. O "Novo post" aceita o carrossel de 2 a 10 fotos prontas de Fotos (`items`), com a função `plano_conteudo`, só no Instagram e na Página, como post (sem Story e sem o pacote); no Instagram, todas recortadas na proporção da primeira (4:5 em pé, 1:1 quadrada ou deitada), cada uma na posição escolhida, os contêineres das fotos, o do carrossel com a legenda, a situação e uma publicação na cota; na Página, as fotos inteiras sem post e o `feed` com as fotos em `attached_media`; o pedido em Aprovações e o hash da aprovação levam as fotos; a nova tentativa não publica duas vezes (a legenda no Instagram, o texto nos posts da Página); tentar de novo, mudar a hora e tirar das redes servem ao carrossel. A tela (o novo post com várias fotos, a prévia e a aprovação) fica para a parte 2. **Parte 2 (29/11/2026; sem migration e sem mudança no servidor; sem protótipo próprio, nos padrões das gavetas e das prévias e na contagem "1/N" do P47):** a tela. "Carrossel" em "O post leva", só com a função ligada (pela lista dos planos) e fora do Story; de 2 a 10 fotos de Fotos, na ordem, com subir, descer e tirar, e o recorte de cada uma na proporção da primeira, com o quadro como o da foto única; só o Instagram e a Página. "Como sai": no Instagram, uma foto por vez, com a contagem e os pontos; na Página, as fotos inteiras. Cada recusa do servidor vai ao campo dela (a de uma foto, à foto daquele lugar; a função desligada desliga a opção, com o motivo). Na Agenda, o cartão com a capa e "Carrossel · N fotos" e a gaveta com as fotos na ordem; em Aprovações, a prévia e as fotos na ordem. A PC7 está completa |
| PC6 · As peças | **Parte 1 (29/11/2026; migration 0176; D-PC-3, D-PC-22, D-PC-24 e D-PC-25):** o servidor. A vez de cada semana do plano aprovado (`content_plan_week`, de segunda a domingo no fuso da loja) abre 5 dias antes dela; a que começa em menos de 5 dias quando o calendário é aprovado abre na aprovação (o lote em até 24 horas). O Social media prepara a peça de cada item pelo caminho dos posts dele (a tarefa `social_post`, com o mesmo prompt, o mesmo contexto e a mesma conferência; o item do plano no lugar do item da pauta), e a peça vira o post na Agenda e o pedido `post_publicar` em Aprovações, em nome de quem aprovou o calendário; o custo de IA vai ao plano. Foto → post de foto; carrossel → a foto do item e as de Fotos do mesmo produto (de 2 a 5, livres pela R4), e com menos de 2 vira foto, com o motivo; Reels → um vídeo de Fotos; Story → a mídia sem texto, montada pelo código. A "Foto a produzir" vai até a véspera do lote (na semana da aprovação, até a véspera do item às 14h) e chega por `POST /v1/content/plans/{id}/items/{itemId}/photo` (a PC3 ligará sozinha); sem ela no prazo, o Social media usa outra de Fotos livre pela R4, e sem nenhuma que sirva o item sai, com o motivo. O lote fica em `GET /v1/content/plans/{id}/pieces` e se aprova de uma vez pelo `POST /v1/actions/approve-batch`, que passa a aceitar as peças de um plano aprovado (e só elas); tirar uma peça é recusar o pedido dela. Nada sai sem aprovação. Os modelos com as cores da marca e a capa do Reels esperam a PC2; a tela "Peças da semana" (P47) fica para a parte 2. **Parte 2 (29/11/2026; sem migration e sem mudança no servidor; P47 estados 18 e 19):** a tela. A página Agenda › Peças da semana (`/agenda/pecas`), uma por semana: cada peça com a hora, o formato, a situação (no plano, preparando, esperando a foto, esperando a aprovação, aprovada, saiu, tirada, fora, barrada, não saiu, com o motivo em palavras) e, na pronta, a prévia de cada canal como sai (o texto, a foto, o vídeo, o Story e o carrossel); quem aprova post marca as peças e aprova o lote de uma vez com a chave de acesso ou o código do app (`approve-batch`, tudo ou nada; a recusa volta à peça certa) e tira uma peça (recusa o pedido dela, com a confirmação na linha); a que espera a foto entra depois, sozinha. No calendário aprovado, "As peças, semana a semana", com a situação do lote (esperando, preparando, chegou, aprovado) e o caminho para as peças, e, em "Foto a produzir", a situação da foto pela peça e "Marcar a foto que chegou" (uma foto de Fotos), para quem cria post. Ficam de fora o "Outro texto" e editar a peça; os modelos com as cores da marca e a capa do Reels seguem esperando a PC2. **O "Outro texto" (07/12/2026; sem migration, sem prompt novo e sem mudar o contexto do agente; D-PC-23; P47):** `POST /v1/content/plans/{id}/items/{itemId}/other-text` (`campanhas.operar`, auditado em `plano_conteudo.outro_texto`): a peça pronta que espera a aprovação, fora do Story, no calendário proposto ou aprovado, volta à fila da semana, e o Social media escreve de novo pelo caminho de sempre, com o mesmo prompt e o mesmo contexto; conta uma troca no teto de 20 por plano; o pedido dela sai de Aprovações (cancelado com o motivo `outro_texto`), e o texto escrito à mão e a decisão saem do item. As recusas vêm antes da primeira gravação (V86). Na tela, "Outro texto" em cada peça que o servidor aceita (a mesma regra, V74), com a confirmação na linha |
| PC8 · Medir e ajustar | **Parte 1 (29/11/2026; migration 0177; D-PC-27 e D-PC-28):** o servidor. Cada item publicado é medido pelo código, sem IA, em 48 horas e em 7 dias, e o Story antes de 24 horas (a medida pede a leitura à rotina dos números na marca), contra a conta no mesmo formato: a mediana do alcance e a média por mil alcançados do raio-x, sem o próprio post; o Story e os pedidos pelo link, pelas medidas anteriores da marca. "Acima" e "abaixo" com 20% ou mais; sem a base, o número sem selo; sem o número, "sem número" com o motivo. O relatório da semana em `GET /v1/content/plans/{id}/report`. Toda segunda às 9h, no fuso da loja, o ajuste proposto (`content_plan_adjustment`) com as regras do "o que mudar" (o formato abaixo da conta por 3 semanas perde espaço, a hora que rendeu mais ganha espaço, o tema que foi bem volta com outra foto), só nas semanas cujo lote ainda não abriu e conferido pelas regras R1 a R7; aprovado com um clique (o hash do calendário aprovado é recalculado e registrado) ou recusado, e sem resposta expira na segunda seguinte. O aviso do fim do plano na Atenção, 5 dias antes do último dia, sem o próximo pedido. **Parte 2 (29/11/2026; sem migration; P47 estados 23 a 26 e 28):** a tela. No calendário aprovado, o selo do resultado em cada item que saiu ("Acima da conta", "Na média da conta", "Abaixo da conta", "Medindo", "Sem a base", "Sem número" com o motivo) e, na gaveta do item, "O resultado" (a métrica × 48 horas × 7 dias × a conta × a situação, o Story com a medida de antes de 24 horas, a régua; cartões no estreito); a faixa "O ajuste da semana espera a sua decisão" com o caminho para a página, e a do fim do plano, que o detalhe do plano passa a trazer pronto (`end_notice`, a mesma regra da Atenção), com "Planejar as próximas semanas". A página Agenda › Ajuste do plano (`/agenda/plano/ajuste`, com Lite e Pro): o que a semana mostrou, as regras com a nota, as mudanças com o antes e o depois, as semanas que não mudam, o mix, até quando vale, aprovar com um clique (sem código: o ajuste não publica nem gasta) e recusar, com cada 409 em palavras, "Entrou" ou "Ficou de fora" depois de aprovado e os anteriores. O ajuste proposto entra na Atenção (`plano_conteudo_ajuste`), com o caminho para a página: o ajuste segue a Agenda, e não Aprovações como o P47 dizia. E os dois achados da parte 1: a medida não usa mais o número de antes da marca quando a leitura da Meta volta vazia (ERR-256), e o Story pede só as métricas que ele tem (ERR-257). A PC8 está completa no que não depende de outra parte (o carrossel "O melhor do mês" montado por código fica de fora). **Correção de 15/12/2026 (ERR-321; sem migration):** a publicação deixa o Story fora da fila da leitura (D-A6-130), e o pedido da medida só adiantava o canal que já estava nela: a medida de antes de 24 horas fechava sempre sem número. O pedido passa a pôr na fila também o Story do plano, e o leitor o tira dela de novo depois de cada leitura, até a medida pedir a seguinte; sem efeito na produção (a `stories` segue desligada) |
| PC2 · Raio-x das imagens | **Parte 1 (29/11/2026; migration 0178; D-PC-7 e D-PC-32; P48, estados 1, 2 e 7):** o servidor. A parte 0 mediu e escolheu as bibliotecas (§12.5): o **tesseract.js** com o português do pacote (em duas passadas) no lugar do PaddleOCR, e a paleta e o pHash escritos sobre o sharp. As miniaturas das publicações que a PC1 lê (até 300 ou 12 meses) passam pelo worker, sem IA: a vez de cada publicação (`instagram_media_image`, uma por publicação; volta à fila só se a mídia mudou), o download só do endereço da Meta pela proteção de SSRF, com o teto de tamanho, de pixels e do tempo da leitura de texto (a que passa sai com o motivo, sem segurar a fila), a imagem descartada depois das contas e o tempo e a memória de cada uma anotados. O que sai, em `GET /v1/content/instagram-xray/images`: a situação da leitura, a paleta da marca, os modelos que se repetem (o mapa de cores e o lugar do texto; a mesma imagem de novo pelo pHash), o texto na arte contra o alcance da conta e a identidade proposta, com o contraste de cada par conferido (4,5:1; a cor que não alcança usa a tinta legível e avisa). **Parte 2 (29/11/2026; migration 0179; D-PC-31 e D-PC-32; P48, estados 11 e 12):** a identidade visual no dossiê, no servidor. Minha marca ganha a parte "Identidade visual" (as cores por papel, os modelos que a marca usa, com o nome que a pessoa der, e as observações de estilo), guardada em cada versão do dossiê (o conteúdo na versão 2 do contrato; a 1 abre sem a parte). A proposta do raio-x vira a sugestão do sistema para a parte (a coluna nova `proposal`), refeita quando o raio-x muda (a pendente antiga fica `substituida`) e que não volta depois de decidida, em `GET /v1/brand-dossier/visual-identity`; confirmar como veio ou corrigir é `PUT` na mesma rota (o Dono e o Administrador, sem o código do app; com a função desligada, 409), com versão nova, auditoria, 409 e mescla entre duas pessoas, e a resposta traz o contraste de cada par e a tinta que o modelo usa onde a cor não alcança, sem barrar (D-PC-32). Salvar o dossiê inteiro não muda a identidade. A identidade fica fora do texto dos funcionários de IA (o hash não muda). A leitura única das cores para os modelos (`coresDosModelosDaMarca`) fica pronta para a parte seguinte. **Parte 3 (29/11/2026; sem migration e sem mudança no servidor; P48, estados 1, 2, 7, 11, 12 e 14):** a tela. Em Minha marca › Raio-x do Instagram, "As imagens" (lendo, com cada passo e a releitura de minuto em minuto; pronto, com a paleta, os modelos que se repetem e, no Pro, o texto na arte e o tempo e a memória por imagem; falhou; o erro com "Tentar de novo") e a identidade visual: a proposta com a prévia do modelo e o contraste medido, "Confirmar" (na hora, sem o código do app), "Corrigir" (a gaveta com a cor de cada papel pela paleta, pelo seletor de cor e pelo código, o contraste conferido na hora com a conta do servidor, os modelos com o nome e as observações; o 409 com a mescla) e "Descartar"; a confirmada, com a versão e quem confirmou; quem só vê, sem os botões. Em Minha marca, a parte "Identidade visual" junto das outras, com o caminho para o raio-x e as versões. A tela não promete o que ainda não existe: os modelos ainda saem com as cores de hoje do Liame, e os funcionários de IA não leem a identidade (as divergências com o P48 em `andamento.md`). **As cores nos modelos (29/11/2026; sem migration; D-PC-11 e D-PC-32; P48, estado 12; a linha da PC6, "os modelos com as cores da marca"):** os vídeos montados pelo Liame saem com as cores da identidade confirmada, com a função `plano_conteudo` ligada. Um mapeamento só (`videoPalette`, em `packages/contracts`), que o modelo do Remotion e a prévia da tela usam: o fundo atrás da foto ou do vídeo, a faixa "Novidade" e a pílula do preço, com as letras na tinta que a identidade mandou (a legível onde o par não alcança 4,5:1); o título, a chamada e a legenda ficam nas caixas do Liame. O contraste é uma regra só (`modelContrastPairs` e `modelLegibleOrLiame`, em `packages/contracts`), para o servidor, o vídeo e a tela: onde nem a tinta legível alcança 4,5:1 (a cor de meio-tom, como o cinza #777777), aquele papel volta à cor de hoje do Liame, com o aviso e o número medido, sem barrar a confirmação; os números vão com uma casa cortada para baixo (4,48 sai "4,4:1"). O serviço de montagem lê as cores na hora de montar (`coresDosModelosEmUso`: a identidade confirmada, com a função conferida a cada leitura) e as põe no pedido do modelo; a capa do vídeo sai do mesmo pedido, com elas; a auditoria do pronto as guarda; nenhum vídeo é reaproveitado (sem chave nem hash: os já montados não mudam). `GET /v1/video-montages` manda as mesmas cores para a prévia (`colors`), e `GET /v1/brand-dossier/visual-identity` diz se os vídeos as usam agora (`used_by_models`), para a tela dizer o que é verdade. Desligada a função, os vídeos voltam às cores de hoje do Liame, e a identidade fica no dossiê. Sem as cores, o vídeo sai pixel a pixel como antes (os quadros renderizados conferidos); com elas, a fumaça do CI confere os pixels da faixa e do preço na capa. Ficam para as partes seguintes: a IA nas 30 miniaturas (D-PC-7, D-PC-33), a capa do Reels montada por código (hoje a capa é um quadro do próprio vídeo, que já sai com as cores) e o carrossel montado por código com as cores. **Parte 4 (30/11/2026; migration 0180; D-PC-7 e D-PC-33; P48, estados 8 a 10; §5.3):** a IA nas miniaturas, desligada por padrão e com o preço ao lado. O Dono ou o Administrador liga por marca (`POST /v1/content/instagram-xray/style/enable`, com a auditoria do preço visto e do calculado), vendo antes o preço estimado (o maior pedido possível, pela tabela de preço do Liame: pelo modelo da rota ou, sem rota, pelo mais caro da tabela) e, depois da primeira leitura, o medido. O código escolhe até 30 miniaturas (os 5 melhores e os 5 piores pelo ranking do raio-x, um post de cada modelo que se repete e o resto do ranking, um de cima e um de baixo, sem repetir) e escreve no contexto os números de cada uma, o que ele conta das 30 e a legenda sem o @ de outros perfis; o worker baixa cada miniatura do endereço da Meta pelo caminho seguro da parte 1, reduz a 512 px em JPEG e manda ao Social media (a tarefa `estilo_das_miniaturas`, o prompt `social.estilo`), sem guardar a imagem. A resposta (o estilo das fotos, os temas com a frequência em palavras, o tom das legendas e o jeito da marca, cada item com as miniaturas que o mostram) passa pela conferência: o formato, as referências que existem, nenhum número fora do que o código escreveu, nenhum link, dado pessoal nem descrição de quem aparece; a recusada conta em Sua equipe, anota o custo e tenta uma vez a mais. A leitura sai ao ligar e a cada 30 dias; "Ler de novo" vale uma vez por semana (a rota recusa antes, com a data). A descrição vira as observações da identidade proposta (a confirmada não muda sozinha); desligar a apaga e tira as observações da proposta. A tela (`GET /v1/content/instagram-xray/style`): o diálogo de ligar com o preço, a leitura em andamento, a descrição com os posts citados por link e o custo, "Ler de novo" e "Desligar"; quem não é Dono nem Administrador vê sem os botões. **A rota de modelo da tarefa não entrou:** nasce numa migration própria depois das duas rodadas pagas da avaliação gravada (20 casos, `evals/estilo_das_miniaturas`) aprovadas pelo dono; até lá, ligar é possível, mas a leitura fica "ainda não liberada", sem baixar nada e sem custo |
| PC3 · Biblioteca inteligente | **Parte 1 (30/11/2026; migration 0181; D-PC-36 e D-PC-37; P48, estados `fotos`, `fotos-avisos`, `fotos-envio` e `fotos-gaveta`):** a biblioteca de Fotos por código, sem IA e sem custo, com a função `plano_conteudo`. O worker analisa cada foto e cada vídeo de Fotos uma vez (a do envio na frente da fila; as que já estavam, atrás, em lotes de 10): a impressão digital pela conta da PC2, a luz e a nitidez (os limiares medidos em fotos geradas pelo sharp, §12.6) e o tamanho pela regra que Fotos já tinha; o vídeo, pela capa. As quase iguais, pela régua da PC2 e achadas pelo banco (os pedaços do pHash num índice), viram um grupo, e a R4 do Estrategista, do ajuste do plano e das peças da semana trata o grupo como a mesma foto (a do grupo que saiu põe as outras para descansar os 21 dias; o carrossel não leva duas). O uso de cada foto (o post, o carrossel, o Story, o vídeo montado, quando e o selo da medida do plano), "foi bem / foi mal" e até quando ela descansa, em `GET /v1/brand-photos` (`quality`, `usage`). As correções da pessoa, que vencem e não voltam sozinhas: "Não é igual" (`POST /v1/brand-photos/{id}/not-similar`) e "A foto está boa" (`POST /v1/brand-photos/{id}/looks-good`), para quem muda Fotos. A tela: os avisos e o uso no cartão, o filtro, o aviso ao enviar e a gaveta. **Parte 2 (30/11/2026; sem migration; D-PC-37, segunda metade, e D-PC-39; P48, estado `fotos-produzir` e os textos de `fotos-gaveta`):** a escolha automática do plano (o Estrategista do calendário, a troca de foto do ajuste e a escolha das peças da semana: a substituta e as fotos a mais do carrossel) deixa de lado a foto com aviso de luz, nitidez ou tamanho em aberto, com a análise feita e sem a marca "a foto está boa", e a que foi mal (a última medida decidida abaixo da conta), sem prazo: só a pessoa a traz de volta, escolhendo-a e ela saindo de novo na média ou acima; a quase igual e a foto ainda sem análise entram; a regra é uma só (`motivosDeLado`, `fotosDeLadoNaEscolha`), no `where` antes do teto, e a gaveta de Fotos diz "O plano não escolhe esta foto sozinho; você pode escolher." pelo mesmo motivo (`usage.left_out`). A aba "A produzir" de Fotos: cada item do calendário aprovado com a "Foto a produzir" que ainda espera a mídia é um pedido (`GET /v1/brand-photos/to-produce`, quem vê Fotos), com o que mostrar, o formato, o prazo das peças (D-PC-24), o porquê e o caminho para o calendário; sai da lista com a foto ligada, a peça feita, o item fora do plano e a hora que passou. "Enviar a foto" (o envio que já sabe o pedido liga a foto quando ela entra e é conferida) e "Escolher de Fotos" ligam a foto ao pedido (`POST /v1/brand-photos/to-produce/{id}/photo`, quem muda Fotos e o plano: `fotos.enviar` e `campanhas.operar`), com a R4 e a quase igual, a recusa com o motivo e a auditoria; a ligação é a mesma de "Marcar a foto que chegou" no calendário (que passou a conferir a R4 também), e a peça que esperava a foto volta para a fila. No calendário aprovado, a "Foto a produzir" que falta leva ao pedido. **Parte 3 (30/11/2026; migration 0183; D-PC-38; P48, estado `fotos-instagram`):** trazer do Instagram para Fotos, sem IA, com as funções `fotos`, `videos` e `plano_conteudo`. Na aba "Do seu Instagram", quem muda Fotos (`fotos.enviar`) traz um post ("Trazer para Fotos", `POST /v1/brand-photos/instagram/{mediaId}/import`) ou todos os que dá dos 50 que a aba mostra ("Trazer todos os que dá (N)", `POST /v1/brand-photos/instagram/import-all`, um pedido e uma gravação), com a auditoria `fotos.trazer_do_instagram`; o pedido vai para a fila do worker na própria linha (`brand_photo_import`), um post de cada vez: o post pedido à Meta na hora, o carrossel item por item, a foto baixada só do endereço da Meta pela proteção de SSRF, com o teto de 10 MB conferido enquanto chega e o tipo pelos bytes, e guardada como a enviada (a mesma conferência, a cópia em JPEG com até 2.048 px, a miniatura, a chave de objeto, o prazo e o expurgo), com a origem (`brand_photo_import_item`) e a fila da análise. O Reels com música do Instagram e o vídeo ficam de fora, com o motivo (a capa do vídeo de Fotos sai do navegador: o vídeo fica para depois); o mesmo arquivo que já está em Fotos não entra (o item fica "já está", com a foto), o mesmo post não é trazido duas vezes, e o post que o Liame publicou com uma foto de Fotos já está lá. O resultado do post de origem (o alcance contra a mediana da conta no formato, pela régua da medida do plano) e a data dele contam como o primeiro uso da foto na R4 (o Estrategista, o ajuste, as peças e a ligação), no "foi bem / foi mal" e na lista de usos. A tela: a situação de cada post debaixo do cartão, a nota das contas, a faixa "Trazendo N posts para Fotos" e, na gaveta da foto trazida, a origem com o link. A Política e os Termos 9.4 passam a falar das fotos trazidas. Ficam para as partes seguintes: o vídeo do Instagram (com a capa no servidor), os trechos de vídeo (parte 4), as etiquetas, a busca e o aviso "com pessoas" com o SigLIP2 (parte 5, depois da medida, com o "Pedir esta foto" da busca sem resultado). **Parte 4 (30/11/2026; migration 0184; P48, estado `fotos-video`; §12.7):** os trechos de cada vídeo de Fotos, pela troca de cena e pelo som, sem IA e sem custo, com a função `plano_conteudo`. Cada vídeo é lido uma vez pelo serviço de montagem (`liame-render`, o ffmpeg que vem com o Remotion, onde já moram a cópia do Instagram e os quadros dos cortes), na fila da análise da PC3 (a linha de `brand_photo_analysis`: o do envio na frente, os que já estavam atrás, abertos pela rotina da biblioteca): a imagem reduzida ao lado menor de 320 px, a 5 quadros por segundo, e o som em PCM, com as contas no Node (o `scdet`, o `ebur128`, o `select` e o `astats` não existem no ffmpeg do Remotion; só o `silencedetect`). O trecho começa na troca de cena (a nota do `scdet` a partir de 10, ou a da cor a partir de 25), tem de 1 a 12 s (o curto se junta, o longo se divide) e até 100 por vídeo; o som (forte, médio, baixo ou sem som) pela força em dBFS no miolo do trecho; o movimento ("Mais movimento" a partir de 70, "Calmo") pela parte da imagem que muda; e a miniatura de um quadro do meio, pequena, na mesma leitura (o `split`), guardada ao lado do vídeo e apagada com ele. Os trechos ficam em `brand_photo_segment` (um por linha), em `GET /v1/brand-photos/{id}/segments` (quem vê Fotos). A falha passageira espera 10 minutos, 1 hora e 4 horas e fica `nao_leu`; o arquivo que não abre, `nao_abre`; a vez interrompida para de voltar depois de 7 tentativas (`nao_deu`); desligada, espera 6 horas sem gastar tentativa. A tela: na gaveta do vídeo, "Os trechos (pela troca de cena)", com a linha do tempo, "Trecho N" com a miniatura, o tempo, o som e o selo (no Pro, os números), a nota e "Montar um vídeo com este", que abre "Montar um vídeo" nos Melhores momentos com o vídeo escolhido; os estados lendo, uma cena só, sem som e falhou. A frase de cada trecho (a do P48) espera as etiquetas da parte 5; os quadros da Z16 seguem em fatias iguais (trocar pede uma rodada do eval `social_cortes`) |
| PC9 · Campanhas do plano | **Parte 1 (01/12/2026; migration 0185; a função `campanha_nova` segue desligada; sem tela nova, o P42 como referência):** impulsionar a foto e o carrossel já publicados, pelo caminho do Reels da X5, parte 6 (D-A4-46). O guia "Use Posts as Instagram Ads" da Meta, relido em 30/11/2026 (v27.0, base §20.2), aceita o post do feed com uma foto, um vídeo, um carrossel ou um Reels e o Story ativo, recusa o post do Instagram TV e dá os mesmos motivos de recusa para todos (a música protegida e os elementos interativos, como os filtros), sem regra própria do carrossel. Em Fotos › Do seu Instagram, a gaveta da foto e a do carrossel ganham o bloco "Campanha nova na Meta" com "Usar como base de um anúncio", que abre a mesma gaveta da campanha nova, agora "Campanha a partir de uma foto" (ou "de um carrossel"), com as palavras de cada tipo; Aprovações diz o tipo do post. No servidor, `POST /v1/new-campaigns` aceita o Reels, a foto e o carrossel do Instagram ligado à Página (a regra é uma só, `instagramKindForCampaign`, no contrato, para o servidor e a tela); o vídeo do feed fica de fora (`tipo-de-post-nao-aceito`: a leitura não o separa do post do Instagram TV, que a Meta recusa) e o Story não está na leitura (`reels-nao-encontrado`). A campanha guarda o tipo do post (`instagram_media_kind`, 0185; `instagram_kind` na resposta, sem quebra do contrato); o estado aprovado leva o tipo; na criação, antes de tudo, a mesma pergunta `boost_eligibility_info` para todo post (o "não" encerra sem criar nada) e o criativo com `source_instagram_media_id`. A elegibilidade antes do botão não entrou: a leitura da PC1 não traz o campo (detalhes em `andamento.md`). **Partes 2 e 3** (as sugestões, a campanha do destaque e as campanhas no resumo): o protótipo **P50 aprovado pelo dono em 30/11/2026** (`mockups/prototipo-campanhas-do-plano.html`), com as decisões D-PC-52 a D-PC-65 na recomendada. **Parte 2 (01/12/2026; migration 0186; as funções `plano_conteudo` e `campanha_nova` seguem desligadas; P50):** as sugestões, por código, sem IA e sem a Meta (D-PC-52 a D-PC-58, D-PC-62, D-PC-63 e D-PC-65). A rotina das sugestões, de 3 em 3 horas por marca, sugere "Impulsionar o que foi bem" (o Reels, a foto ou o carrossel de 24 horas a 7 dias depois de publicado, ainda sem campanha e sem a recusa da Meta, entre os 20% melhores dos últimos 50 posts lidos pelos envios e salvos por mil alcançados, ou com 3 pedidos confirmados pelo link do post) e o produto do cardápio pelo ranking da PC4 (o anúncio sai de um post medido: o produto pede o post antes), com no máximo 2 abertas e 3 novas por semana no fuso da loja, na ordem do pedido, do engajamento e do cardápio; "Agora não" (o post não volta; o produto, em 28 dias) e "Desfazer"; "Usar a sugestão" abre a gaveta do P42 preenchida (o objetivo pelo plano, R$ 6 por dia por 5 dias dentro do teto por campanha e do que sobra do mês, o raio), e o pedido confere o post de novo e congela a origem e o porquê no pedido de Aprovações e na campanha. O cartão fica no Calendário de conteúdo e, sem plano aprovado, na Agenda; a linha "Sugestões de campanha · N" no cartão do plano; "De onde veio" em Aprovações. O que não coube (o "Pedir a foto" e o "Pôr no próximo ajuste" do cardápio, a Meta consultada antes do botão) fica em `andamento.md`. **Parte 3 (01/12/2026; migration 0187; as funções `plano_conteudo` e `campanha_nova` seguem desligadas, e o cupom só sai com a escrita no Regem ligada; P50):** a campanha do destaque, o cupom exclusivo e as campanhas no resumo do plano, por código, sem IA (D-PC-53, D-PC-59, D-PC-60, D-PC-61, D-PC-63 e D-PC-64). Com destaque (produto, oferta ou evento) ou o objetivo "Divulgar um produto", o calendário ganha, no começo da semana da escolha, "Campanha · escolhe o melhor post da semana": na segunda às 9h, no mesmo laço do ajuste da semana, o código escolhe entre os posts do destaque da semana anterior que a Meta deixa impulsionar (o Story fora), os "Acima da conta" na medida de 48 horas, com o desempate por pedidos e depois pela diferença; a escolhida vira a sugestão `destaque` (uma por plano; entra sempre e não conta na semana), e sem post acima a escolha passa para a semana seguinte, até a última segunda dentro do plano; até a escolha, os posts do destaque não viram "Impulsionar o que foi bem". Na campanha do destaque de oferta, o cupom só da campanha, com o mesmo desconto do cupom do Regem que a oferta cita, vai no mesmo pedido de Aprovações e no link do anúncio (o cardápio do Regem põe o cupom no carrinho); ele nasce no Regem só na execução aprovada, antes da campanha na Meta, e é desativado se a campanha não nascer; sem a ligação que cria cupom, o link rastreado, e a tela diz por quê. No cartão "O plano", "Campanhas do plano"; o cartão "As campanhas do plano" com a verba, os pedidos, a receita, o custo por pedido, o retorno, o cupom, a situação e o ritmo da semana (`GET /v1/content/plans/{id}/campaigns`); a gaveta "Como o melhor post do destaque foi escolhido". Os Termos 2.6 corrigidos (o Liame cria a campanha nova e a de teste, pausadas). O que não coube (a campanha no dia da Agenda, o alcance por campanha) fica em `andamento.md`. **A PC9 está completa.** **As sobras do P50 (07/12/2026; sem migration, sem chamada nova à Meta):** a campanha do plano no dia dela, na semana da Agenda (as do plano no ar, pausadas ou que terminaram, a do destaque marcada), e o alcance e a frequência de cada campanha no cartão "As campanhas do plano" (`reach` em `GET /v1/content/plans/{id}/campaigns`): o alcance de 30 dias mais recente da leitura de Resultados (`reach_30d`) e as impressões dos anúncios dela na mesma janela, sem gravar nada; só quando a campanha começou dentro da janela (senão, nulo: o alcance lido não seria o da campanha inteira). "Pedir a foto" e "Pôr no próximo ajuste" seguem fora: não há um destino que já exista (detalhes em `andamento.md`) |
| PC10 · O resumo para o Mister (Liame) | **Feita (01/12/2026; migration 0188; a função `resumo_mister` nasce desligada, além da `plano_conteudo`; D-PC-12 a D-PC-14 e D-PC-40 a D-PC-49; o contrato é o da PC11a do Regem):** os blocos A a I por código, nunca pela IA, cada um pela função da tela que mostra o número (V74): A do calendário e das peças; C dos pedidos e da receita pelo link dos posts do plano (`pedidosDosPosts`) e dos usos do cupom do plano; D do cartão "As campanhas do plano" (D-PC-64), em centavos; F de Fotos (o que entrou, as peças paradas e "A produzir"); G das datas e tendências dos próximos 14 dias; H das regras do "o que mudar" do ajuste que espera a decisão e das sugestões de campanha abertas, cada uma com o número e o link pronto da tela do Liame (D-PC-47); I dos avisos (a conta desconectada, a publicação que falhou, a aprovação vencendo, o plano acabando). **Ficam de fora até haver o número:** B (o Regem pede os seguidores ganhos e as visitas ao perfil, que o Liame não lê) e E (o realizado da meta, D-PC-15, não é calculado em nenhuma tela). O que nunca vai (§9.2) fica fora pelo formato e pela régua do texto do Regem (o nome com telefone, e-mail, @ ou endereço é trocado pelo do código). O envio: o resumo da semana na segunda às 07:00 no fuso da loja (P49), a atualização do dia (A, C e I) e os avisos na hora, abertos e fechados pela chave; uma loja ligada = um resumo (D-PC-42; a loja de referência da marca: a primeira do Regem conectada); a fila durável na própria linha, idempotente pela loja, o tipo e a referência, com a resposta do Regem conferida e gravada (`gravado`/`ignorado`; o 403 `permissao-retirada` para a loja até a credencial mudar, sem alarde; o 409 e o 422, recusa visível para a distribuição). O clique do Regem passa a pedir `marketing.resumo.enviar` (D-PC-40, opcional lá). Detalhes e o que falta da distribuição em `andamento.md`. **O B e o E (07/12/2026; sem migration):** o B vai com o que existe: os seguidores ganhos pela série diária do Instagram da marca (`social_follower_daily`, a leitura do último dia do período menos a do dia anterior a ele) e as visitas ao perfil sempre nulas (a métrica `profile_views` saiu da Graph API em 08/01/2025, base §20.2), cada nulo com o motivo; o E vai com o realizado da meta pela função da tela (`meta-do-plano.ts`, V74). **O plano acabando (AG0, B4 e B5 do plano dos agentes da DMS; 16/12/2026, sem migration e sem mudar o formato):** o prazo de quando o aviso começa fica num lugar só (`DIAS_DO_AVISO_DO_FIM`), e a faixa do calendário mostra o texto do servidor para quem lê, sem escrever o número; o plano acabando que volta depois de fechado (o próximo pedido recusado, cancelado ou que falhou) vai ao Regem como caso novo, com a referência do episódio seguinte, uma vez por volta; o último dia escrito e as 9h da loja são do Regem (`integracoes/regem.md` §2.7) |
| PC11 · O marketing no Mister (Regem) | **Completa no Regem.** PC11a: #1595 (a permissão `marketing.resumo.enviar`, a rota e a tabela `marketing_resumo`, só na nuvem, migration 541 de lá). PC11b: #1670 (migration 558 de lá). PC11c: #1679, squash 1297062a, de 07/12/2026, sem migration: os cinco avisos do grupo "Marketing (Liame)", que só correm com `MISTER_MARKETING=1` na API do Regem (o dono liga), o cartão no Resumo do Mister e "Parar de receber o resumo" em Aplicativos conectados |
| Revisão · A IA cria com você (seção 18) | **Proposta em 02/12/2026**, a pedido do dono, com as decisões D-PC-66 a D-PC-82 seguidas na recomendada. O protótipo P51 (versão 2) foi aprovado pelo dono em 04/12/2026. As entregas PC12 a PC16 seguem num ramo só, numa PR (regra do dono de 02/12/2026). O primeiro plano real montado por partes (04/12 a 31/12, 39 itens, US$ 0,22) é a medida de partida: 16 itens viraram "Foto a produzir" e 2 Reels receberam foto (a R8 nova). **PC12, parte 1 (03/12/2026; migration 0190; sem tela e sem mudar prompt):** a R8 por código no calendário (o Reels com foto vale como montagem com a função `video_montado`, a marca `montagem` em `content_plan_item.template`; sem ela, vira "Foto a produzir" com o pedido de vídeo), na troca e no ajuste da semana; a peça do Reels com foto pede o vídeo montado (Z15) com 3 a 8 fotos do produto pela fila que já existe (o modelo "Combo", 9:16, um pedido por item, `video_montage.plan_item_id`, no limite do dia da marca), espera sem gastar tentativa e sai com o vídeo, ou segue o "sem vídeo que sirva" quando não deu; a R4 conta as fotos de dentro do vídeo montado; os vídeos e os Reels da própria conta do Instagram entram em Fotos pelo caminho do vídeo enviado (a capa da Meta, a duração, a análise), e o que vem sem o arquivo fica de fora com o motivo (D-PC-69). **PC12, parte 2 (04/12/2026; migration 0191; sem tela, sem IA e sem mudar prompt):** (a) o Reels com os melhores trechos (Z16) na peça da semana: com `video_montado` e `video_momentos`, o Reels com foto pede primeiro os trechos dos vídeos do mesmo produto (`brand_photo_segment`, 15 s, pela régua `conferirCortes`, o modelo "Os melhores momentos", até 4 vídeos, a R4 de cada vídeo de origem), depois as fotos montadas (a parte 1) e por fim o "sem vídeo que sirva"; o mesmo vale para o "A produzir" de Reels vencido; (b) a conferência do material (18.3) por código: `POST /v1/content/plans/material-check` (só lê, sem auditoria, `campanhas.operar`) conta por formato o que sai com a mídia da marca, o que o Liame monta, as ajustadas com IA (0 até a PC15) e o que falta, com o motivo, e os posts do Instagram que ainda podem vir para Fotos, à parte; no pedido do plano, `material_choice`: `montar_e_pedir` (o padrão, o de antes) ou `montar_com_o_que_tem` (o mix ajustado antes do Estrategista, mantendo o total quando dá, e o "de → para" em `content_plan.mix_changes`). O Story com um trecho fica para depois (o modelo pede de 2 a 6 cortes). Ficam para as partes seguintes: os objetivos múltiplos, as telas, os níveis de IA e o pedido para a IA. **PC13 (05/12/2026; migration 0192; sem tela e sem mudar prompt; D-PC-74 e D-PC-76; tudo atrás da função nova `criacao_ia`, que nasce desligada):** (a) as peças junto do calendário: com o calendário `proposto`, a rotina das peças abre todas as semanas de uma vez, como a da aprovação (`first_week`), com a mesma peça, a mesma ordem, as mesmas esperas, o custo, os limites, o teto de IA e o ledger de sempre; a "Foto a produzir" de cada item vai até a véspera dele às 14h (também no "A produzir"), o pedido da peça espera até a hora do item (nunca encurta) e a peça guarda a versão das regras de texto (`piece_rules_version`); a função desligada depois faz a semana esperar (`criacao_ia_desligada`); a peça do calendário que espera não se aprova sozinha nem no lote (409 `peca-fora-do-calendario`); recusar ou cancelar tira os pedidos de Aprovações e descarta as semanas na mesma transação; tirar, trocar e o ajuste da semana refazem só a peça do item que muda (o ajuste pula a peça aprovada, `peca_aprovada`, e a R4 dele não conta a peça do próprio item como uso de antes). Custo a mais estimado (as peças são as mesmas, só mais cedo): de US$ 0,17 a 0,30 num plano de 28 dias com 40 itens (as peças refeitas pelo ajuste e pelas trocas, cerca de US$ 0,014 cada), e até uns US$ 0,28 no plano recusado depois das peças feitas; os vídeos seguem o limite do dia. (b) "Aprovar e agendar N itens" (`POST /v1/content/plans/{id}/approve-and-schedule`, `acoes.aprovar`): a chave de acesso ou o código pela mesma confirmação do lote, cada item com o `plan_hash` do pedido da peça, conferido numa transação (409 `itens-recusados` com a lista, nada agendado e a confirmação não gasta), o item que espera o material de fora (aprovado depois pela mesma rota), a repetição sem agendar de novo nem pedir o código, uma linha de auditoria (a contagem e os ids) e o que ficou de fora contado por motivo (`left_out`); a função desligada dá 409 `funcao-desligada`. (c) A conferência antes de publicar o post agendado por ela (`piece_approved_at`): o produto à venda (a R7, pela mesma lista; nula enquanto o Liame não lê o cardápio do Regem, e então não barra), a mídia em Fotos, a conta conectada e a versão das regras; o que falhou para o post (o aviso de hoje do post que não sai) e fica na peça (`piece_checked_at`, `piece_check_failed`, `pre_publish_check` nas peças). A mídia e a conta já valem para todo post na hora de sair; o produto à venda e a versão das regras valem só para estes, e a recomendação é seguir assim, só com `criacao_ia` (o post de uma pessoa não guarda a versão das regras nem o código do produto). A migration vai à nuvem pelo executor oficial (`migration-nuvem.sh`), com o CI verde e antes do merge. Jurídico: Termos 2.6 e Política 7.14 (README jurídico, linha de 05/12/2026); o Contrato não muda. **As telas da PC12, parte 2 (05/12/2026; sem migration e sem mudar o servidor; o P51):** na gaveta "Planejar conteúdo", depois do mix, a conferência do material (`material-check`, pedida de novo 350 ms depois de o período ou o mix mudar, e só a leitura mais nova vale): a linha "O material dá para X das Y peças…", a barra de cada formato com o número escrito ao lado e o motivo do que falta, os posts do Instagram que ainda podem vir para Fotos à parte, a marca sem nada em Fotos, e o erro com "Tentar de novo" (o erro não impede pedir o plano); faltando material, "Como seguir" com as três saídas e o selo "Recomendada" (D-PC-70): "Montar e pedir o material" é o padrão marcado (`montar_e_pedir`), "Montar com o que tem" mostra antes o mix ajustado que o servidor devolveu (`montar_com_o_que_tem`) e "Mandar o material agora" vira "Abrir o envio de Fotos" (a página de Fotos da marca em outra aba; na volta, a conferência lê de novo); o 422 `material-insuficiente` mostra a frase do servidor com o botão "Mandar o material agora"; no resumo do calendário ("O plano"), a linha "O plano mudou o mix para caber no material: Reels 8 → 5, Carrossel 4 → 7" e, no pedido, "O material que falta". **As telas da PC13 (05/12/2026; sem migration e sem mudar o servidor; o P51; só com `criacao_ia`):** nenhuma rota diz a função, e a tela a lê pelas peças (no proposto, há peças; no aprovado, alguma agendada por `scheduled_at`); sem ela, a página fica como antes. No calendário de conteúdo, para quem aprova post, "Aprovar e agendar N itens" antes do "Aprovar o calendário" (o um clique fica): os itens com a peça pronta, cada um com o `plan_hash` da peça na tela (`approve-and-schedule`), pela mesma confirmação do lote (a chave de acesso ou o código do app), com o que fica de fora (esperando material, a peça sendo feita); depois, a faixa "N itens agendados" com o `left_out` por motivo (o só já agendado não é erro); o 409 `itens-recusados` com a lista item a item, nada agendado, o código não gasto e as peças lidas de novo. "As peças, semana a semana" e a página da semana no proposto apontam para "Aprovar e agendar" (sem "Ver em Aprovações" e sem o lote, que o servidor recusa por `peca-fora-do-calendario`). O item parado na conferência antes de publicar (§18.7, `pre_publish_check.failed`): na peça da semana e na gaveta do item, o aviso ("o post não sai, e nada muda sozinho", o que conferir e "faça um post novo na Agenda") e os quatro itens da conferência, passou ou falhou; no calendário, a etiqueta no item e a faixa do de hoje com "Ver o item". A nota `video_trechos` ("Vídeo montado com os melhores trechos dos vídeos do produto") vence a `video_montado` ("Vídeo montado com as fotos do produto"). Ficam para a PC14 em diante: decidir item a item (o "Resolver" do item parado: trocar, mudar o dia, tirar), a IA no material e os objetivos múltiplos. **PC14, parte 1: a decisão de cada item, no servidor (05/12/2026; migration 0193, sem `drop`; sem tela, sem IA nova e sem mudar prompt; §18.6 e §18.7; tudo atrás da `criacao_ia`, fora o motivo da recusa):** (a) cada item ganha a decisão (`content_plan_item.decision`: sem decisão, o padrão; `aceito`; `editado`; o recusado é o item tirado). Aceitar e desfazer um item (`POST /v1/content/plans/{id}/items/{itemId}/accept` e `.../unaccept`): só com a peça pronta e o item no calendário (409 `peca-nao-pronta`, `item-fora`); o já agendado não desfaz (409 `item-agendado`) e o editado não volta por aí (409 `edicao-nao-desfaz`). "Aceitar todos" (`.../items/accept-all`): uma instrução sobre o conjunto, só os itens sem decisão, com a peça pronta e ainda não agendados, e devolve os ids aceitos, para o "Desfazer" do aviso; desfazer vários (`.../items/unaccept`, os ids), também numa instrução. A "versão nova esperando" (D-PC-82) ainda não existe no servidor, e nenhum item a tem. Trocar volta o item para sem decisão. O aceite não muda o hash do calendário. A permissão é a `campanhas.operar`, a mesma das outras ações do item (tirar, trocar, a foto que chegou): aceitar, editar e recusar preparam o que a pessoa vai aprovar, e a aprovação de verdade continua no `acoes.aprovar` do "Aprovar e agendar", com a chave de acesso ou o código. O "Aprovar e agendar" (PC13) passa a levar só o item `aceito` ou `editado`: o sem decisão volta no 409 `itens-recusados`, com o motivo novo ("o item ainda não foi aceito nem editado: aceite ou edite antes de aprovar"). (b) Recusar é tirar com o motivo, opcional, com a função ligada ou não: um dos 5 códigos do P51 (`nao_combina_com_a_marca`, `nao_quero_este_produto_agora`, `imagem_nao_ficou_boa`, `dia_ou_hora_nao_servem`, `outro_motivo`) e o "Conte mais", até 300 letras, aparado, guardado no item como dado (não vai a nenhum modelo; na auditoria, só o código e se houve texto). Sem corpo, tudo como antes. Voltar o item apaga o motivo e devolve a decisão que ele tinha. O detalhe mostra o motivo (`removal`). O Estrategista ler os motivos fica para a rodada paga. (c) Editar à mão (`.../items/{itemId}/edit`, com o `content_hash` do calendário que a pessoa viu; 409 `plano-mudou` se ele mudou): o dia, a hora, o formato, outra mídia de Fotos, o texto do post, as hashtags (até 5, no fim do texto) e a capa do Reels (uma foto de Fotos ou um quadro do vídeo do item). Antes de gravar, o item inteiro passa de novo pelas conferências do calendário e da troca: o período do plano e a hora depois de agora, a função do Story e a dos vídeos, a mídia pronta da marca, a R8 (`midiaServe`), a R4 da foto escolhida pela pessoa (sem contar a peça do próprio item, ERR-277), as R1 a R3, R5 e R6 no calendário inteiro (com os outros itens que deixariam de passar), o tamanho do texto, as hashtags, a conferência do texto por canal (`conferirTextoDoPost`, a mesma das peças: o Compliance por código; o revisor de IA não roda aqui) e a capa (uma só, até 8 MB, o quadro dentro do vídeo). Qualquer recusa volta 422 `edicao-barrada`, campo a campo, e nada é salvo. Salvo, a decisão vira `editado` e a peça é refeita: com o texto da pessoa (`person_text`, até 2.200 letras), montada com ele, sem chamar a IA (US$ 0; a IA nunca o sobrescreve); sem ele, pelo Social media, como na troca (cerca de US$ 0,008 a 0,014 por item; o Story sai sem texto e não custa). O item já agendado perde a aprovação: o pedido aprovado é cancelado pelo mesmo caminho do "Cancelar" de Aprovações, sem publicar, e o item volta para "Aprovar e agendar"; a Meta que já recebeu o post dá 409 `post-saindo` e nada muda. Duas edições ao mesmo tempo: a segunda volta 409 `plano-mudou` (a trava do plano); a repetição do mesmo pedido devolve `changed: false`. Não entram nesta parte: o objetivo (os objetivos múltiplos ainda não existem), o link (o link do post é do sistema, D-A6-46; "sem link" pede uma opção no post e uma coluna), o corte do vídeo e a chamada na arte do Story (o Story sai sem arte e sem texto; precisam da montagem, PC15), o "Pedir alteração" e o "Usar o original" (PC15). (d) O detalhe do plano diz se a função vale para a marca (`creation_ai`), e a tela o lê em vez de deduzir pelas peças (sem o campo, deduz como antes). A conferência antes de publicar guarda o produto na falha da R7 (`pre_publish_check.product`: o código e o nome das vendas dos últimos 90 dias, quando há), e a tela o mostra no lugar de "o produto do post"; a hora da pausa o servidor não sabe (a lista do cardápio do Regem ainda não é lida, e a R7 é só a lista). O pedido da peça que sai de Aprovações pelo plano (tirar, trocar, voltar, o ajuste, recusar ou cancelar o plano, e o agendado que a edição cancela) leva o post junto: os canais dele passam a `cancelado`, e ele deixa de prender a foto (R4) e a hora (R2) (ERR-278). Custo: uma edição custa de US$ 0 (com o texto da pessoa, Story, ou o item ainda sem peça) a cerca de US$ 0,014 (a peça refeita pelo Social media); "Aceitar todos", aceitar e recusar não chamam a IA (US$ 0). A migration vai à nuvem pelo executor oficial (`migration-nuvem.sh`), com o CI verde e antes do merge. Jurídico: Política (o item "Uso do produto", 7.14 e 9; README jurídico, linha de 05/12/2026); os Termos e o Contrato não mudam. **PC14, parte 2: as telas de decidir item a item e três ajustes no servidor (06/12/2026; sem migration, sem mudar prompt nem o contexto dos agentes e sem mudar o contrato; §18.6; o P51; tudo atrás da `criacao_ia`, fora o motivo da recusa):** (a) no servidor: voltar um item tirado devolve só o `editado` (o aceito volta sem decisão: a peça é refeita, e o aceite valia para a de antes); o ajuste da semana que refaz a peça zera a decisão, como a troca, e pula a peça aprovada (`peca_aprovada`); o post de uma pessoa recusado, cancelado, vencido ou que falhou em Aprovações deixa de prender a foto (R4) e a hora (R2) do plano: a conta lê o pedido do post (`canalQueConta` e `postQueConta` em `fotos/biblioteca.ts`, a mesma régua de `situacaoDoPost`), o que vale também para os posts que já estão no banco (ERR-280); o 422 da reconferência diz o número que barrou e de onde vem o preço ("O texto traz "R$ 9,90", um preço que não está no item nem em Minha marca. O preço vem do cardápio, em Minha marca (Produtos e Ofertas): escreva o valor de lá ou tire o número."; o desconto e o número qualquer com frases próprias; o mesmo número só uma vez), e a barreira fica. (b) As telas, em Agenda › Calendário de conteúdo: o selo da decisão em cada item ("Sem decisão", "Aceito", "Editado por você", "Recusado"); "Aceitar" (só com a peça pronta) e "Desfazer o aceite" no item e na gaveta; "Aceitar todos (N)" no cabeçalho, com a faixa "N itens aceitos. Os que esperam material ou alteração ficam de fora." e "Desfazer" (manda os ids que o servidor devolveu); "Recusar" abre a gaveta na parte "Recusar e tirar do plano" (os 5 motivos e "Conte mais", até 300 letras, com o contador), e o recusado mostra o motivo e "Desfazer a recusa"; "Editar" num diálogo por cima da gaveta (o Esc fecha só o de cima): o dia e a hora pelo seletor nativo, o formato, o texto com o contador de 2.200, as hashtags, outra mídia de Fotos e a capa do Reels (a do vídeo, um quadro pelo segundo ou uma foto de Fotos); manda só o que mudou, com o `content_hash`; o 422 vira o topo ("A reconferência barrou N pontos; nada foi salvo.") e o erro de cada campo; o 409 `plano-mudou` lê de novo e mantém o que foi digitado; o 409 `post-saindo` diz que o post já está saindo; salvo, o aviso diz o que aconteceu com a peça e, se estava agendado, que ele saiu da agenda e volta para "Aprovar e agendar". "Aprovar e agendar N itens" leva só os aceitos e os editados ("Leva 3 aceitos e 1 editado por você, com a peça pronta"), e o sem decisão e o recusado entram no "fica de fora", contados. Uma ação por vez: o clique duplo não manda duas vezes e o botão espera a resposta. Sem a função, a página fica igual (o teste compara o HTML), com uma exceção: o motivo da recusa (o "Tirar" da gaveta abre a parte do motivo e o motivo guardado aparece no item tirado; o "Tirar" do cartão continua de um clique). Fora desta parte: "Pedir alteração", "Usar o original", "Voltar ao ajuste", o objetivo, o link, o corte e a chamada na arte (as diferenças do P51 em `docs/andamento.md`), "Sem link" (pendência) e ligar a função. Custo: nada novo (as telas usam as rotas da parte 1). Jurídico: nenhuma cláusula muda (README jurídico, linha de 06/12/2026). **PC15, parte 1: a marca de IA, "Usar o original" e "Ver e analisar" por código (06/12/2026; sem migration, sem IA nova, sem prompt novo e sem mudar o contexto dos agentes; L3, D-PC-77 e §18.6; o P51):** (a) a publicação: o post do Instagram cuja mídia a IA mexeu (a foto editada pelo DMS Graph, `brand_photo.edited_at`: a foto do post e do Story, a capa do Reels, qualquer foto do carrossel e uma foto de dentro do vídeo montado) sai com `is_ai_generated=true` no contêiner; no carrossel, só no contêiner dele, nunca nos itens; a nova tentativa manda o mesmo campo; derivado da mídia (`posts/midia-de-ia.ts`, uma regra só para a publicação, a Agenda, Aprovações e os itens do plano), sem coluna nova: o estado que a aprovação assina e o hash não mudam. O Story vai também [confirmar]; a Página não recebe nada novo [confirmar]. O post diz `ai_media` (Agenda e Aprovações), e o item do plano e a peça também (com a original, as opções e o pedido da edição). (b) As telas, com a função ligada ou não: o selo "Ajustado com IA" e "Marcado como IA no Instagram" no item do calendário, na gaveta, nas peças da semana, no "Aprovar e agendar" ("N de M"), no cartão e na gaveta da Agenda e no pedido em Aprovações; em Fotos, a gaveta da foto editada diz que o post com ela sai marcado. (c) Só com a `criacao_ia`: "Usar o original" na gaveta do item, pela mesma edição do "Editar à mão › outra mídia de Fotos" (a reconferência, o 422 sem salvar, a decisão `editado`, a peça refeita), com a recusa própria da original fora de Fotos (`ORIGINAL_SAIU`) e o botão desligado na tela; "O que foi feito" e o original ao lado; "Como vai sair" (a prévia do post da peça), "Por que este item?" com a fonte pelo código, o objetivo e o custo só com o que está gravado; e "O que o plano cobre" no calendário (o objetivo, a origem do material, os formatos, os produtos e as datas, contados pelo código). Ficam de fora: os níveis, a receita do Criativo, o Compliance da imagem, "Pedir alteração", "Refazer esta mídia", "Voltar ao ajuste", o pedido para a IA (na mídia e no plano), os objetivos múltiplos, a fonte de cada número do porquê e ligar a função (as diferenças do P51 em `docs/andamento.md`). Custo: nada novo (nenhuma chamada à IA). Jurídico: Termos 6.3 e Política 7.17 (README jurídico, linha de 06/12/2026, PC15). **PC15, parte 2: a IA no material (07/12/2026; migration 0196, sem `drop`; dois prompts novos aprovados nas rodadas pagas; §18.4, §18.5, §18.6 e §18.8; D-PC-71 e D-PC-82; o P51; tudo atrás da `criacao_ia`):** (a) o nível: "Como a IA pode usar o seu material?" no pedido do plano (`ai_level`: `originais` ou `ajustes`; nenhuma resposta vem marcada e a tela exige a escolha; sem o campo, `originais`, e o nível que mexe na mídia nunca começa sozinho; `ajustes` sem a função dá 409 `funcao-desligada` no campo) e o nível de cada item, na gaveta dele (`POST /v1/content/plans/{id}/items/{itemId}/ai-level`, `campanhas.operar`, com o `content_hash`; nulo volta ao do plano; `ajustes` só na foto do feed e no Story, 422 `nivel-fora-do-formato`; o nível não muda o hash do calendário). "Liberdade de criação" ainda não existe. (b) A rotina (`worker/midia-com-ia.service.ts`), na ordem da §18.5: o item em "Ajustes com IA", com a foto de produto pronta em Fotos, entra na fila; antes de qualquer gasto, a função, o Criativo ativo e o DMS Graph pronto para editar (ligado, conectado, com a permissão de editar e com franquia; sem ele, nada vai à IA nem ao Graph, e o motivo fica no item); o Criativo da mídia escreve a receita (`criativo.midia` v4: a luz, o fundo, o enquadramento do formato e um pedido curto ao editor), o código a confere (`conferirReceita`, L6) e pede de novo uma vez; o DMS Graph edita a foto original; o Compliance da imagem compara o antes e o depois (`compliance.imagem` v2: o produto, a pessoa e o texto novo, L1 e L2); e o código decide. Passou: a foto ajustada entra em Fotos, marcada como editada e com a original guardada, e toma o lugar da original no item ainda sem peça nem decisão (com peça ou decisão, chega ao lado da atual). Barrou: a original fica, e o ajuste não entra em Fotos. Cada passo grava no item o que fez (`ai_work`: a situação, o motivo, a explicação, a receita conferida e o que o Compliance achou); o worker que cai no meio devolve o item à fila; o custo de IA vai ao registro de uso pelo gateway, como toda chamada; a peça da semana espera a vez da IA na foto. (c) "Refazer esta mídia" com o "Pedido para a IA nesta mídia" (`POST .../media-redo`: até 200 letras, conferidas pela mesma régua do pedido da foto antes de gastar; 5 por item e 40 por plano, reservados na gravação; a chave de cada pedido não conta duas vezes; a edição parte sempre da original, e a versão nova chega ao lado da atual) e "Ficar com esta" (`POST .../media-choice`: a nova pela mesma edição do "Editar à mão › outra mídia de Fotos", com a reconferência; a atual fica, e a nova segue em Fotos). Na trilha, só as contagens e o tamanho do pedido, nunca o texto. (d) As telas: a pergunta no pedido do plano, depois da meta (as duas respostas, "Recomendada" em "Ajustes com IA" e o custo de agora, com a franquia do DMS Graph, ou o porquê de a IA não editar) e, na gaveta do item, "A IA nesta foto" (o nível do item em botões, o que a IA fez em cada situação, a receita em palavras no Lite e com a ferramenta no Pro, as duas versões lado a lado com "Ficar com esta" e o pedido com o contador de 200 letras e o porquê de "Refazer" desligado). As rodadas pagas aprovaram as duas rotas duas vezes seguidas, por cerca de US$ 1,31 no total (`evals/README.md`). Custo: perto de US$ 0,014 de IA por foto ajustada (a receita e a conferência), mais a franquia de imagem do DMS Graph (perto de R$ 0,30 por foto). Jurídico: Termos 6.5 e 9.4, Política 7.20 (e as linhas do uso do produto, da guarda e do Google), Contrato de Dados, Anexo I e Anexo III (README jurídico, linha de 07/12/2026, PC15 parte 2). Ficam de fora: a foto ajustada pela R4 (ERR-282); "Liberdade de criação" com o recorte do fundo, a legenda pela fala, a voz, o carrossel e o Reels; o "Pedir alteração" e o pedido para a IA no plano (D-PC-81); o Criativo sugerir a IA no nível "Só os originais"; e ligar a função. **PC16, parte 1: as contas de referência e o padrão do nicho, por código (06/12/2026; migration 0194, sem `drop`; sem IA, sem prompt novo e sem mudar o contexto dos agentes; §18.3, §18.16 e D-PC-68; o P51; tudo atrás da `criacao_ia`):** no pedido do plano, até 5 contas de referência (`reference_accounts`), conferidas campo a campo (422 `contas-de-referencia`, nada salvo; sem a função, 409 `funcao-desligada`); o worker lê cada uma pelo Business Discovery da Meta, sem segurar o Estrategista e nunca com a imagem nem o vídeo, e guarda só a situação, os seguidores, as publicações e o padrão calculado por código (a parte de cada formato, os posts por semana, as faixas de hora no fuso da loja, as medianas por formato e as hashtags), por 90 dias desde a leitura; na tela, o campo na gaveta "Planejar conteúdo", a linha do andamento e o bloco "O padrão do nicho" no resumo do plano. O Pesquisador e o Estrategista ainda não leem os números (a parte 2, com a rodada paga). Jurídico: Política 6.1 e a tabela de guarda, e o Anexo I do Contrato de Dados (README jurídico, linha de 06/12/2026, PC16) |
| Revisão · O plano completo (seção 19) | **Aprovada pelo dono em 14/12/2026** (proposta em 12/12/2026), a pedido dele, com as decisões D-PC-83 a D-PC-96 seguidas na recomendada, o protótipo P51 (versão 3) e as rodadas pagas desta frente até US$ 15. A PC17 (os Stories no pedido), que corrige um defeito do que está no ar, saiu antes, numa PR própria (14/12/2026); as entregas PC18 a PC21 seguem num ramo só, numa PR |

## 18. A IA cria com você (revisão do fundamento, 02/12/2026)

**O pedido do dono (02/12/2026, duas mensagens).**
- A IA vira o apoio da criação e da publicação da divulgação, seja qual for o objetivo.
- O plano é feito pelos agentes que o Liame já tem, e "criar é criar tudo":
  - analisar o material que já existe: Fotos e os posts do Instagram, uma base grande para entender o nicho;
  - pedir o que faltar;
  - entregar o plano completo, já com o material.
- O plano aceita mais de um objetivo; hoje só um é possível.
- O plano pergunta se a IA pode ajustar alguns materiais ou se usa só os originais.
- Sempre que usar IA, existe a opção de dar a ela liberdade de criação, com ferramentas e bibliotecas abertas, para criar os vídeos, as fotos e o resto.
- Depois de o plano ser apresentado, a pessoa pode, em qualquer item gerado:
  - olhar e analisar;
  - aceitar, editar ou recusar;
  - dizer o que mudar;
  - pedir a exclusão ou a alteração.

**O que o primeiro plano real mostrou** (02/12/2026, Mister Burgers, de 04/12 a 31/12; lido na nuvem só para contar):
- **O calendário veio na primeira tentativa** (com a correção da §7.6): 5 partes, 39 itens, US$ 0,22.
- **Só 23 itens têm material.** 16 viraram "Foto a produzir": 5 dos 8 carrosséis, 4 dos 8 Reels, 1 das 4 fotos e 6 dos 19 Stories.
- **Dois Reels (12/12 e 26/12) receberam uma foto**, e a peça do Reels só aceita vídeo (`midiaServe`). O calendário não confere o tipo da mídia pelo formato, então esses dois também vão para "A produzir" quando a semana abrir.
- **A biblioteca tem 21 fotos de produto e 1 vídeo.**
- **As ferramentas que fariam o material já estão ligadas na Mister Burgers, e o plano não usa nenhuma:**
  - o vídeo montado com fotos (`video_montado`, Z15);
  - os melhores trechos de um vídeo (`video_momentos`, Z16);
  - a edição da foto pelo DMS Graph (`dms_graph_fotos`, F4).

### 18.1 O fundamento, antes e agora

| | Antes (D-A6-82, R5, §14) | Agora |
| --- | --- | --- |
| O papel da IA | Escreve, enxerga e decide. A imagem e o vídeo saem montados por código sobre a mídia real | **Cria com a pessoa.** Escreve, enxerga, decide, monta, ajusta e cria, no nível que a pessoa escolher (18.4) |
| Como o plano chega | O calendário; as peças chegam 5 dias antes de cada semana | **Completo.** Cada item com a peça pronta para ver: o texto e a mídia como vão sair |
| Quando falta material | O item vira "Foto a produzir" | Usa, nesta ordem: o que a marca tem, o que o código monta, o que a IA ajusta ou cria. Só o que nenhum dos três resolve vira pedido de material (18.3) |
| Objetivo | Um | Até três, com a parte de cada um (18.2) |
| Depois de apresentado | Aprovar ou recusar o calendário; tirar, voltar e trocar um item | Ver, analisar, aceitar, editar, recusar, excluir e **pedir alteração com as próprias palavras**, item a item, no calendário e no material (18.6) |

**Os limites que não mudam** (valem em todos os níveis):

- **L1 · O produto vendido é o de verdade.**
  - A comida, a bebida e a embalagem mostradas como produto à venda vêm da foto ou do vídeo real da loja.
  - A IA mexe no que está em volta: luz, cor, fundo, cenário, enquadramento, composição, texto, movimento e som.
  - A IA nunca mexe no produto: ingrediente, tamanho, quantidade, cor ou aparência.
  - Foto de comida que não corresponde ao que se vende engana o cliente. As fontes (base §20.6):
    - CDC, art. 37, §1º e §3º: a publicidade enganosa, inclusive por omissão;
    - CONAR, art. 27, e Anexo H, item 1.8: sabor, tamanho e conteúdo apresentados corretamente;
    - Guia de Influenciadores do CONAR de 2026, item 1.3.1: as regras valem para o conteúdo "gerado, editado" com IA e proíbem as simulações que enganem sobre os atributos do produto.
  - A imagem sem produto (fundo, textura, arte de uma data, ilustração) pode ser criada do zero no nível "Liberdade de criação".
- **L2 · Pessoas de verdade não são inventadas nem alteradas.**
  - A IA não cria pessoa com aparência real e não mexe no rosto ou no corpo de uma pessoa real.
  - A foto com pessoas segue a autorização da empresa (Termos) e o aviso da biblioteca. As fontes (base §20.6): o Código Civil, art. 20; a Constituição, art. 5º, X; e o CONAR, art. 34, que pede autorização prévia e expressa para usar a imagem de pessoa viva.
- **L3 · Tudo o que a IA mexeu fica marcado.**
  - No Liame: o selo ("Ajustado com IA" ou "Criado com IA"), o original guardado ao lado e o que foi feito, em palavras simples.
  - **Na publicação, o Liame marca o post como IA.** Vai o `is_ai_generated` (a autodeclaração do uso de IA na API do Instagram) em todo post cuja mídia a IA ajustou ou criou. No carrossel, ele vai no contêiner, porque não vale nos itens de dentro. **No ar desde a PC15, parte 1 (06/12/2026):** a foto, a capa do Reels, o carrossel (só no contêiner) e o vídeo montado com uma foto ajustada dentro; a nova tentativa manda o mesmo campo.
  - **O Story:** a referência de `/{ig-user-id}/media` (v27.0) não diz se o parâmetro vale para `media_type=STORIES` [confirmar]. O Liame manda também no Story (o parâmetro é do endpoint), e confere no primeiro Story real com foto ajustada.
  - **Por quê:** desde 02/12/2026, a Meta tira das recomendações do Instagram e do Facebook o conteúdo de IA realista que sai sem o rótulo. Marcar protege o alcance. O conteúdo só editado mostra o "AI info" no menu do post, e não em cima dele.
  - **A lei brasileira:** nenhuma norma em vigor obriga o aviso. O PL 2338/2023 está na Câmara, e a nota 6 do guia do CONAR diz que o guia não cria esse dever. O que obriga é não enganar (L1). As fontes estão na base §20.6.
  - **A Página do Facebook:** o campo equivalente fica [confirmar]. Até lá, quem rotula é a detecção da Meta, e o Liame não manda nada novo à Página (a PC15, parte 1, não mudou o post da Página; a tela diz isso na frase da marca).
- **L4 · Nada sai sem uma pessoa aprovar.** É o trilho de sempre: só o aprovado, uma vez só.
- **L5 · O custo aparece antes.**
  - A estimativa vai no pedido e o gasto real fica no plano (D-PC-29).
  - A parte paga nasce desligada, com o preço ao lado (a regra do custo mínimo).
  - O teto da empresa (`ai_budget`) e a franquia do DMS Graph são conferidos antes de cada chamada.
- **L6 · Liberdade não é programa livre.**
  - A IA escolhe e combina as ferramentas de um **catálogo**: as bibliotecas abertas que rodam no Liame e as ferramentas do DMS Graph (18.8).
  - O código confere os parâmetros e executa. A IA nunca escreve nem roda programa.
  - Por quê: o material que a IA lê (legendas, comentários, posts de outras contas) pode trazer instrução escondida. Com o catálogo fechado, o pior caso é uma peça ruim, que a pessoa recusa, e não um servidor tomado.
  - Ferramenta nova entra no catálogo por código.

### 18.2 Mais de um objetivo

- **Até 3 objetivos por plano**, da lista de hoje: força da marca, engajamento, seguidores, divulgar um produto.
  - Cada objetivo tem a sua **parte do plano, em %**.
  - O Liame sugere a divisão pela análise, por exemplo 60% engajamento, 25% divulgar o TRIO 08 e 15% seguidores; a pessoa muda.
  - "Deixar o Liame sugerir" continua.
- **O mix** sai da tabela da R3, pesada pela parte de cada objetivo. O raio-x corrige como hoje.
- **Cada item continua com um objetivo** e a métrica dele (§7.2). A medida da PC8 já é por item. O relatório da semana, o ajuste e o resumo do Mister passam a mostrar o resultado **por objetivo**.
- **O destaque** (produto, oferta ou evento) continua um só por plano. O objetivo "Divulgar um produto" usa o produto do destaque.
- **As campanhas que nascem do plano** seguem o objetivo do item de origem (D-PC-56).

### 18.3 O material primeiro: a conferência antes do calendário

Antes de o Estrategista montar o calendário, o código conta o material, sem IA e sem custo:

1. **O que a marca tem**, por formato:
   - as fotos e os vídeos de Fotos que servem (pela qualidade, pela R4 e pelo produto ligado);
   - os trechos dos vídeos longos (PC3, parte 4);
   - os posts da própria conta no Instagram que podem entrar na biblioteca: as fotos (PC3, parte 3) e agora também **os vídeos e os Reels**, quando a API entrega o arquivo. O `media_url` do vídeo vem, menos quando o áudio é protegido ou licenciado (inclusive o da biblioteca do Instagram) ou o vídeo foi marcado por direito autoral. Esses ficam de fora, com o motivo (D-PC-38; base §20.6).
2. **O que o código monta com isso, sem IA:**
   - o carrossel, com 2 a 10 fotos (PC7);
   - o **Reels com 3 a 8 fotos**, pelo vídeo montado (Z15, `video_montado`);
   - o Reels com os melhores trechos (Z16);
   - o Story, com uma foto ou um trecho;
   - a capa.
3. **O que a IA ajusta ou cria**, no nível escolhido (18.4): a foto escura ou de fundo poluído, o enquadramento que não cabe no 9:16, a legenda pela fala.
4. **O que falta de verdade** vira o **pedido de material**. Para cada foto ou vídeo a fazer, o pedido diz:
   - o que mostrar;
   - o formato;
   - um exemplo tirado dos melhores posts da própria marca;
   - o prazo: até a véspera do item, às 14h. É a D-PC-24 revista: sem o lote da semana (D-PC-74), vale a regra que ela já dava para a 1ª semana.

**A análise do nicho.**
- Além do raio-x da própria conta (PC1 e PC2), a pessoa pode indicar até 5 **contas de referência** (concorrentes ou inspirações). O Pesquisador olha essas contas pelo Business Discovery da Meta (base §20.6):
  - só contas profissionais, pelo @;
  - os campos públicos da conta (seguidores, número de posts) e das mídias (legenda, comentários, tipo, data, visualizações);
  - as permissões `instagram_basic`, `instagram_manage_insights` e `pages_read_engagement`, as do raio-x [confirmar no app];
  - o limite de chamadas da plataforma.
- Ele lê só os números públicos, os formatos, a frequência, os horários e os temas das legendas, para achar os padrões do nicho.
- As imagens e os vídeos dessas contas **nunca** entram no plano nem na biblioteca, porque são de outra pessoa.
- **Na PC16, parte 1 (06/12/2026), quem lê é o código do Liame, não o Pesquisador** (§18.16): só os números públicos, os formatos, a frequência e os horários; a legenda serve só para contar as hashtags e não é guardada. As permissões foram medidas na conexão ativa em 06/12/2026. O Pesquisador (os temas das legendas, pela IA) e o Estrategista usando o padrão ficam para a parte 2, com a rodada paga.

**Antes do calendário, a pessoa vê o resultado numa linha.** Por exemplo: "O material dá para 31 das 40 peças: 21 com o que você tem, 6 montadas pelo Liame, 4 ajustadas com IA. Faltam 9." Há três saídas:
- **Montar com o que tem** (a recomendada quando faltam poucas): o mix se ajusta ao material, e o plano diz o que mudou.
- **Montar e pedir o material:** os itens sem material ficam "esperando material" até o prazo (D-PC-24). Se o material não chegar, entra outra mídia que sirva; se nenhuma servir, o item sai.
- **Mandar o material agora:** abre o envio de Fotos, e a conferência roda de novo quando a pessoa volta.

### 18.4 Como a IA pode usar o material: três níveis

A pergunta "Como a IA pode usar o seu material?" vai no pedido do plano e vale para o plano inteiro. Cada item pode mudar o nível na gaveta dele.

**No ar desde a PC15, parte 2 (07/12/2026, migration 0196; só com a `criacao_ia`):** "Só os originais" e "Ajustes com IA", com a foto do feed e do Story (o carrossel e o Reels ficam com os originais, e a gaveta diz por quê); nenhuma resposta vem marcada, e o pedido sem o campo vale "Só os originais". "Liberdade de criação", o pedido para a IA no plano e a sugestão do Criativo no nível "Só os originais" ainda não existem.

| Nível | O que faz | Ferramentas (18.8) | Custo da mídia |
| --- | --- | --- | --- |
| **Só os originais** | A mídia como está. O código só recorta para o formato, comprime, põe a marca e monta: o carrossel, o vídeo com fotos, os trechos e a capa com as cores da marca | sharp, Remotion (Z15), ffmpeg, os modelos do Liame | Nenhum: roda na CPU da VPS |
| **Ajustes com IA** | Tudo do nível anterior, mais: luz e cor, fundo limpo, borda completada para caber no formato, tirar o que distrai (nunca do produto), legenda pela fala e os melhores trechos escolhidos pela IA | `editar_imagem` do DMS Graph (Google), recorte do fundo, whisper.cpp, Z16 | Perto de R$ 0,30 por foto editada pelo Graph, da franquia de imagem da empresa (dividida com o Regem). O resto roda na VPS |
| **Liberdade de criação** | O Criativo faz a receita de cada peça como quiser, dentro do catálogo e dos limites L1 a L6. Por exemplo: cenário novo em volta do produto real, Reels com fotos em movimento e transições, arte de uma data, carrossel composto, narração, música (depois de conferida a D-PC-16) e imagem sem produto criada do zero (fundo, textura, ilustração) | Tudo do nível anterior, mais `criar_imagem` e a voz (`falar`) do DMS Graph, a música pela Audio API do Instagram e o Remotion com modelos livres. O vídeo criado pelo Graph (F3b) entra quando existir | A estimativa de cada plano, antes de pedir, com o teto (L5) |

- **O pedido para a IA no plano** (D-PC-81, pedido do dono de 02/12/2026):
  - é um campo opcional no pedido do plano, com até 500 letras;
  - a pessoa diz como quer o conteúdo: o tom, o que mostrar e o que evitar. Por exemplo: "tom divertido, mostrar o telão de led e o salão cheio, sem foto de bebida alcoólica";
  - ele orienta todos os agentes do plano (Pesquisador, Estrategista, Criativo e Social media), fica guardado no plano e aparece em "O que o plano cobre";
  - entra no pedido de cada agente como dado, depois das regras fixas;
  - só a parte que fere L1 ou L2 é recusada, antes de gastar, com o motivo (ex.: "faça o lanche parecer maior"); o resto do pedido segue.
- **O Criativo sugere onde a IA ajudaria**, mesmo no nível "Só os originais". Por exemplo: "Esta foto está escura. Quer que a IA clareie? (R$ 0,30)". A pessoa responde item a item, ou escolhe "Ajustar todas" ou "Usar os originais".
- **"Dar liberdade de criação" aparece sempre** que um nível com IA é escolhido, com o que a IA pode usar e o custo. A chave é o próprio terceiro nível (P51): ligada, vale "Liberdade de criação"; desligada, volta a "Ajustes com IA", e a IA só faz o que está na lista desse nível.

### 18.5 Quem faz o quê (revisa a §7.1 e a D-PC-2)

A equipe é a que o Liame já tem; nenhum funcionário novo.

| Quem | O que faz |
| --- | --- |
| **Pesquisador** | A análise do nicho: as contas de referência e a história da própria conta, em padrões com número |
| **Estrategista** | A conferência do material (com os números do código), o calendário com os objetivos e o pedido de material |
| **Criativo** | Ganha a mídia (hoje escreve o texto dos anúncios). Faz a **receita** de cada peça no nível permitido: qual mídia, qual ferramenta, com que parâmetros e qual modelo. Explica o que fez em palavras simples |
| **Social media** | O texto de cada peça, como hoje, agora junto do calendário |
| **Compliance** | As regras de texto de sempre e agora as da imagem. A IA enxerga o original e o resultado, e o Compliance barra o produto mudado (L1), a pessoa criada ou alterada (L2) e o preço ou a condição fora da oferta escrito na arte |
| **Código** | Confere R1 a R8 e a receita (as ferramentas do catálogo, os limites de tempo, tamanho e custo), monta a mídia na fila da VPS e no Graph, e confere de novo antes de publicar |
| **Analista e Gestor de tráfego** | Como hoje, agora por objetivo |

**A ordem:** Pesquisador (só se houver contas de referência) → Estrategista → Criativo → Social media → Compliance → código monta → o plano chega.

Cada passo grava o que fez antes do próximo, como as partes da §7.6. O worker que cai no meio continua de onde parou, sem refazer nem cobrar de novo.

**A R8 · Mídia do formato** (nova; corrige o que o primeiro plano real mostrou):
- O calendário confere o tipo da mídia pelo formato.
- O Reels com fotos só vale como montagem (o vídeo com fotos, Z15), que já existe no nível "Só os originais".
- O Reels com uma foto só, sem montagem, vira pedido de material.

### 18.6 Ver, analisar e decidir item a item

Pedido do dono na segunda mensagem. Cada item do calendário, e cada material gerado, tem estas ações:

- **Ver:**
  - a peça como vai sair: a prévia do feed, do Story e do Reels;
  - o original ao lado, quando a IA mexeu;
  - o que foi feito, em palavras simples;
  - o porquê, com o número;
  - o objetivo e o custo.
- **Analisar:**
  - no item, "Por que este item?": o porquê de hoje, com o número da fonte;
  - no plano, "O que o plano cobre": a parte de cada objetivo, os formatos, os produtos, as datas e a origem do material (da marca, montado, ajustado, criado, a pedir).
- **Aceitar:** um a um ou "Aceitar todos".
- **Editar à mão:**
  - o que se muda: o dia, a hora, o formato, o objetivo, o texto, as hashtags, o link, outra mídia de Fotos, o corte do vídeo e a capa;
  - o código confere de novo (R1 a R8 e o Compliance).
- **Pedir alteração:**
  - há dois campos, cada um com até 300 letras (D-PC-82, pedido do dono de 02/12/2026):
    - "O que mudar no texto ou na ideia", que vai ao Estrategista (a ideia, o formato ou o dia) ou ao Social media (o texto);
    - "O que mudar na imagem ou no vídeo", que vai ao Criativo. Exemplos: "foto mais quente", "vídeo mais rápido, na batida da música", "trocar o fundo por madeira";
  - só aquele item volta ao agente;
  - em cada mídia da peça, nos níveis com IA, há também o "Pedido para a IA nesta mídia", com até 200 letras (o `FOTO_EDICAO_PEDIDO_MAX` do contrato do Liame, o mesmo do pedido da edição de foto), e o botão "Refazer esta mídia";
  - a versão nova chega ao lado da anterior, e a pessoa fica com uma das duas;
  - o limite é de 5 por item e 40 por plano, com o custo de cada uma mostrado antes.
- **Usar o original:** desfaz o que a IA fez na mídia.
- **Trocar:** as 3 alternativas de hoje (D-PC-23) continuam.
- **Recusar e tirar do plano** (no P51, recusar e excluir viraram uma ação só):
  - o item sai do plano, com o motivo opcional;
  - o Estrategista lê os motivos nos próximos planos da marca;
  - "Desfazer" funciona até aprovar.

**O texto do pedido de alteração é da pessoa.** Ele entra no pedido ao modelo como dado, depois das regras fixas. O que contrariar os limites L1 a L6 é recusado antes de gastar. É o mesmo cuidado do pedido da edição de foto (D-A6-6, revista em 22/11/2026).

**O que já tem servidor e tela (PC14, parte 1, 05/12/2026, migration 0193; parte 2, 06/12/2026, as telas em Agenda › Calendário de conteúdo; PC15, parte 1, 06/12/2026, "Ver", "Analisar", "Usar o original" e a marca de IA; o detalhe na §17):**

- **Aceitar:** um a um, "Aceitar todos" (uma instrução) e o "Desfazer" (um e vários), só com a peça pronta. O "Aprovar e agendar" leva só o aceito e o editado. **Tela:** "Aceitar" e "Desfazer o aceite" no item e na gaveta, o selo da decisão em cada item, "Aceitar todos (N)" no cabeçalho com a faixa do "Desfazer", e "Aprovar e agendar" com "Leva N aceitos e M editados por você" e o sem decisão e o recusado no "fica de fora".
- **Editar à mão (na tela, o botão "Editar" da gaveta do item):** o dia, a hora, o formato, o texto, as hashtags, outra mídia de Fotos e a capa do Reels, com a reconferência (R1 a R8 e o Compliance por código, `conferirTextoDoPost`) e o 422 campo a campo, sem salvar nada; o número que a conferência barra vem na frase, com a origem do preço (Minha marca, Produtos e Ofertas). **Tela:** o diálogo "Editar" por cima da gaveta, com esses campos, o topo e o erro de cada campo. Ainda não: o objetivo (os objetivos múltiplos), o link (é do sistema, D-A6-46; "Sem link" fica como pendência), o corte do vídeo e a chamada na arte do Story (PC15).
- **Recusar e tirar do plano:** com o motivo opcional (os 5 do P51 e o texto de até 300 letras), com a função ligada ou não. Desfazer a recusa devolve só o `editado`: o aceito volta sem decisão, porque a peça é refeita e o aceite valia para a de antes (parte 2). **Tela:** a parte "Recusar e tirar do plano" na gaveta (também o "Tirar" da gaveta sem a função), o motivo no item recusado e "Desfazer a recusa". **O Estrategista ler os motivos fica para a rodada paga.**
- **Trocar:** volta o item para sem decisão; o ajuste da semana que refaz a peça também (parte 2), e pula a peça aprovada.
- **Ver (PC15, parte 1, 06/12/2026, sem migration e sem IA; só com a `criacao_ia`):** na gaveta do item, "Como vai sair" (a prévia do post da peça, pela mesma prévia da Agenda e de Aprovações; com a foto ajustada, o original ao lado, só a mídia), "O que foi feito" (das opções gravadas da edição e do pedido), "Por que este item?" com a fonte pelo código, o objetivo do plano e a métrica, e o custo só com o que está gravado ("Sem custo de IA" só no Story e no texto da pessoa; corrigido em 15/12/2026, ERR-320: depois da PC19 e da PC20, só no Story de vídeo, no Story tirado pelos Stories desligados e no texto da pessoa, nunca com a mídia criada para o item — ela não vem de Fotos e foi paga ali, com o custo gravado no item). **Ainda não:** a fonte exata de cada número do porquê (não fica guardada no item; só o Estrategista a daria) e o custo estimado de cada texto.
- **Analisar (PC15, parte 1; só com a `criacao_ia`):** o cartão "O que o plano cobre", contado pelo código: o objetivo (um só, hoje) e as métricas, a origem do material (da marca, montado, ajustado, criado, a pedir), os formatos com a origem, os produtos e as datas. **Ainda não:** a parte de cada objetivo (os objetivos múltiplos) e o pedido para a IA no plano.
- **Usar o original (PC15, parte 1; só com a `criacao_ia`):** na gaveta do item com a foto ajustada pela IA, pela mesma edição do "Editar à mão › outra mídia de Fotos" (a reconferência e o 422 sem salvar; a decisão vira `editado`); a original fora de Fotos é recusada com o motivo (`ORIGINAL_SAIU`), e na tela o botão já vem desligado com a frase. Com a original, o post sai sem a marca de IA. **Ainda não:** "Voltar ao ajuste" e o selo "Usando o original".
- **A marca de IA (L3; vale com a função ligada ou não):** o selo e "Marcado como IA no Instagram" no item, na gaveta, na peça, no "Aprovar e agendar", na Agenda e em Aprovações, e o `is_ai_generated` na publicação.
- Ainda sem servidor: "Pedir alteração", "Refazer esta mídia" e o "Pedido para a IA nesta mídia" (gastam IA; a rodada paga do dono).

### 18.7 A aprovação e a publicação (revisa D-PC-3, D-PC-22 e D-PC-25)

- **Uma aprovação só para publicar**, com a chave de acesso ou o código do app.
  - O botão é "Aprovar e agendar N itens" e leva tudo o que está aceito e pronto.
  - Os itens que esperam material ou alteração ficam de fora e são aprovados depois, sozinhos ou juntos.
- **Antes de cada publicação, o código confere de novo:**
  - se o produto ainda está à venda (R7; o Regem diz se está pausado);
  - se a mídia ainda está em Fotos;
  - se a conta continua conectada;
  - se a versão das regras é a mesma.

  Se algo falhar, o item para e avisa; nada muda sozinho.
- **O que muda depois de aprovado perde a aprovação**, como hoje. O ajuste da semana (PC8) chega como um pedido novo.

### 18.8 O catálogo de ferramentas

As licenças e as datas de cada item estão na base §20.6. Pela regra da §12.1, o Liame prefere o que roda em Node; o Python só entra se não houver jeito em Node.

**O que entra no catálogo:**

| Ferramenta | O que faz | Licença | Onde roda | Custo | Nível |
| --- | --- | --- | --- | --- | --- |
| **sharp** (já no Liame) | Recorta, comprime, ajusta cor e luz simples, compõe camadas e amplia (lanczos com nitidez) | Apache-2.0 | VPS | 0 | Só os originais |
| **Remotion e os modelos do Liame** (Z15, já ligados) | O vídeo com fotos, os trechos, o texto e as cores da marca, a capa | Grátis para empresa de até 3 pessoas (§12.2) | A fila do `liame-render`, na VPS | 0 | Só os originais, com os modelos do Liame. Liberdade de criação, com modelos compostos pela receita |
| **As peças do Remotion** | Ficam fora o `zoompan` e o `xfade` do ffmpeg do Remotion, que não vêm nele (base §20.7). Movimento sobre a foto, como o "Ken Burns", pelo `interpolate` do Remotion; transições pelo `@remotion/transitions`: 21 prontas, de fade, slide, wipe e flip a cross-zoom e film-burn; legenda por palavra (`@remotion/captions` e `install-whisper-cpp`); texto que cabe na caixa (`@remotion/layout-utils`); formas (`@remotion/shapes`); elementos animados em Lottie e Rive (`@remotion/lottie`, `@remotion/rive`) | A licença do Remotion, e MIT nas peças de legenda, texto e formas | VPS, dentro do `liame-render` | 0 | Só os originais, com os modelos do Liame. Liberdade de criação, nas receitas |
| **ffmpeg** (o do Remotion) | Corta, junta, põe em 9:16, normaliza o volume (`loudnorm`) e muda a velocidade (`atempo`). Ele foi compilado com poucos filtros, ~29 (base §20.7) | GPLv2+, chamado como programa à parte, sem ligar código (§12.2) | Linha de comando | 0 | Só os originais |
| **ffmpeg completo, à parte** (novo, PC15) | Os filtros que faltam ao do Remotion, todos LGPL: corte de cena (`scdet`), tirar o tremor (`deshake`), limpar o ruído da imagem (`nlmeans`) e do som (`afftdn`) e a cor da marca por LUT (`lut3d`) | Compilação LGPL. `hqdn3d` e `vidstab` ficam fora, porque são GPL | Linha de comando, na VPS | 0. Antes, medir o tempo na VPS | Ajustes com IA |
| **Mediabunny** | Lê os dados do vídeo e corta trechos sem recodificar. O Remotion está trocando o `media-parser` por ele | MPL-2.0 (aceita código fechado) | Node (`@mediabunny/server`); a codificação em Node fica [confirmar] | 0 | Só os originais |
| **web-audio-beat-detector** | A batida da música, para cortar no ritmo | MIT | Node pelo `node-web-audio-api` [confirmar] | 0 | Liberdade de criação |
| **Os melhores momentos** (Z16, já ligados) | Escolhe os trechos do vídeo longo | Código do Liame e a IA da Anthropic | VPS e IA | O da tarefa `social_cortes` | Ajustes com IA |
| **BiRefNet lite em ONNX** | Recorta o fundo do produto | MIT (código e pesos) | VPS, pelo `onnxruntime-node` (MIT) | 0 | Ajustes com IA |
| **whisper.cpp** | A legenda pela fala | MIT (os pesos do Whisper também) | VPS | 0 | Ajustes com IA |
| **`editar_imagem` do DMS Graph** (Google, já ligado) | Luz, fundo e cenário, sem mexer no produto | Serviço da DMS | DMS Graph | Cerca de R$ 0,30 por foto em 2K, da franquia | Ajustes com IA |
| **`criar_imagem` do DMS Graph** | Imagem sem produto: fundo, textura, arte de uma data | Serviço da DMS | DMS Graph | Da franquia [preço a conferir] | Liberdade de criação |
| **`falar` do DMS Graph** | A narração | Serviço da DMS | DMS Graph | [a conferir] | Liberdade de criação |
| **Audio API do Instagram** | A música do Reels (`audio_configuration{audio_id}`), desde 01/06/2026, só pelo login do Facebook | "Authorized for third party use"; o uso comercial e as regiões ficam [confirmar] (D-PC-16) | Meta | 0 | Liberdade de criação |
| **Satori e resvg** | A arte de texto e o carrossel composto por código, se o Remotion não bastar | MPL-2.0; Apache-2.0 ou MIT | VPS | 0 | Liberdade de criação (medir antes) |
| **`criar_video` e `editar_video` do DMS Graph** (F3b, ainda não existem) | O vídeo criado | Serviço da DMS | DMS Graph | Quando existirem | Liberdade de criação |
| **Uma biblioteca de trilhas da DMS** | A música dos vídeos que não saem como Reels: o Story, a Página e o vídeo para baixar. As faixas são escolhidas e baixadas à mão pela distribuição, com a licença de cada uma guardada. Exemplo: a Pixabay Music é grátis e sem atribuição, mas não tem API e proíbe baixar em massa | A de cada faixa (base §20.7) | Armazém do Liame | 0 | Liberdade de criação |

**Para avaliar, medindo na VPS antes** (base §20.7):
- **ACE-Step 1.5:** gera música, com código e pesos MIT. Aceita CPU, mas não há medida publicada.
- **Stable Audio Open Small:** gera até 11 s de som em menos de 8 s numa CPU Arm de celular. A licença da Stability só vale abaixo de US$ 1 milhão de receita e pede registro.
- **MediaPipe:** rosto e objeto, para o enquadramento 9:16 dos vídeos. Apache-2.0; em Node e a licença dos pesos ficam [confirmar]. Até lá, a máscara do BiRefNet acha o produto para centralizar o recorte.
- **HyperFrames** (Apache-2.0, HTML para MP4) e **Revideo** (MIT): só se a licença do Remotion pesar. Com 4 pessoas ou mais na DMS, ela passa a US$ 0,01 por vídeo, com mínimo de US$ 100 por mês.

**O que fica de fora, e por quê:**

| Ferramenta | Por quê |
| --- | --- |
| **FLUX.1-schnell** (Apache-2.0) e outros geradores com peso aberto | Na CPU, a medida publicada é de cerca de 4 min 30 s e 30 GB de memória por imagem de 512 px. Não cabe na VPS, e a geração vai pelo Graph. O FLUX.3 Klein (cerca de 36 s) tem a licença [confirmar] |
| **SD 3.5** | A licença só vale abaixo de US$ 1 milhão de receita por ano |
| **SDXL Turbo e SD Turbo** | "Research purpose only", só para pesquisa |
| **XTTS-v2** | Licença não comercial |
| **RMBG da Bria** | Licença não comercial (já fora, §12.3) |
| **Kokoro e Piper** (voz aberta) | Os dois dependem do espeak-ng, que é GPL-3.0, e o Piper novo também é GPL-3.0. O efeito disso num SaaS fica [confirmar com o advogado]. Até lá, a voz vai pelo Graph |
| **Real-ESRGAN** | É BSD-3, mas inventa detalhe no produto (L1, D-PC-80) |
| **MoviePy e auto-editor** | São Python. O Remotion e o ffmpeg já cobrem isso em Node (§12.1) |
| **Geradores de vídeo com peso aberto** (Wan 2.2, LTX-2, CogVideoX, Mochi 1, HunyuanVideo) | Só rodam em placa de vídeo. O Wan 2.2, por exemplo, publica cerca de 9 min para 5 s em 720p, com 24 GB ou mais de memória de vídeo. Nenhum publica tempo em CPU. O LTX-2 e o CogVideoX 5B têm teto de receita ou de uso, e o HunyuanVideo exclui territórios. O vídeo criado vai pelo Graph (F3b) |
| **etro, aubio, essentia.js** | GPL-3.0 ou AGPL-3.0, que entram no código |
| **MusicGen** | Os pesos são CC BY-NC (não comercial) |
| **GSAP** | Uso grátis, mas não é código aberto, e a licença proíbe ferramentas de animação sem código que concorram com o Webflow. As receitas do Liame podem cair nisso |
| **Motion Canvas, editly, FFCreator, smartcrop** | Parados há mais de 18 meses (§12.1) |
| **AutoFlip, fluent-ffmpeg** | Sem suporte ou arquivados |
| **`hqdn3d` e `vidstab`** | GPL no ffmpeg. O `deshake` e o `nlmeans` fazem o mesmo papel em LGPL |

**Como a receita funciona (L6):**
- O Criativo devolve uma lista de passos. Cada passo traz uma ferramenta do catálogo, a mídia de entrada (de Fotos ou de um passo anterior) e os parâmetros, que o contrato limita.
- O código confere cada passo antes de rodar e roda um de cada vez:
  - a ferramenta existe;
  - os parâmetros estão dentro dos limites;
  - a mídia é da marca;
  - o custo cabe.
- O resultado vai para Fotos como mídia nova, ligada ao original e à receita. Assim, "Usar o original" volta ao começo sem perder nada.
- A receita que pede algo fora do catálogo é recusada com o motivo, e o Criativo tenta de novo uma vez.

### 18.9 Quanto custa

Plano de 28 dias com 40 peças. O que tem número foi medido na nuvem em 02/12/2026; o resto está marcado como estimativa.

| Parte | Situação | Custo |
| --- | --- | --- |
| O calendário (Estrategista, 5 partes) | Já no ar | US$ 0,22, medido no plano de 02/12/2026 |
| O texto das peças do feed (Social media; o Story não leva texto) | Hoje é feito 5 dias antes de cada semana | Cerca de US$ 0,16 para 20 posts: US$ 0,008 por post, a média de 16 chamadas em 30 dias |
| O Compliance do texto | Já no ar | Cerca de US$ 0,12: US$ 0,006 por revisão, a média de 12 em 30 dias |
| A receita do Criativo | No ar desde a PC15, parte 2 (só nas fotos em "Ajustes com IA") | **Medida nas rodadas pagas de 07/12/2026:** perto de US$ 0,007 por foto (cerca de 2,6 mil tokens de entrada e 130 de saída, Sonnet 5.5). Com 10 fotos ajustadas, cerca de US$ 0,07 por plano |
| O Compliance da imagem (antes e depois, só nas peças com IA) | No ar desde a PC15, parte 2 | **Medido nas rodadas pagas de 07/12/2026:** perto de US$ 0,007 por foto (cerca de 2,4 mil tokens de entrada, com as duas fotos, e 160 de saída). Com 10 fotos, cerca de US$ 0,07 |
| A mídia "Só os originais" | sharp e Remotion na VPS | R$ 0 |
| "Ajustes com IA" | DMS Graph | Cerca de R$ 0,30 por foto editada (10 fotos, cerca de R$ 3), dentro da franquia da empresa |
| "Liberdade de criação" | DMS Graph e VPS | A estimativa de cada plano, antes de pedir |
| Pedir alteração | Novo | O custo da tarefa refeita, de US$ 0,01 a US$ 0,05 cada (estimativa) |

**Resumo:**
- **Começo** ("Só os originais"): perto de US$ 0,50 por plano, tudo em texto.
- **Com 10 fotos ajustadas:** mais cerca de R$ 3 da franquia do DMS Graph e cerca de US$ 0,14 de IA (a receita e o Compliance da imagem, medidos em 07/12/2026). O "Refazer esta mídia" custa o mesmo por pedido (até 5 por item e 40 por plano).

### 18.10 Decisões

D-PC-66 a D-PC-82, propostas em 02/12/2026 e seguidas na recomendada (regra do dono de 06/11/2026). A recomendada vem primeiro.

| Decisão | Pergunta | Recomendada (primeiro) e as alternativas |
| --- | --- | --- |
| **D-PC-66** | O fundamento | **A IA cria com a pessoa, dentro dos limites L1 a L6** (revisa a D-A6-82, a R5, o 1º cuidado da §14 e a D-A6-6). Alternativas: manter "nada gerado por IA"; liberar sem os limites. Por quê: é o pedido do dono, e os limites são os que a lei e a confiança do cliente pedem (L1 e L2) |
| **D-PC-67** | Quantos objetivos? | **Até 3, com a parte de cada um em %**, sugerida pelo Liame. Alternativas: um principal e um secundário; sem limite. Por quê: mais de 3 dilui o plano de um mês (40 peças); a % deixa a medida legível |
| **D-PC-68** | A análise do nicho | **A própria conta, mais até 5 contas de referência que a pessoa indica**, pelo Business Discovery: só números e legendas, nunca a imagem delas. Alternativas: só a própria conta; contas sugeridas pelo Liame (não há API de busca de contas; seria raspar, D-PC-10) |
| **D-PC-69** | Trazer os vídeos do Instagram? | **Sim**: os vídeos e os Reels da própria conta, quando a API entrega o arquivo. O Reels com música licenciada continua fora, com o motivo (D-PC-38). Alternativa: só as fotos (como hoje) |
| **D-PC-70** | Quando falta material | **A conferência aparece antes do calendário, com as três saídas**; a recomendada na tela é "Montar com o que tem" quando faltam até 20% das peças, e "Montar e pedir o material" acima disso. Alternativas: montar sempre e pedir depois (como hoje); não montar enquanto faltar |
| **D-PC-71** | O nível da IA | **A pergunta vai em todo pedido**, sem nível escolhido de antemão. A tela marca "Ajustes com IA" como recomendada, com o custo estimado, e cada item pode mudar. Alternativas: "Só os originais" de padrão; um ajuste fixo da marca |
| **D-PC-72** | O que é a liberdade de criação | **Receita sobre o catálogo fechado** (L6). Alternativa: a IA escreve e roda código numa caixa isolada, mais livre, porém com mais risco, mais custo e mais tempo. Por quê: a liberdade está na combinação, e a ferramenta que faltar entra no catálogo |
| **D-PC-73** | Quem cria a mídia | **O Criativo**, que já existe, ganha a receita da mídia. Alternativa: um funcionário novo ("Diretor de arte"). Por quê: o dono pediu a lógica dos agentes que já temos; o Criativo já faz a peça do anúncio |
| **D-PC-74** | Quando as peças ficam prontas | **Todas junto do calendário**: o plano chega completo. O ajuste da semana refaz só os itens que mudam. Alternativas: as duas primeiras semanas no plano e o resto 5 dias antes; como hoje (5 dias antes) |
| **D-PC-75** | Pedir alteração | **Texto livre de até 300 letras, só aquele item, até 5 por item e 40 por plano**, com a versão nova ao lado da anterior. Alternativas: sem limite; só botões ("mais curto", "outra foto") |
| **D-PC-76** | A aprovação para publicar | **Uma aprovação, com o código, de tudo o que está aceito e pronto**, e a conferência antes de cada publicação. Alternativa: manter o calendário com um clique e o lote da semana com o código. Por quê: o plano agora chega completo; a conferência na hora cobre o que muda no mês |
| **D-PC-77** | A marca de IA | **O selo no Liame sempre, e o `is_ai_generated` em todo post cuja mídia a IA ajustou ou criou.** Alternativas: marcar só o que a IA criou do zero; não marcar e deixar a Meta detectar. Por quê: desde 02/12/2026, o conteúdo de IA realista sem rótulo sai das recomendações (base §20.6). A página da Meta não diz se a foto só ajustada entra na regra [confirmar]; marcar sempre que a IA mexeu evita perder o alcance. O "AI info" do conteúdo só editado fica no menu do post, não em cima dele |
| **D-PC-78** | Quem pode usar | **As permissões de hoje** (criar post e aprovar post) e a função nova `criacao_ia`, desligada, que a distribuição liga por empresa. A liberdade de criação também pede a função ligada. Alternativa: uma permissão nova só para a IA no material |
| **D-PC-79** | O teto de custo do plano | **A estimativa antes de pedir. O plano para em 120% dela e pergunta antes de continuar**, além do `ai_budget` e da franquia do Graph. Alternativa: só o `ai_budget` |
| **D-PC-80** | O produto "melhorado" | **A IA nunca amplia nem refaz o produto** (o Real-ESRGAN segue fora, §12.3: inventa detalhe). A foto pequena se amplia com o sharp, e a que não serve vira pedido de material. Alternativa: ampliar por IA, com a marca |
| **D-PC-81** | O pedido para a IA no plano (pedido do dono de 02/12/2026) | **Um campo opcional de até 500 letras no pedido do plano.** Vale para todos os agentes, fica guardado no plano e aparece em "O que o plano cobre". Entra como dado, depois das regras fixas; só a parte que fere L1 ou L2 é recusada, com o motivo. Alternativas: só botões prontos (tom, o que mostrar); sem campo |
| **D-PC-82** | O pedido por item e por mídia (pedido do dono de 02/12/2026) | **Dois campos no "Pedir alteração"**, cada um com até 300 letras: um para o texto ou a ideia e outro para a imagem ou o vídeo. **Um campo por mídia**, de até 200 letras, com "Refazer esta mídia". Sempre depois das regras fixas, como dado. Alternativas: um campo único sem separar texto e mídia; só botões prontos ("mais curto", "outra foto") |

### 18.11 O que muda nas outras seções

| Onde | O que muda |
| --- | --- |
| §2, passos 3 e 4 | O plano chega completo; a conferência do material (18.3); três níveis (18.4) |
| §7.1 e D-PC-2 | Pela 18.5 |
| R5 | Passa a ser "**Mídia que serve**: todo item tem mídia que serve ao formato — da marca, montada, ajustada ou criada no nível escolhido — ou vira pedido de material". O "nada gerado por IA" sai e dá lugar aos limites L1 a L6 |
| R8 | Nova: "Mídia do formato" (18.5) |
| R4 | A mídia ajustada ou criada a partir de uma foto descansa junto com o original |
| §12.2 | O recorte do fundo (BiRefNet lite) sobe de opcional para o nível "Ajustes com IA"; o catálogo da 18.8 |
| §12.3 | O Real-ESRGAN segue fora, agora pela L1 e pela D-PC-80 |
| §14, 1º cuidado | Dá lugar aos limites L1 a L6 |
| D-PC-16 (a música) | A Audio API do Instagram existe desde 01/06/2026 (base §20.6). Ainda falta conferir o uso comercial e as regiões antes de a música entrar na receita |
| Base §20.6 | Nova: a regra da Meta, a lei no Brasil e as bibliotecas para criar |
| `decisoes-design.md` | A D-A6-82 e a D-A6-6 revistas pela D-PC-66 (changelog de 02/12/2026) |
| `roadmap.md`, linha 7 | "Ela não gera imagem nem vídeo" passa a ser "cria com a pessoa, pelos limites L1 a L6" |

### 18.12 Entregas

**Como sobem:** todas nascem desligadas pela função `criacao_ia` e passam primeiro na Mister Burgers. Seguindo a regra do dono de 02/12/2026, as entregas desta frente vão **num ramo só, numa PR**:
- um commit por entrega;
- as migrations aplicadas na nuvem uma por vez, antes do merge;
- o jurídico no mesmo PR.

| Entrega | O que faz | Depende de | Tamanho |
| --- | --- | --- | --- |
| **PC12 · O material primeiro** | A conferência do material (18.3), por código; a R8; o Reels com fotos (Z15) e com os trechos (Z16) dentro das peças; os vídeos do Instagram na biblioteca; os objetivos múltiplos no servidor (18.2) | P51 para a tela | M |
| **PC13 · O plano completo** | As peças feitas junto do calendário (D-PC-74); a aprovação única e a conferência antes de publicar (D-PC-76) | PC12, P51 | M |
| **PC14 · Decidir item a item** | Aceitar, editar, pedir alteração com as palavras da pessoa, usar o original, recusar e excluir, no calendário e no material (18.6) | PC13, P51 | M |
| **PC15 · A IA no material** | O catálogo, os três níveis e o Criativo da mídia (a receita); o DMS Graph no plano (editar e criar imagem); o recorte do fundo, a legenda pela fala e a voz; o Compliance da imagem; o selo e o rótulo. **Parte 1 (06/12/2026):** a marca de IA, "Usar o original" e "Ver e analisar". **Parte 2 (07/12/2026, migration 0196):** os níveis "Só os originais" e "Ajustes com IA", a receita do Criativo, a edição pelo DMS Graph e o Compliance da imagem na foto do feed e do Story, "Refazer esta mídia" e "Ficar com esta". **Falta:** "Liberdade de criação" (criar imagem, o recorte do fundo, a legenda pela fala e a voz), o carrossel e o Reels | PC13, P51; as avaliações pagas (as da parte 2 aprovadas em 07/12/2026); a franquia do Graph | G |
| **PC16 · O nicho** | As contas de referência pelo Business Discovery, lidas pelo Pesquisador (D-PC-68). **Parte 1 (06/12/2026, §18.16):** a leitura e o padrão por código, com a tela. **Parte 2 (08 a 11/12/2026, migrations 0200 e 0201, §18.16):** o Pesquisador tira os temas das legendas (sem guardar a legenda); o Estrategista usa o padrão e os temas como referência no calendário, depois do raio-x, com a correção quando a conferência tira um item (a saída (b), aprovada em 11/12/2026: o portão fechou com 31 e 32 de 32; as onze rodadas da PC16 somaram US$ 8,65, do teto de US$ 9) | A permissão conferida (18.8): **medida na conexão ativa em 06/12/2026**; a parte 2, as rodadas pagas (§18.16) | P |

**Ordem recomendada:** PC12 → PC13 → PC14 → PC15 → PC16. A PC12 já tira a maior parte do "A produzir" sem nenhum custo de IA: o Reels com fotos, os trechos e o carrossel com as fotos que existem.

### 18.13 Documentos jurídicos que mudam (vão no mesmo PR das entregas)

| Documento | O que muda |
| --- | --- |
| **Termos** | O Liame cria e ajusta o material da empresa com IA, no nível que ela escolher; os limites L1 e L2; quem aprova responde pelo que publica; o selo e o rótulo |
| **Política de Privacidade** | Para criar, as fotos e os vídeos vão ao Google pelo DMS Graph (hoje a 7.17 só cobre a edição). A narração também passa pelo Graph (`falar`). As contas de referência são dado público de empresa, pelo Business Discovery. A legenda pela fala roda na VPS do Liame (whisper.cpp), sem fornecedor novo |
| **Contrato de Dados** | O mesmo fornecedor (o Google, pelo DMS Graph) para a criação. A transferência internacional segue a LGPD, art. 33, II, "b", com as cláusulas-padrão da Resolução CD/ANPD nº 19/2024 (base §20.6) |

### 18.14 O protótipo P51 (antes do código de tela)

O **P51 · O plano que cria com você** (`mockups/prototipo-plano-cria-com-ia.html`) parte do P47 e mostra:
- o pedido com até 3 objetivos e a parte de cada um;
- a pergunta "Como a IA pode usar o seu material?" e a "liberdade de criação";
- as contas de referência;
- a conferência do material, com as três saídas e o pedido de material;
- o plano completo em semana e em mês;
- a gaveta do item, com a prévia, o original ao lado, o que foi feito, o porquê e as ações (aceitar, editar, pedir alteração, usar o original, trocar, recusar e excluir);
- a versão nova ao lado da anterior;
- "O que o plano cobre";
- "Aprovar e agendar N itens";
- o item parado na conferência antes de publicar;
- os estados vazio, carregando, erro, sem franquia, teto de custo, função desligada e quem só vê.

**Versão 1, de 02/12/2026.**
- 37 estados e 8 fluxos clicáveis.
- Conferida em 1440 e 375 px, no tema claro e no escuro: 180 medições, sem rolagem lateral, sem erro no console e sem campo sem rótulo.
- As 12 diferenças entre este texto e a tela estão no painel "Notas" do protótipo. As que mudam o plano já estão nesta seção: o prazo do material, a chave da liberdade como terceiro nível e "Recusar e tirar do plano".

**Versão 2, de 02/12/2026: os pedidos para a IA** (D-PC-81 e D-PC-82, pedido do dono no mesmo dia). **Aprovada pelo dono em 04/12/2026**: as telas das entregas seguem esta versão.
- **O que entrou:**
  - o "Pedido para a IA (opcional)" no pedido do plano;
  - os dois campos do "Pedir alteração";
  - o "Pedido para a IA nesta mídia", com "Refazer esta mídia";
  - no Pro, a receita começa pelos pedidos da pessoa, marcados como "texto da pessoa (dado)".
- **A conferência:** 51 estados e fluxos, em 1440 e 375 px, no tema claro e no escuro. Foram 204 medições, todas sem problema.
- **As escolhas da tela** (painel "Notas"):
  - o pedido do plano é conferido em partes, cortadas na pontuação, e só a parte que fere L1 ou L2 é recusada;
  - na alteração, se um campo fere L1 ou L2, o pedido inteiro volta, apontando o campo, sem gastar;
  - o campo do plano aparece mesmo com a `criacao_ia` desligada, porque o Estrategista e o Social media também são IA;
  - cada "Refazer esta mídia" conta nos 5 pedidos do item e nos 40 do plano.

### 18.15 O que depende do dono

1. ~~Aprovar o P51, antes do código de tela~~: **feito em 04/12/2026** (versão 2).
2. As rodadas pagas das avaliações novas (a receita do Criativo, o pedido de alteração, o Compliance da imagem), com o "pode rodar".
3. Ligar a função `criacao_ia` na Mister Burgers quando a PC12 estiver no ar (eu preparo a linha).
4. A franquia de imagem do DMS Graph (hoje 30 por mês, dividida com o Regem), se o uso passar disso.
5. Para clientes de fora do piloto, as permissões do Business Discovery entram na análise da Meta do fim do roteiro (base §19.7). No piloto, valem as do app em desenvolvimento: **medido em 06/12/2026**, a conexão ativa da Meta na produção já tem as três (`instagram_basic`, `instagram_manage_insights` e `pages_read_engagement`).
6. ~~A PC16, parte 2 (o Pesquisador lê o padrão e os temas das legendas; o Estrategista usa nas horas e nos formatos), com o "pode rodar" da rodada paga, e o prazo da guarda do padrão do nicho~~: **o "pode rodar" veio em 08/12/2026** (teto de US$ 8) e a parte 2 entrou no mesmo dia (§18.16), com os temas pelo Pesquisador; o prazo ficou nos 90 dias da recomendada, também para os temas. O Estrategista usando o padrão ficou fora: o portão dele não fechou em nove rodadas (US$ 6,76), e em 10/12/2026 ficou a saída sem ele, a recomendada, pela regra do dono de seguir sempre a recomendada. O trabalho ficou guardado no ramo `feat/pc16-nicho-no-estrategista` (§18.16) e volta numa PR própria, com uma segunda chamada ao Estrategista só quando a conferência tira um item, com o motivo de cada item tirado, e duas rodadas pagas novas (perto de US$ 2), se o dono subir o teto para US$ 9. **Em 11/12/2026 o dono subiu o teto da PC16 para US$ 9 e aprovou essa saída, a (b)** (§18.16, "A saída (b)"): o portão fechou no mesmo dia (31 e 32 de 32; as onze rodadas da PC16 somaram US$ 8,65), e o Estrategista com o padrão e a correção vai ao ar com a PR do ramo.
7. Ligar a leitura dos temas numa empresa: além da `criacao_ia` e da `ia`, a rota de `pesquisador_legendas` ativa (§18.16) e o Pesquisador ligado em Sua equipe; antes de ligar para uma empresa de fora do piloto, a versão nova da Política (7.22) publicada.

### 18.16 A análise do nicho, parte 1 (PC16, 06/12/2026)

**O que entrou, sem IA e sem custo** (migration 0194; tudo atrás da `criacao_ia`, desligada):
- **No pedido do plano** (`POST /v1/content/plans`, `reference_accounts`, opcional): até 5 contas. O servidor tira o `@` e os espaços, passa para minúsculas, confere o formato do nome do Instagram (letras, números, ponto e sublinhado, até 30), tira as repetidas e recusa a conta da própria marca. Cada recusa volta no campo da conta (422 `contas-de-referencia`, `reference_accounts.N`), e nada é salvo; mais de 5 recusa o campo inteiro. Sem a função, o campo volta 409 `funcao-desligada`; sem contas (ou a lista vazia), o pedido segue como antes. O plano e a lista devolvem as contas do pedido, e a gaveta do próximo pedido começa com as do último.
- **A leitura** (o worker `contas-de-referencia`, a cada 60 s, 5 contas por vez; `worker/contas-de-referencia.service.ts`): uma chamada por conta, `GET /{ig-user-id}?fields=business_discovery.username(<conta>){username,followers_count,media_count,media.limit(50){media_type,media_product_type,timestamp,comments_count,like_count,view_count,caption}}`, pela conexão da Meta da marca e pelo cliente HTTP de sempre (o limite e o disjuntor da Meta). **Nunca** `media_url`, `thumbnail_url`, `children` nem `permalink`: as imagens e os vídeos são de outra pessoa (D-PC-68). A legenda é lida só para as hashtags, ali mesmo, e não é guardada. A leitura não segura o Estrategista: o plano é montado com as contas ainda na fila.
- **A situação de cada conta:** `na_fila`; `lida`; `nao_encontrada` (a Meta respondeu sem a conta: a conta com restrição de idade não volta); `sem_permissao` (a autorização sem a permissão, ou sem a conta do Instagram conectada); `limite` (espera o que a Meta pede, no mínimo 1 hora, e lê de novo; na 10ª vez, `erro`); `erro`, com o código da Meta guardado (o código que a referência não traz, como o 110/2207013 da conta que não existe [confirmar]). A falha passageira volta em 15 minutos e, na 5ª, vira `erro`. Com a função desligada depois do pedido, a conta espera 6 horas sem chamar a Meta. O plano recusado ou cancelado não é lido.
- **O padrão do nicho** (`conteudo/padrao-do-nicho.ts`, contas puras), por conta e das contas juntas, dos últimos 90 dias (ou do período que os 50 posts mais novos cobrem): a parte de cada formato (Reels, carrossel, foto), os posts por semana, as 3 faixas de 2 horas mais usadas no fuso da loja (o mesmo do calendário), as medianas de comentários, de visualizações e de curtidas por formato (as curtidas só quando a Meta manda; sem elas, nada é inventado) e as 10 hashtags mais usadas, cada número com a fonte ("Business Discovery da Meta, lido em …").
- **A guarda:** a tabela `content_plan_reference` (RLS forçada; a classe PERSONAL, porque a conta pode ser de um criador de conteúdo) guarda a situação, os seguidores, as publicações e o padrão por 90 dias desde a leitura (ou desde o pedido, se não foi lida), e o expurgo diário apaga o resto. O padrão de um plano antigo não serve a um plano novo: cada pedido lê de novo.
- **Na tela** (o P51): o campo "Contas de referência" na gaveta "Planejar conteúdo", só com a função (até 5, "N de 5", "Tirar" em cada uma, as recusas do servidor conta a conta); a linha do andamento no plano que está sendo montado ("As 3 contas de referência: 1 lida, 1 na fila e 1 com problema"); e o bloco "O padrão do nicho" no resumo do plano, com os números escritos, a fonte e cada conta com a situação e o que fazer (tirar ou trocar a que a Meta não devolve; conectar a Meta de novo em Contas conectadas, sem permissão).

**A parte 2 (08 a 11/12/2026, migrations 0200 e 0201; tudo atrás da `criacao_ia`): o Pesquisador tira os temas das legendas; o Estrategista usando o padrão no calendário ficou guardado num ramo e entra com a saída (b), em 11/12/2026.**
- **Os temas das legendas** (a tarefa nova `pesquisador_legendas`, prompt `pesquisador.legendas`; `ai/pesquisador/legendas.ts`; Política 7.22): na mesma vez do worker `contas-de-referencia`, logo depois da leitura da Meta, as legendas dos últimos 90 dias vão ao Pesquisador em quarentena (sem ferramenta), sem a palavra com @, sem hashtag e sem link, até 50 de até 500 letras, numeradas, sem o @ da conta nem a marca de quem pediu; sem legenda com texto ou com texto que tenta dar ordens, nada vai ao modelo. Ele devolve temas curtos com as legendas que sustentam cada um, e o código só guarda o tema de até 60 letras, sem link, @, hashtag nem dado pessoal, fora das regras do Compliance, sustentado por 3 legendas ou mais, sem número que elas não tenham e sem o nome da conta, até 8 por conta. **As legendas não ficam**: nem no banco, nem na fila, nem no log, nem no registro da chamada (`ai/sem-conteudo.ts`: o tamanho e o sha256); o teste confere no banco, com a leitura dando certo e com falha. A situação dos temas (`themes_status`) diz o que houve: `lidos`, `nenhum`, `sem_legendas`, `instrucao`, `ia_desligada`, `ia_pausada`, `sem_rota`, `teto`, `limite`, `pesquisador_desligado` ou `falhou`; a falha da IA nunca segura a leitura dos números. Os temas ficam com a conta, pelo mesmo prazo (90 dias), e o custo entra no custo de IA do plano, em nome de quem pediu.
- **O Estrategista ficou fora da 0200, guardado no ramo `feat/pc16-nicho-no-estrategista` (commit `0fc93301`):** nove rodadas pagas (US$ 6,76 do teto de US$ 8; `evals/README.md`) e o portão dele (duas rodadas aprovadas seguidas) não fechou com o prompt v4 a v7; as falhas mudavam de caso a cada rodada (a conta das vagas e das fotos, de 0 a 3 dos 32 casos), e os quatro casos que reprovaram estão entre os 28 que a v3 passou duas vezes. Em 10/12/2026 ficou a saída (a), a recomendada, pela regra do dono de seguir sempre a recomendada, sem rodada paga a mais: a main ficou com o prompt `estrategista.conteudo` v3, o contexto e os casos de antes, e o detalhe do plano dizendo que ele não usa o padrão (`used_by_strategist` falso). Em 11/12/2026 o dono subiu o teto da PC16 para US$ 9 e aprovou a saída (b): uma segunda chamada ao Estrategista só quando a conferência tira um item, com o motivo de cada item tirado, no mesmo ramo, com duas rodadas pagas novas (perto de US$ 2; o resultado no item "A saída (b)", abaixo). O que ficou feito lá (`ai/estrategista/conteudo.ts`; prompt `estrategista.conteudo` v7): quando começa o calendário, o worker marca as contas prontas naquela hora (lidas e com post no período: `used_in_plan`) e o total no plano (`niche_accounts_used`; 0 = sem conta pronta, o plano segue sem o padrão e diz isso); todas as partes e a troca de um item leem o mesmo padrão. O contexto leva o padrão dessas contas, juntas (os formatos com as medianas, os posts por semana, as faixas de hora, as hashtags e os temas), logo depois do raio-x da marca (sem o raio-x, antes do padrão do mercado), sem o @, sem o nome da conta e sem o tema ou a hashtag com algarismo. O prompt (regras 8 e 15): o raio-x vem primeiro; o padrão do nicho é referência, nunca texto pronto; o número que só o nicho traz é dito como do nicho; nunca copiar legenda nem citar a conta. O Compliance tira o item, o resumo e a alternativa da troca que citam uma conta de referência (`conta_de_referencia`).
- **A saída (b) (11/12/2026; migration 0201, o uso das contas no plano):** o ramo junto com a main da #661 e a correção do calendário (`correcaoDoCalendario` e `calendarioCorrigido`, em `ai/estrategista/conteudo.ts`; a chamada em `worker/plano-de-conteudo.service.ts`). Quando a conferência tira um item de uma parte e falta item para o mix, o worker faz uma segunda chamada ao Estrategista, com o mesmo prompt e a mesma versão: o contexto do pedido com o mix só do que falta e os itens que ficaram como agendados (com as fotos deles presas), e a mensagem com o dia, a hora, o formato, a foto e o motivo de cada item tirado, em palavras, sem algarismo no texto fixo. A resposta traz só os itens novos; o Liame confere os novos contra os que ficaram e o calendário junto inteiro de novo, e fica com o junto só se ele passar com mais itens que a primeira resposta; senão, fica a primeira, como antes. A falha da IA na correção também deixa a primeira. Sem item tirado, ou sem item faltando (o item a mais do mix só sai), nenhuma chamada a mais. As duas chamadas contam no custo da parte e do plano. A troca de um item não tem correção. O eval faz a mesma correção, com as mesmas funções. **O portão fechou em 11/12/2026**, com o mesmo prompt (v7) e os mesmos arquivos da avaliação: 31 de 32 (0,9688) e 32 de 32 (1,0000). Nenhum caso das duas rodadas precisou da correção (a única falha, um Story a mais do mix, só sai do calendário); ela fica conferida pelos testes, com o modelo simulado e com o banco. As onze rodadas pagas da PC16 somaram **US$ 8,65**, dentro do teto de US$ 9 (`evals/README.md`). A rota de `estrategista_conteudo` segue a da 0182, já ativa: o prompt v7, o padrão no contexto e a correção vão ao ar com o merge do ramo.
- **A rota** de `pesquisador_legendas` entra na 0200 (finalidade `analise`, o modelo das outras, 1.500 tokens de saída, 60 s, teto de US$ 0,04 por chamada), `ativa` só com duas rodadas do eval aprovadas seguidas: as de 08/12/2026 deram 14 de 14 nas duas, e a rota entra com a nota 1,0000; as rodadas pagas e o custo medido estão em `evals/README.md` e no `andamento.md`.
- **Na tela** (P51): o bloco "O padrão do nicho" ganha a linha "Temas das legendas" (os temas das contas lidas, juntos, com de quantas contas e legendas), os temas de cada conta (ou por que não há), "Usada no plano" na conta que entrou no calendário e a fonte, que diz que o Liame leu os números e o Pesquisador, os temas, com o uso pela situação do servidor (usado, sem o padrão, esperando); a dica da gaveta diz o custo dos temas e que só eles ficam, por 90 dias; a linha do custo do plano soma os temas. (De 08 a 11/12/2026, a main mostrou que o Estrategista ainda não usava o padrão; "Usada no plano" e o uso pela situação do servidor vêm com a saída (b).)

## 19. O plano completo: as cinco formas de criar e a direção (revisão de 12/12/2026)

**O pedido do dono (12/12/2026, cinco mensagens):**
- Saber o que falta para o Liame entregar o plano já pronto, só para a pessoa aprovar, e por que os Stories continuam desligados.
- Na criação, a pessoa escolhe entre:
  - usar os materiais originais;
  - usar os originais e incrementar com IA;
  - mesclar os originais com o que a IA cria;
  - tudo com IA quando falta material (a opção de quem está começando);
  - tudo com IA mesmo tendo material, se a pessoa decidir.
- Um espaço para um texto com uma história, um enredo ou um modelo de postagens. O Liame consulta esse texto, e ele dá a direção da criação ao Criativo e às técnicas de marketing. O texto pode vir de outro agente: o Muse da Meta, por exemplo, dá dicas detalhadas de melhoria depois de analisar uma página.
- "O importante é o planejamento vir o mais completo possível."
- Se a pessoa não gostar de algo, ela altera ou pede alteração, de um dia ou de uma postagem específica.

**O que o plano de 14 a 27/12/2026 mostrou** (Mister Burgers, pedido em 12/12/2026 com "Só os originais"; lido na nuvem só para contar):
- O calendário veio inteiro: 20 itens, US$ 0,14.
- **Só 4 itens chegaram com a peça pronta:** os 2 carrosséis e as 2 fotos do feed sem produto.
- **6 itens do feed esperam material:** 2 carrosséis de produto, sem foto livre do produto; 3 Reels sem produto, de bastidor e do salão; e 1 Reels de produto.
- **Os 10 Stories ficaram fora** (`stories_desligados`). A função `stories` está desligada na empresa, e o pedido aceitou Stories mesmo assim.
- **A criação do zero na gaveta (W15g) quase não ajuda neste plano:**
  - ela cabe em 2 itens, as fotos de data de 20/12 e 25/12, que já estão prontas com foto da marca;
  - nos Reels de bastidor e do salão ela não deve entrar (19.3);
  - nos itens de produto ela não pode entrar (L1).

### 19.1 O que falta para o plano chegar pronto

| Parte | Hoje | O que falta |
| --- | --- | --- |
| A mídia que a marca não tem | Vira "esperando material", nos dois níveis de hoje ("Só os originais" e "Ajustes com IA") | A IA criar o que falta, na forma que a pessoa escolher (19.2 e 19.3), junto do calendário (19.5) |
| O produto sem foto | Espera a foto | Um post sem produto na vaga e o pedido de uma foto do celular (19.4) |
| A direção | Só "O que destacar" | O espaço da história, do modelo e das dicas coladas, com "O que o Liame entendeu" (19.6) |
| Mudar o que veio | "Editar à mão" no ar; "Pedir alteração" do post sem servidor | "Pedir alteração" do post e do dia (19.7) |
| Os Stories | A função desligada; o pedido aceita Stories, e o Estrategista propõe enquete | O pedido só com a função ligada, a pergunta escrita na imagem, e o dono liga a função (19.8) |
| A franquia do DMS Graph | O plano não sabe dela | O pedido diz antes quanto o plano usa e o que resta (19.5) |

**Por que os Stories estão desligados:**
- o Story está pronto no código desde 11/11/2026 (A6·Z13, migration 0136; P41);
- a função `stories` nasce desligada, como toda função nova, e nenhuma regra a ligou na Mister Burgers;
- o texto jurídico em vigor já cobre o Story (Termos 2.3 e 2.6; `docs/juridico/README.md`, 07/11/2026);
- a API publica o Story só com a imagem ou o vídeo: as figurinhas (link, enquete, local) não saem pela API (§4.1), e o `posts.service` recusa o texto do Story;
- o prompt do Estrategista ainda fala de enquete e de caixa de perguntas (regras 6 e 7), que a API não publica.

O que muda está na 19.8.

### 19.2 As cinco formas de criar (revisa a §18.4, a D-PC-71 e a D-PC-72)

A pergunta "Como a IA pode usar o seu material?" vira **"Como criar as peças?"**. Ela vai no pedido do plano, sem nenhuma resposta marcada, e vale para o plano inteiro. Na gaveta, o item continua com o que já tem: usar o original, refazer a mídia, criar com IA (W15g) e trocar.

| Forma | O seu material | O que falta | Para quem |
| --- | --- | --- | --- |
| **1 · Só os originais** (no ar) | Como está. O código só recorta, comprime e monta: o carrossel, o vídeo com fotos, os trechos e a capa | Vira pedido de material | Quem tem material e quer só o de verdade |
| **2 · Originais com ajustes da IA** (no ar, como "Ajustes com IA") | A IA ajusta a luz, a cor, o fundo e o corte, nunca o produto (L1) | Vira pedido de material | Quem tem material e quer melhorá-lo |
| **3 · A IA completa o que falta** (nova) | Como está, ou ajustado, se a pessoa marcar "Ajustar também os originais" | A IA cria (19.3) | Quem está começando ou tem pouco material |
| **4 · Originais e criados pela IA** (nova) | Como está, ou ajustado. A IA cria uma parte mínima do plano, mesmo havendo material, para variar: 1 em 4, metade ou 3 em 4 | A IA cria | Quem tem material e quer variar |
| **5 · Tudo pela IA** (nova) | Fica de fora. Só a foto real do produto entra, como base da cena (L1) | A IA cria | Quem decide criar tudo, mesmo tendo material |

- **Quem está começando** (D-PC-84). Quando a conferência acha material para menos da metade das peças, a forma 3 ganha a etiqueta "Para quem está começando", com a conta. Exemplo: "Você tem 3 fotos e 1 vídeo para 20 peças". Nada vem marcado.
- **O custo de cada forma** aparece na própria opção (D-PC-96), pela mesma função que o servidor usa (V74). Exemplos: "Perto de US$ 0,36 de IA"; "6 imagens e 12 s da franquia, e perto de US$ 0,50 de IA".
- **Quando as formas 3 a 5 aparecem:**
  - só com a função `criacao_ia` e com uma fonte para criar: a chave de IA da empresa (W15) ou o DMS Graph com a criação liberada e franquia;
  - sem a fonte, as três aparecem desligadas, com o que resolve: conectar o DMS Graph, liberar a criação no cartão dele ou informar a chave em Contas conectadas;
  - por onde criar segue a regra da W15g: a chave da empresa conferida primeiro, senão o DMS Graph.
- **"Liberdade de criação" deixa de ser um nível.** As ferramentas da 18.8 entram nas formas 2 a 5 à medida que ficam prontas: o recorte do fundo, a legenda pela fala, a voz, a música e as transições. A chave "Dar liberdade de criação" do P51 sai.
- **Para quem implementa:** as formas 3 a 5 são o mesmo caminho, com a parte mínima da IA em 0 (a forma 3), na parte escolhida (a forma 4) e em 100% (a forma 5). No banco, o `ai_level` de hoje (`originais`, `ajustes`) ganha `completar`, `misturar` e `tudo_ia`, e o plano guarda a parte da forma 4 (25, 50 ou 75).

### 19.3 O que a IA cria e o que nunca cria (D-PC-86 e D-PC-87)

**A IA cria do zero, pela fonte da W15g:**
- a foto do feed e a imagem do Story, nos pilares `data` e `comunidade`, sem produto (L1) e sem pessoa com aparência real (L2);
- o vídeo do Reels, nos mesmos pilares, em 720p, com 4, 6 ou 8 segundos:
  - ele sai sem som: o Graph tira o som, e a música espera a D-PC-16 (D-A7-140);
  - leva o símbolo de IA no canto inferior direito, que a pessoa pode tirar (D-A7-127);
- o **carrossel criado** (D-PC-87): um fundo criado pela IA e o texto de cada cartão posto pelo código, com as cores da marca. Conta 1 imagem da franquia.

**A IA cria em volta do produto real**, nas formas 2 a 5: o cenário, a luz, o fundo e o enquadramento, sobre a foto real, pelo `editar_imagem`. Ela nunca mexe no produto (L1, D-PC-80).

**A IA nunca cria:**
- **o produto e a oferta sem a foto real** (L1). O que acontece está na 19.4;
- **o vídeo do produto**, porque o modelo de vídeo pode mudar o produto. O Reels de produto é o vídeo montado com as fotos reais (Z15), com movimento e transições;
- **o bastidor e a prova** (D-PC-86). O bastidor mostra a loja e a equipe de verdade, e a prova mostra o cliente de verdade; inventar os dois engana o cliente (CDC, art. 37, §1º; L2). Sem material da marca para eles:
  - nas formas 1 e 2, o item vira pedido de material;
  - nas formas 3 a 5, o Estrategista põe outro pilar na vaga;
- **pessoa com aparência real** (L2).

**Na gaveta, a criação item a item (W15g) segue como está.** A pessoa escolhe o item, vê o símbolo de IA e decide. A regra acima vale para o que o plano cria sozinho.

**A R9 · O que a IA cria** (nova, conferida pelo código antes de gastar):
- o pilar é `data` ou `comunidade`;
- o item não tem produto;
- o formato é foto, Story, Reels ou carrossel criado;
- o pedido de criação tem até 200 letras;
- cabe na franquia ou na chave.

O item que não passa volta ao Estrategista com o motivo, como nas outras regras.

### 19.4 O produto sem foto (D-PC-88)

A L1 continua: o produto vendido vem da foto ou do vídeo de verdade. Nas formas 3 a 5, quando o item de um produto não tem foto livre dele:
1. **A vaga ganha um post sem produto, criado pela IA** (`data` ou `comunidade`), com o mesmo objetivo quando der. O plano diz isso em "O que mudou".
2. **O plano pede uma foto do produto, tirada com o celular.**
   - Exemplo: "Tire uma foto do X-Tudo de frente, no prato. A IA faz o fundo, a luz e o cenário".
   - O pedido é opcional e vale até a véspera do item, às 14h (D-PC-24).
   - Com a foto, a gaveta oferece "Voltar ao produto", e a IA faz o cenário em volta.
3. **Com "Montar e pedir o material"** (a saída da 18.3), o item de produto espera a foto, como hoje.

**O produto ilustrado** (desenho ou imagem criada, com o aviso "imagem ilustrativa") fica de fora até o parecer do advogado. O aviso pode não bastar quando a imagem não corresponde ao que se vende (CDC, art. 37, §1º; CONAR, Anexo H, item 1.8) [confirmar com o advogado].

### 19.5 O plano completo (revisa a D-PC-70 e a D-PC-74; D-PC-89 e D-PC-90)

**A ordem** (revisa a 18.5):
1. o Pesquisador, só com contas de referência;
2. o leitor da direção, só com direção (19.6);
3. o Estrategista, com a forma, a direção lida e a franquia no contexto;
4. o Social media e o Compliance do texto;
5. o Criativo, que cria e ajusta as mídias;
6. o Compliance da imagem;
7. o código, que monta;
8. o plano chega.

Cada passo grava o que fez antes do próximo, como hoje (§7.6).

**A conferência do material (18.3) ganha a parte da IA.** Exemplo: "O material dá para 12 das 20 peças. A IA cria 8: 6 imagens e 2 vídeos de 6 s. Duas delas ficam no lugar de itens de produto sem foto, e o plano pede 2 fotos do celular." As três saídas continuam.

**A franquia antes de pedir** (D-PC-89):
- o pedido diz quanto o plano usa e o que resta no mês. Exemplo: "6 imagens e 12 s de vídeo. Restam 48 imagens e 144 s em dezembro, divididos com o Regem e com a edição de foto";
- quando não cabe, a tela diz quantas cabem ("Dá para criar 5 das 8"). A IA cria as que cabem, na ordem dos dias, e o resto segue a forma de baixo: o original, se houver, ou o pedido de material;
- pela chave da empresa, vale o preço do provedor, mostrado antes (W15);
- o teto de 120% da estimativa (D-PC-79), o `ai_budget` e a franquia continuam conferidos antes de cada chamada.

A franquia da Mister Burgers em 12/12/2026: 50 imagens e 150 s de vídeo por mês, dividida com o Regem e com a edição de foto (o `editar_imagem` e o `criar_imagem` contam juntos).

**Criando as peças** (D-PC-90):
- as mídias são criadas junto do calendário, como as peças (D-PC-74). O plano não espera a aprovação para criar;
- o plano abre assim que os textos ficam prontos, com o andamento: "Criando as peças: 5 de 8";
- cada item mostra a mídia quando ela chega, e a pessoa já pode aceitar, editar ou pedir alteração dos prontos;
- o vídeo pelo Graph sai um por vez por empresa e leva até 10 minutos (W15g). Um plano com 4 vídeos pode levar perto de 40 minutos [estimativa].

**O plano pronto:**
- o cabeçalho diz quantos estão prontos e o que falta. Exemplo: "18 de 20 prontos; 2 esperam a foto do produto até 23/12, às 14h";
- cada item mostra de onde veio a mídia: "Da marca", "Montada", "Ajustada pela IA" ou "Criada pela IA";
- "O que o plano cobre" (18.6) conta as quatro origens e a franquia usada.

**O prompt do Estrategista muda:**
- a regra 4 ("Nunca peça imagem feita por inteligência artificial") passa a valer só nas formas 1 e 2;
- nas formas 3 a 5, o item sem material pode vir com `criar`: o que criar, em até 200 letras, como a `foto_a_produzir`, só nos pilares e formatos da R9;
- na forma 4, o contexto diz quantas peças a IA cria, pela parte escolhida.

Prompt novo pede a rodada paga do eval (19.12).

### 19.6 A direção do plano (revisa a D-PC-81; D-PC-91 a D-PC-93)

**O campo "A direção do plano (opcional)"** vai no pedido, com até 4.000 letras. Cabe nele:
- **a história ou o enredo.** Exemplo: "uma série de 4 semanas, a história do nosso hambúrguer, do pão ao prato";
- **o modelo de postagens.** Exemplo: "segunda, bastidor; quarta, uma dica; sexta, o produto com a chamada para o link da bio";
- **o tom, o que mostrar e o que evitar**, como na D-PC-81. Exemplo: "tom divertido, mostrar o telão de led e o salão cheio, sem foto de bebida alcoólica";
- **as dicas coladas de outra ferramenta:** a análise do Muse sobre a página da marca, a de uma consultoria ou a de outro assistente.

**"O que o Liame entendeu"** (D-PC-91):
- ao tocar em "Ver o que o Liame entendeu", ou ao pedir o plano com a direção ainda não lida, o leitor da direção transforma o texto numa lista de até 20 direções;
- cada direção tem uma linha curta e uma destas marcas:
  - **"Vai seguir"**, com quem segue: o Estrategista, o Criativo ou o Social media;
  - **"Não dá"**, com o porquê;
- exemplos de "Não dá":
  - "Enquete no Story: a API não publica enquete. Vai como pergunta escrita no Story, e a resposta chega pelo Direct";
  - "Série de 4 semanas: este plano tem 2. Dá para fazer as duas primeiras partes";
  - "Mostrar o lanche maior do que é: o produto sai como é (L1)";
  - "Responder os comentários: isso não faz parte do plano de conteúdo";
- a pessoa pode mudar o texto e ler de novo. A leitura custa de US$ 0,01 a 0,02 [estimativa] e entra no custo do plano;
- o código confere as marcas por regras fixas: o que a API não publica, os limites L1 e L2 e o tamanho do plano.

**O texto colado é dado, nunca ordem** (D-PC-92):
- só o leitor da direção vê o texto como foi escrito. Ele roda em quarentena, sem ferramentas, como o Pesquisador das legendas (18.16);
- o Estrategista, o Criativo e o Social media recebem só a lista conferida, como dado, depois das regras fixas;
- o que pede ação fora do plano vira "Não dá: é um pedido de ação, não de conteúdo". Exemplos: publicar sem aprovação, mandar mensagem, abrir link, mudar configuração ou mostrar dados. Nada disso é feito.
- **Como ficou no código (PC18, 14/12/2026; conferido em 15/12/2026):** só o Estrategista recebe a lista, e só as linhas "Vai seguir", nunca o texto. O Criativo e o Social media não a recebem: seguem o item que o Estrategista escreveu. É menos do que a D-PC-92 previa. A proposta jurídica de 15/12/2026 descreve o que o código faz (19.13); levar a lista ao Criativo e ao Social media pede texto novo antes.

**Guardar como modelo da marca** (D-PC-93):
- no pedido, a caixa "Guardar esta direção como modelo da marca", com um nome de até 60 letras;
- "Usar um modelo" lista até 10 modelos por marca, com "Usar", "Renomear" e "Apagar", no próprio pedido, sem tela nova;
- o modelo guarda o texto, e a leitura roda de novo a cada plano, porque as regras e a conta podem ter mudado;
- o nome do modelo aparece em "O que o plano cobre".

### 19.7 Alterar e pedir alteração, do post e do dia (revisa a D-PC-75 e a D-PC-82; D-PC-94)

- **Editar à mão** (no ar, 18.6): o dia, a hora, o formato, o texto, as hashtags, outra mídia de Fotos e a capa.
- **Pedir alteração do post** (D-PC-82, ainda sem servidor):
  - os dois campos de até 300 letras: "O que mudar no texto ou na ideia" e "O que mudar na imagem ou no vídeo";
  - só aquele item volta ao agente;
  - a versão nova chega ao lado da anterior, e a pessoa fica com uma das duas.
- **Pedir alteração do dia** (nova, D-PC-94):
  - o botão "Pedir alteração do dia" fica no cabeçalho de cada dia do calendário, na semana e no mês, e na gaveta de cada item ("Pedir alteração do dia todo");
  - um campo de até 300 letras e o que refazer: a ideia, o texto e a imagem ou o vídeo. Vêm marcados o texto e a mídia;
  - o custo aparece antes. Exemplo: "Refazer os 3 posts de 25/12: perto de US$ 0,05 de IA e 2 imagens da franquia";
  - os posts do dia são refeitos juntos: o Estrategista vê o dia inteiro, sem repetir ideia nem foto, com as regras R1 a R9;
  - cada item ganha a versão nova ao lado da anterior, com "Ficar com as novas (3)" ou a escolha item a item.
- **Os limites:**
  - continuam 5 pedidos por item e 40 por plano (D-PC-75);
  - o dia conta 1 para cada item que refaz;
  - o "Refazer esta mídia" também conta, como hoje (`ai_media_requests`, migration 0196);
  - o custo de cada pedido aparece antes.
- **O item já aprovado** perde a aprovação ao ser alterado (18.7).
- **O texto da pessoa** entra como dado, depois das regras fixas. O que fere L1 ou L2 é recusado antes de gastar (D-PC-82).

### 19.8 Os Stories (D-PC-95)

1. **O pedido só propõe Story com a função `stories` ligada:**
   - desligada, o campo "Stories" do pedido vem em 0 e desligado, com a frase "Os Stories estão desligados nesta conta";
   - o servidor recusa Story acima de 0 com 422 `stories-desligados`, em vez de consertar calado (V158);
   - é a correção do que o plano de 14 a 27/12 mostrou, e não usa IA.
   - **Feito em 14/12/2026 (a PC17):**
     - a recusa vale no pedido do plano (`POST /v1/content/plans`), antes de qualquer gravação;
     - a conferência do material segue explicando a falta como `stories_desligados`, sem recusar;
     - a lista e o detalhe dos planos trazem `stories_enabled`, a mesma leitura da publicação;
     - na gaveta, o objetivo, o "Voltar ao sugerido" e o "Pedir de novo" abrem sem Story.
2. **A pergunta e a chamada vão escritas na imagem, pelo código:**
   - o Social media escreve o texto do Story, com até 80 letras. Exemplo: "Qual é o seu preferido? Responda aqui";
   - o texto passa pelo Compliance, como a legenda;
   - o código põe o texto na imagem (sharp), com as cores da marca e a letra dos modelos do Liame, longe das bordas de cima e de baixo, onde o Instagram mostra o nome da conta e a caixa de resposta [a medida da área livre pela documentação da Meta, a conferir];
   - o mesmo código põe o texto nos cartões do carrossel criado (19.3).
3. **Sem enquete e sem caixa de perguntas:**
   - a API publica o Story sem figurinha (§4.1);
   - o Estrategista deixa de propor as duas (as regras 6 e 7 do prompt), e a chamada passa a ser "responda no Direct" ou "mande para um amigo".
4. **As respostas chegam pelo Direct**, que o Liame já lê (`apps/server/src/direct/`) [conferir se a resposta ao Story chega marcada com o Story]:
   - a medida do Story com pergunta passa a contar as respostas (`replies`, nos insights do Story) [confirmar o nome na v27.0];
   - hoje a PC8 mede o Story pelo alcance e pelos pedidos do link.
5. **Depois**, o dono liga a função `stories` na Mister Burgers. Eu passo a linha do `ligar-flag`.

A função pode ser ligada já, antes da mudança. Nesse caso, o Story sai só com a imagem, e as ideias de enquete do Estrategista ficam sem a enquete. A recomendada é ligar junto com os itens 1 a 3.

### 19.9 Quanto custa (revisa a §18.9)

**Por parte** (o medido tem a data; o resto é estimativa):

| Parte | Custo |
| --- | --- |
| O calendário (Estrategista) | US$ 0,14 com 20 itens (12/12/2026) e US$ 0,22 com 39 itens (02/12/2026) |
| O texto do post e o Compliance do texto | Perto de US$ 0,014 por post do feed: US$ 0,008 e US$ 0,006 (18.9) |
| O texto do Story | Perto de US$ 0,008 [estimativa: o mesmo do texto do post] |
| A foto ajustada | 1 imagem da franquia e perto de US$ 0,014: a receita e o Compliance da imagem, medidos em 07/12/2026 |
| A imagem criada | 1 imagem da franquia e perto de US$ 0,014: a parte do Liame (W15g) |
| O vídeo criado | 4, 6 ou 8 s da franquia de vídeo e perto de US$ 0,027 (W15g) |
| O carrossel criado | 1 imagem da franquia, perto de US$ 0,014 e o texto dos cartões [estimativa: US$ 0,01] |
| A leitura da direção | De US$ 0,01 a US$ 0,02 por leitura [estimativa] |
| Pedir alteração (o post, ou cada item do dia) | De US$ 0,01 a US$ 0,05 [estimativa, 18.9], e mais 1 imagem quando refaz a mídia |

**Exemplo:** um plano de 2 semanas com 20 peças (10 do feed e 10 Stories) e material para 12. Todas as linhas são estimativas. A franquia em reais é a DMS que define.

| Forma | O que a IA faz | Franquia | IA (US$) |
| --- | --- | --- | --- |
| 1 · Só os originais | Nada; 8 peças viram pedido de material | 0 | Perto de 0,36 |
| 2 · Originais com ajustes da IA | Ajusta até 12 fotos; 8 peças viram pedido de material | Até 12 imagens | Até perto de 0,53 |
| 3 · A IA completa o que falta | Cria 8: 6 imagens e 2 vídeos de 6 s | 6 imagens e 12 s | Perto de 0,50 |
| 4 · Originais e criados pela IA (metade) | Cria 10: 8 imagens e 2 vídeos de 6 s | 8 imagens e 12 s | Perto de 0,53 |
| 5 · Tudo pela IA | Cria as 20: 16 imagens e 4 vídeos de 6 s | 16 imagens e 24 s | Perto de 0,69 |

A base de todas as formas é perto de US$ 0,36: o calendário (0,14), o texto dos 10 posts (0,14) e o texto dos 10 Stories (0,08). A leitura da direção, quando houver, soma de US$ 0,01 a 0,02.

**O que pesa é a franquia, e não a IA do Liame.** Um plano de 4 semanas com 40 peças na forma 5 usaria perto de 32 imagens e 48 s, de 50 imagens e 150 s por mês divididos com o Regem.

### 19.10 Decisões

D-PC-83 a D-PC-96, propostas em 12/12/2026 e seguidas na recomendada (regra do dono de 06/11/2026), **aprovadas pelo dono em 14/12/2026** com o P51, versão 3. A recomendada vem primeiro.

| Decisão | Pergunta | Recomendada (primeiro) e as alternativas |
| --- | --- | --- |
| **D-PC-83** | As formas de criar (revisa a D-PC-71 e a D-PC-72) | **Cinco formas numa pergunta só, sem nenhuma marcada:** Só os originais; Originais com ajustes da IA; A IA completa o que falta; Originais e criados pela IA; Tudo pela IA. "Liberdade de criação" deixa de ser um nível, e as ferramentas dela entram nas formas à medida que ficam prontas. Alternativas: duas perguntas (o que fazer com o material e o que fazer com o que falta); manter os três níveis. Por quê: é a lista do dono, numa leitura só; nada vem marcado porque a escolha muda o custo e o quanto do plano é de verdade, como na PC15 |
| **D-PC-84** | Quem está começando | **A forma 3 ganha a etiqueta "Para quem está começando" quando o material cobre menos da metade das peças, com a conta**, sem marcar. Alternativas: marcar a forma 3 sozinha para quem tem pouco material; não destacar |
| **D-PC-85** | A parte da IA na forma 4 | **Uma parte mínima do plano criada pela IA: 1 em 4 (vem marcada), metade ou 3 em 4.** Se o material não der, a IA cria o resto. Alternativas: a pessoa digita a porcentagem; a IA decide a parte. Por quê: a foto de verdade é o que o cliente reconhece, e cada peça criada gasta a franquia |
| **D-PC-86** | O que a IA cria do zero no plano | **Só nos pilares `data` e `comunidade`, sem produto e sem pessoa (a R9).** O bastidor e a prova ficam com o material de verdade; o produto e a oferta, com a foto real como base. Alternativas: qualquer pilar menos produto e oferta, como a criação na gaveta hoje; o bastidor também, marcado como ilustração. Por quê: o bastidor e a prova mostram a loja, a equipe e o cliente de verdade, e inventá-los engana (CDC, art. 37, §1º; L2) |
| **D-PC-87** | O carrossel criado | **Um fundo criado pela IA e o texto de cada cartão posto pelo código**, com as cores da marca; conta 1 imagem. Alternativas: uma imagem criada por cartão (até 10 da franquia por carrossel); sem carrossel criado, só com fotos reais. Por quê: o carrossel de dicas e de lista é texto, e 1 imagem por carrossel cabe na franquia |
| **D-PC-88** | O produto sem foto (L1) | **A vaga ganha um post sem produto criado pela IA, e o plano pede uma foto do celular para voltar ao produto.** Com "Montar e pedir o material", o item espera a foto. Alternativas: o produto ilustrado com "imagem ilustrativa" (só com o parecer do advogado); o item espera sempre. Por quê: o plano chega completo sem inventar o produto |
| **D-PC-89** | A franquia | **O pedido diz antes quanto usa e o que resta. Quando não cabe, a IA cria o que cabe, na ordem dos dias, e o resto segue a forma de baixo**, dito antes. Alternativas: não deixar pedir enquanto não couber; pedir mais franquia à DMS na hora. Por quê: o plano sai com o mais próximo pronto primeiro, e a pessoa sabe antes o que fica de fora |
| **D-PC-90** | Quando a mídia criada fica pronta | **Junto do calendário, antes da aprovação, com o andamento "Criando as peças: N de M"**, e a pessoa já decide os prontos. Alternativas: criar só depois de a pessoa aprovar o calendário (gasta menos se ela recusar, mas o plano não chega completo); criar 5 dias antes de cada semana. Por quê: o dono pediu o plano o mais completo possível; a estimativa antes e o teto de 120% seguram o gasto |
| **D-PC-91** | A direção do plano (revisa a D-PC-81) | **Um campo de até 4.000 letras, com "O que o Liame entendeu"** (até 20 direções, "Vai seguir" ou "Não dá" com o porquê) antes de pedir o plano. Alternativas: o campo de 500 letras da D-PC-81, sem a leitura; dois campos, um para a ideia e outro para as dicas coladas. Por quê: a análise do Muse e o enredo de um mês passam de 500 letras, e a lista mostra antes o que vai ser seguido |
| **D-PC-92** | O texto colado de outra ferramenta | **É dado, nunca ordem: só o leitor da direção o vê, em quarentena e sem ferramentas; os agentes recebem só a lista conferida.** Pedido de ação vira "Não dá". Alternativas: recusar o texto inteiro que traz ordem; o texto ir direto aos agentes depois das regras fixas, como na D-PC-81. Por quê: texto de fora pode trazer instrução escondida (a mesma razão da L6) |
| **D-PC-93** | Guardar a direção | **"Guardar como modelo da marca", opcional, até 10 por marca, com "Usar", "Renomear" e "Apagar" no próprio pedido.** A leitura roda de novo a cada plano. Alternativas: guardar sempre; uma página nova em Minha marca. Por quê: o modelo de postagens se repete de um mês para o outro, e não precisa de tela nova |
| **D-PC-94** | Pedir alteração do dia | **"Pedir alteração do dia" no cabeçalho do dia e na gaveta: um campo de 300 letras, o que refazer e o custo antes. Os posts do dia são refeitos juntos, cada um com a versão nova ao lado.** Conta 1 por item nos limites de hoje (5 por item e 40 por plano). Alternativas: só por post; por semana. Por quê: é o pedido do dono, e o dia refeito junto não repete ideia nem foto |
| **D-PC-95** | Os Stories | **O pedido só propõe Story com a função ligada (422 `stories-desligados` acima de 0); a pergunta e a chamada escritas na imagem pelo código; sem enquete e sem caixa de perguntas; a resposta pelo Direct, contada na medida; depois, o dono liga a função.** Alternativas: ligar a função já, com o Story só com a imagem; manter como hoje (Stories pedidos e deixados de fora). Por quê: o Story sai com o que a API permite, e o plano não promete o que não publica |
| **D-PC-96** | O custo de cada forma | **Na própria opção, recalculado quando o intervalo ou o mix muda, pela mesma função do servidor (V74).** Alternativa: só o total, depois de escolher. Por quê: a escolha muda o custo e a franquia, e a pessoa compara antes (L5) |

### 19.11 O que muda nas outras seções

| Onde | O que muda |
| --- | --- |
| §18.4 | Os três níveis dão lugar às cinco formas (19.2); a chave "Dar liberdade de criação" sai |
| D-PC-71 e D-PC-72 | Pela D-PC-83 |
| D-PC-81 | Pelas D-PC-91 a D-PC-93 |
| §18.5 | A ordem com o leitor da direção e o Criativo que cria (19.5); a R9 nova (19.3) |
| §18.6 | "Pedir alteração do dia" (19.7) |
| §18.9 | Pela 19.9 |
| O prompt do Estrategista | A regra 4 só nas formas 1 e 2; o `criar` nas formas 3 a 5; as regras 6 e 7 sem enquete e sem caixa de perguntas (19.5 e 19.8) |
| `ai-architecture.md` | A tarefa nova do leitor da direção, em quarentena (19.6) |

### 19.12 Entregas

**Como sobem:**
- num ramo só, numa PR (regra do dono de 02/12/2026), com um commit por entrega;
- as migrations aplicadas na nuvem uma por vez, antes do merge. A próxima livre é a **0205**;
- tudo atrás da `criacao_ia`; as formas 3 a 5, também da fonte para criar;
- as formas 3 a 5, a direção e o pedir alteração só ligam com o texto novo da Política em vigor (19.13); a função `stories` também, porque o texto do Story vai escrito na imagem (19.13, revisão de 15/12/2026);
- a primeira empresa é a Mister Burgers.

| Entrega | O que faz | Migration | Tamanho |
| --- | --- | --- | --- |
| **PC17 · Os Stories no pedido** · feita em 14/12/2026 | O pedido sem Story com a função desligada: o diálogo e o 422. Sem IA | Nenhuma | P |
| **PC18 · As formas e a direção** · feita em 14/12/2026 | As cinco formas no pedido, com o custo e a franquia; a direção com "O que o Liame entendeu" (a tarefa nova do leitor, em quarentena); os modelos da marca | 1: o `ai_level` com as formas novas e a parte, a direção e a leitura no plano, a tabela dos modelos e a rota do leitor em rascunho | M |
| **PC19 · O texto na imagem** · feita em 14/12/2026 | A pergunta e a chamada do Story e os cartões do carrossel criado, pelo código; as regras 6 e 7 do prompt; a medida pelas respostas. Feito: o texto do Story (a tarefa `social_story`), o desenho do Story e o do cartão e a medida pelas respostas; os cartões no carrossel criado e as regras 6 e 7 vão na PC20, junto do carrossel criado | 1 (0206): o texto e as cores no Story e a rota do texto | M |
| **PC20 · O plano completo** · partes 1, 2 e 3 feitas em 15/12/2026 | O Estrategista com as formas (o prompt e a R9); a mídia criada junto do calendário, pela fila da W15g; o produto sem foto; o andamento; as origens. Feito na parte 1: o prompt `estrategista.conteudo` v8 (o campo `criar`, as regras 16 e 17, e as 6 e 7 do Story), a R9 no código, a fonte da criação no pedido (409 `sem-fonte-para-criar`), a fila da criação pelo plano ao gravar o calendário, a mídia pronta que entra sozinha no item, a foto criada fora dos ajustes da IA, a direção que segue no contexto, o andamento "Criando as peças" e a origem "criado". Feito na parte 2: o prompt v9 com o carrossel criado (o fundo da IA; D-PC-87) e o produto sem foto pela escolha do material, com `no_lugar_de`, `foto_do_celular` e "Voltar ao produto" (D-PC-88), a franquia do DMS Graph no plano e a fila só do que cabe (D-PC-89) e o teto do custo em 120% da estimativa, com "Continuar" (D-PC-79). Feito na parte 3: os textos dos cartões do carrossel criado (a tarefa `social_cartoes`, com duas rodadas pagas; o desenho sem IA sobre o fundo e `piece_cards`; D-PC-87), a franquia em "O que o plano cobre" (`create_source`; D-PC-89) e "A IA cria N" na conferência do material. Corrigido em 15/12/2026 (ERR-318 e ERR-319, sem migration; sem efeito na produção: as filas dos ajustes e da criação estavam vazias, e a `formas_e_direcao`, de que o carrossel criado depende, segue desligada): o worker recusava o carrossel que o plano pôs para criar, o fundo pelo DMS Graph saía em 9:16 no lugar de 1:1 e o Criativo não recebia o formato; e a recusa do Google à foto e a falta da permissão de editar no DMS Graph viravam erro passageiro, com mais 3 tentativas e o Criativo pago de novo a cada uma | 1 (0207): a fonte da criação, a franquia e o teto do custo no plano; quem pôs a criação no item, o produto que ele espera e os textos dos cartões; a rota de `social_cartoes` | G |
| **PC21 · Pedir alteração** · feita em 15/12/2026 (partes 1 e 2) | Do post (D-PC-82) e do dia (D-PC-94), com as versões lado a lado e os limites. Feito na parte 1: o pedido de um item (o texto ao Social media ou a ideia ao Estrategista, no mesmo dia, hora e formato; a imagem ao Criativo), a versão nova ao lado da anterior com "Ficar com esta" e os limites divididos com o "Refazer esta mídia". Feito na parte 2 (sem migration nova): o pedido do dia (D-PC-94) no cabeçalho de cada dia, um pedido só para os posts do dia, cada post contando 1 pedido, quem fica de fora com o motivo, a ideia sozinha ao Estrategista (uma troca por post, em sequência, cada uma vendo as ideias do dia) e "Ficar com as novas (N)". Diferenças do P51: o dia vai no corpo das rotas; a ideia se pede sozinha; com a imagem marcada, até 200 letras; "Ficar com as novas" fica com todas as versões novas inteiras do dia, e a faixa aparece só com 2 ou mais prontas; o calendário da tela só tem a semana, sem o botão da visão do mês (`andamento.md`). Depois do #675 (ERR-317): o pedido do item e o do dia exigem também a `formas_e_direcao`, como a §19.13 manda (sem ela, 409 `funcao-desligada` e a tela sem os botões); "Ficar com esta" e "Ficar com as novas" seguem só com a `criacao_ia` | 1 (0208): o pedido em aberto no item (o pedido, o destino, a chave e o texto de antes) | M |

**A ordem recomendada:** PC17 → PC18 → PC19 → PC20 → PC21.
- **A PC17 corrige um defeito do que está no ar** (o plano de 14 a 27/12) e pode sair numa PR própria, antes da frente; é a recomendada.
- **A PC19 vem antes da PC20**, porque o carrossel criado usa o texto na imagem.

**As rodadas pagas do eval** (com o "pode rodar" e o teto do dono):
- o leitor da direção (tarefa nova);
- o Estrategista com as formas, a R9 e os Stories;
- o Social media com o texto do Story e dos cartões;
- o pedir alteração (o Estrategista, o Social media e o Criativo refazendo).

A proposta de teto é US$ 15 [estimativa, pela PC16: onze rodadas do Estrategista somaram US$ 8,65].

### 19.13 Documentos jurídicos

- **Os Stories e o texto na imagem:** ~~cabem no texto em vigor (Termos 2.3 e 2.6; `docs/juridico/README.md`, linha de 07/11/2026). Nada muda, e a PC17 e a PC19 não dependem de texto novo.~~ **Corrigido em 15/12/2026:** o texto em vigor cobre o Story publicado com a foto aprovada, mas não o texto que o Social media escreve e o Liame põe na imagem (PC19), nem os cartões do carrossel criado (PC20). A PC17 não depende de texto novo; o texto do Story e os cartões dependem, e a proposta de 15/12/2026 (abaixo) os cobre.
- **A Política 7.20 muda.** Hoje ela descreve só os dois níveis ("Só os originais" ou "Ajustes com IA") e o pedido de "Refazer esta mídia" (até 200 letras). A versão nova diz:
  - as cinco formas e o que vai ao modelo e ao DMS Graph em cada uma. A criação do zero já tem texto: a 7.23 (pelo DMS Graph: a descrição escrita pela IA e o pedido da pessoa, sem dado pessoal) e a 7.21 (pela chave da empresa). **Corrigido em 15/12/2026:** pelo código, ao DMS Graph vai só a descrição que o Criativo escreve; o pedido da pessoa vai só ao Criativo, e a mídia criada fica com o item do plano, fora de Fotos. A proposta de 15/12/2026 corrige a 7.23 aprovada em 12/12/2026;
  - a direção do plano (até 4.000 letras): vai ao fornecedor do modelo de IA da seção 8 (a Anthropic), sem os dados pessoais (item 7.1), fica com o plano pelo prazo dele (seção 9), e o modelo guardado fica até a empresa apagar ou o contrato acabar;
  - o pedido de alteração do post e do dia (até 300 letras), como o pedido de hoje.
- **Quando:** na versão seguinte à de 18/01/2027, anunciada com pelo menos 30 dias de antecedência. As formas 3 a 5, a direção e o pedir alteração só ligam depois de ela valer.
- **A proposta, feita em 15/12/2026** (devia ter vindo com o código da PC18; a aprovar pelo dono e depois revista pelo advogado): os blocos e as linhas marcados "PROPOSTA de 15/12/2026" na Política (4, 6.1, 7.1, 7.14, o 7.20 inteiro, 7.23, 8 e 9), nos Termos (2.6, o 6.5 inteiro, o 6.7 inteiro e 9.4) e no Contrato de operador (cláusula 5, item 3, cláusula 6.4 e Anexo III), com a linha de 15/12/2026 do `docs/juridico/README.md` (o que sustenta cada frase no código, os pontos a confirmar e as fontes). Além do que esta seção pedia, ela corrige três pontos do texto que já existia:
  - o 7.1 em vigor promete tirar o nome e o endereço antes de mandar um texto a um modelo, e o Contrato de operador promete o mesmo (cláusulas 5 e 6.4); o código tira o telefone com DDD, o e-mail, o CPF, o CNPJ e o CEP com hífen, e não reconhece nome nem endereço de rua;
  - a 7.23 aprovada em 12/12/2026 (acima), que também não dizia que, no "Criar com IA" da gaveta, a pessoa pode escolher o DMS Graph mesmo com a chave da empresa pronta;
  - os números de cada post que o Liame lê da Meta (as vezes em que foi visto, o alcance e as interações, no Instagram e na Página; do Story, só o do plano no Instagram, lido antes de sair do ar, com as respostas) não estavam na Política.
- **A revisão do texto contra o código** (15/12/2026): antes de ir ao dono, a proposta foi conferida frase a frase com o código do ramo por uma revisão independente, e as correções que ela confirmou entraram no texto. Ela achou também três defeitos no código, corrigidos no mesmo ramo: a medida do Story nunca recebia número (ERR-321), a prévia do Story com texto não usava a conta da montagem (ERR-322) e o pedido escrito da edição de foto em Fotos ia ao DMS Graph sem a limpeza de dados pessoais (ERR-323). Depois das correções, uma segunda revisão, de quatro revisores, achou 10 pontos (9 confirmados e 1 em parte), todos aplicados: no texto, a terceira exceção da 9.4 (só o Story de foto com o texto do Social media; sem ele, a foto como é), o nome "Ajustes com IA" na 6.5 enquanto as formas não forem liberadas, o fundo do carrossel que espera e as linhas do README; no código, a regra do pedido de foto lida no texto como escrito, igual à tela (ERR-323), o "Criar outra" que apagava a mídia já usada (ERR-324), a faixa do Story que cobria o símbolo de IA (ERR-325) e o símbolo que mudava na mídia já usada e no fundo do carrossel (ERR-326). Uma terceira revisão, das próprias correções (19 achados, 17 confirmados, 1 em parte e 1 recusado), achou mais seis, também corrigidos no ramo: o corte do pedido que partia emoji e a regra lida em textos diferentes na tela e no servidor (ERR-327), a escolha e o símbolo fora da porta da gaveta e a volta ao produto fora do formato (ERR-328), os 12 apontadores da mídia criada e a capa e as campanhas que a aceitavam (ERR-329), as frases que prometiam mais e o botão "Editar à mão", que se chama "Editar" (ERR-330), a criação do plano solta na fila depois da troca por alternativa (ERR-331) e, no texto, quatro pontos que diziam mais do que o código faz — o custo no pedido, a mídia que entra sozinha, o fundo do Story e uma remissão (ERR-332) —; e a faixa do Story na base mais alta que 9:16 (ERR-325).
- **Até valer, a `stories` e a `formas_e_direcao` seguem desligadas** (a leitura de 15/12/2026 na nuvem: nenhuma regra liga as duas). A recomendada: depois de o dono aprovar a proposta, ele as liga só na empresa do piloto, a dele, como fez com o Direct (`docs/juridico/README.md`, 14/11/2026) e com a criação pelo DMS Graph (12/12/2026); nas outras empresas, só depois de valer a versão com o texto.
- **O texto colado de outra ferramenta** é da empresa que o cola, e quem aprova responde pelo que publica (18.13). Os Termos não mudam por isso.
- **O produto ilustrado:** fora até o parecer do advogado (19.4).

### 19.14 O protótipo P51, versão 3

**Aprovado pelo dono em 14/12/2026.** Parte da versão 2, aprovada em 04/12/2026, e mostra:
- **o pedido** ("Planejar conteúdo"):
  - "Como criar as peças?" com as cinco formas, nenhuma marcada, o custo e a franquia em cada uma, a etiqueta "Para quem está começando", "Ajustar também os originais" nas formas 3 e 4 e a parte da forma 4;
  - as formas 3 a 5 desligadas sem a fonte para criar, com o que resolve;
  - os Stories em 0 e desligados, com a função desligada;
  - "A direção do plano (opcional)", com 4.000 letras, "Ver o que o Liame entendeu" (a lista com "Vai seguir" e "Não dá"), "Usar um modelo" e "Guardar como modelo da marca";
  - a franquia que não cabe ("Dá para criar 5 das 8");
- **o plano chegando:** "Criando as peças: 5 de 8", com os prontos já decidíveis;
- **o plano pronto:** "18 de 20 prontos", a origem de cada mídia ("Da marca", "Montada", "Ajustada pela IA", "Criada pela IA"), o símbolo de IA, o post sem produto no lugar do produto sem foto, o pedido da foto do celular e "Voltar ao produto";
- **o Story** com a pergunta escrita na imagem, na prévia 9:16, e o carrossel criado com os cartões;
- **pedir alteração:** do post (os dois campos) e do dia (o cabeçalho do dia e a gaveta), com o custo antes, a versão nova ao lado e "Ficar com as novas";
- **"O que o plano cobre"** com as quatro origens, a franquia e a direção;
- **os estados:** carregando, erro, sem fonte para criar, franquia no fim, teto de custo, a função desligada e quem só vê;
- **as notas:** as decisões D-PC-83 a D-PC-96 e o que mudou da versão 2.

**Feito em 13/12/2026:** 53 estados (19 novos e 8 ajustados) e 17 fluxos (8 novos), 70 cenários no seletor de revisão. A medida não achou nenhum problema em 494 medições: os 70 cenários em 375 e 1440 px, e os 36 novos ou mudados também em 320 e 768 px, no Lite claro e escuro e no Pro claro. Ela olhou a rolagem para o lado, o elemento fora da borda, o texto vazando a caixa, o erro no console, o id repetido e o campo sem rótulo. O símbolo de IA ficou sempre dentro da peça, com contraste de 8,03:1 sobre o branco e 19,93:1 sobre o preto. Os 44 casos de comportamento passaram.

**O que o protótipo fixa e esta seção não decidia** (as Notas, "Versão 3"; valem com a aprovação do P51):
1. O custo de cada forma usa a saída que a conferência recomendaria: com até 20% das peças sem material, "Montar com o que tem"; acima disso, "Montar e pedir o material". A franquia arredonda as imagens e conta o vídeo de 6 em 6 s.
2. O "Restam" do pedido é o saldo do mês antes do plano, e a frase diz o que o plano usa. Sem forma escolhida, o pedido mostra o que já foi usado no mês.
3. A etiqueta "Para quem está começando" sai da conta da forma 1 (menos da metade das peças com material da marca) e nunca marca a forma.
4. "Ajustar também os originais" vem desmarcado nas formas 3 e 4 e diz antes o que soma.
5. Na forma 4, a parte da IA vai primeiro à vaga do bastidor sem material, depois às vagas livres (a data, a pergunta, a comunidade) e por último à vaga do bastidor com material. A vaga do bastidor ganha outro pilar (19.3), e a parte nunca vai ao produto. Quando a parte passa do que cabe, a tela diz "o máximo sem o produto".
6. Na forma 5, o produto com foto ganha o cenário feito pela IA em volta da foto real (1 imagem por foto), e o Reels de produto continua montado com as fotos reais.
7. A ordem da criação: primeiro os ajustes feitos pelo código no servidor do Liame, que não gastam franquia; depois as imagens, pela ordem dos dias (os ajustes pelo DMS Graph e as criações, na franquia de imagem); por último os vídeos, pela ordem dos dias, na franquia de vídeo. O que não coube segue a forma de baixo: o original, outra mídia que sirva ou o pedido de material (D-PC-89).
8. A linha "Nas formas 3 a 5, a IA nunca cria…" aparece sempre embaixo das formas, também nas formas 1 e 2.
9. A peça criada pela IA não leva a faixa da marca: a marca vem nas cores, e o canto de baixo fica para o símbolo de IA. Na tela, o símbolo aparece na prévia da peça criada, não na miniatura; a foto ajustada não leva o símbolo (W15g); tirar o símbolo não gasta.
10. A direção ainda não lida, ou mudada depois da leitura: o primeiro "Pedir o plano" lê e mostra a lista, e o segundo segue. Mudar o texto depois da leitura mostra "O texto mudou depois da leitura", sem apagar a lista.
11. Os modelos: "Renomear" e "Apagar" valem na hora, e o apagar tem "Desfazer". O modelo novo só é guardado ao pedir o plano. O nome repetido é recusado, e com 10 modelos a caixa de guardar fica desligada e diz por quê.
12. O pedido do dia deixa de fora, com o motivo, o post que já saiu, o recusado, o que espera material, o que a IA ainda cria e o que tem alteração aberta. O agendado que ainda não saiu entra e perde a aprovação. Se o dia tem mais posts do que os pedidos que restam no plano, o pedido vai para a gaveta de cada post.
13. "Ficar com as novas (N)" aparece na faixa do plano e na gaveta de cada post do dia, e cada post continua com "Ficar com esta". No mês, o pedido do dia é um botão só de ícone, com o nome completo para o leitor de tela.
14. Durante a criação, o item mostra o texto pronto e "Criando a peça…" e só pode ser aceito quando a mídia chega. "Parar", no teto de custo, deixa as peças que faltam esperando, com "Continuar".

A 15ª nota só descreve os exemplos do protótipo: a forma 3 com o ajuste marcado e "Montar com o que tem"; o item esperando material, na forma 2.

### 19.15 O que depende do dono

1. ~~Aprovar o P51, versão 3, antes do código de tela.~~ Aprovado em 14/12/2026.
2. ~~O "pode rodar" das rodadas pagas desta frente, com o teto.~~ Autorizado em 14/12/2026, com o teto de US$ 15 para a frente inteira.
3. Ligar a função `stories` na Mister Burgers depois da PC17 e da PC19. A linha do `ligar-flag` foi passada em 14/12/2026. **Revisto em 15/12/2026:** segurar até aprovar a proposta do item 5, porque o texto do Story vai escrito na imagem e não está no texto em vigor (19.13).
4. A franquia do DMS Graph, se a forma 5 passar dela: hoje são 50 imagens e 150 s por mês, divididos com o Regem e com a edição de foto.
5. Aprovar o texto novo da Política 7.20 (19.13), que eu proponho junto com o código da PC18, para a versão seguinte à de 18/01/2027. **Proposto em 15/12/2026, a aprovar:** a Política (4, 6.1, 7.1, 7.14, 7.20, 7.23, 8 e 9), os Termos (2.6, 6.5, 6.7 e 9.4) e o Contrato de operador (Anexo III), nos blocos "PROPOSTA de 15/12/2026"; depois, o advogado (19.13).
6. Só se quiser o produto ilustrado: o parecer do advogado (19.4).

## 20. O pedido que sai da conversa com o Mister (aprovado em 21/12/2026)

O Mister do Regem já avisa que o plano está acabando, com o dia de decidir. Falta o pedido: até aqui ele exigia uma pessoa
dentro do Liame. O protótipo **P55** (`mockups/prototipo-pedido-pelo-mister.html`, versão 1) mostra o caminho inteiro.
**Aprovado pelo dono em 21/12/2026, com D-PC-97 a D-PC-102 como recomendadas.** O lado do Liame está em 20.1.

**O caminho**

1. O presidente toca em "Pedir um igual" no WhatsApp ou em "Para você", no Regem. Ou diz o que muda.
2. O Regem guarda o pedido e manda ao Liame um aviso assinado: "há um pedido para buscar".
3. O Liame busca o pedido na porta do Regem, com a permissão nova, e cria o plano. Cada pedido tem um número único: chegar
   duas vezes dá o mesmo plano.
4. O plano nasce como qualquer outro, "montando", e espera a aprovação no Liame. **A aprovação não muda.**
5. O Liame responde ao Regem: ficou pronto, não deu (com o motivo) ou já havia um plano. O Mister confere antes de dizer.

**O que o pedido leva:** o período, quantas postagens de cada formato, o objetivo, o produto em destaque e o nome de quem
pediu. Nunca a conversa.

**Decisões (aprovadas em 21/12/2026; as outras opções estão no P55)**

| Nº | Pergunta | Aprovada |
|---|---|---|
| D-PC-97 | Quem pode pedir pelo Mister? | Só o presidente |
| D-PC-98 | O que vai no pedido? | Só campos; a forma de criar é a do plano atual. Texto livre de outro sistema não chega à IA que monta o plano |
| D-PC-99 | Qual o limite de fábrica? | US$ 1,00 de IA por plano e 3 pedidos por mês, que quem administra o Liame muda |
| D-PC-100 | E se o Liame não buscar? | O pedido vence em 1 hora e o Mister pergunta de novo |
| D-PC-101 | O Mister lembra do plano sem aprovação? | Uma vez, no dia de decidir |
| D-PC-102 | Quem recebe o "ficou pronto"? | Só quem pediu |

A função nasce desligada, por marca, e quem liga é quem administra as contas conectadas. No Regem, um presidente libera a
permissão com a senha.

**A ordem:** primeiro o Regem (a permissão, o pedido guardado e a resposta), depois o Liame (o bloco em Contas conectadas, a
busca e o plano), e por fim a conversa. Fecha quando um plano de verdade percorrer o caminho na loja piloto, o mesmo pedido
mandado duas vezes virar um plano só e um plano que falha de propósito fizer o Mister perguntar de novo.

### 20.1 O lado do Liame (21/12/2026; migration 0210)

O contrato com o Regem está em `integracoes/regem.md` §2.8, e o que cada parte faz, em `andamento.md`. As regras que valem no
código:

- **O aviso só acorda a leitura.** O Liame lê a lista e busca cada pedido pela ligação da loja, com a permissão
  `marketing.plano.atender`. Sem aviso, a loja é lida a cada 10 minutos.
- **O pedido vira plano pelo mesmo serviço da tela**, em nome de quem ligou a função, com a forma de criar do último plano
  aprovado da marca. Sem plano anterior, não há o que copiar: a resposta é "não deu", e o primeiro plano se pede pela Agenda.
- **A ordem das conferências:** o prazo, a função ligada na marca, o plano que já cobre o período, o Instagram conectado, a IA
  ligada, o plano anterior, o limite do mês, os formatos, o período e, por fim, o limite de custo pela estimativa da tela. Tudo
  antes da primeira chamada de IA.
- **O limite de custo do pedido é o teto do plano.** A montagem do calendário não para no meio por ele: a estimativa é
  conferida antes, e as filas da criação das imagens param no teto. Na tela, a pessoa ainda pode decidir passar do teto, como
  em qualquer plano (19.9).
- **O que o Regem ouve quando não dá** é o motivo da lista dele (`montagem_falhou`, `limite_do_mes`, `limite_de_custo`,
  `formato_desligado`, `conta_desconectada`, `funcao_desligada` ou `outro`). A tela do Liame mostra o motivo mais fino, com o
  que fazer.
- **O produto em destaque** só entra se existir no ranking de vendas da marca. Hoje o Regem manda esse campo vazio, porque o
  resumo do Liame ainda não leva o produto destacado (PC10, bloco C).
