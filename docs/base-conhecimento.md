# Liame — Base de conhecimento do nicho

> **Consulta obrigatória** antes de produzir especificação, copy, política, connector ou código que dependa de plataforma, regra de mercado, lei ou padrão técnico. Regra completa em `CLAUDE.md`.
>
> **Legenda de confiança:** **[O]** documentação oficial · **[S]** fonte secundária (imprensa, blog, agregador) · **[NC]** não confirmado.
> **Validade:** cada seção tem data de verificação. Fato com mais de **90 dias**, ou marcado [S]/[NC], precisa ser **reconferido na fonte** antes de virar código (LIC-021: a fonte que nega precisa ser tão nova quanto a pergunta).
> **Como atualizar:** toda pesquisa nova entra aqui, com data, fonte e confiança. Registre também no §12 (histórico). Nunca apague um fato antigo sem registrar o que o substituiu.

## Índice

1. [Mercado e concorrentes](#1-mercado-e-concorrentes)
2. [Meta (Facebook, Instagram, WhatsApp, Threads)](#2-meta)
3. [Google (Ads, Data Manager, GA4, GBP, YouTube, Merchant)](#3-google)
4. [TikTok, LinkedIn e outras plataformas](#4-tiktok-linkedin-e-outras)
5. [E-mail e SMS](#5-e-mail-e-sms)
6. [Regulatório no Brasil](#6-regulatório-no-brasil)
7. [Regras de decisão de marketing (priors)](#7-regras-de-decisão-de-marketing-priors)
8. [Padrões técnicos: MCP, APIs, segurança de agentes](#8-padrões-técnicos)
9. [Stack verificada](#9-stack-verificada)
10. [Modelos de IA (referência, sem preferência de fornecedor)](#10-modelos-de-ia)
11. [Ecossistema DMS: o que existe e o que falta](#11-ecossistema-dms)
12. [Histórico de atualizações e fontes](#12-histórico-e-fontes)
13. [Identidade (IdP), chave mestra e âncora de auditoria](#13-identidade-chave-mestra-e-âncora)
14. [SDKs de IA, feature flags, observabilidade e supply chain](#14-sdks-de-ia-flags-observabilidade-e-supply-chain)
15. [Validação da stack (detalhes)](#15-validação-da-stack-detalhes)
16. [Interface: padrões de mercado e plataforma web](#16-interface-padrões-de-mercado-e-plataforma-web)
17. [Acesso, ciclo de vida, versões de API e modelos de mídia](#17-acesso-ciclo-de-vida-versões-de-api-e-modelos-de-mídia)
18. [Cobrança do Liame: meios de pagamento, Pix Automático e nota de serviço](#18-cobrança-do-liame-meios-de-pagamento-pix-automático-e-nota-de-serviço)
19. [Dados da região: fontes públicas e o padrão de pesquisa pelo endereço](#19-dados-da-região-fontes-públicas-e-o-padrão-de-pesquisa-pelo-endereço)
20. [Planejamento de conteúdo: mercado, API do Instagram, algoritmo e bibliotecas abertas](#20-planejamento-de-conteúdo-mercado-api-do-instagram-algoritmo-e-bibliotecas-abertas)

---

## 1. Mercado e concorrentes

*Verificado em 24/09/2026.*

### 1.1 O que mudou em 2025–2026

- **Conectar IA à conta de anúncios virou recurso gratuito das próprias plataformas.** Meta, TikTok e Amazon têm MCP oficial com escrita; Google e GA4 só leitura [O/S]. A otimização *dentro* de cada plataforma já é feita pela IA delas (Advantage+, PMax/AI Max, Smart+).
- **Agentes nativos:** Google Ads Advisor e Ask Advisor só em inglês, com aprovação humana [S]; Meta comprou a Manus (~US$2 bi), que está no Ads Manager desde fev/2026 [S]; TikTok Symphony Agent (22/06/2026) [S]; Amazon Ads Agent (jun/2026) [S].
- **Meta Business Agent** global desde 03/06/2026: atende e vende no WhatsApp, Instagram e Messenger [S].
- **ChatGPT Ads:** Ads Manager self-serve nos EUA desde 05/05/2026; testes no Brasil desde ago/2026; HubSpot e Shopify integrados em 16/09/2026 [S]. API para terceiros [NC].
- **Ad Context Protocol (AdCP):** padrão aberto para agentes de mídia sobre MCP (15/10/2025; Yahoo, PubMatic, Scope3) [S].
- **Food service no Brasil:**
  - o iFood comprou a Advolve (12/11/2025) e lançou o **Toqan** (17/09/2026), IA grátis para cerca de 500 mil parceiros [S];
  - a **Brendi** vende tráfego automatizado para restaurante: R$60/semana + mídia, 3 anúncios por semana, raio de 2–3 km, só Meta [S];
  - a **Anota AI** não faz tráfego pago.
- **Sinal sobre criativo 100% IA:** a Icon pivotou de "AI Admaker" para UGC humano [S]. Qualidade e risco jurídico ainda limitam.

### 1.2 Referências (o que copiar e onde falham)

| Quem | Preço | Copiar | Falha |
| --- | --- | --- | --- |
| mLabs (BR) | R$29,90/marca | aprovação pelo WhatsApp, portal com a marca do cliente, preço por marca | não gerencia mídia; multa de 50%; Reclame Aqui 7,3 |
| Reportei (BR) | R$74,90+ | integrações BR (Kwai, iFood, Hotmart, Kiwify, Nuvemshop), MCP, envio pelo WhatsApp | só relatório |
| RD Station (BR) | R$50–1.699 + implantação | CRM + WhatsApp oficial; Criador de Agentes a partir de out/2026 | não gerencia mídia; fidelidade de 12 meses |
| Tintim (BR) | R$197–297 | venda fechada no WhatsApp ligada ao anúncio e enviada à Meta e ao Google | lê as conversas (privacidade) |
| Metrifiquei (BR) | R$97–297 | relatório + alerta de saldo + IA entregues no WhatsApp | só relatório |
| Metricool | €10–43/marca | cria, pausa e muda verba em Meta e Google junto com as redes | sem WhatsApp |
| Bïrch (ex-Revealbot) | US$49–99 | regra em linguagem natural vira rascunho auditável; roda a cada 15 min; log | curva de aprendizado |
| Madgicx | US$49–499+ | auditoria 24/7 proativa; rotação de criativo | Trustpilot 2,2 (cobrança) |
| AdAmigo | US$99–349/conta | "revisar antes" × "aplicar sozinho", com log; white-label | preço por conta |
| Triple Whale | US$219–1.349+ | fila de aprovação dos agentes | caro; contrato anual |
| HubSpot | US$7–3.600+ | agentes por função + orquestrador; ChatGPT Ads | salto de preço |
| Windsor.ai | US$19–499 | MCP com escrita multiplataforma | insumo, não produto |
| Pipeboard | R$99–649 | preço em real; tudo nasce pausado | **licença BSL: não embutir** |

### 1.3 Lacunas e posicionamento

- A PME hoje soma mLabs + Tintim + Metrifiquei + Kommo + gestor humano. Não existe produto BR que junte tudo com agente que executa.
- A janela do português é provavelmente curta: os agentes do Google e o MCP da Meta ainda estão em inglês ou em beta restrito.
- Ferramentas globais de social não têm WhatsApp.
- **Ciclo fechado fora do marketplace** (anúncio → WhatsApp/cardápio → pedido → PDV) só é possível para quem tem o sistema de venda.
- Consentimento por categoria como recurso: ninguém trata.
- **Reclamações dominantes do setor são de cobrança:** fidelidade, multa, implantação, % do gasto, cobrança após o trial, créditos que encolhem.
- Dados de pesquisa [S]: 51% dos brasileiros só aceitam promoção de empresa que procuraram (Opinion Box, 06/2025); nota média dos bots de 5,6/10 (Mobile Time, 06/2026); 53% das empresas usam só IA básica (RD, 08/2026).

### 1.4 Riscos observados

- O Google pode gastar **2× o orçamento diário** num dia (limite de 30,4× no mês) [O]. No dia em que a verba muda, o dobro é da maior verba do dia; no mês em que muda, o que já foi gasto a mais não volta (§19.8).
- A Meta permite até **5% da verba** em posicionamentos excluídos [S].
- Teste de incrementalidade achou só **17%** das conversões que o Advantage+ se atribuía como reais [S].
- Onda de suspensões automáticas na Meta em 2025–26 [S].
- Restrições por automação agressiva (dezenas de mudanças de orçamento por hora) [S].
- Controles retirados pelas plataformas em poucos meses.

---

## 2. Meta

*Verificado em 24/09/2026.*

### 2.1 Marketing API

- **Versões** *(reconferido em 26/09/2026 na página oficial de changelog)*: **v26.0 é a mais nova** da Graph API e da Marketing API (29/07/2026, sem data de fim) [O]; v25.0 (18/02/2026) segue valendo [O]; a **v24 da Marketing API expira em 06/10/2026** [O] (a da Graph API vai até 18/02/2028). A divergência de 24/09 (tabela da Marketing API parada na v25) acabou: a tabela já lista a v26. A Marketing API tem vida curta (a v23 expirou em 09/06/2026). Upgrade automático de versão desde 29/07/2026 [S].
- **Alcance do período** *(developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-account/insights, lida em 16/10/2026, para o P23)*:
  - `reach` é "the number of Accounts Center accounts that saw your ads at least once" e "This metric is estimated" [O]: pessoas diferentes, por isso **não se soma** entre dias nem entre campanhas (o mapa de métricas da migration 0019 já dizia isso);
  - `time_increment` tem o padrão `all_days`: "one result set for the whole period" [O]; `time_ranges` aceita faixas que se sobrepõem e, com ele, `date_preset`, `time_range` e `time_increment` são ignorados [O];
  - `level` aceita `ad`, `adset`, `campaign` e `account` [O]; `date_preset` lista `today`, `last_7d`, `last_30d` e outros, mas **a página não diz se `last_7d` inclui o dia de hoje** [NC]: o Liame manda os dias escritos (o dia da leitura e os 7 e 30 dias completos até a véspera);
  - as datas no fuso da conta de anúncio: a página só diz isso de `today_spend` [NC]; o Liame segue usando o dia no fuso da conta, como na leitura diária.
- **Advantage+ unificado** (desde 29/05/2025): o status deriva de 3 alavancas (orçamento, público, posicionamento). ASC/AAC legados bloqueados em todas as versões desde 19/05/2026 [S].
- **v26** [S]:
  - saem `daily_outcomes_curve` e `estimate_dau`;
  - sai o posicionamento Explore Feed;
  - anúncio de enquete bloqueado;
  - 47 endpoints de Commerce bloqueados;
  - Special Ad Categories exigem `advantage_audience` explícito.
- **Segmentação:** exclusões por segmentação detalhada removidas (31/03/2025); conjuntos com interesses removidos pararam em 15/01/2026 [S].
- **Acesso** [O]:
  - App do tipo Business + Business Verification + App Review com **Advanced Access** (`ads_management`, `ads_read`, `business_management`) para contas de terceiros;
  - o **Marketing API Access Tier** é separado: Limited (padrão) e **Full**, que exige 500 chamadas em 15 dias com erro < 15% nas últimas 500 e não exige mais vídeo (desde 04/05/2026);
  - Standard Access funciona para quem tem papel no app (**testadores**).
  - **Reconferido em 02/10/2026** (pergunta do dono: "desde abril não precisa mais de aprovação?") [O]: continua precisando. A página de níveis de acesso diz que a permissão com acesso padrão "só pode ser solicitada de usuários que têm uma função no app" e que o acesso avançado exige verificação da empresa e análise do app, permissão por permissão (developers.facebook.com/docs/graph-api/overview/access-levels); a de autorização da Marketing API diz que o app que gerencia a conta de anúncios **de outras pessoas** precisa de acesso avançado a `ads_read` e/ou `ads_management` (…/docs/marketing-api/get-started/authorization). O que mudou em **29/04/2026** foi outra coisa: os conectores de IA da Meta (o MCP abaixo), em que o próprio anunciante liga a conta dele a uma ferramenta de IA (Claude, ChatGPT) "sem credenciais de desenvolvedor" (facebook.com/business/news/meta-ads-ai-connectors). Serve a quem usa a ferramenta com a própria conta, não a um produto que lê contas de clientes pelo próprio app.
  - **O que fez a análise do `ads_read` passar** *(observado no painel da Meta em 20/10/2026: recusada em 15/10, aprovada no mesmo dia do reenvio de 20/10)* [O]: a recusa dizia que o uso é permitido, mas o vídeo não mostrava a experiência completa; o analista viu números parados e pediu **uma leitura ao vivo** dos números de desempenho (impressões, cliques, alcance, gasto) **aparecendo no painel do app, da mesma conta de anúncios**. O feedback lista também: o login da Meta completo; a pessoa concedendo a permissão; legendas e explicação dos botões quando a interface não está em inglês; e, se o app usa **token de usuário do sistema**, dizer isso nas instruções, porque o login no navegador só aparece na hora de conectar. O vídeo aprovado mostrou: a conexão desfeita antes (para a tela de permissões aparecer), o login e a concessão, o "Ler agora" até "Lido … agora", e a mesma campanha no Gerenciador de Anúncios (mesma conta, "Últimos 7 dias", colunas de desempenho e cliques; comparar cliques **no link**, não os cliques totais), com legendas em inglês. O formulário pré-preenche as respostas do envio anterior ("Tratamento de dados", "Instruções para o analista"), e é preciso revisar: a lista de operadores estava sem dois dos cinco fornecedores do contrato. O vídeo carregado passa por um processamento antes de o item ganhar o visto.
- **Perguntas de tratamento de dados** (*Data Handling Questions*, pedidas no App Review de quem acessa dado de usuário) *(conferido em 30/09/2026 em developers.facebook.com/docs/resp-plat-initiatives/data-handling-questions/questions-preview)* [O]:
  - sobre **pedidos de autoridades públicas** por dado pessoal dos usuários, a Meta pergunta quais processos o app tem, com quatro opções: **revisão obrigatória da legalidade** do pedido; **contestar** o pedido considerado ilegal; **minimização** (entregar só o mínimo necessário); **documentação** dos pedidos, com a resposta, o fundamento legal e quem participou;
  - "autoridade pública" inclui qualquer órgão de governo ou administração pública (nacional, regional ou local) e quem exerce função ou serviço público (definição na página equivalente do Horizon OS, developers.meta.com/horizon/resources/data-handling-questions, atualizada em 02/07/2026) [O];
  - o Liame declarou as quatro; a Política de Privacidade 8 descreve o processo (30/09/2026).
- **Autenticação para SaaS:** Facebook Login for Business com `config_id` → **Business Integration System User Access Token** por cliente (não expira por padrão) [O].
  - *(verificado em 26/09/2026 em developers.facebook.com/docs/facebook-login/facebook-login-for-business e /guides/advanced/manual-flow)* [O]: diálogo `https://www.facebook.com/{versão}/dialog/oauth` com `client_id`, `redirect_uri`, `state`, `config_id`, `response_type=code` e `override_default_response_type=true`; troca em `GET https://graph.facebook.com/{versão}/oauth/access_token` com `client_id`, `redirect_uri` (igual ao do diálogo), `client_secret` e `code`; opcional `set_token_expires_in_60_days`. **PKCE não é mencionado** nesse fluxo. **Revogação por API não é documentada** para o token de usuário do sistema: a empresa remove o app em Configurações do negócio → Integrações → Apps conectados.
- **Configuração do Facebook Login for Business no painel** *(feita e observada em 28/09/2026 no app do Liame)* [O]: passos Nome → Variação de login (**Geral** ou cadastro incorporado do WhatsApp; **não muda depois**) → Token de acesso (usuário ou **usuário do sistema**; expiração **60 dias** — recomendada pela Meta — ou **Nunca**; não muda depois) → Ativos (Páginas, Contas de anúncios, Catálogos, Pixels, Instagram; cada um com "Ativo necessário" e **permissões de tarefa**: MANAGE, ADVERTISE, ANALYZE, DRAFT — **sem escolha, a Meta atribui MANAGE**) → Permissões (lista pesquisável; dependências entram sozinhas) → Criar, que devolve o **ID da configuração** (`config_id`). A página de configurações do produto avisa que o Facebook Login for Business **exige acesso avançado a `public_profile`** para uso fora de quem tem papel no app.
- **Acrescentar uma permissão ao login (para a escrita, A4)** *(reconferido em 04/10/2026 em developers.facebook.com/docs/facebook-login/facebook-login-for-business)*: a página oficial descreve só **criar** uma configuração: produto Facebook Login for Business → no menu da esquerda, **Configurations** → **+ Create configuration** (ou **Create from template**) → nome, tipo de token, ativos e permissões → **Create**, que devolve o Configuration ID; e diz que dá para ter várias configurações [O]. **Não diz se uma configuração que já existe pode ser editada**, nem o que acontece com os tokens já emitidos quando as permissões mudam [NC]. O caminho documentado para incluir `ads_management` é, então, criar outra configuração (as mesmas escolhas da atual, mais a permissão), pôr o ID dela em `META_LOGIN_CONFIG_ID_ESCRITA` (a de leitura segue em `META_LOGIN_CONFIG_ID`) e conectar a Meta de novo no Liame. Se o painel oferecer editar a configuração atual, confirmar pelo print do dono antes de orientar. **Observado no print do dono em 04/10/2026:** em Login do Facebook para Empresas → Configurações, a lista mostra a configuração `Liame - leitura de anúncios` com os botões **Copiar** e **Editar**, e no topo **Criar configuração** e **Criar do modelo** [O, pelo print]; o que a edição faz com os tokens já emitidos segue sem documentação [NC]. **Regra do Liame:** não editar a configuração de leitura enquanto o App Review de `ads_read` estiver em análise (o revisor usa o login com ela); a escrita ganha uma configuração própria, e o Liame escolhe a configuração pela empresa (a de escrita só para quem tem a flag `meta_write`). A página oficial diz que o acesso avançado a `public_profile` é exigido "before they go live", para quem não tem papel no app [O, reconferido em 04/10/2026]: não trava o piloto.
- **Rate limits** (por *business use case*, por conta, por hora) [O]:
  - `ads_management`: 300 + 40 × anúncios ativos (Limited) ou 100.000 + 40 × anúncios ativos (Full);
  - `ads_insights`: 600 + 400 × anúncios ativos (Limited) ou 190.000 + 400 × anúncios ativos (Full);
  - pontos por conta: 60 (Limited) ou 9.000 (Full); leitura = 1 ponto, escrita = 3;
  - 100 QPS de mutação por app × conta.
- **Limites operacionais** [O]:
  - **no máximo 4 mudanças de orçamento por hora por conjunto**;
  - **no máximo 10 mudanças de spend limit por dia por conta**.
- Monitorar os cabeçalhos `X-Business-Use-Case-Usage`, `X-Ad-Account-Usage` e `X-FB-Ads-Insights-Throttle`. Erros comuns: 17, 613 e 80000–80014.
- **Insights assíncronos** *(verificado em 26/09/2026 em developers.facebook.com/docs/marketing-api/insights/best-practices)* [O]:
  - `POST <objeto>/insights` devolve `{"report_run_id": ...}`;
  - consultar `GET <report_run_id>` com `async_status` e `async_percent_completion` até `"Job Completed"` e 100;
  - estados: `Job Not Started`, `Job Started`, `Job Running`, `Job Completed`, `Job Failed` (rever o pedido e tentar de novo), `Job Skipped` (expirou; pedir de novo);
  - resultado em `GET <report_run_id>/insights`, paginado;
  - recomendado para volume grande ou quando o síncrono estoura o tempo; o job pode levar até 1 hora; o `report_run_id` expira em 30 dias (não guardar).
- **Dry-run:** `execution_options=["validate_only"]` [O]. **Teto:** `spend_cap` na conta.
- **Escrita de situação e verba** *(reconferido para a A4 · X1 em 04/10/2026 nas referências oficiais de Campaign, Ad Set e Ad, mostradas na v25.0: developers.facebook.com/docs/marketing-api/reference/ad-campaign-group, /ad-campaign e /adgroup)* [O]:
  - atualizar é `POST /{campaign_id}` e `POST /{ad_id}`, com a resposta `{"success": true}`; o do conjunto (`POST /{ad_set_id}`) segue o mesmo desenho, mas a seção "Updating" da página dele não abriu inteira na leitura (página longa) [S]; os parâmetros podem ir na query da URL (o exemplo de atualização da visão geral da Graph API faz assim: developers.facebook.com/docs/graph-api/overview);
  - `daily_budget` e `lifetime_budget` são int64 na **menor unidade da moeda da conta** ("minimum denomination level, such as cents for USD": `daily_budget=2000` são US$ 20; developers.facebook.com/docs/marketing-api/bidding/overview/budgets);
  - na campanha: "All adsets under this campaign will share this budget. You can either set budget at the campaign level or at the adset level, not both";
  - `status` aceita `ACTIVE`, `PAUSED`, `DELETED` e `ARCHIVED` (na criação, só os dois primeiros); pausar a campanha pausa os filhos ativos (o `effective_status` deles vira `CAMPAIGN_PAUSED`), e pausar o conjunto pausa os anúncios ativos (`ADSET_PAUSED`);
  - `execution_options`: `validate_only` ("the API call will not perform the mutation but will run through the validation rules against values of each field"), `include_recommendations` (não vale sozinho) e, no anúncio, `synchronous_ad_review`; passando, a resposta é `{"success": true}`;
  - **o `updated_time` da campanha não muda quando a verba muda** ("If you update `spend_cap` or daily budget or lifetime budget, this will not automatically update this field"): não serve para saber se alguém mexeu;
  - leitura de um objeto: `GET /{id}?fields=…`; `account_id` (numérico, sem o `act_`) existe em campanha, conjunto e anúncio; o `effective_status` do anúncio inclui `PENDING_REVIEW`, `DISAPPROVED`, `PREAPPROVED`, `PENDING_BILLING_INFO`, `CAMPAIGN_PAUSED`, `ADSET_PAUSED`, `IN_PROCESS` e `WITH_ISSUES`;
  - verba mínima do conjunto, com a estratégia de menor custo sem teto: US$ 0,50 por dia cobrando por impressões, US$ 2,50 por cliques, curtidas ou visualizações de vídeo e US$ 40 por ações de baixa frequência; com teto de lance, pelo menos o lance (impressões) ou 5 vezes o lance (cliques e ações); em uma lista de países os mínimos dobram. Quem recusa o que fica abaixo é a validação da Meta;
  - erros documentados na atualização: 100 (parâmetro inválido), 200 (permissão), 190 (token), 613 e 80004 (limite), 2635 (versão descontinuada), 801 e, no anúncio, 368 (ação barrada por política).
- **Quanto a Meta gasta além da verba diária** *(04/10/2026)*: a página oficial de orçamentos da API (developers.facebook.com/docs/marketing-api/bidding/overview/budgets, com exemplos na v25.0) define `daily_budget` como "The average amount you're willing to spend on an ad set or campaign each day" e diz: "There may, however, be certain days when better opportunities are available. On those days, up to 25% more than your daily budget may be spent. For example, if your daily budget is $10, up to $12.50 may be spent" **[O]**. Publicações de quem anuncia (2025 e 2026) citam a Central de Ajuda da Meta para Empresas ("Sobre os orçamentos diários") com **até 75% a mais num dia** e **no máximo 7 vezes a verba diária na semana** **[S]**; a página da Central (facebook.com/business/help/190490051321426) só devolveu o título à leitura automática, então qual dos dois números vale hoje fica **[NC]**. **Regra do Liame (proposta D-A4-24):** a conferência do gasto não usa o dia: compara o gasto de 7 dias com 7 vezes a verba diária.
- **Limites da escrita** *(developers.facebook.com/docs/marketing-api/overview/rate-limiting, 04/10/2026)* [O]:
  - erro 613 com o subcódigo **1487632**: "You can only change your ad set budget 4 times per hour"; "if it exceeds the limit, the budget change for that ad set is blocked for an hour";
  - 613 com 5044001 (mutações demais: 100 por segundo por app × conta), com 1487742 (chamadas demais da conta), com 1487225 (limite de criação de anúncios) ou sem subcódigo (prevenção de abuso); 80000, 80003, 80004 e 80014 (chamadas demais da conta); 17 com 2446079 (limite do usuário) ou com 1885172 (o limite de gasto da conta mudou 10 vezes no dia); 4, com 1504022 ou 1504039 (limite do app);
  - pontos por conta: leitura 1, escrita 3; no acesso de desenvolvimento, teto de 60 pontos, queda em 300 s e bloqueio de 300 s; no acesso completo, 9.000 pontos e bloqueio de 60 s;
  - cabeçalhos de uso: `X-Business-Use-Case-Usage` (`call_count`, `total_cputime`, `total_time`, `estimated_time_to_regain_access`), `X-Ad-Account-Usage` (`acc_id_util_pct`, `reset_time_duration`, `ads_api_access_tier`) e `X-FB-Ads-Insights-Throttle`.
- **Formato do erro da Graph API** *(developers.facebook.com/docs/graph-api/guides/error-handling, 04/10/2026)* [O]: `message`, `type`, `code`, `error_subcode`, `error_user_title` e `error_user_msg` (o texto para mostrar à pessoa, no idioma do pedido) e `fbtrace_id`; os códigos 1, 2, 4, 17, 341 e 368 pedem "espere e tente de novo". O subcódigo 33 do erro 100 ("Unsupported get request. Object with ID … does not exist, cannot be loaded due to missing permissions…") é o que as respostas trazem para o objeto que sumiu [S: visto em respostas, não achado numa tabela oficial].
- **`ads_management`** *(developers.facebook.com/docs/permissions, 04/10/2026)* [O]: "allows your app to both read and manage the Ads account it owns, or has been granted access to, by the Ad account owner"; depende de `pages_read_engagement` e `pages_show_list` (entram sozinhas na configuração do login); a revisão pede o caso de uso, o login completo com a permissão concedida e os dados de desempenho (impressões, conversões, gasto, cliques e alcance) aparecendo no produto.
- **Regra do Liame para escrever na Meta (A4 · X1):** o estado é lido na Meta logo antes; a versão sai da situação e da verba (não do `updated_time`); toda escrita passa antes por `validate_only`, e a recusa dela não se repete; se alguém mexeu no objeto, nada é sobrescrito; limite de uso (os códigos acima e o cabeçalho de uso a partir de 90%) adia a execução, com 1 hora para o 613/1487632; o 368 é recusa, não espera (o Liame não insiste em ação que a Meta barrou por política); o `spend_cap` nunca é tocado. **Ferramentas (A4 · X2):** uma por tipo de objeto (campanha, conjunto e anúncio) para pausar e para retomar, e a de verba diária para campanha com orçamento de campanha ou conjunto; cada pedido mexe no máximo 10% da verba (regra do Liame; decisão do dono em 04/10/2026); no máximo 3 mudanças de verba por hora **por objeto** (a página de limites fala de 4 por hora por conjunto e não traz frase equivalente para o orçamento de campanha: o Liame aplica o mesmo limite à campanha, por cautela) [O para o conjunto; regra do Liame para a campanha]; objeto arquivado ou apagado não é mexido pelo Liame (o guia de situação diz que o arquivado só muda `name` e `status`, e o apagado, só `name`) [O]; pausar o pai passa a situação aos filhos ("all the objects below it automatically inherit that status") [O], por isso pausar a campanha para os conjuntos e os anúncios dela.
- **Criar campanha, conjunto, criativo e anúncio** *(para a A4 · X5; referências oficiais mostradas na v25.0, lidas em 05/10/2026: developers.facebook.com/docs/marketing-api/reference/ad-account/campaigns, /adsets, /adimages, /adcreatives e /ads)* [O]:
  - campanha: `POST /act_{id}/campaigns`; obrigatórios `objective` e `special_ad_categories` (lista: `NONE`, `EMPLOYMENT`, `HOUSING`, `CREDIT`, `ISSUES_ELECTIONS_POLITICS`, `ONLINE_GAMBLING_AND_GAMING`, `FINANCIAL_PRODUCTS_SERVICES`); objetivos atuais `OUTCOME_SALES`, `OUTCOME_LEADS`, `OUTCOME_ENGAGEMENT`, `OUTCOME_AWARENESS`, `OUTCOME_TRAFFIC` e `OUTCOME_APP_PROMOTION` (os antigos ainda aparecem na lista da página);
  - conjunto: `POST /act_{id}/adsets`; pede `name`, `campaign_id`, `targeting` (com o país), `status`, `daily_budget` ou `lifetime_budget` maior que zero, `optimization_goal` e `billing_event`;
  - imagem: `POST /act_{id}/adimages` com `bytes` (base64) ou `copy_from`; devolve `hash` e `url`; dá para apagar pelo `hash`. A página não diz o formato nem o tamanho aceitos (o guia de anúncios, abaixo, diz o recomendado);
  - criativo: `POST /act_{id}/adcreatives`, com `object_story_spec`, `image_hash`, `call_to_action`, `url_tags`, `degrees_of_freedom_spec` e `authorization_category` (`NONE`, `POLITICAL`, `POLITICAL_WITH_DIGITALLY_CREATED_MEDIA`);
  - anúncio: `POST /act_{id}/ads`; pede `name`, `creative` (o `creative_id` ou a especificação) e `adset_id`; erros documentados 100, 200, 613, 368, 80004, 194, 500, 2635, 190 e 105;
  - em todos: `status` na criação só `ACTIVE` ou `PAUSED`; `execution_options` com `validate_only` e `include_recommendations` (no anúncio, também `synchronous_ad_review`, que "should always be specified with validate_only"); a resposta traz `id` e `success`;
  - **a Página do Facebook é obrigatória** *(…/reference/ad-creative-object-story-spec e …/reference/ad-creative-link-data, na v26.0, lidas em 05/10/2026)* [O]: `object_story_spec.page_id` é o "ID of a Facebook page. An unpublished page post will be created on this page", e "User must have Admin or Editor role for this page"; em `link_data`, `message` é o texto principal ("The main body of the post"), `name` é o título ("Name of the link"), e ainda `description`, `image_hash`, `call_to_action` e `link` ("This url is required to be the same as the CTA link url");
  - **no Instagram** *(developers.facebook.com/docs/instagram/ads-api/guides/pages-ig-account, sem data)* [O]: "you should provide an instagram_user_id and a page_id"; o id vem da conta do Instagram ligada à Página (`GET /{page_id}/instagram_accounts`, com o token da Página) ou de uma conta apoiada na Página (`/{page_id}/page_backed_instagram_accounts`), para quem não tem conta do Instagram;
  - **permissões** *(developers.facebook.com/docs/permissions, 05/10/2026)* [O]: `ads_management` depende de `pages_read_engagement` e `pages_show_list`; `pages_manage_ads` ("Create ads for your Page. Manage ads for your Page. Create and manage ads that click to a business messaging surface") depende de `pages_show_list`; `pages_show_list` serve para "Show a person the list of Pages they manage";
  - **tipos de botão** *(…/reference/ad-creative-link-data-call-to-action, na v26.0)* [O]: a lista de `type` traz `ORDER_NOW`, `START_ORDER`, `GET_OFFER`, `SHOP_NOW`, `LEARN_MORE`, `SEE_MORE`, `WHATSAPP_MESSAGE` e `MESSAGE_PAGE`, entre mais de cem valores. **`SEE_MENU` não está nessa lista**; ele aparece entre os tipos de `asset_feed_spec`, na referência do criativo (v25.0). O botão "Ver cardápio" só é mapeado depois de um `validate_only` de verdade [NC];
  - **anúncio que leva ao WhatsApp** *(…/ad-creative/messaging-ads/click-to-whatsapp, exemplos na v25.0)* [O]: pede uma Página com número do WhatsApp ligado e as permissões `ads_management`, `pages_manage_ads`, `pages_read_engagement` e `pages_show_list`; objetivo `OUTCOME_ENGAGEMENT`, `OUTCOME_LEADS`, `OUTCOME_SALES` ou `OUTCOME_TRAFFIC`; conjunto com `destination_type: WHATSAPP`, `billing_event: IMPRESSIONS`, `optimization_goal` (`CONVERSATIONS` ou `LINK_CLICKS`, entre outros, conforme o objetivo) e `promoted_object: {page_id}`, com `whatsapp_phone_number` opcional; criativo com `link_data.call_to_action = {type: WHATSAPP_MESSAGE, value: {app_destination: WHATSAPP}}` e `link: https://api.whatsapp.com/send`;
  - **conjunto e anúncio** *(as mesmas referências, v25.0)* [O]: o conjunto aceita `campaign_id` ou `campaign_spec`, e o anúncio, `adset_id` ou `adset_spec` ("When the spec is provided, adset_id field is not required"); em `targeting`, "'countries' is required"; com verba diária e sem fim, `end_time=0`; o anúncio criado passa pela revisão (`PENDING_REVIEW`) e volta para a situação escolhida; `conversion_domain` é exigido quando a campanha divide dados com um pixel;
  - **não conferido** [NC]: os objetivos de otimização que cada objetivo de campanha aceita para o destino site, e se o `validate_only` aceita `campaign_spec` e `adset_spec`. Na X5, cada objeto é validado com o pai de verdade, na execução;
  - **Para o Liame (X5, proposta D-A4-35):** a campanha nova sai em nome de uma **Página do Facebook** da marca, e quem conecta precisa ser administrador ou editor dela. A configuração de escrita do login pede as permissões de Página (`pages_show_list`, `pages_read_engagement` e `pages_manage_ads`) além de `ads_management`, com as Páginas entre os ativos. O protótipo P10 passou a mostrar quem assina o anúncio.
  - **Reconferido para a X5 em 11/11/2026** *(as páginas oficiais, agora também em developers.facebook.com/documentation/ads-commerce/…, com exemplos na v27.0)* [O]: a versão mais recente é a **v27.0** (04/11/2026); a **v24.0 deixou de valer em 10/11/2026** (o Liame usa a v26.0 em todas as capacidades da Meta, conferido na produção no mesmo dia); a v26.0 e a v25.0 valem. O que mudou desde 05/10: com a verba no conjunto, `is_adset_budget_sharing_enabled` é obrigatório (erro 4834011 sem ele); `targeting_automation.advantage_audience` vai sempre explícito, 0 ou 1 (com 1, a idade mínima fica entre 18 e 25); o raio de `custom_locations` vai de 1 a 80 km, **com `distance_unit: kilometer`** (o padrão é milha); `instagram_actor_id` saiu (vale `instagram_user_id`); a lista de melhorias do criativo tem 23 recursos (`adapt_to_placement` ligado por padrão; a v27 pode ligar sozinha o `product_extensions`); criar Advantage+ de vendas ou de app pela API não é mais permitido (19/05/2026); `campaigns`, `adsets`, `adcreatives` e `ads` aceitam o cabeçalho `X-Client-Idempotent-Key` (a mesma chave não cria de novo); `validate_only` vale nesses quatro, não em `adimages` nem em `advideos`; o vídeo entra por `POST /act_{id}/advideos` com `file_url` (ou pelo caminho novo `video_ads` com o `rupload`) e fica pronto com `video_status = ready`; a página de mídia do Instagram pede a capa no `video_data`. Para o destino site sem pixel, o objetivo é `OUTCOME_TRAFFIC` com `LINK_CLICKS` ou `LANDING_PAGE_VIEWS` (vendas pede pixel), sem `destination_type`; o WhatsApp, `OUTCOME_ENGAGEMENT` com `destination_type: WHATSAPP`, `CONVERSATIONS` e `promoted_object.page_id`. **Não conferido** [NC]: se o raio sem `countries` passa (as páginas se contradizem: conferir com `validate_only`); o padrão das melhorias não informadas; o vídeo no anúncio do WhatsApp; a ordem de ativar (a página só diz que o anúncio passa pela revisão ao ser criado e volta à situação escolhida).
- **Melhorias automáticas do criativo (Advantage+ creative)** *(developers.facebook.com/docs/marketing-api/creative/advantage-creative/get-started, exemplos na v25.0, 05/10/2026)* [O]: cada recurso de `degrees_of_freedom_spec.creative_features_spec` tem `enroll_status` `OPT_IN` ou `OPT_OUT`; a página lista, entre outros, `text_optimizations`, `image_touchups`, `image_brightness_and_contrast`, `image_templates`, `add_text_overlay`, `enhance_cta`, `inline_comment`, `image_uncrop`, `image_background_gen`, `image_animation` e `adapt_to_placement` ("Default is opt-in"); os que geram conteúdo trazem "This feature is generated with AI"; o pacote `standard_enhancements` está descontinuado desde a v22.0. O padrão de cada recurso quando o campo é omitido não está dito (só o de `adapt_to_placement`) [NC]. **Regra do Liame (X5, proposta D-A4-31):** o criativo é criado com cada melhoria em `OPT_OUT`: o que vai ao ar é a peça que a pessoa aprovou, sem a Meta trocar texto, fundo ou recorte.
- **A miniatura do criativo (`thumbnail_url`)** *(developers.facebook.com/docs/marketing-api/reference/ad-creative, exemplos na v27.0 e leituras na v25.0; lida em 11/11/2026)* [O]: o campo `thumbnail_url` é a "URL for a thumbnail image for this ad creative"; os parâmetros `thumbnail_width` e `thumbnail_height` dizem o tamanho desenhado, em pixels, com padrão de 64 (a página não dá mínimo nem máximo). `image_url` é a imagem do criativo (a Meta guarda a imagem do endereço na biblioteca da conta). **Não conferido** [NC]: quanto tempo o endereço vale (a página não diz; o endereço traz assinatura). **Para o Liame (A3 · I14; D-A3-29 e D-A3-30):** a leitura dos criativos pede 480 × 480, e o Liame guarda uma cópia (não depende da validade do endereço).
- **O que o guia de anúncios recomenda para imagem e texto** *(facebook.com/business/ads-guide, páginas em português, sem data; lidas em 05/10/2026)* [O]:
  - Feed do Facebook, imagem: JPG ou PNG; proporção 4:5; 1.440 × 1.800 pixels; "Texto principal: 50 a 150 caracteres"; "Título: 27 caracteres"; até 30 MB; largura mínima de 600 pixels;
  - Feed do Instagram, imagem: 4:5; 1.440 × 1.800 pixels; "Texto principal: 125 caracteres"; "Título: 40 caracteres"; no máximo 30 hashtags; até 30 MB; largura mínima de 500 pixels; proporção de 400 × 500 a 191 × 100;
  - Stories do Instagram, imagem: 9:16; 1.440 × 2.560 pixels; "Deixe cerca de 14% da parte superior, 35% da parte inferior e 6% de cada lado do ativo sem texto, logotipos ou outros elementos criativos importantes";
  - são recomendações, não limites que a API recusa. **Regra do Liame (X6 e X7):** título de até 27 caracteres e texto principal de até 125 passam sem aviso; acima disso, a peça passa com aviso; a imagem sai em 4:5 e em 9:16, com o produto fora das faixas livres.
- **Conteúdo feito com IA em anúncio** *(Newsroom da Meta: about.fb.com/news/2025/02/gen-ai-transparency-metas-ads-products, de 03/02/2025, e about.fb.com/news/2026/02/meta-prepares-for-2026-us-midterms, de 19/02/2026; as duas atualizadas em 01/06/2026)* [O]: a Meta põe o rótulo "AI info" no anúncio criado ou editado de forma significativa com as ferramentas de IA generativa dela; o rótulo fica no menu de três pontos e, quando há pessoa fotorrealista gerada por IA, ao lado de "Patrocinado"; para imagem feita com ferramenta de terceiros, a Meta detecta por sinais padrão do setor e mostra a informação em "About this ad"; quem anuncia tema social, eleição ou política precisa declarar o uso de IA "in certain cases" (as condições exatas vêm da política de anúncios, que não foi lida: [S]). O nome do rótulo em português e a situação no Brasil: [NC]. **Para o Liame:** anúncio político é proibido pelos Termos, então a declaração não se aplica; a peça não leva pessoa (D-A4-9), então o rótulo ao lado de "Patrocinado" não é esperado; a tela diz que a Meta pode mostrar que a imagem foi feita com IA.
- **MCP oficial** "Meta Ads AI Connectors" (`mcp.facebook.com/ads`), beta aberto desde 29/04/2026, com cerca de 29 ferramentas no lançamento [S]:
  - o que é criado nasce pausado [S];
  - regras de governança definidas pelo dono (16/07/2026) [O];
  - para operar em nome de terceiros é preciso App Review com Advanced Access em **`ads_mcp_management`** [O/S].
  - **Reconferido em 30/09/2026** (developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-mcp-server/ads-mcp-server-overview e páginas `…/ads-mcp-server-tools-*`) [O]:
    - continua em **beta aberto**, com liberação gradual por conta (`is_ads_mcp_enabled: false` enquanto não chega [S]); sem data de GA nem lista de países ou idiomas [NC];
    - a documentação lista hoje **91 ferramentas em 7 categorias**: relatórios (7: `ads_get_ad_entities` com gasto, CTR, CPC, CPM e conversões; benchmarks, anomalias, tendência), criação e gestão (28; tudo nasce pausado e ativar exige `ads_activate_entity` com confirmação no cliente de IA), catálogo (34), sinais e datasets (13; **nenhuma envia evento da Conversions API**), ajuda (2), testes A/B e lift (7) e log de atividades (1);
    - **não aparecem** `url_tags`, relatórios assíncronos (`report_run`) nem anúncios de parceria (anunciados em 15/09 [S]) [NC];
    - **com app próprio:** caso de uso "Create & manage ads with ads MCP server", Facebook Login for Business ou `Authorization: Bearer <token de usuário>`, com `ads_mcp_management`, `ads_read`, `ads_management`, `catalog_management`, `business_management`, `pages_show_list` e `instagram_basic` (…/ads-mcp-server-get-started) [O]; a referência de permissões pede screencast de App Review para `ads_mcp_management` (developers.facebook.com/docs/permissions) [O]. **O MCP não dispensa App Review nem verificação: acrescenta uma permissão a revisar.** Sem caminho documentado com token de usuário de sistema no MCP [NC]; a **CLI oficial** (`pip install meta-ads`, Python) usa token de usuário de sistema [O];
    - **limites de uso:** a documentação do MCP não fala; presume-se os da Marketing API (BUC) [S/NC];
    - quem consome um MCP da Meta — e o agente — fica sob os **Platform Terms** (retenção, usos proibidos, transparência; o Tech Provider usa os dados só em nome do cliente e separados por cliente, 5.b); a Meta alerta para injeção de instruções (developers.facebook.com/documentation/mcp) [O];
    - **identificação de agente:** mandar `User-Agent: NomeAgente/versão (modelo) cliente-http`, sem se passar por outro agente (developers.facebook.com/llms.txt) [O].
- **Outros MCPs da Meta** *(verificado em 30/09/2026)* [O]:
  - **WhatsApp Business Tools MCP** (`mcp.facebook.com/whatsapp_business_tools`, beta, liberação gradual): números, templates, webhooks, envio e link para token de usuário de sistema; age "como você" nos próprios ativos — ferramenta de desenvolvedor, não conector de SaaS; limite por usuário e por ferramenta;
  - **Meta Social Technologies MCP** (`/devtools`, ex-Developer Tools, beta): status do App Review, conformidade, uso da API e webhooks — útil para acompanhar a revisão dos apps da DMS;
  - Instagram, Páginas e Conversions API **não têm MCP próprio** (Instagram só como ferramentas do MCP de anúncios).
- **MCPs de anúncios de terceiros:** Pipeboard (BSL 1.1, 42 ferramentas) usa **o app aprovado dele** e o selo de parceiro; GoMarble (MIT) usa o token do próprio usuário [S]. O modelo é o do Liame: a permissão vem sempre de um app aprovado.
- Custom Audience por lista exige o aceite de termos por conta. Telefone BR em **E.164 (+55 e 9º dígito)** antes do SHA-256.

- **Parâmetros de URL dos anúncios** *(verificado em 29/09/2026 em facebook.com/business/help/2360940870872492)* [O]:
  - dinâmicos: `ad_id={{ad.id}}`, `adset_id={{adset.id}}`, `campaign_id={{campaign.id}}`, `ad_name`, `adset_name`, `campaign_name`, `placement`, `site_source_name` (`an`, `fb`, `ig`, `msg`, `th`) e `media_type` (só catálogo Advantage+);
  - os de **nome congelam o nome da 1ª publicação** (renomear depois não muda o valor): o id é a evidência, nunca o nome;
  - não funcionam em anúncio de **coleção nos posicionamentos do Instagram**;
  - a Meta pode acrescentar sozinha origem, meio (`paid`) e os ids de anúncio, conjunto e campanha.
- **`url_tags`** *(developers.facebook.com/docs/marketing-api/reference/ad-creative, 29/09/2026)* [O]: campo do **AdCreative**, não do Ad; lê-se por `GET /{ad-id}?fields=creative{url_tags}`. A descrição oficial fala só de page post, message e canvas app install [O]; o uso nos anúncios de link comuns e a presença na v26.0 são inferidos (o changelog da v26.0, de 29/07/2026, não o altera) [NC].
- **Anúncio feito de publicação que já existia** *(developers.facebook.com/docs/marketing-api/reference/ad-creative, 01/10/2026)* [O]: no AdCreative, `object_story_id` é o "ID of a Facebook Page post to use in an ad" e `effective_object_story_id` o id da publicação usada, orgânica ou não publicada; `source_instagram_media_id` e `instagram_permalink_url` fazem o mesmo papel para publicação do Instagram. O link desses anúncios fica **na publicação**, não em `object_story_spec` nem em `asset_feed_spec` (que vêm vazios). A descrição oficial de `url_tags` é exatamente para este caso: "A set of query string parameters which will replace or be appended to urls clicked from page post ads". `object_url` é só para link ad sem página ("This URL is not connected to a Facebook page"), e `link_url` é a aba da página, não o destino do anúncio. Ler o link da própria publicação exigiria ler a publicação da Página, com permissão de Página além de `ads_read` [NC: não conferido; não está no caso de uso em revisão]. **Medido no piloto (01/10/2026):** 14 de 18 anúncios ativos sem link no criativo e sem `url_tags` (11 de tipo `SHARE`, 8 deles em campanhas de vendas); 3 com destino `INSTAGRAM_PROFILE`; 1 com link lido. Consequência para o produto: para esses anúncios, o rastreio do Liame entra pelo campo "Parâmetros de URL", e é por ele que o Liame confere.
  - **Reconferido para a F5 (29/09/2026)** *(developers.facebook.com/docs/instagram/ads-api/guides/url-tags-for-tracking)* [O]: o guia "Use URL Tags for Tracking" põe o rastreio no `url_tags` do **AdCreative**, no formato `chave=valor` unidos por `&`, com os parâmetros dinâmicos `{{campaign.id}}`, `{{adset.id}}`, `{{ad.id}}`, `{{campaign.name}}`, `{{adset.name}}` e `{{ad.name}}`; os de nome guardam uma foto do nome na 1ª publicação. Que o campo "Parâmetros de URL" do Gerenciador de Anúncios grava no `url_tags` é o que as fontes secundárias dizem [S]: a conferência do rastreio (F5) mostra no piloto.
  - **Onde o criativo diz para onde leva (referência v26.0, 29/09/2026)** [O]: `object_story_spec.link_data.link` ("tem de ser o mesmo link do botão") e `child_attachments[].link` (carrossel: 2 a 5 cartões, até 10) em developers.facebook.com/docs/marketing-api/reference/ad-creative-link-data; `video_data.call_to_action.value.link` (ad-creative-video-data e ad-creative-link-data-call-to-action-value); `asset_feed_spec.link_urls[]` com `website_url` e **`url_tags` próprio de cada link** (ad-asset-feed-spec-link-url); `object_url` no AdCreative ("abre no clique de um anúncio de link", página mostrada na v25.0). Anúncio de publicação existente (`effective_object_story_id`) não traz o link sem permissão da Página: fica "não verificado".
  - **Destino do conjunto** (`destination_type` do Ad Set, página mostrada na v25.0, 29/09/2026) [O]: `WEBSITE`, `APP`, `MESSENGER`, `APPLINKS_AUTOMATIC`, `WHATSAPP`, `INSTAGRAM_DIRECT`, `FACEBOOK`, `MESSAGING_MESSENGER_WHATSAPP`, `MESSAGING_INSTAGRAM_DIRECT_MESSENGER`, `MESSAGING_INSTAGRAM_DIRECT_MESSENGER_WHATSAPP`, `MESSAGING_INSTAGRAM_DIRECT_WHATSAPP`, `SHOP_AUTOMATIC`, `ON_AD`, `ON_POST`, `ON_EVENT`, `ON_VIDEO`, `ON_PAGE`, `INSTAGRAM_PROFILE`, `FACEBOOK_PAGE`, `INSTAGRAM_PROFILE_AND_FACEBOOK_PAGE`, `INSTAGRAM_LIVE`, `FACEBOOK_LIVE` e `IMAGINE`.
  - **Expansão de campos aninhados** (`object_story_spec{link_data{link}}`) na aresta `adcreatives`: só em exemplo de terceiros [S]. O conector pede assim e, se a Meta recusar (erro 100) ou responder "dados demais" (código 1, "Please reduce the amount of data you're asking for"), lê sem os campos de URL e segue, com os anúncios "não verificados": confirmar na primeira leitura real.
- **Uso dos dados de anúncio da Meta** *(Padrões de Publicidade, "Data use restrictions", transparency.meta.com/policies/ad-standards, 29/09/2026)* [O]:
  - só **agregados e anônimos** e só para avaliar as campanhas da Meta do próprio anunciante;
  - **proibido misturar dados de campanhas de vários anunciantes** (nada de benchmark entre clientes com dado da Meta);
  - **proibido levar dado de anúncio da Meta, mesmo agregado ou derivado, a outra rede de anúncios**, bolsa ou *data broker*;
  - pode ser compartilhado com quem age em nome do anunciante (prestador de serviço, como o Liame).
  - Business Tools Terms 2.a.ii (03/11/2025): relatórios e análises gerados pelas Business Tools não vão a terceiros sem acordo escrito [O].
  - **Regra do Liame:** proveniência por campo; dado da Meta nunca vai ao Google nem o do Google à Meta (ADR-019 item 9).

### 2.2 Instagram, Facebook Pages, Threads

- **IG:**
  - foto (**só JPEG**), vídeo, Reels, Stories, carrossel de até **20** itens [O] (eram 10 na leitura de 09/10/2026);
  - **100 publicações via API por 24 h** (janela móvel) [O]: consultar `content_publishing_limit` antes (a seção do carrossel e a referência do `media_publish` dizem 50: ver a reconferência de 28/11/2026, abaixo; o carrossel conta como uma);
  - mídia em **URL pública**;
  - DM só na janela de 24 h após a mensagem do usuário;
  - Instagram Login dispensa Página.
- **Direct pela API (login do Facebook), lido em 11/11/2026 para a Z12 (P39)** **[O]** (`developers.facebook.com/documentation/business-messaging/instagram-messaging/`: overview, get-started, webhooks, features/send-message, features/private-replies, features/conversation-routing e features/user-profile; `…/messenger-platform/conversations`, `…/error-codes` e `…/overview/rate-limiting`; `docs/graph-api/reference/page/messages`; `docs/features-reference/human-agent`):
  - permissões `instagram_basic`, `instagram_manage_messages` e `pages_manage_metadata` (o envio pede a tarefa de mensagens na Página); com o acesso padrão, só quem tem papel no app; o resto pede a análise e a verificação do negócio; o Instagram da marca precisa liberar as mensagens para as ferramentas conectadas (sem isso, o erro `200/2534041`);
  - a janela: 24 horas depois da última mensagem da pessoa (até 7 dias quando veio de um anúncio de clique para o Direct); fora dela, o erro `10/2534022`; a etiqueta `HUMAN_AGENT` (até 7 dias, `messaging_type = MESSAGE_TAG`) é a feature "Human Agent", com análise e verificação do negócio;
  - o aviso de mensagem (webhook) só chega a app publicado ("regardless of app review status"), e, sem a análise, só das pessoas com papel no app; a consulta (`GET /{page-id}/conversations?platform=instagram`) pede o app de um negócio verificado, tem 2 chamadas por segundo por conta, não pagina por data e só entrega o texto das 20 mensagens mais novas de cada conversa; os Pedidos parados há 30 dias somem;
  - o envio: `POST /{page-id}/messages` com `recipient.id` = IGSID; texto até 1.000 bytes em UTF-8 (a página também diz "1.000 caracteres": vale o menor); até 10 imagens; reação só `love`;
  - chegam texto, mídia, compartilhamento (só o endereço), resposta e menção em story (a mídia do story não pode ser guardada), reação (`message_reactions`) e mensagem apagada (`is_deleted`: o app tem de apagar também); figurinha e GIF não chegam; ler pela API não marca como lida no Instagram; o Pedido respondido por app vai para a pasta Geral;
  - a resposta particular a um comentário: uma por pessoa, até 7 dias depois do comentário, com o link do post; pede o acesso avançado e a feature Human Agent;
  - dois apps na mesma conta: sem o app padrão escolhido (Conversation Routing), os dois recebem tudo e podem responder a mesma mensagem; o dono da conversa sai em `GET /{page-id}/thread_owner?recipient=<IGSID>`, e a Meta recusa quem não é (`100/2534037`, `10/2018300`) [NC: se a coordenação vale entre o login do Instagram e o do Facebook];
  - o nome e o @ de quem escreveu (`GET /{IGSID}?fields=name,username,is_user_follow_business,…`) só depois da primeira mensagem dela; a automação avisa que é automática quando a lei pede.
- **Pages:** métricas antigas (`page_impressions`, `page_fans`, `post_impressions`) descontinuadas em 15/11/2025, substituídas por `views` e `follows` [O]. Nova leva em 15/06/2026 [S].
- **Threads:** texto até 500 caracteres; carrossel de 2–20 itens; **250 posts, 1.000 respostas e 100 exclusões por 24 h** [O].
- **Reconferido em 09/10/2026, para o plano da A6** **[O]** (`developers.facebook.com/docs/instagram-platform/content-publishing`, `…/docs/threads/overview` e `…/docs/threads/posts`): no Instagram, "JPEG is the only image format supported"; carrossel de até 10; "100 API-published posts within a 24-hour moving period" (o carrossel conta como um), com a consulta em `GET /<IG_ID>/content_publishing_limit`; "the media must be hosted on a publicly accessible server at the time of the attempt" (envio em partes só para vídeo grande, e só com o Facebook Login for Business); conta profissional ligada a uma Página; permissões `instagram_basic`, `instagram_content_publish` e `pages_read_engagement`; sem etiqueta de compra e sem filtro. No Threads, existe post só de texto (`media_type=TEXT`), até 500 caracteres e 5 links; imagem e vídeo por endereço público ("We will cURL your image using the URL provided so it must be on a public server"); dois passos (`POST /{id}/threads` e `POST /{id}/threads_publish`, com cerca de 30 segundos entre eles); os limites de 250 posts, 1.000 respostas e 100 exclusões seguem; permissões `threads_basic`, `threads_content_publish`, `threads_manage_replies` e `threads_delete`. **Consequência para o Liame:** post com foto exige um endereço que a Meta consiga buscar na hora; o ADR-021 não aceita arquivo público, então o caminho a testar é o endereço assinado de curta duração **[NC até o teste]**.
- **Reconferido em 21/10/2026, para a Z5 (o post no trilho)** **[O]**, nas páginas oficiais (`developers.facebook.com/docs/instagram-platform/content-publishing`, `…/instagram-graph-api/reference/ig-user/media`, `…/docs/pages-api/posts`, `…/docs/graph-api/reference/page/photos/` na v26.0, `…/docs/threads/posts` e `developers.google.com/my-business/content/posts-data`, atualizada em 28/08/2026, com a referência `localPosts` v4.9):
  - **Instagram:** o carrossel passou a até **20** itens ("Carousels are limited to 20 images, videos, or a mix of the two"; a nota de 09/10 dizia 10). A Meta busca a imagem na hora de criar o contêiner ("We will cURL your image using the passed in URL so it must be on a public server"). O contêiner não publicado vence em 24 horas (`EXPIRED`); a situação se consulta em `GET /<id>?fields=status_code`, uma vez por minuto, por até 5 minutos. O texto alternativo (`alt_text`) existe desde 24/03/2025. Pelo Facebook Login, as permissões são `instagram_basic`, `instagram_content_publish` e `pages_read_engagement`, **mais `ads_management` e `ads_read` quando quem autoriza tem papel no Gerenciador de Negócios da Página** (o caso do dono do piloto); pelo Instagram Login, `instagram_business_basic` e `instagram_business_content_publish`, no `graph.instagram.com`. O limite segue em 100 posts por 24 horas (`content_publishing_limit`), mas a seção do carrossel diz 50 **[NC: a página se contradiz; o Liame consulta o limite antes, A6-11]**. Pela referência do `POST /<IG_ID>/media` (v26.0): a legenda vai até **2.200 caracteres, 30 hashtags e 20 menções**; a imagem é JPEG de até **8 MB**, na proporção de **4:5 a 1,91:1**, com a largura de 320 a 1.440 px (fora disso, o Instagram aumenta ou reduz). **Sem agendamento na API** (nenhum parâmetro de data no fluxo de publicar): a D-A6-8 continua, quem segura a hora é o Liame. **A legenda não tem link que abre** **[S]** (fontes secundárias lidas em 21/10/2026; a página oficial não diz): a D-A6-22 propõe medir o post do Instagram pelo cupom.
  - **Página do Facebook (foto):** `POST /{page-id}/photos` com `url` ("The URL of a photo that is already uploaded to the Internet"), `caption` (o `message` está descontinuado), `published`, `scheduled_publish_time` (só Páginas; no post de texto, de 10 minutos a 30 dias) e `alt_text_custom`; o `provenance_info` é opcional, mas, se for mandado, `is_gen_ai` e `provenance_type` são obrigatórios. Arquivo de até **4 MB** (.jpeg, .bmp, .png, .gif, .tiff); a Meta tira a localização e redimensiona. Token da Página de quem pode `CREATE_CONTENT`, com `pages_read_engagement`, `pages_manage_posts` e `pages_show_list`. Apagar: `DELETE /{page_post_id}` (`{"success": true}`). A página não diz como a imagem é buscada **[NC; o teste da D-A6-10, em 28/10/2026, conferiu só o Instagram: a Página se confere no primeiro post]**.
  - **Threads** (`graph.threads.com/v1.0`): imagem JPEG ou PNG, até **8 MB**, proporção até 10:1, largura de 320 a 1.440 px (a maior é reduzida), em sRGB; "Threads retrieves your image from the URL provided, so it must be on a public server"; esperar uns 30 segundos entre criar e publicar; até 5 links distintos por post (desde 22/12/2025, o excesso falha na criação com `THREADS_API__LINK_LIMIT_EXCEEDED`). Sem agendamento.
  - **Perfil da Empresa no Google (post):** `POST https://mybusiness.googleapis.com/v4/accounts/{accountId}/locations/{locationId}/localPosts` com `languageCode`, `summary`, `topicType` e `media` (`mediaFormat: PHOTO`, `sourceUrl`); o botão é o `callToAction` (`ORDER` leva ao pedido; também `BOOK`, `SHOP`, `LEARN_MORE`, `SIGN_UP`, `CALL`); editar com `PATCH … ?updateMask=`; apagar com `DELETE`; o post de produto não sai pela API. Pela referência (v4.9): `summary` sem limite de tamanho escrito **[NC]**; `media` só aceita o `sourceUrl`; as situações do post são `LIVE`, `PROCESSING`, `REJECTED` (recusado pela política de conteúdo), `SCHEDULED` e `RECURRING`, e `searchUrl` dá o endereço do post na busca. A referência tem a situação `SCHEDULED`, mas nenhum campo de agendar **[NC]**: a D-A6-8 continua (o Liame segura a hora). Depende do acesso à API do Perfil (Z1, pedido em 15/10/2026).
  - **Consequência para o Liame:** a cópia guardada pelo ADR-021 (JPEG, lado maior até 2.048 px) serve aos quatro canais, com dois cuidados na Z5: o **Facebook recusa acima de 4 MB** (a cópia costuma ter menos de 2 MB; a Z5 confere e regrava mais leve se passar) e o **Threads reduz para 1.440 px** de largura. Todas as redes buscam a imagem por endereço. **Conferido em 28/10/2026 (o teste da D-A6-10, no piloto):** o Instagram baixou a foto pelo endereço assinado de 5 minutos, e o contêiner ficou pronto (`FINISHED`), sem publicar. O Facebook, o Threads e o Perfil no Google se conferem no primeiro post de cada um.
  - **Reconferido em 29/10/2026, para a Z5b, parte 2 (o post no Instagram)** **[O]** (`…/docs/instagram-platform/content-publishing` e a referência `…/instagram-graph-api/reference/ig-user/content_publishing_limit`, v26.0): o contêiner (`POST /<IG_ID>/media`, com `image_url` e a legenda; o exemplo da página manda o corpo em JSON) volta `{"id": …}`; a situação em `GET /<IG_CONTAINER_ID>?fields=status_code`, com `EXPIRED` ("not published within 24 hours"), `ERROR`, `FINISHED`, `IN_PROGRESS` e `PUBLISHED`, e a recomendação "querying a container's status once per minute, for no more than 5 minutes"; a publicação em `POST /<IG_ID>/media_publish` com `creation_id`, que volta o id do post. O limite: `GET /<IG_USER_ID>/content_publishing_limit` com `fields` (`quota_usage`, o que o app publicou desde `since`, e `config`, com `quota_total` e `quota_duration`); a referência diz **50** em 86.400 segundos, e a página geral, 100 (o Liame lê o número). O token: no login unificado (Facebook Login for Business, o do Liame), o token de usuário do sistema da integração, no `graph.facebook.com`, com `instagram_basic` e `instagram_content_publish`. **[NC]:** o que acontece ao chamar o `media_publish` duas vezes com o mesmo contêiner (a página não diz: o Liame nunca o faz, e o teste supõe o pior, dois posts); o erro 9007 (subcódigo 2207027, "a mídia ainda não está pronta") ao publicar o contêiner que ainda prepara a foto (fontes secundárias; o Liame espera, como no `IN_PROGRESS`); e a data do post na lista (`timestamp`, no formato `+0000`, sem os dois-pontos, em segundos), que o Liame lê nos dois formatos.
  - **Reconferido em 29/10/2026, para a Z5b, parte 3 (a foto na Página)** **[O]** (`…/docs/graph-api/reference/page/photos/`, `…/reference/photo/` e `…/docs/pages-api/getting-started`, v26.0): o token da Página sai da lista das Páginas de quem autorizou (`GET /{user-id}/accounts`, ou `/me/accounts`: cada Página com o token dela, o nome, o id e as **tarefas**; publicar pede a tarefa `CREATE_CONTENT` e `pages_manage_posts`, `pages_read_engagement` e `pages_show_list`); a foto em `POST /{page-id}/photos` com `url` ("a photo that is already uploaded to the Internet") e `caption` (o `message` e o `name` estão descontinuados), que volta `id` e `post_id`; até 4 MB (.jpeg, .bmp, .png, .gif, .tiff); a leitura das fotos em `GET /{page-id}/photos` com `type=uploaded` pede a tarefa `MODERATE`; no `Photo`, o `name` "corresponds to caption when creating photos", com `created_time`, `link` e `page_story_id`; apagar é `DELETE /{photo_id}` (`{"success": true}`). Erros da publicação listados: 368, 324 ("Missing or invalid image file"), 200, 190, 100, 240 e 283. **[NC]:** se o token de usuário do sistema serve direto como o da Página (a página não fala dele: o Liame pega o da lista), como a Página busca a imagem (o primeiro post confere) e como evitar a foto repetida (a referência não fala: o Liame confere as fotos da Página antes).
  - **Reconferido em 30/10/2026, para a Z5d, parte 6 (apagar das redes)** **[O]** (`…/instagram-platform/instagram-graph-api/reference/ig-media`, `…/docs/pages-api/posts` e `…/docs/facebook-login/facebook-login-for-business`, v26.0): no Instagram, apagar é `DELETE /<IG_MEDIA_ID>` ("Delete Instagram Media"), pelo Facebook Login com `instagram_basic` e **`instagram_manage_contents`** (o Instagram Login não aparece na tabela do apagar); volta `success` e `deleted_id`; vale para o post que não é anúncio, o story, o reel e o carrossel inteiro ("Individually deleting media within a carousel is not supported"); o tipo que não se apaga volta o subcódigo 2207073 ("Media Type Not Supported"). A página mostra o método como `DELETE` no texto e `POST` no bloco do exemplo **[NC: o Liame usa o `DELETE` do texto]**. Na Página, apagar é `DELETE /{page_post_id}` com o token da Página, que volta `{"success": true}`; a seção não diz a permissão nem a tarefa do apagar, e a introdução das Pages API pede, para os posts em geral, `pages_manage_engagement`, `pages_manage_posts`, `pages_read_engagement` e `pages_read_user_engagement`, e as tarefas `CREATE_CONTENT`, `MANAGE` e `MODERATE` **[NC: qual delas o apagar pede; o primeiro apagar confere]**. No Facebook Login for Business, `instagram_manage_contents` está disponível para o token de usuário e para o de usuário do sistema da integração (a mesma tabela traz `instagram_content_publish` e `pages_manage_posts`): é marcar na configuração do login (o dono) e conectar a Meta de novo. **[NC]:** o que a Meta responde ao apagar o que já foi apagado direto na rede (o código 100 com o subcódigo 33 é o "não existe, não alcança ou não aceita" de qualquer objeto: o Liame não afirma que o post saiu).
  - **Reconferido em 07/12/2026, para a Z5 (o post no Perfil da Empresa no Google)** **[O]** (o guia `developers.google.com/my-business/content/posts-data` e a referência v4 de `accounts.locations.localPosts`, com o `LocalPost` e o `MediaItem`): criar é `POST https://mybusiness.googleapis.com/v4/{parent=accounts/*/locations/*}/localPosts`, com `languageCode`, `summary`, `topicType` (obrigatório; o post comum é `STANDARD`), `media` (`mediaFormat: PHOTO`; "sourceUrl is the only supported data field for a LocalPost MediaItem") e o `callToAction` (`actionType: ORDER`, "This post wants a user to order something", com a `url`); volta o `LocalPost` criado, com o `name` (`accounts/{a}/locations/{l}/localPosts/{p}`), o `state` (`LIVE`, `PROCESSING`, `SCHEDULED`, `RECURRING` ou `REJECTED`, "rejected due to content policy violation") e o `searchUrl` ("The link to the local post in Google search"). Listar é `GET …/localPosts`, com `pageSize` de 1 a 100 (20 por padrão), `localPosts` e `nextPageToken`. Apagar é `DELETE …/localPosts/{p}`, que volta o corpo vazio; "Returns NOT_FOUND if the local post does not exist". A foto: "all photos must measure a minimum of 250px on the short edge, with a file size of at least 10240 bytes". O escopo é o `business.manage`, o mesmo das avaliações (Z1). **[NC]:** o tamanho máximo do `summary` (o Liame fica nos 1.500 caracteres que o post tem na tela do próprio Google, **[S]**), a foto máxima (vai a cópia do ADR-021: JPEG, lado maior até 2.048 px) e a cota de posts por loja; nenhum campo de agendar (a D-A6-8 continua). O nome do post não tem tamanho escrito: o `external_id` do canal passou de 120 para até 300 caracteres (migration 0195). **Consequência para o Liame:** o post no Perfil leva uma foto (sem Story, vídeo ou carrossel), o link do post vai no botão "Pedir online", a conferência "já saiu?" lê a lista da loja, e o `REJECTED` fica como não saiu. O primeiro post de verdade confere a busca da foto pelo endereço de 5 minutos (D-A6-10) e o `PROCESSING` que vira `REJECTED` depois (não é relido nesta entrega; Z7).
- **Reconferido em 28/11/2026, para a PC7 (o carrossel no trilho)** **[O]** (`developers.facebook.com/docs/instagram-platform/content-publishing`, `…/instagram-graph-api/reference/ig-user/media`, `…/reference/ig-user/media_publish`, `…/docs/graph-api/reference/page/photos`, `…/reference/page/feed` e `…/docs/graph-api/changelog`, com o da v27.0 e o da Instagram Platform):
  - **Versão:** a v27.0 saiu em 04/11/2026; a v26.0 (a do Liame) é de 29/07/2026, sem data de fim ("Available until" TBD). O changelog da v27.0 não muda nada do carrossel, da publicação, do `photos` nem do `feed`, e as referências já mostram os exemplos na v27.0. No changelog da Instagram Platform: o `is_ai_generated` (22/06/2026) vai só no contêiner do carrossel ("Setting this parameter on carousel children will result in an error"), e o `media_url` pode faltar na leitura do vídeo filho de carrossel (30/07/2026).
  - **Instagram:** cada item em `POST /{ig-user-id}/media` com `image_url` (a foto) ou `video_url` com `media_type=VIDEO` (o vídeo) e `is_carousel_item=true`; o Reels não entra ("Reels cannot appear in carousels"). O carrossel em `POST /{ig-user-id}/media` com `media_type=CAROUSEL`, `children` (os ids separados por vírgula, até 20) e, só nele, `caption`, `collaborators` (até 3), `location_id` e `share_to_feed`: a legenda e o lugar são "Not supported on images or videos in carousels", e o `alt_text` vale por item de imagem. A situação em `GET /{container-id}?fields=status_code` (`EXPIRED`, `ERROR`, `FINISHED`, `IN_PROGRESS`, `PUBLISHED`), uma vez por minuto, por até 5 minutos; o vídeo sobe sem esperar e se espera o `FINISHED`. A publicação em `POST /{ig-user-id}/media_publish` com `creation_id` (o do carrossel), que volta `{id}` e pode trazer `config_issue` (`CAPTION_NOT_ATTACHED`, `USER_TAGGING_FAILURE`: publicou, mas algo caiu). Os limites: até 20 itens, foto e vídeo misturados; o mínimo não está escrito; "Carousel images are all cropped based on the first image in the carousel, with the default being a 1:1 aspect ratio"; a foto só em JPEG, até 8 MB, de 4:5 a 1,91:1, com a largura de 320 a 1.440 px, em sRGB; o vídeo no carrossel sem especificação nas páginas lidas (só as do Reels e do Story); o contêiner vence em 24 horas; até 400 contêineres por 24 horas; o carrossel conta como UMA publicação.
  - **As contradições:** o limite de publicações por 24 horas é 100 no guia e 50 na seção do carrossel e na referência do `media_publish` (o Liame segue lendo o número em `content_publishing_limit`, A6-11); a referência do `media` lista `product_tags`, e o guia diz "Shopping tags are not supported" (o Liame não usa).
  - **Página (várias fotos num post):** cada foto em `POST /{page-id}/photos` com `url` (pública) e `published=false` (o `temporary=true` é só do post agendado), que volta o id; a foto sem post fica guardada cerca de 24 horas ("we delete them" depois). O post em `POST /{page-id}/feed` com `message` e `attached_media[0]={"media_fbid":"<id>"}`, `attached_media[1]=…`. As fotos em .jpeg, .bmp, .png, .gif e .tiff, até 4 MB (o PNG, de preferência até 1 MB). Agendar: `published=false`, `scheduled_publish_time` (de 10 minutos a 75 dias) e `unpublished_content_type=SCHEDULED`. Permissões `pages_manage_posts`, `pages_read_engagement` e `pages_show_list`, com a tarefa `CREATE_CONTENT` na Página. **[NC]:** o limite de itens em `attached_media` e se o vídeo vai junto com as fotos (não estão nas páginas); o exemplo manda `attached_media` em formulário, e o Liame manda o corpo em JSON, como as outras chamadas, com a lista de objetos `{"media_fbid": …}` (o primeiro carrossel de verdade confere).
  - **Consequência para o Liame (PC7, parte 1; migration 0175):** o carrossel só de fotos (o vídeo no carrossel não tem especificação oficial nas páginas lidas), de 2 a 10 (o limite da Página não está escrito: 10 é o que se sabe que passa nos dois canais); todas recortadas na proporção da primeira (4:5 em pé, 1:1 quadrada ou deitada), cada uma na posição escolhida. No Instagram, os contêineres dos itens, o do carrossel com a legenda, a situação e o `media_publish`, com a conferência de "já saiu" pela legenda, como o post de foto; na Página, as fotos inteiras com `published=false` e o `feed` com `message` e `attached_media`, com a conferência de "já saiu" pelo texto nos posts da Página (`GET /{page-id}/posts`, a capacidade `pagina_posts`). **[NC, o pior caso no teste]:** o contêiner do item sozinho não se publica, o mesmo item não serve a dois carrosséis e a foto sem post já usada não serve a outro post.
- **A autorização para publicar (28/10/2026)** **[O]**, na página oficial do Facebook Login for Business (lida em 28/10/2026) e no painel do app, com o dono:
  - para o token de usuário do sistema, a página lista como disponíveis `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`, `pages_manage_posts` e `read_insights`; os ativos da configuração incluem Páginas, Contas de anúncios e Contas do Instagram;
  - a página só descreve criar a configuração, mas o painel tem **Editar**, que mantém o número dela (`config_id`). Na edição, a etapa Ativos trouxe as tarefas da conta de anúncios **vazias**, e a tela avisa que, sem tarefa, vale "Gerenciar" (MANAGE): remarcar as tarefas antes de salvar. Os detalhes da configuração, depois de salvar, mostram as tarefas e as permissões que valem;
  - no português do painel, o submenu do Login do Facebook para Empresas tem dois "Configurações": o primeiro são os ajustes do OAuth; o segundo, abaixo de "Início rápido", a lista das configurações de login;
  - a autorização mostra os ativos do portfólio do perfil que entra: o Instagram e a Página do piloto ficam no portfólio do cliente ("BM - Mister Burguer"), alcançado pelo perfil testador do app (com o app em desenvolvimento, as permissões do acesso padrão só são pedidas a quem tem função nele).
- **O Threads tem login próprio** **[O]** (`developers.facebook.com/docs/threads/get-started`, lida em 28/10/2026): o app ganha o caso de uso do Threads e passa a ter dois app IDs e dois segredos, e a Threads API usa os do Threads; as permissões são `threads_basic` (obrigatória), `threads_content_publish`, `threads_manage_replies`, `threads_read_replies` e `threads_manage_insights`. Não passa pelo Facebook Login for Business: a autorização do Threads é separada da da Meta. O endereço exato da janela de autorização não está nessa página **[NC]**.
- **As permissões que um token tem** **[O]** (`developers.facebook.com/docs/graph-api/reference/user/permissions`, lida em 28/10/2026): `GET /{user-id}/permissions` devolve `data`, uma lista de nós Permission com `permission` (o nome) e `status` (`granted`, `declined` ou `expired`); só `granted` vale. A pessoa pode desmarcar uma permissão na janela da Meta, então a permissão pedida não é a concedida. A página não diz quais tipos de token servem para a leitura (só a revogação pede token de usuário ou do app) **[NC]**; no Liame, a consulta vai com o token da autorização (`me/permissions`).
- **O `debug_token`** **[O]** (`developers.facebook.com/docs/graph-api/reference/debug_token`, lida em 28/10/2026): `GET /debug_token?input_token={token}`, com "um token de acesso do app" (ou o token de usuário de um desenvolvedor do app); devolve em `data` o `is_valid`, o `app_id`, os `scopes` (as permissões que a pessoa concedeu ao app no token), os `granular_scopes` (com os alvos), o `expires_at`, o `data_access_expires_at`, o `user_id` e o `error` (`code`, `message`, `subcode`). A página não traz exemplo de resposta nem o campo `type` **[NC]**. No Liame, é a segunda camada da conferência de permissões, quando o `me/permissions` é recusado (o token de usuário do sistema do Facebook Login for Business).
- **Reconferido em 21/10/2026, para a Z7 (o que cada post trouxe)** **[O]**, nas páginas oficiais (`developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights`, `…/docs/threads/insights`, `…/docs/graph-api/reference/insights` na v26.0, `…/documentation/pages-api/platforminsights/page/deprecated-metrics` e `developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts/reportInsights`, atualizada em 16/10/2024):
  - **Instagram (post do feed):** `GET /<IG_MEDIA_ID>/insights` com `views` ("Total number of times IG Media has been played on Instagram"), `reach` (contas únicas, estimado), `likes`, `comments`, `saved`, `shares`, `total_interactions`, `profile_visits`, `profile_activity`, `follows` e `reposts`; `impressions` "for media created after July 2, 2024, this metric is deprecated". Os números de curtida, comentário e visualização são só os orgânicos (o anúncio fica fora); o dado pode atrasar "up to 48 hours", fica guardado "for up to 2 years", e o que falta volta como lista vazia, não como zero. **No carrossel, os itens não têm números próprios** ("Insights data is not available for any media within an Instagram Media album"): o número é do post. Permissões pelo Facebook Login: `instagram_basic`, `instagram_manage_insights` e `pages_read_engagement` (mais `ads_management` e `ads_read` quando quem autoriza tem papel no Gerenciador de Negócios da Página).
  - **Página do Facebook (post):** `GET /{page-post-id}/insights` com `post_media_view` (as vezes em que a mídia foi vista, com as quebras `is_from_ads` e `is_from_followers`), `post_total_media_view_unique` (pessoas únicas), `post_clicks` e as reações por tipo. Os `post_impressions*` saíram: os únicos ("By June 15, 2025", como a página escreve; fontes secundárias dizem 15/06/2026 [S]) e os demais em 15/11/2025, com o `post_media_view` no lugar; a v25.0 já os tirava. Atualiza "once every 24 hours", guarda os últimos dois anos e **só existe para Página com 100 curtidas ou mais**. Permissões: `read_insights` e `pages_read_engagement`, com o token de quem pode `ANALYZE` na Página.
  - **Threads:** `GET /{threads-media-id}/insights` com `views`, `likes`, `replies`, `reposts`, `quotes` e `shares`; permissão `threads_manage_insights` (além da `threads_basic`). As respostas dentro de respostas não entram na conta.
  - **Perfil da Empresa no Google (post):** `localPosts.reportInsights` (v4) segue na referência, sem aviso de descontinuação na página; **quais números ele devolve não está escrito nela** (ficam no `BasicMetricsRequest`) [NC]. A Z7 confere na referência do tipo antes do código.
  - **Consequência para o Liame:** o resultado de cada post continua sendo o pedido pelo link dele (D-A6-16), lido pelo próprio Liame; os números das redes ficam como apoio, com o nome que cada uma usa ("vezes em que foi visto" e "pessoas"). Três cuidados na Z7: a Página com menos de 100 curtidas não tem números de post; o número do carrossel é do post inteiro; e o Instagram pode atrasar até 48 horas. **As permissões de ler os números (`instagram_manage_insights`, `read_insights` e `threads_manage_insights`) não estão na lista de publicar da Z5**: se entrarem junto na autorização nova da Meta, o dono não precisa autorizar de novo na Z7 (proposta para o dono, seção 9 do plano da A6). *(Entraram na autorização da Meta de 28/10/2026, `instagram_manage_insights` e `read_insights`; o Threads segue fora.)*
- **Reconferido em 29/10/2026, na Z7, parte c** **[O]** (`developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights` e `…/docs/graph-api/reference/insights`, exemplos na v26.0): no Instagram, a lista das métricas do post do feed é a mesma de 21/10, mais `facebook_views` e as `total_comments`, `total_likes` e `total_views` (só pelo Facebook Login); a resposta tem `data` com `name`, `period`, `values[].value`, `title`, `description`, `total_value` e `id`, e a página diz ao mesmo tempo que o período é sempre `lifetime` e que o parâmetro `period` existe **[NC]** (o Liame não manda o `period`). Na Página, os `post_impressions*` únicos, orgânicos e de fãs estão "obsoletos acima da v25"; `post_media_view` (com as quebras `is_from_ads` e `is_from_followers`), `post_total_media_view_unique`, `post_clicks` e `post_reactions_by_type_total` seguem; "algumas métricas" saem de todas as versões até 15/06/2026 **[NC]** (a página não diz quais); "Page Insights data is only available on Pages with 100 or more likes", sem dizer como a API responde abaixo disso **[NC]** (no Liame, "sem dados"); token da Página de quem pode ANALYZE; "most metrics will update once every 24 hours".
- **Reconferido em 29/11/2026, no arremate da PC8** **[O]** (`developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights`, v27.0, seção "Limitations"): "Story media metrics with values less than 5 return an error code 10 with the message (#10) Not enough viewers for the media to show insights" — o mesmo código 10 da falta de permissão. A página não traz o subcódigo nem o status HTTP, nem diz se a regra vale por métrica ou pelo Story inteiro **[NC]**. **Consequência para o Liame:** o código 10 com "Not enough viewers" não é permissão: a medida fica "sem número" com o motivo `poucas_pessoas`, e nada pede para conectar de novo (ERR-260; a lista das regras da leitura fica em §20).
- **Conferido em 07/11/2026, para a Z11 (os comentários)** **[O]** (`developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-media/comments`, `…/reference/ig-comment`, `…/docs/graph-api/reference/page/feed`, `…/docs/pages-api/comments-mentions`, `…/docs/graph-api/reference/object/comments` e `…/reference/comment`):
  - **Instagram:** `GET /{ig-media-id}/comments` com `instagram_basic`, `instagram_manage_comments` e `pages_read_engagement` (o login do Facebook; com o papel na Página dado pelo Business Manager, também `ads_management` ou `ads_read`); até 50 por consulta, do mais novo para o mais velho; só os de primeiro nível, e as respostas pelo campo `replies`; **sem filtro por data**; no post impulsionado, vêm os do post e os do anúncio. O comentário: `id`, `text`, `timestamp`, `username` (com `instagram_manage_comments`, desde 27/08/2024), `from` (o `id`, que é o IGSID, e o `username`), `like_count`, `hidden`, `parent_id` e `replies`; o de quem a conta restringiu não aparece, nem o da mídia com restrição de idade. Ocultar: `POST /{ig-comment-id}?hide=true|false`, com o token de quem é dono da mídia (o comentário do próprio dono sempre aparece). Apagar: só o dono da mídia, mesmo sendo o autor do comentário.
  - **Página:** `GET /{page-id}/feed` (e `/posts`) com `pages_read_engagement` e `pages_read_user_content`, pelo token de quem pode CREATE_CONTENT, MANAGE ou MODERATE; até 100 por consulta; volta também o agendado e o rascunho (`is_published`); o dado de pessoa só vem com o token da Página. `GET /{page-post-id}/comments`: o id dos comentários do post da Página pede a tarefa MODERATE (desde a v11.0), e com o token de usuário a lista vem vazia; `filter=toplevel` (o padrão, em ordem cronológica) ou `stream` (todos os níveis); `summary=true` dá o total, que pode ser maior que o devolvido. Responder: `POST /{comment-id}/comments` (com MODERATE ou `pages_manage_engagement`); ocultar pelo `is_hidden` no `POST /{comment-id}`. O guia das Pages API mostra o `from` com o nome e o id de quem comentou (o PSID).
  - **[NC] O que a documentação não diz:** quando o `from` do comentário da Página vem (o Liame trata como pode não vir: sem o nome); se a Meta devolve o comentário oculto na lista (o Liame não tira o oculto que não voltou); e se, com o app em desenvolvimento, aparece o comentário de quem não tem papel no app (D-A6-81). Os três se conferem no primeiro teste de verdade, na Mister Burgers.
  - **Consequência para o Liame (Z11, parte 1):** a leitura é por consulta (o aviso `comments` pede o app ao vivo e o acesso avançado), a cada 15 minutos por conta (os posts de 8 a 30 dias, de hora em hora), com três capacidades novas no registro (`instagram_comments`, `pagina_posts` e `pagina_comments`, migration 0123).
  - **As escritas (Z11, parte 2; `…/ig-comment/replies` e `…/instagram-platform/comment-moderation`, lidas em 07/11/2026):** no Instagram, responder é `POST /{ig-comment-id}/replies` com `message` (volta o `id` da resposta); "You can only reply to top-level comments" (a resposta a uma resposta vai para o de primeiro nível), não ao comentário oculto, nem ao da transmissão ao vivo; nenhuma das páginas diz um tamanho máximo para a resposta (o Liame usa 1.000 caracteres, um limite dele). Ocultar e mostrar: `POST /{ig-comment-id}` com `hide`. Apagar: `DELETE /{ig-comment-id}`. A página da moderação recomenda o aviso (webhook) para não esbarrar no limite de uso, sem dar números. Na Página, responder é `POST /{comment-id}/comments` com `message` (volta o `id`); ocultar e mostrar pelo `is_hidden`; apagar, `DELETE /{comment-id}`; com o token da Página de quem pode MODERATE.

### 2.3 Conversions API

Eventos servidor a servidor (web, app, loja física, **business_messaging**). Deduplicação Pixel × CAPI por **`event_id`**; EMQ alto depende de e-mail/telefone com hash, `fbp`/`fbc`, IP e UA. "Pixel ID" virou "Dataset ID" [S].

- **Reconferido em 29/09/2026** *(developers.facebook.com/docs/marketing-api/conversions-api/parameters/server-event, …/fbp-and-fbc e …/business-messaging)* [O]:
  - **`event_time` até 7 dias no passado; um evento mais velho derruba o lote inteiro.** Os 62 dias valem só para `physical_store`;
  - **`fbc`** = `fb.<subdomainIndex>.<creationTime em ms>.<fbclid>` (gerado no servidor sem cookie: índice `1`); o fbclid diferencia maiúsculas e não se altera; `fbc` e `fbp` vão **sem hash**; o cookie `_fbc` dura 90 dias (recomendação, não limite da API);
  - com a Parameter Builder Library, `fbc`/`fbp` podem ter um **apêndice no fim**: não validar com regex de 4 partes;
  - **mensageria (`action_source: business_messaging`, `messaging_channel: whatsapp`)**: `user_data.ctwa_clid` (sem hash) **obrigatório** + `whatsapp_business_account_id`; dataset por `GET/POST /{WABA_ID}/dataset`; acesso avançado a `whatsapp_business_management` e `whatsapp_business_manage_events` e o recurso "Marketing API Access Tier"; eventos Purchase, LeadSubmitted, OrderCreated, OrderCanceled etc.; **a Meta não deduplica eventos de mensageria**.
- **Reconferido em 08/10/2026** *(…/conversions-api/parameters/server-event)* [O]: obrigatórios `event_name`, `event_time`, `user_data` e `action_source`; `event_source_url` "is required for website events shared using the Conversions API"; `event_id` é opcional e serve à deduplicação; valores de `action_source`: `email`, `website`, `app`, `phone_call`, `chat`, `physical_store`, `system_generated`, `business_messaging` e `other`; o `event_time` "can be up to 7 days before you send an event". O `client_user_agent` fica na página dos parâmetros do cliente, que não foi lida agora: [NC], conferir antes da A5 · Y7.

### 2.4 WhatsApp (sempre via RegemCast)

- Cobrança **por mensagem** desde 01/07/2025 [O]:
  - marketing é sempre cobrado;
  - utility é grátis dentro da janela de atendimento;
  - service é grátis;
  - entrada por click-to-WhatsApp dá **72 h grátis**.
- **Faturamento em BRL** desde 01/07/2026; migração obrigatória até 30/06/2027 [O].
- Política de preço para "AI Providers" desde 16/02/2026 [O].
- **Chatbots de IA de uso geral proibidos desde 15/01/2026**; agentes de negócio seguem permitidos; no Brasil, a regra está em disputa no CADE [S].
- A política de 23/09/2026 exige **opt-in** (por categoria é boa prática) e respeito ao opt-out **mesmo pedido fora do WhatsApp** [O, conferido em 25/09/2026, §6.1]. No Brasil, a proibição de "AI Providers" (§4.7) está suspensa por medida preventiva do CADE, mantida em 04/03/2026 [O].
- Cobrança de mensagens de atendimento a partir de 01/10/2026 [NC].
- **`referral` do anúncio de clique para WhatsApp** *(webhook `messages`, developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/text, 29/09/2026)* [O]:
  - vem só na mensagem aberta por anúncio: `source_url`, `source_id` (**id do anúncio**), `source_type` (`ad`), `headline`, `body`, `media_type`, `image_url` ou `video_url`/`thumbnail_url`, `ctwa_clid`, `welcome_message`;
  - **o `ctwa_clid` some** na mensagem vinda de anúncio no **Status do WhatsApp** (o `referral` vem).
- **Coexistência (app + Cloud API) e o `referral`** [NC]: a página oficial de coexistência diz que o cliente pode rodar anúncios de clique para WhatsApp e reportar pela CAPI, mas **não garante o `referral` no webhook**; a 1ª mensagem de quem clica no anúncio pode chegar como `unsupported` (erro 131060), que "costuma se resolver em segundos". **Testar com número real antes de prometer o caminho B** (D-A2.5-9).
- Modelos [memória interna, verificado em uso]:
  - LTO só em MARKETING, sem rodapé, cabeçalho IMAGE/VIDEO, `expiration_time_ms` em epoch absoluto;
  - cabeçalho TEXT com 1 variável, até 60 caracteres;
  - emoji no cabeçalho reprova;
  - nome de modelo apagado fica bloqueado por semanas;
  - 250 modelos por WABA;
  - tiers `TIER_250 → 2K → 10K → 100K → UNLIMITED` (ler o número do nome).

---

## 3. Google

*Verificado em 24/09/2026.*

### 3.1 Google Ads API

- **Developer token encerrado em 09/09/2026:** o acesso passa a ser do **projeto Google Cloud**, com inscrição no Cloud Console; MCC não é mais obrigatória [O].
  - *(reconferido em 26/09/2026 em developers.google.com/google-ads/api/docs/api-policy/developer-token)* o cabeçalho `developer-token` ainda é aceito, mas é **opcional e ignorado**; será **recusado numa major futura**. O nível de acesso vem do projeto Google Cloud que gerou a credencial OAuth [O]. **O Liame não envia o cabeçalho.**
- **Níveis de acesso pelo projeto Google Cloud** *(verificado em 28/09/2026 em developers.google.com/google-ads/api/docs/api-policy/access-levels e observado no projeto do Liame)* [O]: **Teste** (automático ao ativar a API; só contas de teste; 15.000 op/dia) → **Exploração/Explorer** (contas reais, 2.880 op/dia em produção; pedido em `console.cloud.google.com/google/ads-apis/overview` → "Inscrever-se para receber acesso", **sem formulário; aprovado sozinho em cerca de 1 minuto**) → **Básico** (15.000 op/dia; **exige verificação da marca do projeto**; revisão automática) → **Padrão** (ilimitado; auditoria manual de ~10 dias úteis, RMF).
- **Chave secreta do cliente OAuth** *(support.google.com/cloud/answer/15549257, 28/09/2026)* [O]: visível e baixável **só na criação**; depois o console mostra os 4 últimos caracteres. Troca: no cliente, "Add secret" (fica ativo junto do antigo), depois "Desativar" e "Excluir" o antigo (ERR-036 do Liame).
- **OAuth do Google (servidor web)** *(verificado em 26/09/2026 em developers.google.com/identity/protocols/oauth2/web-server)* [O]: autorização em `https://accounts.google.com/o/oauth2/v2/auth` (`client_id`, `redirect_uri`, `response_type=code`, `scope`, `access_type=offline`, `state`, `include_granted_scopes`, `prompt`); token em `POST https://oauth2.googleapis.com/token` (`code`, `client_id`, `client_secret`, `redirect_uri`, `grant_type`), resposta com `access_token`, `expires_in`, `refresh_token`, `scope`, `token_type` e `refresh_token_expires_in`; renovação com `grant_type=refresh_token`; revogação em `POST https://oauth2.googleapis.com/revoke` com `token`. PKCE (`code_challenge`/`code_verifier`) não aparece na página do servidor web; o Liame manda S256 mesmo assim [S] (confirmar no primeiro teste real, A0-5). Refresh token de app em **modo de teste** vence em 7 dias [O] (conferido em 05/10/2026: item seguinte).
- **Status do app OAuth: Testing × In production** *(verificado em 05/10/2026 em developers.google.com/identity/protocols/oauth2, atualizada em 26/05/2026; support.google.com/cloud/answer/15549945, "Manage App Audience"; /answer/7454865, "Unverified apps"; /answer/13464323, "When is verification not needed"; e developers.google.com/identity/protocols/oauth2/production-readiness/overview, atualizada em 22/05/2026)* [O]:
  - **Testing:** só os usuários de teste listados, até 100; "Authorizations by a test user will expire seven days from the time of consent", e o refresh token do acesso `offline` "will also expire". A página do OAuth 2.0 diz o mesmo: o projeto com tela de consentimento de usuário externo e status "Testing" recebe "a refresh token expiring in 7 days", salvo quando só pede nome, e-mail e perfil;
  - **In production (publicado):** "available to any user with a Google Account". O vencimento de 7 dias é do status Testing: publicado, o app deixa de receber refresh token com esse prazo. Com escopo sensível ou restrito ainda sem verificação, o Google mostra o aviso de app não verificado e vale o teto de "100 new users in total", que só sai com a verificação;
  - **quando a verificação não é exigida:** uso pessoal com menos de 100 usuários ("you and your limited number of users can continue using the app without going through verification") e app em desenvolvimento ou teste;
  - **Para o Liame:** `auth/adwords` é escopo sensível (§6.1). Publicar o app sem pedir a verificação acaba com a reconexão semanal do piloto, ao preço do aviso de app não verificado na hora de autorizar e do teto de 100 usuários; a verificação segue obrigatória antes do primeiro cliente de fora. As páginas não dizem o que acontece com o refresh token emitido em Testing depois de publicar: por garantia, a empresa conecta de novo uma vez. **O caminho no console do Google Cloud não está nesta base:** confirmar pelo print do dono antes de guiar.
- **REST** *(verificado em 26/09/2026 em developers.google.com/google-ads/api/rest/auth e /rest/common/search)* [O]:
  - cabeçalhos: `Authorization: Bearer`; `login-customer-id` (sem hífens) quando a chamada passa por uma conta gerente; `linked-customer-id` só para parceiros em conta vinculada;
  - `POST /v25/customers/{id}/googleAds:search` (paginado por `pageToken`) e `…:searchStream` (resposta numa **lista JSON de lotes** com `results`, `fieldMask`, `requestId`); campos da resposta em camelCase;
  - `GET /v25/customers:listAccessibleCustomers` lista as contas de acesso direto (`resourceNames`).
  - Não verificado na página (regra do JSON do protobuf) [S]: int64 chega como texto e o valor zero pode ser omitido; o conector trata os dois.

  | Nível | Operações/dia | Observação |
| --- | --- | --- |
  | Test | 15.000 | só contas de teste |
  | Explorer | 2.880 | aprovado normalmente de forma automática; **bloqueia** planner, criação de contas, usuários e billing |
  | Basic | 15.000 | exige **verificação de marca** do projeto |
  | Standard | ilimitado | auditoria manual de ~10 dias úteis; demo e RMF |

- **Versões** *(reconferido em 26/09/2026 nas release notes oficiais)*: a major mais nova continua a **v25** (22/07/2026) [O]; o que sai por mês são **versões menores** dentro da major: **v25.1 (19/08/2026)** e **v25.2 (23/09/2026)** [O]. Cada major vive ~12 meses [S] (v22 até out/2026 · v23 até fev/2027 · v24 até mai/2027 · v25 até ago/2027). Validar em `/sunset-dates`.
- **Rastreio de cliques** *(verificado em 29/09/2026)* [O]:
  - **auto-tagging** acrescenta `gclid` e vem **ligado por padrão em contas novas** (support.google.com/google-ads/answer/3095550);
  - iOS: `wbraid` (clique num app iOS que leva à web) e `gbraid` (clique na web que leva ao app iOS; Search, Shopping, Display e PMax); o **GBRAID não é único por usuário** (agregado, diferencia maiúsculas) e a Google agora recomenda mandar gclid **e** gbraid juntos (developers.google.com/google-ads/api/docs/conversions/upload-clicks, 24/09/2026);
  - **ValueTrack:** `{campaignid}`, `{adgroupid}`, `{creative}` (id do anúncio), `{keyword}` (vazio em AI Max, DSA e PMax), `{matchtype}`, `{network}` (`x` = todo tráfego PMax), `{device}`, `{gclid}` (support.google.com/google-ads/answer/6305348);
  - **onde:** modelo de acompanhamento (conta, campanha e grupo exigem `{lpurl}`) e **sufixo do URL final** (conta, campanha, grupo, anúncio, alvo dinâmico, palavra-chave e sitelink);
  - **leitura pela API v25:** `customer.final_url_suffix`/`tracking_url_template`, `campaign.*`, `ad_group.*`, `ad_group_ad.ad.final_url_suffix`/`tracking_url_template`/`url_custom_parameters`/`final_urls`, `ad_group_criterion.*` (todos selecionáveis);
  - **Reconferido para a F5 (29/09/2026)** [O]:
    - o campo se chama **"Sufixo do URL final"** na interface em português; o valor é `x=y` sem o `?` (o Google põe o `?`), com os parâmetros unidos por `&` (support.google.com/google-ads/answer/9054021?hl=pt-BR; exemplo `keyword={keyword}&matchtype={matchtype}&adgroupid={adgroupid}` no `Customer.final_url_suffix` em developers.google.com/google-ads/api/docs/account-management/create-account);
    - **qual vale:** o modelo de acompanhamento e o sufixo são resolvidos **cada um por si**, pela entidade **mais baixa** da hierarquia que define o valor (developers.google.com/google-ads/api/docs/ads/upgraded-urls/serving-url-rules, atualizada em 23/09/2026); no modelo, palavra-chave > anúncio > grupo > campanha > conta (support.google.com/google-ads/answer/6076199);
    - ValueTrack `{campaignid}`, `{adgroupid}` e `{creative}` valem "no URL final, no modelo de acompanhamento ou em parâmetro personalizado"; a lista oficial **não tem o nome da campanha**; `{lpurl}` sai codificado, a não ser no começo do modelo (support.google.com/google-ads/answer/6305348);
    - campos confirmados nos protos oficiais da v25 (github.com/googleapis/googleapis, `google/ads/googleads/v25/resources`): `Ad.final_urls`, `tracking_url_template`, `final_url_suffix` e `url_custom_parameters`; `Customer`, `Campaign` e `AdGroup` com `tracking_url_template` e `final_url_suffix`;
    - recurso atribuído na GAQL: `SELECT campaign.name, customer.id FROM campaign` (developers.google.com/google-ads/api/docs/query/structure) e `campaign.name`, `ad_group.name` e `ad_group_ad.ad.final_urls` `FROM ad_group_ad` (…/docs/query/cookbook), os dois de 23/09/2026;
    - **o Liame lê** as URLs finais e o sufixo e o modelo do anúncio, do grupo, da campanha e da conta (esta pela campanha), no mesmo escopo de leitura; sufixo de palavra-chave, de segmentação dinâmica e de sitelink e o parâmetro personalizado (`{_lk}`) não são lidos.
  - **`click_view`** resolve `gclid` → anúncio (e campanha e grupo como recursos segmentadores); **um dia por consulta, até 90 dias para trás; sem gbraid/wbraid**; sem gclid em campanhas de app de instalação e pré-registro (developers.google.com/google-ads/api/fields/v25/click_view, 23/09/2026);
  - **janela de conversão padrão:** clique **30 dias** (1–30, 60 ou 90), visualização engajada 3 dias, visualização 1 dia; mudar só vale daqui em diante (support.google.com/google-ads/answer/3123169).
- **Campanhas:** AI Max GA (abr/2026); DSA e broad sobem automaticamente para AI Max a partir de set/2026; fim do DSA adiado para fev/2027 [S]. Display standalone migrando para Demand Gen [S].
- **Multi-Party Authorization** (v24) pode exigir um segundo admin para operações de usuário [O].
- **Suspensão por contas relacionadas** (*circumventing systems*) contamina contas ligadas por pagamento, usuário ou MCC: isolar clientes.
- **`validate_only` e a escrita** *(developers.google.com/google-ads/api/docs/mutating/overview, atualizada em 30/09/2026; lido em 08/10/2026)* [O]: `validate_only` existe nos pedidos de escrita: confere a sintaxe e as regras de negócio sem gravar. Os serviços por recurso são `CampaignService.MutateCampaigns` e `CampaignBudgetService.MutateCampaignBudgets`; `GoogleAdsService.Mutate` aceita operações de vários recursos num pedido só; com `partial_failure`, as operações válidas entram sozinhas. **Reconferido para a A5 · Y2 em 08/10/2026**, nos arquivos da própria API no repositório oficial `googleapis/googleapis` (`google/ads/googleads/v25`: `services/campaign_service.proto`, `services/campaign_budget_service.proto`, `resources/campaign_budget.proto`, `resources/campaign.proto`, `errors/quota_error.proto`, `errors/campaign_budget_error.proto`, `errors/errors.proto`) e nas páginas `…/rest/common/mutate`, `…/rest/examples`, `…/docs/best-practices/quotas` e `…/rate-limits` (atualizadas em 30/09/2026) [O]:
  - **rotas REST:** `POST /v25/customers/{customer_id}/campaigns:mutate` e `POST /v25/customers/{customer_id}/campaignBudgets:mutate`, com `operations[]` (`updateMask` e `create`, `update` ou `remove`), `partialFailure`, `validateOnly` e `responseContentType`;
  - **`validate_only`:** "If true, the request is validated but not executed. Only errors are returned, not results." Ou seja: passando, a resposta vem sem `results`;
  - **máscara e corpo:** no JSON os campos vão em camelCase (`amountMicros`, `resourceName`) e a `updateMask` em snake_case, separada por vírgula (o exemplo oficial usa `"manual_cpc.enhanced_cpc_enabled"`); a resposta da escrita traz `results[].resourceName`;
  - **`CampaignBudget`:** `amount_micros` ("The average daily amount", usado com o período `DAILY`, o padrão; o gasto do mês é limitado a 30,4 vezes esse valor) e `total_amount_micros` (só com `CUSTOM_PERIOD`) são mutuamente exclusivos; `period` e `type` são imutáveis; `status`, `id` e `reference_count` ("The number of campaigns actively using the budget") são só de leitura; `explicitly_shared`: verdadeiro = criado para ser dividido; falso = de uma campanha só (nome e situação acompanham a campanha, e ligar a uma segunda dá erro); um orçamento não compartilhado pode virar compartilhado, e o compartilhado nunca volta;
  - **`Campaign`:** `status` é mutável (o padrão na criação é `ENABLED`); `primary_status` e `serving_status` são só de leitura; `campaign_budget` é o nome de recurso do orçamento;
  - **erros de orçamento** (`CampaignBudgetError`): `MONEY_AMOUNT_TOO_LARGE`, `NEGATIVE_MONEY_AMOUNT`, `NON_MULTIPLE_OF_MINIMUM_CURRENCY_UNIT`, `MONEY_AMOUNT_LESS_THAN_CURRENCY_MINIMUM_CPC`, `BUDGET_BELOW_PER_DAY_MINIMUM`, `CANNOT_MODIFY_FIELD_OF_IMPLICITLY_SHARED_CAMPAIGN_BUDGET`, `CAMPAIGN_BUDGET_REMOVED`, entre outros;
  - **formato do erro:** o erro geral (`error.code`, `error.status`, `error.message`) traz em `error.details[]` um `GoogleAdsFailure` com `errors[]` (`errorCode` como `{"campaignBudgetError": "MONEY_AMOUNT_TOO_LARGE"}`, `message`, `trigger`, `location`, `details`) e `requestId`; na cota, `details.quotaErrorDetails` traz `rate_scope`, `rate_name` e `retry_delay`;
  - **cota:** `QuotaError.RESOURCE_EXHAUSTED` ("Too many requests": o limite diário de operações do nível de acesso) e `RESOURCE_TEMPORARILY_EXHAUSTED` ("Too many requests in a short amount of time": o limite por segundo, contado por id de cliente e por projeto); cada `Search` ou `SearchStream` conta como uma operação, e cada operação de escrita também; até 10.000 operações por pedido de escrita. **Não conferido** [NC]: se a chamada com `validate_only` conta no limite diário (a página não diz); o Liame conta como se contasse.
  - **Para o Liame (A5 · Y2):** a verba que o Liame muda é a do orçamento **diário e de uma campanha só**; o orçamento criado para ser dividido, ou usado por mais de uma campanha, nunca é alterado (D-A5-4); a escrita de cada empresa tem uma cota diária própria (300 operações), bem abaixo das 2.880 do projeto.
- **A imagem da Performance Max** *(developers.google.com/google-ads/api/fields/v25/asset_group_asset, …/v25/asset, …/v25/asset_group e …/reference/rpc/v25/AssetFieldTypeEnum.AssetFieldType; lidas em 12/11/2026)* [O]: a Performance Max não tem anúncio em `ad_group_ad`; o que aparece sai dos grupos de recursos. `asset_group_asset` seleciona `field_type`, `status`, `primary_status` e o resto, e aceita na mesma consulta os campos de `asset`, `asset_group`, `campaign` e `customer`; `asset` tem `image_asset.full_size.url`, `image_asset.full_size.width_pixels`, `image_asset.full_size.height_pixels`, `image_asset.file_size` e `image_asset.mime_type`; os tipos de imagem do grupo são `MARKETING_IMAGE`, `SQUARE_MARKETING_IMAGE`, `PORTRAIT_MARKETING_IMAGE` e `TALL_PORTRAIT_MARKETING_IMAGE` (e os logos `LOGO` e `LANDSCAPE_LOGO`); `asset_group` lista `metrics.cost_micros` e `segments.date`. **Não conferido** [NC]: a lista filtrada das métricas que valem com `FROM asset_group` (a página tem o filtro, a leitura resumida não trouxe) e o domínio do endereço da imagem (fóruns mostram `tpc.googlesyndication.com/simgad/…`; a imagem de banco de imagens vem com um endereço substituto, resposta da equipe da API em outubro de 2025). **Para o Liame (A3 · I14, parte 3; D-A3-29):** só na conta com campanha Performance Max, duas consultas a mais na leitura das entidades (as imagens dos grupos e o gasto de 30 dias de cada grupo), as duas toleradas (recusa ou falha deixa a campanha sem imagem, e a leitura segue); a cópia baixa só de `googlesyndication.com` e `googleusercontent.com`.
- **O projeto do Liame está no nível Básico desde 13/11/2026** *(lido no console do Google Cloud do projeto em 13/11/2026, pelo navegador, a pedido do dono)* [O]: "Nível de acesso atual: Básico", com 15.000 operações por dia em contas de produção e "acesso a todas as funcionalidades da API". O pedido foi feito pela conta dona do projeto, com a marca já verificada, e aprovado em menos de 10 minutos. O nível Padrão informa análise de 10 a 15 dias úteis e não foi pedido. O que muda para o Liame: o planejamento (o volume de busca por cidade, do plano da região, R9) deixa de estar bloqueado; a criação e a mudança de campanhas e orçamentos já funcionavam no Explorer.
- **O que o nível Explorer bloqueia** *(…/docs/api-policy/access-levels, atualizada em 30/09/2026; lido em 08/10/2026)* [O]: até 2.880 operações por dia em contas de produção. Serviços bloqueados: criação de conta (`CustomerService.CreateCustomerClient`), usuários (`CustomerUserAccessInvitationService`, `CustomerUserAccessService`), planejamento (os `KeywordPlan…`, `AudienceInsightsService`, `ReachPlanService`) e cobrança da conta (`PaymentsAccountService`, `BillingSetupService`, `AccountBudgetProposalService`, `InvoiceService`). `CampaignService`, `CampaignBudgetService` e `GoogleAdsService.Mutate` **não estão na lista**. O `AccountBudgetProposalService` é o orçamento de faturamento da conta, não a verba de uma campanha. A lista veio de uma leitura resumida da página; **relida em 08/10/2026 para a A5 · Y2, com o mesmo resultado** (os quatro grupos bloqueados e nenhum serviço de campanha ou de orçamento de campanha entre eles).
- **Orçamento de campanha** *(…/docs/campaigns/budgets/share-budgets, …/create-budgets e …/performance-max/create-budget; lido em 08/10/2026 pelo resultado da busca)* [O, por trecho]: `amount_micros` é a média diária, na moeda da conta, quando o período é `DAILY` (o padrão); `explicitly_shared` diz se o orçamento foi criado para servir a mais de uma campanha (na criação, omitido, vale `true`); orçamento de período (`CUSTOM_PERIOD`) e campanha Performance Max não usam orçamento compartilhado. **Para o Liame:** mudar um orçamento compartilhado muda a verba de todas as campanhas que o usam (D-A5-4 do `plano-a5.md`).
- **Criar uma Performance Max** *(developers.google.com/google-ads/api/performance-max/create-campaign, …/asset-groups e …/asset-requirements; lidas em 12/11/2026, a página da criação já fala da v26)* [O]: `advertising_channel_type = PERFORMANCE_MAX`, sem subtipo; o lance só `MaximizeConversions` (alvo de CPA opcional) ou `MaximizeConversionValue` (alvo de ROAS opcional), sem estratégia de portfólio; `status` na campanha (os exemplos criam `PAUSED`, "to prevent the ads from immediately serving"); `contains_eu_political_advertising`; as diretrizes da marca (`brand_guidelines_enabled`) ligadas por padrão nas campanhas novas: então o `BUSINESS_NAME` (um) e o `LOGO` (ao menos um) vão na campanha (`CampaignAsset`), na mesma requisição, sem falha parcial. Ao menos um grupo de recursos (até 100), criado junto com todos os `AssetGroupAsset` na mesma requisição em lote, com ao menos uma URL final; ids temporários ligam o orçamento, a campanha, o grupo e os recursos. Os mínimos e máximos por grupo: `HEADLINE` 3 a 15 (30 caracteres), `LONG_HEADLINE` 1 a 5 (90), `DESCRIPTION` 2 a 5 (90), `BUSINESS_NAME` 1 (25), `LOGO` 1 a 5 (1:1, recomendado 1200 × 1200, mínimo 128 × 128, até 5120 KB), `MARKETING_IMAGE` 1 a 20 (1,91:1, recomendado 1200 × 628, mínimo 600 × 314), `SQUARE_MARKETING_IMAGE` 1 a 20 (1:1, mínimo 300 × 300), `PORTRAIT_MARKETING_IMAGE` opcional (4:5, mínimo 480 × 600); GIF, JPG e PNG; a proporção é conferida ao ligar a imagem, não ao enviar (`ASPECT_RATIO_NOT_ALLOWED`); `YOUTUBE_VIDEO` opcional (até 15; 16:9, 1:1 ou 9:16; 10 s ou mais). **Reconferido para a criação (12/11/2026; …/reference/rpc/v25/Campaign, …/v25/AssetAutomationTypeEnum.AssetAutomationType, …/performance-max/create-campaign-criteria e …/docs/targeting/location-targeting)** [O]: na v25 a campanha não tem mais `start_date`/`end_date`: são `start_date_time` e `end_date_time`, "in the customer's time zone and in "yyyy-MM-dd HH:mm:ss" format" (o fim do dia, `23:59:59`); sem fim, a campanha roda até alguém pausar. `brand_guidelines_enabled` é imutável (só na criação). A automação de recursos é por campanha, em `asset_automation_settings` (o tipo e `OPTED_IN`/`OPTED_OUT`); na Performance Max nascem **ligadas** `TEXT_ASSET_AUTOMATION` (títulos e descrições escritos pelo Google, pela página e por IA), `FINAL_URL_EXPANSION_TEXT_ASSET_AUTOMATION` (troca o URL final por outras páginas do site; desligar a expansão desliga também os textos dela), `GENERATE_IMAGE_ENHANCEMENT` (corte e melhoria automáticos da imagem) e `GENERATE_ENHANCED_YOUTUBE_VIDEOS`; o `url_expansion_opt_out` antigo não aparece mais na campanha. Os critérios da Performance Max listados: horário do anúncio, faixa de idade, marca (só negativo), dispositivo, palavra-chave (só negativo), idioma (vale para os canais fora da Pesquisa, conferido contra o país da campanha), local e grupo de locais; sem local, todas as regiões. **A proximidade não está nessa lista**; a página da segmentação por local trata a proximidade (`ProximityInfo`: o endereço ou o ponto em `geo_point`, `radius` e `radius_units`, só positiva) sem restringir o tipo de campanha. A resposta do `googleAds:mutate` traz uma linha por operação em `mutateOperationResponses` (`campaignBudgetResult`, `campaignResult`, `assetGroupResult`…, cada uma com o `resourceName`); a requisição não tem chave de idempotência. **Não conferido** [NC]: se a conta real aceita a proximidade na Performance Max (a conferência sem criar responde na primeira criação); se o Google ainda gera vídeo a partir das imagens no grupo sem vídeo e se dá para desligar pela API; se a campanha sem ação de conversão na conta é aceita. **No Liame (A5 · Y9, parte 3; D-A5-21 a D-A5-30):** a criação vai numa requisição só (`googleAds:mutate`), conferida antes com `validateOnly`: o orçamento só da campanha; a campanha `PAUSED`, Maximizar conversões sem alvo, diretrizes da marca, as quatro automações desligadas, o rastreio no `final_url_suffix` e o fim (`end_date_time`); a proximidade da loja e o português; os textos (um recurso por texto diferente); os recortes pelo centro (1200 × 628, 1200 × 1200 e 960 × 1200 no máximo) e a logo num quadrado branco; o nome e a logo na campanha; o grupo de recursos com o cardápio. O nome leva `(Liame <12 últimos dígitos do id>)` no fim: a tentativa que perdeu a resposta procura a campanha por ele (`SELECT campaign.id, campaign.campaign_budget, asset_group.id FROM asset_group WHERE campaign.name LIKE '%(Liame …)' AND campaign.status != 'REMOVED'`) antes de criar de novo.
- **Quais campanhas usam um orçamento** *(developers.google.com/google-ads/api/fields/v25/campaign e …/v25/campaign_budget, a referência de campos; …/docs/query/grammar, a gramática da consulta; lido em 09/10/2026)* [O]: `campaign.campaign_budget` é o nome de recurso do orçamento da campanha (`RESOURCE_NAME`), **aceita filtro** e seleção e não aceita ordenação ("Filterable True, Selectable True, Sortable False"); `campaign.id`, `campaign.name` e `campaign.status` aceitam filtro e ordenação; `campaign_budget.reference_count` é "the number of campaigns actively using the budget" (só leitura). A gramática tem os operadores `=`, `!=`, `IN`, `NOT IN` e os outros, e as cláusulas `ORDER BY` e `LIMIT`. A página de orçamentos compartilhados (…/campaigns/budgets/share-budgets, atualizada em 30/09/2026) só mostra a consulta que diz se um orçamento é compartilhado, e não a das campanhas que o usam: a consulta abaixo foi montada com a referência de campos. **No Liame (A5 · Y3):** a gaveta do pedido lê as outras campanhas do orçamento dividido com `SELECT campaign.id, campaign.name FROM campaign WHERE campaign.campaign_budget = 'customers/{conta}/campaignBudgets/{orçamento}' AND campaign.status != 'REMOVED' AND campaign.id != {campanha} ORDER BY campaign.name LIMIT 10`, só quando o orçamento é dividido; se o Google não responder, o pedido segue sem os nomes. **Por conferir no primeiro uso com uma conta de verdade** [NC]: se o `reference_count` conta a campanha em pausa (a tela usa o maior entre a contagem e os nomes que vieram) e a ordem que o Google dá a nomes com acento.
- **MCP oficial** `googleads/google-ads-mcp`: 3 ferramentas, **somente leitura**, auto-hospedado [O].
  - **Reconferido em 30/09/2026** (developers.google.com/google-ads/api/docs/developer-toolkit/mcp-server, pypi.org/project/google-ads-mcp) [O]: versão **0.0.4 (25/09/2026)**; ferramentas `list_accessible_customers`, `search` (GAQL) e `get_resource_metadata`; "strictly read-only", **sem roteiro de escrita**; só self-hosted (stdio ou Cloud Run próprio com proxy OAuth do FastMCP); **não existe MCP do Google Ads hospedado pelo Google** (fora do catálogo docs.cloud.google.com/mcp/supported-products, 30/09); precisa de acesso Explorer ou acima e da verificação do app OAuth — **não dispensa nenhuma revisão**. O commit de 28–29/09 "Upgrade fastmcp so oauth tokens aren't logged" indica que versões anteriores podiam gravar token OAuth no log [O/NC].
- **Política de "programmatic proxy" (31/08/2026)** (support.google.com/adspolicy/answer/6169371 e support.google.com/google-ads/answer/18103182) [O]: fica **proibido** "third-party hosted interface, secondary API, wrapper service, or MCP server… that solely replicates, wraps, or re-exposes Google Ads programmatic capabilities". Exceções: uso próprio e software open-source que o usuário baixa e conecta com as próprias credenciais. A política também veda alterações "headless" sem revisão do caso de uso pelo Google ou sem autenticação direta por entidade. **Para o Liame:** o conector direto (projeto próprio + OAuth por cliente) segue permitido; **nunca** hospedar para os clientes um MCP (ou API) que só repasse o Google Ads — o `/mcp/liame` (ADR-008) expõe capacidades do Liame, não operações do Google Ads.
- **Developer token (reconferido em 30/09/2026)** (developers.google.com/google-ads/api/docs/api-policy/developer-token, atualizada 29/09) [O]: enviado, é "optional and ignored"; uma versão futura vai rejeitá-lo; o acesso de quem chamou a API nos 90 dias anteriores foi transferido ao projeto Cloud. Níveis: Explorer 2.880 operações/dia em produção, Basic 15.000 (verificação de marca; desde 10/09 aprovado em minutos pelo Cloud Console [O/S]), Standard ilimitado (auditoria). **OAuth client de outro projeto começa só em "Test".**
- **v22 da Google Ads API encerra em 07/10/2026** [O, feed do blog]; o conector do Liame nasce na v25.

### 3.2 Data Manager API (conversões e públicos)

Destino único para **conversões offline**, **Customer Match** e **enhanced conversions for leads** [O/S].

- Customer Match bloqueado na Ads API desde 01/04/2026 para quem não fez upload em 180 dias.
- Conversões offline por clique bloqueadas desde 15/06/2026 fora da allowlist (`CUSTOMER_NOT_ALLOWLISTED_FOR_THIS_FEATURE`).
- **Integração nova nasce na Data Manager API.**
- **Reconferido em 29/09/2026** [O]: GA desde 09/12/2025; o Google a chama de **"primary"**, não de "única" (quem já usava a Ads API segue enquanto migra); a allowlist das conversões offline é **por developer token**, e as páginas oficiais divergem na janela exigida (blog: "dezembro de 2025 a maio de 2026"; deprecations: "17/12/2025 a 15/06/2026"). Escopo `https://www.googleapis.com/auth/datamanager` é **sensível** (verificação OAuth do app). Fontes: ads-developers.googleblog.com/2026/05/changes-to-offline-click-conversion.html, developers.google.com/google-ads/api/docs/deprecations, developers.google.com/data-manager/api/devguides/quickstart/set-up-access.
- **Reconferido em 08/10/2026** *(developers.google.com/data-manager/api/reference/rest/v1/events/ingest; …/devguides/events e …/devguides/quickstart/set-up-access, atualizadas em 07/10/2026; …/reference/rest/v1/Consent)* [O]:
  - `POST https://datamanager.googleapis.com/v1/events:ingest`; no corpo, `destinations[]` e `events[]` ("At most 2000 Event resources can be sent in a single request"), `consent` (o do pedido; o do evento vale mais), `validateOnly` ("the request is validated but not executed"), `encoding` (obrigatório quando há `userData`) e `encryptionInfo`;
  - no evento: `eventTimestamp` (obrigatório), `transactionId` ("Required for events sent as an additional data source for tag conversions"), `adIdentifiers` (`gclid`, `gbraid`, `wbraid`), `conversionValue`, `currency`, `eventSource`, `userData` e `consent`; a resposta traz `requestId` e os avisos por campo;
  - `Consent` tem `adUserData` e `adPersonalization`, cada um `CONSENT_GRANTED`, `CONSENT_DENIED` ou não informado;
  - o acesso pede a API ativada no projeto, o escopo `https://www.googleapis.com/auth/datamanager` e o usuário com acesso à conta de destino; a página não cita developer token nem nível de acesso da Ads API;
  - **ajuste de conversão** (…/devguides/events/google-ads/conversion-adjustments, pelo resultado da busca) [O, por trecho]: o mesmo `transactionId`, na mesma ação de conversão, vira ajuste; há a reafirmação do valor e a retirada (a compra cancelada);
  - **Reconferido para a A5 · Y1 em 08/10/2026** *(…/devguides/events/google-ads/offline/send-events, …/devguides/concepts/destinations, …/devguides/limits, …/reference/rest/v1/requestStatus/retrieve e …/devguides/events/google-ads/conversion-adjustments, atualizadas em 07/10/2026; …/reference/rest/v1/Destination, de 10/09/2026)* [O]:
    - **a ação de conversão** que recebe venda por clique é do tipo `UPLOAD_CLICKS` (origem "Website (Import from clicks)"); o `productDestinationId` é o id dela, que também sai de uma consulta à Google Ads API (lido por resumo: reler o trecho da configuração antes do passo a passo com o dono);
    - **destino:** `operatingAccount` (`accountType: GOOGLE_ADS`, `accountId` com o id do cliente) é obrigatório; `loginAccount` é opcional e, omitido, vale a própria conta; a conta Google da credencial precisa ser usuária da conta de login ("Acesso e segurança");
    - **evento:** `transactionId` único por conversão; `eventTimestamp` em RFC 3339; **exatamente um** entre `gclid`, `gbraid` e `wbraid`; `eventSource` (`WEB` para o pedido feito no site); `conversionValue` em valor de moeda, não em micros; `currency` em ISO 4217; `encoding` só quando há `userData`;
    - **o mesmo `transactionId` na mesma ação:** `conversionValue` e `currency` são sobrescritos; os outros campos não mudam; "You don't need to specify an adjustment type". **A página não tem retirada** (retract, cancel e refund não aparecem no texto): cancelar uma venda pela Data Manager é corrigir o valor. O valor zero não é citado [NC]: conferir com `validateOnly` no piloto. Nas conversões de várias fontes (as que a tag do site também registra), o valor não muda nos primeiros 14 dias;
    - **resultado:** `GET https://datamanager.googleapis.com/v1/requestStatus:retrieve?requestId=…` devolve, por destino, `SUCCESS`, `PROCESSING`, `FAILED` ou `PARTIAL_SUCCESS`, com `errorInfo`, `warningInfo` e a contagem dos registros; a página não diz em quanto tempo o resultado fica pronto;
    - **limites por projeto:** o serviço de ingestão, 100.000 pedidos por dia e 300 por minuto; os outros, 50.000 por dia e 300 por minuto; até 2.000 eventos e 10 destinos por pedido; acima disso, `RESOURCE_EXHAUSTED` com HTTP 429;
    - **prazos** *(Ajuda do Google Ads: support.google.com/google-ads/answer/7012522 e /answer/15081888, pelo resultado da busca)* [O, por trecho]: conversão enviada mais de 90 dias depois do clique não é importada ("This click is too old"); depois de criar a ação de conversão, esperar de 4 a 6 horas antes do primeiro envio; manter o atraso do envio abaixo de 7 dias;
    - **a ação de conversão na Google Ads API v25** *(protos oficiais, github.com/googleapis/googleapis, `google/ads/googleads/v25/resources/conversion_action.proto` e `enums/conversion_action_type.proto`; lidos em 08/10/2026)* [O]: campos `id`, `name`, `status`, `type`, `category`, `primary_for_goal` ("biddable" por padrão), `click_through_lookback_window_days` e `value_settings`; o tipo `UPLOAD_CLICKS` é "Conversions that are tracked by the advertiser and uploaded with attributed clicks". É por GAQL em `conversion_action` que o Liame lista as conversões da conta para a pessoa escolher;
    - **criar a ação de conversão na tela do Google Ads** *(Ajuda em português, support.google.com/google-ads/answer/7012522?hl=pt-BR, lida por resumo em 08/10/2026)* [O, por trecho]: "Acesse **Resumo** no menu **Metas**", "**+ Criar ação de conversão**", "**Conversões off-line**", "Adicionar fonte de dados". O resto do caminho (a fonte de dados para quem envia pela API) não foi confirmado: guiar o dono pelo print dele, um passo por vez;
    - **por conferir no piloto** [NC]: se a retirada da Google Ads API (`ConversionAdjustmentUploadService`) vale para conversão enviada pela Data Manager; o que mandar em `consent` fora do Espaço Econômico Europeu (o Liame não manda: não guarda prova de consentimento).

### 3.3 GA4, Search Console, GBP, YouTube, Merchant

- **GA4 Data API** (propriedade padrão) [O]:
  - 200 mil tokens/dia, 40 mil/hora, 14 mil por projeto por hora, 10 requisições concorrentes;
  - no GA 360, 10×;
  - usar `returnPropertyQuota`.
  - MCP oficial experimental, só leitura.
  - **Reconferido em 30/09/2026** (github.com/googleanalytics/google-analytics-mcp, developers.google.com/analytics/devguides/MCP) [O]: versão 0.7.0 (29/07/2026), 7 ferramentas (`get_account_summaries`, `get_property_details`, `list_google_ads_links`, `run_report`, `run_funnel_report`, `get_custom_dimensions_and_metrics`, `run_realtime_report`), "read requests only", só local; sem versão hospedada pelo Google; não dispensa a verificação OAuth de app multi-tenant.
- **GA4 para o conector** *(verificado em 26/09/2026 nas referências REST da Data API v1beta e da Admin API v1beta)* [O]:
  - `POST https://analyticsdata.googleapis.com/v1beta/properties/{id}:runReport` com `dateRanges`, `dimensions`, `metrics`, `limit` (padrão 10.000, máximo 250.000), `offset`, `keepEmptyRows`, `returnPropertyQuota`;
  - a resposta traz `rows` (`dimensionValues`/`metricValues`), `rowCount`, `metadata` (`dataLossFromOtherRow`, `samplingMetadatas`, `subjectToThresholding`, `currencyCode`, `timeZone`) e `propertyQuota` (`tokensPerDay`, `tokensPerHour`, `tokensPerProjectPerHour`, `concurrentRequests`, `serverErrorsPerProjectPerHour`, `potentiallyThresholdedRequestsPerHour`, cada um com `consumed`/`remaining`);
  - `GET https://analyticsadmin.googleapis.com/v1beta/accountSummaries` (`pageSize` até 200, `pageToken`) lista contas e `propertySummaries`; a propriedade (`properties/{id}`) tem `timeZone` e `currencyCode`;
  - métricas `sessions`, `totalUsers`, `newUsers`, `engagedSessions` e **`keyEvents`** (o antigo "conversions") na página do esquema [O]; `ecommercePurchases`, `purchaseRevenue`, `sessionSource` e `sessionMedium` confirmados só por fonte secundária, porque a página veio cortada [S]; `date` chega como `AAAAMMDD`.
- **Escopo `analytics.readonly`** *(29/09/2026)*: **não é restrito** (support.google.com/cloud/answer/13464325) [O]; a marca de "sensível" só aparece no Cloud Console, na tela de acesso a dados do projeto [NC]: conferir lá antes de pedir a verificação do app.
- **Search Console** [O] (`developers.google.com/webmaster-tools/limits`, atualizada em 28/08/2025; lida em 09/10/2026 e de novo em 14/10/2026, sem mudança): Search Analytics a 1.200 QPM por site e por usuário, 40.000 QPM e 30 milhões por dia por projeto; URL Inspection a 2.000 por dia e 600 por minuto por site; cota de carga de curto prazo (janelas de 10 minutos; o Google manda esperar 15) e de longo prazo (1 dia), em que agrupar por página e por consulta ao mesmo tempo é o mais caro; os outros métodos (`sites.list` incluído), 20 por segundo e 200 por minuto por usuário. Estourar qualquer cota dá o mesmo erro, "quota exceeded".
- **Search Console para o conector (A6 · Z3)** *(conferido em 14/10/2026 nas referências `webmaster-tools/v1/sites/list` e `…/searchanalytics/query`, atualizada em 11/08/2026, e no documento de descoberta da API, revisão 20261013)* [O]:
  - permissão de só leitura `https://www.googleapis.com/auth/webmasters.readonly` (a outra, `…/auth/webmasters`, escreve); **não é restrita** (support.google.com/cloud/answer/13464325) [O]; se é sensível, só a tela de acesso a dados do Cloud Console diz [NC];
  - `GET …/webmasters/v3/sites` devolve `siteEntry[]` com `siteUrl` e `permissionLevel` (`siteOwner`, `siteFullUser`, `siteRestrictedUser`, `siteUnverifiedUser`; o documento de descoberta escreve em maiúsculas, `SITE_OWNER`…); o site sem verificação não dá acesso a dado nenhum; o relatório de desempenho abre para dono, completo e restrito (support.google.com/webmasters/answer/2451999);
  - o mesmo caminho responde em `www.googleapis.com` (o da referência) e em `searchconsole.googleapis.com` (o do documento de descoberta); **o Liame usa o segundo**, só dele;
  - o site: `sc-domain:exemplo.com` (o domínio inteiro) ou `https://www.exemplo.com/` (começo de endereço), codificado inteiro no caminho (`https%3A%2F%2Fwww.exemplo.com%2F`, o exemplo oficial; o `sc-domain%3A…` segue a mesma regra) [O];
  - `POST …/sites/{site}/searchAnalytics/query` com `startDate` e `endDate` (AAAA-MM-DD, os dois dias contam, **no fuso do Pacífico**), `dimensions` (`date`, `hour`, `query`, `page`, `country`, `device`, `searchAppearance`), `type` (`web` é o padrão; `searchType` está obsoleto), `dimensionFilterGroups`, `aggregationType`, `rowLimit` (1 a 25.000; padrão 1.000), `startRow` e `dataState` (`final` é o padrão; `all`; `hourly_all`); a resposta traz `rows[]` com `keys`, `clicks`, `impressions`, `ctr` e `position`, em ordem de cliques (por data, em ordem de data), sem o dia sem dado, e `responseAggregationType`; "não garante todas as linhas, só as de cima";
  - o dado fica pronto em 2 a 3 dias (o mais novo pode mudar nas horas seguintes); até 50 mil linhas por dia por tipo e por site; **a busca rara (anonimizada) nunca vira linha**, só entra no total sem agrupamento por busca: a soma das buscas fica abaixo do total (o exemplo oficial: 450 contra 550 cliques); 16 meses de histórico só numa fonte de 2018 [NC];
  - erros no formato antigo do Google (`error.errors[].reason`): a cota pode vir como 403 com `quotaExceeded`, `rateLimitExceeded`, `userRateLimitExceeded` ou `dailyLimitExceeded`, ou como 429 (webmaster-tools/v1/errors) [O]; o código exato de "sem permissão no site" não está escrito [NC]: o Liame trata o 403 sem motivo de cota como permissão.
- **Google Business Profile** [O]:
  - acesso **restrito**: perfil verificado há **60+ dias**, com site;
  - começa com **0 QPM** e passa a 300 QPM quando aprovado;
  - **o que o Google responde enquanto a cota é zero não está na documentação** [NC] (anotado em 11/10/2026, ao escrever a conexão do Perfil): o Liame trata o HTTP 429 como "limite" (a tela diz que o Google ainda não liberou o acesso) e o 403 como "sem permissão"; conferir na primeira chamada de verdade, com o projeto ainda sem acesso, e ajustar o texto da tela se a resposta for outra;
  - análise em ~14 dias (relatos de semanas).
  - **Pedir cedo.**
  - **Liberado para o Liame em 21/10/2026** [O] (o e-mail do Google ao dono; a cota "Requests per minute: 300" vista no Cloud Console, na API de contas): a aprovação vale para o projeto, com a cota padrão de 300 consultas por minuto. **O que a documentação não deixa claro e aconteceu na ativação** [O, observado no Cloud Console do Liame]: a **Google My Business API** (a v4, das avaliações e dos posts) só aparece na Biblioteca de APIs para a conta do Google que fez o pedido ("Particular"), mesmo dentro do projeto aprovado; a página de configuração diz só que ela "is only visible in the Google Cloud console to users who submit and receive approval" (`developers.google.com/my-business/content/basic-setup`, de 28/08/2026, lida em 21/10/2026). Quando quem pediu não é dona do projeto, a dona dá a essa conta, no IAM do projeto, o papel **Service Usage Admin** (`roles/serviceusage.serviceUsageAdmin`: "enable, disable, and inspect service states") e o **Browser** (`roles/browser`, com `resourcemanager.projects.get`; o Service Usage Admin não deixa ver o projeto no console), e ela ativa a API. As outras três que o Liame usa (contas, informações da empresa e números do perfil) são públicas e a dona ativa. A página de configuração lista sete APIs para ativar; o Liame usa quatro (`connectors/enderecos.ts`);
  - **a autorização com a permissão do perfil** [O, observado em 21/10/2026]: a tela de permissões do Google mostra uma caixa por permissão, e a pessoa marcou só a do perfil ("Ver, editar, criar e excluir suas informações comerciais do Google"); a permissão do Search Console, que a mesma conta já tinha dado ao app de madrugada, não apareceu na lista ("O app Liame já tem algum acesso") e voltou junto no token. O app está publicado e sem a verificação: aparece o aviso "O Google não verificou este app". Na tela de acesso a dados do app, só o Google Ads e o Analytics estão declarados (como sensíveis); a do perfil e a do Search Console funcionam sem estar declaradas, e declará-las fica para a verificação do app (antes dos clientes de fora). Consequência para a tela: o que uma autorização inclui sai das permissões concedidas, não das pedidas (ERR-158);
  - **editar o perfil pela API** [O] (as páginas de referência de 16/10/2024, lidas em 21/10/2026): o horário e o endereço pela Business Information API (`PATCH https://mybusinessbusinessinformation.googleapis.com/v1/{location.name=locations/*}`, com `updateMask` obrigatório, "a comma-separated list of fully qualified names of fields"); o cardápio pela v4 (`PATCH https://mybusiness.googleapis.com/v4/{foodMenus.name=accounts/*/locations/*/foodMenus}`, "Only call this if location.location_state.can_have_food_menu is true"; sem `updateMask` é uma troca inteira, e itens de lista não se mudam um a um). **O que o Google faz com a mudança de endereço (nova verificação, revisão) não está nessas páginas** [NC]. É a pendência do dono anotada no plano da A6.
  - **a volta da primeira resposta publicada** [O, observado na produção em 21/10/2026]: a referência diz que o `PUT …/reviews/{reviewId}/reply` devolve um `ReviewReply`, com a situação (`reviewReplyState`). A volta da primeira resposta do piloto veio sem uma situação que o Liame conhece, e a resposta ficou guardada como "desconhecida"; na leitura da lista, as 15 respostas antigas vieram com `APPROVED`. **Se a volta do `PUT` traz a situação alguma vez, a referência não diz** [NC]. Consequência: a conferência das respostas relê também a "desconhecida", e a situação chega pela leitura da avaliação (ERR-160);
  - **Reconferido em 09/10/2026** [O] (`developers.google.com/my-business/content/prereqs` e `…/content/latest-updates`, as duas atualizadas em 28/08/2026): os requisitos seguem ("verified and active for 60+ days", "a website representing the business listed on the GBP"); a cota é 0 QPM antes da aprovação e 300 QPM depois; o pedido é pelo formulário de contato da API ("Application for Basic API Access"), com um e-mail que seja dono ou gerente do perfil; **a página não diz o prazo da análise**. Novidades de 2026 nas avaliações: `ReviewReplyState` (01/04), `ReviewMediaItem` (20/04), `PolicyViolation` (01/07) e `reviewReplyUrl` (24/07); nos posts, a repetição (`RecurrenceInfo` no `LocalPost`, 07/04). Nenhuma descontinuação anunciada na página.
  - **a referência não diz se o Google devolve o texto da resposta como recebeu, nem o que responder ou apagar faz na data da avaliação** [NC] (relido em 11/10/2026, ao escrever o apagar da resposta; as páginas `accounts.locations.reviews` e `…/deleteReply`): o `comment` da resposta é "The body of the reply as plain text with markups. The maximum length is 4096 bytes", sem dizer se volta aparado ou normalizado; `deleteReply` é "Deletes the response to the specified review. This operation is only valid if the specified location is verified", com o corpo do pedido vazio e um objeto vazio na volta, sem dizer o que acontece quando não há resposta nem se quem avaliou é avisado. **O Liame não depende de nenhum dos dois:** compara o texto da resposta com os espaços e a forma das letras acertados (`textoComparavel`), e a versão da avaliação não olha a data de mudança dela nem a conferência do Google (`versaoDaAvaliacao`). Os testes ligam o pior caso. **Conferir na primeira loja de verdade:** publicar uma resposta com dois espaços seguidos e uma quebra de linha, ler de volta, e ver a data da avaliação antes e depois.
  - **o formato do `reviewId` e a resposta para a avaliação que não existe não estão na referência** [NC] (anotado em 11/10/2026, ao escrever a resposta a avaliações): o Liame só monta endereço com id de letras, dígitos, hífen e sublinhado (outro formato não vira chamada, e a resposta não sai), e trata o HTTP 404 como "a avaliação não existe mais" (qualquer outro erro falha classificado, sem publicar). Conferir os dois na primeira chamada de verdade. A ajuda do Google diz que quem avaliou é avisado quando a empresa responde (§16.1); a referência não diz se repetir o mesmo `PUT` avisa de novo: por isso o trilho tenta a publicação uma vez só.
  - **a referência não diz se responder a uma avaliação muda o `updateTime` dela** [NC] (lido em 11/10/2026, ao escrever a tela Avaliações; `developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews`): o `updateTime` da avaliação é "The timestamp for when the review was last modified", e a resposta (`reviewReply`) tem um `updateTime` próprio, "when the reply was last modified". A lista só ordena por `rating`, `rating desc` ou `updateTime desc` (o padrão), e essa data é a da avaliação. Um exemplo de fonte secundária mostra a avaliação com `updateTime` igual ao `createTime` e a resposta um dia depois [S]: indica que a resposta NÃO muda a data, mas não é documentação. **Consequência:** uma leitura que para na primeira avaliação que não mudou pode nunca ver a resposta dada direto no Google. **O Liame não depende disso:** além da leitura de hora em hora, reconfere as avaliações dos últimos 45 dias uma vez por dia e relê os 12 meses uma vez por semana (`planoDaLeitura`). **Conferir numa loja de verdade quando o acesso for liberado:** responder a uma avaliação antiga e ver se ela sobe na lista por `updateTime desc`.
  - **Reconferido em 09/10/2026, antes da Z1 da A6** [O] (referência REST em `developers.google.com/my-business/reference`, o guia `…/content/review-data` e `…/content/limits`, estes dois atualizados em 28/08/2026): **avaliações** em `GET https://mybusiness.googleapis.com/v4/{parent=accounts/*/locations/*}/reviews` (`pageSize` até 50; `orderBy`: `rating`, `rating desc` ou `updateTime desc`; devolve `reviews[]`, `averageRating`, `totalReviewCount` e `nextPageToken`; "only valid if the specified location is verified"); a avaliação tem `name`, `reviewId`, `reviewer` (`displayName`, `profilePhotoUrl`, `isAnonymous`), `starRating` (`ONE` a `FIVE`), `comment`, `createTime`, `updateTime`, `reviewReply` (`comment`, com no máximo 4.096 bytes, `updateTime`, `reviewReplyState`: `PENDING`, `REJECTED` ou `APPROVED`, e `policyViolation`), `reviewMediaItems[]` e `reviewReplyUrl`; várias lojas de uma vez em `POST …/accounts/{id}/locations:batchGetReviews`; **responder** em `PUT …/reviews/{reviewId}/reply` com `{"comment": …}` (conferido em 11/10/2026 na referência do método `updateReply`: o corpo e a volta são um `ReviewReply`, "A reply is created if one does not exist", e a operação só vale para loja verificada) e apagar a resposta com `DELETE` no mesmo endereço (`deleteReply`: sem corpo, e a volta é um objeto vazio); **uma avaliação pelo nome** em `GET …/reviews/{reviewId}`. **Contas e lojas:** `GET https://mybusinessaccountmanagement.googleapis.com/v1/accounts` (`pageSize` padrão e máximo de 20) e `GET https://mybusinessbusinessinformation.googleapis.com/v1/{parent=accounts/*}/locations` (`readMask` obrigatório; `pageSize` padrão 10, máximo 100; campos como `name`, `title`, `websiteUri`, `metadata.placeId`, `metadata.mapsUri`). **Números do perfil:** `GET https://businessprofileperformance.googleapis.com/v1/{location=locations/*}:fetchMultiDailyMetricsTimeSeries`, com `dailyMetrics[]` e `dailyRange`; as métricas (página atualizada em 05/10/2026) são as impressões na busca e no Maps, no computador e no celular (uma por pessoa por dia), `BUSINESS_DIRECTION_REQUESTS`, `CALL_CLICKS`, `WEBSITE_CLICKS`, `BUSINESS_BOOKINGS` e `BUSINESS_FOOD_MENU_CLICKS`; `BUSINESS_CONVERSATIONS` e `BUSINESS_FOOD_ORDERS` estão descontinuadas. **Limites:** 300 QPM por API; edições do perfil a 10 por minuto por perfil. **Permissão:** todas pedem `https://www.googleapis.com/auth/business.manage`; uma fonte secundária a dá como **sensível** na verificação do app [S]: conferir no Cloud Console antes de pedir a verificação [NC].
  - **Reconferido em 11/10/2026, ao escrever o conector da Z1** [O] (as páginas de referência `…/reference/performance/rest/v1/locations/fetchMultiDailyMetricsTimeSeries` e `…/performance/rest/v1/TimeSeries`, as duas de 16/10/2024; `…/performance/rest/v1/DailyMetric`, de 05/10/2026; e `…/reference/rest/v4/accounts.locations.reviews`, de 24/07/2026): **os números do perfil** são um `GET`, sem corpo, com `dailyMetrics` repetido (um por métrica) e a janela em `dailyRange.start_date.year`, `.month`, `.day` e `dailyRange.end_date.year`, `.month`, `.day`; a resposta é `multiDailyMetricTimeSeries[].dailyMetricTimeSeries[]`, cada linha com `dailyMetric`, `dailySubEntityType` (só quando há detalhamento) e `timeSeries.datedValues[]`, cada ponto com `date` (`year`, `month`, `day`; sem o dia, é um mês) e `value`; **o `value` é texto com um inteiro e não vem quando é zero.** Os nomes das métricas: `BUSINESS_IMPRESSIONS_DESKTOP_MAPS`, `BUSINESS_IMPRESSIONS_DESKTOP_SEARCH`, `BUSINESS_IMPRESSIONS_MOBILE_MAPS`, `BUSINESS_IMPRESSIONS_MOBILE_SEARCH` (as impressões contam uma por pessoa por dia), `BUSINESS_DIRECTION_REQUESTS`, `CALL_CLICKS`, `WEBSITE_CLICKS`, `BUSINESS_BOOKINGS` e `BUSINESS_FOOD_MENU_CLICKS` (este também conta um por pessoa por dia); `BUSINESS_CONVERSATIONS` e `BUSINESS_FOOD_ORDERS` seguem descontinuadas. **A avaliação:** os enums têm o valor "não informado" (`STAR_RATING_UNSPECIFIED` e `REVIEW_REPLY_STATE_UNSPECIFIED`), e quem avaliou vem em `reviewer` (`profilePhotoUrl`, `displayName`, `isAnonymous`). A página do recurso não diz o verbo HTTP de cada método: o de responder segue por conferir antes da Z2. O que o código ainda não pôde provar contra o Google de verdade (a cota é zero até o acesso ser liberado): o corpo exato do erro de cota zerada e a demora dos números do perfil para fecharem um dia **[NC]**.
- **YouTube:**
  - Shorts pelo mesmo `videos.insert`;
  - cotas separadas para `videos.insert` e `search.list` desde 01/06/2026 [O];
  - upload custa ~100 unidades desde 04/12/2025 [O];
  - projeto não auditado publica como privado [NC].
- **Content API for Shopping encerrada em 18/08/2026** [S]: usar a **Merchant API**.

---

## 4. TikTok, LinkedIn e outras

*Verificado em 24/09/2026.*

- **TikTok Marketing API:**
  - cadastro em business-api.tiktok.com + revisão do app (mais rígida em 2026) [S];
  - **MCP oficial** com leitura e escrita (12–13/05/2026), com versões de ~400 e ~40 ferramentas;
  - "TikTok Ads Skills" e Agentic Hub [O/S];
  - Events API com dedup por `event_id`.
- **TikTok Content Posting** [O]:
  - sem auditoria, só publica `SELF_ONLY`, com no máximo 5 usuários por 24 h;
  - ~15 posts por criador por dia somando todos os apps;
  - UX obrigatória: nickname do criador, `creator_info`, privacidade **sem padrão**, toggles de comentário/dueto/stitch, divulgação de conteúdo comercial, pré-visualização e consentimento;
  - proibido marca d'água e copiar conteúdo de outras plataformas.
  - **Reconferido em 09/10/2026** [O] (`developers.tiktok.com/doc/content-posting-api-get-started`, atualizada em 04/08/2026): "All content posted by unaudited clients will be restricted to private viewing mode"; o cliente precisa passar por auditoria para sair disso. O limite de 5 contas a cada 24 horas e a conta privada na hora de publicar vieram só pelo trecho da busca nas páginas oficiais **[O, por trecho]**.
  - **Reconferido em 21/10/2026, para o P22 (o pacote pronto)** [O] (`developers.tiktok.com/doc/content-posting-api-reference-photo-post`, atualizada em 24/08/2026): o post de foto aceita até **35 fotos**, o **título até 90** e a **descrição até 4.000** (em unidades UTF-16); cada foto vai por endereço público verificado pelo app; sem auditoria, segue privado. A página não diz os formatos nem o tamanho da foto **[NC]**. Como o Liame não publica no TikTok na A6 (D-A6-12), esses limites valem para o texto que o pacote entrega à pessoa.
- **TikTok Shop** no Brasil desde mai/2025 [S].
- **LinkedIn Marketing** [O]:
  - Development: edição em até 5 contas; Community Management com 500 chamadas/dia;
  - Standard sob pedido;
  - recusa comum; prazo realista de 1–4 meses [S];
  - versões mensais `LinkedIn-Version: YYYYMM` (a 202510 sai em 15/10/2026).
- **Pinterest v5:** Trial (1.000 req/dia) × Standard [O]; MCP em alpha só para agências [S].
- **X:** pagamento por uso desde fev/2026, sem plano grátis; ~US$0,015 por post e **US$0,20 se tiver URL** [S].
- **Microsoft Ads:** developer token universal, sem auditoria pesada [O]. **Snapchat:** Marketing API + CAPI [O].
- **Kwai for Business:** **sem API pública confirmada**, só parceria [NC]. Relevante no interior e nas classes C/D.
- **Spotify Ads API v3** [O]. **Amazon Ads:** MCP com escrita em beta (02/02/2026) [S]. **Mercado Ads:** Product Ads no devsite do Mercado Livre [NC].

---

## 5. E-mail e SMS

*Verificado em 24/09/2026.*

| Provedor | Pontos-chave |
| --- | --- |
| Amazon SES | US$0,10 por mil; IP dedicado a partir de US$15/mês [O]; reputação e bounces por nossa conta |
| Resend | grátis até 3 mil/mês; Pro a partir de US$20 por 50 mil; domínios extras úteis para multi-tenant [O] |
| Twilio SMS BR | US$0,0599 por segmento [O] |
| Zenvia | SMS short code, WhatsApp, RCS; preço sob consulta [NC]; tende a entregar melhor no Brasil |

---

## 6. Regulatório no Brasil

*Verificado em 24/09/2026. Não é parecer jurídico.*

- **LGPD:**
  - **Base legal:** consentimento (arts. 7º I, 8º) para marketing a não-clientes; legítimo interesse (arts. 7º IX, 10 + Guia da ANPD de 2024) para clientes, sempre com opt-out fácil (art. 18).
  - **Hash SHA-256 é pseudonimização, não anonimização:** continua dado pessoal (arts. 12, 13 §4º).
  - **Papéis:** o cliente é controlador; o SaaS é **operador**, com contrato (art. 39).
  - **Dado sensível** (art. 11: saúde, religião, opinião política) não serve para segmentar.
  - **Transferência internacional** (provedores de IA e plataformas): arts. 33–36 + Res. CD/ANPD 19/2024, com cláusulas-padrão.
  - **Obrigações:** registro das operações (art. 37); encarregado (Res. 18/2024); incidente comunicado em 3 dias úteis (Res. 15/2024).
- **ECA Digital (Lei 15.211/2025):** veda perfilamento para publicidade a crianças e adolescentes (art. 22). **Em vigor desde 17/03/2026** [O] (art. 41-A, incluído pela Lei 15.352/2026). Detalhe em §6.1.
- **STF, art. 19 do Marco Civil (jun/2025):** presunção de responsabilidade das plataformas por anúncios pagos ilícitos [NC na tese] → revisão de anúncios mais rígida.
- **CONAR:**
  - identificar publicidade ("#publi");
  - anexos setoriais (bebidas, alimentos, medicamentos, apostas); o que vale para o texto de um anúncio de comida e bebida está na §6.2, e o anúncio de bebida alcoólica, na §6.4;
  - **IA na publicidade** *(reconferido em 04/10/2026)* [O]: o "Guia de Marketing e Publicidade por Influenciadores Digitais" de 2026 (aprovado pelo Conselho do Conteúdo do CONAR, em vigor desde 01/06/2026; conar.org.br/noticias/guia-de-marketing-e-publicidade-por-influenciadores-digitais) diz, no item 1.3.1, que o Código e o Guia "aplicam-se integralmente aos conteúdos publicitários, independentemente das tecnologias de produção e divulgação utilizadas", inclusive os "gerados, editados ou segmentados" com IA; anunciantes, agências e os demais da cadeia "permanecem responsáveis pelo seu resultado e pelo conteúdo divulgado" e devem adotar "medidas de diligência na utilização de cada ferramenta, com a compreensão de suas limitações técnicas e riscos de distorção"; o anúncio não pode trazer informação, apresentação visual ou sonora, simulação, endosso ou testemunho que induza o consumidor a erro. A nota 6 diz que o texto "não cuida de diretrizes ou deveres novos" sobre conteúdo gerado com IA, "não versando em particular sobre avisos (disclosure)": **o CONAR não criou dever de aviso de IA**. Substitui o "sem norma específica de IA encontrada" de 24/09/2026.
  - Setoriais: apostas (Lei 14.790/2023), médicos (Res. CFM 2.336/2023: proibido "melhor", "#1", "garantido", "cura", "100%"), advogados (Provimento OAB 205/2021), Anvisa, **CDC arts. 36–38** (publicidade enganosa ou abusiva; escassez falsa).
- **Eleitoral:**
  - Res. TSE 23.610/2019, alterada pela 23.732/2024: impulsionamento só por candidatos, partidos e coligações; identificação obrigatória; **proibição de deepfake e rótulo obrigatório de conteúdo feito com IA** [NC; site do TSE deu 403];
  - **o Google proíbe anúncio político-eleitoral no Brasil** [O];
  - a Meta exige autorização e "Pago por".
  - **Eleições 2026:** 1º turno em 04/10, 2º turno em 25/10. **Regra do produto: bloquear conteúdo político por padrão.** Atualizado em 25/09/2026: uso político **proibido** nos Termos (§6.1).
- **Políticas que derrubam contas:**
  - **Meta:** cloaking, atributos pessoais ("Você tem dívidas?"), promessas de saúde e antes/depois, enriquecimento rápido, apostas e cripto sem autorização, figura pública (golpe/deepfake), landing page ruim, falha de pagamento, conta nova com gasto alto.
  - **Google:** *misrepresentation* (mais comum), *circumventing systems*, pagamento suspeito, verificação de anunciante não concluída, saúde, apostas.

- **Peça feita com IA: autoria e uso** *(05/10/2026)*: a Lei 9.610/1998 diz, no art. 11, que "Autor é a pessoa física criadora de obra literária, artística ou científica", com a proteção estendida a pessoas jurídicas "nos casos previstos nesta Lei" (texto atualizado no portal da Câmara: www2.camara.leg.br/legin/fed/lei/1998/lei-9610-19-fevereiro-1998-365399-normaatualizada-pl.html; o site do Planalto não respondeu) [O]; daí a leitura de que a peça feita só pela máquina pode ficar sem proteção autoral no Brasil [S: interpretação, sem decisão conferida]. O PL 2338/2023 não é lei (§6.1). Os termos da OpenAI para empresas (Services Agreement, em vigor desde 01/01/2026: openai.com/policies/services-agreement) dizem que o cliente "owns all Output" e avisam que "Output may not be unique" [O]. **Regra do Liame:** a peça é da empresa para usar (Termos 9.3), sem promessa de exclusividade; a tela diz isso em "De onde veio" (proposta D-A4-33).

- **Cookies e identificadores de rastreio (ANPD)** *(Guia orientativo "Cookies e proteção de dados pessoais", v1.0, out/2022, ainda vigente; catálogo gov.br modificado em 23/01/2025; lido em 29/09/2026)* [O]:
  - vale também para "tecnologias similares de rastreamento" (cobre `_fbc`, `_gcl_*`);
  - **publicidade:** o legítimo interesse "dificilmente será" a base; **consentimento** é a mais apropriada;
  - **medição/analítica:** legítimo interesse possível em certos contextos (agregado, sem cruzar rastreios, sem perfil);
  - estritamente necessários: sem consentimento;
  - banner: "rejeitar todos" no 1º nível, desligados por padrão, nada de consentimento tácito nem botão único "aceito", revogação simples.
  - O guia **não trata** de `gclid`/`fbclid` guardado no servidor sem cookie [NC]: aplica-se por analogia. Para o cardápio do Regem (C3a): aviso de privacidade da loja; guardar o clique para medir a venda da própria loja (agregado no Liame) é medição; mandar à plataforma (A5) é publicidade → consentimento com prova (C3c).

### 6.1 Verificação para os documentos jurídicos (25/09/2026)

*Conferido nas fontes oficiais (download direto do Planalto, DOU e gov.br/anpd; o site do TSE deu 403 e a Res. 23.755/2026 foi lida no DJE-TSE). Uso: `docs/juridico/`. Não é parecer jurídico.*

- **ANPD virou "Agência Nacional de Proteção de Dados"**, autarquia especial (Lei 15.352, de 25/02/2026, conversão da MP 1.317/2025). A lei também reescreveu o art. 5º, VIII (encarregado indicado por controlador e operador). Os arts. 7, 9, 18, 33, 37, 39, 41, 42, 46 e 48 da LGPD não mudaram [O].
- **Direitos do titular (art. 18):** gratuitos; sem regulamento de prazo, vale o art. 19: **15 dias** para a declaração completa [O].
- **Operador (art. 42 §1º, I):** responde solidariamente quando descumpre a lei ou as instruções lícitas do controlador [O].
- **Pequeno porte (Res. CD/ANPD 2/2022):** perde o benefício quem faz tratamento de **alto risco** = pelo menos 1 critério geral (larga escala; afetar significativamente direitos) **e** 1 específico (**tecnologias emergentes ou inovadoras**; vigilância; decisões unicamente automatizadas, inclusive perfil de consumo; dados sensíveis ou de crianças, adolescentes e idosos). Dispensa de encarregado exige canal com o titular [O].
- **Incidente (Res. CD/ANPD 15/2024):** ANPD e titulares em **3 dias úteis** a partir do conhecimento; conteúdo mínimo de 12 incisos (inclui a identificação do operador); complemento em 20 dias úteis; **registro de todo incidente, mesmo os não comunicados, por no mínimo 5 anos**. A norma não fixa prazo do operador → vai no contrato [O].
- **Encarregado (Res. CD/ANPD 18/2024):** nome completo no site, em destaque (pessoa jurídica: nome empresarial + pessoa natural responsável); pode ser pessoa jurídica; substituto designado; para o operador, a indicação é facultativa [O].
- **Transferência internacional (Res. CD/ANPD 19/2024):** cláusulas-padrão só valem **integrais e sem alteração** (Anexo I, art. 16); prazo dos contratos antigos venceu em **23/08/2025**; o controlador **publica no site** uma seção sobre a transferência (país, forma, finalidade, direitos, canal; art. 17 §2º) e entrega a íntegra das cláusulas em 15 dias a quem pedir. O Anexo II tem a modalidade **operador → operador**. **UE adequada** pela Res. CD/ANPD 32, de 26/01/2026 (única decisão de adequação); **EUA sem adequação** [O].
- **Marco Civil, art. 15:** registros de acesso por **6 meses** (mínimo; prorrogável por ordem cautelar), sob sigilo [O] (antes [S] em §17.2).
- **CDC × B2B:** o STJ aplica o finalismo mitigado: a pessoa jurídica só é consumidora se provar vulnerabilidade (REsp 2.020.811). Decreto 7.962/2013: identificação (nome empresarial, CNPJ, endereços) em destaque, sumário do contrato, cancelamento pela mesma ferramenta. Código Civil: contrato empresarial presumido paritário (art. 421-A); em adesão, interpretação a favor do aderente e nulidade de renúncia antecipada (arts. 423 e 424) [O].
- **PL 2338/2023 (IA): não é lei.** Câmara, "Aguardando Parecer" em 02/09/2026 [O].
- **TSE, Res. 23.755, de 02/03/2026** (altera a 23.610/2019): conteúdo sintético na propaganda exige rótulo explícito com a tecnologia usada; **vedado** publicar ou impulsionar conteúdo sintético novo com candidato ou pessoa pública **72 h antes e 24 h depois** do pleito, mesmo rotulado; **provedor de sistema de IA não pode, mesmo a pedido, ranquear, recomendar ou priorizar candidatos nem indicar voto** (art. 28 §1º-C) [O]. Tese de 01/09/2026 sobre deepfake (exige realismo e caráter de propaganda) [S].
- **Meta, Platform Terms de 03/02/2026:** política de privacidade em URL pública informada no painel do app, dizendo **como pedir exclusão**; excluir dados quando não forem mais necessários ou a pedido; Data Deletion Request Callback **ou** Data Deletion Instructions URL; Tech Provider trata só sob instrução do cliente; avisar a Meta de incidente o mais rápido possível (§6.b.i) [O].
- **Google, User Data Policy:** `auth/adwords` é escopo **sensível** (desde 01/10/2020), com verificação OAuth; **Uso Limitado** vale para dados brutos e derivados: só funções visíveis ao usuário, **proibido transferir a plataformas de anúncio** ou usar para anúncios, remarketing e crédito; treino de modelo não personalizado listado como proibido na página do OAuth (a declaração expressa de não treinar só é exigida para Workspace). A frase de Uso Limitado é exemplo, não texto obrigatório; a política fica no domínio verificado, com link na página inicial [O]. `analytics.readonly` sensível [S].
- **WhatsApp, política de 23/09/2026:** opt-in obrigatório (por categoria é boa prática); **opt-out vale mesmo pedido fora do WhatsApp**; automação com caminho para humano; uso por partidos, candidatos e campanhas proibido. **§4.7 "AI Providers" suspenso no Brasil** por medida preventiva do CADE, mantida em 04/03/2026 [O].

### 6.2 O texto de um anúncio de comida e bebida (05/10/2026)

*Fontes: Código Brasileiro de Autorregulamentação Publicitária, do CONAR (edição 2025; arquivo publicado no site do CONAR em agosto de 2026, em conar.org.br/codigos?section=codigo), lido em 05/10/2026 [O]. Padrões de Publicidade da Meta, página "Alcohol" (transparency.meta.com/policies/ad-standards/restricted-goods-services/alcohol; a página mostra a data de 27/06/2024), lida em 05/10/2026 [O]. Uso: o Criativo (A4, X6 e X7) e a conferência de cada peça. Não é parecer jurídico.*

- **Apresentação verdadeira (art. 27):**
  - §1º: "todas as descrições, alegações e comparações que se relacionem com fatos ou dados objetivos devem ser comprobatórias, cabendo aos Anunciantes e Agências fornecer as comprovações, quando solicitadas";
  - §2º: o anúncio não leva o consumidor a engano "por implicação, omissão, exagero ou ambiguidade" quanto ao produto (natureza, procedência, composição e finalidade), ao anunciante ou aos concorrentes;
  - §3º: clareza sobre o "valor ou preço total a ser pago pelo produto, evitando comparações irrealistas ou exageradas com outros produtos ou outros preços: alegada a sua redução, o Anunciante deverá poder comprová-la mediante anúncio ou documento que evidencie o preço anterior", e sobre as "condições de entrega";
  - §4º: "grátis" (ou expressão de idêntico significado) só "quando não houver realmente nenhum custo para o Consumidor com relação ao prometido gratuitamente"; havendo frete, entrega ou outra despesa, "é indispensável que o Consumidor seja esclarecido";
  - §5º: "direto do fabricante", "preço de atacado", "sem entrada" e outras de igual teor só quando dá para comprovar;
  - §7º: o anúncio não se refere a pesquisa ou estatística "que não tenha fonte identificável e responsável".
- **Lojas e varejo (Anexo "F", item 2):** "Quando for mencionada redução de preços, deve o anúncio explicitar ambos os valores, ou seja, o antigo e o novo. Fica suprida esta exigência quando a redução for em números relativos (percentual) e não absolutos."
- **Comparação (art. 32):** aceita, com limites: objetiva, passível de comprovação, sem confusão entre produtos e marcas concorrentes e sem "depreciação à imagem do produto ou à marca de outra empresa".
- **Crianças (art. 37):** "nenhum anúncio dirigirá apelo imperativo de consumo diretamente à criança"; o anúncio não provoca "situações de constrangimento aos pais ou responsáveis" para impingir o consumo.
- **Alimentos, refrigerantes, sucos e bebidas assemelhadas (Anexo "H"):** o anúncio evita "qualquer associação a produtos fármaco-medicinais"; não encoraja "o consumo excessivo"; não menospreza "a importância da alimentação saudável, variada e balanceada"; limita as afirmações de saúde e nutrição às compatíveis com o licenciamento oficial e amparadas em opinião médica ou nutricional; apresenta "corretamente as características de sabor, tamanho, conteúdo/peso, benefícios nutricionais e de saúde"; evita explorar "a conquista de popularidade, elevação de status ou êxito social, sexual, desempenho escolar, esportivo"; com produto destinado à criança, abstém-se de "qualquer estímulo imperativo de compra ou consumo"; e leva a interpretação mais restritiva quando apregoa o atributo "produto natural".
- **Bebida alcoólica (Anexos "A", "P" e "T", com as Resoluções 01, 02 e 03 de 2008):**
  - regra geral (item 1 dos três anexos): são vedados "o apelo imperativo de consumo e a oferta exagerada de unidades do produto em qualquer peça de comunicação";
  - "Todo anúncio, qualquer que seja o meio empregado para sua veiculação, conterá 'cláusula de advertência'"; na internet, ela "integrará a mensagem publicitária, qualquer que seja a forma adotada". As frases das resoluções incluem "BEBA COM MODERAÇÃO", "ESTE PRODUTO É DESTINADO A ADULTOS" e "SE FOR DIRIGIR NÃO BEBA", e a lista não é fechada;
  - **bar e restaurante entram na regra:** "Sempre que mencionar produto cuja publicidade é regida por este Anexo, o anúncio assinado por atacadista, importador, distribuidor, estabelecimento varejista, bar, restaurante e assemelhado estará sujeito às normas aqui previstas" (Anexo "A", item 8; Anexos "P" e "T", item 7);
  - a mensagem é só para público adulto; quem aparece no anúncio "deverá ser e parecer maior de 25 anos de idade"; nenhuma cena que "apresente ou sugira a ingestão do produto"; a cerveja sem álcool segue o Anexo "P" no que couber;
  - o CONAR e os anunciantes adotam "a interpretação mais restritiva" (item 12).
- **Meta, anúncio de bebida alcoólica** [O]: "Ads that promote or reference alcohol must comply with all applicable local laws, required or established industry codes, guidelines, licenses and approvals, and include age and country targeting criteria consistent with Meta's targeting requirements and applicable local laws"; "At a minimum, ads may not be targeted to people under 18 years of age". O Brasil não aparece na página, nem entre os países com idade maior nem entre aqueles em que o anúncio é proibido: vale o mínimo de 18 anos e o código do setor, que aqui é o do CONAR.
- **Regras do Liame que saem daqui (X6):**
  - o preço, o percentual e o "grátis" de uma peça são só os que a oferta de Minha marca escreve (o "grátis" vale também quando o dossiê diz); redução de preço só com o preço antigo e o novo da oferta, juntos; a condição da oferta (o dia, o horário, onde vale) acompanha o preço;
  - prova só a do dossiê; nada de superioridade, de comparação nem de concorrente; nada de saúde, de consumo exagerado nem de sucesso ligado ao produto; a peça fala com o adulto, nunca com a criança;
  - **o Criativo não escreve anúncio que cita bebida alcoólica nesta fase:** a cláusula de advertência é obrigatória também para bar e restaurante, e a regra geral proíbe o apelo imperativo de consumo e a oferta exagerada de unidades (o "chope em dobro" e o balde esbarram nela). Quando esse anúncio entrar, entra com a cláusula posta pelo código e regra própria de texto (decisão proposta D-A4-34, `plano-a4.md` §4);
  - **não conferido** [NC]: o que os Padrões de Publicidade da Meta dizem de alegação de saúde em anúncio de alimento, e os anexos do CONAR para os outros ramos (o Liame começa por bares e restaurantes). *A legislação específica de bebida alcoólica, que estava aqui, foi conferida em 07/12/2026: a Lei 9.294/1996, o Decreto 2.018/1996, as Resoluções do CONAR, a Meta, o WhatsApp e o Google estão na §6.4.*


### 6.3 A mudança dos termos e o novo aceite (02/11/2026)

*Lido nas fontes oficiais em 02/11/2026 (planalto.gov.br; stj.jus.br; gov.br/anpd; a página de termos de cada empresa). Uso: a W14 e o protótipo P35 (`plano-a7.md`). Não é parecer jurídico.*

- **LGPD:**
  - **art. 8º §6º:** "Em caso de alteração de informação referida nos incisos I, II, III ou V do art. 9º desta Lei, o controlador deverá informar ao titular, com destaque de forma específica do teor das alterações, podendo o titular, nos casos em que o seu consentimento é exigido, revogá-lo caso discorde da alteração." [O]
  - **art. 9º §2º:** mudança de finalidade não compatível com o consentimento original: informar o titular antes, e ele pode revogar o consentimento [O];
  - **art. 9º §1º:** o consentimento é nulo se as informações não foram apresentadas "previamente com transparência, de forma clara e inequívoca" [O].
- **CDC:**
  - **art. 51, XIII:** são nulas as cláusulas que "autorizem o fornecedor a modificar unilateralmente o conteúdo ou a qualidade do contrato, após sua celebração" [O];
  - **art. 54 §4º:** a cláusula que limita direito vem "redigida com destaque" [O];
  - entre empresas, o CDC só entra com a vulnerabilidade provada: STJ, REsp 2.020.811, 3ª Turma, na notícia oficial de 21/03/2023 (o acórdão não foi lido) [O na notícia].
- **Código Civil:**
  - **art. 421-A:** os contratos civis e empresariais "presumem-se paritários e simétricos"; pelo inciso III, a revisão "somente ocorrerá de maneira excepcional e limitada" [O];
  - **art. 423:** a cláusula ambígua do contrato de adesão se lê do jeito "mais favorável ao aderente" [O];
  - **art. 424:** é nula a renúncia antecipada do aderente a direito que vem da natureza do negócio [O].
- **Marco Civil:**
  - **art. 7º, VIII e XI:** informações claras e completas sobre os dados pessoais, e "publicidade e clareza de eventuais políticas de uso" [O];
  - **art. 5º, VIII e art. 15:** o registro de acesso (a data, a hora e o IP) fica guardado por 6 meses [O].
- **Decreto 7.962/2013, art. 4º, I e IV:** o sumário do contrato antes da contratação, e o contrato disponível para guardar e reproduzir logo depois. O decreto não trata de alteração e vale para a relação de consumo [O].
- **Prova do aceite:**
  - **MP 2.200-2/2001, art. 10 §2º:** vale outro meio de comprovar a autoria e a integridade do documento eletrônico, "desde que admitido pelas partes como válido ou aceito pela pessoa a quem for oposto o documento" [O];
  - **não há lista oficial** do que guardar no aceite; a data, a hora, a versão e a identificação são prática de mercado [S].
- **Aceite tácito:** não foi achada orientação da ANPD, da Senacon ou do Procon-SP específica sobre termos de uso.
  - O mais próximo é a recomendação conjunta de CADE, MPF, ANPD e Senacon ao WhatsApp, de 07/05/2021, sobre a nova política de privacidade, para consumidores (notícia em gov.br/anpd) [O].
  - Ela pediu para adiar a vigência e que a empresa "se abstenha de restringir o acesso dos usuários às funcionalidades do aplicativo" a quem não aderisse.
  - O guia de cookies da ANPD não abriu nesta leitura [NC].
- **O prazo do aviso:** nenhuma lei achada fixa esse prazo entre empresas. Os 30 dias vêm dos Termos 15 do Liame [O nos Termos].
- **Mercado (páginas lidas em 02/11/2026)** [O, salvo onde marcado]:
  - **GitHub** (Terms of Service, seção R):
    - a mudança material sai com pelo menos 30 dias, no site ou por e-mail, e vale pelo uso;
    - o histórico é público: cada mudança é um pull request em github.com/github/site-policy.
  - **Google** (Terms of Service):
    - avisa com "reasonable advance notice", sem número de dias, e separa a mudança material da urgente ou legal;
    - guarda todas as versões desde 1999, com "Comparison" entre elas (policies.google.com/terms/archive).
  - **Google Ads** (Advertising Program Terms; a versão lida foi a da Austrália, de 09/11/2023): avisa por e-mail, a mudança vale pelo menos 30 dias depois, e "will not apply retroactively".
  - **Slack** (User Terms): avisa por e-mail ou dentro do Slack. Quem discorda fala com a empresa cliente, que é a dona do contrato.
  - **Stripe** (SSA, de 28/09/2026): os 30 dias valem só para aumento de tarifa e mudança adversa, e verificar a página jurídica fica por conta do usuário. É um contraexemplo.
  - **Shopify** (15.1, de 20/10/2026): avisa por e-mail ou no painel; por motivo legal, fraude ou segurança, a mudança vale na hora.
  - **RD Station** (2.4, versão de 02/09/2019): não tem prazo, só publica no site, e o uso vale como "expressa concordância". É um contraexemplo.
  - **Meta:**
    - os Termos (4.1) avisam com 30 dias, "por email ou por meio dos nossos Produtos";
    - os Termos Comerciais têm no topo uma faixa com o dia em que valem ("Essas atualizações entrarão em vigor em 20 de novembro de 2026");
    - o aceite por clique no Business Manager não foi conferido [NC].
  - **Microsoft** (Services Agreement): a versão publicada em 30/07/2026 vale desde 30/09/2026, e a página "Summary of changes" numera as mudanças por seção.
  - **Apple Developer:**
    - as notícias listam as mudanças por seção, e o aceite é por clique ao entrar, só pelo Account Holder, em nome da organização;
    - o que trava sem o aceite não está nas notícias oficiais [NC].
  - **Hotmart** (cláusula L, de 21/09/2026): avisa dentro da plataforma antes da vigência, sem número de dias; quem discorda encerra o contrato na hora.
  - **Open Terms Archive** (opentermsarchive.org): terceiros gravam cada versão dos termos dos serviços digitais.
  - **Não conferidos** [NC]: o PayPal (a página é montada por script), o Portal do Parceiro do iFood e o Mercado Pago (que recusou o acesso, 403).

### 6.4 O anúncio de bebida alcoólica (07/12/2026)

*Lido nas fontes oficiais em 07/12/2026: planalto.gov.br, a página do código no site do CONAR, as páginas de política da Meta, do WhatsApp e do Google e o blog oficial da Google Ads API. Nenhum arquivo foi baixado: o código do CONAR foi lido na página em HTML. A página não traz número de edição, e o PDF a que ela leva se chama `Codigo_CONAR_2026.pdf` (publicado em agosto de 2026); é a mesma página que a §6.2 chamou de "edição 2025". Uso: a X10 do `plano-a4.md` (D-A4-49 a D-A4-59) e o protótipo P53. Substitui o item "não conferido" da legislação de bebida da §6.2. Não é parecer jurídico.*

- **O que é bebida alcoólica: cada norma tem a sua régua.**
  - **Lei 9.294/1996, art. 1º, parágrafo único:** "Consideram-se bebidas alcoólicas, para efeitos desta Lei, as bebidas potáveis com teor alcoólico superior a treze graus Gay Lussac" (planalto.gov.br/ccivil_03/leis/l9294.htm) [O]. A bebida com até 13 °GL fica fora **desta** lei, mas continua sujeita às outras normas abaixo.
  - **Decreto 2.018/1996**, que regulamenta a Lei 9.294 (planalto.gov.br/ccivil_03/decreto/d2018.htm) [O]:
    - repete o corte de 13 °GL no art. 8º;
    - o art. 26 põe a mesma definição no Decreto 70.951/1972;
    - o art. 27 não afasta "a competência suplementar" de Estados e Municípios.
  - **Lei 11.705/2008, art. 6º:** "para efeitos desta Lei", é alcoólica a bebida com teor "igual ou superior a meio grau Gay-Lussac" (planalto.gov.br/ccivil_03/_ato2007-2010/2008/lei/l11705.htm) [O].
  - **Decreto 6.117/2007** (a Política Nacional sobre o Álcool), Anexo I: a bebida alcoólica é a que tem "0.5 grau Gay-Lussac ou mais" (planalto.gov.br/ccivil_03/_ato2007-2010/2007/decreto/d6117.htm) [O].
  - **Decreto 12.709/2025**, que regulamenta a padronização das bebidas e revogou o Decreto 6.871/2009 (planalto.gov.br/ccivil_03/_ato2023-2026/2025/decreto/d12709.htm) [O]:
    - o art. 11, I, define a "não alcoólica": "graduação menor que 0,5% em volume a 20 °C";
    - o art. 11, II, define a "alcoólica": "maior ou igual a 0,5% e menor ou igual a 54%".
  - **CONAR:** o Anexo "A" vale para a bebida que "como tal for classificada perante as normas e regulamentos oficiais" [O]. Os Anexos "P" (cervejas e vinhos) e "T" (ices, coolers e *ready to drink*) tratam dessas bebidas pelo tipo, não pelo teor. Por isso, **para a publicidade, a cerveja e o vinho são bebida alcoólica**, ainda que fiquem fora da Lei 9.294.
- **O que a Lei 9.294 e o Decreto 2.018 dizem da propaganda** (planalto, nas mesmas páginas) [O]:
  - **art. 4º:** no rádio e na TV, só das 21h às 6h;
  - **§1º:** a propaganda não associa a bebida "ao esporte olímpico ou de competição, ao desempenho saudável de qualquer atividade, à condução de veículos" nem a imagens ou ideias de êxito ou de sexualidade;
  - **§2º:** o rótulo traz "Evite o Consumo Excessivo de Álcool";
  - **art. 4º-A**, incluído pela Lei 11.705/2008: o local de venda avisa que é crime dirigir sob a influência de álcool;
  - **art. 9º §3º**, pela Lei 10.167/2000: o infrator é também quem "seja responsável pela divulgação da peça publicitária". A multa vai de R$ 5 mil a R$ 100 mil, e quem aplica é a autoridade sanitária do município (§4º);
  - **Decreto 2.018, art. 22:**
    - a peça infratora fica "definitivamente vetada" enquanto durarem os motivos da infração;
    - respondem os responsáveis pelo produto, pela peça e pelo veículo.
- **ECA (Lei 8.069/1990)** (planalto.gov.br/ccivil_03/leis/l8069.htm) [O]:
  - **art. 79:** a publicação para crianças e adolescentes não traz anúncio de bebida alcoólica;
  - **art. 81, II:** é proibida a venda de bebida alcoólica a criança ou adolescente;
  - **art. 243**, pela Lei 13.106/2015: vender, fornecer, servir, ministrar ou entregar, "ainda que gratuitamente", é crime, com detenção de 2 a 4 anos e multa. O parágrafo único, pela Lei 15.234/2025, aumenta a pena quando o menor consome.
- **CDC (Lei 8.078/1990)** (planalto.gov.br/ccivil_03/leis/l8078compilado.htm) [O]:
  - **art. 36:** a publicidade se identifica como tal, e o fornecedor guarda os dados que a sustentam;
  - **art. 37 §2º:** é abusiva a publicidade que "se aproveite da deficiência de julgamento e experiência da criança" ou que induza o consumidor a se comportar de forma prejudicial ou perigosa à saúde ou à segurança;
  - **art. 38:** o ônus da prova é de quem patrocina.
- **ECA Digital (Lei 15.211/2025)** (planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/l15211.htm) [O]:
  - **art. 6º, IV:** entre os riscos a prevenir está a "promoção e comercialização de" produtos proibidos para crianças e adolescentes, entre eles "bebidas alcoólicas";
  - **art. 9º:** quem fornece produto ou serviço de tecnologia impede o acesso de menores ao conteúdo proibido para menores de 18 anos, com verificação de idade, e a autodeclaração não basta;
  - **art. 22:** veda o perfilamento para publicidade a crianças e adolescentes.
  - A lei fala dos fornecedores de tecnologia (a plataforma), não do anunciante. Como ela toca uma ferramenta que só escreve a peça e cria a campanha: [NC].
- **CONAR, Anexos "A", "P" e "T" e Resoluções 01, 02 e 03 de 2008** (conar.org.br/codigos?section=codigo) [O]:
  - **o que é anúncio:**
    - pelo art. 8º, publicidade são as atividades "destinadas a estimular o consumo de bens e serviços";
    - pelo art. 18, a palavra "anúncio" se lê em sentido amplo, mas "só abrange, todavia, a publicidade realizada em espaço ou tempo pagos pelo Anunciante";
    - embalagens, rótulos, folhetos e material de ponto de venda também são, "para esse efeito, formas de publicidade";
  - **item 1 (A, P e T):** a comunicação é "socialmente responsável"; são vedados "o apelo imperativo de consumo e a oferta exagerada de unidades do produto em qualquer peça de comunicação". O código não diz quantas unidades são "exageradas" [NC];
  - **item 2, o público:**
    - os menores não são público-alvo;
    - quem aparece no anúncio "deverá ser e parecer maior de 25 anos de idade" (2.1);
    - nada do universo infantil: "animais 'humanizados'", bonecos ou animações (2.2);
    - o anúncio só vai a mídia e espaços "dirigidos predominantemente a maiores de idade" (2.3);
    - o site da marca tem "dispositivo de acesso seletivo" (2.4);
  - **item 3, o conteúdo:**
    - não explora a sensualidade (3.1);
    - não mostra nem sugere "a ingestão do produto" (3.2);
    - não liga a bebida a maturidade, coragem, êxito ou sedução (3.3);
    - pessoa famosa só pelo Anexo "Q" (3.4);
    - não desafia nem desvaloriza quem não bebe (3.5);
    - não destaca o teor nem os efeitos (3.6 e 3.7);
    - nada de condução de veículos (3.8), de situação imprópria (3.9), de atividade profissional (3.10), de agressividade ou armas (3.11) nem de uniforme olímpico (3.12);
  - **item 4 do Anexo "A":** no rádio e na TV, só das 21h30 às 6h. Os Anexos "P" e "T" não têm essa seção;
  - **a cláusula de advertência** (Anexo "A", item 5; Anexos "P" e "T", item 4):
    - "Todo anúncio, qualquer que seja o meio empregado para sua veiculação, conterá 'cláusula de advertência'", "ostensiva", legível e destacada, sem invadir o conteúdo editorial;
    - no impresso e na "peça publicitária pela internet", ela é escrita, na forma da resolução;
    - no vídeo da internet, valem as regras da TV;
  - **as resoluções** [O]:
    - **as 6 frases comuns às três resoluções:** "BEBA COM MODERAÇÃO", "ESTE PRODUTO É DESTINADO A ADULTOS", "EVITE O CONSUMO EXCESSIVO DE ÁLCOOL", "NÃO EXAGERE NO CONSUMO", "QUEM BEBE MENOS, SE DIVERTE MAIS" e "SE FOR DIRIGIR NÃO BEBA";
    - a 01/08 (Anexo "A") e a 03/08 (Anexo "T") somam "A VENDA E O CONSUMO DE BEBIDA ALCOÓLICA SÃO PROIBIDOS PARA MENORES" e "SERVIR BEBIDA ALCOÓLICA A MENOR DE 18 É CRIME";
    - a 02/08 (Anexo "P") soma "CERVEJA É BEBIDA ALCOÓLICA. VENDA E CONSUMO PROIBIDOS PARA MENORES" e "SERVIR CERVEJA A MENOR DE 18 É CRIME";
    - a lista não exclui outras frases;
    - **na internet** (item 1.6 da 01/08), a cláusula "integrará a mensagem publicitária, qualquer que seja a forma adotada". **Não há tamanho mínimo** para a internet [NC no tamanho];
    - **na TV e no vídeo**, a cláusula ocupa pelo menos "um décimo da duração da mensagem publicitária", numa cartela de fundo azul com letras brancas no encerramento, e a 02/08 pede também a locução da frase;
    - no jornal e na revista, o tamanho vem pelo corpo da letra; no rádio, pela locução pausada;
  - **bar, restaurante e varejo entram na regra:** "Sempre que mencionar produto cuja publicidade é regida por este Anexo, o anúncio assinado por atacadista, importador, distribuidor, estabelecimento varejista, bar, restaurante e assemelhado estará sujeito às normas aqui previstas, especialmente as contidas no item 5" (Anexo "A", item 8; Anexos "P" e "T", item 7, que remetem ao item 4);
  - **cerveja sem álcool** (Anexo "P", item 9):
    - o anúncio destaca que ela não contém álcool e fica dispensado da cláusula;
    - isso só vale se ela não remeter à marca, ao slogan ou à frase de um produto alcoólico dos Anexos "A", "P" ou "T";
  - **item 12:** o CONAR e os anunciantes adotam "a interpretação mais restritiva".
  - **Influenciadores e redes sociais:**
    - na parte do código lida, não há regra própria para o post orgânico de bebida;
    - o "Guia de Marketing e Publicidade por Influenciadores Digitais" de 2026 só existe em PDF e não foi lido [NC].
- **Meta, Padrões de Publicidade, "Alcohol"** (transparency.meta.com/policies/ad-standards/restricted-goods-services/alcohol; o registro de mudanças mostra uma linha "Today" e a de "Jun 26, 2024") [O], reconferida em 07/12/2026:
  - os anúncios "that promote or reference alcohol" seguem as leis locais, os códigos do setor e as licenças, e levam "age and country targeting criteria";
  - "At a minimum, ads may not be targeted to people under 18 years of age". O Brasil não está na lista de países com idade maior nem na de países onde o anúncio é proibido;
  - **conta como anúncio de álcool**, além da própria bebida: "Venues and events in which the primary business model depends on alcohol sales", "Invitation to an alcohol venue", "Availability of alcohol sales", "Depiction of alcohol brands/logos", "Consumption of alcohol beverages", "Promotion of alcohol brands" e "Recipes for alcoholic beverages";
  - o produto sem álcool pode, "as long as they do not depict alcohol or consumption";
  - **não conferido** [NC]: se o raio em volta da loja, que fica no Brasil, cumpre a exigência de "segmentação por país", ou se é preciso pôr o país à parte.
- **Meta, Padrões da Comunidade, "Restricted goods and services"** (transparency.meta.com/policies/community-standards/restricted-goods-services/) [S/NC]:
  - pelo resumo da busca, o post de uma empresa física que vende álcool tem a visibilidade restrita a maiores de 18;
  - a página é montada por script e não foi lida.
- **Instagram, a idade mínima da conta profissional** (help.instagram.com/853772598370828) [S/NC]:
  - pelo resumo da busca, a conta profissional escolhe uma idade mínima, a padrão ou a de cada país, em Menu › "Tipo de conta e ferramentas" › "Outros" › "Idade mínima";
  - a página não abriu. Se a API deixa ler ou mudar esse ajuste também não foi conferido.
- **WhatsApp Business, política** (whatsappbusiness.com/pt-br/policy/, "Última atualização: 23 de setembro de 2026") [O]:
  - "Álcool e tabaco" está entre os produtos restritos;
  - **o Brasil está entre os "Países permitidos" para álcool**, com estas regras:
    - mensagens "em conformidade com todas as leis locais aplicáveis";
    - "Não é possível enviar mensagens para pessoas menores de 18 anos";
    - só pela Plataforma (a API), não pelo app WhatsApp Business;
    - com as licenças exigidas, e o envio para quando elas vencem.
- **Google Ads, política "Alcohol"** (support.google.com/adspolicy/answer/6012382) [O]; a página não mostra data:
  - os anúncios só podem mirar os países da lista. O Brasil está nela, sem regra própria;
  - o anúncio "must not target or be designed to appeal primarily to those under the legal purchase age";
  - "Minors shall never be shown consuming", e o mesmo vale para as gestantes;
  - **é irresponsável**:
    - enganar sobre a força da bebida ou enfatizar o teor;
    - prometer melhora física, esportiva, mental ou sucesso social e sexual, ou dizer que tira inibições;
    - mostrar consumo excessivo, prometer benefício à saúde ou mostrar alguém bebendo antes ou durante uma atividade que exige sobriedade;
  - "these ads won't show to users who have the SafeSearch feature turned on". No YouTube, a idade passa por "age gating".
- **Google, as proteções para menores** (support.google.com/adspolicy/answer/15416897) [O]: "We may limit serving certain types of ad categories for users who aren't signed in" ou para "users that our systems indicate are under 18", e o álcool está entre essas categorias.
- **Google, excluir a idade na Performance Max** [O]:
  - no blog oficial da Google Ads API de 04/08/2025 (developers.google.com/ads/blog/posts/2025/08/unlocking-enhanced-performance-max): "To set up an age range exclusion, add an `AgeRangeInfo` as a negative criterion on your PMax campaign";
  - na ajuda (support.google.com/google-ads/answer/15864837): "If this is a regulatory requirement to only serve to certain age groups, ensure you exclude users of "Unknown" age ranges.";
  - as faixas começam em 18–24 e há a "Unknown" (`AGE_RANGE_UNDETERMINED`). Pelo resumo da busca, excluir todas as faixas dá `CANNOT_EXCLUDE_ALL_TARGETS` [S].
- **Regras do Liame que saem daqui:** estão no `plano-a4.md`, X10 (D-A4-49 a D-A4-59, a aprovar). Em resumo:
  - para o Liame, é bebida alcoólica o que tem 0,5% ou mais. A régua é a do Decreto 12.709 e do CONAR, não a da Lei 9.294;
  - a cláusula é uma das 6 frases comuns, posta pelo código, nunca pela IA;
  - o anúncio vai só para maiores de 18, posto pelo conector;
  - nada de apelo imperativo de consumo, de oferta exagerada de unidades nem de consumo, sucesso, direção, saúde ou teor;
  - o post orgânico e a mensagem do CRM ficam fora nesta fase.
- **Não conferido** [NC]:
  - as leis estaduais e municipais de propaganda de bebida (o Decreto 2.018, art. 27, mantém essa competência);
  - o Guia de influenciadores do CONAR, que só existe em PDF;
  - os Padrões da Comunidade da Meta e a idade mínima da conta do Instagram e da Página, nas páginas de cada um;
  - se o raio em volta da loja basta como "segmentação por país" para a Meta;
  - como cada posicionamento da Meta corta o texto principal, e a zona da foto que fica livre de botões e legendas;
  - o tamanho da cláusula na internet, porque o CONAR não fixa;
  - o que é "oferta exagerada de unidades", porque o CONAR não diz um número;
  - se o prato que leva a bebida no nome ("risoto ao vinho") é anúncio de bebida, porque nenhuma fonte oficial trata disso;
  - se a marca da bebida, que é de terceiro, pode aparecer no texto da loja;
  - se a Performance Max sempre mostra uma descrição em toda combinação de textos.

### 6.5 Sorteio, "grátis se atrasar" e brinde por avaliação (20/12/2026)

*Lido em 20/12/2026: a Lei 5.768/1971 e a Lei 12.436/2011 no Planalto [O]; a página "Promoção Comercial" da Secretaria de Prêmios e Apostas do Ministério da Fazenda e as perguntas frequentes dela (atualizadas em 25/08/2026) [O]; a política de conteúdo das avaliações e a página de restrições do Perfil da Empresa, do Google (sem data na página) [O]. Uso: a trava do texto que vai a público (`apps/server/src/policy/promocao.ts`). Não é parecer jurídico.*

- **Sorteio, rifa e vale-brinde (Lei 5.768/1971):**
  - art. 1º: a distribuição gratuita de prêmios a título de propaganda "depende de prévia autorização do Ministério da Fazenda";
  - art. 3º, II: fica fora o "concurso exclusivamente cultural artístico, desportivo ou recreativo", "não subordinado a qualquer modalidade de álea ou pagamento pelos concorrentes";
  - art. 12 (redação da Lei 14.790/2023): sem a autorização, multa de até 100% da soma dos valores dos prêmios, proibição de fazer essas operações por até 2 anos e advertência, juntas ou não;
  - o número do Certificado de Autorização consta no material de divulgação: está nas perguntas 64 e 65 da página da Secretaria, que foi lida por resumo, e não palavra por palavra [NC].
- **"Se atrasar, é grátis" (Lei 12.436/2011, art. 1º, II):** é vedado a quem contrata motociclista "prometer dispensa de pagamento ao consumidor, no caso de fornecimento de produto ou prestação de serviço fora do prazo ofertado". O inciso I veda o prêmio por número de entregas, e o III, a competição entre motociclistas. A multa do art. 2º vai de R$ 300,00 a R$ 3.000,00, no grau máximo na fraude e na reincidência.
- **Brinde por avaliação (Google):** o comerciante não pode oferecer "incentivos, como pagamento, descontos, produtos e/ou serviços sem custos financeiros, em troca da publicação de qualquer avaliação", nem pedir avaliação positiva "de forma seletiva". Na violação, o Google remove as avaliações, pode deixar de aceitar novas por um período e pode mostrar no perfil um aviso de que avaliações falsas foram removidas.
- **Regras do Liame que saem daqui:**
  - vale para todo texto que vai a público, da IA ou da pessoa: post, pacote, Story, cartões, anúncio na Meta e no Google, mensagem de promoção e resposta a avaliação e a comentário; a oferta e a instrução são conferidas antes de gastar IA;
  - não vale para a conversa, a explicação e o plano: ali a equipe precisa poder dizer "sorteio pede autorização";
  - o sorteio passa quando o texto traz "Certificado de Autorização" e o número; as outras duas não têm exceção;
  - o concurso cultural, o "sem sorteio", o sorteio do campeonato e a promessa de prazo no atendimento na mesa não são barrados.
- **Não conferido** [NC]:
  - se existe valor de prêmio abaixo do qual a autorização é dispensada: as perguntas frequentes não falam disso;
  - se o desconto ou o cupom por atraso, que não dispensa o pagamento inteiro, cai na mesma lei: a trava não o barra;
  - o formato exato do número do certificado em cada modalidade: a trava aceita o formato usual (dois dígitos, seis dígitos e o ano).

---

## 7. Regras de decisão de marketing (priors)

*Fonte: skills de marketing instaladas (MIT, Corey Haines) em `~/.claude/skills/`. Verificado em 24/09/2026.* **São priors, não leis:** números em USD e com viés B2B SaaS. Recalibrar por conta nos primeiros 30 dias. No produto, viram **Policy Templates** versionados (fonte, confiança, `applicable_when`, `review_at`, override).

### 7.1 Meta

- **Âncora:** o sistema foi desenhado para leads B2B (TCPL). Para PME e e-commerce, usar CPA ou ROAS de breakeven como âncora.
- **Teto de anúncios ativos** = (verba diária × 14) ÷ (2 × CPA-alvo). No teto, teste novo só entra se outro sair.
- **Estrutura:** 80% da verba em escala (só anúncios graduados) + 20% em teste (verba protegida). Validar em estático antes de vídeo.
- **Entrega no D7:** gasto mínimo esperado = (verba ÷ anúncios) × 7 × 0,5. Abaixo disso, ou gasto zero → matar.
- **Gate de dados:** não julgar antes de gastar **3× o CPA-alvo** (a 2× há 13% de falso negativo).
- **Graduar:** ≥ 5 conversões qualificadas, taxa de qualificação ≥ 60%, custo ≤ alvo, ≥ 14 dias no ar, ≥ 1 conversão nos últimos 7 dias.
- **Fadiga** (seguro / alerta / crítico):
  - prospecção: frequência 1–2,5 / 2,5–4 / > 4;
  - retargeting: 2–4 / 4–6 / > 6;
  - outros sinais: CTR −20% em 7 dias, CPM +30% em 2 semanas.
- **Nunca editar o criativo de um anúncio performando** (reseta o aprendizado); pausar não reseta. Nunca pausar sem substituto (2–3 prontos).
- **Escala:** +20% a cada 5 dias; nunca +30% de uma vez. Rollback: custo > 1,5× alvo → cortar 20–30%, estabilizar 2 semanas, retomar a +10% por semana.
- **Advantage+:** só com ~50 conversões por semana no evento otimizado.
- **Produção de criativos:** testes por mês ≈ (verba mensal × 0,2) ÷ (3 × CPA). Taxa de vitória ~1 em 6. Prioridade de iteração: hook > visual > formato > copy/CTA.
- **Calendário:** segunda decide, quarta lança, sexta escala.

### 7.2 Google Search

- **Escada de intenção:** marca → alta intenção sem marca → concorrente → consciente do problema → demand gen.
- **Estrutura e configuração:**
  - grupos de 5–15 palavras-chave, com 2–3 RSAs cada;
  - consolidar o que tem < 15–30 conversões/mês;
  - desligar Search Partners e Display.
- **Lances:**
  - 0–15 conversões/mês: CPC manual ou Max Conversões;
  - 15–30: Max Conversões;
  - 30+ estáveis: tCPA;
  - com valores de receita: tROAS.
  - Mudar em passos de ±10–15% e esperar 1–2 semanas.
- **Broad match** só com 30+ conversões/mês, smart bidding e negativas enxutas.
- **Termos de busca (semanal):** 3+ cliques e 0 conversão → negativar os irrelevantes; nunca negativar com base em 1 clique.
- **PMax:** nunca como primeira campanha; excluir a marca; importar conversões offline antes de escalar.
- **RSA:** 15 headlines de ≤ 30 caracteres; 4 descrições de ≤ 90; 2 paths de ≤ 15; ≥ 4 sitelinks; ≥ 4 callouts de ≤ 25.

### 7.3 Criativo e formatos

- **Meta:** texto principal de até 125 caracteres e título de até 27 (Feed do Facebook) ou 40 (Feed do Instagram), pelo guia de anúncios oficial (§2.1, 05/10/2026). O "125 visíveis; headline 40; descrição 30" das skills fica como prior: a "descrição 30" não aparece no guia [NC].
- **TikTok:** 80 caracteres recomendados (máx. 100).
- **LinkedIn:** intro de 150 (máx. 600).
- **Vídeo de 15–30 s:** hook em 0–3 s; legendas sempre; texto na imagem < 20%.
- **Não julgar** antes de 1.000+ impressões. Hierarquia de teste: conceito > hook > visual > corpo > CTA.
- **Banner:** conteúdo crítico nos 70–80% centrais; 1 CTA com ≥ 44 px; ≤ 2 fontes; contraste 4,5:1.
- **Grounding:** nenhuma estatística ou depoimento sem fonte. Sem insumos, parar e pedir.

### 7.4 Públicos e rastreamento

- **Tamanho mínimo:** Meta e TikTok 100 mil; LinkedIn 50 mil. Lookalike com seed ≥ 100 (ideal 1.000+). Match de lista: 30–70%.
- **Retargeting:** quente 1–7 dias; morno 7–30; frio 30–90. Excluir clientes e convertidos recentes.
- **Rastreamento:** dedup por `event_id`; EMQ > 6; AEM com top 8 eventos. Server-side recomendado sempre e obrigatório acima de US$5 mil/mês.

### 7.5 Experimentos

- 95% de significância, 80% de poder.
- **Amostra por variante:**

  | Baseline | Lift de 10% | Lift de 20% | Lift de 50% |
| --- | --- | --- | --- |
  | 1% | 150 mil | 39 mil | 6 mil |
  | 5% | 27 mil | 7 mil | 1,2 mil |
  | 10% | 12 mil | 3 mil | 550 |

- **Duração:** mínimo 1 semana, máximo 4–8. Não espiar antes da amostra.
- **ICE** = (Impacto + Confiança + Facilidade) ÷ 3.

### 7.6 Mensageria (base para WhatsApp: as skills não cobrem WhatsApp)

- **Horário silencioso:** 9h–20h no fuso do destinatário. Honrar opt-out na hora.
- **Carrinho abandonado:** 30 min / 4 h / 24 h, sem desconto na 1ª mensagem.
- **Win-back:** 60–90 dias após a última compra, depois +14 e +14 dias.
- **Promoção:** 1–2 envios.
- **Benchmarks SMS:** opt-out < 2% (promocional < 0,5%); CTR 8–15%; conversão 1–5%. Primeiro nome na mensagem: CTR +~20%.
- **Registro de consentimento:** data e hora, IP, URL e texto exato exibido.
- **E-mail:**
  - boas-vindas: 5–7 e-mails em 12–14 dias;
  - reengajamento: 3–4 e-mails em 2 semanas, após 30–60 dias de inatividade;
  - assunto com 40–60 caracteres;
  - bounces ou reclamações subindo → pausar.

### 7.7 Planejamento e orçamento

- **Orçamento por % da receita:** 5% (conservador), 15–25% (crescimento), até 40% (agressivo).
- **CAC blended** inclui salários, ferramentas e agência.
- **Kill criteria:** canal com CAC > 2× o alvo após 30 dias → pausar.
- **Rotinas:**
  - fadiga a cada 2–3 dias;
  - anomalias diárias;
  - termos de busca e QA de tracking semanais;
  - revisão semanal na segunda às 9h;
  - refresh de conteúdo mensal.
- **Onde as skills falham:** WhatsApp, LGPD, CONAR/CDC/Anvisa, TikTok (raso) e benchmarks em reais. Tudo isso é responsabilidade desta base.

---

## 8. Padrões técnicos

*Verificado em 24/09/2026.*

### 8.1 MCP

- **Versão atual 2026-07-28** [O]:
  - **sem estado**: sem `initialize` e sem `Mcp-Session-Id`; versão e capacidades em `_meta`;
  - `server/discover` obrigatório;
  - **MRTR** (`input_required` → `inputResponses`) substitui pedidos iniciados pelo servidor;
  - cabeçalhos `Mcp-Method`/`Mcp-Name` validados contra o corpo (erro `-32020`);
  - `ttlMs`/`cacheScope` nas listagens;
  - `traceparent` em `_meta`;
  - **DCR deprecado → CIMD**;
  - Tasks e MCP Apps como extensões;
  - deprecados: Roots, Sampling, Logging e HTTP+SSE.
- **Autorização** [O]:
  - o servidor é OAuth 2.1 Resource Server com PRM (RFC 9728);
  - o cliente usa `resource` (RFC 8707) e o servidor valida a **audience**;
  - validação de `iss` (RFC 9207);
  - **token passthrough proibido**;
  - step-up com todos os escopos num desafio;
  - credencial de terceiro só por **elicitation em modo URL**;
  - EMA (ID-JAG) estável; client credentials em draft.
- **Ferramentas:**
  - nomes com 1–128 caracteres `[A-Za-z0-9_.-]`, mas **a API do Claude não aceita ponto** → snake_case com até 64 caracteres;
  - `outputSchema` + `structuredContent`;
  - `tools/list` pode variar por autorização;
  - annotations **não são controle de segurança**;
  - a escolha da ferramenta degrada acima de 30–50 ferramentas → busca de ferramentas.
- **SDK TypeScript v2:** `@modelcontextprotocol/server` 2.1.0 (a v1 está em 1.30.1); `@rekog/mcp-nest` 2.0.7 com suporte a Nest 12. **Registry oficial em preview**, sem servidores privados.
- **No fio, 2026-07-28** [O] *(medido em 02/10/2026 com `@modelcontextprotocol/client` 2.3.0 contra o servidor do RegemCast, `@modelcontextprotocol/server` 2.3.0)*:
  - cada chamada é um `POST` com um pedido JSON-RPC; a resposta vem em `application/json`, sem sessão;
  - cabeçalhos `Mcp-Method` (e `Mcp-Name` em `tools/call`) e `MCP-Protocol-Version: 2026-07-28`; `Accept: application/json, text/event-stream`;
  - `params._meta` com `io.modelcontextprotocol/protocolVersion`, `io.modelcontextprotocol/clientInfo` e `io.modelcontextprotocol/clientCapabilities`;
  - o SDK cliente manda um `server/discover` antes da primeira chamada; o resultado da ferramenta traz `resultType: "complete"` e `_meta` com `io.modelcontextprotocol/serverInfo`;
  - cliente sem negociar versão (padrão do SDK) cai na geração 2025: `initialize`, `notifications/initialized` e resposta em SSE de uma mensagem — o servidor sem estado do RegemCast atende os dois.
- **Governança:** MCP doado à Agentic AI Foundation (Linux Foundation) em 09/12/2025.
- **MCPs remotos gerenciados pelo Google Cloud** *(verificado em 30/09/2026, docs.cloud.google.com/mcp/release-notes)* [O]: GA em 01/05/2026; spec 2026-07-28 desde 14/09; autenticação IAM (Cloud) ou OAuth (Workspace). O catálogo **não inclui** Google Ads, Analytics, Search Console, Business Profile nem YouTube. **Merchant API MCP** em alpha (`merchantapi.googleapis.com/mcp`, 14 ferramentas, quase só leitura, divide a cota da Merchant API). A **Data Manager API** não tem MCP, só "agent skills".
- **MCP das plataformas × objetivos do Liame** *(análise de 30/09/2026)*:
  - **não acelera a integração:** por baixo é a mesma API, com as mesmas aprovações (Meta: App Review, e o MCP ainda soma `ads_mcp_management`; Google: nível de acesso do projeto + verificação OAuth); os fornecedores de SaaS com MCP (Supermetrics, Windsor, Pipeboard) rodam sobre os próprios apps aprovados [S];
  - **não serve à sincronização agendada** (Resultados, atribuição, alertas): a spec mira aplicações de LLM e pede consentimento do usuário para cada ferramenta; o MCP da Meta não mostra `url_tags` nem relatórios assíncronos; o do Google só tem uma `search` genérica; cada resultado passa pelo contexto do modelo e custa token (anthropic.com/engineering/code-execution-with-mcp: 150 mil → 2 mil tokens com execução de código) [S];
  - **pode servir à LIA no futuro**, como fonte de ferramentas, desde que passe pelo Tool Registry e pelo Action Service (ADR-007/008), com App Review próprio para a escrita da Meta; o MCP do Google Ads, só leitura e sem versão hospedada, não acrescenta ao conector;
  - **risco:** injeção de instruções pelo conteúdo que a ferramenta devolve (OWASP MCP Top 10: MCP03 Tool Poisoning, MCP06 Prompt Injection, MCP10 Over-Sharing) [S] — texto de terceiro sempre como `UNTRUSTED_CONTENT`.

### 8.2 Protocolos de API

- **OpenAPI:** 3.2.x existe (3.2.1 em 10/09/2026); **3.1 é o piso seguro** para ferramentas.
- **AsyncAPI 3.1** · **CloudEvents 1.0.2**.
- **Standard Webhooks:** `webhook-id`, `webhook-timestamp`, `webhook-signature`; HMAC-SHA256.
- **Idempotency-Key** (draft expirado, prática consolidada: Stripe).
- **RateLimit headers** (draft-11) · **RFC 9457** · **OAuth 2.1** (draft-16).
- **RAR** (RFC 9396), para autorizar uma transação específica · **CIBA**, para aprovação fora de banda · **Token Exchange** (RFC 8693).
- **A2A 1.0.0** (Linux Foundation) serve para agente ↔ agente. **AG-UI** serve para agente ↔ interface.

### 8.3 Segurança de agentes

- **OWASP LLM Top 10 (2025):** LLM01 Prompt Injection · LLM06 Excessive Agency · LLM10 Unbounded Consumption.
- **OWASP Agentic Top 10 (2026):** ASI01 Goal Hijack · ASI02 Tool Misuse · ASI03 Privilege Abuse · ASI06 Memory Poisoning · ASI09 Human-Agent Trust Exploitation.
- **OWASP MCP Top 10:** Tool Poisoning · Prompt Injection via Contextual Payloads · Shadow MCP · Falta de auditoria.
- **"Lethal trifecta"** (Willison): dados privados + conteúdo não confiável + canal de saída = exfiltração possível. É o caso do Liame lendo comentários → **leitor em quarentena**.
- **Gateways MCP de referência:**
  - AWS AgentCore (Policy em Cedar, com orçamento acumulado);
  - Kong (ACL por ferramenta);
  - Cloudflare (Code Mode, shadow MCP);
  - agentgateway (AAIF, RBAC em CEL).

---

## 9. Stack verificada

*Verificado em 24/09/2026 via `npm view` e `nodejs.org/dist/index.json`.* Decisão final no ADR-001.

| Item | Versão | Nota |
| --- | --- | --- |
| Node.js | **24.24.0 (LTS "Krypton")** | a versão de segurança de 07/12/2026, desde 17/12/2026 (era a 24.22.1, de 21/10/2026, e antes a 24.21.0; §15.1); 26.x ainda Current; 22.x em manutenção |
| NestJS | 12.1.0 | Node ≥ 20; `@nestjs/cli` 12.0.6 depende de **`typescript ~6.0.2`** |
| TypeScript | **6.0.3** | A 7.0.2 existe, mas o Nest CLI ainda não usa |
| Next.js | 16.4.5 | Node ≥ 20.9; desde 21/11/2026, sem os sete avisos médios da 16.4.1 (histórico abaixo) |
| React | 19.3.0 | — |
| Tailwind CSS | 4.3.3 | configuração CSS-first |
| Drizzle ORM | 0.45.3 (estável) | 1.0 em **RC.5**: não usar em produção ainda |
| pg · pg-boss | 8.23.0 · 12.34.0 | pg-boss exige Node ≥ 22.12 |
| Zod · Standard Schema | 4.6.6 · 1.1.0 | a 4.6.6 desde 24/10/2026 (o aviso GHSA-mrhx-c7xc-m3w5 da 4.6.5) |
| MCP SDK | `@modelcontextprotocol/server` 2.1.0 | v2 |
| SDKs de IA | `@anthropic-ai/sdk` 0.128.0 · `openai` 7.23.0 · `@openai/agents` 0.18.0 · `ai` (Vercel) 7.0.113 · `@google/genai` 2.24.0 | — |
| OpenTelemetry | `@opentelemetry/sdk-node` 0.222.0 | — |
| Monorepo | pnpm 12.30.1 · turbo 2.11.3 · vitest 5.0.1 | — |
| Auth | `oidc-provider` 9.12.2 · `jose` 6.2.12 | — |

---

## 10. Modelos de IA

*Reconferido em 02/10/2026 nas páginas oficiais da Anthropic (`platform.claude.com/docs`: models/overview, about-claude/pricing, manage-claude/data-residency; `privacy.claude.com`). Substitui a tabela de 24/06/2026. Preços relidos em 28 e 29/10/2026 na página about-claude/pricing: a leitura do cache do Sonnet 5.5 caiu para 0,05× a entrada, e entrou o Haiku 5.5.* O produto é provider-agnostic: **escolher por eval, custo e latência por tarefa**.

| Modelo atual (Anthropic) | Id na API | Entrada / saída por milhão de tokens | Leitura do cache | Contexto · saída máx. | Para que a Anthropic indica |
| --- | --- | --- | --- | --- | --- |
| Fable 5.1 | `claude-fable-5-1` | US$10 / US$50 | 0,025× | 1M · 128 mil | raciocínio exigente e trabalho longo de agente |
| Opus 5.5 | `claude-opus-5-5` | US$4 / US$20 | 0,05× | 1M · 128 mil | "comece por ele na maioria dos casos" |
| Sonnet 5.5 | `claude-sonnet-5-5` | US$2 / US$10 | 0,05× (0,1× até a página de 02/10/2026) | 1M · 128 mil | melhor combinação de velocidade e inteligência |
| Haiku 5.5 | `claude-haiku-5-5` | US$0,10 / US$0,50 com o pedido até 100 mil tokens de entrada; acima, US$0,50 / US$2,50 | 0,1× | 1M · 128 mil | rápido e barato, para volume: classificar, extrair, subagente |
| Haiku 4.5 | `claude-haiku-4-5-20251001` | US$1 / US$5 | 0,1× | 200 mil · 64 mil | o mais rápido (antes do Haiku 5.5) |

- **Legados ainda disponíveis** (não usar em rota nova): Fable 5, Opus 5, Opus 4.8/4.7/4.6/4.5, Sonnet 5, Sonnet 4.6 [O].
- **Aposentadoria** (compromisso da Anthropic): Fable 5.1 não antes de 01/09/2027; Opus 5.5, de 22/09/2027; Sonnet 5.5, de 28/09/2027; **Haiku 4.5, não antes de 15/10/2026** [O]. Consequência: não fixar a rota econômica no Haiku 4.5 sem acompanhar o aviso de aposentadoria (a página `model-deprecations` está no Vigia de integrações desde a I1, migration 0028).
- **Cache de prompt, conferido em 04/10/2026** *(platform.claude.com/docs/en/build-with-claude/prompt-caching e chamadas de verdade)*: o campo `cache_control` no pedido liga o **cache automático**, com o ponto no último bloco, que anda com a conversa (cada pedido escreve até o fim e relê o que já estava escrito); dá para somar pontos explícitos (até 4 no total, e o automático ocupa um). A ordem do prefixo é ferramentas, sistema, mensagens. Tamanho mínimo: **512 tokens** no Sonnet 5.5, no Opus 5.5 e no Fable 5.1; 4.096 no Haiku 4.5; abaixo disso o pedido passa sem cache e sem erro. O prazo de 5 minutos é renovado a cada leitura. O cache é separado por workspace. Em pedidos simultâneos, a entrada do cache só existe depois que a primeira resposta começa. No uso, `input_tokens` é só o que veio depois do último ponto; o total é lido + escrito + entrada [O]. **Medido:** com um ponto só no fim, outra pergunta com as mesmas ferramentas e instruções **não** relê nada (o ponto ficou depois da pergunta); com um ponto também no fim das instruções, relê as ferramentas e as instruções, inclusive com outro contexto depois (outra empresa) [testado]. No adapter do AI SDK: `providerOptions.anthropic.cacheControl` no pedido (o automático) e `providerOptions` na mensagem de sistema (o explícito); `instructions` aceita uma lista de mensagens de sistema [testado].
- **Cache de prompt (preços):** escrita a 1,25× (5 min) ou 2× (1 h); leitura a 0,1× da entrada (0,05× no Opus 5.5 e no Sonnet 5.5, 0,025× no Fable 5.1). O do Sonnet 5.5 era 0,1× na página de 02/10/2026 e estava em 0,05× na de 28/10/2026; a tabela do Liame ganhou a linha nova na migration 0083. Prefixo estável primeiro (dossiê estruturado em ordem fixa) [O].
- **Haiku 5.5, o preço por tamanho do pedido:** o pedido com mais de 100 mil tokens de entrada (contando o cache lido e o escrito) paga a segunda faixa inteira, cinco vezes a primeira; cada pedido é cobrado pela sua faixa, e o × 1,1 de rodar só nos Estados Unidos vale nas duas [O, 29/10/2026]. A tabela de preços do Liame guarda uma faixa só: o Haiku 5.5 entra numa rota junto com o cálculo da segunda faixa.
- **Lote (Batch API):** 50% mais barato na entrada e na saída; acumula com o cache [O]. Serve aos relatórios noturnos.
- **Contexto de 1M** no preço normal nos modelos 4.6 em diante [O].
- **Tokenizer novo** (modelos 4.7 em diante): cerca de **30% mais tokens** para o mesmo texto [O]. Estimativa de custo feita com a contagem antiga sai baixa.
- **Pensamento:** adaptativo e sempre ligado no Fable 5.1 e no Opus 5.5; adaptativo no Sonnet 5.5 e no Haiku 5.5; o Haiku 4.5 usa o modo antigo (`budget_tokens`). Parâmetro `effort` (padrão `high` no Fable 5.1 e no Sonnet 5.5, `medium` no Opus 5.5 e no Haiku 5.5; o Haiku 4.5 não aceita) [O]. O Haiku 5.5 recusa com 400 o `budget_tokens`, `temperature` ou `top_p` fora do padrão e a resposta pré-preenchida [O]; o Liame não manda nenhum dos três, e os evals de 28/10/2026 rodaram sem erro de chamada [testado].
- **`tool_choice` forçado:** a tabela de preços não traz a coluna "any, tool" para o Opus 5.5 e o Sonnet 5.5 [O]; usar `auto` + saída estruturada. **Conferido em 04/10/2026** com o Sonnet 5.5, pelo adapter do AI SDK: ferramentas em `auto` e a resposta final no schema, na mesma conversa, funcionam (os evals da Conversa e do Estrategista rodaram assim) [testado].
- **Ferramentas do servidor:** busca na web a US$10 por mil buscas; leitura de página (web fetch) sem custo além dos tokens [O]. A A3 não usa busca aberta (D-A3-8).
- **Onde roda:** `inference_geo` aceita `"global"` (padrão: qualquer região disponível) ou `"us"` (só Estados Unidos, **preço × 1,1**), nos modelos 4.6 em diante; o Haiku 4.5 não aceita o parâmetro. Guarda em repouso (workspace geo): só `"us"`. **Não há região no Brasil nem na América do Sul** [O].
  - **Conferido em chamada de verdade (04/10/2026):** o pedido com `inference_geo` ao Haiku 4.5 volta **400**, com a mensagem `'claude-haiku-4-5-20251001' does not support inference_geo.`; o mesmo pedido sem a opção passa. A página de residência de dados diz o mesmo do Opus 4.5 e do Sonnet 4.5: "supported on Claude 4.6 and later models" [O, testado]. O Sonnet 5.5 e o Opus 5.5 aceitam `us` junto com `effort` e com a saída estruturada [testado]. O Haiku 5.5 também, com o esforço `low`, nas sete tarefas dos evals de 28/10/2026 [testado]. Modelo anterior ao 4.6 roda no padrão do fornecedor (qualquer região) e sem o acréscimo de 10%.
  - **No código:** `aceitaGeo` em `apps/server/src/ai/modelos.ts` lê a versão no id do modelo. Com `AI_INFERENCE_GEO=us` (D-A3-13), o gateway **não chama** o modelo que não aceita a opção: a tentativa fica em `ai_usage` com o erro `fora_da_regiao`, sem custo, e a rota segue para a reserva. Assim a frase dos documentos ("Estados Unidos") continua verdadeira mesmo que alguém publique uma rota com um modelo antigo.
  - **Tamanho dos pedidos, medido nos evals de 04/10/2026 (Sonnet 5.5):** o Explicar gasta perto de 3 mil tokens de entrada e 600 de saída por explicação; o revisor do Compliance, 2 mil de entrada e quase nada de saída; a leitura de uma página, 1,4 mil e 130; a Conversa, perto de **10 mil de entrada por rodada do laço** (o prompt, as nove ferramentas e o formato da resposta), com uma rodada a mais a cada leitura: de 10 mil (sem leitura) a 32 mil (duas leituras em rodadas separadas) por resposta; o plano do Estrategista, 17 mil de entrada e 1,3 mil de saída. O cache de prompt foi ligado no gateway no mesmo dia, só no laço com ferramentas: a rodada de evals da Conversa caiu 67% (US$ 1,12 → US$ 0,36) e a do Estrategista, 49% (US$ 0,73 → US$ 0,37), com a mesma nota [testado].
  - **Tokenizer, medido no mesmo dia:** o mesmo pedido curto deu 43 tokens de entrada no Haiku 4.5 e 55 no Sonnet 5.5 e no Opus 5.5 (28% a mais); com o schema da leitura do Pesquisador, 464 contra 551 (19% a mais) [testado].
- **Dados (produtos comerciais e API):** por padrão a Anthropic **não treina** com entradas e saídas; apaga entradas e saídas em **até 30 dias**; guarda zero só por acordo próprio; conteúdo marcado como violação de política fica até 2 anos (e a nota de segurança, até 7); avaliação enviada com "gostei/não gostei" fica 5 anos e pode ser usada em treino, então **não enviar avaliação pela API** [O].
- **Custo real:** existe a API de administração de uso e custo (`usage-cost-api`) para a reconciliação mensal (A3-2) [O, não testada].
- Preços de OpenAI e Google: [pendente de pesquisa; só quando uma finalidade pedir].

### 10.1 Câmbio de referência (PTAX do Banco Central)

*Conferido em 03/10/2026 no portal de dados abertos do Banco Central e chamando o serviço.* Serve à D-A3-14: o custo de IA é medido e limitado em dólar; a tela mostra o valor aproximado em reais, com a data da cotação.

- **Conjunto de dados** **[O]** (`dadosabertos.bcb.gov.br`, "Dólar comercial (venda e compra) - cotações diárias"; autor: Banco Central do Brasil, Departamento das Reservas Internacionais; fonte: Sistema Ptax):
  - atualização **diária**; série desde 28/11/1984;
  - licença **Open Data Commons Open Database License (ODbL)**: uso livre com a fonte citada (a tela diz "PTAX de venda do Banco Central" e o dia do boletim);
  - desde 01/07/2011 a PTAX é a média aritmética das taxas de quatro consultas diárias aos dealers de câmbio.
- **Serviço** (medido em 03/10/2026): `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/`, sem credencial e sem cadastro, com dois recursos:
  - `CotacaoDolarDia(dataCotacao=@dataCotacao)` e `CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)`;
  - as datas vão entre aspas simples, no formato **`'MM-DD-AAAA'`**; `$format=json` e `$select` funcionam;
  - resposta: `{ "value": [ { "cotacaoCompra", "cotacaoVenda", "dataHoraCotacao" } ] }`; os valores são números em reais por dólar, com quatro casas (o JSON traz um zero a mais: `5.22380`), e `dataHoraCotacao` vem como `"AAAA-MM-DD HH:MM:SS.ffffff"`, no horário de Brasília;
  - **um boletim por dia útil** (o de fechamento), pouco depois das 13h de Brasília (13:03 a 13:11 nos cinco dias medidos);
  - **fim de semana e feriado não têm boletim:** a consulta devolve `"value": []`, que é resposta válida (medido no sábado 03/10/2026).
- **Medido** (venda): 28/09/2026 = 5,2132; 29/09 = 5,2204; 30/09 = 5,1809; 01/10 = 5,2079; 02/10 = 5,2238 (compra de 02/10: 5,2232).
- **Consequência para o código** (`apps/server/src/cambio/ptax.ts`, `worker/cambio.service.ts`, migration 0041):
  - endereço fixo no código (não há destino configurável), sem seguir redirecionamento, prazo de 15 s e resposta de até 64 KB;
  - a resposta é conferida antes de virar cotação (número entre 0,5 e 100; data no formato);
  - a rotina pede os últimos 10 dias, duas vezes por dia (13:40 e 18:40 de Brasília), guarda uma cotação por dia útil e não altera a que já guardou;
  - o pedido leva só o período de datas; a conta dólar → real é feita em inteiros.

### 10.2 Console da Anthropic: workspaces, chaves e limites

*Conferido em 03/10/2026 na documentação oficial (`platform.claude.com/docs/en/manage-claude/workspaces`), antes de o dono criar a chave de produção.* **[O]**

- Toda organização tem um **Default Workspace**, que não pode ser renomeado, arquivado nem apagado, e **não aceita limites**.
- **Criar:** no Console, **Settings > Workspaces** (`platform.claude.com/settings/workspaces`), **Create workspace**, nome e cor, **Create**. Só administrador da organização cria. Até 100 workspaces por organização. A troca de workspace é pelo seletor **Workspaces**, no canto superior esquerdo.
- **Limites por workspace**, em duas abas das configurações dele: **Spend limits** (teto de gasto por mês e alertas por faixa) e **Rate limits** (por faixa de modelo: pedidos por minuto, tokens de entrada, tokens de saída). Só podem ser **menores** que os da organização; sem valor, valem os da organização; os da organização valem sempre.
- **Chaves:** todo pedido roda em exatamente um workspace. Tipos: chave de workspace (legada, sem dono), chave pessoal e chave de conta de serviço; a de um workspace só sempre roda nele. A resposta da API traz o cabeçalho `anthropic-workspace-id` (`wrkspc_…`).
- **Arquivar** um workspace arquiva todas as chaves dele em segundos e **não se desfaz**.
- **Workspace "Claude Code":** criado sozinho quando alguém da organização entra no Claude Code com a conta do Console; não aceita chave criada à mão.
- **Uso e custo por workspace:** a API de uso e custo agrupa por `workspace_id` (o Default aparece como `null`).
- **Consequência para o Liame:** um workspace de produção com teto mensal próprio (com recarga automática ligada na organização, quem segura o gasto é o teto do workspace) e a chave só nele, guardada no EasyPanel (`liame-api` e `liame-worker`); outra chave, em outro workspace, para os evals locais. O teto por empresa segue sendo o do Liame (`ai_budget`, D-A3-3).

### 10.3 A chave de IA da empresa: Anthropic, Google (Gemini API) e OpenAI

*Lido em 07/12/2026 nas páginas oficiais, para a W15 do `plano-a7.md` (a chave de IA da empresa, D-A7-110 a D-A7-125). Só a documentação: nenhuma API de provedor foi chamada.* Para cada provedor: como a chave funciona, a conferência mais barata, os erros e o uso dos dados mandados pela API.

#### Anthropic **[O]**

Fontes:
- `platform.claude.com/docs/en/manage-claude/api-keys` (as chaves);
- `platform.claude.com/docs/en/api/errors` (os erros);
- `platform.claude.com/docs/en/build-with-claude/token-counting` (contar os tokens);
- `platform.claude.com/docs/en/api/models-list` (listar os modelos);
- `platform.claude.com/docs/en/api/overview` (a autenticação);
- `platform.claude.com/docs/en/build-with-claude/api-and-data-retention` e `privacy.claude.com/en/articles/7996866` (o uso e a guarda dos dados).

**A chave.**
- Há três tipos: a pessoal, a de conta de serviço e a de workspace (legada).
- O escopo é de um workspace ou da organização. A chave com escopo da organização exige o cabeçalho `anthropic-workspace-id`; sem ele, volta 400 ("This API key is not scoped to a workspace…").
- A validade é escolhida na criação: 3 horas, 1 dia, 7 dias, 30 dias, uma data ou nunca. A chave vencida dá 401.
- "Disable" se desfaz; "Delete" é permanente.
- A Admin API devolve só uma dica parcial da chave, nunca o segredo.
- A página pede: "Keep keys out of source control, client-side code, and prompts".
- O envio é pelo cabeçalho `x-api-key` (o exemplo da chave começa com `sk-ant-`). A resposta traz o cabeçalho `request-id`.

**A conferência mais barata.**
- `POST /v1/messages/count_tokens`: "Token counting is **free to use** but subject to requests per minute rate limits". Ela recebe o modelo, então prova a chave e o acesso a cada modelo da rota sem gerar nada.
- `GET /v1/models`: a página não diz o custo [NC].
- Nenhuma das duas diz se a conta tem crédito [NC]: a falta de crédito aparece no primeiro uso.

**Os erros.**

| HTTP | Tipo | Quando | Para o Liame (D-A7-114) |
| --- | --- | --- | --- |
| 400 | `invalid_request_error` | O pedido errado; também quando o uso bate no limite de gasto que a própria conta pôs na organização ou no workspace | Sem crédito, quando a mensagem é a do limite de gasto; senão, erro do pedido |
| 401 | `authentication_error` | A chave malformada, apagada, desativada ou vencida | Recusada |
| 402 | `billing_error` | Problema de cobrança ou pagamento da conta | Sem crédito |
| 403 | `permission_error` | A chave sem permissão para o recurso | Recusada |
| 429 | `rate_limit_error` | O limite de taxa; ou o teto mensal do nível da conta, com `error.details.error_code` = `enforced_spend_limit_reached`, sem `retry-after` (continua falhando até o mês virar ou o nível subir) | O de taxa espera o `retry-after`; o `enforced_spend_limit_reached` é sem crédito |
| 500 | `api_error` | Erro do lado da Anthropic | Fora do ar |
| 504 | `timeout_error` | O pedido passou do tempo | Fora do ar |
| 529 | `overloaded_error` | A API sobrecarregada | Fora do ar |

**O uso dos dados.**
- "Retained data is never used for model training without your express permission".
- Por padrão, os dados são apagados "within 30 days of receipt or generation".
- O conteúdo marcado por violar as políticas fica até 2 anos, e as notas de classificação até 7 anos.
- Certos modelos ("Covered Models") exigem a guarda de 30 dias. Uma conta com retenção zero pode não alcançar todos os modelos, e a conferência de cada modelo da rota mostra isso (D-A7-123).

#### Google, Gemini API **[O]**

Fontes:
- `aistudio.google.com/docs/api-key` (a chave);
- `aistudio.google.com/docs/troubleshooting` e `aistudio.google.com/docs/api-errors` (os erros);
- `aistudio.google.com/docs/billing` (o faturamento);
- `aistudio.google.com/docs/terms` (os termos);
- `aistudio.google.com/api-reference/models` (listar os modelos);
- `aistudio.google.com/docs/pricing` (os preços);
- `aistudio.google.com/docs/video` e `aistudio.google.com/docs/models/gemini-omni-flash` (o vídeo).

Os endereços antigos `ai.google.dev/gemini-api/...` redirecionam para esses.

**A chave.**
- "Every Gemini API key is associated with a Google Cloud project", e o faturamento é o do projeto.
- Desde 28/05/2026, a chave nova é de autorização, ligada a uma conta de serviço, e a API "rejects requests from unrestricted standard keys". A página manda restringir a chave a "Gemini API only".
- Desde 07/05/2026, a chave sem restrição e parada há muito tempo é bloqueada.
- O envio é pelo cabeçalho `x-goog-api-key`, nunca no código do navegador.

**O faturamento e os níveis.**
- A conta nova começa no nível gratuito. O pago pede uma conta de faturamento ligada ao projeto e um pré-pagamento mínimo de US$ 5. Os planos pré-pago e pós-pago valem desde 23/03/2026.
- Com o crédito pré-pago em zero, "all API keys in all projects linked to that billing account will stop working", com 402.
- O nível 1 tem um teto de US$ 250; no teto, o serviço pausa.
- Nenhuma API diz o nível nem o faturamento do projeto [NC].

**A conferência mais barata.** `GET /v1beta/models` (`models.list`): a página não diz se conta na cota nem se cobra [NC]. Ela prova a chave, não o nível nem o crédito [NC].

**Os erros.**
- A página de solução de problemas diz:
  - 400, 402 e 403 são erros do cliente, sem nova tentativa;
  - 402: os créditos pré-pagos acabaram;
  - 403 `PERMISSION_DENIED`: o projeto negado, a verificação exigida (`FREE_TIER_VERIFICATION_REQUIRED`), o nível gratuito indisponível ou o saldo em aberto;
  - a chave vazada volta 403 com "Your API key was reported as leaked. Please use another API key.";
  - 429 `RESOURCE_EXHAUSTED`: a cota ou o limite de taxa;
  - 503 `UNAVAILABLE`.
- A página de erros traz outra tabela, com códigos em minúsculas: 401 `authentication`, 402 `payment_required`, 403 `permission_denied`, 429 `rate_limit_exceeded`, `quota_exceeded` e `too_many_requests`, e 400 `failed_precondition` (o faturamento desligado).
- **As duas páginas não batem nos nomes**: o Liame decide primeiro pelo HTTP e depois pelo código, e o código que não conhece fica com a classe do HTTP.

**O uso dos dados** (os termos em vigor desde 23/03/2026).
- **Nível gratuito:** o Google usa o que é mandado para melhorar os produtos, com revisão humana. A página diz: "Do not submit sensitive, confidential, or personal information to the Unpaid Services".
- **Nível pago** (o projeto com conta de faturamento ativa): não usa para melhorar os produtos. Guarda os registros "for a limited period of time", para abuso, sem dizer quantos dias [NC]. O Grounding com a Busca guarda 30 dias.

**A imagem e o vídeo** (preços de 07/12/2026).
- **Nano Banana 2** (`gemini-3.1-flash-image`), por imagem: US$ 0,045 em 0,5K, 0,067 em 1K, 0,101 em 2K e 0,151 em 4K. Não tem nível gratuito; no pago, "Used to improve our products: No".
- **Nano Banana Pro** (`gemini-3-pro-image`), por imagem: US$ 0,134 em 1K e 2K e 0,24 em 4K. Não tem nível gratuito.
- **O Veo 3.1 Preview foi desligado em 22/10/2026** (os três ids). O substituto é o **Gemini Omni 1.2 Flash** (`gemini-omni-1.2-flash`), estável:
  - texto, imagem ou vídeo viram vídeo com som próprio, de 3 a 15 segundos, em 360p, 720p, 1080p ou 4K;
  - perto de US$ 0,07 por segundo em 720p (US$ 12 por milhão de tokens de saída), 0,023 em 360p, 0,104 em 1080p e 0,209 em 4K;
  - não tem nível gratuito; no pago, não é usado para melhorar os produtos;
  - o `gemini-omni-1.1-flash` passou ao preço da 1.2 em 03/12/2026;
  - a página não fala da marca SynthID nem de restrição a pessoas no vídeo [NC].

#### OpenAI **[O]**

Fontes:
- `developers.openai.com/api/docs/guides/error-codes` (os erros);
- `developers.openai.com/api/reference/overview` (a autenticação);
- `developers.openai.com/api/reference/resources/models/methods/list` (listar os modelos);
- `developers.openai.com/api/docs/guides/your-data` (o uso dos dados);
- `help.openai.com/en/articles/20001152-what-to-know-about-the-sora-discontinuation` (o fim do Sora).

Os endereços antigos `platform.openai.com/docs/...` redirecionam para esses.

**A chave.**
- O envio é por `Authorization: Bearer`, com os cabeçalhos opcionais `OpenAI-Organization` e `OpenAI-Project`.
- A chave fica no servidor. A resposta traz `x-request-id`.
- "Revocations of an API key take effect within a few seconds".

**A conferência mais barata.** `GET /v1/models`: a página não diz o custo [NC]. Ela prova a chave e os modelos que ela alcança, não o crédito [NC].

**Os erros.**
- 401: "Invalid Authentication", "Incorrect API key provided" e "IP not authorized".
- 403: "Country, region, or territory not supported".
- 429 de cobrança: `credit_balance_exhausted`, `organization_spend_limit_exceeded`, `project_spend_limit_exceeded`, `api_key_spend_limit_exceeded` e `organization_usage_limit_exceeded`. O código vem em `error.code`, e o `type` pode ser `insufficient_quota`.
- 429 de taxa: "Rate limit reached for requests" e `slow_down`.
- 500; 503 `server_is_overloaded`.
- **Para o Liame:** o 429 de cobrança é sem crédito; o 429 de taxa espera.

**O uso dos dados.**
- "As of March 1, 2023, data sent to the OpenAI API is not used to train or improve OpenAI models".
- Os registros para abuso ficam até 30 dias, e as imagens também.
- A retenção zero só com a aprovação da OpenAI.

**A imagem e o vídeo.**
- **A API do Sora foi descontinuada em 24/09/2026**: pela OpenAI, o Liame fica só com a imagem.
- A imagem (gpt-image-2.5, com as variantes `gpt-image-2.5-sunburst` e `gpt-image-2.5-flare`) está na §17.4, lida em 04 e 05/10/2026. **Reconferidos em 11/12/2026, na releitura da W15d (abaixo): o modelo de hoje é o `gpt-image-2.6`.**

#### Brasil: quem é quem quando a empresa escolhe o provedor

- **LGPD** (`planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm`), **[O]**:
  - art. 5º, VI e VII: o controlador, "a quem competem as decisões referentes ao tratamento", e o operador, que "realiza o tratamento de dados pessoais em nome do controlador";
  - art. 33, I e II: a transferência internacional, para país com proteção adequada ou com as garantias, entre elas as "cláusulas-padrão contratuais";
  - art. 37: o registro das operações, pelo controlador e pelo operador;
  - art. 39: "O operador deverá realizar o tratamento segundo as instruções fornecidas pelo controlador, que verificará a observância das próprias instruções e das normas sobre a matéria";
  - art. 46: as medidas de segurança.
- **Guia orientativo da ANPD sobre os agentes de tratamento**, segunda versão (`gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/Segunda_Versao_do_Guia_de_Agentes_de_Tratamento_retificada.pdf`), **[S]** (não confirmei se é a versão vigente, e o guia não obriga):
  - o suboperador é "contratado pelo operador para auxiliá-lo";
  - "A relação direta do suboperador é com o operador e não com o controlador".
- **Leitura para o Liame (interpretação, a revisar pelo advogado):** o provedor que a empresa contrata com a própria conta não é contratado pelo Liame. Por isso não entra como suboperador do Liame: a empresa (controladora) instrui o Liame (operador) a mandar os dados a ele (art. 39), e a transferência internacional fica no contrato dela (art. 33). É a D-A7-121.

#### O que ficou [NC]

- Se `GET /v1/models` (Anthropic e OpenAI) e `models.list` (Google) custam ou contam na cota.
- O saldo ou o crédito por API, nos três.
- O nível (gratuito ou pago) do projeto no Google, por API.
- Quantos dias o Google guarda os registros no nível pago. (Respondido em 11/12/2026: 55 dias no monitoramento de abuso; os registros do desenvolvedor, de 7 a 55 dias. Ver a releitura da W15d.)
- A SynthID e a restrição a pessoas no vídeo do Gemini Omni. (Em 11/12/2026: a restrição a pessoas no Espaço Econômico Europeu, na Suíça e no Reino Unido está na página; a SynthID no vídeo, só no resumo.)
- O preço de hoje da imagem da OpenAI. (Em 11/12/2026: a página dá o preço por milhão de tokens do `gpt-image-2.6`, não por imagem.)

#### Consequências para o Liame (W15)

- **A conferência:**
  - na Anthropic, `count_tokens` em cada modelo da rota, grátis;
  - no Google e na OpenAI, listar os modelos;
  - nenhuma prova o crédito, e a tela diz isso (D-A7-118).
- **A falha se classifica pelo HTTP e depois pelo código.** O limite de gasto (o `enforced_spend_limit_reached` e o 400 do limite da conta na Anthropic; o `*_spend_limit_exceeded` e o `credit_balance_exhausted` na OpenAI; o 402 no Google) é sem crédito, nunca limite de taxa (D-A7-114).
- **A gaveta orienta a criar a chave do jeito que funciona:**
  - na Anthropic, com escopo de um workspace e, de preferência, sem validade (a vencida vira "recusada");
  - no Google, restrita à Gemini API e num projeto com faturamento (D-A7-122).
- **Para criar do zero:**
  - o vídeo só pelo Gemini Omni 1.2 Flash, no Google;
  - a imagem pelo Nano Banana 2 ou Pro, ou pela OpenAI;
  - a OpenAI não tem mais vídeo pela API.
- **Nenhum dos três treina com os dados mandados pela API paga**, pelo que as páginas dizem. O nível gratuito do Google treina, e fica de fora.

#### A releitura para a W15d: a imagem e o vídeo (11/12/2026) **[O]**

*Relido em 11/12/2026 nas páginas oficiais, antes do código da W15d (criar do zero a imagem e o vídeo do item sem produto, pela chave da empresa). Só a documentação: nenhuma API foi chamada.*

Fontes:
- Google: `aistudio.google.com/api-reference/interactions-api` (a Interactions API), `aistudio.google.com/docs/image-generation`, `aistudio.google.com/docs/models/gemini-nano-banana-3`, `aistudio.google.com/docs/omni`, `aistudio.google.com/docs/video`, `aistudio.google.com/docs/models/gemini-omni-flash`, `aistudio.google.com/docs/pricing`, `aistudio.google.com/docs/changelog`, `aistudio.google.com/docs/deprecations`, `aistudio.google.com/docs/api-errors`, `aistudio.google.com/docs/troubleshooting`, `aistudio.google.com/docs/logs-policy`, `aistudio.google.com/docs/usage-policies` e `aistudio.google.com/docs/terms`;
- OpenAI: `developers.openai.com/api/reference/resources/images`, `developers.openai.com/api/docs/guides/image-generation`, `developers.openai.com/api/docs/models` (e a página do `gpt-image-2.6`), `developers.openai.com/api/docs/pricing`, `developers.openai.com/api/docs/guides/your-data`, `developers.openai.com/api/docs/guides/error-codes`, `developers.openai.com/api/docs/guides/content-provenance`, `developers.openai.com/api/docs/guides/safety-best-practices`, `developers.openai.com/api/docs/guides/rate-limits`, `developers.openai.com/api/docs/guides/video-generation` e `developers.openai.com/api/docs/deprecations`.

**Google, a imagem e o vídeo pela Interactions API.**
- O pedido é `POST /v1beta/interactions`, com a chave no cabeçalho `x-goog-api-key`. A resposta traz `status`, os passos (`steps`), os erros (`errors`) e o uso (`usage`: a entrada, a saída por modalidade e o raciocínio). A mídia volta em base64 dentro da resposta.
- O `store` é verdadeiro por padrão (a visão geral). Os registros do desenvolvedor ligam por padrão nas chamadas da Interactions API e ficam 7, 14, 28 ou 55 dias ("Retention can be set to 7, 14, 28 or 55 days", `logs-policy`). O monitoramento de abuso guarda 55 dias (as políticas de uso). **O Liame manda `store: false`.** Isso responde ao [NC] "quantos dias o Google guarda os registros no nível pago".
- Os erros vêm em `error.code`, em minúsculas com sublinhado: `invalid_request`, `failed_precondition`, `parameter_unknown`, `authentication`, `payment_required`, `permission_denied`, `not_found`, `model_not_found`, `rate_limit_exceeded`, `quota_exceeded`, `too_many_requests`, `api_error`, `service_unavailable` e `deadline_exceeded`. O Liame classifica como na W15 (D-A7-114): primeiro o HTTP, depois o código.
- O bloqueio de conteúdo da imagem tem os códigos `IMAGE_SAFETY`, `IMAGE_PROHIBITED_CONTENT`, `IMAGE_RECITATION`, `IMAGE_OTHER` e `NO_IMAGE`. Onde eles aparecem na resposta (o HTTP, o `failed` ou a lista de erros), a página não diz [NC]. O Liame procura nos erros e no motivo de parada dos passos, e o bloqueio é definitivo: o mesmo pedido seria barrado de novo.
- O cabeçalho `Api-Revision` aparece nos exemplos (`2026-05-20`); para que serve e se é obrigatório, a página não diz [NC].
- **Nano Banana 3** (`gemini-nano-banana-3`): estável desde 08/12/2026 (o changelog). Entrada de texto a US$ 1,50 por milhão de tokens; saída de texto e raciocínio a US$ 7,50 ("text and thinking"); imagem a US$ 30. A imagem de 1K são 1.120 tokens (US$ 0,0336) e a de 2K, 1.680 (US$ 0,0504). O raciocínio é cobrado e não se desliga; os níveis são `minimal`, `medium` e `high`. A lista de proporções traz o 1:1; o 4:5 não aparece, e o 9:16 não aparece por inteiro [NC: a rodada paga confere]. Toda imagem leva a SynthID.
- **Nano Banana 2** (`gemini-3.1-flash-image`): obsoleto desde 06/10/2026, com o Nano Banana 3 como substituto (o changelog). Por isso a W15d usa o 3, não o 2 que o plano citava.
- **Nano Banana Pro** (`gemini-3-pro-image`), só para comparar no eval: US$ 0,134 por imagem em 1K e 2K.
- **Gemini Omni 1.2 Flash** (`gemini-omni-1.2-flash`): estável desde 05/11/2026; o `gemini-omni-1.1-flash` vai para a 1.2 desde 10/12/2026. Entrada a US$ 1,50 por milhão; saída de texto a US$ 9 e de vídeo a US$ 12 ("including thinking tokens"; qual das duas vale para o raciocínio, a página não diz [NC], e o Liame conta pela de texto). Em 720p, 5.792 tokens por segundo: perto de US$ 0,07 por segundo. Sem lote. O vídeo volta dentro da resposta até 4 MB; a entrega por endereço pede `store: true` e fica de fora [NC: a rodada paga confere que 8 s em 720p cabem]. Menores e pessoas reconhecíveis não podem ser enviados nem editados no Espaço Econômico Europeu, na Suíça e no Reino Unido. A SynthID no vídeo aparece só no resumo da página [NC].

**OpenAI, a imagem.**
- O pedido é `POST /v1/images/generations` (`Authorization: Bearer`), com `n`, `size`, `quality` e `output_format`; a imagem volta em `data[0].b64_json`, com o uso.
- Os modelos: o `gpt-image-2.6-sunburst` e o `gpt-image-2.6-flare` são os mais novos, recomendados para integração nova; o 2.5 continua; o `gpt-image-2` sai em 10/02/2027.
- **`gpt-image-2.6`** (a variante `gpt-image-2.6-sunburst`): `quality` de `low` a `max`, `output_format` `png`, `webp` ou `jpeg`; o tamanho em múltiplos de 16, entre 655.360 e 8.294.400 pixels (o Story de 1K em 576 × 1024 fica abaixo do mínimo; o Liame pede 720 × 1280). Entrada de texto a US$ 5 por milhão de tokens e saída de imagem a US$ 30. **A página não dá o preço por imagem nem os tokens de uma imagem do 2.6** [NC]: a tabela por imagem é só do GPT-Image-2 (US$ 0,006 a 0,211, conforme a qualidade e o tamanho). A estimativa do Liame usa o teto da rota.
- A moderação recusa com `error.code` = `moderation_blocked` (`error.type` `image_generation_user_error`, com `moderation_details`), pela referência da imagem; o HTTP não está escrito (400, pelo exemplo) [NC], e a página dos erros não a cita. O Liame a trata como bloqueio definitivo, como o Google.
- A C2PA na imagem: o guia da imagem não diz; a página de proveniência não ficou conferida nesta leitura [NC].
- **O uso dos dados** (`your-data`, a linha de `/v1/images/generations`): "Data used for training: No"; monitoramento de abuso por 30 dias; nenhum estado da aplicação guardado; aceita a retenção zero (ZDR), com a aprovação da OpenAI.
- **O vídeo pela OpenAI não existe mais:** a API do Sora acabou em 24/09/2026 (confirmado de novo).

**Consequências para a W15d.**
- A imagem pelo Nano Banana 3 (a rota) ou pela OpenAI (a outra opção); o vídeo só pelo Omni 1.2 Flash, em 720p, de 4, 6 ou 8 segundos.
- O custo sai do uso que o provedor devolve, pela tarifa de `ai_model_price` (migration 0202); sem o uso, a estimativa, marcada. O raciocínio que a estimativa reserva é um número do Liame [NC] até a rodada paga medir.
- A mídia criada leva o selo "Criado com IA" e sai com `is_ai_generated=true` no Instagram (L3), além da SynthID do Google.

---

## 11. Ecossistema DMS

*Verificado no código em 24/09/2026 (a `origin/main` é a fonte da verdade no Regem); RegemCast atualizado em 02/10/2026.*

- **Só o RegemCast tem servidor MCP** (desde 02/10/2026, decisão do dono; emendas da ADR-008 e da ADR-019).
- **Regem:**
  - tem clientes (com `opt_out_marketing`; `consentimento_lgpd` é boolean **sem prova**), pedidos (`pedido_externo`), cupons, fidelidade, cashback, produtos (**preço de custo, promo, destaque**), funil do cardápio (`cardapio_evento`), `dia_especial`;
  - **não tem** UTM/pixel, data de nascimento, evento de saída genérico, telefone único em E.164 (grava com e sem o 55);
  - segmento desconhecido dispara para a base inteira.
  - O **token de integração por loja** (mig 192, `LojaTokenGuard`, `X-Loja-Token`) **não está no git**: só a declaração no `schema.ts`.
  - As tabelas `api_client` e `webhook_subscription` (mig 002) estão sem uso.
  - **a credencial do Padrão DMS na API de integração, desde 20/10/2026** [O] *(conferido no código do Regem, PRs #690, #693 e #697: `integracao-token.guard.ts`, `ligacao.regras.ts`, `dms-id.controller.ts`, `ligacao-integracao.service.ts`, `problema.ts`; e no ar: os metadados respondem 404 com a via desligada)*: ao lado do `rgm_it_`, o token do DMS ID (recurso `https://api.dmsregem.com/api/v1/integracao`, o `aud`) com o segredo da ligação no `DMS-Ligacao` (`dms_lg_regem_…`, com dígitos de conferência); o `rgm_it_` no `Authorization` decide sozinho, com ou sem a outra via; vale a menor das duas permissões; o aplicativo tem de ser o que a distribuição cadastrou para o cliente (`DMS_ID_APLICATIVOS`). Recusas em problem+json com `type` = `https://api.dmsregem.com/problemas/<tipo>`: `token-invalido` **também para o `rgm_it_` recusado** (diferente do RegemCast, que responde `{ mensagem }`), `ligacao-invalida` (a mesma para todo motivo, também a do aplicativo fora da lista e a do token revogado), `escopo-insuficiente` (403, com todas as que faltam; o token sem nenhuma permissão do Regem recebe as 15), `limite-de-chamadas` (429, 60 por minuto por acesso, contado no banco desde o #697: o `rgm_it_` e a ligação somam), `integracao-parada` (503, `Retry-After` 60). A troca automática `POST /api/v1/integracao/dms-id/ligacao` (`{ token_integracao }` → `{ ligacao, prefixo, loja_id, permissoes, segredo_em }`; a ligação tem o id do token; repetir gira o segredo; a primeira avisa os presidentes por e-mail; 60 por minuto por IP). A `/loja` pela ligação devolve as permissões que valem na chamada. Os metadados do recurso (RFC 9728) em `/.well-known/oauth-protected-resource/api/v1/integracao`. **Nasce desligada** (`DMS_ID_LIGADO`): desligada, as duas rotas novas respondem 404 e a chamada sem `rgm_it_` recebe `token-invalido`. Usado na parte B da F3 do Liame.
  - **o que o DMS ID (Logto) responde ao pedido de token para um recurso que ele ainda não conhece** [O] *(observado no ar em 21/10/2026, às 03h39, na primeira rodada da comparação, antes de o recurso do Regem ser cadastrado; era [NC])*: **recusa**, com 400 `invalid_target` — não emite token sem permissão. O Liame trata a recusa como "ainda não pronto" (a comparação volta no dia seguinte), o mesmo caminho que o teste já usava.
  - **o cardápio online do Regem põe no carrinho o cupom do link (`?cupom=CODIGO`)** [O] *(conferido no código do Regem em 01/12/2026, na `origin/main`: `frontend/src/components/loja/cardapio/use-cardapio.ts`, "O CUPOM DO LINK", do "Peça agora" do presente de aniversário, Onda 3)*: com o parâmetro no endereço do cardápio, o código vai para o carrinho, com o aviso "Seu cupom X já está no carrinho", e o cliente pode tirá-lo; a validade e o mínimo do cupom são conferidos no fechamento, como os de qualquer cupom. É por ele que o cupom exclusivo da campanha do destaque (PC9, parte 3; D-PC-61) chega a quem clica no anúncio do post, que leva a legenda como está. **Não está no contrato de cupons** (`docs/integracoes/cupons.md`): é comportamento do cardápio do Regem, e vale só para a loja que recebe os pedidos online por ele.
  - **a autorização por clique do Regem, desde 21/10/2026** [O] *(conferido no código do Regem, PRs #706 e #708: `autorizacao-clique.service.ts`, `autorizacao-clique.regras.ts`, `autorizacao-loja.controller.ts`; e no ar: o pedido responde 404 com a chave desligada)*: o contrato da B1 do RegemCast. O pedido empurrado (RFC 9126) `POST /api/v1/integracao/autorizacao/pedido`, com o token do DMS ID e `response_type=code`, `client_id` (opcional; o do token), `redirect_uri` (um dos cadastrados na distribuição do Regem), `scope`, `state` (16 a 200 visíveis), `code_challenge` S256 e a conta que pede (`conta_nome`, `conta_cnpj` opcional, `conta_email`, `conta_marca` opcional) → 201 `{ request_uri: "urn:ietf:params:oauth:request_uri:rgm_…", expires_in: 600 }` (uma vez). A página `https://app.dmsregem.com/integracoes/autorizar?client_id&request_uri`: só o presidente autoriza, com a senha do Regem (nunca o PIN; 5 erradas em 15 minutos travam 15 minutos); ele marca as lojas (com mais de uma, nenhuma vem marcada) e as opcionais (nascem desligadas, o custo também); a conta de outra empresa — pela raiz do CNPJ, os 8 primeiros números; sem CNPJ conta como outra — pede a confirmação. A volta leva `code`, `state` e `iss` (a origem da API do Regem, RFC 9207), ou `error=access_denied`. A troca `POST /api/v1/integracao/autorizacao/token` **com o token do DMS ID** (sem ele, é a troca de 01/10): `grant_type=authorization_code`, `code`, `code_verifier`, `redirect_uri` → `{ lojas: [{ loja_id, loja_nome, empresa_nome, fuso, moeda, escopos, cardapio_url, ligacao, prefixo, permissoes, segredo_em }] }`: **uma ligação por loja e nenhum `rgm_it_`** (por dentro, o segredo do token da loja é descartado). O código é gasto antes das conferências, e o código usado de novo desliga o que ele criou. Na mesma transação, o acesso ativo da loja com o aplicativo — o `rgm_it_` do console, o da página de 01/10, a ligação da troca automática ou um clique anterior — é **revogado**, e o novo soma o que ele liberava. Recusas em problem+json: `cliente-invalido` (401, aplicativo sem o clique), `parametro-invalido` (400), `autorizacao-invalida` (400, código inválido, vencido ou usado; também o PKCE e o endereço diferentes), `integracao-parada` (503). **Nasce desligada** (`AUTORIZACAO_POR_CLIQUE`): desligada, o pedido responde 404.
- **RegemCast:**
  - guard global fail-closed; RLS desde o dia 1 (`app.conta_id`, role sem `bypassrls`): **molde do Liame**;
  - **porta MCP desde 02/10/2026** [O]: `POST https://castapi.dmsregem.com/api/v1/mcp`, token de integração por conta (`rct_it_…`, hash sha-256, escopos, classe `dms` ou `externo`, revogável, 120 chamadas por minuto); ferramentas de leitura (conta, campanhas com custo na Meta, públicos, modelos, orçamento), conversas abertas por anúncio (com o telefone, sem conteúdo; só guardadas com aplicativo conectado, por 180 dias), rascunho de modelo e de campanha (`chaveIdempotencia` obrigatória) e disparo em dois passos só para produto da DMS; autor `integracao` na auditoria (`integracao_situacao` com o id e o fuso da conta, e `integracao_revogar` para o próprio token se desligar; repo `regemcast`, `docs/mcp.md`, PRs #110 a #116);
  - **a credencial do Padrão DMS na mesma porta, desde 16/10/2026** [O] *(conferido no código do RegemCast, PR #118, e no ar pela resposta da porta)*: ao lado do `rct_it_`, o token do DMS ID (assinatura ES384 ou RS256, emissor, destino = o endereço da porta, validade) com o segredo da ligação no cabeçalho `DMS-Ligacao`; vale a menor das duas permissões; recusas em `application/problem+json` (`token-invalido`, `ligacao-invalida`, `escopo-insuficiente`, `conta-bloqueada`, `limite-de-chamadas`), com `WWW-Authenticate` e `resource_metadata`; os metadados do recurso (RFC 9728) em `/.well-known/oauth-protected-resource/api/v1/mcp`; a troca automática `POST /api/v1/dms-id/ligacao` (o `rct_it_` vira a ligação, com o mesmo id, a conta e as permissões; repetir gira o segredo); revogar o token revoga a ligação. **Nasce desligada** (`DMS_ID_LIGADO`): desligada, a porta só aceita o `rct_it_` e as rotas novas respondem 404;
  - **a autorização por clique, desde 20/10/2026** [O] *(conferido no código do RegemCast, PRs #123 e #124, e no ar: as rotas do aplicativo respondem 404 com a chave desligada)*: o pedido empurrado (RFC 9126) `POST /api/v1/integracao/autorizacao/pedido`, com o token do DMS ID e `response_type`, `client_id`, `redirect_uri` (comparado por inteiro com o catálogo do RegemCast), `scope` (só o catálogo do aplicativo, sem permissão de gravar), `state`, `code_challenge` S256 e a conta que pede (`conta_nome`, `conta_cnpj`, `conta_email`, `conta_marca`; CNPJ diferente ou ausente pede a confirmação explícita do dono), em JSON ou formulário → `{ request_uri: "urn:ietf:params:oauth:request_uri:rct_…", expires_in: 600 }` (10 minutos, uma vez); a página `https://cast.dmsregem.com/integracoes/autorizar?client_id&request_uri` (o dono confere e confirma com a senha; 5 senhas erradas em 15 minutos travam 15 minutos); a volta com `code` (`rct_ac_…`, 10 minutos), `state` e `iss` = a origem da API do RegemCast (RFC 9207), ou `error=access_denied`; a troca `POST /api/v1/integracao/autorizacao/token` (`grant_type=authorization_code`, `code`, `code_verifier`, `redirect_uri`, `client_id`) → o segredo da ligação no formato da troca automática; o código é gasto antes das conferências, e código usado de novo derruba a ligação que criou; uma ligação ativa por conta e aplicativo, e a que veio de um token é substituída por uma nova no clique. Recusas em problem+json (`token-invalido`, `cliente-invalido`, `parametro-invalido`, `autorizacao-invalida`, `conta-bloqueada`, `integracao-parada`). **Nasce desligada** (`AUTORIZACAO_POR_CLIQUE`): desligada, as rotas do aplicativo respondem 404;
  - **as recusas de cada via e a revogação pela ligação** [O] *(conferido no código do RegemCast em 20/10/2026: `integracao.guard.ts`, `integracao.service.ts` e `common/erro.filter.ts`)*: o `rct_it_` recusado volta **401 com `{ mensagem }`** e `WWW-Authenticate: Bearer error="invalid_token"`, pelo filtro geral, **sem o nome do problema** (o `token-invalido` do guard é só a anotação da chamada para o hub); pela via do DMS ID, as recusas vêm em problem+json com o nome (`token-invalido` para o token do DMS ID, `ligacao-invalida` para a ligação ausente, revogada, que não bate o resumo ou de outro aplicativo, `conta-bloqueada` para a conta suspensa ou cancelada). A via do DMS ID autentica com o **id da ligação**, e `integracao_revogar` desliga o token e a ligação com esse id: chamada pela ligação do clique, desliga a ligação (o aplicativo segue valendo para as outras contas);
  - **sem webhook de saída**; desde 01/10/2026 o envio monta cabeçalho de mídia, botões, LTO e carrossel (#96);
  - worker `@Interval(5000)` + `FOR UPDATE SKIP LOCKED`; BullMQ declarado e não usado;
  - importação de até 5.000 contatos por lote com `consentimento: true`; até 500 destinatários diretos por campanha;
  - reconcilia status por `wamid`; opt-out automático por botão ou texto.
- **DMS Graph: criar imagem e vídeo pela porta, para a W15g do `plano-a7.md`** [O] *(lido no código do DMS Graph em 11/12/2026, `C:\dms-graph`, `origin/main` em `2b83728`, "feat(video): criar_video pelo Gemini Omni e o GoGeM no clique (contrato 1.9.0, 0.14.0) (#18)"; os arquivos `ferramenta-imagem.mjs`, `ferramenta-criar-video.mjs`, `ferramenta-capacidades.mjs`, `gemini.mjs`, `clique-regras.mjs`, `clique.mjs` e `permissoes.mjs`; nenhuma chamada ao Graph)*:
  - **`criar_imagem`:** a descrição tem até 4.000 letras; as proporções são 1:1, 16:9 e 9:16 (sem o 4:5); os tamanhos são 1K e 2K, e cada imagem conta 1 na franquia de imagem, **a mesma do `editar_imagem`** (as duas ferramentas moram no mesmo arquivo e reservam o recurso `imagem`). A imagem volta na hora, em base64 (`imagemBase64`), com prazo de 60 segundos. A mesma chave de repetição (`chaveIdempotencia`) devolve o resultado guardado por 24 horas. A imagem leva a SynthID do Google. A resposta não diz o modelo;
  - **as recusas da imagem:** `limite-de-chamadas` com `limite: 'franquia_imagem'`: com o total zero, "Esta empresa ainda não tem franquia de imagem liberada. Fale com a DMS."; acabou, "A franquia de imagem deste mês acabou (X de Y). Ela volta em DATA.". As outras: `imagens_simultaneas`, `regra-invalida` (o Google recusou), `imagem_limite`, `imagem_prazo`, `imagem_modelo` e `imagem_erro`, todas com "A franquia não foi gasta";
  - **`criar_video`** (contrato 1.9.0): pelo Gemini Omni, em 720p e sem som; de 3 a 15 segundos (padrão 6); 9:16 ou 16:9 (padrão 9:16, sem o 1:1); a descrição tem até 2.000 letras; a imagem de partida é opcional (JPG, PNG ou WebP, até 5 MB). A franquia de vídeo (`video_ia`) conta em **segundos** e é zero até a DMS liberar. O pedido devolve o número da tarefa na hora; o resultado sai pelo `consultar_criacao` (olhar a cada 15 segundos), com um link do MP4 que vence em 24 horas, até 16 MB. Um vídeo por vez em cada empresa. O ffmpeg do Graph tira o som e os metadados;
  - **as recusas do vídeo** (`limite: 'franquia_video'`): com o total zero, "Esta empresa ainda não tem franquia de vídeo liberada. Fale com a DMS."; acabou, "Os segundos de vídeo deste mês acabaram (X de Y). Eles voltam em DATA."; não cabe, "Este vídeo tem N segundos e restam R neste mês (…). Peça um vídeo mais curto, ou espere DATA.". As outras: `um_video_por_conta` ("Esta empresa já tem um vídeo sendo criado…"), `videos_ia_simultaneos`, `espaco_de_videos` e `integracao-parada` (o servidor sem o recurso de vídeo). Os erros da tarefa (`video_sem_resultado`, `video_limite`, `video_prazo`, `video_modelo`, `video_grande`, `video_erro`, `franquia`, `em_uso`, `chave`) não gastam a franquia: os segundos voltam;
  - **`capacidades`** (contrato 1.3.0): só lê, não gasta. Devolve as permissões (concedida, disponível, paga), os limites de cada ferramenta e as franquias do mês de imagem e de vídeo (em segundos);
  - **`ajustar_video`**, sem IA e sem franquia (permissão `videos.ajustar`): a operação `logotipo` põe uma imagem na posição `base-direita` (o padrão), com `larguraPercentual` de 5 a 40 (padrão 18); a operação `texto` põe até 80 letras. O cadastro do Liame no clique não tem `videos.ajustar`;
  - **os modelos** (`gemini.mjs`): a imagem pela porta usa `GRAPH_IMAGEM_MODELO`, padrão `gemini-nano-banana-2.1` (Interactions API, `Api-Revision` 2026-05-20), e **não** o Nano Banana 3 da W15d; o vídeo usa `GRAPH_VIDEO_MODELO`, padrão `gemini-omni-1.2-flash`, o mesmo da W15d, mas com `store: true` e `delivery: 'uri'` (o Liame manda `store: false`; o Google guarda a interação até 55 dias, §10.3). A tela "Criar" do próprio Graph usa o `gemini-3.1-flash-image`. O valor das variáveis em produção é [NC];
  - **o clique, o cadastro do Liame** (`clique-regras.mjs`): necessária, `imagens.editar`; opcionais, `imagens.criar`, `arquivos.analisar`, `videos.editar` e `videos.criar`. Os motivos: "Para criar a imagem de uma publicação a partir de uma descrição." e "Para criar um vídeo curto da publicação a partir de uma descrição.". Ao desligar: "O Liame para de mandar fotos e vídeos ao Graph na hora. O que já foi feito não muda.". Os nomes das permissões (`permissoes.mjs`): `imagens.criar`, "Criar imagens" (paga: imagem); `videos.criar`, "Criar vídeos" ("Criar vídeos curtos, de 3 a 15 segundos, a partir de uma descrição e, se quiser, de uma imagem."; paga: vídeo);
  - **o "pedir mais"** (`modo: 'mais'`, `clique.mjs`): o produto pede o conjunto inteiro, e a mesma ligação fica com o conjunto novo e um segredo novo. O pedido recusa a permissão que o aplicativo não tem no DMS ID (`ErroPermissaoFaltando`): o aplicativo do Liame no DMS ID precisa de `imagens.criar` e `videos.criar` no recurso do Graph. O Regem já faz assim (`graph-imagem.service.ts`: `concedida('imagens.criar')` e o pedido de `['imagens.criar']`);
  - **o Liame hoje** (lido no código em 11/12/2026): chama só `editar_imagem` e `capacidades`, e pede ao DMS ID só `imagens.editar` (`PERMISSOES_DO_LIAME`, `apps/server/src/dms-graph/dms-graph.regras.ts`). Nenhuma chamada a `criar_imagem`: o que o `plano-a7.md` dizia sobre a imagem sem produto já ir pelo Graph estava errado (a correção está na W15g);
  - **o aviso do Hub** de 10/12/2026 (`docs/mudancas-nos-produtos.md`) diz que o Regem, o Liame e o RegemCast não usam as ferramentas de vídeo.
- **GoGeM:** o **Open Delivery** (OAuth `client_credentials`, escopos, eventos com ack) é o melhor molde de autenticação de serviço da casa. O pedido do totem não tem telefone.
- **RegeMBoard:** sem API de serviço. **Orzuni:** guard não confere escopos; tenant fixo. **Farol:** sem API. **MuralJob:** sem API key.
- **Decisão de 09/09/2026:** clientes de iFood e 99 **não** entram em marketing.
- **Infra padrão:**
  - Hostinger + EasyPanel (Docker), Cloudflare (DNS/WAF), Supabase, OSRM do Sudeste self-hosted;
  - **Meta Tech Provider** com 2 apps de WhatsApp; portfólio verificado da SISTER TECNOLOGIA.

---

## 12. Histórico e fontes

| Data | Atualização |
| --- | --- |
| 20/12/2026 | §6.5 (nova): **sorteio, "grátis se atrasar" e brinde por avaliação**, para a trava do texto que vai a público (AG3 do plano de agentes da DMS). Lidas no Planalto a Lei 5.768/1971 (arts. 1º, 3º e 12) e a Lei 12.436/2011 (arts. 1º e 2º); as perguntas frequentes da Secretaria de Prêmios e Apostas; e, no Google, a política das avaliações e as restrições do Perfil da Empresa. Ficam [NC]: o texto literal sobre o número do certificado no material, a dispensa por valor e o cupom por atraso. Não é parecer jurídico. |
| 17/12/2026 | §9 e §15.1: **o Node 24.24.0, pela versão de segurança do Node de 07/12/2026** (nodejs.org/dist/index.json). As versões de segurança são a 22.24.0, a 24.24.0 e a 26.15.0, e incluem as de 10/11/2026. Mudaram o `.nvmrc`, o `engines` e as três imagens (`node:24.24.0-bookworm-slim`, índice `sha256:115c0283…27b8`, enviada em 09/12/2026). Os jobs `build e testes` e `imagem` do CI continuam conferindo a versão (AG0, A24) |
| 16/12/2026 | §9: **aviso novo de dependência, acusado pelo osv-scanner do CI** no PR #678, que não mexia no lockfile (osv.dev): `semver` 7.5.3 e 7.8.5 (GHSA-rfgr-cjwv-66j6, média, 6,2; corrigido na 7.8.6), publicado depois do último CI verde da `main` (15/12). A 7.5.3 é fixada pelo `@remotion/studio` 4.0.539; a 7.8.5 vem do `sharp` e do `css-loader`. O `semver` entra nos `overrides` em 7.8.6 (02/11/2026, ISC, sem dependências nem script de instalação; só há a linha 7 na árvore, e o `lru-cache` 6 e o `yallist` 4, que só a 7.5.3 pedia, saem do lockfile). Num PR só, antes dos outros, sem exceção no scanner [O] |
| 11/12/2026 | §11, §20.3, §20.6 (D) e §20.7: **criar pelo DMS Graph e o símbolo de IA, para a W15g do `plano-a7.md`** (D-A7-126 a D-A7-141; o protótipo P54). Lido no código do DMS Graph (`origin/main` em `2b83728`, contrato 1.9.0): o `criar_imagem`, o `criar_video` com o `consultar_criacao`, o `capacidades`, o `ajustar_video`, os modelos (`gemini-nano-banana-2.1` na imagem, `gemini-omni-1.2-flash` com `store: true` no vídeo), o cadastro do Liame no clique e o "pedir mais", [O]; e no do Liame, que nunca chamou o `criar_imagem` (a correção do plano). Lidos na Meta: o texto da marca d'água no "Instagram Ranking Explained" (31/05/2023), as diretrizes de conteúdo original e a área segura da página de anúncios do Reels (14% do topo, 35% da base, 6% dos lados), [O]; no TikTok, as regras de compartilhamento para desenvolvedores (30/11/2026), que proíbem a marca d'água, [O]; e os 29 filtros do ffmpeg do Remotion, sem `overlay`, [O]. Ficaram [NC]: o modelo do Graph em produção, a ficha do Reels no Transparency Center (404), as diretrizes de recomendação, a área segura do Story e do feed, os botões da direita do Reels, se um símbolo pequeno conta como marca d'água e a regra dos anúncios com mídia criada |
| 07/12/2026 | §6.4 (nova): **o anúncio de bebida alcoólica, para a X10 do `plano-a4.md`** (D-A4-49 a D-A4-59; a pendência final 3 do roteiro). Lidos no Planalto: a Lei 9.294/1996 (o corte de 13 °GL, a propaganda e a multa a quem divulga a peça), o Decreto 2.018/1996, a Lei 11.705/2008 e o Decreto 6.117/2007 (meio grau), o Decreto 12.709/2025 (alcoólica a partir de 0,5%), o ECA (arts. 79, 81 e 243), o CDC (arts. 36 a 38) e o ECA Digital (arts. 6º, 9º e 22). No CONAR, na página do código em HTML, os Anexos "A", "P" e "T" e as Resoluções 01, 02 e 03 de 2008: as frases da cláusula, a cláusula na internet sem tamanho fixo, bar e restaurante dentro da regra, a cerveja sem álcool e a interpretação mais restritiva. Também lidas as políticas de álcool da Meta, do WhatsApp (o Brasil permitido, nunca para menores de 18) e do Google Ads, as proteções do Google para menores e a exclusão de idade na Performance Max, [O]. Ficam [NC]: as leis estaduais e municipais, o Guia de influenciadores do CONAR (só em PDF), os Padrões da Comunidade da Meta e a idade da conta do Instagram (páginas montadas por script), o raio como "país" na Meta, o corte do texto em cada posicionamento, o tamanho da cláusula na internet, a "oferta exagerada de unidades", o prato com a bebida no nome e a marca de terceiro no texto. Tira da §6.2 o item da legislação de bebida. Não é parecer jurídico. |
| 07/12/2026 | §10.3 (nova): **a chave de IA da empresa, para a W15 do `plano-a7.md`** (D-A7-110 a D-A7-125). Lidas as páginas oficiais da Anthropic (chaves, erros, contagem de tokens, lista de modelos, guarda dos dados), da Gemini API do Google (chave, erros, faturamento, termos, preços, vídeo) e da OpenAI (erros, autenticação, lista de modelos, uso dos dados, o fim do Sora), [O]. Também a LGPD (arts. 5º, 33, 37, 39 e 46), [O], e o guia da ANPD sobre os agentes de tratamento, [S]. Os achados: contar tokens na Anthropic é grátis; desde 28/05/2026 o Google recusa a chave sem restrição; o crédito pré-pago zerado para todas as chaves da conta de faturamento no Google; o Veo 3.1 Preview saiu em 22/10/2026, e o substituto é o Gemini Omni 1.2 Flash; a API do Sora acabou em 24/09/2026. Ficaram [NC]: o custo de listar os modelos, o saldo e o nível por API, os dias de guarda no nível pago do Google e o preço de hoje da imagem da OpenAI |
| 07/12/2026 | §2.2: **o post no Perfil da Empresa no Google reconferido para a Z5** (o terceiro canal do post; `plano-a6.md` D-A6-156 a D-A6-163): o guia `developers.google.com/my-business/content/posts-data` e a referência v4 de `accounts.locations.localPosts` (criar, listar e apagar) e do `MediaItem`, lidos no mesmo dia, [O]. O corpo do post (`languageCode`, `summary`, `topicType` `STANDARD`, a foto só pelo `sourceUrl`, o `callToAction` `ORDER` com a `url`), a resposta (`name`, `state`, `searchUrl`), a lista (`pageSize` até 100), o `DELETE` com o `NOT_FOUND` e a foto mínima (250 px no lado menor e 10.240 bytes). Seguem sem número escrito: o tamanho do `summary`, a foto máxima e a cota de posts [NC]; o Liame fica nos 1.500 caracteres [S] |
| 01/12/2026 | §11: **o cupom do link no cardápio do Regem (`?cupom=`), para a PC9, parte 3** do `plano-conteudo.md` (o cupom exclusivo da campanha do destaque, D-PC-61): conferido no código do Regem (`origin/main`, `use-cardapio.ts`), [O]. O anúncio de um post vai como o post está, sem lugar para o código no texto: o cupom vai no link do cardápio do anúncio. Fica anotado que não é do contrato de cupons |
| 01/12/2026 | §9: **mais três avisos novos de dependência, acusados pelo osv-scanner do CI** no PR #640, que não mexia no lockfile (osv.dev): `minimatch` 11.0.3 (GHSA-cf2h-pxjq-68xw, alta, 8,7; GHSA-c859-jr93-m5j4 e GHSA-hqmv-qgp3-jx75, médias; corrigidos na 11.0.8), `ws` 8.21.0 (GHSA-37g9-w4hg-h9qr, alta, 7,5; corrigido na 8.23.0) e `terser` 5.51.2 (GHSA-6jpm-p5cq-9q44, média; corrigido na 5.51.3). O `minimatch` já estava nos `overrides` (as ferramentas de desenvolvimento fixam linhas sem correção): a linha subiu para a 11.0.9 (16/11/2026, as mesmas duas dependências; a `@isaacs/nonrecursive-glob-match` vai da 1.0.3 à 1.1.0, de 05/11/2026, BlueOak-1.0.0, pedida pela 11.0.9). O `ws` é fixado em 8.21.0 pelo `@remotion/renderer`, até a 4.0.548, a mais nova: entra nos `overrides` em 8.23.1 (27/11/2026, MIT, sem dependências, a mesma linha 8; é o único `ws` da árvore). O `terser` sobe dentro da faixa de quem o pede (`^5.31.1` do `terser-webpack-plugin`, `^5.16.0` do vite) para a 5.51.4 (20/11/2026, BSD-2-Clause). Nenhum dos quatro tem script de instalação; o lockfile muda só neles [O] |
| 01/12/2026 | §9: **aviso novo de dependência, acusado pelo osv-scanner do CI** (osv.dev e o banco de avisos do GitHub): `cross-spawn` 7.0.6 (GHSA-ghv9-86vm-4v8m, CVE-2026-137199, crítico, 9,2; publicado em 01/12/2026 às 02:58 UTC; corrigido na 7.1.0 e na 6.0.7). Só no Windows: o comando que não é `.exe` nem `.com` (um `.bat` ou `.cmd`) roda pelo `cmd.exe`, e um argumento montado podia sair das aspas e rodar outro comando. Quem o puxa é o `execa` 5.1.1 do `@remotion/renderer` (o serviço `liame-render`, em contêiner Linux: o caminho do `cmd.exe` não roda lá). Dentro da faixa do `execa` (`^7.0.3`), o `pnpm update -r cross-spawn --lockfile-only` levou à 7.1.2 (publicada em 29/11/2026, MIT, as mesmas três dependências, sem script de instalação); o lockfile muda só no `cross-spawn` [O] |
| 30/11/2026 | §20.2: **o post como anúncio reconferido para a PC9, parte 1** do `plano-conteudo.md` (impulsionar a foto e o carrossel já publicados): o guia "Use Posts as Instagram Ads" e a referência do objeto de mídia (v27.0) lidos no mesmo dia. O anúncio sai do post do feed com uma foto, um vídeo, um carrossel ou um Reels e do Story ativo; o post do Instagram TV não; a música protegida e os elementos interativos impedem qualquer tipo; sem regra própria do carrossel; o mesmo pedido do criativo. O `boost_eligibility_info` vale para qualquer mídia, mas a página pública não lista os subcampos (o `eligible_to_boost` fica [NC]); se o Instagram TV antigo chega como `FEED` + `VIDEO`, também [NC]. Fonte: `developers.facebook.com/docs/instagram/ads-api/guides/use-posts-as-ads/` e `developers.facebook.com/documentation/instagram-platform/reference/instagram-media` |
| 30/11/2026 | §20.5: **os filtros do ffmpeg que vem com o Remotion, para a PC3, parte 4** do `plano-conteudo.md` (os trechos de cada vídeo de Fotos): lidos com `ffmpeg -filters` e `-version` pelo mesmo caminho do `chamarPeloRemotion` (o `RenderInternals.callFf` do `@remotion/renderer` 4.0.539), nesta máquina (Windows, FFmpeg 7.1 compilado com `--disable-filters`): dos três da linha "Troca de cena", só o `silencedetect` existe; o `scdet`, o `ebur128`, o `select`, o `showinfo`, o `astats`, o `volumedetect` e o `fps` não; existem o `scale`, o `format`, o `split`, o `crop`, o `zscale`, o `tonemap`, o `aresample` e o `loudnorm`. A situação da linha passou de ✅ a ⚠️, com o caminho que a PC3 tomou (as contas no Node; §12.7 de lá). O pacote do Linux da mesma versão (`npm pack @remotion/compositor-linux-x64-gnu@4.0.539`, só lido) traz a mesma lista de `--enable-filter` na configuração gravada no `libavfilter.so` [O] |
| 30/11/2026 | §20.2: **o arquivo do post e os itens do carrossel, para a PC3, parte 3** do `plano-conteudo.md` (trazer do Instagram para Fotos; D-PC-38): a referência do objeto de mídia (v27.0) e a da aresta `children` lidas no mesmo dia. O `media_url` falta no vídeo com áudio protegido ou licenciado, mesmo na conta da própria marca, também no vídeo de dentro do carrossel (a foto e o contêiner do carrossel não são afetados); `children` vem pela expansão de campos, com `instagram_basic` e `pages_read_engagement`; o item do álbum não tem `permalink`. Quanto tempo o `media_url` vale fica [NC] (o Liame pede o post de novo na hora de baixar) |
| 29/11/2026 | §2.2 (e a lista das regras da leitura em §20): **o Story visto por poucas pessoas reconferido no arremate da PC8** (`developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights`, v27.0, seção "Limitations"): "Story media metrics with values less than 5 return an error code 10 with the message (#10) Not enough viewers for the media to show insights" [O]; sem subcódigo, sem o status HTTP e sem dizer se vale por métrica ou pelo Story inteiro [NC]. O Liame lia todo código 10 da Meta como falta de permissão e pedia para conectar de novo; passou a separar pelo texto (ERR-260) |
| 29/11/2026 | §20.5: **a medida da parte 0 da PC2** do `plano-conteudo.md` (§12.5 de lá), nesta máquina (i5-12450H, Node 22), em miniaturas geradas pelo sharp, e as versões lidas no registro do npm no mesmo dia: o **tesseract.js 7.0.0** (15/12/2025; o português `@tesseract.js-data/por` 1.0.0) ficou com a leitura de texto (0,1 s e 130 MB por miniatura de 640 px numa passada; 0,2 s em duas passadas, a que o Liame usa) e o PaddleOCR em ONNX (`@gutenye/ocr-node` 1.4.9 de 19/09/2026 + `onnxruntime-node` 1.31.1) virou reserva (0,36 s e 600 MB; 294 MB do `onnxruntime-node` com todas as plataformas; o sharp 0.34.5 dele quebra na entrada crua; o `js-clipper` é Boost); a paleta e o pHash escritos sobre o sharp no lugar do extract-colors, do node-vibrant e do imghash. [O] para as versões e as licenças (lidas no npm); os tempos são medida desta máquina, não da VPS |
| 29/11/2026 | §2.2: **as métricas do Story reconferidas para a PC8, parte 2** (referência de Media Insights da v27.0 e guia de Insights, `developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights` e `…/instagram-platform/insights`): `likes`, `comments` e `saved` são só de Feed e Reels (a linha antiga dizia "de todo post"); o Story tem `views`, `reach`, `shares`, `replies`, `navigation`, `follows`, `profile_visits`, `profile_activity`, `link_clicks`, `total_interactions`, `reposts`, `total_views` e `facebook_views`. Nenhuma das duas páginas diz o que acontece com a métrica pedida fora do tipo da mídia [NC]: vale o pior caso (a chamada inteira recusada), e o Story passou a pedir a lista dele (ERR-257). O Story com menos de 5 pessoas responde o código 10 ("Not enough viewers…"), o mesmo da falta de permissão [O] |
| 28/11/2026 | §2.2: **o carrossel reconferido para a PC7** do `plano-conteudo.md` (o carrossel no trilho): a v27.0 não muda o carrossel, o `photos` nem o `feed`; no Instagram, os contêineres dos itens (`is_carousel_item`), o do carrossel com a legenda (`media_type=CAROUSEL`, `children`, até 20), o `status_code` e o `media_publish`, todas as fotos cortadas pela proporção da primeira e UMA publicação por carrossel; na Página, as fotos com `published=false` e o `feed` com `message` e `attached_media`. As contradições (o limite do dia, 100 no guia e 50 na referência; o `product_tags` listado e não suportado) e o que não está escrito (o limite de itens e o vídeo junto na Página) ficam anotados. A consequência: só fotos, de 2 a 10, todas na proporção da primeira |
| 28/11/2026 | §20.4: **o Pulso lido no código** (`dms-pulso` 0.14.0, contrato 1.8.0), para a PC4, parte 2, do `plano-conteudo.md`: a porta e a ligação, os eventos por município (até 400 dias, os tipos e a fonte de cada um), os 11 dias de comida conferidos em calendários do setor (com curadoria), o "Em alta" só com manchete de portal brasileiro (o termo do Google nunca sai cru) e os interesses (até 500 municípios). Com isso, as datas de nicho e as tendências do plano saem do Pulso, e não de tabela nem de RSS próprios do Liame (D-PC-50) |
| 27/11/2026 | §20 (nova): **planejamento de conteúdo**, para o `plano-conteudo.md` (pedido do dono do mesmo dia). §20.1: como 23 ferramentas planejam e programam conteúdo (Later, Planoly, Buffer, Hootsuite, Sprout, Metricool, Predis.ai, Ocoya, FeedHive, SocialBee, Vista Social, Publer, Canva, Meta Business Suite, Adobe Express, mLabs, Etus, Postgrain, Reportei, Owner.com, Popmenu, Toast, BentoBox). §20.2: a API do Instagram na v27.0 (o limite de publicações escrito como 100 e como 50; a API de áudio, só para Reels, desde 01/06/2026; Trial Reels e colaboração pela API; figurinhas do Story fora da API; as métricas de hoje e as que saíram; os limites de chamadas; o post como anúncio). §20.3: o ranking pela própria Meta, a regra da originalidade estendida à foto e ao carrossel em 30/04/2026, o limite de 5 hashtags e os estudos de 2025–2026. §20.4: datas e tendências (BrasilAPI, RSS do Google Trends testado, a API em alfa, sem API para as tendências do Instagram e do TikTok). §20.5: as bibliotecas e os modelos abertos, com a licença e a data de cada um |
| 21/11/2026 | §9: **Next.js 16.4.5.** A 16.4.1 ficou com sete avisos médios, publicados de 16 a 19/11/2026 (GHSA-7qx7-33qx-rqx2, GHSA-f3mh-rxg3-f5g2, GHSA-mfr8-8qww-v76h, GHSA-pc58-hwjq-p385, GHSA-rhh4-g77r-r9qj, GHSA-vc7v-qv4w-wrv8 e GHSA-vvgp-ww4w-46vf), corrigidos na 16.4.5 (publicada em 03/11/2026): o osv-scanner ficou vermelho no primeiro PR depois deles. A OSV não tem aviso para a 16.4.5 (consultada em 21/11/2026). |
| 13/11/2026 | §3.1: **o projeto passou ao nível Básico da API do Google Ads** (lido no console; 15.000 operações por dia; o planejamento deixa de estar bloqueado). O que o Explorer bloqueava fica como registro do período anterior |
| 12/11/2026 | §19.6 (nova): **a semana que vem, para a R2, parte 5** do plano da região: a previsão do CPTEC pela BrasilAPI conferida por chamada real (a cidade pelo nome, com a UF; a previsão de 6 dias com o código e o texto da condição), as datas do calendário do Liame (`commercial_date`, §16.5) e o prazo do salário (CLT, art. 459, §1º [O]; o sábado conta como dia útil pela fiscalização do trabalho [S]). |
| 11/11/2026 | §19 e §19.5: **o CNPJ da Receita conferido para a R2, parte 4** do plano da região: o formato dos arquivos (um .csv por .zip, deflate, o maior em zip64; 30 colunas; situação 02 e 08), a velocidade medida (≈ 265 KB/s daqui), a tabela de municípios (código próprio, sem a UF) e a equivalência com o IBGE (16 nomes diferentes, em tabela). O [NC] do endereço do CNPJ na §19 virou [O]. |
| 11/11/2026 | §2.1: **a campanha nova reconferida para a X5** (v27.0; a v24 venceu em 10/11/2026, e o Liame está na v26.0): a verba no conjunto com `is_adset_budget_sharing_enabled`, o `advantage_audience` explícito, o raio em quilômetros, o `instagram_user_id`, as 23 melhorias do criativo, a chave de idempotência, o vídeo e o objetivo de cada destino. |
| 11/11/2026 | §2.2: **o Direct do Instagram pela API (login do Facebook)**, lido nas páginas oficiais para o protótipo P39 (Z12): as permissões e a opção do Instagram que libera as mensagens, a janela de 24 horas e a etiqueta HUMAN_AGENT, o aviso só para app publicado, os limites da consulta das conversas, os 1.000 bytes, o que chega e o que não chega, a resposta particular ao comentário e dois apps na mesma conta (Conversation Routing). |
| 09/11/2026 | §19 (nova): **dados da região, pelo endereço da loja** (pedido do dono: reconhecer a região de cada empresa e montar a estratégia em cima dos dados, valendo para qualquer endereço). Cada fonte conferida com uma chamada real: ViaCEP; IBGE pela API de agregados (tabelas 4714, 6579, 10295, 5938, 9528 e 7060) e pelos arquivos por bairro do Censo 2022 (básico e renda do responsável); BrasilAPI (feriados e CPTEC); Open-Meteo (só não comercial); OpenStreetMap (Overpass e Nominatim, com as regras de uso); Meta `reachestimate` e `custom_locations` (documentação oficial); o bloqueio do planejador de palavras-chave no nível Explorer (§3.1). Referências do setor por imprensa [S]: IFB (tíquete médio nacional), Abrasel (conjuntura) e iFood (horários). Receita Federal (CNPJ) sem endereço confirmado [NC]. O plano que usa estes dados: `docs/plano-regiao.md` (proposta). |
| 11/11/2026 | §19.1, item 2: **o endereço e a coordenada no Perfil da Empresa** (na página oficial do recurso `Location`, para a R1 do plano da região): o endereço (`storefrontAddress`) e até 20 áreas atendidas vêm; a coordenada (`latlng`) só volta quando foi digitada ao criar o perfil. O [NC] do item virou [O]. |
| 23/10/2026 | §18.5: **as lacunas da releitura (W2a, parte 2)**, pelas páginas oficiais já lidas: o corpo do aviso de cobrança (o `id` do evento, o `event` e o `payment`, com `paymentDate`, `clientPaymentDate` e `confirmedDate`); o que a leitura devolve para a cobrança removida e o que acontece ao remover a já recebida não estão escritos [NC], e o código trata o pior caso |
| 23/10/2026 | §9 e §15.1: **o Node 24.22.1, pelo boletim de segurança do Node de 21/10/2026** (nodejs.org; a OpenCVE para a biblioteca Brotli): a falha do decodificador Brotli (CVE-2026-111497, execução remota de código, sem contorno) e as autoridades certificadoras comprometidas da eMudhra; onde o Liame decodifica Brotli (o leitor de corpo da API, o `safeGet` do Pesquisador e o `fetch`); a imagem `node:24.22.1-bookworm-slim` já com o `perl-base` corrigido; e o setup-node do CI, que com `24` usava a 24.21.0 guardada no executor |
| 24/10/2026 | §9: **avisos novos de dependência, acusados pelo osv-scanner do CI** (osv.dev): `body-parser` 2.3.0 (GHSA-27r3-jxmh-p828, 7,5; corrigido na 2.4.0, de 22/10/2026), `fast-uri` 3.1.8 (quatro avisos; 3.1.9), `multer` 2.4.0 (GHSA-q7qp-rjg7-q26m, 7,5; 2.5.0, de 22/10/2026), `undici` 7.29.1 (três avisos; 7.30.1) e `zod` 4.6.5 (GHSA-mrhx-c7xc-m3w5, 8,2; 4.6.6). O `@nestjs/platform-express` 12, até a 12.2.0, fixa o `multer` em 2.4.0: a correção entra por `overrides` no `pnpm-workspace.yaml` |
| 24/10/2026 | §9: **a camada a mais contra o Brotli** (o dono aprovou em 24/10/2026), pelo código do body-parser 2.4.0 (`lib/read.js`) e do adaptador do Nest 12 (`adapters/express-adapter.js`): com `inflate: false`, o leitor recusa com 415 todo `Content-Encoding` diferente de `identity`, antes de ler o corpo; o Nest só acrescenta o leitor padrão cujo nome (`jsonParser`, `urlencodedParser`) ainda não está na pilha. Os remetentes do Liame não comprimem o corpo (o código do Regem, do RegemCast e do Hub DMS); a documentação do Asaas não fala em aviso comprimido [NC] |
| 25/10/2026 | §18.5: **gerenciar o aviso pela API (W2a, parte 3a)**, nas páginas oficiais: os campos obrigatórios de criar, o que a lista devolve (`interrupted`, `hasAuthToken`, `penalizedRequestsCount`), o `PUT` que muda só o que vem e não aceita o e-mail nem a versão, a fila que volta a andar com `interrupted: false` e os eventos que esperam até 14 dias; [NC] para o token na resposta da criação, a resposta de remover e o e-mail de fila parada |
| 28/10/2026 | §9: **aviso novo de dependência, acusado pelo osv-scanner do CI** (osv.dev): `qs` 6.16.0 (GHSA-6pq8-jhm2-2vcw, 6,3; corrigido na 6.16.1), a cópia que o Express 5 ainda puxava (a do `body-parser` já estava na 6.16.1 desde 24/10/2026). Dentro da faixa do Express (`^6.14`), o `pnpm update` levou à 6.17.0 (publicada em 27/10/2026, BSD-3-Clause), e ficou uma cópia só |
| 28/10/2026 | §2.2: **a autorização para publicar e o Threads** (A6 · Z5): as permissões de publicar e de ler os números no token de usuário do sistema do Facebook Login for Business; a edição da configuração no painel, que mantém o número e traz as tarefas da conta de anúncios vazias (sem tarefa, vale MANAGE); os dois "Configurações" do painel em português; e o Threads com login, app ID e segredo próprios, fora do Facebook Login for Business |
| 28/10/2026 | §2.2: **as permissões que um token tem** (A6 · Z5, ERR-179): o `me/permissions` (`permission` e `status`: `granted`, `declined`, `expired`; a página não diz se serve ao token de usuário do sistema [NC]) e o `debug_token` (com o token do app; `is_valid`, `scopes`, `granular_scopes`, `error`), a segunda camada quando o primeiro é recusado |
| 28/10/2026 | §2.2: **o Instagram busca a foto num endereço assinado de 5 minutos** (o teste da D-A6-10, no piloto): o contêiner ficou `FINISHED`, sem publicar. O Facebook, o Threads e o Perfil no Google seguem **[NC]** sobre a busca da imagem e se conferem no primeiro post de cada um |
| 29/10/2026 | §10: **os preços dos modelos relidos** (about-claude/pricing, em 28 e 29/10/2026): a leitura do cache do Sonnet 5.5 em 0,05× a entrada (era 0,1× em 02/10/2026; migration 0083); o **Haiku 5.5** (`claude-haiku-5-5`), com duas faixas de preço pelo tamanho do pedido (até 100 mil tokens de entrada, US$ 0,10 / US$ 0,50; acima, cinco vezes), o `effort` de `low` a `max` e o que ele recusa; e, nos evals de 28/10/2026, o Haiku 5.5 rodando só nos Estados Unidos com o esforço `low` [testado] |
| 29/10/2026 | §2.2: **o post no Instagram, reconferido para a Z5b, parte 2** (content publishing e a referência do `content_publishing_limit`, v26.0): o contêiner, as cinco situações dele e a conferência uma vez por minuto, a publicação, o limite (50 na referência, 100 na página geral) e o token do login unificado. Ficam **[NC]** publicar duas vezes o mesmo contêiner, o erro 9007 ao publicar o que ainda prepara a foto e o formato da data na lista dos posts |
| 29/10/2026 | §2.2: **a foto na Página, reconferida para a Z5b, parte 3** (a referência de `/{page-id}/photos` e do `Photo`, e o "Get a Page access token" das Pages API, v26.0): o token da Página pela lista das Páginas, com as tarefas (`CREATE_CONTENT` para publicar, `MODERATE` para ler as fotos), a foto por `url` e `caption`, até 4 MB, o `name` da foto como a legenda e os erros da publicação. Ficam **[NC]** o token de usuário do sistema direto como o da Página, como a Página busca a imagem e como evitar a foto repetida |
| 02/11/2026 | §6.3 nova: **a mudança dos termos e o novo aceite**, para a W14 e o protótipo P35: a LGPD (art. 8º §6º; art. 9º, §§ 1º e 2º), o CDC (art. 51, XIII; art. 54 §4º) e o REsp 2.020.811, o Código Civil (arts. 421-A, 423 e 424), o Marco Civil (art. 5º, VIII; art. 7º, VIII e XI; art. 15), o Decreto 7.962/2013 (art. 4º), a MP 2.200-2 (art. 10 §2º) e a recomendação de CADE, MPF, ANPD e Senacon ao WhatsApp (2021), lidos nas fontes oficiais; e como 12 empresas avisam e pedem o aceite (GitHub, Google, Google Ads, Slack, Stripe, Shopify, RD Station, Meta, Microsoft, Apple, Hotmart e o Open Terms Archive). |
| 02/11/2026 | §18.6 nova: **o Pix Automático na API do Asaas** (docs.asaas.com, lido em 02/11/2026): a autorização pela Jornada 3 (`POST /v3/pix/automatic/authorizations`, sem `externalReference`), as situações e o cancelamento, a cobrança de cada mês com o `pixAutomaticAuthorizationId` de 2 a 10 dias úteis antes do vencimento, as instruções de pagamento e as novas tentativas, os 10 eventos no mesmo aviso, e o que só o teste na conta responde (o que liga o primeiro pagamento à fatura, o Sandbox, dias úteis ou corridos). A frase "Feature with controlled access" saiu da página em inglês. Leva à D-A7-96. |
| 07/11/2026 | §2.2: **os comentários do Instagram e da Página** (A6 · Z11, parte 1), nas páginas oficiais: a lista dos comentários do Instagram (até 50 por consulta, sem filtro por data, as respostas pelo `replies`, o `username` com `instagram_manage_comments`), ocultar e apagar; os posts da Página (até 100, com o agendado) e os comentários do post da Página (a tarefa MODERATE desde a v11.0, `filter=stream`); [NC] o `from` da Página, o oculto na lista e o comentário de quem não tem papel no app em desenvolvimento |
| 07/11/2026 | §2.2: **as escritas dos comentários** (A6 · Z11, parte 2), nas páginas oficiais: responder no Instagram (só ao de primeiro nível, não ao oculto nem ao ao vivo, sem tamanho máximo escrito) e na Página, ocultar e mostrar, apagar; a recomendação do aviso contra o limite de uso, sem números |
| 23/10/2026 | §18.5 (nova): **a API do Asaas, para a W2**, nas páginas oficiais: a autenticação e o `User-Agent` obrigatório para conta nova; os limites (25.000 requisições em 12 horas, sem chave de idempotência); o cliente com as notificações do Asaas desligadas; a cobrança, o QR Code do PIX e o mínimo de R$ 5; o cartão pela fatura hospedada ou pelo Checkout, e a troca de valor no cartão presa à tokenização; os avisos (o token no cabeçalho, o `id` que não muda nas reentregas, a fila que para com 15 falhas seguidas); a devolução; o Sandbox; e a nota pela API. O desenho que sai daí está no `plano-a7.md` (D-A7-27 a D-A7-33). |
| 22/10/2026 | §18.1 e §18.4: **o dono escolheu o Asaas** (D-A7-2), com o Pix Automático pronto e desligado no início, e confirmou pelo cartão CNPJ a abertura da empresa em 30/06/2026 (a data do Pix Automático segue em 30/12/2026). A recomendação da §18.4 vira "Regra do Liame". |
| 22/10/2026 | §18 (nova): **a cobrança do Liame** (D-A7-2 e D-A7-3, antes do código da A7). As regras do Banco Central para o Pix Automático (guia 1.3 e Resolução BCB nº 482): só recebe a empresa com CNPJ ativo há pelo menos seis meses (o da empresa chega lá em 30/12/2026); oferecer é facultativo para quem recebe; não há tarifa para quem paga; a instrução sai de 2 a 10 dias antes; até três novas tentativas em sete dias; o cancelamento pelo pagador é imediato. Oito meios de pagamento comparados nas páginas oficiais (Pix Automático, cartão, preço, nota, aviso, contrato e dados): Mercado Pago, PagBank, Stripe e Pagar.me sem o Pix Automático pela API para quem recebe; Asaas, Efí, iugu e Vindi com ele; só o Asaas emite a NFS-e. A NFS-e do Rio no padrão nacional desde 01/01/2026, e a API nacional. A escolha fica com o dono. |
| 22/10/2026 | §9: **Next.js 16.4.1.** A 16.3.8 ficou com dois avisos críticos (GHSA-2464-fhr4-w9xw e GHSA-673q-mjm6-r5xr, CVSS 9,5) e um alto (GHSA-p3m5-59mp-jv5r, 8,2), corrigidos na 16.4.1 (publicada em 14/10/2026): o osv-scanner e o Grype ficaram vermelhos em todo PR. A OSV não tem aviso para a 16.4.1 (consultada em 22/10/2026). |
| 21/10/2026 | §3.3: **a volta do `PUT` da resposta sem a situação.** Na primeira resposta publicada no piloto, a volta veio sem uma situação que o Liame conhece, e a resposta ficou "desconhecida"; a lista trouxe a das antigas. A conferência das respostas passa a reler também a "desconhecida" (ERR-160), e o Google de mentira dos testes ganha a volta sem a situação. |
| 21/10/2026 | §11: **Hub DMS, F3, parte C (a autorização por clique do Regem).** Entra o fato da autorização por clique do Regem, conferido no código dos PRs #706 e #708 de lá e no ar (o pedido responde 404 com a chave desligada): o contrato da B1 do RegemCast, a senha do presidente, a raiz do CNPJ, e a troca que entrega uma ligação por loja **sem `rgm_it_`**, revogando o acesso que a loja tinha com o aplicativo. Sai o [NC] do DMS ID: no ar, o recurso que ele não conhece é recusado com 400 `invalid_target`. Usado no PR 3 da parte C do Liame (a loja do Regem só com a ligação). |
| 21/10/2026 | §3.3: **o Perfil da Empresa liberado e ligado no piloto.** A cota de 300 consultas por minuto no projeto; a Google My Business API visível só para a conta que pediu o acesso, ativada por ela com os papéis Service Usage Admin e Browser no projeto; a tela de permissões do Google com uma caixa por permissão e a autorização incremental (ERR-158); o que a API permite editar (o horário, o endereço e o cardápio), com **[NC]** o que o Google faz com a mudança de endereço. |
| 21/10/2026 | §2.2: **reconferência para a A6 · Z7** (o que cada post trouxe), nas páginas oficiais: os números de post do Instagram (`views` e `reach`; `impressions` fora para a mídia depois de 02/07/2024; sem número por item do carrossel; até 48 horas de atraso), da Página do Facebook (`post_media_view` e `post_total_media_view_unique` no lugar dos `post_impressions*`; só Página com 100 curtidas ou mais) e do Threads (`views`, `likes`, `replies`, `reposts`, `quotes`, `shares`), e as permissões de ler cada um; fica **[NC]** quais números o `localPosts.reportInsights` do Perfil devolve. |
| 21/10/2026 | §4: **reconferência para o P22** (o pacote pronto): o post de foto do TikTok, pela referência oficial de 24/08/2026 (até 35 fotos, título até 90 e descrição até 4.000; sem auditoria, privado); fica **[NC]** o formato e o tamanho da foto. |
| 21/10/2026 | §2.2: **reconferência para a A6 · Z5** (o post no trilho), nas páginas oficiais: no Instagram, o carrossel de até 20 itens (eram 10), a imagem JPEG de até 8 MB de 4:5 a 1,91:1, a legenda até 2.200 caracteres, o contêiner que vence em 24 horas, as permissões a mais (`ads_management` e `ads_read`) de quem tem papel no Gerenciador de Negócios e nenhum agendamento pela API; a foto na Página do Facebook (até 4 MB, `pages_manage_posts`, agenda de 10 minutos a 30 dias); o Threads (8 MB, 1.440 px, 5 links); e o post no Perfil do Google (`localPosts` v4.9, o botão `ORDER`, as situações do post). Fica **[S]** que a legenda do Instagram não tem link que abre (só fontes secundárias) e **[NC]** como cada rede busca a imagem (o teste da D-A6-10). |
| 21/10/2026 | §11: **Hub DMS, F3, parte B (o Liame lê o Regem pela ligação).** Entra o fato da credencial do Padrão DMS na API de integração do Regem, conferido no código dos PRs #690, #693 e #697 de lá e no ar (os metadados respondem 404 com a via desligada): o token do DMS ID com a ligação no `DMS-Ligacao`, as recusas em problem+json (o `rgm_it_` recusado também responde `token-invalido`, diferente do RegemCast), a troca automática que gira o segredo e a `/loja` pela ligação com as permissões que valem. Fica [NC] o que o DMS ID responde ao recurso que ainda não conhece (o teste usa a recusa, o pior caso). |
| 21/10/2026 | §17.6: **reconferência para a A6 · Z4** (o código das fotos dos produtos), nas páginas oficiais: os padrões do bucket novo no console (ACLs desabilitadas, todo o acesso público bloqueado, versionamento desativado, SSE-S3) e o **namespace regional da conta** (o nome com o sufixo da conta e da região, que nenhuma outra conta recria), usado no bucket criado com o dono no mesmo dia; a URL assinada (até 7 dias com usuário IAM; a idade da assinatura limitada pela política do bucket, em milissegundos); o preço em São Paulo pela lista de 15/10/2026, igual ao de 05/10; e o **sharp 0.35.5** (binário pronto para o contêiner, sem script de instalação; **não lê HEIC**). |
| 20/10/2026 | §11: **Hub DMS, F2, B1, PR 3 (a leitura pela ligação).** Entram as recusas de cada via, conferidas no código do RegemCast: o `rct_it_` recusado volta 401 com `{ mensagem }`, sem o nome do problema, e a via do DMS ID responde em problem+json com o nome; e a revogação pela ligação (`integracao_revogar` desliga a credencial que chamou, pelo id da ligação). Usado no PR 3 da B1 do Liame: pela ligação, só `ligacao-invalida` desconecta a conta. |
| 20/10/2026 | §11: **Hub DMS, F2, B1 (a autorização por clique do RegemCast).** Entra o fato da autorização por clique, conferido no código dos PRs #123 e #124 do RegemCast e no ar (as rotas do aplicativo respondem 404 com a chave desligada): o pedido empurrado (RFC 9126) com a conta que pede, a página só com o número do pedido, a volta com o `iss` (RFC 9207), a troca do código pelo segredo da ligação, as recusas e a ligação que veio de um token substituída no clique. Usado no PR 2 da B1 do Liame (conectar por clique, desligado: flag `regemcast_por_clique`). |
| 17/10/2026 | §13.1: **Hub DMS, F2, A4, etapa 3 (os erros e a batida do Liame no hub).** O pacote comum passa à 0.3.0 (a parte do DMS ID não muda); entra o fato do serviço do hub: o endereço, o recurso e as duas permissões no DMS ID, as quatro rotas dos produtos, o limite por minuto e o tamanho do corpo, e o prazo de 90 dias dos erros, conferidos no contrato e no código do serviço do hub. |
| 16/10/2026 | §11 e §13.1: **Hub DMS, F2, A3 (a comparação das duas credenciais do RegemCast).** Em §11, a porta do RegemCast aceita, desde o PR #118 de lá (desligada até a distribuição ligar), o token do DMS ID com a ligação (`DMS-Ligacao`), com a troca automática do `rct_it_`, recusas em problem+json e os metadados do recurso (RFC 9728), conferidos no código e na resposta da porta. Em §13.1, o DMS ID no ar (Logto 1.44.0, emissor e chaves conferidos na descoberta) e como o aplicativo de produto pede o token (client credentials). |
| 16/10/2026 | §2.1: **o alcance do período, para o P23 ("Como os anúncios rodaram").** Lida a referência de insights da conta de anúncio: o alcance é de pessoas diferentes e estimado; sem `time_increment`, um número para a faixa inteira; `time_ranges` com faixas que se sobrepõem; os níveis. Ficam [NC]: se `last_7d` inclui hoje (o Liame manda as datas) e o fuso das datas fora de `today_spend`. |
| 14/10/2026 | §3.3: **antes da Z3 da A6 (o conector do Search Console).** Relidas nas páginas oficiais a permissão de só leitura (não restrita; se é sensível, só o Cloud Console diz), `sites.list` e os níveis de permissão, o formato e a codificação do site, o pedido e a resposta de `searchAnalytics.query` (datas no fuso do Pacífico, até 25.000 linhas, o dado final por padrão), o atraso de 2 a 3 dias, a busca rara que só entra no total e os erros de cota no formato antigo (403 com motivo). A página de limites segue de 28/08/2025. Ficam [NC]: a marca de sensível, o código exato do 403 de permissão e os 16 meses de histórico em página atual. |
| 11/10/2026 | §3.3: **Z2 da A6, apagar a resposta.** Relidas a página do recurso e a do `deleteReply`: o texto da resposta é "plain text with markups", até 4.096 bytes; apagar só vale em loja verificada, com o corpo vazio e um objeto vazio na volta. Ficam como [NC]: se o Google devolve o texto como recebeu, se responder ou apagar mexe na data da avaliação, e o que o apagar responde quando não há resposta | as páginas `accounts.locations.reviews` e `deleteReply` da referência REST |
| 11/10/2026 | §3.3: **antes da Z2 da A6 (responder a uma avaliação).** Conferido o verbo: `PUT` em `…/reply`, com `ReviewReply` no corpo e na volta, criando a resposta se ela não existir; `DELETE` apaga; `GET` lê uma avaliação pelo nome. Ficam como [NC] o formato do `reviewId` e o que a API responde para a avaliação que não existe | as páginas `updateReply`, `deleteReply` e o guia `review-data` da referência REST |
| 11/10/2026 | §3.3: **ao escrever a tela Avaliações (A6 · Z1).** Lida de novo a referência das avaliações: ela não diz se responder muda o `updateTime` da avaliação (a resposta tem a data dela); fica como [NC], com o que conferir numa loja de verdade. A leitura do Liame foi corrigida para não depender disso | a referência REST das avaliações; uma fonte secundária com exemplo de resposta [S] |
| 11/10/2026 | §3.3: **ao escrever a conexão do Perfil da Empresa (A6 · Z1, parte b).** Nenhuma leitura nova de fonte: fica anotado como [NC] que a documentação não diz o que a API responde enquanto a cota do projeto é zero (o Liame trata 429 como limite e 403 como falta de permissão), para conferir na primeira chamada de verdade. Segue [S] se `business.manage` é permissão sensível na verificação do app | — |
| 11/10/2026 | §3.3: **ao escrever o conector do Perfil da Empresa (A6 · Z1, parte a).** Os nomes exatos das métricas de impressão do perfil, os parâmetros da consulta dos números (`dailyMetrics` repetido e `dailyRange.start_date.*` / `end_date.*`), o formato da resposta (o valor vem como texto e não vem quando é zero) e os valores "não informado" dos enums da avaliação. Fica por conferir com o acesso liberado: o erro de cota zerada e a demora dos números. |
| 09/10/2026 | §3.1: **quais campanhas usam um orçamento do Google Ads**, conferido na referência de campos e na gramática da consulta antes da gaveta do pedido no Google (A5 · Y3): `campaign.campaign_budget` aceita filtro; a consulta que o Liame usa para dizer com quem a verba é dividida; o que fica por conferir com uma conta de verdade. |
| 09/10/2026 | §3.3 e §16.1: **antes da Z1 da A6 e do protótipo P17.** Em §3.3, os métodos e os campos da API do Perfil da Empresa: as avaliações (lista, campos, a situação da resposta, responder e apagar a resposta), as contas e as lojas, os números do perfil (com as métricas que valem e as descontinuadas), os limites e a permissão `business.manage`. Em §16.1, como a ajuda do Google descreve a resposta (pública, avisada a quem avaliou, conferida pelo Google) e como dois produtos mostram a aprovação de respostas. Fica [NC] se a permissão é sensível na verificação do app e o verbo exato do método de responder. |
| 09/10/2026 | §2.2, §3.3 e §4: **reconferência para o plano da A6** (`plano-a6.md`), nas páginas oficiais: publicar no Instagram (só JPEG, 100 posts por 24 horas, a mídia num endereço que a Meta consiga buscar na hora) e no Threads (post só de texto existe; dois passos); o acesso à API do Perfil da Empresa no Google (perfil verificado há 60 dias ou mais e com site; cota zero até a aprovação; a página não diz o prazo) e as novidades de 2026 nas avaliações; os limites do Search Console, agora por fonte oficial; e o TikTok sem auditoria, que só publica em privado. Fica [NC] se a Meta aceita buscar a imagem num endereço assinado de curta duração. |
| 08/10/2026 | §16.1: **a mensagem para aprovar**, pesquisada antes do protótipo P15 (Mensagens): a aprovação por seção do Braze (e a mudança que zera a aprovação), os destinatários esperados e os pulados por motivo do Klaviyo, o preço por mensagem entregue do WhatsApp (marketing é cobrado mesmo na janela de atendimento, e não tem desconto por volume) e o que o RegemCast já devolve (quem pode receber, quem está em descanso, o custo como teto). Fica [NC] a data de vigência e o valor da tabela de preços no Brasil. |
| 08/10/2026 | §3.1: **reconferência para a A5 · Y2** (a escrita no Google Ads), nos arquivos da API no repositório oficial e nas páginas de REST, cota e limites: as rotas `campaigns:mutate` e `campaignBudgets:mutate`, o `validate_only` (só devolve erros), a máscara em snake_case com o corpo em camelCase, os campos de `CampaignBudget` (o diário, o de período, `explicitly_shared`, `reference_count`) e de `Campaign`, os erros de orçamento, o formato do `GoogleAdsFailure` e os dois erros de cota. Saem os [NC] de setembro sobre a resposta do `validate_only`, a máscara e os erros de cota; fica um: se a validação conta no limite diário. |
| 08/10/2026 | §3.2: **reconferência para a A5 · Y1** (o plano da A5 foi aprovado no mesmo dia): a ação de conversão `UPLOAD_CLICKS`, o destino, os campos do evento, a leitura do resultado e os limites da Data Manager API. **O achado:** a página dos ajustes de conversão não tem retirada; o mesmo `transactionId` só sobrescreve o valor. O plano prometia retirar o pedido cancelado: a D-A5-7 foi ajustada (espera de duas horas antes de informar; valor zerado para o que for cancelado depois). |
| 08/10/2026 | Pesquisa para o plano da A5 (`plano-a5.md`), em páginas oficiais. §3.1: `validate_only` existe na escrita do Google Ads (o [NC] de setembro sai); **o nível Explorer não põe campanhas e orçamentos entre os serviços bloqueados**; o orçamento de campanha pode ser compartilhado. §3.2: a rota `events:ingest` da Data Manager, com até 2.000 eventos, `validateOnly`, o consentimento e o ajuste de conversão pelo `transactionId`. §2.3: o que é obrigatório num evento da Conversions API e os valores de `action_source`. Ficou marcado o que falta conferir antes de cada entrega. |
| 07/10/2026 | §16.7 nova: **resultados em gráficos**, a pedido do dono: como Shopify, Stripe, Plausible, Triple Whale, Google Analytics e a Apple mostram resultado com pouco texto, o gráfico de bala de Stephen Few e a regra da Nielsen Norman (comprimento e posição se leem mais rápido; pizza e velocímetro, não). Com a conferência das cores: o foco e o cinza de contexto do Liame não podem ser vizinhos numa barra empilhada. Estudo em `mockups/prototipo-graficos.html`. |
| 07/10/2026 | §15.1: a **imagem base** `node:24-bookworm-slim` foi refeita em 06/10 (mesmo Node 24.21.0) e ainda não trazia o `perl-base` que o Debian já tinha corrigido; como conferir a imagem pelo registry, sem Docker (PR #165). |
| 05/10/2026 | §17.6: o **preço do S3 em São Paulo** passou a ser o da lista pública da AWS (US$ 0,0405 por GB por mês; 100 GB de saída por mês sem custo), e entrou o **Backblaze B2** (US$ 6,95 por TB por mês, 10 GB grátis, sem região na América do Sul), a pedido do dono, que perguntou do custo e escolheu a AWS no mesmo dia. |
| 05/10/2026 | §2.1: **o que a campanha nova (X5) pede**, nas referências oficiais da Meta: o criativo só existe em nome de uma **Página do Facebook** (`object_story_spec.page_id`; quem conecta precisa ser administrador ou editor); no Instagram, a conta ligada à Página; as permissões de Página (`pages_show_list`, `pages_read_engagement`, `pages_manage_ads`) além de `ads_management`; os tipos de botão (`ORDER_NOW` e `WHATSAPP_MESSAGE` estão na lista; `SEE_MENU` não está na lista do anúncio de link); e o anúncio que leva ao WhatsApp (`destination_type: WHATSAPP`). Daí a proposta D-A4-35 e o ajuste do protótipo P10 (quem assina o anúncio). |
| 05/10/2026 | §17.6 nova: **armazenamento de arquivos de imagem**, para o ADR-021: S3 (cifra em repouso por padrão; URL assinada de até 7 dias com usuário IAM; teto de idade da assinatura pela política do bucket), Supabase Storage (protocolo S3; a chave do servidor abre todos os buckets; o backup do banco não leva os arquivos; sem versões) e Cloudflare R2 (sem região nem jurisdição na América do Sul). Daí a proposta: bucket privado no S3 de São Paulo, na conta AWS já em uso. |
| 05/10/2026 | §3.1: **status do app OAuth do Google (Testing × In production)**, nas páginas oficiais: em Testing a autorização e o refresh token vencem em 7 dias; publicado, o prazo deixa de valer, com o aviso de app não verificado e o teto de 100 usuários enquanto o escopo sensível (`auth/adwords`) não é verificado. Daí: publicar o app acaba com a reconexão semanal do piloto; a verificação fica para antes do primeiro cliente de fora. |
| 05/10/2026 | §6.2 nova: **o texto de um anúncio de comida e bebida**, pelo Código do CONAR (edição 2025, no site novo do CONAR; os endereços antigos do código saíram do ar): apresentação verdadeira (art. 27: comprovação, preço e redução de preço, "grátis"), o Anexo "F" (os dois preços na redução), a comparação (art. 32), crianças (art. 37), alimentos (Anexo "H") e **bebida alcoólica** (Anexos "A", "P" e "T": cláusula de advertência em todo anúncio, também o de bar e restaurante, sem apelo imperativo de consumo), e a página de bebida alcoólica dos Padrões de Publicidade da Meta. Daí as regras do Criativo de texto (X6): preço e "grátis" só da oferta, e nada de bebida alcoólica nesta fase. |
| 05/10/2026 | Pesquisa para o protótipo P10 (Criativos), em fontes oficiais: §2.1 **criar campanha, conjunto, criativo e anúncio** pela API (o que é obrigatório, `status` na criação, `validate_only`), as **melhorias automáticas do criativo** (cada recurso com `OPT_OUT`), **o que o guia de anúncios recomenda** para imagem e texto (27 e 125 caracteres; 4:5 e 9:16, com as faixas livres dos Stories) e o **rótulo de IA** da Meta; §6 **CONAR e IA** (guia de 2026, item 1.3.1: as regras valem para o conteúdo feito com IA e não há dever novo de aviso), no lugar do "sem norma específica" de 24/09, e a **autoria da peça feita com IA** (Lei 9.610, art. 11, pelo portal da Câmara: o Planalto não respondeu); §7.3 corrigida pelo guia oficial; §16.1 **a peça gerada** (Meta Advantage+ creative, Google Ads Asset Studio, Adobe GenStudio, Pomelli); §17.4 **fornecedores de imagem** (OpenAI e Google, com preço, uso dos dados e marca de origem; Black Forest Labs fora, por treinar com o que recebe; Adobe e Ideogram por conferir). |
| 04/10/2026 | §16.1: **pedido de mudança em anúncio, verba do mês e desfazer** (Google Ads: o relatório de orçamento e o histórico de alterações com desfazer, nas páginas oficiais; Triple Whale Moby), pesquisado antes do protótipo P9. §2.1: **quanto a Meta gasta além da verba diária**: a página oficial de orçamentos da API diz "até 25% a mais" num dia; publicações de quem anuncia citam a Central de Ajuda com até 75% e no máximo 7 vezes a verba na semana; a Central não devolveu o texto à leitura automática **[NC]**. O Liame confere o gasto pela semana (proposta D-A4-24). |
| 04/10/2026 | §2.1: **configuração do login da Meta para a escrita**: a página oficial reconferida (criar: Configurations → Create configuration; nome, tipo de token, ativos, permissões; acesso avançado a `public_profile` antes de ir ao vivo, para quem não tem papel no app) e o print do dono, que mostra **Editar** e **Copiar** na configuração que já existe. Regra: a configuração de leitura não é editada durante o App Review; a de escrita é outra, escolhida pela flag `meta_write`. |
| 04/10/2026 | §2.1: **ferramentas de anúncio** para a A4 · X2, reconferidas nas páginas oficiais: o limite de 4 mudanças de verba por hora **por conjunto** (613/1487632, bloqueio de 1 hora; a página não diz nada sobre o orçamento de campanha), a verba na menor unidade da moeda (guia de orçamentos), e o guia de situação dos objetos (o pai pausado, arquivado ou apagado passa a situação aos filhos; o arquivado só muda `name` e `status`; o apagado, só `name`). Daí as regras das ferramentas (3 por hora por objeto, arquivado e apagado fora). Segue [S]: a seção "Updating" da referência do conjunto (a página continua não abrindo inteira); a validação da própria Meta (`validate_only`) cobre o que a referência não deixou conferir. |
| 04/10/2026 | §2.1: **escrita na Meta** para a A4 · X1, reconferida nas páginas oficiais: `POST /{id}` com `status` e `daily_budget` na menor unidade da moeda, `validate_only` (não faz a mudança e responde `{"success": true}`), o `updated_time` da campanha que não muda com a verba, os códigos e subcódigos de limite (613/1487632: verba do conjunto 4 vezes por hora, com bloqueio de 1 hora), os pontos por conta (escrita vale 3), o formato do erro (`error_user_msg`) e a permissão `ads_management` com as dependências. Daí as regras do conector (versão pelo estado, validação antes, espera em vez de insistência). Ficou [S]: a seção "Updating" do conjunto (a página não abriu inteira) e o subcódigo 33 do objeto que sumiu. Também: a página do Facebook Login for Business só documenta **criar** configuração; editar uma que já existe ficou [NC]. |
| 03/10/2026 | §10.1 nova: **câmbio de referência** (D-A3-14): a PTAX de venda do Banco Central pelos dados abertos (sem credencial, licença ODbL, um boletim por dia útil), conferida no portal e chamando o serviço. §10.2 nova: **workspaces, chaves e limites no Console da Anthropic**, conferidos na documentação oficial antes de o dono criar a chave de produção. |
| 03/10/2026 | §16.6 nova: **leitura de páginas pelo Pesquisador** (I12): SSRF com destino livre (OWASP), robots.txt (RFC 9309) e dado pessoal de acesso público (LGPD art. 7º, pelo Serpro; o Planalto não abriu). Daí: só a página informada, robots.txt respeitado, a página não é guardada, só os rótulos conferidos. |
| 03/10/2026 | §16.5: a **tabela do calendário comercial** que a I11 criou (31 datas, de 12/10/2026 a 31/12/2027), com as datas do varejo de 2027 calculadas pela regra de cada uma e conferidas por script, e o lembrete de renovar a semente antes de dezembro de 2027. |
| 02/10/2026 | §15.2 nova: **resposta em fluxo de eventos** para a Conversa (I10): os limites de conexão da Cloudflare, conferidos na documentação oficial (leitura da origem parada: 125 s, erro 524; muda só no Enterprise), e o "Parar" (fechar a leitura) no Node, medido nos testes. Daí a linha a cada 15 s no fluxo. |
| 02/10/2026 | §16.5 nova: **calendário comercial** (feriados nacionais pela Lei 662/1949 com a redação da Lei 10.607/2002, pela Lei 6.802/1980 e pela Lei 14.759/2023; Black Friday de 2026 em 27/11), conferido antes do protótipo P8 (`mockups/prototipo-resumo.html`): as datas do Estrategista vêm de uma tabela do sistema, com a fonte. |
| 02/10/2026 | §16.1: **equipe, prontidão e autonomia** (HubSpot Agent Hub, Salesforce Agentforce, aplicar recomendações automaticamente do Google Ads, Intercom Fin), pesquisado antes do protótipo P7 (`mockups/prototipo-equipe.html`): autonomia por tipo de ação, ligada por uma pessoa e desligável, com histórico; acerto e custo por agente. |
| 02/10/2026 | §16.4 (nova): **dossiê da marca** nos produtos de marketing (HubSpot Brand Voice e Brand Knowledge, Klaviyo, Jasper IQ, Canva), pesquisado antes do protótipo P6 (`mockups/prototipo-marca.html`): voz separada dos fatos e das regras, a IA sugere a partir do que já existe e a pessoa confere, versões guardadas. |
| 02/10/2026 | §16.1: **conversa com o assistente** (HubSpot Breeze Assistant, Shopify Sidekick e o admin novo de 24/09/2026, Google Ads Advisor, Meta AI Business Assistant, Intercom Fin, Triple Whale Moby), pesquisada antes do protótipo P5 (`mockups/prototipo-conversa.html`): painel ao lado do trabalho, fonte em toda resposta, revisão por uma pessoa antes de aplicar, marca de IA em cada mensagem, caminho para uma pessoa e limite dito na tela. |
| 02/10/2026 | §8.1: o formato de uma chamada MCP 2026-07-28 no fio, medido com o SDK cliente 2.3.0 contra o servidor do RegemCast. §11: o RegemCast tem porta MCP (token por conta, leitura, conversas por anúncio, rascunhos, disparo para produto da DMS) e o envio com cabeçalho de mídia, botões, LTO e carrossel. Fonte: repo `regemcast` (`docs/mcp.md`, PRs #96 e #110 a #116). |
| 01/10/2026 | §2.1: onde fica o link do anúncio feito de publicação que já existia (`object_story_id`, `effective_object_story_id`, `url_tags` "appended to urls clicked from page post ads"), conferido na referência oficial do AdCreative, com a medição do piloto (14 de 18 anúncios sem link no criativo e sem `url_tags`). |
| 30/09/2026 | Pesquisa de MCP das plataformas (pergunta do dono: "é mais rápido integrar por MCP?"): §2 MCP de anúncios da Meta reconferido (beta aberto, 91 ferramentas, permissões com `ads_mcp_management`, não dispensa App Review, sem `url_tags` nem relatório assíncrono, CLI em Python com token de usuário de sistema, User-Agent de agente), MCPs de WhatsApp e devtools, terceiros; §3 MCP do Google Ads 0.0.4 (só leitura, só self-hosted), **política de "programmatic proxy" de 31/08/2026**, developer token ignorado e níveis de acesso, fim da v22 em 07/10; §3.3 MCP do GA4 0.7.0; §8.1 MCPs remotos do Google Cloud e a análise "MCP × objetivos do Liame". |
| 30/09/2026 | §2.1: perguntas de tratamento de dados da Meta sobre **pedidos de autoridades públicas** (revisão da legalidade, contestação do pedido ilegal, mínimo necessário, documentação com resposta e fundamento), conferidas na página oficial, para a Política de Privacidade 8. |
| 29/09/2026 | Links de campanha (A2.5 · F5), conferido na documentação oficial: §2.1 `url_tags` no AdCreative com os parâmetros dinâmicos (guia "Use URL Tags for Tracking") e onde o criativo diz para onde leva (`link_data.link`, cartões, botão do vídeo, `asset_feed_spec.link_urls` com `url_tags` próprio, `object_url`), `destination_type` do conjunto; "Parâmetros de URL" = `url_tags` e a expansão aninhada ficam [S] até a primeira leitura real. §3.1 "Sufixo do URL final" (formato, níveis e o mais específico vence, resolvido separado do modelo), ValueTrack no URL final (sem nome de campanha), campos dos protos v25 e recurso atribuído na GAQL. A página de ajuda da Meta dos parâmetros dinâmicos só abre no navegador (a busca devolve só o título). |
| 29/09/2026 | Pesquisa da A2.5 (ciclo fechado, `plano-a25.md` §9), só em fontes oficiais: §2.1 parâmetros de URL da Meta, `url_tags` e **restrição de uso dos dados de anúncio da Meta** (sem misturar anunciantes; nada vai a outra rede, nem agregado); §2.3 CAPI reconferida (`event_time` 7 dias derruba o lote; `fbc` com apêndice; mensageria com `ctwa_clid`, sem dedupe); §2.4 `referral` do WhatsApp (`ctwa_clid` some no Status; coexistência [NC]); §3.1 auto-tagging, gbraid/wbraid, ValueTrack, sufixo do URL final pela API v25, `click_view` (1 dia, 90 dias, sem gbraid) e janelas de conversão; §3.2 Data Manager reconferida; §3.3 `analytics.readonly` não restrito; §6 guia de cookies da ANPD. |
| 24/09/2026 | Criação: pesquisas de concorrentes, APIs das plataformas, MCP/protocolos, produtos DMS no disco, 49 skills de marketing; versões via npm. |
| 24/09/2026 | §13: matriz de IdP (12 opções) contra a spec MCP 2026-07-28, KEK e âncora de auditoria. §14: SDKs de IA, feature flags, observabilidade, supply chain e evals. |
| 24/09/2026 | §15: validação da stack (Nest 12, TS 6×7, Next 16.3, React 19.3, Tailwind 4.3, Drizzle, pg-boss 12, Supabase PG 17, OTel, pnpm 12, Turborepo 2.11). |
| 25/09/2026 | §16: padrões de interface de agentes (HubSpot Agent Hub, Triple Whale Moby Automations, Klaviyo Composer, Linear Agent) e suporte de plataforma (View Transitions, `<ViewTransition>` do React 19.3, `@starting-style`, `light-dark()`, container queries, `inert`, animação por rolagem) para o modelo de interface (`docs/ux-modelo-interface.md`). |
| 25/09/2026 | §17: segundo fator (NIST SP 800-63B-4, Logto), guarda de registros (Marco Civil art. 15), cabeçalhos `Deprecation`/`Sunset` (RFC 9745/8594), versões da Meta divergentes entre fontes, geração de imagem e vídeo no AI SDK e mercado de modelos de imagem (ADR-013 a ADR-016). |
| 25/09/2026 | §17.5: acesso delegado no mercado (níveis e convite do Google Ads, conta de administrador, parceiros da Meta, proprietário principal do Perfil da Empresa) para o ADR-017. |
| 25/09/2026 | §6.1: verificação legal para os documentos jurídicos (LGPD e Lei 15.352/2026, Res. ANPD 2, 15, 18, 19 e 32, Marco Civil, CDC/STJ, ECA Digital, PL 2338, TSE 23.755/2026, Meta, Google Uso Limitado, WhatsApp); corrigidos §2.4, §6 e §17.2. |
| 28/09/2026 | §2.1: passos e armadilhas da configuração do Facebook Login for Business (MANAGE por padrão nas tarefas do ativo; variação e expiração não mudam depois). §3.1: níveis de acesso do Google Ads pelo projeto (Explorer automático em ~1 min, Básico exige verificação da marca) e chave do cliente OAuth só na criação. Observado ao configurar os apps do Liame com o dono. |
| 26/09/2026 | §2.1 e §3.1 reconferidos para o plano da A2: Meta v26.0 é a mais nova nas duas tabelas (divergência resolvida); Google Ads segue na major v25, com menores v25.1 e v25.2 (a "cadência mensal" é de versões menores). |
| 26/09/2026 | §17.1: tela de entrada e de código (NIST 800-63B-4 §3.1.1.2 e §3.1.4.2, WCAG 2.2 SC 3.3.8, Google, Stripe), para o protótipo das telas de entrada. |
| 26/09/2026 | §15.1: imagem base por digest, Syft, Grype, `pnpm sbom`/`deploy` e Semgrep/zizmor locais no Windows (E9). |
| 26/09/2026 | §15.1: OpenTelemetry Collector contrib 0.161 (validação, `redaction`, checksum por arquivo) (E8). |
| 26/09/2026 | §13.3: API do Rekor v2 (hashedrekord v0.0.2, `integratedTime` sempre 0, URL por SigningConfig) e TSA pública da Sigstore (E3). |
| 26/09/2026 | §15.1: Standard Webhooks (vetor oficial conferido), corpo cru no Nest 12 e `lookup` do Node (E5). |
| 25/09/2026 | §15.1: resultados do spike A0-3 medidos no código (inspeção dos `.d.ts` instalados, build e execução): server em ESM, OTel sem hook de loader, APIs reais do Nest 12, swagger 12, pg-boss 12, MCP 2.1 e AI SDK 7, comportamento do pnpm 12. |

**Fontes principais:**

- **Meta:**
  - developers.facebook.com/docs/resp-plat-initiatives/data-handling-questions/questions-preview (perguntas de tratamento de dados, 30/09/2026)
  - developers.facebook.com/docs/graph-api/changelog/versions
  - …/marketing-api/overview/rate-limiting
  - developers.meta.com/blog/updates-to-ads-management-standard-access-feature
  - facebook.com/business/news/meta-ads-ai-connectors
  - …/instagram-platform/content-publishing
  - …/whatsapp/pricing
  - …/threads/overview
  - …/instagram/ads-api/guides/url-tags-for-tracking · …/marketing-api/reference/ad-asset-feed-spec-link-url (F5)
  - facebook.com/business/ads-guide (imagem no Feed e nos Stories) · …/marketing-api/reference/ad-account/campaigns, adsets, adimages, adcreatives e ads · …/marketing-api/creative/advantage-creative/get-started · about.fb.com/news/2025/02/gen-ai-transparency-metas-ads-products (P10 e X5)
  - …/marketing-api/reference/ad-creative-object-story-spec · …/reference/ad-creative-link-data · …/reference/ad-creative-link-data-call-to-action · …/marketing-api/ad-creative/messaging-ads/click-to-whatsapp · developers.facebook.com/docs/instagram/ads-api/guides/pages-ig-account · developers.facebook.com/docs/permissions (X5, 05/10/2026)
- **Google:**
  - developers.google.com/google-ads/api/docs/api-policy/access-levels
  - developers.google.com/identity/protocols/oauth2 (vencimento do refresh token) · …/oauth2/production-readiness/overview · support.google.com/cloud/answer/15549945 (Manage App Audience) · …/7454865 (Unverified apps) · …/13464323 (quando a verificação não é exigida), 05/10/2026
  - …/release-notes
  - …/sunset-dates
  - github.com/googleads/google-ads-mcp
  - ads-developers.googleblog.com/2026/05/changes-to-offline-click-conversion.html
  - developers.google.com/data-manager
  - developers.google.com/analytics/devguides/reporting/data/v1/quotas
  - developers.google.com/my-business/content/prereqs
  - developers.google.com/youtube/v3/revision_history
  - developers.google.com/google-ads/api/docs/ads/upgraded-urls/serving-url-rules · support.google.com/google-ads/answer/9054021 · …/6305348 (F5)
- **TikTok:**
  - developers.tiktok.com/docs/en/content-sharing-guidelines
  - ads.tiktok.com/business/en/blog/tiktok-agentic-hub-ai-agents-skills-mcp
- **LinkedIn:** learn.microsoft.com/en-us/linkedin/marketing/increasing-access
- **MCP:**
  - modelcontextprotocol.io/specification/2026-07-28/changelog
  - …/basic/authorization
  - …/basic/security_best_practices
  - github.com/modelcontextprotocol/typescript-sdk
- **OWASP:**
  - genai.owasp.org (LLM 2025, Agentic 2026)
  - owasp.org/www-project-mcp-top-10
- **Protocolos:**
  - standardwebhooks.com
  - datatracker.ietf.org (Idempotency-Key, RateLimit headers, OAuth 2.1, CIMD)
- **Brasil:**
  - planalto.gov.br (LGPD)
  - gov.br/anpd (guia de legítimo interesse)
  - conar.org.br · conar.org.br/noticias/guia-de-marketing-e-publicidade-por-influenciadores-digitais (guia de 2026; IA no item 1.3.1)
  - conar.org.br/codigos?section=codigo (Código Brasileiro de Autorregulamentação Publicitária, edição 2025: arts. 27, 32 e 37; Anexos "A", "F", "H", "P" e "T") · transparency.meta.com/policies/ad-standards/restricted-goods-services/alcohol
  - www2.camara.leg.br/legin/fed/lei/1998/lei-9610-19-fevereiro-1998-365399-normaatualizada-pl.html (Lei 9.610, art. 11)
  - o anúncio de bebida alcoólica (§6.4, 07/12/2026): planalto.gov.br/ccivil_03/leis/l9294.htm · …/decreto/d2018.htm · …/_ato2007-2010/2008/lei/l11705.htm · …/_ato2007-2010/2007/decreto/d6117.htm · …/_ato2023-2026/2025/decreto/d12709.htm · …/leis/l8069.htm (ECA) · …/leis/l8078compilado.htm (CDC) · …/_ato2023-2026/2025/lei/l15211.htm (ECA Digital) · conar.org.br/codigos?section=codigo (Anexos "A", "P" e "T"; Resoluções 01, 02 e 03 de 2008) · transparency.meta.com/policies/ad-standards/restricted-goods-services/alcohol · transparency.meta.com/policies/community-standards/restricted-goods-services/ (não lida, [NC]) · help.instagram.com/853772598370828 (não abriu, [NC]) · whatsappbusiness.com/pt-br/policy/ · support.google.com/adspolicy/answer/6012382 · support.google.com/adspolicy/answer/15416897 · support.google.com/google-ads/answer/15864837 · developers.google.com/ads/blog/posts/2025/08/unlocking-enhanced-performance-max
  - sorteio, entrega e avaliação (§6.5, 20/12/2026): planalto.gov.br/ccivil_03/leis/l5768.htm · …/_ato2011-2014/2011/lei/l12436.htm · gov.br/fazenda › Secretaria de Prêmios e Apostas › Promoção Comercial (a página e as perguntas frequentes) · support.google.com/contributionpolicy/answer/7400114 · support.google.com/business/answer/14114287
  - facebook.com/business/help/167836590566506
  - support.google.com/adspolicy/answer/6014595
- **Mercado:**
  - mlabs.com.br/precos
  - reportei.com/planos-e-precos
  - rdstation.com/planos
  - brendi.com.br/trafego-pago
  - tintim.app
  - metricool.com/pricing
  - bir.ch/pricing
  - madgicx.com/pricing
  - otempo.com.br (iFood Toqan, 17/09/2026)
  - forbes.com.br (ChatGPT Ads BR)
- **Acesso, dados, APIs e mídia (§17):**
  - pages.nist.gov/800-63-4/sp800-63b/authenticators/
  - docs.logto.io/end-user-flows/mfa
  - rfc-editor.org/rfc/rfc9745 · RFC 8594
  - ai-sdk.dev/docs/ai-sdk-core/video-generation
  - cometapi.com/ai-image-api-pricing · buildmvpfast.com/api-costs/ai-image (secundárias)
  - developers.openai.com (imagem: modelos, preço e uso dos dados) · openai.com/policies/services-agreement · ai.google.dev (imagem: modelos, preço e SynthID) · docs.bfl.ai/quick_start/pricing · bfl.ai/legal/flux-api-service-terms (05/10/2026)
  - docs.aws.amazon.com/AmazonS3/latest/userguide/default-encryption-faq.html · …/using-presigned-url.html · supabase.com/docs/guides/storage/s3/compatibility · …/storage/s3/authentication · …/storage/uploads/file-limits · …/storage/pricing · supabase.com/docs/guides/platform/backups · developers.cloudflare.com/r2/pricing · …/r2/reference/data-location · pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/sa-east-1/index.json · …/aws/AWSDataTransfer/current/sa-east-1/index.json · aws.amazon.com/blogs/aws/aws-free-tier-data-transfer-expansion-100-gb-from-regions-and-1-tb-from-amazon-cloudfront-per-month · backblaze.com/cloud-storage/pricing · backblaze.com/docs/cloud-storage-data-regions (§17.6, 05/10/2026)
  - modeloinicial.com.br/lei/L-12965-2014/marco-civil-internet/art-15 (secundária; o Planalto não respondeu)
  - support.google.com/google-ads/answer/9978556 (níveis) · …/7456532 (propriedade na conta de administrador) · …/7459601 (vínculo)
  - facebook.com/business/help/708679622611131 (parceiros da Meta)
  - support.google.com/business/answer/3403100 (proprietários e administradores do Perfil da Empresa)
- **Interface (§16):**
  - hubspot.com/spotlight
  - triplewhale.com/blog/moby-2-media-buying-automations
  - help.klaviyo.com/hc/en-us/articles/52230280693403
  - linear.app/changelog/2026-03-24-introducing-linear-agent
  - react.dev/blog/2026/09/09/react-19-3 · github.com/react/react/issues/37614
  - web-platform-dx.github.io/web-features-explorer (view-transitions, starting-style, light-dark, container-queries, inert, scroll-driven-animations)
  - knowledge.hubspot.com/ai/use-breeze-assistant (conversa, citações e fontes; 16/09/2026)
  - help.shopify.com/en/manual/shopify-admin/productivity-tools/sidekick · shopify.com/blog/admin-new-look (24/09/2026)
  - business.google.com/us/accelerate/announcements/google-ai-advisors-agentic-tools-to-drive-impact-and-insights (11/2025)
  - intercom.com/changes/en/96733-let-your-customers-know-they-re-speaking-with-an-ai-agent (11/07/2025)
  - mediapost.com/publications/article/414547 (Meta AI Business Assistant, 24/04/2026; secundária) · kb.triplewhale.com (Moby; lida só pelo resumo da busca)
  - knowledge.hubspot.com/branding/set-up-brand-voice-using-ai (14/09/2026) · community.hubspot.com/t/june-2026-product-updates/151744 (lida pelo resumo da busca)
  - help.klaviyo.com/hc/en-us/articles/35873068949147 (06/08/2025) · jasper.ai/blog · canva.com/help/brand-voice (secundárias)
  - support.google.com/google-ads/answer/10276359 (aplicar recomendações automaticamente) · hubspot.com/spotlight (Agent Hub)
  - salesforce.com/news/press-releases/2025/06/23/agentforce-3-announcement · fin.ai (secundárias para métricas)
  - planalto.gov.br/ccivil_03/leis/2002/l10607.htm · planalto.gov.br/ccivil_03/_ato2023-2026/2023/lei/l14759.htm (feriados nacionais)
  - blackfriday.com.br (data da Black Friday de 2026, secundária)
  - facebook.com/business/ads/meta-advantage-plus/creative · support.google.com/google-ads/answer/16456563 (Asset Studio) · …/17140115 (rótulo de IA) · experienceleague.adobe.com/en/docs/genstudio-for-performance-marketing/user-guide/guidelines/brand-validation · blog.google/innovation-and-ai/models-and-research/google-labs/pomelli (P10)
  - help.shopify.com/en/manual/reports-and-analytics/shopify-reports/overview-dashboard · shopify.dev/docs/api/shopifyql/latest/web-components/metric-card · plausible.io/docs/guided-tour · support.google.com/analytics/answer/9443595 · nngroup.com/articles/dashboards-preattentive (07/10/2026); support.stripe.com/questions/dashboard-home-page-charts-for-business-insights · kb.triplewhale.com/en/articles/5725275 · en.wikipedia.org/wiki/Bullet_graph · macworld.com/article/233093 (secundárias, pela busca)
- **Cobrança do Liame (§18, 22/10/2026):**
  - bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf (versão 1.3) · Resolução BCB nº 482, de 05/06/2025 (bcb.gov.br/estabilidadefinanceira/exibenormativo) · normativos.bcb.gov.br/Votos/BCB/202568/Voto_do_BC_68_2025.pdf · bcb.gov.br/content/estabilidadefinanceira/pix/relatorio_de_gestao_pix/relatorio_gestao_pix_2026.pdf
  - brasilapi.com.br/api/cnpj/v1 (dados abertos da Receita; secundária)
  - gov.br/nfse/pt-br/biblioteca/documentacao-tecnica (documentação atual e manual dos contribuintes das APIs) · carioca.rio/servicos/iss-emissao-de-nota-fiscal-eletronica-nota-carioca · convergenciadigital.com.br e portalspedbrasil.com.br (o decreto e a portaria do Rio; secundárias)
  - mercadopago.com.br/developers/pt/docs/llms.txt · …/docs/subscriptions (visão geral, pagamentos autorizados, PCI, webhooks) · mercadopago.com.br/ajuda/33399 · mercadopago.com.br/ajuda/termos-e-condicoes_300 · mercadopago.com.br/blog (pix-automatico-reduzir-inadimplencia, pix-automatico-inadimplencia-manutencao-reparos, como-receber-pagamentos-recorrentes)
  - developer.pagbank.com.br (pagamentos-recorrentes, criar-assinatura, criptografia-e-chave-publica, retentativas-assinaturas, confirmar-autenticidade-da-notificacao, validacao-de-autenticidade) · pagbank.com.br/para-seu-negocio/online-integracao/pagamento-recorrente · pagbank.com.br/para-seu-negocio/online/checkout · pagbank.com.br/sobre/contrato-de-servicos
  - docs.asaas.com (pix-automatico, faq-2, automatic-pix, pci-dss-1, notas-fiscais, sobre-os-webhooks) · asaas.com/precos-e-taxas · asaas.com/nota-fiscal · central.ajuda.asaas.com (termos, privacidade e acordo de tratamento de dados)
  - dev.efipay.com.br/docs/api-pix/pix-automatico · …/api-pix/webhooks · …/api-cobrancas (assinatura, cartão, notificações) · sejaefi.com.br/tarifas · sejaefi.com.br/termos-e-contratos
  - dev.iugu.com (Pix Automático, assinaturas, gatilhos) · iugu.com/planos · iugu.com/juridico/contrato · iugu.com/juridico/comunicado
  - vindi.com.br/precos · blog.vindi.com.br/pix-automatico · app.vindi.com.br/api/v1/docs · atendimento.vindi.com.br (webhooks, NFe.io) · vindi.com.br/nossos-contratos-e-politicas · lwsa.tech/politicas
  - docs.pagar.me (assinaturas, nfeio, webhooks) · pagar.me/ofertas · docs.stone.com.br/aviso-de-privacidade
  - docs.stripe.com/payments/pix · stripe.com/br/pricing · docs.stripe.com/webhooks · stripe.com/br/legal/dpa · support.stripe.com (nota fiscal)
  - a API do Asaas (§18.5, 23/10/2026): docs.asaas.com (autenticação, chaves de API, rate e quota limit, cobrança duplicada após retry, criar cliente, notificações, criar cobrança, QR Code do PIX, excluir cobrança, cobranças via cartão, redirecionamento após o pagamento, criar checkout, checkout com assinatura recorrente, PCI-DSS, criar assinatura, FAQ de assinaturas, atualizar assinatura, eventos de cobrança, criar webhook pela API, tipos de envio, penalização de filas, FAQ de webhooks, IPs oficiais, estornar cobrança, estornos, confirmar pagamento, cartão de teste, aprovar conta, agendar nota fiscal, webhook de notas) · central.ajuda.asaas.com (artigos 31972480144795, 54672181332379, 54672193044251, 52780781880731, 54592434104091 e 53177331159835)
  - tempo de mercado e porte: asaas.com/sobre-nos · sejaefi.com.br/sobre-o-efi-bank · iugu.com/sobre-a-iugu · vindi.com.br/sobre · ri.lwsa.com.br (release do 2º trimestre de 2026) · pagar.me · docs.stone.com.br (balanço da Stone Instituição de Pagamento de 2025) · resultados do 2º trimestre de 2026 da StoneCo e do PagBank · investors.pagbank.com · sec.gov (MercadoLibre: 10-K de 2012 e carta do 2º trimestre de 2026) · stripe.com/br/newsroom/news/stripe-2025-update · bloomberglinea.com.br, startups.com.br e baguete.com.br (secundárias)

---

## 13. Identidade, chave mestra e âncora

*Verificado em 24/09/2026. Decisões nos ADR-009 e ADR-011.*

### 13.1 Servidor de autorização para MCP (DMS ID)

- **O DMS ID no ar (Hub DMS, F2, 16/10/2026)** [O] *(conferido na descoberta OIDC e nas chaves públicas, 16/10/2026)*: Logto OSS 1.44.0 na VPS do Brasil, emissor `https://id.dmstecnologias.com/oidc` (o `iss` dos tokens; chaves em `<emissor>/jwks`, EC P-384 com `kid`, assinatura ES384); o painel fica atrás do Cloudflare Access. O aplicativo de produto pede o token por **client credentials** em `<emissor>/token` (segredo do aplicativo com Basic, `resource` = o recurso do produto, `scope` = as permissões); o token vem com `typ: at+jwt`, `aud` = o recurso e `scope` separado por espaço, e o Logto o emite para qualquer recurso, até sem permissão (`scope` vazio): quem confere a permissão é o produto. No Liame, o cliente é o do pacote comum do hub (`connectors/dms/integracao-dms.ts`, 0.3.0 desde 17/10/2026; a parte do DMS ID é a mesma da 0.2.1), preso ao `/token` do emissor configurado.
- **O serviço do hub da DMS (Hub DMS, F2, A4, 17/10/2026)** [O] *(contrato em `docs/console-hub.md` do repositório do hub, conferido no código do serviço em 17/10/2026)*: `https://hub.dmstecnologias.com`, recurso `https://hub.dmstecnologias.com/api/v1` no DMS ID, com as permissões `registro.enviar` e `parada.ler`. O produto entra com o token do próprio aplicativo (o produto sai do aplicativo do token, nunca do corpo) e manda: o registro das chamadas que recebe numa porta (`POST /api/v1/registro`, lote de até 500), os erros (`POST /api/v1/erros`, até 200, sem dado pessoal; o mesmo `evento_id` não conta duas vezes; o hub agrupa pela assinatura e guarda 90 dias) e a batida (`POST /api/v1/batida`, a versão no ar); lê a lista de parada (`GET /api/v1/parada`, com ETag: 304 sem mudança). Até 600 chamadas por minuto por produto; corpo até 512 kB. No Liame, o cliente é o `ClienteHub` do pacote 0.3.0 (`connectors/dms/hub.ts`), desligado por padrão (`HUB_LIGADO`).
- **O que a spec MCP 2026-07-28 exige do AS** [O]:
  - **MUST:** OAuth 2.1; discovery (RFC 8414 ou OIDC) com `code_challenge_methods_supported`; `redirect_uri` exato; rotação de refresh token de cliente público.
  - **SHOULD:** **CIMD** (`client_id_metadata_document_supported`; draft IETF -02) e **RFC 9207** (vira MUST numa próxima revisão).
  - **DCR:** MAY e **deprecado**.
  - **RFC 8707:** o cliente sempre envia `resource` e o servidor MCP valida o `aud`. Um AS sem 8707 funciona fixando o `aud` por scope, mas **não fica conforme**.
  - **Extensões:** EMA/ID-JAG estável; client credentials (M2M) em draft.
- **Matriz (✅ sim · ⚠️ parcial ou experimental · ❌ não):**

  | AS | 8707 | 9207 | CIMD | M2M | Região BR | Nota |
| --- | --- | --- | --- | --- | --- | --- |
  | **Logto OSS** (MPL-2.0) | ✅ nativo | ✅ | ✅ (v1.43; sem política de admissão documentada) | ✅ | self-host | sem DCR; base `oidc-provider` |
  | Keycloak 26.7 | ⚠️ experimental | ✅ | ⚠️ experimental | ✅ | self-host | CNCF, certificado; CVE-2026-18963 (CVSS 9.1) corrigida na 26.7.2 |
  | Descope | ✅ | n/c | ✅ GA | ✅ (US$2 por mil excedente) | ✅ só Growth (US$799) | DCR ligado por padrão |
  | WorkOS | ✅ | n/c | ✅ | ✅ (preço n/c) | ❌ EUA | melhor DX |
  | Auth0 | ✅ toggle | ✅ | ⚠️ manual | ✅ US$0,004 por token | ❌ | ≈ US$1.400/mês no porte |
  | Clerk | ⚠️ | n/c | ✅ GA (09/2026) | ❌ proprietário | ❌ | — |
  | Stytch (Twilio) | ⚠️ | ✅ | ⚠️ beta | ✅ US$0,005 por token | ❌ | — |
  | Zitadel · Ory · authentik | ❌ | ❌ | ❌ | ✅ | self-host | fora para MCP hoje |
  | Supabase Auth OAuth Server | ❌ | ❌ | ❌ | ❌ | ✅ | beta; `aud` fixo |
  | `oidc-provider` custom | ✅ | ✅ | ⚠️ experimental | ✅ | self-host | certificado FAPI 2.0; **mantenedor único** |

- **LGPD:** identidade hospedada nos EUA exige cláusulas-padrão (Res. ANPD 19/2024; prazo encerrado em 23/08/2025). A UE tem adequação (Res. ANPD 32/2026).

### 13.2 Chave mestra (KEK)

- **AWS KMS sa-east-1:**
  - ≈ US$1–4/mês;
  - 5–20 ms;
  - HSM FIPS 140-3 nível 3;
  - CloudTrail registra Decrypt por padrão;
  - rotação automática.
- **GCP Cloud KMS:** mais barato, mas o log de cifrar/decifrar vem desligado por padrão e é pago.
- **Vault/OpenBao Transit:** operação alta (unseal, HA).
- **Infisical, Doppler, 1Password:** são cofres; a KEK chega em claro ao app.
- **Supabase Vault não atende:** quem tem SQL lê `vault.decrypted_secrets`, e a Management API devolve a chave raiz.
- **KEK por tenant** (crypto-shredding) na AWS custa cerca de US$1/chave/mês.

### 13.3 Âncora da auditoria

- **S3 Object Lock compliance mode** [O]: nem o root apaga (avaliado pela Cohasset para SEC 17a-4). Versões novas e delete markers ainda podem ser criados, então o verificador aceita só a primeira versão do dia.
- **Sigstore Rekor:** público e permanente; detecta equivocação do operador.
  - Aceita **ECDSA P-256 ou Ed25519ph, não Ed25519 puro**.
  - A v2 não fornece tempo, então exige carimbo RFC 3161.
  - **Rekor v2 (rekor-tiles), API** [O, CLIENTS.md do sigstore/rekor-tiles, 26/09/2026]: `POST /api/v2/log/entries` com `{"hashedRekordRequestV002": {"digest": <base64 do SHA-256 do artefato>, "signature": {"content": <base64>, "verifier": {"publicKey": {"rawBytes": <base64 da chave pública DER>}, "keyDetails": "PKIX_ECDSA_P256_SHA_256"}}}}`. Resposta: `TransparencyLogEntry` (`logIndex`, `logId.keyId`, `kindVersion`, `integratedTime`, `inclusionProof`, `canonicalizedBody`). **`integratedTime` é sempre 0** e deve ser ignorado. Tipos aceitos só `hashedrekord` e `dsse`. Pedir tempo limite de 20 s ou mais (a v2 agrupa pedidos).
  - **URL do log v2** [O, README do rekor-tiles, 26/09/2026]: a instância ativa é `https://log2025-1.rekor.sigstore.dev`, mas o shard muda (uma instância nova em 2026); os clientes devem descobrir a URL pelo `SigningConfig` (TUF, `rekorTlogUrls`). Não fixar no código: vai por configuração.
  - **TSA pública da Sigstore** [O, docs.sigstore.dev e sigstore/timestamp-authority, 26/09/2026]: `https://timestamp.sigstore.dev/api/v1/timestamp` (RFC 3161, política RFC 3628, estrutura RFC 5816). Outras públicas: timestamp.githubapp.com, FreeTSA, DigiCert.
- **R2 Bucket Locks não é compliance mode:** quem tem o token de configuração remove a trava.
- **OpenTimestamps:** biblioteca JS parada desde 2021.
- **Validade jurídica:** presunção de veracidade só com certificado ICP-Brasil (MP 2.200-2/2001, art. 10 §1º): e-CNPJ + ACT (ex.: Prodesp, R$0,06 por carimbo).

---

## 14. SDKs de IA, flags, observabilidade e supply chain

*Verificado em 24/09/2026. Decisões nos ADR-006, ADR-010 e ADR-012.*

### 14.1 SDKs de IA

*Versões publicadas em 02/10/2026 (`npm view`): `ai` 7.0.127 · `@ai-sdk/anthropic` 4.0.71 · `@ai-sdk/otel` 1.0.127 · `@anthropic-ai/sdk` 0.131.0 · `promptfoo` 0.123.1. O AI SDK segue na série 7; o texto abaixo é o de 24/09/2026.*

- **Vercel AI SDK 7** (`ai` 7.0.113, Apache-2.0):
  - GA em 25/06/2026; **só ESM e Node ≥ 22**; um major a cada ~6 meses.
  - Traz structured output (Standard Schema), tools paralelas, streaming, MCP client (`@ai-sdk/mcp`), embed, rerank, `needsApproval` e **OTel `gen_ai.*` nativo** (`@ai-sdk/otel`).
  - **Não reporta custo em US$.**
  - Model id em string cai no **Vercel AI Gateway** → usar `createProviderRegistry`.
  - O `WorkflowAgent` depende do Workflow 5 (beta).
- **`@anthropic-ai/sdk` 0.128:**
  - `messages.parse` + `zodOutputFormat` (GA); tool runner em beta, sequencial por padrão.
  - Prompt caching: escrita a 1,25× (5 min) ou 2× (1 h); leitura a 0,1×.
  - **Batch −50%** (100 mil requisições, 256 MB, 24 h); MCP connector em beta.
- **`openai` 7.23:** v7 em 27/07/2026 (Node 22); `responses.parse`; Standard Schema desde a 6.49.
- **`@openai/agents` 0.18:** HITL mais maduro (`needsApproval`, `RunState`), mas o **tracing padrão manda dados para a OpenAI** (`OPENAI_AGENTS_DISABLE_TRACING=1`).
- **`@google/genai` 2.24:** JSON Schema; a 3.0 vai exigir Node 22.
- **LiteLLM:** as versões 1.82.7 e 1.82.8 no PyPI saíram comprometidas em 24/03/2026. **OpenRouter:** taxa de 5,5%.
- **Semconv GenAI do OTel:** ainda em *Development* (repo `semantic-conventions-genai`, sem release).

### 14.2 Feature flags

- **OpenFeature:** CNCF Incubating; `server-sdk` 1.23.0; `nestjs-sdk` 0.2.7 (0.x); OFREP para o front.
  - **OFREP** [O, open-feature/protocol `service/openapi.yaml`, 26/09/2026]: `POST /ofrep/v1/evaluate/flags/{key}` e `POST /ofrep/v1/evaluate/flags` (lote), corpo `{context: {targetingKey, ...}}`. Sucesso: `key`, `value`, `reason` (STATIC, TARGETING_MATCH, SPLIT, DISABLED, UNKNOWN), `variant`, `metadata`; lote: `{flags: [...]}`. Erro: `key`, `errorCode` (PARSE_ERROR, TARGETING_KEY_MISSING, INVALID_CONTEXT, GENERAL, FLAG_NOT_FOUND), `errorDetails`. Lote com `ETag` e `If-None-Match` → 304.
  - `server-sdk` 1.23.0 tem peer `@openfeature/core` ^1.12.0 (1.12.0, 28/07/2026); licença Apache-2.0 [O, npm, 26/09/2026].
- **Unleash OSS:** 1 projeto e **2 ambientes**; Enterprise a US$75/seat.
- **GrowthBook** exige MongoDB. **Flagsmith** é BSD-3 sobre Postgres. **Flipt v2** é fair source e baseado em Git.
- **PostHog:** self-host sem suporte oficial.

### 14.3 Observabilidade

- **Grafana Cloud Free:**
  - 10 mil séries, 50 GB de logs, 50 GB de traces, 14 dias;
  - **tem região Brasil**;
  - Pro a US$19 + ~US$0,50/GB.
- **SigNoz:** cloud a US$49; self-host exige ≥ 4 GB e ClickHouse.
- **Sentry:** Team a US$26; ingestão OTLP em beta.
- **Langfuse** (comprado pela ClickHouse em 16/01/2026):
  - Hobby US$0;
  - OTLP por HTTP em `/api/public/otel`;
  - self-host exige ≥ 4c/16 GB (Postgres, ClickHouse, Redis, S3).
- **Phoenix:** ELv2, contêiner único. **OpenLIT:** Apache-2.0.
- **Helicone em modo manutenção** (comprado pela Mintlify em 03/2026).

### 14.4 Supply chain (GitHub Free, repo privado)

- **Grátis:** dependency graph, Dependabot alerts, security updates e version updates (cooldown padrão de 3 dias desde 14/07/2026).
- **Pago:** secret scanning, push protection, CodeQL e upload de SARIF em repo privado (US$19–30/committer).
- **A licença do CodeQL CLI proíbe** uso em código fechado sem GHAS.
- **Actions:** 2.000 min/mês; política de pin por SHA disponível desde 08/2025.
- **Ferramentas livres:**
  - osv-scanner v2.6.0;
  - gitleaks v8.30.1 (CLI MIT; a action tem licença própria) e Betterleaks v1.8.1;
  - TruffleHog v3.97.9 (AGPL);
  - Semgrep CE v1.178 (a `semgrep-action` foi arquivada);
  - zizmor v1.30.1;
  - Syft v1.52 e `pnpm sbom`;
  - Grype v0.119.
- **Incidente Trivy 19/03/2026** (v0.69.4 maliciosa; tags da `trivy-action` sequestradas; GHSA-69fq-xp46-6x23) → só fixado por SHA ou digest.
- **pnpm 12:** `minimumReleaseAge` (1 dia por padrão), `trustPolicy: no-downgrade`, `blockExoticSubdeps`, `allowBuilds`.
- **Evals:**
  - **promptfoo** 0.123.1: MIT, **comprado pela OpenAI** (09/03/2026); exit 100 quando falha; `PROMPTFOO_PASS_RATE_THRESHOLD`; desligar telemetria.
  - **Inspect:** Python, forte em agentes.
  - **Braintrust:** Pro a US$249.

---

## 15. Validação da stack (detalhes)

*Verificado em 24/09/2026 (release notes, docs, `npm pack` e teste local de compilação). Decisão no ADR-001.*

- **NestJS 12** (27/08/2026):
  - Pacotes oficiais em **ESM** (`"type":"module"`). App CommonJS funciona via `require(esm)`.
  - Node 20.19+, 22.12+ ou 24+. A CLI exige 22.22.3+, 24.15+ ou 26+.
  - **Standard Schema nativo:** `@Body/@Query/@Param({ schema })` + `StandardSchemaValidationPipe` (de `@nestjs/common`) + `StandardSchemaSerializerInterceptor`. Convive com o `ValidationPipe` de class-validator.
  - O `@nestjs/config` também valida por Standard Schema.
  - Projeto novo usa Vitest e oxlint; Rspack é o bundler padrão de monorepo.
  - O Jest só carrega o Nest 12 a partir da v24.9.
- **@nestjs/swagger 12:**
  - **O padrão ainda gera OpenAPI 3.0.0.** O 3.1 é opt-in com `setOpenAPIVersion('3.1.0')`, que normaliza nulos e aceita `webhooks`.
  - Schemas com Standard JSON Schema (o Zod 4 "classic" implementa) entram no documento.
- **TypeScript:**
  - **6.0** (23/03/2026): última versão em JS. Novos defaults: `strict`, `module esnext`, `target es2025`, **`types: []`**, `noUncheckedSideEffectImports`. Deprecados: `moduleResolution node`, `baseUrl` e outros.
  - **7.0** (08/07/2026, em Go): 8–12× mais rápido, mas **sem API programática** (volta na 7.1). A CLI do Nest recusa com mensagem oficial.
  - Os decorators legados e `emitDecoratorMetadata` funcionam no 6 e no 7 (teste local).
- **Next.js 16.3:**
  - Turbopack padrão (config `webpack` custom faz o build falhar).
  - **`middleware` → `proxy.ts`**, só em runtime Node; validar auth em cada Server Function.
  - `cacheComponents` com `'use cache'`, `cacheLife` e `cacheTag` estáveis; `revalidateTag` exige 2º argumento.
  - APIs de request só assíncronas. `next lint` removido.
  - React Compiler estável, mas desligado.
  - Instrumentação por `instrumentation.ts`, com `NodeSDK` só quando `NEXT_RUNTIME === 'nodejs'`.
  - `outputFileTracingRoot` no standalone de monorepo.
- **React 19.3** (09/09/2026): `<ViewTransition>` e Fragment Refs estáveis; Trusted Types; sem quebras.
- **Tailwind 4.3:**
  - `@import "tailwindcss"` + `@theme`. **`@theme inline` para tokens que apontam para outras variáveis** (semânticos e tema escuro). `@utility` para utilitários próprios.
  - Dark manual: `@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *))`.
  - Monorepo: `@source "../../packages/ui/src"`.
  - Renomes: `shadow-sm` → `shadow-xs`, `rounded-sm` → `rounded-xs`, `outline-none` → `outline-hidden`; `ring` passou a ter 1px.
- **Drizzle:**
  - **0.45.3** estável; 1.0 em RC (rc.4, 27/06), sem data de GA.
  - O 1.0 remove o RQB v1 (`db.query` antigo), troca o `casing` global, muda a pasta de migrations (v3), troca `.enableRLS()` por `withRLS()`, e o `drizzle-zod` vira `drizzle-orm/zod`.
  - O 0.45 já tem `pgPolicy`, `pgRole().existing()`, `.enableRLS()` e `drizzle-orm/supabase`.
- **pg-boss 12.34:**
  - Node 22.12+ e PG 13+.
  - Políticas `standard`, `short`, `singleton`, `stately`, `exclusive`, `key_strict_fifo`.
  - **Envio transacional** com `db: fromDrizzle(tx, sql)`.
  - **`group` + `groupConcurrency`** (global).
  - `flow()` como DAG; DLQ com `redrive`; cron e RRULE.
  - Retenção padrão de 14 dias.
  - **O LISTEN precisa de conexão direta ou em modo sessão.**
- **Supabase:**
  - **Postgres 17** padrão; sa-east-1.
  - Conexão direta em IPv6 (o add-on IPv4 não é dual-stack). Supavisor em sessão na porta 5432 ou em transação na 6543 (sem prepared statements); pooler dedicado nos planos pagos.
  - Limites (diretas / pooler): Micro 60/200; Small 90/400; Medium 120/600.
  - **Tabelas novas não ficam expostas na Data API** (padrão desde 30/05/2026; vale para todos em 30/10/2026).
  - pgmq não tem retry, DLQ, cron nem DAG, então não substitui o pg-boss.
  - pg_cron: no máximo ~8 jobs simultâneos.
- **OpenTelemetry JS:**
  - Traces e métricas estáveis; logs em desenvolvimento.
  - ESM exige `--import` + `--experimental-loader=@opentelemetry/instrumentation/hook.mjs`.
  - A instrumentação `http` 0.222 emite **só** as convenções estáveis.
  - **`instrumentation-nestjs-core` 0.68 não cobre o Nest 12** (PR #3733 mesclado, ainda sem release).
  - Manter `enhancedDatabaseReporting` desligado (LGPD).
- **pnpm 12** (26/08/2026):
  - Node 22+, ESM.
  - Configuração no `pnpm-workspace.yaml`; `allowBuilds`.
  - **`minimumReleaseAge` de 1 dia**, `blockExoticSubdeps` e `strictDepBuilds` por padrão.
- **Turborepo 2.11** (18/09/2026):
  - `envMode` estrito.
  - Pacote consumido pelo Nest precisa ser compilado.
  - O exemplo oficial ainda usa pnpm 11.25.
- **Node 24** entra em manutenção em 20/10/2026. O **Node 26 vira LTS em 28/10/2026**.

### 15.1 Medido no spike A0-3 (25/09/2026)

*Fonte: os `.d.ts` e o código dos pacotes instalados, `nest build`/`next build` e execução do `dist` no Node 22.23 (Windows) e em checkout limpo. Confiança [O] para o que foi executado. Decisão no ADR-001; erros em `ERROS-CONHECIDOS.md` (ERR-001 a ERR-006).*

- **Formato de módulo:** server CommonJS + pacotes internos ESM = cópia dupla de dependência publicada nos dois formatos (`drizzle-orm`: TS2345 no build). **Tudo ESM** resolve. `require(esm)` funciona sem aviso no Node 22.23 para Nest 12, AI SDK 7 e pg-boss 12.
- **Pacotes só ESM:** `@nestjs/*` 12 (`"type": "module"`, sem condição `require`), `ai` 7 (inclusive `ai/test`), `pg-boss` 12 (`engines` Node ≥ 22.12). **Duplo (ESM + CJS):** `@modelcontextprotocol/server` 2.1, `drizzle-orm`, `zod`.
- **Nest 12:** `@Body({ schema })` (também `@Query`, `@Param`, `@RawBody`) + `new StandardSchemaValidationPipe()` global; `transform` padrão `true` (entrega o valor já transformado pelo Zod). Erro 400 com `message: ["message: Too small: …", "Unrecognized key: \"extra\""]`. Serialização: `@SerializeOptions({ schema })` + `StandardSchemaSerializerInterceptor`.
- **@nestjs/swagger 12.0.2:** `DocumentBuilder().setOpenAPIVersion('3.1.0')`; o corpo vem do `schema` do parâmetro; resposta por `@ApiOkResponse({ standardSchema })`; conversor próprio em `SwaggerDocumentOptions.standardSchemaConverter`. Depende do `swagger-ui-dist`, que traz o rastreador `@scarf/scarf` (script bloqueado).
- **pg-boss 12.34:** export nomeado `PgBoss` (sem default); `fromDrizzle(tx, sql)` exige o `sql` do `drizzle-orm` (usa `sql.param`); o envio faz `INSERT … SELECT … FROM <schema>.queue … RETURNING id`, então a role da aplicação precisa de `USAGE` no schema, `SELECT` na `queue` e `INSERT` + `SELECT` na tabela da fila; `work(nome, handler)` recebe lote (`jobs[]`); `useListenNotify` exige conexão em sessão.
- **MCP 2.1:** `new McpServer({ name, version })`, `registerTool(nome, { inputSchema: z.object(...) }, cb)`; `createMcpHandler(fábrica)` devolve `{ fetch(Request), close() }` (Web Standard). Tráfego do protocolo 2025 é servido sem estado por padrão; `tools/list` e `tools/call` responderam com `mcp-protocol-version: 2025-06-18`.
- **AI SDK 7:** modelo simulado `MockLanguageModelV4` (`ai/test`); o resultado do `doGenerate` V4 tem `content[]`, `finishReason: { unified, raw }`, `usage` com `inputTokens`/`outputTokens` em objetos e `warnings[]`.
- **OpenTelemetry (sdk-node 0.222):**
  - Sem `spanProcessors` nem exportador, **não registra tracer provider** (só cria se houver processador); com `NoopSpanProcessor`, os spans existem e o `trace_id` circula sem exportar.
  - Sem configuração, métricas e logs tentam OTLP em `localhost:4318`; passar `metricReaders: []` e `logRecordProcessors: []` quando não há coletor.
  - Em app ESM iniciado por `--import`, `pg` e `http` (via Express, CommonJS) **são instrumentados sem o hook de loader**; o undici usa `diagnostics_channel`. O hook (`@opentelemetry/instrumentation/hook.mjs`, `import-in-the-middle` 3.5) só é necessário para pacote só ESM.
  - `InMemorySpanExporter` é limpo no `shutdown` (LIC-095).
  - Spans do pg sem banco: `pg.connect` e `pg-pool.connect`.
- **Next 16.3.6:** `cacheComponents: true` e `output: 'standalone'` buildam; o `instrumentation.ts` importando um pacote ESM do workspace com o SDK do OTel compila no Turbopack sem aviso. A lista padrão de pacotes externos do servidor inclui `pg`, `require-in-the-middle` e `import-in-the-middle`, mas não `@opentelemetry/*`.
- **pnpm 12.6:**
  - Sem `minimumReleaseAgeStrict: true`, uma faixa só com versão imatura gera **exceção automática** em `minimumReleaseAgeExclude` (LIC-094).
  - `strictDepBuilds` falha o install listando os scripts não revisados; a resposta vai em `allowBuilds` (`true`/`false`).
  - `--force` instala as dependências opcionais de **todas** as plataformas (evitar).
  - Pelo corepack: `corepack pnpm <cmd>` lê o `packageManager` sem ativar nada global.
- **pnpm 12, CLI:** `pnpm -s` não existe mais ("unexpected argument"); usar `pnpm --silent` [O, 26/09/2026].
- **Nest 12 + Express 5:** erro do *body parser* (JSON malformado) chega ao filtro global de exceções como 400; `httpAdapter.setHeader` + `reply` mantém `application/problem+json` [O, teste `api.e2e.spec.ts`, 26/09/2026].
- **Ferramentas do CI (conferidas em 26/09/2026, releases oficiais):** gitleaks 8.30.1 (21/03/2026), osv-scanner 2.6.0 (14/09/2026), zizmor 1.30.1 (09/09/2026), oasdiff 1.32.1 (15/09/2026), Semgrep CE 1.178.0 (PyPI, 23/09/2026; roda no Windows pelo pip), Spectral 6.16.3 (03/08/2026). **A release do Spectral não publica checksum**: o SHA-256 fixado no CI é o calculado no download. Pelo npm, o Spectral traz ~240 pacotes (com `glob@7` e `inflight` obsoletos): preferir o binário [O].
- **osv-scanner:** não lê o campo antigo `licenses: [...]` do package.json (`busboy`, `streamsearch` saem como UNKNOWN); a correção é `PackageOverrides` no `osv-scanner.toml` [O].
- **zizmor:** as auditorias online (commit impostor, action vulnerável) usam `GH_TOKEN` [O].
- **openapi-typescript 7.13 + openapi-fetch 0.17:** o peer declarado é `typescript ^5.x`, mas gera e compila com o 6.0.3 [O, 26/09/2026].
- **Turborepo 2.11.4:** precisa do executável `pnpm` no PATH (não serve `corepack pnpm`); coleta telemetria anônima por padrão (`TURBO_TELEMETRY_DISABLED=1`).
- **Versões com menos de 1 dia em 25/09/2026** (fora do catálogo por isso): `@types/node` 24.19.0 (22:09 UTC), `ai` 7.0.116, `vitest` 5.0.2, `@nestjs/cli` 12.0.7.
- **Standard Webhooks:** o vetor do repositório oficial (segredo `whsec_MfKQ…`, id `msg_p5jX…`, timestamp 1614265330, corpo `{"test": 2432232314}`) dá `v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=` com HMAC-SHA256 sobre `id.timestamp.corpo` e a chave = base64 depois de `whsec_` [O, teste `standard-webhooks.spec.ts`, 26/09/2026].
- **Nest 12:** `NestFactory.create(App, { rawBody: true })` guarda o corpo cru em `req.rawBody` junto com o JSON já interpretado (necessário para verificar assinatura de webhook) [O, 26/09/2026].
- **Node `http.request` com `lookup`:** o `lookup` não é chamado quando o host é um IP literal (checar o IP antes) e, com `autoSelectFamily`, pode ser chamado com `{ all: true }` (devolver lista) [O, 26/09/2026].
- **@nestjs/swagger 12 + Zod 4:** `z.number().positive()` sai no OpenAPI 3.1 como `exclusiveMinimum: true` (forma do 3.0), que o Spectral reprova (`oas3-schema`); usar `.min(1)` [O, 26/09/2026, ERR-013].
- **oasdiff 1.32:** valor novo num `enum` de **resposta** é quebra (`response-property-enum-value-added`, nível ERR); campo de resposta como texto com `pattern` não é. Para listas que crescem (tipos de evento), resposta em texto aberto e enum só no pedido [O, 26/09/2026, ERR-015].
- **OpenTelemetry Collector contrib 0.161.0** (16/09/2026) [O, executado em 26/09/2026]: `otelcol-contrib validate --config` confere a configuração sem subir; o processador `redaction` com `allow_all_keys: true` e `blocked_values` troca o valor inteiro por `****`; no `transform`, `replace_pattern` usa `$$1` para o grupo. Checksum por arquivo: `<asset>.sha256` (não há arquivo único de checksums).
- **Imagem base** [O, registry do Docker Hub, 07/10/2026]: `node:24-bookworm-slim` = Node 24.21.0, refeita em 06/10/2026, índice `sha256:d6aa754f…7b20` (a anterior, de 19/09/2026, era `sha256:0e0ff40c…f9b6`). **A imagem oficial atrasa em relação ao Debian:** em 07/10/2026 o `perl-base` corrigido (5.36.0-7+deb12u4, avisos críticos) já estava no repositório de segurança do Debian e a imagem refeita na véspera ainda trazia o `deb12u3`; o Grype do CI acusa, e a saída é subir só o pacote no estágio final do Dockerfile até a base alcançar. Dá para conferir sem Docker, pelo registry: o índice da tag, a configuração (`NODE_VERSION`) e o `var/lib/dpkg/status` da camada mais nova que o tem. **Syft 1.52.0** e **Grype 0.119.0** (17/09/2026), checksums no arquivo `<nome>_<versão>_checksums.txt` da release. `pnpm sbom --sbom-format cyclonedx --lockfile-only` gera CycloneDX 1.7 sem precisar do store; `pnpm --filter <pkg> deploy --prod <dir>` do pnpm 12 funciona sem `injectWorkspacePackages` e leva os pacotes do workspace com os `files` deles.
- **Boletim de segurança do Node de 21/10/2026** [O, nodejs.org (21/10/2026) e OpenCVE (22/10/2026), lidos em 23/10/2026]: as versões corrigidas são a **22.23.4**, a **24.22.1** (a LTS) e a **26.12.1**; as fora de suporte (a 20 e as anteriores) ficam afetadas, sem correção. A mais grave, **CVE-2026-111497** (CVSS 4.0 de 9,2), é uma escrita fora da área de memória no decodificador da biblioteca Brotli do Google (`c/dec/decode.c`, versões 1.0.3 a 1.2.0, corrigidas na 1.0.10, na 1.1.1 e na 1.2.1): um fluxo Brotli preparado, sem autenticação, chega à execução remota de código. Não há contorno: a correção é atualizar. O mesmo boletim tira a confiança nas autoridades intermediárias comprometidas da eMudhra (o Node não confere revogação; a página não diz quantas são [NC], e o boletim que o dono trouxe fala em oito) e corrige também o `dns.resolve` com NUL no nome, a conferência do nome do certificado TLS quando o destino é um IP, o IPv4 escrito fora do padrão e o `randomUUID`/`randomInt` repetidos em startup snapshot e SEA.
- **Onde o Liame decodifica Brotli, e a imagem e o CI da correção** [O, código e registry, 23/10/2026]:
  - três caminhos passam pelo decodificador do Node: o leitor de corpo da API (Express 5.2.1 com body-parser 2.3.0: o `inflate` vem ligado por padrão, e o `Content-Encoding: br` é descomprimido em toda rota com JSON, inclusive as públicas); o `safeGet` (`events/safe-http.ts`: a página que a pessoa informa ao Pesquisador e o `robots.txt`, com `accept-encoding: br` e `createBrotliDecompress`); e o `fetch` (o undici descomprime sozinho: os parceiros e os serviços da DMS). O `safePost` do webhook de saída lê e descarta a resposta sem descomprimir;
  - **desde 24/10/2026 (a camada a mais, aprovada pelo dono), só o `fetch` passa** [O, código, 24/10/2026]: o leitor de corpo da API não descomprime (`inflate: false` no JSON e no formulário, `leitor-do-corpo.ts`; o corpo comprimido recebe 415 antes da rota), e o `safeGet` pede só `gzip, deflate` e recusa a resposta numa compressão que não pediu (o Pesquisador grava a falha de formato e tenta de novo). Nenhum remetente do Liame comprime o corpo: o navegador, o Regem e o RegemCast (o aviso assinado de `integracao-dms.ts`) e o Hub DMS, pelo código. O Asaas não fala em aviso comprimido [NC]: se um dia mandar, o aviso recebe 415 e a releitura diária da cobrança acha o pagamento. O `fetch` fala só com APIs de parceiros e da DMS, por TLS conferido, e segue com o decodificador corrigido do Node 24.22.1;
  - a imagem `node:24.22.1-bookworm-slim` (refeita em 21/10/2026, índice `sha256:55fb5f5a…d205`) já traz o `perl-base` 5.36.0-7+deb12u4, o mais novo do bookworm em 23/10/2026 (security-tracker do Debian), e, como a anterior, não traz a `libbrotli1`;
  - o setup-node com `node-version-file` de uma linha só (`24`) usa a versão que estiver guardada no executor: no CI de 23/10/2026, a 24.21.0 ("Found in cache"), dois dias depois da correção. Com a versão exata no `.nvmrc`, ele baixa a que faltar, e os jobs `build e testes` e `imagem` conferem que o Node em uso é o do `.nvmrc`.
- **A versão de segurança do Node de 07/12/2026 e a imagem de 17/12/2026** [O, nodejs.org/dist/index.json e Docker Hub, lidos em 17/12/2026]: as versões de segurança são a **22.24.0**, a **24.24.0** (a LTS) e a **26.15.0**, e incluem as de 10/11/2026 (22.23.5 e 24.22.3). O Liame sobe para a 24.24.0: o `.nvmrc`, o `engines` (`^22.24.0 || ^24.24.0 || >=26.15.0`) e as três imagens, em `node:24.24.0-bookworm-slim`, enviada em 09/12/2026, com o índice `sha256:115c0283…27b8` (amd64, arm64 e ppc64le).
- **Semgrep CE 1.178.0 no Windows** [O, 26/09/2026]: instala por `pip` num venv do Python 3.14 e roda com `PYTHONUTF8=1`, com o mesmo resultado do CI (229 regras). `zizmor` 1.30.1 idem (`--offline`).
- **Actions do CI (conferidas por `git ls-remote`):** `actions/checkout` v7.0.1 `3d3c42e`, `actions/setup-node` v7.0.0 `8207627`, `pnpm/action-setup` v6.1.0 `ea17c68` (suporte ao pnpm 12 desde essa versão).

### 15.2 Resposta em fluxo de eventos (Conversa, I10)

*Fontes: documentação oficial da Cloudflare (páginas "Connection limits" e "Error 524", atualizadas em 23/07/2026, lidas em 02/10/2026) e os testes da Conversa (`apps/server/test/db/conversa.spec.ts`), executados no Node 22.23 com Express 5.*

- **Cloudflare, entre ela e a origem** [O, 02/10/2026]: "Proxy Read Timeout" de **125 s** (erro 524; muda só no plano Enterprise, até 6.000 s), "Proxy Idle Timeout" de 900 s e "Proxy Write Timeout" de 30 s (sem mudança). Entre o navegador e a Cloudflare, a conexão HTTP/1.1 parada fecha em 400 s. As páginas não falam de fluxo de eventos (SSE). O número de 100 s, que aparece em textos antigos, não é o da página atual. Fontes: https://developers.cloudflare.com/fundamentals/reference/connection-limits/ e https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-524/
- **Consequência no código:** a resposta da Conversa manda os cabeçalhos na hora (`flushHeaders`) e uma linha de comentário (`: segue`) a cada 15 s enquanto o modelo pensa: nem a Cloudflare nem outro proxy no caminho veem a origem parada.
- **Node + Express 5 (Nest 12, `@Res()`)** [O, testes de 02/10/2026]: o `close` da resposta dispara quando quem lê fecha a conexão antes do fim (o "Parar" da tela), e `writableFinished` diz se a resposta já tinha terminado. O tipo `ServerResponse` do `node:http` basta (o projeto não tem `@types/express`).
- **Ler o fluxo no navegador:** `EventSource` só faz GET; a mensagem vai por POST, então a tela lê com `fetch` e o leitor do corpo (`response.body.getReader()`), e "Parar" é `AbortController.abort()`.

---

## 16. Interface: padrões de mercado e plataforma web

*Verificado em 25/09/2026, para escolher o modelo de interface (`docs/ux-modelo-interface.md`); a §16.1 foi ampliada em 02/10/2026 (conversa com o assistente), antes do protótipo P5; a §16.7 (resultados em gráficos) é de 07/10/2026. Referências de layout mais amplas ficam no catálogo da skill `ui-ux-proprio` (`referencias/03-catalogo-mercado.md`, verificado em 24/09/2026).*

### 16.1 Como os produtos de marketing mostram agentes

- **HubSpot Agent Hub** (Spotlight de outono de 2026) **[O]**: os agentes ficam organizados pelo resultado que entregam, com **status ao vivo**; a **Agent Inbox** guarda o registro de cada execução e o resultado; há um marketplace de agentes. O Breeze Studio virou **Agent Builder** (23/07/2026, beta público) **[S]**. Agentes redigem e **enfileiram para revisão**; nada vai ao ar sem aprovação quando o fluxo exige **[S]**.
- **Triple Whale Moby Automations** (11/06/2026) **[O, via busca]**: o agente diz o que quer fazer e **enfileira cada ação para aprovação** antes de mexer na conta de anúncios (escalar, pausar, criativos).
- **Klaviyo Composer** (beta público 06/07/2026) **[O]**: o usuário descreve o resultado em linguagem natural e o agente monta a campanha (texto, público, horário) a partir dos dados; **não existe "enviar do jeito que está"**: tudo passa por revisão e aprovação.
- **Linear Agent** (24/03/2026) **[O]**: **Ctrl+K para comandos e Ctrl+J para a IA**, separados.
- **Painéis de agentes de código** (Claude Code na web, aba Agents do GitHub) **[O]**: lista de execuções à esquerda, detalhe à direita, **passos visíveis** e **corrigir o rumo no meio da execução**.
- O **ChatGPT Canvas** saiu do GPT-5.5 em 05/2026 **[S]**: interface de "documento ao lado do chat" não é garantia de padrão estável.
- **Consequência para o Liame:** a aprovação é o centro (fila com motivo, antes e depois, risco e prazo); os agentes aparecem como **equipe com status ao vivo e histórico**; a IA conversa num painel próprio (Ctrl+J), sem substituir as telas de operação.

**Conversa com o assistente (pesquisado em 02/10/2026, antes do protótipo P5, `mockups/prototipo-conversa.html`):**

- **HubSpot Breeze Assistant** **[O]** (base de ajuda, atualizada em 16/09/2026): abre pela barra do topo, num **painel** que pode ir a tela cheia; a resposta traz **citações numeradas** (o detalhe aparece ao passar o cursor; o clique leva ao registro) e uma seção **Sources** com tudo o que foi usado; um painel de contexto mostra arquivos, conectores e memórias da conversa; histórico ligado por padrão; polegar para cima e para baixo; limite de uso documentado (na geração de conteúdo, 30 por minuto e 1.000 por dia).
- **Shopify Sidekick** **[O]**: conversa em qualquer página do admin, no computador e no celular; **mostra a mudança para revisão antes de aplicar**; tarefa longa segue em segundo plano e avisa quando está pronta para revisão. No admin novo (blog oficial, 24/09/2026), o campo fica **no pé de toda página** para perguntas curtas e **abre o painel lateral** para trabalho longo.
- **Google Ads Advisor** **[O]** (anúncio oficial, 11/2025): fica dentro da conta e, **com a revisão e a aprovação do anunciante**, aplica a mudança que sugeriu. Chegou a todas as contas em inglês em 12/2025 **[S]**.
- **Meta AI Business Assistant** **[S]** (imprensa, 24/04/2026): liberado a todos os anunciantes no Gerenciador de Anúncios, no Business Suite e na central de suporte; responde perguntas de conta e de campanha em linguagem comum. Em teste desde o fim de 2025 **[O]**. Atendimento em português: **[NC]**.
- **Intercom Fin** **[O]** (novidades do produto, 11/07/2025): selo **"AI Agent"** ao lado do nome **em cada mensagem**, ligado nas configurações; oferece passar para uma pessoa quando o cliente pede ou em assunto de risco, levando a conversa junto **[S]**.
- **Triple Whale Moby** **[S]** (a base de ajuda recusou a leitura automática em 02/10/2026): responde perguntas sobre os dados com tabelas e gráficos dentro da conversa, mostra a consulta que fez, tem um modo rápido e um de investigação, e guarda o histórico.
- **Consequência para o P5:** (1) a conversa fica **ao lado do trabalho**, num painel, e não numa tela à parte; (2) **toda resposta diz de onde veio** (citação por número e lista de fontes); (3) o assistente **prepara e uma pessoa aprova** antes de qualquer mudança; (4) a marca de IA aparece **em cada mensagem**, não só no topo; (5) há caminho para uma pessoa; (6) o limite de uso é dito na tela.

**Equipe, prontidão e autonomia (pesquisado em 02/10/2026, antes do protótipo P7, `mockups/prototipo-equipe.html`):**

- **HubSpot Agent Hub** **[O, via busca]** (Spotlight do outono de 2026): uma tela com todos os agentes de marketing, vendas e atendimento: o que está ativo, o que está fazendo e o que produziu. O conhecimento que eles leem fica em outro lugar (Context Home).
- **Salesforce Agentforce** **[S]** (Agentforce 3, 06/2025, e a observabilidade que veio depois): saúde de cada agente, desempenho ao longo do tempo, assuntos e ações que não funcionam, registro de cada interação e alerta de erro; o custo não entra na otimização.
- **Google Ads, aplicar recomendações automaticamente** **[O]** (ajuda): o anunciante liga **por tipo de recomendação** (ou em pacotes); a aba de histórico mostra quando cada tipo foi ligado e por quem, quantas vezes foi aplicado na semana e a última vez; desliga por tipo, a qualquer momento.
- **Intercom Fin** **[S]**: o agente é medido pela taxa de resolução, por uma nota de qualidade de cada conversa e pelo custo por resolução.
- **Consequência para o P7:** a equipe numa tela, com o que cada um faz, está fazendo e já fez; autonomia **por tipo de ação**, ligada por uma pessoa, com o histórico de quem ligou e quando, e desligável a qualquer momento (como no Google); cada funcionário com o acerto e o custo; e o motivo de ainda não poder fazer mais, à vista.

**Pedido de mudança em anúncio, verba do mês e desfazer (pesquisado em 04/10/2026, antes do protótipo P9, `mockups/prototipo-anuncios.html`):**

- **Google Ads, relatório de orçamento** **[O]** (support.google.com/google-ads/answer/9962086, "About your budget report"): ajuda a ver "how much you're projected to pay at the end of the month"; acima do gráfico, três números: o **limite de gasto mensal** ("the maximum amount you can pay for a campaign over a month"), a **previsão do mês** ("projected total costs for the month based on your average daily budget") e o **custo até a data**; no gráfico, o limite é a linha cinza, o custo até a data é a linha azul e a previsão é a pontilhada; as mudanças de orçamento aparecem marcadas no dia em que foram feitas.
- **Google Ads, histórico de alterações** **[O]** (support.google.com/google-ads/answer/2454137, "Review your account history"): "You can undo most types of changes that were made in the last 30 days"; "Undoing a change reverts the change to its previous state"; não dá para desfazer quando um item ligado à mudança foi removido ou quando outra pessoa já desfez, e a linha passa a dizer "Changes can't be undone".
- **Triple Whale Moby** (já acima): cada ação do agente na conta de anúncios entra numa fila e espera aprovação.
- **Consequência para o P9:** (1) a mudança é um **pedido com antes e depois**, e depois de aprovada a tela mostra o caminho (a plataforma validou, a mudança foi feita, a leitura de conferência); (2) a **verba do mês** mostra os três números que o Google mostra (o teto, o gasto até a data e a previsão), numa barra; (3) **desfazer devolve ao estado anterior** e diz quando não dá, porque alguém mexeu depois; no Liame, a volta é um pedido novo, com a mesma aprovação (D-A4-14); (4) as mudanças do mês ficam numa lista, cada uma com a situação de hoje.

**A peça gerada: conferir, aprovar e levar para a campanha (pesquisado em 04 e 05/10/2026, antes do protótipo P10, `mockups/prototipo-criativos.html`):**

- **Meta Advantage+ creative** **[O]** (facebook.com/business/ads/meta-advantage-plus/creative, página em português): a geração mora dentro do fluxo de criar o anúncio (gerar e expandir imagem, plano de fundo, animar, gerar texto); "Você pode ver uma prévia de alguns exemplos do seu criativo gerado e aprimorado por IA antes de publicá-lo"; a Meta recomenda conferir e aprovar as prévias e deixa desligar cada opção; "Os recursos que usam IA exibirão um logotipo de IA abaixo do nome do recurso".
- **Google Ads Asset Studio** **[O]** (support.google.com/google-ads/answer/16456563): um lugar só para criar, editar, guardar e compartilhar recursos; parte de texto, de imagens do produto ou das diretrizes da marca; gera títulos, descrições, imagens e vídeos e edita por texto (trocar o fundo, pôr e tirar objeto, estender a borda); salva na biblioteca e leva para campanha nova ou existente. O rótulo de IA é escolha do anunciante, recurso por recurso ("Label this asset as created or edited with AI"; support.google.com/google-ads/answer/17140115), e o Google grava SynthID e C2PA no que ele gera.
- **Adobe GenStudio for Performance Marketing** **[O]** (experienceleague.adobe.com/en/docs/genstudio-for-performance-marketing/user-guide/guidelines/brand-validation): cada variação passa por conferências contra as diretrizes da marca, as do canal (Meta) e as de acessibilidade, com o percentual do que passou; "Reviews and Approvals" manda as variações para quem aprova antes de salvar ou exportar.
- **Pomelli (Google Labs)** **[O]** (blog.google/innovation-and-ai/models-and-research/google-labs/pomelli): lê o site e tira o "Business DNA" (tom de voz, fontes, imagens e paleta), propõe ideias de campanha e entrega um conjunto de peças da marca, que a pessoa escolhe e edita. Beta em poucos países, sem o Brasil.
- **Consequência para o P10:** (1) a peça parte **do que a empresa já tem** (a oferta e a voz de Minha marca, a foto de verdade e o anúncio que mais vendeu), e não de um campo vazio, como no Pomelli; (2) **cada peça traz a conferência dela**, item por item e com o motivo, como no GenStudio, e a aprovação acontece antes de a peça sair do produto; (3) **a prévia vem antes de publicar** e a marca de IA fica à vista, como na Meta e no Google; (4) a peça aprovada vai para uma **biblioteca**, de onde vira campanha, como no Asset Studio; no Liame, a campanha nasce pausada e é um pedido com aprovação (D-A4-3).

**A mensagem para aprovar: público, custo e o que fica de fora (pesquisado em 08/10/2026, antes do protótipo P15, `mockups/prototipo-mensagens.html`):**

- **Braze, aprovação de campanhas** **[O]** (documentação, `braze.com/docs/user_guide/messaging/governance/approvals`, lida em 08/10/2026): a última etapa do editor é um resumo, e a aprovação é **por seção**: "Messages", "Delivery", "Target Audience" e "Conversion Events". Cada seção nasce como "Pending Approval"; aprova quem tem a permissão "Approve and Deny Campaigns". **Qualquer mudança depois da aprovação zera todas as aprovações ao salvar** ("any subsequent changes made to the Campaign reset all approval statuses when saved"). O fluxo vem desligado e é ligado nas configurações.
- **Klaviyo, quem recebe e quem fica de fora** **[O]** (central de ajuda, artigo 115005258268, atualizado em 13/01/2026; e o resultado da busca para a contagem esperada **[O, por trecho]**): antes do envio, a tela mostra os **destinatários esperados**, já sem os descadastrados e os suprimidos. No envio, perfis são **pulados** por motivo: descadastro, reclamação de spam, endereço inválido, exclusão manual, **Smart Sending** (quem recebeu outra mensagem dentro do período de descanso) e, no SMS, falta de saldo. Depois do envio, o relatório da campanha mostra quantos foram pulados e por quê.
- **Meta, preço das mensagens do WhatsApp** **[O]** (`developers.facebook.com/documentation/business-messaging/whatsapp/pricing`, lida em 08/10/2026): desde **01/07/2025** a cobrança é **por mensagem**, e só da mensagem **entregue**. Categorias: marketing, utilidade, autenticação e serviço. Dentro da janela de atendimento aberta, mensagem que não é modelo é grátis e modelo de utilidade também; **modelo de marketing é cobrado mesmo dentro da janela**. O preço depende da categoria e do código de país do número de quem recebe. Há desconto por volume para utilidade e autenticação; **para marketing, não**. O real (BRL) é moeda de cobrança. **Não conferido** [NC]: a data de vigência da tabela de preços atual (duas leituras da mesma página deram 01/07/2026 e 01/10/2026) e o valor por mensagem no Brasil: conferir na tabela oficial antes de mostrar preço na tela; o Liame mostra o custo que o RegemCast estimar, e não um preço próprio.
- **RegemCast, o que ele já devolve** **[O]** (`docs/mcp.md` e `mcp.leitura.ts`, commit `e88ae59`): quantas pessoas de um público **podem receber** (quem pediu para sair ou não tem WhatsApp já está fora), quantas estão **em descanso** (receberam marketing há pouco e ficariam de fora), o **custo estimado como teto** ("a Meta só cobra a mensagem entregue"), os tetos de gasto por dia, semana e mês com o que já saiu, e, por campanha, as falhas por motivo com o que fazer.
- **Consequência para o P15:** (1) o pedido de mensagem mostra **quatro coisas à vista**, como as seções do Braze: a mensagem como a pessoa vai ver, quem recebe, quando sai e quanto custa; (2) **quem fica de fora aparece antes**, com o motivo e a contagem (pediu para sair, em descanso), e não só depois do envio; (3) o custo é **estimativa e teto**, com a frase de que a Meta só cobra a mensagem entregue, ao lado do teto de gasto que o dono definiu no RegemCast; (4) **mudou o texto, o público ou o horário, a aprovação não vale mais** (no Liame, a aprovação já é amarrada ao plano); (5) depois do envio, a lista mostra enviadas, entregues, lidas, quem respondeu e as falhas por motivo; (6) **mensagem enviada não volta**: o pedido diz isso antes da aprovação, e a volta possível é pausar o que ainda não saiu.

**A avaliação para responder (pesquisado em 09/10/2026, antes do protótipo P17, `mockups/prototipo-avaliacoes.html`):**

- **Google, a ajuda do Perfil da Empresa** **[O]** (`support.google.com/business/answer/3474050`, lida em 09/10/2026): só responde quem tem o perfil verificado; a resposta aparece em público, embaixo da avaliação, em nome da empresa ("your personal name won't be shown"); "The person who wrote the review is notified when you reply", e pode editar a avaliação depois; a empresa pode editar e apagar a própria resposta; **o Google confere a resposta** ("Replies usually take up to 10 minutes to review, but sometimes a review can take up to 30 days"); a empresa não apaga avaliação: denuncia a indevida ao Google.
- **Sprout Social** **[S]** (resultado da busca na central de ajuda, `support.sproutsocial.com`): as avaliações de várias origens num fluxo só, com um espaço próprio para a aprovação de respostas ("Reply Approvals") antes de publicar.
- **Birdeye** **[S]** (resultado da busca na central de ajuda, `birdeye.helpjuice.com`): a resposta sugerida por IA aparece para cada avaliação sem resposta; a pessoa edita, pede outra e publica com um clique; o tom vem de uma configuração da marca.
- **Consequência para o P17:** (1) as avaliações **sem resposta vêm primeiro**, das notas mais baixas para as mais altas; (2) a resposta proposta é **editável antes de aprovar**, e a aprovação vale para o texto final; (3) depois de aprovar, a tela diz que **o Google confere** e mostra a situação dele (conferindo, publicada, recusada, com o motivo); (4) a tela diz que **quem avaliou é avisado** e que apagar a resposta não desfaz esse aviso; (5) o Liame **não apaga avaliação**; (6) diferente dos dois produtos, no Liame a publicação nunca é de um clique: pede o código do app, e a de 1 ou 2 estrelas, o dono (D-A6-3 e D-A6-4).

### 16.2 Plataforma web (Baseline)

| Recurso | Situação | Primeiras versões | Uso no Liame |
| --- | --- | --- | --- |
| View Transitions (mesmo documento) | Baseline recente desde **14/10/2025** **[O]** | Chrome 111, Edge 111, Safari 18, Firefox 144 | troca de tela, morph cartão → plano, lista que se reorganiza, tema |
| `<ViewTransition>` do React | estável no **React 19.3 (09/09/2026)** **[O]** | — | no Next 16, o modo por classe (entrada/saída) não dispara na navegação do App Router; **só o modo por nome (morph)** chama a transição (issue #37614) **[O]** |
| `@starting-style` | Baseline recente desde **06/08/2024** **[O]** | Chrome 117, Firefox 129, Safari 17.5 | entrada de diálogo e popover sem JS |
| `light-dark()` | Baseline recente desde **13/05/2024**; ampla em 13/11/2026 **[O]** | Chrome 123, Firefox 120, Safari 17.5 | tokens de tema claro e escuro num só lugar |
| Container queries (tamanho) | Baseline ampla desde **14/08/2025** **[O]** | Chrome 105, Firefox 110, Safari 16 | cartões e painéis se ajustam quando a LIA abre ao lado |
| `inert` | Baseline ampla desde **11/10/2025** **[O]** | Chrome 102, Firefox 112, Safari 15.5 | gaveta e LIA em tela cheia prendem o foco |
| Animação por rolagem | **não é Baseline**: o Firefox 152 (06/2026) ainda exige flag; Safari 26 e Chromium suportam **[S]** | — | só melhoria progressiva, nunca para mostrar conteúdo |
| Saída animada do `<dialog>` | depende de `overlay` + `transition-behavior: allow-discrete` **[NC]** | — | sem suporte, o diálogo só fecha sem animação |

### 16.3 Regras que viram código

- Todo movimento desliga com `prefers-reduced-motion`; conteúdo nunca espera animação para aparecer.
- Morph de elemento entre telas no Next 16: usar **nome** no `<ViewTransition>`, não classe de entrada e saída (issue #37614).
- Aprovação vale para **uma versão do plano**: ajustou o valor, muda a versão e o hash, e a aprovação é nova.
- Dica de gráfico **complementa, nunca esconde**: o valor também aparece em texto ou tabela.
- Cor de texto derivada para contraste AA no tema claro (ciano e violeta da marca são fundo e destaque; ver `docs/ux-modelo-interface.md` §6).

### 16.4 Dossiê da marca nos produtos de marketing

*Pesquisado em 02/10/2026, antes do protótipo P6 (`mockups/prototipo-marca.html`).*

- **HubSpot Brand Voice** **[O]** (base de ajuda, atualizada em 14/09/2026): gerada a partir de textos de exemplo (pelo menos 500 palavras) e do conteúdo do site; a pessoa escolhe até quatro características, a missão, os termos a evitar e as regras de inclusão; **gerar de novo substitui a anterior**, sem histórico; fica em Marketing › Brand › Brand Voice. Em 06/2026 a página de marca passou a ter três partes, Brand Kit, Brand Voice e **Brand Knowledge** (produtos, concorrentes, cliente ideal), usadas pela IA **[O, via busca]**.
- **Klaviyo** **[O]** (ajuda, 06/08/2025): Conteúdo › Imagens e marca › Voz; **descritores de voz** com exemplos e **regras de escrita** com quando valem; a Klaviyo sugere os dois a partir dos e-mails já enviados, e a pessoa ajusta. O Composer usa a voz, as regras de conteúdo e as de conformidade **[S]**.
- **Jasper IQ** **[S]**: voz, guia de estilo (com as "palavras proibidas"), base de fatos e públicos num mesmo contexto que toda geração lê.
- **Canva** **[S]**: voz da marca no Brand Kit (missão, tom), usada pelo gerador de texto ("gerar nesta voz").
- **Consequência para o P6:** separar **como fala** (voz, com exemplos e regras) dos **fatos** (produtos, ofertas, provas, região, datas) e das **regras** (o que não pode dizer); a IA **sugere a partir do que já existe** e a pessoa confere antes de valer; ao contrário da HubSpot, **guardar as versões** e permitir voltar a uma anterior, como o plano pede.

### 16.5 Calendário comercial do Estrategista

*Conferido em 02/10/2026, antes do protótipo P8 (`mockups/prototipo-resumo.html`).*

- **Feriados nacionais** **[O, via busca]**: Lei 662/1949 com a redação da Lei 10.607/2002 (1º/1, 21/4, 1º/5, 7/9, **2/11**, **15/11** e **25/12**); Lei 6.802/1980 (**12/10**, Nossa Senhora Aparecida, o mesmo dia do Dia das Crianças no varejo); Lei 14.759, de 21/12/2023 (**20/11**, Dia Nacional de Zumbi e da Consciência Negra).
- **Em 2026** (pelo calendário): 12/10 é segunda; 2/11, segunda; 15/11, domingo; 20/11, sexta; 25/12, sexta.
- **Black Friday de 2026: 27/11** (a sexta depois do Dia de Ação de Graças dos EUA), e a Cyber Monday em 30/11 **[S]**.
- **Feriado estadual e municipal** muda de lugar para lugar: entra pelo endereço da loja, quando houver, e não pela tabela nacional **[NC]**.
- **Consequência para a I11:** as datas que o Estrategista usa vêm de uma **tabela do sistema** (feriados nacionais e datas do varejo, cada uma com a fonte), nunca da memória do modelo; o modelo só escolhe quais datas usar e o que fazer em cada uma.
- **Na tabela (I11, 03/10/2026):** `commercial_date` (migration 0035) tem 31 datas, de 12/10/2026 a 31/12/2027. As datas do varejo de 2027 foram calculadas pela regra de cada uma e conferidas por script **[S]**: Carnaval em 09/02 (a terça 47 dias antes da Páscoa), Páscoa em 28/03, Dia das Mães em 09/05 (segundo domingo de maio), Dia dos Pais em 08/08 (segundo domingo de agosto), Black Friday em 26/11 e Cyber Monday em 29/11. Carnaval não é feriado nacional: entra como data do varejo. **Renovar a semente antes de dezembro de 2027** (migration nova com 2028), ou o plano de 90 dias fica sem datas.

### 16.6 Leitura de páginas pelo Pesquisador

*Conferido em 03/10/2026, antes da I12.*

- **SSRF, quando o destino é qualquer site informado pela pessoa** **[O]** (OWASP, *Server-Side Request Forgery Prevention Cheat Sheet*, caso 2):
  - só `http`/`https`;
  - resolver **todos** os endereços do nome (A e AAAA) e recusar os privados, de loopback, link-local e o de metadados (`169.254.169.254`), na hora da conexão, contra DNS rebinding;
  - "don't forget to disable the support for redirection" no cliente;
  - limitar o tamanho e o tipo da resposta, não devolver a resposta crua a quem pediu, e usar tempo máximo.
  - Fonte: cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html.
- **robots.txt (RFC 9309)** **[O]**:
  - vale para "automated clients known as crawlers" e "These rules are not a form of access authorization";
  - o grupo do robô é achado pelo nome do produto, sem diferenciar maiúsculas; vale a regra mais específica (a de mais octetos);
  - resposta 4xx: "the crawler MAY access any resources"; 5xx ou fora do ar: "MUST assume complete disallow";
  - não usar a cópia guardada por mais de 24 horas;
  - ler pelo menos 500 KiB do arquivo e seguir pelo menos 5 redirecionamentos dele.
  - Fonte: rfc-editor.org/rfc/rfc9309.
- **Dado pessoal de acesso público (LGPD, art. 7º, §§ 3º, 4º e 7º)** **[S]** (Serpro, "Dados públicos — LGPD"; o texto da lei no Planalto não abriu nesta conferência):
  - o tratamento considera "a finalidade, a boa-fé e o interesse público" que justificaram a disponibilização;
  - o que o titular tornou manifestamente público dispensa novo consentimento, preservados os direitos e os princípios.
- **Consequência para a I12:**
  - o Pesquisador lê só a página que a empresa informa (site, cardápio, concorrente; D-A3-8);
  - respeita o robots.txt pelo nome `Liame`;
  - **não guarda a página**, só os rótulos conferidos (produtos e preços, ofertas, diferenciais);
  - tira dado pessoal antes do modelo e de gravar;
  - o redirecionamento só é seguido depois de conferir o destino de novo.

### 16.7 Resultados em gráficos, com menos texto

*Pesquisado em 07/10/2026, a pedido do dono ("apresentar resultados em formas de gráficos, para reduzir excesso de textos"), antes do estudo `mockups/prototipo-graficos.html`. A tela de Resultados no modo simples não tinha nenhum gráfico: três faixas de aviso e seis cartões em frases.*

- **Shopify, painel de análises** **[O]** (help.shopify.com, "Overview dashboard", e shopify.dev, componente `metric-card`; abertos em 07/10/2026): cartões de métrica que a pessoa adiciona, tira, reordena e redimensiona; o cartão compacto traz "the headline value, a percent-change indicator, and a small sparkline"; a comparação é com o período anterior (`COMPARE TO previous_period`).
- **Stripe, página inicial** **[S]** (support.stripe.com, pela busca em 07/10/2026): gráficos com o período anterior à esquerda e o atual à direita; a pessoa escolhe os blocos.
- **Plausible** **[O]** (plausible.io/docs/guided-tour, aberto em 07/10/2026): uma página só; "click on a particular metric to display it in the top graph"; listas em ordem (fontes, páginas), com a opção de expandir.
- **Triple Whale, resumo** **[S]** (kb.triplewhale.com; a página recusou a leitura automática em 07/10/2026): o retorno dos anúncios de todas as plataformas num bloco, tendência em cada cartão, clique para a barra com o período anterior, e os principais fixados no topo.
- **Gráfico de bala** (Stephen Few, 2005) **[S]** (en.wikipedia.org/wiki/Bullet_graph): uma medida contra uma meta, com faixas em tons do mesmo cinza, no lugar do velocímetro. É o desenho da barra do teto da Verba do mês.
- **Google Analytics, Insights** **[O]** (support.google.com/analytics/answer/9443595, aberto em 07/10/2026): cartões na página inicial com o que mudou, automáticos ("detects unusual changes or emerging trends in your data") ou por condição da pessoa.
- **Apple, Tendências** **[S]** (macworld.com e a ajuda da Apple, pela busca em 07/10/2026): uma seta para cima ou para baixo (os 90 dias mais recentes contra os 365), e o gráfico só no toque.
- **Nielsen Norman Group, "Dashboards: Making Charts and Graphs Easier to Understand"** **[O]** (nngroup.com/articles/dashboards-preattentive, Page Laubheimer, 18/06/2017; aberto em 07/10/2026): comprimento e posição em duas dimensões se leem mais rápido ("we are quite adept at estimating how lengths compare"); área e ângulo, não: pizza, rosca, mapa de árvore e velocímetro são ruins para comparar; cor só reforça o que outra forma já diz.
- **Consequência para o estudo:** três caminhos (o painel de indicadores, tradicional; uma pergunta por cartão respondida com um desenho, moderno e recomendado, **escolhido pelo dono em 07/10/2026**; o resumo que conta a semana com setas, inovador). No recomendado, cada cartão fica com um desenho e uma frase: o número principal com duas barras na mesma escala, a receita dividida numa barra (custo dos produtos, anúncios, o que sobrou), cada campanha como barra para a direita (sobrou) ou para a esquerda (faltou) com o selo em palavra, e a origem dos pedidos numa barra dividida. Quase tudo sai do que `GET /v1/results/closed-loop` já devolve; **a linha por dia pede uma série diária no servidor**, que hoje não existe.
- **Cores conferidas com o validador da skill dataviz (07/10/2026):** o foco (`#009AAA`) ao lado do cinza de contexto (`#7E8499`) numa barra empilhada **não separa** (ΔE 2,7 com deuteranopia e 9,9 na visão comum, abaixo do piso de 15): os dois têm claridade parecida. Na ordem **foco · cinza claro · cinza escuro** a separação passa com folga (16,5 e 22,5 no claro; 22,3 e 24,7 no escuro), com `#C3C6D2` e `#6B7189` no claro e `#454B6C` e `#9AA0B4` no escuro. O cinza claro fica abaixo de 3:1 contra o cartão: por isso o valor de cada parte vai escrito embaixo da barra.

---

## 17. Acesso, ciclo de vida, versões de API e modelos de mídia

*Verificado em 25/09/2026, para os itens novos do plano (ADR-013 a ADR-016); a §17.4 ganhou os fornecedores de imagem em 05/10/2026, e a §17.6 (armazenamento de imagens) é do mesmo dia.*

### 17.1 Autenticação

- **NIST SP 800-63B-4** **[O]**:
  - "Email SHALL NOT be used for out-of-band authentication": código por e-mail não é segundo fator;
  - SMS/telefone é autenticador **restrito** (exige alternativa sem restrição, aviso ao usuário e plano de migração);
  - app de código (TOTP) é aceito em todos os níveis, mas não resiste a phishing;
  - autenticadores sincronizáveis (passkeys) são aceitos, com requisitos.
- **Logto** **[O, via busca]**: MFA com app autenticador (TOTP), passkeys (WebAuthn), código por e-mail, SMS e **10 códigos de recuperação** gerados ao configurar o fator.
- **Regra do Liame:** e-mail é identidade e recuperação; o segundo fator de quem mexe em dinheiro é o app autenticador (ADR-013).
- **Tela de entrada e de código** *(verificado em 26/09/2026)*:
  - **NIST SP 800-63B-4 §3.1.1.2** **[O]**: o verificador **SHOULD** permitir colar a senha (gerenciador de senhas) e **SHOULD** oferecer mostrar a senha enquanto é digitada; outras regras de composição **SHALL NOT** ser impostas. §3.1.4.2: OTP aceito **uma vez só** enquanto válido, com limite de tentativas. Fonte: pages.nist.gov/800-63-4/sp800-63b.html.
  - **WCAG 2.2 SC 3.3.8 (Autenticação acessível, mínimo)** **[O]**: nenhum passo pode exigir teste cognitivo sem alternativa; colar e preencher pelo gerenciador de senhas satisfazem o critério; **bloquear colar no campo do código**, ou dividir o código em caixas em que o colar só preenche um dígito, reprova. Fonte: w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html.
  - **Google (verificação em duas etapas)** **[O]**: oferece prompts, chaves de acesso, app de código, SMS e **códigos de reserva de 8 dígitos**; "não perguntar de novo neste computador" só em aparelho próprio. Fonte: support.google.com/accounts/answer/185839.
  - **Stripe** **[O, via busca]**: app autenticador por QR ou "digitar a chave"; **código de reserva mostrado uma vez**; na entrada, "entrar de outro jeito" → código de reserva. Fonte: support.stripe.com/topics/two-step-authentication.

### 17.2 Guarda e expurgo

- **Marco Civil, art. 15** **[O desde 25/09/2026, §6.1; antes S]**: provedor de aplicação com fins econômicos guarda os **registros de acesso por 6 meses**, em sigilo e ambiente seguro; ordem judicial pode pedir mais. Provedor de conexão guarda 1 ano (art. 13).
- **LGPD** (§6): eliminação ao fim do tratamento, com as exceções do art. 16.
- **Técnica adotada:** crypto-shredding (destruir a chave do tenant) para o expurgo alcançar os backups (ADR-014).

### 17.3 Mudanças de API

- **RFC 9745** (março de 2025, Standards Track) **[O, via busca]**: cabeçalho `Deprecation`, com a data em que o recurso fica depreciado (data estruturada, `@<epoch>`).
- **RFC 8594**: cabeçalho `Sunset`, com a data em que deixa de funcionar (HTTP-date). Os dois formam o ciclo depreciação → fim.
- **Meta Graph API** **[S]**: 3 a 4 versões por ano; v26 em 29/07/2026. As datas de expiração **divergem entre fontes secundárias e a oficial** (§2.1): só a página oficial de versões vale.
- **Consequência:** Vigia de integrações (ADR-015).

### 17.4 Geração de mídia

- **AI SDK** **[O]**:
  - `generateImage` é estável;
  - `experimental_generateVideo` é experimental (a API pode mudar), assíncrono, com polling e webhook;
  - provedores de vídeo listados: Google/Vertex (`veo-3.1-generate-001`), Kling (v2.6), xAI (`grok-imagine-video`), Black Forest Labs (`flux-3-video`), fal (Luma Ray 2, MiniMax) e Replicate.
- **Modelos de imagem, set/2026** **[S]**:
  - GPT Image 2 / 2.5 (OpenAI), Nano Banana 2 / Pro (Gemini 3.1 Flash Image), FLUX.2, Ideogram 3 / 4 (melhor texto dentro da arte), Midjourney v8.2;
  - cerca de US$ 0,02 a 0,24 por imagem, conforme resolução e qualidade; lote pela Batch API corta cerca de 50%;
  - só o Adobe Firefly oferece indenização de propriedade intelectual.
- **Fornecedores de imagem para o eval da X7** *(páginas oficiais lidas em 04 e 05/10/2026)*:
  - **OpenAI** [O] (developers.openai.com): modelos `gpt-image-2.5-sunburst` (edição precisa) e `gpt-image-2.5-flare` (rápido); tamanhos de 1.024 × 1.024 a 3.840 pixels de lado; todo pedido e toda imagem passam por moderação (erro `moderation_blocked`); "the model can still struggle with precise text placement and clarity"; preço por 1 milhão de tokens (texto US$ 5, imagem de entrada US$ 8, saída de imagem US$ 30), com 50% a menos em lote: a página não traz preço por imagem; os dados não treinam os modelos por padrão, e os registros de abuso ficam até 30 dias; residência de dados sem o Brasil; a marca de origem é verificada pela Content Provenance API (C2PA e SynthID), mas o guia de geração não diz que a imagem da API sai com C2PA [NC];
  - **Google** [O] (ai.google.dev): Nano Banana 2 Lite (`gemini-3.1-flash-lite-image`), Nano Banana 2 (`gemini-3.1-flash-image`) e Nano Banana Pro (`gemini-3-pro-image`); "All generated images include a SynthID watermark"; proporções de 1:1 a 21:9, incluídas 4:5 e 9:16; no nível pago, US$ 0,067 por imagem de 1K no Nano Banana 2 e US$ 0,0336 no Lite, com metade em lote; no nível pago, "Content not used to improve our products"; sem nível gratuito para imagem;
  - **Black Forest Labs (FLUX)** [O]: preços em docs.bfl.ai/quick_start/pricing (FLUX 3 Image a US$ 0,048 por imagem de cerca de 1 megapixel); **fica fora do catálogo**: os termos da API (bfl.ai/legal/flux-api-service-terms, de 04/08/2026) dizem "the Company may use Inputs and Outputs to train and improve its artificial intelligence models", sem saída nos termos (a política de privacidade manda pedir por e-mail e não vale para contrato de empresa), e a D-A4-9 só aceita quem não treina com o que é enviado;
  - **Adobe Firefly Services** [S, pela busca; termos de 23/04/2026]: não treina com o conteúdo do cliente, oferece indenização de propriedade intelectual a empresas no plano que a inclui e grava Content Credentials; **Ideogram** [S, pela busca]: os termos da API dizem que não usa entrada nem saída para treinar, salvo conteúdo sinalizado; de US$ 0,03 a US$ 0,10 por imagem. Conferir os dois na página oficial antes de entrarem no eval;
  - **Regra do Liame (D-A4-9 e proposta D-A4-28):** a imagem parte de uma foto de verdade do produto, enviada pela empresa (edição: fundo, luz e enquadramento), e sai **sem texto na arte**; vão ao fornecedor a foto e o pedido da peça, nunca dado de cliente.
- **Regra do Liame:** catálogo curado por finalidade, com eval, contrato de dados e custo conhecidos; Lite automático, Pro escolhe (ADR-016).
- **Criar do zero, reconferido em 11/12/2026 (A7 · W15d):** os ids e os preços de hoje estão na §10.3 ("A releitura para a W15d"): a imagem pelo Nano Banana 3 (`gemini-nano-banana-3`, estável desde 08/12/2026) ou pelo `gpt-image-2.6-sunburst`; o vídeo só pelo Gemini Omni 1.2 Flash (o Veo 3.1 Preview foi desligado em 22/10/2026 e a API do Sora acabou em 24/09/2026). Só o item sem produto (L1), sem texto na arte e sem pessoa, conferido pelo Compliance antes de ir ao ar.

### 17.5 Acesso delegado no mercado

- **Google Ads** **[O, via busca]**: convite por e-mail em "Acesso e segurança", com nível escolhido; níveis Administrador, Padrão, Somente leitura e Somente e-mail; o acesso ao perfil de pagamentos é **separado** do acesso à conta. Quem convidou recebe aviso quando o convite é aceito.
- **Conta de administrador do Google Ads (MCC)** **[O, via busca]**: o cliente aceita o pedido de vínculo e pode desvincular a qualquer momento; cada conta de cliente tem **um único proprietário**; se a conta de administrador **cria** a conta do cliente, ela vira a proprietária.
- **Meta** **[O, via busca; detalhes em fontes secundárias]**: "acesso de parceiro" ao portfólio empresarial, com permissões parciais por ativo, sem entregar o login pessoal; só quem tem controle total do portfólio concede.
- **Perfil da Empresa no Google** **[O, via busca]**: proprietário principal, proprietários e administradores; só proprietários adicionam ou removem usuários; só o proprietário principal transfere a propriedade e não pode se remover antes de transferir.
- **Regra do Liame (ADR-017):** mesmo modelo de convite e níveis, mas **a conta é sempre do dono do negócio**, inclusive quando uma agência a cria.

### 17.6 Armazenamento de arquivos de imagem

*Páginas oficiais lidas em 05/10/2026, para o ADR-021 (onde ficam as fotos dos produtos e as imagens das peças).*

- **Amazon S3** [O] (docs.aws.amazon.com/AmazonS3/latest/userguide, páginas "Default encryption FAQ" e "Download and upload objects with presigned URLs"):
  - cifra em repouso: "Amazon S3 now applies server-side encryption with Amazon S3 managed keys (SSE-S3) as the base level of encryption for every bucket"; desde 05/01/2023, "at no additional cost";
  - URL assinada: usa a credencial de quem a gerou ("The credentials used by the presigned URL are those of the AWS Identity and Access Management (IAM) principal who generated the URL"); com usuário IAM e Signature Version 4, vale até 7 dias; "presigned URLs are bearer tokens that grant access to those who possess them"; a política do bucket pode recusar assinatura velha com a condição `s3:signatureAge` (o exemplo oficial usa 10 minutos);
  - preço em São Paulo (`sa-east-1`), pela lista pública de preços da AWS (`pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/sa-east-1/index.json`, publicada em 28/09/2026) [O]: S3 Standard a US$ 0,0405 por GB por mês nos primeiros 50 TB; US$ 0,007 por 1.000 pedidos de gravação (PUT, COPY, POST, LIST) e US$ 0,0056 por 10.000 de leitura; saída para a internet a US$ 0,15 por GB até 10 TB (lista `AWSDataTransfer`, de 16/09/2026), com os primeiros 100 GB do mês sem custo ("Data Transfer from AWS Regions to the Internet is now free for up to 100 GB of data per month", desde 01/12/2021, no blog da AWS).
- **Supabase Storage** [O] (supabase.com/docs/guides/storage e /guides/platform/backups):
  - fala o protocolo S3 ("You can use almost any S3 client to interact with your Storage objects"), com Signature Version 4 e URL assinada por parâmetros de consulta; sem versões: "Deleted objects are permanently removed and cannot be restored";
  - as chaves S3 do projeto "provide full access to all S3 operations across all buckets and bypass RLS policies" e são "Intended exclusively for server-side use"; a alternativa é o token de sessão de um usuário, que passa pela RLS;
  - tamanho máximo do arquivo: 50 MB no plano gratuito e 500 GB no Pro; armazenamento incluído: 1 GB no gratuito e 100 GB no Pro e no Team, depois US$ 0,0213 por GB;
  - "Database backups do not include objects you store via the Storage API, as the database only includes metadata about these objects".
- **Backblaze B2** [O] (backblaze.com/cloud-storage/pricing e backblaze.com/docs/cloud-storage-data-regions, 05/10/2026): "$6.95 / TB / mo"; "First 10GB storage is always free"; saída grátis até 3 vezes o armazenado no mês, depois US$ 0,01 por GB; chamadas das classes A, B e C sem custo. Regiões, escolhidas na criação da conta: US West, US East, EU Central (Amsterdã) e CA East (Toronto). **Sem América do Sul.**
- **Cloudflare R2** [O] (developers.cloudflare.com/r2/pricing e /r2/reference/data-location): US$ 0,015 por GB por mês; operações de classe A a US$ 4,50 e de classe B a US$ 0,36 por milhão; saída para a internet grátis; 10 GB por mês sem custo. **Sem América do Sul:** as dicas de local são `wnam`, `enam`, `weur`, `eeur`, `apac` e `oc` ("a best effort and not a guarantee"), e as jurisdições, que garantem onde o objeto fica, são `eu`, `fedramp` e `us`.
- **O que a Meta aceita de imagem** está na §2.1: JPG ou PNG, até 30 MB, largura mínima de 600 pixels no Feed do Facebook; a imagem entra por `POST /act_{id}/adimages`, em bytes.
- **Regra do Liame (ADR-021, aceito em 05/10/2026; a construção fica para o fim do roadmap):** as imagens ficam num bucket privado do S3 em São Paulo, na conta AWS que já guarda as chaves de criptografia; só o servidor fala com o bucket; a pessoa vê por URL assinada de 5 minutos; a imagem enviada é conferida pelo conteúdo e regravada sem metadados antes de ser guardada.
- **Reconferido em 21/10/2026, antes do código da A6 · Z4** (as fotos dos produtos, antecipadas pela D-A6-2):
  - **criar o bucket** [O] (docs.aws.amazon.com/AmazonS3/latest/userguide/create-bucket-overview.html): o console vem com as ACLs desabilitadas ("Bucket owner enforced (default)"), "By default, all four Block Public Access settings are enabled", o versionamento desativado e a cifra SSE-S3. Há agora o **namespace regional da conta** (…/gpbucketnamespaces.html): o nome ganha o sufixo `-{conta}-{região}-an`, e "These buckets can never be re-created by another account"; vale em todas as regiões menos Bahrein e Emirados, e "Your applications require no change";
  - **URL assinada** [O] (…/using-presigned-url.html): com usuário IAM, "Valid up to 7 days"; ela é "bearer token"; a política do bucket recusa a assinatura velha com `s3:signatureAge` (`NumericGreaterThan`, em milissegundos: 600000 são 10 minutos);
  - **preço em São Paulo** [O], pela lista pública publicada em 15/10/2026 (versão `20261015173540`): US$ 0,0405 por GB por mês até 50 TB, US$ 0,007 por mil pedidos de gravação ou de lista e US$ 0,0056 por dez mil de leitura, os mesmos de 05/10/2026;
  - **sharp 0.35.5** [O] (sharp.pixelplumbing.com/install), a biblioteca que regrava a foto: binário pronto para Linux x64 com glibc 2.28 ou mais (a imagem do contêiner, Debian bookworm, tem a 2.36) e Node 20.9 ou mais, sem script de instalação (os binários vêm em pacotes por plataforma, `@img/sharp-*`); lê "JPEG, PNG, Ultra HDR, WebP, AVIF, TIFF, GIF and SVG (input)". **O HEIC (a foto do iPhone) não está na lista:** o Liame recusa a foto em HEIC com o motivo, e o campo de arquivo da tela pede JPEG, PNG ou WebP.

### 17.7 Chaves de acesso (passkeys, WebAuthn)

*Verificado em 02/11/2026, para a W9 da A7 (D-A7-54 a D-A7-58, D-A7-87).*

- **SimpleWebAuthn, `@simplewebauthn/server` 14.0.3** [O] (simplewebauthn.dev/docs/packages/server; MIT; 14.0.3 publicada em 25/09/2026, e o `@simplewebauthn/browser` 14.0.0 em 02/09/2026):
  - Node 22 LTS ou mais (o Liame roda no 24);
  - as quatro funções: `generateRegistrationOptions`, `verifyRegistrationResponse`, `generateAuthenticationOptions` e `verifyAuthenticationResponse`;
  - `attestationType: 'none'` é o recomendado: o atestado só serve a quem confere o fabricante;
  - guardar por chave: o id da credencial (indexado), a chave pública em bytes, o contador, os transportes, o `deviceType` (`singleDevice` ou `multiDevice`), o `backedUp` e um id WebAuthn da pessoa separado do id interno;
  - as credenciais numa tabela própria; o contador novo depois de cada uso. O contador que não sobe pode indicar um aparelho clonado, mas alguns mandam sempre 0 (o Touch ID do macOS).
- **Guia do Google para o servidor** [O] (developers.google.com/identity/passkeys/developer-guides/server-registration):
  - o id da credencial como chave primária da tabela das credenciais; um id da pessoa sem dado pessoal (não usar como chave primária);
  - guardar o AAGUID (para dizer o gerenciador), o estado de cópia e os transportes;
  - `residentKey: 'required'`; `excludeCredentials` com as chaves que a pessoa já tem, para o mesmo gerenciador não duplicar;
  - conferir sempre o desafio; o nome da chave pelo AAGUID, e, com o AAGUID em zeros, pelo aparelho.
- **Lista da comunidade dos AAGUIDs** [O] (github.com/passkeydeveloper/passkey-authenticator-aaguids, `aaguid.json`, lido em 02/11/2026): só para mostrar o nome do gerenciador na tela de contas, sem garantia de que continue no ar. Os usados no Liame: `ea9b8d66-…-b6b48cb575d4` Google Password Manager; `dd4ec289-…-70fa845d4bf2` iCloud Keychain (Managed); `08987058-…`, `9ddd1817-…` e `6028b017-…` Windows Hello; `adce0002-…-0b25f1f05503` Chrome on Mac; `bada5566-…` 1Password; `531126d6-…` Dashlane. A Apple manda o AAGUID em zeros.
- **NIST SP 800-63B-4** (§17.1): os autenticadores sincronizáveis (passkeys) são aceitos, com requisitos.
- **Regra do Liame:** a chave vale pelo código do app (D-A7-12); o aparelho confirma a pessoa (`userVerification: required`); quem perde todas as chaves recupera pelo app ou pelos códigos, nunca pelo e-mail sozinho (D-A7-57). Na entrada sem senha (D-A7-55), as opções não listam as chaves (`allowCredentials` vazio: a chave do aparelho diz quem é), e o servidor confere, além da assinatura, o identificador que a chave devolve (`userHandle`) com o id WebAuthn da pessoa; a chave que não existe mais não diz de quem seria.

---

## 18. Cobrança do Liame: meios de pagamento, Pix Automático e nota de serviço

*Páginas oficiais lidas em 22/10/2026, para a D-A7-2 (por onde se paga) e a D-A7-3 (a nota fiscal) do plano da A7 (`plano-a7.md` §8). A escolha do meio de pagamento é do dono: a comparação, com a recomendação, vai a ele antes do código.*

### 18.1 Pix Automático (as regras do Banco Central)

*Guia de implementação do Pix Automático, versão 1.3, de 19/08/2026 [O] (bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf), e Resolução BCB nº 482, de 05/06/2025 [O] (o texto oficial, pela API de normativos do Banco Central), que mudou o art. 11-T do Regulamento do Pix (anexo à Resolução BCB nº 1, de 12/08/2020).*

- **Quem pode receber:**
  - "Recebimentos por meio do Pix Automático devem ser disponibilizados exclusivamente para usuários recebedores detentores de CNPJ" (guia);
  - desde 16/06/2025, o Pix Automático "pode ser ofertado apenas para usuário recebedor pessoa jurídica que: I - esteja com número de inscrição no CNPJ ativo há pelo menos seis meses; e II - não possua indícios de cometimento de fraude, de acordo com critérios estabelecidos pelo próprio participante do usuário recebedor" (Resolução BCB nº 482, art. 11-T, §1º); o banco ou meio de pagamento confere a idoneidade antes de contratar e durante o contrato (§7º);
  - **para o Liame:** o CNPJ da SISTER TECNOLOGIA LTDA começou em 30/06/2026 e está ativo (dados abertos da Receita, lidos pela BrasilAPI em 22/10/2026 [S]; a data foi confirmada pelo dono, pelo cartão CNPJ, em 22/10/2026). **O Pix Automático só pode ser contratado a partir de 30/12/2026**, em qualquer meio de pagamento. Até lá, o PIX da assinatura é a cobrança comum (QR Code ou copia e cola a cada mês).
- **Oferecer é escolha de cada instituição:** "A implementação do Pix Automático pelos participantes do Pix é facultativa na ponta recebedora"; quem oferece dá ao recebedor a "API Pix ou arquivo padronizado". Por isso a §18.2 confere quem oferece.
- **Tarifa:** "O PSP recebedor poderá cobrar tarifa do usuário recebedor"; "É vedada cobrança de tarifa do usuário pagador".
- **Periodicidade:** "semanal, mensal, trimestral, semestral ou anual" (a assinatura do Liame é mensal, Termos 10).
- **Autorização:** quatro jornadas: (1) sem QR Code, com a confirmação no app do banco do pagador; (2) QR Code só com a recorrência; (3) QR Code com o primeiro pagamento na hora e a recorrência; (4) a recorrência oferecida depois de pagar uma cobrança por QR Code. O pedido de autorização espera a resposta pelo "prazo máximo de 30 dias" (o recebedor pode dar menos) e expira; o pagador pode recusar dizendo o motivo; mandar de novo a mesma proposta a quem não autorizou há menos de trinta dias é envio "excessivo".
- **Cada cobrança:** o recebedor manda a instrução de pagamento "entre dois dias e dez dias corridos antes da data prevista para a liquidação"; o débito sai na janela de 0h a 8h; sem saldo ou limite, o banco do pagador avisa às 8h e tenta de novo no mesmo dia, com a última tentativa "obrigatoriamente, entre 18h e 21h"; "Após as 21h não devem mais ser realizadas tentativas".
- **Novas tentativas depois do vencimento:** só quando a recorrência permite (a política é "definida exclusivamente pelo usuário recebedor", no campo `politicaRetentativa`): no "prazo máximo de sete dias corridos", "no máximo, em três datas diferentes", com o mesmo valor, pedidas pelo recebedor (`POST /cobr/{txid}/retentativa/{data}`) até as 23h59 do dia anterior.
- **Cancelamento:**
  - o do pagador "é imediato" e cancela todos os agendamentos daquela autorização, inclusive as novas tentativas, menos os do próprio dia; o banco do pagador avisa o do recebedor (motivo `CCLD`);
  - o recebedor também pode cancelar a recorrência, por iniciativa própria ou a pedido do cliente, e a autorização perde efeito.
- **Começo:** o Pix Automático funciona desde 16/06/2025 (Relatório de Gestão do Pix 2023–2025 do Banco Central [O]; a data de efeito também está na Resolução BCB nº 482).

### 18.2 Meios de pagamento (assinatura no cartão e no PIX)

*Páginas oficiais de cada um, lidas em 22/10/2026 (a data de atualização da página vai entre parênteses quando ela mostra). Preço é o da tabela pública, que todos dizem poder mudar por contrato; o que não achei vira [NC]. Cada um traz também o tempo de mercado e o porte. Os dois que o Regem já usa no PIX das lojas vêm primeiro.*

- **Mercado Pago** [O]:
  - **Pix Automático:** não aparece na documentação técnica para quem recebe: nenhuma página nem endpoint no índice completo dos guias (developers/pt/docs/llms.txt, 3.904 linhas) e da referência; a API de Assinaturas (`POST /preapproval`) só recebe `card_token_id`; os blogs se contradizem (os de 03/06 e 12/06/2026 dizem que as Assinaturas aceitam o Pix Automático; o de 03/10/2026 diz que o PIX "exige que o cliente autorize cada cobrança manualmente"); os termos (15/09/2026) já citam o produto entre as formas de iniciar um PIX. Para a API: [NC];
  - **cartão:** assinaturas com ou sem plano (pausar, cancelar, reativar; atualização do cartão pelas bandeiras); o CardForm do MercadoPago.js põe os campos num iframe, para "garantir que os dados inseridos pelos titulares do cartão não cheguem aos seus servidores"; a cobrança recusada tem até 4 tentativas em 10 dias, e "Após 3 parcelas com pagamentos recusados a assinatura será automaticamente cancelada";
  - **preço** (mercadopago.com.br/ajuda/33399): sem mensalidade; cartão 4,98% na hora (depois de análise), 4,49% em 14 dias ou 3,98% em 30 dias (a página comercial de Assinaturas diz 4,49% na hora e 3,99% em 30); PIX 0,99%; boleto R$ 3,49;
  - **nota:** não pela API [NC]; o Sistema de Gestão (R$ 79 por mês) emite NF-e e NFC-e, e os blogs se contradizem sobre a NFS-e;
  - **aviso:** assinado com HMAC SHA-256 no cabeçalho `x-signature` (chave secreta do painel); reenvio a cada 15 minutos; a página diz que a configuração pelo painel "não está disponível para integrações com QR Code e nem Assinaturas", mas lista os tópicos de assinatura, e o `POST /preapproval` não tem `notification_url` (como o aviso da assinatura chega assinado: [NC]); `X-Idempotency-Key`;
  - **contrato e dados:** CPF ou CNPJ; qualquer parte termina o contrato "a qualquer momento", sem causa (6.14), e o Mercado Pago pode mudar os termos "a qualquer momento, sem aviso prévio" (6.13); a infraestrutura pode ficar em outro país; acordo de tratamento de dados [NC];
  - **desde e porte:** no Brasil desde janeiro de 2004 (relatório 10-K de 2012 do Mercado Livre na SEC); 88 milhões de usuários por mês nos serviços financeiros da América Latina e US$ 101 bilhões de volume no 2º trimestre de 2026 (carta do trimestre), sem número só do Brasil; Mercado Pago Instituição de Pagamento Ltda., do Mercado Livre (Nasdaq).
- **PagBank** (PagSeguro) [O]:
  - **Pix Automático:** não para quem recebe pela API: "Atualmente, o Pagamento Recorrente aceita cartão de crédito e boleto bancário (apenas na API)"; a assinatura só aceita `CREDIT_CARD` e `BOLETO`; no Checkout Recorrente, "Novas formas de pagamento estarão disponíveis em breve". Do lado de quem paga, o app aceita propostas de Pix Automático, e o blog fala em tarifa de até 1,89% para quem recebe;
  - **cartão:** API de pagamentos recorrentes só para empresa aprovada no cadastro, com a produção liberada pelo time de Integrações e homologação de até 4 dias úteis; o cartão é cifrado no navegador (`PagSeguro.encryptCard()`), mas em campos da página do lojista (sem iframe do PagBank), ou vai pelo Checkout Recorrente, hospedado; até 3 novas tentativas automáticas, a cada 1, 3, 5 ou 7 dias;
  - **preço:** a API recorrente não publica tarifa [NC]; a tabela do Checkout: PIX 1,89%, crédito 4,99% + R$ 0,40 em 14 dias ou 3,99% + R$ 0,40 em 30; o link recorrente passa a 4,20% depois da promoção; recebimento inicial em 5 dias;
  - **nota:** não emite [NC] (o PagVendas emite NF-e e NFC-e);
  - **aviso:** nos pedidos, o cabeçalho `x-authenticity-token` traz o SHA-256 de `{token}-{payload}`, com o token da conta (não é HMAC); há uma API de notificação nova, com ECDSA, que a própria página ainda manda confirmar antes de usar; a autenticação dos avisos de assinatura: [NC]; `x-idempotency-key` por 48 horas;
  - **contrato e dados:** prazo indeterminado, rescisão "a qualquer momento" (18.4), mudança que restrinja condições com 30 dias de aviso; dados em servidores "no Brasil ou no exterior" (normas do Grupo UOL, 21/07/2021); acordo de tratamento de dados [NC];
  - **desde e porte:** desde 2006 (investors.pagbank.com); 34,1 milhões de clientes, R$ 133,4 bilhões de volume e 6,2 milhões de lojistas ativos no 2º trimestre de 2026 (resultado do trimestre); instituição de pagamento emissora de moeda eletrônica, emissora de pós-pago e adquirente, com o BancoSeguro como banco; PagSeguro Digital Ltd. (NYSE), do Grupo UOL.
- **Asaas** [O]:
  - **Pix Automático:** pela API, só na Jornada 3 (o primeiro QR Code cobra a primeira mensalidade e colhe a autorização), com as cobranças criadas por nós ou por uma assinatura (docs.asaas.com/docs/pix-automatico, 25/09/2026); quem pode: conta de empresa e "CNPJ ativo há pelo menos seis meses" (docs.asaas.com/docs/faq-2); a página em inglês ainda diz "Feature with controlled access" (pedir ao time de integrações, 13/10/2026); "não há nenhum custo adicional por utilizar a funcionalidade. Aplicam-se apenas as taxas padrões de recebimento via Pix" (central de ajuda, 02/10/2026); novas tentativas `ALLOW_THREE_IN_SEVEN_DAYS`, escolhidas só ao criar;
  - **cartão:** assinatura pela API (`POST /v3/subscriptions`); para o número não passar pelo nosso servidor, o Asaas Checkout, página hospedada que cria a assinatura no fim ("Os dados são inseridos em uma página controlada pelo Asaas"; pela API ou pela tokenização no servidor, "Sua infraestrutura permanece no escopo" do PCI, docs.asaas.com/docs/pci-dss-1); sem biblioteca para o navegador [NC]; a régua de novas tentativas só aparece no blog (três no dia do vencimento e mais duas, uma a cada 24 horas);
  - **preço** (asaas.com/precos-e-taxas): sem mensalidade nem adesão; PIX recebido R$ 1,99 (R$ 0,99 nos três primeiros meses); cartão R$ 0,49 + 2,99% (o FAQ da mesma página diz 1,99% na assinatura: só a conta confirma); cartão recebido em 32 dias, PIX em segundos;
  - **nota:** o próprio Asaas emite a NFS-e pela API, a R$ 0,49 por nota (a mesma página também a lista entre os serviços grátis), "integradas ao Portal Nacional de NFS-e", e emite sozinho a cada cobrança da assinatura (asaas.com/nota-fiscal; docs.asaas.com/docs/notas-fiscais, 31/08/2026); pede empresa, e a homologação na prefeitura não vale para quem emite pelo Portal Nacional;
  - **aviso:** um token fixo no cabeçalho `asaas-access-token` (32 a 255 caracteres), IPs publicados; sem assinatura HMAC nem mTLS [NC]; entrega "at least once" (guardar o `id` e não repetir), envio em sequência opcional (mantém a ordem), até 15 tentativas;
  - **contrato e dados:** prazo indeterminado, "Qualquer parte pode rescindir o contrato a qualquer momento"; pode reter valores por até 120 dias; exige CNPJ; os dados "poderão ser transferidos e tratados fora do Brasil"; publica o acordo de tratamento de dados (operador; a cláusula 2.1 diz "co-Controlador");
  - **desde e porte:** S/A desde 2013, em Joinville (SC) (asaas.com/sobre-nos); "Ultrapassamos a marca dos 200 mil clientes" (2025); instituição de pagamento desde 2021 e sociedade de crédito (SCFI) desde 2026; capital fechado.
- **Efí** (ex-Gerencianet) [O]:
  - **Pix Automático:** pela API Pix do Banco Central (`/v2/rec`, `/v2/solicrec`, `/v2/cobr` e a retentativa), nas quatro jornadas, com conta Efí Empresas (dev.efipay.com.br/docs/api-pix/pix-automatico, 14/10/2026); CNPJ ativo e regular há pelo menos seis meses; **R$ 3,50 por Pix Automático liquidado** (sejaefi.com.br/tarifas);
  - **cartão:** planos e assinaturas (boleto e cartão); o cartão é cifrado no navegador por uma biblioteca da Efí, que devolve o `payment_token` (a geração no servidor foi descontinuada, 29/07/2026); nova tentativa só pedida por nós (`POST /v1/charge/:id/retry`);
  - **preço:** PIX 1,19%; cartão à vista 3,49%, recebido em até 31 dias; "Pagamento recorrente GRÁTIS"; conta grátis, com tarifa de R$ 39,90 se ficar 120 dias sem movimento;
  - **nota:** não emite [NC];
  - **aviso:** o do PIX exige mTLS ("Por norma do Banco Central, será necessário a inserção de uma chave pública da Efí em seu servidor"), com até 9 novas tentativas; o das cobranças traz só um token, e os dados vêm da consulta ("Por segurança, as informações da transação serão enviadas somente quando seu sistema consultá-las");
  - **contrato e dados:** o usuário cancela "A qualquer tempo"; guarda de 5 anos; dados no Brasil ou no exterior; acordo de tratamento de dados [NC];
  - **desde e porte:** desde 2007, como Gerencianet, em Ouro Preto (MG) (sejaefi.com.br/sobre-o-efi-bank; a página dá 2022 e 2023 para a troca de nome); "mais de 770 mil clientes"; instituição de pagamento desde 2019 (código 364) e SCFI desde 2021; capital fechado.
- **iugu** [O]:
  - **Pix Automático:** em produção, sem ambiente de testes; nas assinaturas desde 16/07/2026, com as jornadas 2, 3 e 4; até 3 novas tentativas por fatura; tarifa [NC];
  - **cartão:** assinaturas, iugu.js no navegador (a tokenização pela API é só para quem é PCI), checkout hospedado, régua de cobrança de até 30 ações;
  - **preço:** não publicado; planos com mensalidade negociada (iugu.com/planos);
  - **nota:** não emite [NC] (só uma extensão do Chrome da eNotas, de 2023);
  - **aviso:** Basic Authentication com chave fixa; sem HMAC, mTLS nem regra de idempotência [NC];
  - **contrato e dados:** saída com 30 dias de aviso; retenção de até 365 dias; nuvem fora do Brasil; **incidente de segurança em 11/07/2026**: "Em uma parcela restrita da base houve acesso à credenciais e saldo" (iugu.com/juridico/comunicado). O Regem tirou a iugu dos gateways em agosto de 2026;
  - **desde e porte:** desde 2012 (iugu.com/sobre-a-iugu); "150 mil contas atendidas" e "R$ 81 bilhões de transações por ano", sem o período; instituição de pagamento desde 2020; capital fechado.
- **Vindi** (LWSA) [O]:
  - **Pix Automático:** sim, "integrado à gestão de cobranças recorrentes" (blog.vindi.com.br/pix-automatico, 03/06/2026), com o link de autorização na assinatura (`pix_automatic_consent_url`); a tarifa é a do banco que recebe ("Os valores variam conforme o PSP");
  - **cartão:** assinaturas; o cartão vai do navegador para a Vindi (`POST /v1/public/payment_profiles`); novas tentativas automáticas configuráveis;
  - **preço** (vindi.com.br/precos): mensalidade de R$ 299 (Essential), **R$ 499 no Pro, o primeiro com "Integração via API"**, ou R$ 1.119 (Premium); cartão a partir de 2,75%, recebido em 30 dias; PIX 0,95% (mínimo de R$ 1,60); mais R$ 0,39 por transação aprovada e R$ 0,40 de antifraude;
  - **nota:** não emite; parceiro NFe.io, contratado e pago à parte;
  - **aviso:** usuário e senha na URL ou parâmetro secreto; sem HMAC [NC]; até 8 tentativas em cerca de 48 horas (outro artigo diz 10);
  - **contrato e dados:** termos 01/2026: cancelamento "desde que cumpra o aviso prévio de 60 (sessenta) dias" (a página de preços diz "Cancele quando quiser"), renovação mensal automática, a mensalidade cobrada "independentemente do êxito na cobrança", reajuste anual pelo IPCA; os dados podem ser tratados fora do Brasil, "notadamente nos Estados Unidos";
  - **desde e porte:** desde 2013, da LWSA (B3) desde 2021 (vindi.com.br/sobre); sem número próprio: a operação de pagamentos da LWSA movimentou R$ 2,3 bilhões no 2º trimestre de 2026 (release do trimestre); a LWSA pediu ao Banco Central a licença de instituição de pagamento para a Vindi em 2024 [S], e se ela saiu: [NC].
- **Pagar.me** (Stone) [O]:
  - **Pix Automático:** não: "⚠️ Pix não disponível para recorrência" (docs.pagar.me, 24/07/2026); a assinatura aceita cartão, boleto e débito;
  - **cartão:** planos e assinaturas; o cartão vira token no navegador, pela chave pública; checkout hospedado; atualização automática do cartão vencido;
  - **preço** (pagar.me/ofertas): sem mensalidade; PIX 0,99%; crédito à vista 4,19%; recebe na conta da Stone no dia seguinte, mas o pagamento de vendedor novo "pode ser retido por até 30 dias por questões de análise";
  - **nota:** não emite; aplicativo da NFe.io, com conta própria;
  - **aviso:** reenvio configurável e manual; a forma de autenticar o aviso não aparece [NC];
  - **contrato e dados:** exige CNPJ; os dados podem ir aos Estados Unidos, à Inglaterra e a Portugal; os termos são um PDF só de imagem [NC];
  - **desde e porte:** fundada em 2013 e comprada pela Stone em 2016 [S]; o site diz "Pagar.me agora é Stone"; sem número próprio (a Stone teve 4,8 milhões de clientes ativos no 2º trimestre de 2026); é subadquirente, sob a licença da Stone Instituição de Pagamento (balanço de 2025).
- **Stripe** (conta brasileira) [O]:
  - **Pix Automático:** não: "O Pix Automático não está disponível para empresas domiciliadas no Brasil" (docs.stripe.com/payments/pix); o PIX avulso de conta brasileira é "apenas para convidados" (stripe.com/br/pricing/local-payment-methods);
  - **cartão:** Billing, com novas tentativas automáticas (o padrão recomendado é de oito em duas semanas); o cartão vai direto para a Stripe;
  - **preço** (stripe.com/br/pricing): 3,99% + R$ 0,39 por cartão nacional (a página do Billing diz + R$ 0,50) e mais 0,7% do volume no Billing; sem mensalidade; cartão recebido em 30 dias;
  - **nota:** não emite ("We also do not generate invoices for the services or products you sell"); há um aplicativo da NFE.io [S];
  - **aviso:** assinado (HMAC SHA-256 no cabeçalho `Stripe-Signature`, com tolerância de cinco minutos); `Idempotency-Key` em todo `POST`;
  - **contrato e dados:** rescisão a qualquer momento; o acordo de tratamento de dados transfere os dados para a Stripe, LLC, nos Estados Unidos;
  - **desde e porte:** no Brasil em teste desde fevereiro de 2021 [S]; no mundo, US$ 1,9 trilhão de volume em 2025 e mais de 5 milhões de empresas (stripe.com/br/newsroom); sem número do Brasil; instituição de pagamento credenciadora (rodapé do contrato).
- **Custo de uma cobrança de exemplo de R$ 200** (só para comparar; o preço dos planos é do dono, D-A7-4), pelas tabelas acima: no cartão, Asaas R$ 6,47 (mais R$ 0,49 da nota), Efí R$ 6,98, Mercado Pago R$ 7,96 (em 30 dias), PagBank R$ 8,38 (tabela do Checkout), Pagar.me R$ 8,38, Stripe R$ 9,77 e Vindi R$ 6,29 mais a mensalidade de R$ 499; no PIX, Asaas R$ 1,99 (comum ou automático), Efí R$ 2,38 (comum) ou R$ 3,50 (automático), Mercado Pago e Pagar.me R$ 1,98 (comum), Vindi R$ 2,29 (comum) e PagBank R$ 3,78 (comum).

### 18.3 Nota fiscal de serviço (NFS-e)

- **Rio de Janeiro** [O] (carioca.rio, página "ISS – Emissão de nota fiscal eletrônica – Nota Carioca", atualizada em 01/12/2025): a partir de 1º de janeiro de 2026, os contribuintes do ISS do município "deverão emitir a NFS-e de padrão nacional, através do emissor nacional". A empresa é do Rio (cartão CNPJ e dados abertos da Receita). Pela imprensa [S]: o Decreto Rio nº 56.921, de 03/10/2025, e a Portaria F/REC-RIO/CIS nº 324, de 27/01/2026, que declarou "indisponibilidade temporária" do município no tratamento da NFS-e nacional; se isso já se resolveu: [NC].
- **A API do Sistema Nacional NFS-e** [O] (gov.br/nfse, "Manual dos Contribuintes – Guia para utilização das API's do Emissor Público Nacional", arquivo v1.2 de outubro de 2025; a página da documentação foi atualizada em 15/08/2026):
  - `POST /nfse` recebe a DPS (o XML da declaração do serviço, assinado) e gera a NFS-e na hora ("Geração síncrona"), ou devolve o motivo da rejeição; a DPS que traz a chave de uma nota já emitida a substitui, e a original é cancelada por um evento;
  - `GET /nfse/{chaveAcesso}` consulta a nota; `GET /dps/{id}` devolve a chave só a quem está na nota, reconhecido pelo "certificado digital da conexão";
  - o cancelamento e os outros eventos vão por `POST /nfse/{chaveAcesso}/eventos` (mensagem em JSON, com o XML assinado pelo emissor);
  - `GET /parametros_municipais/...` traz as alíquotas, as retenções e os benefícios do município; há um ambiente de produção restrita para testes.
- **Para o Liame (D-A7-3):** a nota de uma empresa do Rio sai no padrão nacional: pelo meio de pagamento (o Asaas emite pelo Portal Nacional), por um emissor à parte (NFe.io, eNotas) ou pela API nacional, com o certificado digital da empresa. O código de serviço, a alíquota e as retenções seguem com o contador.

### 18.4 O que a comparação decide (D-A7-2)

- **Cartão e Pix Automático pela API, hoje:** Asaas, Efí e iugu; a Vindi também, com mensalidade de R$ 499 para ter a API. Os dois que o Regem já usa (Mercado Pago e PagBank) não oferecem o Pix Automático a quem recebe pela API, nem a Stripe e a Pagar.me.
- **Nota:** só o Asaas emite a NFS-e (no padrão nacional, a R$ 0,49); nos outros, ela sai por um emissor à parte ou pela API nacional.
- **Aviso:** assinado na Stripe e no Mercado Pago (HMAC) e com mTLS no PIX da Efí; no Asaas, na Vindi e na iugu, um token fixo ou senha. Para a A7-2 (o aviso só vale com a assinatura certa), o aviso sem assinatura só serve de sinal: o Liame lê a cobrança na API do meio de pagamento antes de mudar a assinatura.
- **Recomendação levada ao dono em 22/10/2026:** o Asaas como base (cartão pela página hospedada, PIX e Pix Automático, nota no padrão nacional, sem mensalidade, rescisão a qualquer momento, acordo de tratamento de dados publicado), com a integração escrita por trás de uma interface de meio de pagamento, para somar outro meio se o primeiro falhar ou ficar caro (a Efí no Pix Automático, o Mercado Pago no cartão) e a API nacional como reserva da nota.
- **Regra do Liame (D-A7-2, escolhida pelo dono em 22/10/2026):** o **Asaas**, com a integração por trás de uma interface de meio de pagamento. O **Pix Automático fica pronto e desligado no início**, por decisão do dono ("não é prioridade, pode deixar pronto porém não usar de início"): no começo, a assinatura se paga com o PIX a cada mês ou com o cartão. Os planos são dois, o Essencial a R$ 249,00 e o Completo a R$ 449,00 por mês (D-A7-4).
- **Para o código (W2), viram teste (V99):** o Pix Automático só a partir de 30/12/2026 (o CNPJ de seis meses); o aviso sem assinatura nunca muda a assinatura sem a leitura da cobrança na API; nenhum número de cartão no Liame (página hospedada ou campo do meio de pagamento); a instrução do Pix Automático sai de 2 a 10 dias antes do vencimento, e as novas tentativas acabam até o 7º dia depois dele, antes da parada do 10º dia (Termos 10.4, D-A7-6).

### 18.5 A API do Asaas, para a integração (W2)

*Páginas oficiais lidas em 23/10/2026: a documentação (docs.asaas.com, com a data de atualização de cada página entre parênteses) e a Central de Ajuda do próprio Asaas (com a data de edição do artigo). O que a documentação não diz vira [NC].*

- **Autenticação e ambientes** [O] (autenticação, 13/10/2026; chaves de API, 13/10/2026):
  - a chave vai no cabeçalho `access_token`; a de outro ambiente, a ausente ou a inválida dão 401;
  - Sandbox em `https://api-sandbox.asaas.com/v3` (chave `$aact_hmlg_`) e produção em `https://api.asaas.com/v3` (chave `$aact_prod_`);
  - "O header `User-Agent` é obrigatório para novas contas raiz criadas a partir de 13/06/2024" (a do Liame é nova); a resposta sem ele: [NC] (o Liame manda em toda chamada, e o teste da W2a trata a falta como recusa);
  - a chave aparece uma vez só e não se recupera; sem uso, é desabilitada em 3 meses e expira em 6;
  - GET com corpo responde 403.
- **Limites** [O] (rate e quota limit, 13/10/2026):
  - 25.000 requisições a cada 12 horas por conta, e até 50 GET ao mesmo tempo; alguns endpoints têm limite próprio [NC: quais];
  - acima do limite, 429 com os cabeçalhos `RateLimit-*`, sem `Retry-After` (ele só vem no 403 do bloqueio temporário);
  - não há chave de idempotência: o `externalReference`, com o controle de repetição do lado de quem chama (cobrança duplicada após retry, 01/09/2026).
- **Cliente** [O] (criar cliente, 08/09/2026; notificações, 27/08/2026):
  - `POST /v3/customers`, com `name` e `cpfCnpj` obrigatórios e o `externalReference`;
  - a API aceita cliente duplicado: procurar por `cpfCnpj` ou `externalReference` antes de criar;
  - as notificações do Asaas ao cliente nascem ligadas e têm taxa: `notificationDisabled: true` já na criação.
- **Cobrança** [O] (criar cobrança, 08/09/2026; QR Code do PIX, 08/09/2026; excluir cobrança, 08/09/2026):
  - `POST /v3/payments` com `customer`, `billingType` (`PIX`, `CREDIT_CARD`, `BOLETO` ou `UNDEFINED`, em que o pagador escolhe na fatura), `value`, `dueDate`, `description` (até 500 letras) e `externalReference`; o estado se acompanha pelos avisos, não por consultas repetidas;
  - o QR Code do PIX (`GET /v3/payments/{id}/pixQrCode`) é dinâmico e pago uma vez só; com chave Pix cadastrada, vale até 12 meses depois do vencimento; sem chave, até as 23:59 do dia;
  - remover (`DELETE /v3/payments/{id}`) não devolve dinheiro e pode ser desfeito (`restore`); o que a leitura (`GET /v3/payments/{id}`) devolve para a cobrança removida não está escrito [NC] (a W2a, parte 2, trata o 404 e o `deleted: true` do mesmo jeito: a cobrança não vale mais), nem o que acontece ao remover a cobrança já recebida [NC] (o Liame não remove: a fatura cancelada com a cobrança paga para e chama a distribuição);
  - cobrança com `dueDate` no passado: [NC] (a W2a manda a fatura atrasada vencendo hoje, no fuso da empresa, e o teste trata o vencimento no passado como recusado); o formato exato de `invoiceUrl` e de `status` também não tem regra escrita [NC]: o Liame grava só o que cabe nas regras dele (o endereço em `https`, a situação em maiúsculas) e deixa o resto vazio para a releitura.
- **Valor mínimo e teto** [O] (Central, editado em 19/08/2026): de R$ 5 a R$ 500.000 por cobrança para pessoa jurídica; até 100 cobranças por dia com a conta em análise e 2.000 com ela aprovada. Mínimo diferente para PIX e cartão: [NC].
- **Cartão sem o número no Liame** [O] (cartão, 22/10/2026; PCI-DSS, 22/10/2026; redirecionamento, 04/08/2026):
  - a fatura hospedada (`invoiceUrl`) e o Asaas Checkout "podem reduzir o escopo" do PCI; a tokenização no servidor deixa a infraestrutura de quem integra no escopo e, em produção, "depende de habilitação e está sujeita à análise";
  - a volta à página do Liame (`callback.successUrl`) tem de ser do domínio cadastrado nos dados comerciais da conta.
- **Assinatura no cartão** [O] (FAQ de assinaturas, 26/08/2026; criar assinatura, 08/09/2026; Central, editados em 28/08, 21/09 e 01/10/2026):
  - `POST /v3/subscriptions`, com ciclo `MONTHLY`, `nextDueDate` e `externalReference`; cada cobrança nasce 40 dias antes do vencimento (a conta pode mudar para 14 ou 7 dias);
  - pela fatura, o cartão informado na primeira cobrança é cobrado sozinho nas seguintes; recusado até 2 dias depois do vencimento, ele sai da assinatura;
  - **mudar o valor de uma assinatura no cartão exige a tokenização habilitada**; a Central manda criar outra assinatura quando a do cartão já está confirmada, e o esquema do `PUT` não lista `value` [NC: testar no Sandbox];
  - remover a assinatura apaga as cobranças pendentes e as vencidas.
- **Avisos (webhooks)** [O] (eventos de cobrança, 13/10/2026; criar webhook pela API, 13/10/2026; penalização de filas, 13/10/2026; FAQ de webhooks, 28/08/2026; IPs oficiais, 28/08/2026):
  - o token (`authToken`, de 32 a 255 letras, sem espaços, nunca uma chave de API) vai em todo aviso, no cabeçalho `asaas-access-token`; até 10 webhooks por conta; o envio em sequência (`SEQUENTIALLY`) mantém a ordem, e um evento com falha atrasa os seguintes;
  - o `id` do evento é o mesmo nas reentregas (a entrega é "at least once"); são 15 tentativas, de 30 segundos a 3 horas, e **com 15 falhas seguidas a fila daquele webhook para**; os eventos ficam guardados por 14 dias;
  - o Asaas espera a resposta por 10 segundos e não segue redirecionamento; uma página diz que só o 200 é sucesso, e outra aceita qualquer 2xx: responder 200;
  - no PIX, `PAYMENT_CREATED` e depois `PAYMENT_RECEIVED`; no cartão, `PAYMENT_CONFIRMED` e, 32 dias depois, `PAYMENT_RECEIVED`; e os eventos de estorno, de assinatura e de checkout;
  - na produção, os avisos saem de quatro IPs publicados (o Sandbox pode ter outros), com o `User-Agent` `Asaas_Prod/3.0` ou `Asaas_Sandbox/3.0`.
- **Gerenciar o aviso pela API (W2a, parte 3a)** [O] (criar webhook, 08/09/2026; criar webhook pela API, 13/10/2026; listar webhooks, 08/09/2026; atualizar webhook, 08/09/2026; como reativar fila interrompida, 28/08/2026; fila pausada e penalização de filas, lidas em 25/10/2026):
  - criar: `POST /v3/webhooks`, com `name`, `url`, `email`, `enabled`, `interrupted`, `sendType` e `events` obrigatórios, e `apiVersion` e `authToken` opcionais; o e-mail recebe as comunicações do Asaas sobre o aviso. A página diz que o token volta só na criação, mas o esquema da resposta não tem o campo, só o `hasAuthToken` [NC: conferir no Sandbox];
  - listar: `GET /v3/webhooks` (até 100 por página), com `enabled`, `interrupted`, `hasAuthToken`, `sendType`, `events` e `penalizedRequestsCount` (os envios penalizados) de cada um; o token nunca volta;
  - atualizar: `PUT /v3/webhooks/{id}`, em que o campo que não vem fica como está; o `email` e o `apiVersion` não entram (só aparecem na resposta). Com `interrupted: false`, a fila parada volta a andar, e os eventos guardados saem na ordem; a página recomenda corrigir a causa antes, porque a fila para de novo com novas falhas seguidas;
  - remover: `DELETE /v3/webhooks/{id}`, citado sem o formato da resposta [NC];
  - enquanto a fila está parada, os eventos seguem sendo gerados e guardados, e os de mais de 14 dias somem; a interrupção vale só para aquele webhook. Se o Asaas avisa por e-mail que a fila parou: [NC].
- **Devolução** [O] (estornar cobrança, 08/09/2026; estornos, 04/08/2026; Central, editados em 18 e 19/08/2026):
  - `POST /v3/payments/{id}/refund`; sem valor, a devolução é integral;
  - no cartão, confirmado ou recebido há até 365 dias (até 10 dias úteis para aparecer na fatura; a Central diz até 5); no PIX, recebido há até 90 dias e com saldo na conta (logo depois do recebimento pode faltar saldo: 400), e as taxas não voltam;
  - a devolução só está feita com o `status` `DONE`.
  - *Reconferido em 29/10/2026 para a W2a, parte 3b* (estornar cobrança, editada em 08/09/2026; estornos, 04/08/2026; eventos para cobranças, 27/10/2026; Security):
    - **o corpo:** `value` (o total a estornar), `description` e `splitRefunds` (o estorno das divisões), todos opcionais;
    - **a resposta:** a cobrança inteira, com o array `refunds`. Cada estorno traz `dateCreated`, `status`, `value`, `description`, `transactionReceiptUrl`, `refundedSplits` e, no PIX, `endToEndIdentifier` e `effectiveDate`. O esquema não tem o id do estorno;
    - **as situações do estorno:** `PENDING`, `AWAITING_CRITICAL_ACTION_AUTHORIZATION`, `AWAITING_CUSTOMER_EXTERNAL_AUTHORIZATION`, `CANCELLED` e `DONE`; as da cobrança no caminho, `REFUND_REQUESTED`, `REFUND_IN_PROGRESS` e `REFUNDED`;
    - **o que a página de estornos manda:** "a existência do array `refunds` não significa que o valor já foi devolvido"; "uma cobrança pode possuir mais de um estorno", então não vale olhar só o primeiro; e o cancelado "não deve ser considerado devolvido";
    - **os eventos:** `PAYMENT_REFUND_IN_PROGRESS` (a liquidação agendada), `PAYMENT_REFUNDED`, `PAYMENT_PARTIALLY_REFUNDED` e `PAYMENT_REFUND_DENIED` ("disponível somente para boletos");
    - **o PIX** aceita o estorno integral ou vários parciais, desde que o total não passe do valor da cobrança;
    - **[NC]:** o que acontece ao pedir o mesmo estorno duas vezes, os motivos do 400 (só o do saldo é descrito, sem o código), o prazo do estorno do PIX nesta página (a Central diz 90 dias) e a página própria do `AWAITING_CRITICAL_ACTION_AUTHORIZATION`. As ações críticas do Asaas (Security) pedem o token por SMS ou pelo app, e a ação pendente não conta como feita.
- **Sandbox** [O] (confirmar pagamento, 08/09/2026; cartão de teste, 02/09/2026; aprovar conta, 08/09/2026): confirmar um pagamento por `POST /v3/sandbox/payment/{id}/confirm` (e vencer por `/overdue`); cartões de recusa publicados; aprovar a conta por `POST /v3/sandbox/myAccount/approve`; e-mail e SMS podem sair no Sandbox.
- **Nota fiscal (W4)** [O] (agendar nota, 25/09/2026; webhook de notas, 27/08/2026): `POST /v3/invoices`, ligada à cobrança; a nota está emitida com o aviso `INVOICE_AUTHORIZED` e falhou com `INVOICE_ERROR`; a assinatura pode emitir sozinha na confirmação do pagamento.
- **O que isso decide no desenho da W2:** `plano-a7.md` §4, D-A7-27 a D-A7-33.

### 18.6 O Pix Automático na API do Asaas (02/11/2026)

*Lido na documentação oficial em 02/11/2026 (docs.asaas.com, as páginas em `.md` e o OpenAPI de cada página da referência; entre colchetes, a data da última atualização da página). Uso: a parte própria do Pix Automático (D-A7-17, D-A7-27 e D-A7-96). Confirma e corrige a §18.2.*

- **A jornada:** "A integração pela API do Asaas utiliza a **Jornada 3**": o primeiro QR Code paga a primeira cobrança e colhe a autorização (docs.asaas.com/docs/pix-automatico [25/09]) [O].
- **Quem pode:** "possuir conta Pessoa Jurídica; estar aprovada; não possuir pendências cadastrais; possuir CNPJ ativo… há pelo menos seis meses; não possuir restrições relacionadas ao Pix" (docs.asaas.com/docs/faq-2, item 7 [25/09]) [O]. A frase "Feature with controlled access" saiu da página em inglês (atualizada em 09/10); agora a documentação pede só para conferir se a conta está elegível (docs.asaas.com/docs/pix-automatico-implementacao) [O]. A tarifa não aparece em nenhuma página [NC].
- **Criar a autorização:** `POST /v3/pix/automatic/authorizations` (docs.asaas.com/reference/criar-uma-autorizacao-pix-automatico [08/09]) [O].
  - **Obrigatórios:** `frequency` (`WEEKLY`, `MONTHLY`, `QUARTERLY`, `SEMIANNUALLY` ou `ANNUALLY`), `contractId` (até 35 caracteres, "o objeto da autorização"), `startDate`, `customerId` e `immediateQrCode` (com `expirationSeconds` e `originalValue`; opcionais `pixKey` e `description`).
  - **Opcionais:** `finishDate`, `value` ("Valor fixo para as cobranças periódicas"), `description` (até 35 caracteres), `minLimitValue` (o piso do teto que o pagador escolher; não vale junto com `value`), `paymentCreationMode` (`MANUAL`, o padrão, ou `SUBSCRIPTION`) e `retryPolicy` (`ALLOW_THREE_IN_SEVEN_DAYS` ou `NOT_ALLOWED`, o padrão; "Não é possível habilitar retentativas posteriormente").
  - **Não tem** `externalReference` nem split ("não envie Split na criação da autorização").
  - **A resposta** traz o `id`, o `status`, o `payload` (o copia e cola), o `encodedImage` (o QR Code), o `immediateQrCode.conciliationIdentifier` e o `immediateQrCode.expirationDate`; "A criação da autorização não significa que ela já está ativa".
  - Há `GET` da lista (filtros `status` e `customerId`, até 100) e de uma; não há operação para mudar a autorização.
- **As situações da autorização:** `CREATED`, `ACTIVE`, `CANCELLED`, `EXPIRED` (acabou o `finishDate`) e `REFUSED` ("Pode ocorrer mesmo após o recebimento do pagamento inicial") (docs.asaas.com/docs/eventos-para-pix-automático [27/10]) [O].
  - **Cancelar:** `DELETE /v3/pix/automatic/authorizations/{id}`; as instruções já agendadas também caem; para voltar, uma autorização nova [O].
  - **O pagador que cancela no banco:** chega `PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CANCELLED`, com `cancellationReason` `REQUESTED_BY_PAYER_USER` [O].
- **A cobrança de cada mês (modo `MANUAL`):** o `POST /v3/payments` de sempre, com `billingType: "PIX"` e `pixAutomaticAuthorizationId` (só aceita autorização `ACTIVE`; sem o campo, vira um PIX comum) (docs.asaas.com/docs/pix-automatico-implementacao [25/09]; faq-2, item 11) [O].
  - **O prazo:** "Crie a instrução de pagamento entre **2 e 10 dias úteis antes do vencimento**." Um material do Fórum Pix do Banco Central (dez/2023, discussão, não o regulamento) fala em dias corridos [S].
  - **A instrução de pagamento:** o Asaas a cria a partir da cobrança; as situações são `AWAITING_REQUEST`, `SCHEDULED`, `DONE`, `CANCELLED` e `REFUSED`, com o `refusalReason` (24 motivos; entre eles `MAXIMUM_AMOUNT_EXCEEDED`, `AMOUNT_MISMATCH`, `DUE_DATE_MISMATCH`, `RECEIVED_TOO_EARLY` e `RECEIVED_TOO_LATE`). Lê-se por `GET /v3/pix/automatic/paymentInstructions` (a chave precisa de `PIX_AUTOMATIC:READ`) [O].
  - **Pagar por outro meio:** até a véspera, cancela a instrução daquele ciclo; das 22h da véspera até o dia, fica bloqueado [O].
  - **As novas tentativas:** `POST /v3/pix/automatic/paymentInstructions/{id}/retries`, com `{ "dueDate" }`, só com `ALLOW_THREE_IN_SEVEN_DAYS`. São até 3, em dias diferentes, nos 7 dias corridos depois do vencimento, com o mesmo valor, pedidas até 23h59 da véspera. Esgotadas, a cobrança fica `OVERDUE`, a instrução `REFUSED` e a autorização segue ativa. "Uma recusa não cancela a autorização" [O].
- **O aviso:** os 10 eventos `PIX_AUTOMATIC_*` estão na mesma lista `events` do webhook das cobranças (`POST /v3/webhooks`) [O]:
  - `PIX_AUTOMATIC_RECURRING_ELIGIBILITY_UPDATED`;
  - `PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CREATED`, `…_ACTIVATED`, `…_CANCELLED`, `…_EXPIRED` e `…_REFUSED`;
  - `PIX_AUTOMATIC_RECURRING_PAYMENT_INSTRUCTION_CREATED`, `…_SCHEDULED`, `…_REFUSED` e `…_CANCELLED`.
  - A ativação vem nesta ordem: `…AUTHORIZATION_CREATED`, `PAYMENT_CREATED`, `PAYMENT_RECEIVED`, `…AUTHORIZATION_ACTIVATED` (ou `…REFUSED`). "`PAYMENT_RECEIVED` não garante autorização ativa." (docs.asaas.com/docs/fluxos-de-webhook [25/09]).
- **O Sandbox:** as páginas do Sandbox (27/10) e do que pode ser testado (13/10) não citam o Pix Automático [NC].
- **O que só o teste na conta (ou o suporte do Asaas) responde** [NC]:
  - o que liga o primeiro pagamento à fatura do Liame: a autorização não tem `externalReference`, e não está escrito se a cobrança do primeiro QR Code traz o id da autorização ou o `conciliationIdentifier`;
  - se o Sandbox aceita criar e ativar a autorização e simular o débito;
  - dias úteis ou corridos, e o que acontece com o vencimento fora da janela (recusa na hora ou `RECEIVED_TOO_EARLY` depois);
  - como consultar a elegibilidade da conta pela API (só há o evento);
  - a tarifa;
  - a troca de preço com valor fixo (não há como mudar a autorização: uma nova?);
  - o corpo inteiro dos eventos das instruções;
  - as permissões de escrita da chave;
  - o que o app do banco mostra ao pagador e se o banco avisa antes do débito.

---

## 19. Dados da região: fontes públicas e o padrão de pesquisa pelo endereço

*Verificado em 09/11/2026, com uma chamada real a cada fonte. O exemplo é o município do Rio de Janeiro (código IBGE 3304557).*

Para que serve: reconhecer a região de cada empresa pelo endereço da loja (gente, renda, concorrência, preços, clima, datas e a demanda da própria loja) e montar a estratégia de mídia em cima desses números, em qualquer município. O plano que usa estes dados está em `docs/plano-regiao.md` (proposta de 09/11/2026).

Como isto se encaixa nas decisões que já existem:

- é dado público, agregado e sem pessoa: entra como tabela do sistema, gravada só pelo sistema, com a fonte e o período de cada número e o endereço fixo no código. É o mesmo padrão da cotação PTAX (D-A3-14, §10.1) e do calendário comercial (§16.5);
- o Pesquisador continua sem busca aberta (D-A3-8): cada fonte abaixo tem um endereço fixo, consultado por código geográfico;
- o modelo continua sem receber endereço nem CEP (D-A3-4): recebe o nome do bairro e do município e os números já calculados;
- número de imprensa [S] nunca decide sozinho: aparece como "referência do setor", com a fonte e a data.

### 19.1 O padrão de pesquisa: do endereço às fontes

1. **CEP → códigos.** O ViaCEP devolve o código IBGE do município (`ibge`, 7 dígitos), o `bairro`, a `uf` e o `ddd` [O, testado].
2. **Coordenada da loja.** O Perfil da Empresa no Google **quase nunca a dá** [O] (developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations, lida em 11/11/2026): `latlng` é "User-provided latitude and longitude", ignorada na criação quando o endereço é geocodificado pelo Google, e "only returned on get requests if the user-provided `latlng` value was accepted during create". O que o Perfil dá é o endereço (`storefrontAddress`, um PostalAddress, com até 5 `addressLines`; não vem na loja do tipo `CUSTOMER_LOCATION_ONLY`) e as áreas atendidas (`serviceArea.places.placeInfos[]`, até 20, cada uma com `placeName` e `placeId`; `businessType` `CUSTOMER_LOCATION_ONLY` ou `CUSTOMER_AND_BUSINESS_LOCATION`). Por isso a coordenada sai do endereço pelo Nominatim (19.2), do endereço para o bairro e a cidade, e só vale se cair no município do CEP (R1, `apps/server/src/regiao/coordenada.ts`). **A BrasilAPI não serve para isso:** para um CEP da Vila Militar (RJ), a CEP v2 devolveu a coordenada do centro do Rio (-22,906; -43,182) [O, testado].
3. **Bairro do Censo.** Casar o `bairro` do ViaCEP com o `NM_BAIRRO` do arquivo do IBGE dentro do mesmo `CD_MUN`. O nome dos Correios pode ser diferente do nome do IBGE: normalizar (acento, caixa, "da/de") e, se não casar, a pessoa escolhe na lista dos bairros do município.
4. **Consultas.** Com os códigos (UF com 2 dígitos, município com 7, bairro com 10, região metropolitana), cada fonte da tabela é lida pelo seu endereço fixo. Nada depende da cidade do piloto: uma empresa nova em outro município usa o mesmo caminho.

### 19.2 Catálogo das fontes

| Dado | Fonte e endereço | Recorte | Período mais novo | Exemplo conferido em 09/11/2026 | Confiança |
| --- | --- | --- | --- | --- | --- |
| Código do município, bairro, UF, DDD | ViaCEP: `viacep.com.br/ws/{cep}/json/` (sem chave) | CEP | atual | CEP 21615-000 → `ibge` 3304557, bairro "Vila Militar" | [O] |
| População, área e densidade | IBGE, Censo 2022, tabela 4714 (variáveis 93, 6318 e 614): `servicodados.ibge.gov.br/api/v3/agregados/4714/periodos/2022/variaveis/93\|614?localidades=N6[{município}]` | Brasil, UF, município | 2022 | Rio: 6.211.223 pessoas; 5.174,6 hab./km² | [O] |
| População estimada | IBGE, Estimativas de População, tabela 6579 (variável 9324) | Brasil, UF, município | 2026 | Rio: 6.731.133 (2026) | [O] |
| Renda domiciliar per capita (média e mediana) | IBGE, Censo 2022, tabela 10295 (13431 = média, 13534 = mediana) | Brasil, UF, município | 2022 (valor nominal) | Rio: média R$ 2.515,32; mediana R$ 1.212,00 | [O] |
| População, domicílios e área por bairro | IBGE, Censo 2022, agregados por setor censitário, arquivo por bairro: `ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/Agregados_por_bairros_basico_BR_20260520.zip` (`v0001` pessoas, `v0002` domicílios, `AREA_KM2`) | bairro (17.576 no Brasil) | 2022 (arquivo de 20/05/2026) | Tijuca (RJ): 142.909 pessoas em 9,94 km² | [O] |
| Renda do responsável pelo domicílio, por bairro | IBGE, Censo 2022: `…/Agregados_por_Setores_Censitarios_Rendimento_do_Responsavel/Agregados_por_bairros_renda_responsavel_BR_20260508_csv.zip` (`V06004` média, `V06006` mediana; dicionário no mesmo diretório) | bairro (17.378 com renda), distrito, município e setor censitário | 2022 (arquivo de 08/05/2026) | Tijuca (RJ): média R$ 8.056,52; mediana R$ 5.500 | [O] |
| PIB do município | IBGE, PIB dos Municípios, tabela 5938 (variável 37, mil reais) | município | 2023 | Rio: R$ 418,5 bilhões | [O] |
| Concorrência: estabelecimentos por atividade | IBGE, Cadastro Central de Empresas, tabela 9528 (variável 706; classificação 12762, categoria 117551 = CNAE 56.11-2 "restaurantes e outros estabelecimentos de serviços de alimentação e bebidas"; 117549 = divisão 56) | Brasil, UF, município | 2024 | Rio: 16.242 unidades locais na 56.11-2 | [O] |
| Inflação de comer fora (refeição e lanche) | IBGE, IPCA, tabela 7060 (variável 2265 = 12 meses; subitens 1201 "Alimentação fora do domicílio", 1201001 "Refeição", 1201003 "Lanche") | Brasil, região metropolitana (N7), capital (N6) | set/2026 (mensal) | 12 meses até set/2026: lanche +7,75% na RM do Rio × +7,59% no Brasil; refeição +2,66% × +5,01% | [O] |
| Feriados nacionais | BrasilAPI: `brasilapi.com.br/api/feriados/v1/{ano}` | Brasil | ano | 2026: 14 feriados | [O] (projeto comunitário, sem garantia de serviço) |
| Previsão do tempo por dia | CPTEC/INPE pela BrasilAPI: `/api/cptec/v1/cidade/{nome}` e `/api/cptec/v1/clima/previsao/{id}/{dias}` | cidade | diária | Rio (id 241): "Chuva" para 09/11/2026 | [O] |
| Previsão do tempo por hora | Open-Meteo: `api.open-meteo.com/v1/forecast` | coordenada | horária | 24 horas com a chance de chuva | [O]: **o uso gratuito é só não comercial** (menos de 10.000 chamadas por dia; open-meteo.com/en/terms). No Liame, só com plano pago |
| Concorrentes num raio | OpenStreetMap pela Overpass API (`amenity` = restaurant, fast_food, cafe, bar, pub; consulta `around:{metros},{lat},{lon}`) | raio | atual | 2 km na zona norte do Rio: 33 pontos (13 fast food, 10 restaurantes, 7 bares, 3 cafés); só 2 com horário de funcionamento; resposta em 45 s | [O]: cobertura incompleta; **o servidor público não é para uso comercial** ("Commercial use should use self-hosted or paid Overpass servers", wiki.openstreetmap.org/wiki/Overpass_API); dados sob a licença ODbL, com atribuição ao OpenStreetMap |
| Coordenada a partir de um texto | OpenStreetMap, Nominatim: `nominatim.openstreetmap.org/search` | endereço | atual | um bairro do Rio em 0,8 s | [O]: no máximo 1 pedido por segundo, User-Agent próprio, cache obrigatório, uso pesado proibido; o acesso pode ser retirado (operations.osmfoundation.org/policies/nominatim) |
| Tamanho do público de um recorte | Meta Marketing API: `GET /act_{id}/reachestimate` com `targeting_spec` (exige `countries`); devolve `users_lower_bound` e `users_upper_bound`; -1 quando a estimativa não está disponível, o que não quer dizer público vazio | o recorte pedido | atual | documentação v25.0, lida em 09/11/2026 | [O] |
| Raio na Meta | `geo_locations.custom_locations` com `latitude`/`longitude` ou `address_string` e `radius` de 1 a 80 km (`distance_unit`), até 200 pontos; em `cities` o raio vai de 17 a 80 km; raio em vários pontos pode dar o erro 100/1815946 | — | — | página "basic targeting", lida em 09/11/2026 (exemplos em v24 a v27) | [O] |
| Volume de busca por cidade | Google Ads, `KeywordPlanIdeaService` | cidade, região | mensal | **bloqueado no nível Explorer** (§3.1); abre com o nível Basic | [O] |
| Interesse de busca ao longo do tempo | Google Trends API | — | — | em alfa, só por inscrição (developers.google.com/search/apis/trends; anunciada em 24/07/2025) | [S] |
| Tíquete médio e vendas do foodservice | Instituto Foodservice Brasil (IFB), Índice de Desempenho Foodservice, mensal, divulgado à imprensa (sem API) | Brasil (vendas também por grande região) | mensal | tíquete médio de R$ 46,70 em mar/2026 (+2,9% em 12 meses) e de R$ 44,70 em jun/2026; delivery com 25,3% das vendas em out/2025 | [S] (mercadoeconsumo.com.br, 11/05/2026; gironews.com) |
| Conjuntura de bares e restaurantes | Abrasel, pesquisa mensal (nacional e pelas seccionais nos estados), divulgada à imprensa | Brasil, UF | mensal | mar/2026: 33% com lucro, 42% no equilíbrio, 25% no prejuízo; projeção de R$ 540 bilhões de faturamento em 2026 | [S] |
| Horários de pico do delivery | iFood, retrospectivas e notícias por categoria e por cidade | Brasil, algumas cidades | eventual | 2025: jantar com 487,7 milhões de pedidos × almoço com 278 milhões; sexta a domingo cerca de 37% acima dos outros dias; pizza: metade dos pedidos entre 20h e 22h; hambúrguer: pico do lanche da tarde perto das 17h; Goiânia: 46,6% entre 18h e 22h (pico às 20h); Fortaleza: pico às 19h, domingo 69% acima da segunda | [S]: os números variam entre as notícias; só ponto de partida até haver o dado da loja |
| Horário, dia e tíquete da própria loja | Regem do cliente, já lido pelo Liame (`order_fact.placed_at` e a receita) | loja | tempo real | o código ainda não agrega por hora nem calcula o tíquete médio | [O] (código do Liame) |
| Concorrentes por endereço (CNPJ, CNAE e CEP) | Receita Federal, dados abertos do CNPJ | endereço | — | o endereço antigo (`…/dados/cnpj/dados_abertos_cnpj/`, `dadosabertos.rfb.gov.br/CNPJ/`) saiu do ar; o novo, um Nextcloud público, foi achado e conferido em 11/11/2026: §19.5 | [O] (§19.5) |
| Anúncios dos concorrentes | Biblioteca de anúncios da Meta | — | — | o site mostra todos; a API cobre só anúncios políticos e de temas sociais | [S] |

### 19.3 Regras que viram código

- **Todo número leva a fonte e o período** (já é regra no §7.3). O valor do Censo é nominal de 2022: para comparar com preço de hoje, corrigir pelo IPCA e dizer que foi corrigido (o número-índice é a tabela 1737, variável 2266, conferida em 11/11/2026: §19.5). A população do Censo não se "atualiza" pela estimativa do município (a série mudou de base, §19.5).
- **Renovação por fonte:** Censo, fixo (até o próximo); estimativa de população, PIB e Cadastro Central de Empresas, uma vez por ano; IPCA, todo mês; clima, todo dia; OpenStreetMap, todo mês; notícias do setor (IFB, Abrasel, iFood), na revisão de 90 dias desta base.
- **Onde guardar:** a tabela pública do sistema (sem empresa, só o sistema grava) guarda os números por código geográfico, indicador e período; por empresa fica só o recorte resolvido (códigos, coordenada, raio) e o retrato com a data. Os arquivos do Censo por bairro (menos de 1 MB cada, zipados) entram uma vez e não mudam.
- **Uso justo das fontes abertas:** Nominatim com cache e uma consulta por loja; Overpass só num servidor próprio (a infraestrutura da DMS já roda o OSRM, §11) ou pago; Open-Meteo só com plano pago.
- **Texto de anúncio nunca afirma atributo pessoal** de quem lê (renda, bairro de quem lê, condição): a renda serve para escolher oferta e verba, nunca vai para o texto (políticas da Meta, §7.1 e §6.2).

### 19.4 O que não tem fonte pública gratuita

- tíquete médio por cidade ou bairro, e horário de pico por cidade para todas as categorias (só notícias soltas do iFood; o dado certo é o da própria loja);
- movimento de pessoas por hora (o "horários de pico" do Google Maps não tem API) [S];
- feriados estaduais e municipais (a BrasilAPI dá só os nacionais) [S];
- concorrentes com nota e avaliações (a API do Google Places é paga) [S].

### 19.5 Fontes mais novas que o Censo 2022 (conferidas em 11/11/2026, pedido do dono)

O dono apontou que o Censo de 2022 está desatualizado para 2026. Levantamento com chamada real em cada fonte (relatório completo fora do repositório, na pasta de rascunho da sessão). **Regra que vale para tudo abaixo:** abaixo do município, **só o Censo** tem população e renda (as pesquisas contínuas são amostrais e param em capital e região metropolitana; os registros administrativos medem empresas, empregos e pagamentos, não pessoas pelo endereço de moradia); o retrato fino só muda no próximo Censo, e o que se faz é **corrigir o valor** (IPCA) e **pôr ao lado** os números recentes do município, da capital, da RM e da UF.

| Dado | Fonte e endereço | Recorte | Periodicidade e mais recente | Exemplo conferido | Confiança |
| --- | --- | --- | --- | --- | --- |
| População estimada (total) | IBGE, tabela 6579 v9324 (já usada) | município | anual; **2026** | Rio 2024/2025/2026 = 6.729.894 / 6.730.729 / 6.731.133 | [O] |
| **Aviso da população** | 4714 (Censo) × 6579 (estimativas) | — | — | Rio: Censo 2022 = 6.211.223 → estimativa 2026 = 6.731.133 (**+8,4%**), mas 2024 → 2026 = **+0,02%**: é **mudança de base** da série, não gente nova. **Nunca mostrar "a população cresceu"** comparando Censo com estimativa | [O] (números); o motivo [NC] |
| IPCA, número-índice (corrigir valor de 2022) | IBGE, tabela **1737 v2266** (só Brasil): `…/agregados/1737/periodos/{AAAAMM}/variaveis/2266?localidades=N1[all]`. Período fixo e `-1` juntos na mesma chamada dão **500**: duas chamadas | Brasil | mensal; set/2026 (out sai 12/11) | jul/2022 = 6.411,95; set/2026 = 7.695,82 → fator **1,2002** | [O] |
| Renda domiciliar per capita (PNAD Contínua anual) | IBGE, tabela **7531 v10824**, classificação `1019[49243]` | Brasil, UF | anual; **2025** | RJ 2025 = R$ 2.732 (CV 3,6%); Brasil R$ 2.264 | [O] |
| Renda domiciliar per capita com **RM** | IBGE, tabela **7395 v4196** | Brasil, UF, **20 RMs** (N7, código da UF + "01": RM do Rio = 3301) | anual; **2025** | RM do Rio 2025 = R$ 2.972 | [O] |
| Renda do trabalho (habitual, real) | IBGE, PNAD trimestral, tabela **6472 v5933** (período "AAAA0T": 202602 = 2º tri/2026) | Brasil, UF, 20 RMs, **27 capitais** (únicos municípios) | trimestral; 2º tri/2026 (3º sai 18/11) | Rio capital 2º tri/2026 = R$ 5.227 (CV 3,5%; varia 3,5–8% → **média de 4 trimestres**) | [O] |
| Inflação de comer fora (12 meses) | IBGE, tabela 7060 v2265, classificação 315: 7432 alimentação fora, 7434 refeição, 7435 lanche (sem número-índice) | Brasil, **10 RMs** (N7) e **6 municípios** (Rio Branco, São Luís, Aracaju, Campo Grande, Goiânia, Brasília) | mensal; set/2026 | RM do Rio: fora 4,31%, refeição 2,66%, lanche 7,75% | [O] |
| A RM de um município | IBGE, `servicodados.ibge.gov.br/api/v1/localidades/regioes-metropolitanas` (as RMs legais com os municípios de cada uma) | município → RM | — | a RM legal que contém o município e a capital da UF ↔ a RM da PNAD/IPCA (UF + "01") | [O] (lista); a equivalência é aproximação nossa |
| **Pix por município** (pulso de consumo) | Banco Central, Olinda: `olinda.bcb.gov.br/olinda/servico/Pix_DadosAbertos/versao/v1/odata/TransacoesPixPorMunicipio(DataBase=@DataBase)?@DataBase='AAAAMM'&$filter=Municipio_Ibge eq {código}&$format=json` (devolve do mês pedido até o corrente, parcial) | município (código IBGE) | mensal; o mês corrente vem parcial | Rio set/2026: 5.086.055 pessoas pagaram R$ 42,24 bi (`QT_PES_PagadorPF`, `VL_PagadorPF`) | [O], sem chave |
| Salário médio do emprego formal | IBGE, CEMPRE, tabela 9509 v10143 | município | anual; 2024 | Rio 2024 = R$ 5.310,53 | [O] |
| **Restaurantes ativos por município, bairro e CEP** | Receita Federal, CNPJ aberto, **endereço novo**: `arquivos.receitafederal.gov.br` (Nextcloud público; listagem por `PROPFIND …/public.php/dav/files/gn672Ad4CF8N6TK/Dados/Cadastros/CNPJ/AAAA-MM/`); `Estabelecimentos0..9.zip` | estabelecimento (CNAE, situação, data de início, bairro, CEP, município no **código da Receita**: Rio = 6001) | mensal; 2026-10 | ≈ 5,4 GB zipados por mês; **traz dado pessoal** (nome fantasia, endereço de MEI, telefone, e-mail): ler em fluxo e guardar **só contagens**. Conferido em 11/11/2026: cada .zip tem um arquivo só, deflate, sem descritor de dados; o `Estabelecimentos0.zip` (2,3 GB) é zip64; 30 colunas entre aspas (a situação na 6ª, o CNAE principal na 12ª, bairro, CEP, UF e município da 18ª à 21ª); situação 02 = ativa, 08 = baixada; o `Municipios.zip` traz código e nome, sem a UF. O arquivo 1 (342 MB) levou 21 min daqui (≈ 265 KB/s): 1 GB de texto, 333 mil linhas de comida, 51 mil ativas | [O]; a equivalência Receita ↔ IBGE [O] (pelo nome e a UF da linha; 16 nomes diferentes em tabela, conferidos na lista do IBGE); a licença declarada do conjunto [NC] (dado aberto do Executivo federal, Decreto 8.777/2016) |
| Emprego formal mensal por CNAE | MTE, Novo CAGED, microdados `ftp.mtps.gov.br/pdet/microdados/NOVO CAGED/` (`.7z`, ~50 MB/mês; sem CNPJ e sem nome) | município, subclasse CNAE | mensal; set/2026 | — (formato `.7z` pede descompactador) | [O]; o saldo do Rio [NC] |
| Bolsa Família por município | CGU, API do Portal da Transparência (**exige chave**, cadastro por e-mail); MDS (VIS DATA) **fora do ar** desde 21/10/2026; arquivo mensal com CPF/NIS/nome (329 MB) | município | mensal; set/2026 | — | [O] (o acesso); o valor [NC] |
| POF 2024–2025 (gasto com comer fora) | IBGE | UF, RM | primeiros resultados em **27/11/2026** | — | [O] (a data) |

### 19.6 A semana que vem (conferida em 12/11/2026, para a R2, parte 5)

- **Previsão do tempo** [O]: `brasilapi.com.br/api/cptec/v1/cidade/{nome}` devolve as cidades com o nome parecido (`[{ nome, id, estado, regiao }]`; "São João" volta em PE, PR e outras UFs: casar pelo nome **e** a UF); `…/cptec/v1/clima/previsao/{id}/6` devolve `{ cidade, estado, atualizado_em, clima: [{ data, condicao, condicao_desc, min, max, indice_uv }] }` (Rio, id 241: 6 dias a partir de hoje, "Parcialmente Nublado", "Chuva"…). A condição é um código do CPTEC (ex.: `c` chuva, `pn` parcialmente nublado, `ps` predomínio de sol, `n` nublado, `cl` céu claro, `t` tempestade). A BrasilAPI recebe o nome do município e o código da cidade do CPTEC, que são públicos. Projeto comunitário, sem garantia de serviço (§19.2).
- **Feriados e datas**: a tabela do sistema `commercial_date` (§16.5): os feriados nacionais pela lei e as datas do varejo, cada um com a fonte; os feriados do estado e da cidade continuam sem fonte pública gratuita (§19.4).
- **Prazo do salário** (conta do sistema): o salário mensal se paga até o **5º dia útil** do mês seguinte (CLT, art. 459, §1º) [O]; na contagem da fiscalização do trabalho, **o sábado conta como dia útil** e o domingo e o feriado não (Instrução Normativa MTP nº 2/2021, art. 14, que substituiu a IN SRT nº 1/1989; lido em notícias e guias de contabilidade, o texto oficial não abriu) [S]. Dezembro de 2026: sábado, 5/12; janeiro de 2027 (o dia 1º é feriado e o 3 é domingo): quinta, 7/1. Só os feriados nacionais entram na conta.

### 19.7 Mídia por região e por hora (conferida em 12/11/2026, para a R4)

Lido na documentação oficial em 12/11/2026. [O] = conferido na página oficial; [NC] = não confirmado.

**Versões.** Na Meta, a v27.0 saiu em 04/11/2026 sem mudança de Insights; a v26.0 (a do Liame) segue valendo. Desde 27/10/2026, em todas as versões, `GET /?ids=` e `date_format` viram erro [O]; o Liame não usa nenhum dos dois. No Google Ads, a v26 é a vigente (14/10/2026) e a v25 do Liame vai até ago/2027; região e hora não mudaram desde a v23. Desde 09/09/2026, o nível de acesso é do projeto Cloud (o developer token deixou de contar) [O].

| O que se quer | Meta (anúncios) | Google Ads | Instagram (conta) | Página do Facebook |
| --- | --- | --- | --- | --- |
| **De onde vêm as pessoas** | Só `breakdowns=region` (o estado; inferido por cidade natal, cidade atual e onde a pessoa costuma estar). **Não existe cidade nem bairro** [O]. Com `region`, as conversões fora da Meta (pixel no site) não voltam [O] | `user_location_view` (a localização física de quem viu) com `segments.geo_target_city` e `segments.geo_target_most_specific_location`; o nome sai de `geo_target_constant` (até 20.000 ids por consulta, com cache) [O]; o bairro só quando o Google tem a constante [NC] | `follower_demographics` e `engaged_audience_demographics` com `breakdown=city`: só o top 45, `timeframe` `this_week` ou `this_month`, 100 seguidores (ou engajamentos) ou mais [O] | `page_fans_city` e afins **retiradas em 15/11/2025**; `page_follows_city` aparece como substituta, mas não está na referência atual [NC]: testar antes de prometer |
| **A hora** | `breakdowns=hourly_stats_aggregated_by_advertiser_time_zone` (o fuso da conta): impressões, cliques, gasto e ações; **sem alcance nem frequência** (voltam 0) e sem vídeo; 13 meses de histórico [O] | `segments.hour` (0–23) só em `customer`, `campaign`, `ad_group` e afins; **não junto da região** [O]; hora, dia e semana só nos últimos 37 meses [O] | — | — |
| **Seguidores** | — | — | O campo `followers_count` do nó (gravar a série própria; `follower_count` volta no máximo 30 dias); `follows_and_unfollows` (quebra `follow_type`, 100 seguidores ou mais); `profile_links_taps` (quebra `contact_button_type`: ligar, rota, WhatsApp) [O] | `page_follows`, `page_daily_follows_unique`, `page_daily_unfollows_unique`, `page_views_total` e o campo `followers_count` [O]; `page_impressions_unique` e a família de alcance saem em 15/06/2026 [O] |
| **Permissão** | `ads_read` (aprovada na análise do app em 20/10/2026) | Escopo `adwords`; o nível Explorer (2.880 operações por dia para o projeto inteiro) não bloqueia relatório [O] | `instagram_basic` e `instagram_manage_insights` (com `pages_read_engagement`) | `read_insights` e `pages_read_engagement` |
| **Atraso** | A cada 15 min; não muda depois de 28 dias [O] | — | Até 48 h [O] | A cada 24 h; 90 dias por chamada [O] |

**Permissões para clientes de fora.** Pela página de níveis de acesso, o acesso padrão só vale para quem tem papel no app [O]. Para os insights do Instagram e da Página em contas de clientes, faltam 4 permissões com acesso avançado, pela análise do app, que pode ir num envio só: `read_insights`, `pages_read_engagement`, `instagram_basic` e `instagram_manage_insights` e a `pages_show_list`, que o painel da análise exige junto da `pages_read_engagement` ("Seu envio deve incluir as pages_show_list", conferido no rascunho em 12/11/2026) [O]. Para a hora e a região dos anúncios, `ads_read` basta.

**Custo por restaurante, por dia.** No Google, 2 a 3 operações: a região, a hora e a tradução dos ids novos. Isso cabe no Explorer para centenas de clientes; o Basic fica para quando crescer. Na Meta, cerca de 6 chamadas, bem abaixo do limite por conta (600 por hora no nível de desenvolvimento).

**Regras que viram código:**
- a região da Meta (o estado) não vai para a tela de região: a tela diz "a Meta só informa o estado";
- a cidade dos cliques vem do Google;
- a campanha com raio (R6, conferida em 13/11/2026 na referência da campanha e do conjunto, v25) [O]: o alcance é `OUTCOME_AWARENESS` com `optimization_goal` REACH e `promoted_object` com a Página (a tabela de objetivos); `frequency_control_specs` (`event` IMPRESSIONS, `interval_days` e `max_frequency` de 1 a 90) só vale com REACH e THRUPLAY; `VISIT_INSTAGRAM_PROFILE` ("visitas ao perfil do Instagram do anunciante") e o destino `INSTAGRAM_PROFILE` estão nas listas do conjunto, mas a combinação com `OUTCOME_TRAFFIC` e o botão `VIEW_INSTAGRAM_PROFILE` não aparecem num exemplo [NC]: o `validate_only` antes de criar responde; o tipo de local "bairro" (NEIGHBORHOOD) existe na busca de locais da Meta, e o CEP vale numa lista de países que a página não traz: se o Brasil tem um e outro [NC] (a parte 3 da R6 pergunta à Meta numa chamada real);
- o bairro dos cliques, se houver, vem do Google pelo local mais específico (`segments.geo_target_most_specific_location`, listado entre os campos de lugar da `user_location_view` na referência da v25 [O]; que ele traga bairro do Brasil [NC]: a medição da R4, migration 0152, responde na conta da loja); o mesmo município pode ter dois lugares "City" (o antigo e o novo): a tela agrupa pelo nome com o estado (ERR-225);
- a hora dos anúncios vem das duas plataformas, no fuso de cada conta;
- os números da conta do Instagram e da Página entram só depois das permissões aprovadas para clientes de fora; até lá, só nas contas com papel no app.
- na referência do Instagram (conferida de novo em 12/11/2026, para a R4, parte 3) [O]: `follows_and_unfollows` e `profile_links_taps` só aceitam `metric_type=total_value` com `period=day`, e a janela vem por `since` e `until` (sem eles, as últimas 24 horas), e a quebra é uma por pedido; `follower_demographics` é `period=lifetime` com `timeframe` obrigatório, e desde a v20.0 só `this_week` e `this_month` valem (o `timeframe` passa por cima de `since` e `until`); `follows_and_unfollows` e `follower_demographics` não vêm com menos de 100 seguidores; os números podem atrasar até 48 horas.

### 19.8 A verba diária no Google e o ritmo (conferida em 27/11/2026, para a D-RG-88)

Lido na ajuda do Google Ads e na documentação da API em 27/11/2026: são os dois pontos que a D-RG-88 mandava conferir antes do código do ritmo com a Performance Max (o gasto do dia longe da verba e o aprendizado da campanha). [O] = conferido na página oficial.

- **A verba diária é uma média.** Na maioria das campanhas, o Google gasta até 2 vezes a verba num dia de mais tráfego e menos em outros; no mês, não cobra mais do que 30,4 vezes a verba (365 dias ÷ 12), e o que passar disso volta como crédito automático (ajuda do Google Ads, `answer/6385083` e `answer/2375423`) [O].
- **No dia em que a verba muda** (uma vez ou mais), o limite do dia é 2 vezes a **maior** verba escolhida naquele dia, e a mudança vale na hora. O exemplo da página: de 10 para 50 e depois para 5 no mesmo dia dá limite de 100 no dia (`answer/10487143` e `answer/10486637`) [O].
- **No mês em que a verba muda**, o limite passa a ser o gasto até ali mais a verba nova vezes os dias corridos que faltam no mês; vale só a verba mais recente (`answer/10487143`) [O]. A consequência: o que o Google gastou a mais antes da mudança não é compensado nos dias seguintes. Com a verba constante, ele compensa dentro do mês; mudando todo dia, a compensação recomeça todo dia.
- **A Performance Max com meta de pagar por lead** (e o tipo "Pagar por conversões") não tem limite do dia, só o do mês (`answer/10486637`) [O].
- **O aprendizado.** A página do Smart Bidding diz que a mudança de verba vale no próximo leilão e não põe a estratégia em "Aprendendo" (`answer/13020501`; esse status dura no máximo 7 dias, `answer/6263057`) [O]. A página de dicas da Performance Max pede para evitar mudanças frequentes de verba, de estratégia e de status, porque podem reiniciar o aprendizado e causar oscilações; campanha nova, pelo menos 6 semanas antes de julgar; depois de uma mudança grande, 1 a 2 semanas ou um ciclo de conversão inteiro (`answer/11385582`) [O]. As duas páginas falam de coisas diferentes (o status na tela × o desempenho); na Performance Max vale a mais cautelosa.
- **Os limites da API para mudar a verba.** A visão geral dos orçamentos e a página de restrições e erros não trazem limite de mudanças por hora nem de percentual por mudança [O]. O mínimo de verba que aparece é só o da Demand Gen (5 dólares por dia, erro `BUDGET_BELOW_PER_DAY_MINIMUM`); o orçamento com `explicitly_shared` verdadeiro não volta a falso; a campanha com experimento precisa de orçamento só dela [O]. A frase "até 10% por mudança, 3 mudanças por hora" da D-RG-88 não está em nenhuma dessas páginas: o limite de 10% é da política do Liame (D-A4-6), não do Google.

**Regras que viram código:**
- o ritmo da semana não muda a verba da campanha do Google (D-RG-108);
- quem mudar a verba do Google mais de uma vez no mesmo dia conta com o limite do dia pela maior verba, não pela última;
- quem mudar a verba do Google no meio do mês conta que o gasto a mais de antes da mudança não volta.

## 20. Planejamento de conteúdo: mercado, API do Instagram, algoritmo e bibliotecas abertas

*Pesquisado em 27/11/2026 para o `plano-conteudo.md` (pedido do dono do mesmo dia). [O] = página oficial do produto ou da plataforma; [S] = fonte secundária (imprensa, resenha, estudo de terceiro); [NC] = não confirmado. Todas as páginas foram acessadas em 27/11/2026; a maior parte das afirmações sobre as ferramentas vem das páginas das próprias empresas (marketing).*

### 20.1 Como as ferramentas de mercado planejam e programam conteúdo

- **Mudanças de nome e de situação:**
  - **Hootsuite:** lançou o agente "Wisdom" em 24/06/2026; a página de planos fala em "Wisdom AI content and ideas generator" e não cita mais o OwlyWriter (`hootsuite.com/newsroom/press-releases/hootsuite-rebuilds-for-ai-era-introducing-wisdom`, `hootsuite.com/plans`) [O]. Que o Wisdom substitui o OwlyWriter, só terceiros dizem [S].
  - **Adobe Express:** o Content Scheduler é o antigo ContentCal, encerrado (`helpx.adobe.com/express/kb/contentcal-end-of-life.html`) [O].
  - **Etus:** o domínio etus.com.br é hoje de uma holding de mídia; o produto roda em app.etus.com.br e é vendido pela Locaweb (`locaweb.com.br/etus/`) [O].
  - **Owner.com:** não tem produto de redes sociais (e-mail, SMS, avaliações e listagens; `owner.com/automatic-marketing`) [O].
- **Plano gerado de uma vez:**
  - **Predis.ai:** a semana inteira; a pessoa define dias, horários e frequência, e ele publica sozinho (`predis.ai/resources/building-a-content-calendar/`) [O]; o brand kit sai do site e dos posts antigos (`predis.ai/ai-social-media-post-generator/`) [O]; de 19 a 212 dólares por mês (`predis.ai/pricing/`) [O].
  - **SocialBee Copilot:** de categorias para a grade de postagem e da grade para os posts (`help.socialbee.com/hc/en-us/articles/29979132682391`) [O].
  - **Popmenu:** um mês de posts sobre os pratos, os eventos e as avaliações, a partir dos pratos populares; o dono aprova ou edita e agenda; 269 dólares (6 posts) e 449 dólares (18 ou mais) por mês (`get.popmenu.com/pricing-and-packages`) [O; a página recusou a leitura direta, conteúdo pelo trecho da busca].
  - **Toast:** o assistente monta um plano com e-mail, SMS, Facebook e Instagram a partir dos dados de venda e do cardápio (`pos.toasttab.com/blog/on-the-line/toast-iq-grow-ai-restaurant-marketing`) [O].
- **Melhor horário:**
  - **Later:** pela própria conta, com 6 meses de dados, marcado no calendário (`later.com/blog/best-time-to-post-feature/`) [O].
  - **mLabs:** cruza o perfil, o pico do segmento e a frequência dos concorrentes (`mlabs.com.br/blog/tag/melhores-horarios/`) [O].
  - **Metricool:** mapa de calor pela atividade dos seguidores; quando falta dado, usa estudos gerais (`help.metricool.com/en/article/best-time-to-post-on-social-media-in-metricool-hj3rgj/`) [O].
  - **Sprout:** o ViralPost (`sproutsocial.com/pricing/`) [O].
- **Aprovação:**
  - **mLabs:** por e-mail e WhatsApp, com histórico; o que a IA agenda entra no calendário como o post manual e passa pela mesma trava (`mlabs.com.br/funcionalidades/agendamento-de-posts`, `mlabs.com.br/funcionalidades/ia-mcp/`) [O].
  - **Reportei Flux:** por link, com situação (`reportei.com/flux`) [O].
  - **Sprout:** o post que não foi aprovado até a hora marcada é rejeitado (`support.sproutsocial.com/hc/en-us/articles/20105027830669`) [O].
- **Post vira anúncio:**
  - **Hootsuite Boost:** impulsiona um post ou por regra automática, acima da média de engajamento, com orçamento e teto (`hootsuite.com/whats-new/more-options-for-auto-boosting-your-facebook-posts`) [O].
  - **Vista Social:** impulsiona pelo agendador, com o Ask Vista Ads desde 16/11/2026 (`vistasocial.com/insights/introducing-ask-vista-ads-manager/`) [O].
  - **Meta Business Suite:** posts, Stories, Reels e anúncios no mesmo Planner (`facebook.com/business/help/1170295510042639`) [O].
- **Reciclar e prever:**
  - **Publer:** recicla posts e mostra no calendário onde as repetições caem (`publer.com/help/en/article/how-to-recycle-posts-21oc1h`) [O].
  - **FeedHive:** prevê desempenho e aponta posts "subestimados" (`docs.feedhive.com/planning-and-scheduling/recycling-content`) [O].
- **Relatório com recomendação:** Reportei AI escreve a análise do Instagram com IA (`reportei.com/analises-para-o-instagram-com-reportei-ai/`) [O].
- **Créditos de IA à mostra:** Later; gerar os pilares de novo não custa (`help.later.com/hc/articles/14711113026327`) [O].
- **O que nenhuma faz:** planejar a partir de um objetivo; o mais perto é o Hootsuite, que calcula o horário "pelas suas metas" (`hootsuite.com/fr/platform/best-time-to-post-on-social-media`) [O]. Nenhuma junta a análise da conta, a mídia real, o objetivo e o pedido confirmado no caixa [S, conclusão da pesquisa].
- **Imagem gerada por IA** aparece em Predis, Ocoya, Reportei Flux e Publer [O]: não serve ao Liame (D-A6-82).
- **Canva:** não agenda Stories nem Reels (`canva.com/help/scheduling-posts-on-instagram/`) [O; pelo trecho da busca].

### 20.2 A API do Instagram para publicar e ler (Graph API v27.0, lançada em 04/11/2026)

*Páginas: `developers.facebook.com/docs/instagram-platform/content-publishing`, `…/instagram-graph-api/reference/ig-user/media`, `…/reference/ig-user/content_publishing_limit`, `…/content-publishing/audio-api/`, `developers.facebook.com/documentation/instagram-platform/changelog`, `…/reference/instagram-media/insights`, `…/api-reference/instagram-user/insights`, `…/instagram-api-with-facebook-login/hashtag-search` e `developers.facebook.com/docs/graph-api/overview/rate-limiting`.*

- **Formatos:**
  - imagem só JPEG, até 8 MB, proporção de 4:5 a 1,91:1;
  - carrossel de até 20 itens (fotos e vídeos), todos cortados na proporção do primeiro;
  - Reels de 3 s a 15 min, MP4 ou MOV, até 300 MB, 9:16 recomendado;
  - Story com foto ou vídeo de 3 a 60 s [O].
- **Quantos por 24 horas:** o guia diz 100 publicações (o carrossel conta como 1); a seção do carrossel e a referência do recurso dizem 50 [O, as duas páginas]. Ler `quota_total` em `GET /{ig-id}/content_publishing_limit` antes de montar o calendário. Se o Story conta no limite: [NC]. Outros limites: 400 contêineres por 24 horas; o contêiner vence em 24 horas [O].
- **Agendamento pela API:** não existe. O sistema guarda e chama `media_publish` na hora [O].
- **Reels:**
  - capa por `cover_url` (tem prioridade) ou por `thumb_offset` em milissegundos;
  - `share_to_feed` decide se vai também ao Feed;
  - o `audio_name` só se renomeia uma vez [O].
- **API de áudio** (desde 01/06/2026, só pelo login do Facebook):
  - `GET /ig_audio` busca música ou som original e, sem termo, devolve as faixas em alta;
  - `audio_configuration` (`audio_id` e os volumes) vai no contêiner, documentado só para Reels;
  - não tem prévia, e a seleção "pode variar do app" [O].
  - [NC] quais músicas uma conta comercial pode usar e o que acontece quando a faixa sai do catálogo.
- **Marcações:**
  - `user_tags` em imagem, vídeo e Story;
  - `product_tags` (até 5) aparece na referência, mas o guia diz que marcação de compras não é suportada [NC];
  - no Story, as figurinhas (link, enquete, local) não podem ser publicadas [O].
- **Colaboração:** `collaborators` com até 3 nomes de usuário, em imagem, Reels e carrossel, não em Story; os convites desde 03/12/2025 e a Collaborative Media API desde 22/04/2026 [O].
- **Trial Reels:** `trial_params.graduation_strategy` = `MANUAL` ou `SS_PERFORMANCE` (passa a valer para todos se for bem), desde 03/12/2025 [O].
- **Outros campos:**
  - `alt_text` de até 1.000 caracteres, em imagem e item de carrossel, desde 24/03/2025;
  - legenda de até 2.200 caracteres, 30 hashtags e 20 menções pela API;
  - `is_ai_generated` desde 22/06/2026;
  - rótulo de parceria paga desde 22/04/2026 [O].
- **Métricas de mídia hoje** (reconferidas na referência de Media Insights da v27.0 em 29/11/2026, para a PC8, parte 2; ERR-257):
  - em Feed, Story e Reels: `views`, `reach`, `shares`, `total_interactions`, `reposts`, `total_views` e `facebook_views`;
  - só no Feed e no Reels: `likes`, `comments`, `saved`, `total_likes` e `total_comments` (o Story NÃO tem; a linha antiga dizia "de todo post") [O];
  - só no Feed e no Story: `follows`, `profile_visits` e `profile_activity`;
  - no Reels: `ig_reels_avg_watch_time`, `ig_reels_video_view_total_time`, `reels_skip_rate` (desde 03/12/2025) e `crossposted_views`;
  - no Story: `navigation`, `replies` e `link_clicks` (desde 22/06/2026) [O];
  - o que a Meta responde quando se pede uma métrica que o tipo da mídia não tem a referência e o guia de Insights não dizem [NC]: o Liame trata como o pior caso (a chamada inteira recusada) e pede ao Story só `views`, `reach` e `shares`.
  - `views`, `total_interactions` e `reels_skip_rate` aparecem como "em desenvolvimento" [O]. `total_likes`, `total_comments` e `total_views` somam também os anúncios (desde 22/04/2026) [O].
- **Regras da leitura:**
  - os números atrasam até 48 horas e ficam guardados por 2 anos;
  - o Story só se lê nas 24 horas em que fica no ar (o aviso `story_insights` pega antes de sumir), e o Story com menos de 5 pessoas dá erro: "Story media metrics with values less than 5 return an error code 10 with the message `(#10) Not enough viewers for the media to show insights`" (seção "Limitations" da referência de Media Insights da v27.0, reconferida em 29/11/2026, no arremate da PC8) [O]. É o mesmo código da falta de permissão; a página não traz subcódigo nem o status HTTP, nem diz se a regra é por métrica (uma métrica pedida abaixo de 5 recusa a chamada inteira?) ou pelo Story inteiro [NC]. O Liame separa pelo texto: o código 10 com "Not enough viewers" não é permissão, e a medida fica "sem número" com o motivo `poucas_pessoas`, sem pedir para conectar de novo (ERR-260); o caso por métrica se confere na primeira leitura real de Story;
  - os itens do carrossel não têm números;
  - `likes`, `comments`, `views` e `total_interactions` contam só o orgânico [O].
- **Descontinuadas:**
  - `video_views` em todas as versões em 08/01/2025;
  - `plays`, `clips_replays_count`, `ig_reels_aggregated_all_plays_count` e `impressions` na v22 (21/01/2025) e em todas as versões em 21/04/2025 (`impressions` segue só para mídia criada antes de 02/07/2024);
  - na conta, `profile_views`, `website_clicks` e os cliques de contato e de rota em 08/01/2025 [O].
- **Métricas da conta:**
  - `reach`, `views`, `accounts_engaged`, `total_interactions`, `likes`, `comments`, `saves`, `shares`, `replies`, `reposts`, `profile_links_taps` e `follows_and_unfollows`;
  - `follower_demographics` e `engaged_audience_demographics` por idade, cidade, país e gênero (com 100 seguidores ou 100 engajamentos, os 45 primeiros, só `this_week` e `this_month`) [O].
  - `follower_count` e `online_followers` aparecem só nas limitações (100 seguidores; `online_followers` só os últimos 30 dias): se seguem na tabela de hoje, [NC].
- **Busca por hashtag:**
  - 30 hashtags diferentes por conta a cada 7 dias;
  - `recent_media` só as últimas 24 horas, 50 por página;
  - `top_media` limitado a 200 resultados a partir de 16/02/2027;
  - pede o recurso "Instagram Public Content Access" [O].
- **O que não existe:** o Explorar, as tendências e as hashtags em alta. O áudio em alta, só pela lista padrão da API de áudio [O].
- **Limites de chamadas:**
  - `GET /{ig-user-id}/media` devolve até as 10 mil mais novas, paginadas por data; os Stories ficam em `/stories`;
  - o limite por app e usuário é 4.800 vezes as impressões da conta em 24 horas;
  - o cabeçalho `X-Business-Use-Case-Usage` acompanha o uso; o erro do limite é o 80002, e insistir prolonga o bloqueio [O].
- **Post como anúncio:** a Meta cria o anúncio a partir do post com `source_instagram_media_id` e diz se o post pode ser impulsionado em `boost_eligibility_info` (`developers.facebook.com/docs/instagram/ads-api/guides/use-posts-as-ads/`) [O]; a X5, parte 6, já usa o caminho do Reels. **Reconferido em 30/11/2026 para a PC9, parte 1** (o mesmo guia e a referência do objeto de mídia, `developers.facebook.com/documentation/instagram-platform/reference/instagram-media`, v27.0):
  - os tipos: o anúncio sai de post do feed "containing a single photo, video, carousel, or reel" (com pessoas e produtos marcados também) "or active Instagram Stories" (o id do Story vem do endpoint de stories); "Currently, you cannot create ads from Instagram TV posts" [O];
  - a recusa, igual para todo tipo: "Media posts containing copyrighted musics or interactive elements such as filters can not be boosted" [O]; o guia não traz regra própria do carrossel (nem limite de itens) [O];
  - o pedido do criativo é o mesmo para todo tipo: `object_id` (a Página), `instagram_user_id` e `source_instagram_media_id`; o `call_to_action` é opcional [O];
  - `boost_eligibility_info`: "provides information about boosting eligibility of a Instagram instagram media as an ad and additional details if not eligible", só no login do Facebook; a referência não limita o campo a um tipo de mídia e **não lista os subcampos** (o `eligible_to_boost` que o Liame lê não aparece na página pública) [O para o campo; NC para o formato]. Por isso o Liame só para quando o subcampo vem `false`, e sem a resposta segue para o criativo, que diz o porquê se a Meta recusar;
  - **não conferido** [NC]: se o post antigo do Instagram TV chega hoje à leitura como `FEED` + `VIDEO` (o `media_product_type` atual só tem `AD`, `FEED`, `STORY` e `REELS`). Por isso o vídeo do feed fica fora da campanha nova; o Story também, porque a leitura de "Do seu Instagram" não o guarda.
- **O arquivo do post e os itens do carrossel (trazer do Instagram para Fotos, PC3, parte 3)** *(lidos em 30/11/2026: `developers.facebook.com/documentation/instagram-platform/reference/instagram-media`, versão mais nova v27.0, e `…/instagram-graph-api/reference/ig-media/children`)*:
  - `media_url` é "the URL for the media" e falta quando o vídeo tem áudio protegido ou licenciado, também o da biblioteca de áudio do Instagram, ou foi marcado por violação de direito autoral, **mesmo na mídia da própria conta**; "Image media and carousel containers are not affected, though a carousel's video children can be"; a página manda tratar o campo como opcional (cair para `permalink` ou `thumbnail_url`) [O];
  - `GET /{ig-media-id}/children` devolve os objetos de mídia do álbum (só leitura); no login do Facebook (o do Liame), pede `instagram_basic` e `pages_read_engagement` (as que a leitura de "Do seu Instagram" já usa) [O]. As arestas públicas vêm pela expansão de campos (`children{id,media_type,media_url}`); o exemplo da página mostra só o `id` de cada item, e os outros campos são os do objeto de mídia [O]. O `permalink` não existe no item do álbum, e `caption`, `like_count` e `comments_count` também não [O];
  - **não conferido** [NC]: quanto tempo o `media_url` vale (a página não diz; o endereço traz assinatura, e terceiros falam em alguns dias [S]). Por isso o Liame pede o post de novo na hora de baixar, e nunca usa o endereço guardado pela leitura do dia; e o limite de itens que a expansão `children` devolve numa página (o carrossel tem até 20 itens, §2.2; o Liame lê até 20).

### 20.3 O algoritmo e os números de mercado

- **O ranking por lugar do app** (`about.instagram.com/blog/announcements/instagram-ranking-explained`, 31/05/2023) [O]:
  - **Feed:** a atividade da pessoa, a popularidade e a rapidez do post, a relação com o autor;
  - **Story:** o histórico e a proximidade (tocar, responder, pular);
  - **Explorar:** a popularidade pesa "muito mais";
  - **Reels:** o áudio, a imagem, a popularidade, reenviar, ver até o fim, ir à página do áudio, e as pesquisas de "valeu o tempo?".
  - A ficha oficial do Feed, atualizada em 29/06/2026, prevê também passar o carrossel inteiro, enviar por mensagem, o tempo no post e no perfil, pular e ligar o som (`transparency.meta.com/features/explaining-ranking/ig-feed`) [O].
- **Os três sinais principais**, segundo Adam Mosseri em janeiro de 2025: tempo assistido, curtidas e envios. As curtidas pesam um pouco mais para quem segue, e os envios para quem não segue; medir envios e curtidas por alcance (`socialmediatoday.com/news/instagram-shares-algorithm-insights-2025/738034/`) [S]. Os "3 a 5 vezes para envio" que circulam não têm fonte primária [NC].
- **Originalidade:**
  - o Reels com marca d'água, baixa resolução, sem som, com bordas, só texto ou repostado perde distribuição [O, ranking explained];
  - desde 30/04/2026, a regra vale para foto e carrossel; marca d'água ou mudar a velocidade não contam como transformação (`techcrunch.com/2026/04/30/instagram-restricts-reach-of-content-aggregators-in-new-crackdown/`) [S].
  - **relido em 11/12/2026, para a W15g** (o símbolo de IA no vídeo criado) [O]: o texto oficial é "We aim to make certain reels less visible for other reasons, such as low-resolution or watermarked reels, reels that are muted or contain borders…", e a Meta avisa quem cria "…when the reach of their reel may be limited due to a watermark" (about.instagram.com, "Instagram Ranking Explained", Adam Mosseri, 31/05/2023). O texto não diz se a marca é a de outro aplicativo nem se um símbolo pequeno conta [NC]. As diretrizes de conteúdo original (`creators.instagram.com/original-content-guidelines`, sem data) põem a marca d'água entre as "edições de baixo esforço" que não tornam o conteúdo original; não falam de IA [O]. As fichas do Transparency Center lidas no mesmo dia (`ig-feed`, de 29/06/2026; `ig-stories`, de 18/09/2025; `ig-explore`, de 22/06/2026) não falam de marca d'água, logotipo nem rótulo de IA; a do Reels (`ig-reels`) devolveu 404, e as diretrizes de recomendação (`help.instagram.com/313829416281232`) não abriram [NC].
- **A área segura do Reels** (lida em 11/12/2026, para a W15g) [O]: a página de anúncios do Reels pede "deixe pelo menos 14% do topo, 35% da base e 6% de cada lado livres de texto, logotipos…", e recomenda 1440 × 2560, em 9:16 (`facebook.com/business/ads-guide/update/video/instagram-reels`, sem data, "© 2026 Meta"; é a página de anúncios, não a do post orgânico). Em 1080 × 1920: 268,8 px no topo, 672 px na base e 64,8 px de cada lado. A página não cita os botões da direita. Os números do Story, a área segura do feed e a ajuda 980593475366490 (só o título abriu) ficam [NC].
- **Reels:**
  - até 3 minutos pode ser recomendado a quem não segue; pôr áudio em foto ou carrossel os torna elegíveis à aba Reels (`creators.instagram.com/blog/the-latest-with-instagram`, 21/01/2025) [O];
  - a duração ideal oficial: [NC].
- **Trial Reels** (10/12/2024): primeiro só para quem não segue e fora da grade (`about.fb.com/news/2024/12/trial-reels-try-content-non-followers/`) [O].
- **Hashtags:** limite de 5 por post ou Reels, liberado aos poucos desde dezembro de 2025 (`businesstoday.in`, 19/12/2025) [S]; a API ainda documenta 30 [O]; o que acontece com mais de 5 pela API: [NC].
- **"Seu algoritmo"**: desde 10/12/2025, a pessoa vê e ajusta os temas dos Reels; em 2026, também no Feed e no Explorar (`about.instagram.com/blog/announcements/reels-algorithm-control`) [O].
- **Frequência:** a Meta pede constância, sem número oficial [O].
- **Números de mercado** (cada estudo mede de um jeito; não se comparam entre si) [S]:
  - **Socialinsider** (20/02/2026; 67,5 milhões de posts de 579 mil marcas; dados de 2025):
    - engajamento sobre seguidores: carrossel 0,55%, Reels 0,52%, imagem 0,37%; no 3º trimestre de 2026, 0,50%, 0,48% e 0,35%;
    - as marcas publicam cerca de 8 Reels, 5 carrosséis e 7 imagens por mês (`socialinsider.io/social-media-benchmarks/instagram`).
  - **Buffer** (19/03/2026): engajamento mediano sobre alcance de 6,9% no carrossel, 5,1% no Story, 4,4% na imagem e 3,3% no Reels; o Reels alcança 1,36 vez o carrossel e 2,25 vezes a imagem (dados de 2022 a outubro de 2024; `buffer.com/resources/data-best-content-format-social-media/`).
  - **Metricool** (16/06/2026; 24,4 milhões de posts): o carrossel tem 9 vezes os salvos da imagem, e o tempo assistido dos Reels dobrou em um ano (`metricool.com/instagram-research-study-new/`).
  - **Quid/Rival IQ** (05/03/2026): engajamento mediano de 0,30% (era 0,36%), mediana de 3,7 posts por semana.
  - **Buffer** (13/08/2025; 2,1 milhões de posts): contra 1 a 2 posts por semana, o alcance por post sobe 12% com 3 a 5, 18% com 6 a 9 e 24% com 10 ou mais; o equilíbrio fica em 3 a 5 (`buffer.com/library/how-often-to-post-on-instagram/`).
  - **Horários:**
    - Buffer (23/09/2026): quinta 9h, quarta 12h e 18h;
    - Sprout (31/03/2026): comida e bebida 11h–13h nos dias úteis;
    - Hootsuite (14/07/2026): restaurantes, quarta 11h–15h;
    - Later (21/04/2026): 5h no fuso do público;
    - os estudos não concordam: o horário certo é o da conta.
  - **Comida e bebida:** Dash Social (1º semestre de 2026; 3.313 empresas) mostra 3,2% de engajamento sobre visualizações, contra 2,6% no geral, e cerca de 5 posts por semana (`dashsocial.com/social-media-benchmarks/food-beverage-industry`).
  - **Brasil:**
    - Comscore (18/07/2025): pico no Instagram das 18h às 22h todos os dias, e o engajamento em Reels cresceu 49% de 2023 para 2024 (`meioemensagem.com.br/midia/os-melhores-horarios-para-postar-nas-midias-sociais`);
    - HypeAuditor e Metricool (03/09/2026; 83 milhões de posts): o carrossel pode passar o Reels em alcance e curtidas (`propmark.com.br/digital/reels-ou-carrossel-qual-gera-mais-engajamento-no-instagram-em-2026/`);
    - Metricool Brasil (2026): 90% das contas de criadores brasileiros publicam uma vez por semana ou menos.

### 20.4 Datas e tendências

- **Calendários de datas:**
  - o mLabs oferece o calendário de marketing por segmento, baixado em .ics (`mlabs.com.br/calendario-marketing`) [O];
  - o Etus tem as datas sazonais no app [O];
  - a E-goi publica um calendário com 360 datas, como material de divulgação [S].
- **Feriados em dado aberto:** a BrasilAPI devolve os feriados nacionais em JSON (`brasilapi.com.br/api/feriados/v1/2026`: 14 em 2026) [O]. As **datas comerciais e de nicho** (Dia dos Namorados, Dia do Hambúrguer) não têm API oficial: tabela própria, cada data com a fonte (a regra do §16.5).
- **Google Trends:**
  - "Em alta" tem RSS público, e exportar em RSS é opção oficial da página (`support.google.com/trends/answer/3076011`) [O]; `https://trends.google.com/trending/rss?geo=BR` foi testado em 27/11/2026 e respondeu, com o tráfego aproximado e as notícias ligadas [O];
  - a API do Google Trends está em alfa desde 24/07/2025, só para testadores aprovados, com janela de 5 anos e recorte por região (`developers.google.com/search/blog/2025/07/trends-api`) [O].
- **Áudio em alta do Instagram:** pela API de áudio (§20.2) [O]; o Reels Trends do app não tem API, e terceiros dizem que só existe nos EUA [S].
- **TikTok Creative Center:** consulta na web por país e setor, em português desde 2023; as músicas são só as comerciais; sem API pública oficial, só raspadores não oficiais (`ads.tiktok.com/business/creativecenter/trends/home`) [O, a página; S, a falta de API]. O Liame não raspa.
- **O Pulso do Hub DMS** (produto da DMS, ao lado do DMS Graph): eventos de fontes públicas e notícias do ramo, por API REST e MCP. A leitura pelo Liame entra na PC4 do `plano-conteudo.md` [O, ecossistema DMS]. Lido no código do Pulso em 28/11/2026 (`dms-pulso` 0.14.0, contrato 1.8.0) [O, ecossistema DMS]:
  - **A porta:** `https://pulso.dmstecnologias.com/v1`. Cada chamada leva o token do DMS ID (permissão `eventos.ler`, o recurso é o próprio endereço) e a ligação do aplicativo no cabeçalho `DMS-Ligacao` (`dms_lg_pulso_…`, criada no console do Pulso). O limite é por ligação, e as leituras levam ETag.
  - **`GET /v1/eventos?de&ate&municipio`:** até 400 dias. Traz o nacional, o do estado do município e o do município, sem os retirados e só com fonte de licença `redistribuivel`. Os tipos: `feriado`, `ponto_facultativo`, `comemorativa`, `dinheiro`, `jogo`, `estreia` e `tv`. Cada evento leva a fonte (nome, endereço e confiança).
  - **Os dias de comida (`comida.mjs`):** 11 datas, só as que aparecem em mais de um calendário brasileiro do setor (Saipos, Calendarr e Loggi, conferidos em 22/11/2026): churrasco 24/04, café 24/05, hambúrguer 28/05, batata frita 30/05, chocolate 07/07, pizza 10/07, cerveja na primeira sexta de agosto, garçom 11/08, pão de queijo 17/08, sorvete 23/09 e sushi 01/11. Açaí, feijoada, coxinha e brigadeiro ficaram de fora, sem data nos calendários. Cada data vai à curadoria 45 dias antes e só vira evento com a aprovação de uma pessoa da DMS (tipo `comemorativa`, `detalhes.grupo = 'comida'`, `detalhes.tema` com o tema).
  - **`GET /v1/em-alta?municipio`:** os assuntos do Brasil e do estado, com nota de 0 a 100 e faixa. Só sai assunto com manchete de portal brasileiro (título, endereço e fonte). O termo do Google Trends é sinal interno e nunca sai cru (ERR-002 do Pulso). Por isso o Liame lê as tendências pelo Pulso e não pelo RSS do Google (D-PC-50).
  - **`PUT /v1/interesses`:** até 500 municípios (código IBGE, como texto), até 200 temas e os ramos (hoje só `bares_restaurantes`). Substitui a lista inteira do aplicativo; o Pulso passa a vigiar esses municípios.

### 20.5 Bibliotecas e modelos abertos para a análise de imagem, vídeo e calendário

*Lido nas APIs do GitHub, do npm e do Hugging Face em 27/11/2026; a licença vem do arquivo LICENSE ou do model card [O]. Os tempos de CPU são estimativas da pesquisa, não medidas: medir na VPS antes de decidir.*

| Necessidade | Biblioteca ou modelo | Licença | Versão (data) | Situação |
| --- | --- | --- | --- | --- |
| Paleta | node-vibrant (`github.com/Vibrant-Colors/node-vibrant`) | MIT (pelo npm; o repo não tem LICENSE na raiz) | 4.0.4 (27/01/2026) | ✅ |
| Paleta | color-thief (`github.com/lokesh/color-thief`) | MIT | 3.5.0 (02/08/2026) | ✅ |
| Paleta com o peso de cada cor | extract-colors (`github.com/Namide/extract-colors`) | MIT | 4.2.1 (04/08/2025) | medido em 29/11/2026 (12 ms, 77 MB), mas a conta escrita sobre o sharp ficou (6 ms, sem dependência); passa de 18 meses parado em 02/2027 |
| Embedding de imagem, multilíngue | SigLIP2 base (`huggingface.co/google/siglip2-base-patch16-224`; ONNX em `onnx-community/siglip2-base-patch16-224-ONNX`) | Apache-2.0 (o card do ONNX não tem o campo; herda) | modelo de 21/02/2025 | ✅ recomendado |
| Embedding de imagem | open_clip (`github.com/mlfoundations/open_clip`); pesos `laion/CLIP-ViT-B-32-laion2B-s34B-b79K` | MIT | 4.2.2 (10/11/2026) | ✅ alternativa (o CLIP original só entende inglês) |
| Embedding de imagem | MobileCLIP / MobileCLIP2 (Apple) | código MIT; **pesos só para pesquisa** | — | ⛔ licença |
| Duplicado | imghash (`github.com/pwlmc/imghash`) | MIT | 1.1.5 (14/10/2026) | medido em 29/11/2026: é o blockhash (não o pHash), 10 ms e 102 MB, com três dependências; o pHash escrito sobre o sharp ficou (3 ms) |
| Duplicado | sharp-phash | MIT | 2.2.0 (31/10/2024) | ⚠️ parado, mas pequeno: dá para escrever o pHash sobre o sharp (o Liame escreveu, PC2) |
| Duplicado | imagehash (Python) | BSD-2-Clause | 4.1.0 (2021); commits até 25/11/2026 | referência |
| Estética | LAION aesthetic v2 | Apache-2.0 | commit de 12/10/2023 | ⚠️ parado; pede o CLIP ViT-L/14 (~1 s por imagem em CPU) |
| Estética | aesthetic-predictor-v2-5 | **AGPL-3.0** | — | ⛔ |
| Qualidade | pyiqa / IQA-PyTorch | **PolyForm Noncommercial 1.0.0** | 0.1.16 (08/07/2026) | ⛔ (só teste interno) |
| Qualidade | CLIP-IQA | **S-Lab 1.0 (não comercial)** | 2023 | ⛔ o código; o método (pares de frases) se refaz sobre o SigLIP2 |
| Qualidade | NIMA (idealo) | Apache-2.0, arquivado | 07/2024 | ⛔ abandonado |
| OCR | PaddleOCR (`github.com/PaddlePaddle/PaddleOCR`); em Node, `@gutenye/ocr-node` (onnxruntime-node) | Apache-2.0; MIT | 3.7.0 (11/06/2026); 1.4.9 (19/09/2026) | reserva desde a medida de 29/11/2026 (PC2; `plano-conteudo.md` §12.5): 0,36 s e 600 MB por miniatura de 640 px, uns 370 MB na imagem; traz um sharp 0.34.5 que quebra na entrada crua e o `js-clipper` (licença Boost) |
| OCR | tesseract.js (o português `@tesseract.js-data/por` 1.0.0, o `4.0.0_best_int` do tessdata) | Apache-2.0; MIT (os dados do tessdata, Apache-2.0) | 7.0.0 (15/12/2025) | ✅ em uso (PC2, 29/11/2026): 0,1 s e 130 MB numa passada; o Liame lê em duas (a imagem e a invertida em cinza), 0,2 s; uns 58 MB na imagem; sem binário nativo. Empatou no acerto com o PaddleOCR nas artes difíceis (cada um perdeu uma) |
| OCR | docTR / EasyOCR / RapidOCR | Apache-2.0 | 1.2.0 (24/11/2026) / 1.7.2 / 3.10.0 | Python, alternativas |
| OCR e legenda curta | Florence-2-base (`huggingface.co/microsoft/Florence-2-base`; ONNX em `onnx-community/Florence-2-base-ft`) | MIT | 04/08/2025 | ✅ opcional (1 a 3 s por imagem) |
| Troca de cena | ffmpeg `scdet` / `select=gt(scene,x)`, `ebur128`, `silencedetect` | a do ffmpeg instalado (chamado pela linha de comando) | — | ⚠️ conferido em 30/11/2026 [O] (`ffmpeg -filters` pelo `RenderInternals.callFf`, nesta máquina): o ffmpeg que vem com o Remotion (FFmpeg 7.1, `@remotion/compositor-win32-x64-msvc` 4.0.539, o do serviço `liame-render`) é compilado com `--disable-filters` e 43 filtros: só o `silencedetect` existe; `scdet`, `ebur128`, `select`, `showinfo`, `astats`, `volumedetect` e `fps` não. A PC3, parte 4, pede ao ffmpeg só a imagem e o som e refaz as contas no Node (a do `scdet` nos três planos, o histograma, a energia em dBFS); medida no `plano-conteudo.md` §12.7. O pacote do Linux (`@remotion/compositor-linux-x64-gnu` 4.0.539, o da imagem do `liame-render`) traz a mesma lista de `--enable-filter` na configuração gravada no `libavfilter.so` [O] |
| Troca de cena | PySceneDetect | BSD-3-Clause | 0.7.3 (08/11/2026) | ✅ se precisar de mais precisão |
| Troca de cena | TransNetV2 | MIT | 07/2021 | ⛔ abandonado |
| Fala → legenda | whisper.cpp (`github.com/ggml-org/whisper.cpp`), com `@remotion/install-whisper-cpp` + `@remotion/captions` | MIT (pesos do Whisper também) | 1.9.6 (23/11/2026); 4.0.547 (24/11/2026) | ✅ |
| Fala → legenda | faster-whisper | MIT | 1.2.1 (31/10/2025) | Python, alternativa |
| Recorte de fundo | BiRefNet lite (`onnx-community/BiRefNet_lite-ONNX`) | MIT | commit de 25/10/2026 | ✅ opcional |
| Recorte de fundo | rembg (com o u2net) | MIT (os modelos "bria" não) | 2.0.88 (24/11/2026) | Python |
| Recorte de fundo | RMBG-1.4 / 2.0 (Bria) | acordo com a Bria / **CC BY-NC 4.0** | — | ⛔ |
| Recorte de fundo | @imgly/background-removal-node | **AGPL-3.0** | — | ⛔ |
| Ampliar | Real-ESRGAN, UpscalerJS | BSD-3 / MIT | — | ⛔ inventam detalhe (D-A6-82); ampliar com o sharp |
| Feriados | date-holidays | código ISC + **dados CC BY-SA 4.0** | 3.39.2 (14/11/2026) | ⚠️ atribuição e mesma licença ao redistribuir os dados (D-PC-18) |
| Feriados | python-holidays | MIT | 0.109 (17/11/2026) | conferência |
| Feriados | BrasilAPI (`brasilapi.com.br/api/feriados/v1/{ano}`) | MIT | respondeu 200 em 27/11/2026 | ✅ só nacionais |
| Tendências | pytrends | Apache-2.0, **arquivado** | 4.9.1 (04/2023) | ⛔ |
| Tendências | Pageviews da Wikimedia (`wikimedia.org/api/rest_v1/metrics/pageviews`) | dados [NC] | respondeu 200; exige User-Agent | opcional (User-Agent genérico do Liame, sem dado da empresa) |
| Recorrência | rrule.js | BSD-3-Clause | npm 2.8.1 (10/11/2023) | ⚠️ sem versão nova |
| Recorrência | rrule-temporal | MIT | 2.3.0 (18/11/2026) | ✅ |
| Exportar .ics | ical-generator / ics | MIT / ISC | 11.1.4 (18/11/2026) / 3.12.1 | ✅ |
| Previsão | statsforecast (Nixtla) | Apache-2.0 | 2.1.1 (16/07/2026) | Python, depois |
| Previsão | Prophet | MIT | 1.5.0 (05/10/2026) | Python, mais pesado |
| Estatística em JS | simple-statistics | ISC | 8.0.0 (28/10/2026) | ✅ |
| Vídeo por código | Remotion | Remotion License (grátis até 3 pessoas; empresa: US$ 0,01 por vídeo, mínimo de US$ 100 por mês; muda no 5.0) | 4.0.547 (24/11/2026) | ✅ em uso (Z15) |
| Vídeo por código | Revideo / Motion Canvas / editly / Diffusion Studio | MIT / MIT / MIT / MPL-2.0 | — | parados ou feitos para o navegador |
| Agendador aberto | Postiz | **AGPL-3.0** | 2.26.0 (13/11/2026) | só estudar a arquitetura |
| Agendador aberto | Mixpost Lite | MIT | 2.6.0 (16/03/2026) | estudo |
| Agente → aprovação → agenda | social-media-agent (LangChain) | MIT | commit de 27/11/2026 | estudo |
| Rodar modelos em Node | transformers.js (`@huggingface/transformers`) | Apache-2.0 | 4.3.2 (27/10/2026) | ✅ |
| Rodar modelos em Node | onnxruntime-node | MIT | 1.31.1 (26/10/2026) | ✅ |
| Imagem em Node | sharp | Apache-2.0 (libvips LGPL-3.0, ligada de forma dinâmica) | 0.35.5 (27/09/2026) | ✅ em uso |

- **`pgvector`:** a extensão `vector` 0.8.2 está disponível no Supabase do Liame e não está instalada (lido em 27/11/2026) [O]. A revisão do plano mestre só a admite no próprio Postgres e quando a busca semântica provar valor.
- **Licenças que travam (skill `imagem-python`, conferidas no PyPI em 13/10/2026):** `ultralytics` (o YOLO), `albumentationsx` e `boxmot` são AGPL-3.0 [O]. Não entram no Liame.

**Regras que viram código:**
- nenhuma biblioteca ou modelo com licença AGPL, GPL ligada ao código, "não comercial" ou "só pesquisa";
- nenhum ampliador por IA (inventa detalhe);
- antes de pôr um modelo no worker, medir na VPS o tempo por imagem e a memória, e o tamanho que ele soma à imagem do contêiner;
- os vetores vão para o `pgvector` só quando a busca livre provar valor; antes disso, etiquetas em texto.

### 20.6 A IA na criação: a regra da Meta, a lei no Brasil e as bibliotecas para criar (pesquisa de 02/12/2026)

Esta é a base da revisão "A IA cria com você" (`plano-conteudo.md` §18; D-PC-66 a D-PC-82). Cada fato traz o link e a data da página. O que não foi achado em fonte oficial está marcado [confirmar].

**Conferido de novo na página oficial em 02/12/2026:**
- **O parâmetro `is_ai_generated` existe no `POST /{ig-user-id}/media`** (referência v27.0). É "a self-disclosure of AI usage in the post", ou seja, a autodeclaração do uso de IA no post. Ele não vale para os itens de dentro de um carrossel.
- **A atualização de 02/12/2026 (8:00 PT) existe** na página "Meta's approach to labeling AI-generated content". O conteúdo de IA que pede rótulo e sai sem ele fica "ineligible to appear in recommendations on Instagram and Facebook", e o autor recebe um aviso de que o alcance foi limitado. Em alguns casos, o perfil também.

**A lei brasileira é só de fontes do Brasil**, pela regra do dono.
#### A) Meta / Instagram

1. **Rótulo "AI info"**
   - Desde 2024 a Meta exige que o autor declare **vídeo fotorrealista ou áudio realista** criado ou alterado digitalmente em post orgânico, e pode penalizar quem não declara: https://about.fb.com/news/2024/02/labeling-ai-generated-images-on-facebook-instagram-and-threads/ (06/02/2024).
   - "Made with AI" virou "AI info" em 01/07/2024. Desde 12/09/2024, conteúdo **só editado** por IA leva o rótulo no **menu** do post, e não em cima dele: https://about.fb.com/news/2024/04/metas-approach-to-labeling-ai-generated-content-and-manipulated-media/
   - **Novidade de hoje (02/12/2026, na mesma página):** conteúdo de IA realista **sem rótulo** ("photorealistic images and videos, as well as realistic-sounding audio") sai das **recomendações** do Instagram e do Facebook. Em alguns casos o perfil que publicou também sai. A pessoa recebe um aviso e volta às recomendações declarando o uso de IA ou pedindo revisão.
   - Foto com ajuste de luz ou fundo: nenhuma página oficial trata desse caso. Se a regra de 02/12 alcança foto só editada: [confirmar].
   - Rótulo de **perfil** gerado por IA (pessoa sintética): quem usa IA "como parte do processo criativo" não precisa dele. Perfil com pessoa gerada por IA e sem o rótulo pode ter o alcance limitado: https://creators.instagram.com/blog/ai-generated-profile-label (31/08/2026).

2. **Campo na API para marcar IA**
   - Existe: `is_ai_generated=true` em `POST /{ig-user-id}/media` aplica o "AI info". No carrossel vai só no contêiner. Dá para ler de volta no IG Media. Vale no Facebook Login e no Instagram Login. Changelog de 22/06/2026: https://developers.facebook.com/documentation/instagram-platform/changelog ; referência v27.0: https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media
   - **Anúncio comum:** a própria Meta põe o "AI info" (em "Sobre este anúncio") no que foi criado ou muito editado com as ferramentas de IA dela. Desde 01/06/2026 faz o mesmo com o que detecta de ferramentas de terceiros. Edição leve não leva rótulo. A página não fala em obrigação de o anunciante declarar: https://about.fb.com/news/2025/02/gen-ai-transparency-metas-ads-products/ (03/02/2025, atualizada em 01/06/2026).
   - **Anúncio de tema social, eleição ou política:** declarar é obrigatório, e o anúncio sem declaração é rejeitado: https://transparency.meta.com/en-us/policies/ad-standards/SIEP-advertising/SIEP (revisão de 01/07/2026).
   - Campo da Marketing API para declarar IA: [confirmar].

3. **Business Discovery**
   - Lê "basic metadata and metrics" de **outras contas profissionais** pelo `username`.
   - Funciona só no Facebook Login ou no Unified Login, não no Instagram Login.
   - Permissões: `instagram_basic`, `instagram_manage_insights` e `pages_read_engagement`. Somam-se `ads_management`/`ads_read` quando o papel na Página vem do Business Manager.
   - Conta com restrição de idade não volta. Não dá para fazer `GET` direto na mídia devolvida.
   - Fontes: https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/business-discovery e https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/business_discovery (v27.0, sem data).
   - Campos marcados "Public" nas referências IG User/IG Media (v27.0):
     - da conta: `biography, followers_count, media_count, username, website, id`;
     - das mídias: `caption, comments_count, media_type, media_product_type, media_url, permalink, timestamp, thumbnail_url, children, view_count, media_audio_type`.
   - `like_count`: aparece nos exemplos, mas some quando o dono esconde as curtidas, e a referência diz que é omitido em expansão de campo. [confirmar] em teste.
   - `media_url` some em vídeo com áudio protegido e em Reels cujo dono desligou o download (changelog de 30/07/2026).
   - Limite: segue o Platform Rate Limit (200 chamadas por hora × usuários, por app): https://developers.facebook.com/docs/graph-api/overview/rate-limiting/ (sem data).
   - **Serve para a análise do nicho?** Sim, para as contas **profissionais** que a pessoa indicar pelo @. Conta pessoal fica de fora.
   - **Relido em 06/12/2026, para a PC16, parte 1** (as duas páginas acima; a referência com os exemplos em v27.0, sem data):
     - confirmado: o pedido `GET /{ig-user-id}?fields=business_discovery.username(<conta>){...}`, feito na conta da própria marca; as três permissões, e `ads_management` ou `ads_read` quando o papel na Página vem do Business Manager; a conta com restrição de idade não volta; o `GET` na mídia devolvida falha por permissão;
     - novo: a resposta traz os cursores `before` e `after`, mas não `previous` nem `next`; o `view_count` soma o pago e o orgânico; o `media_url` também some "on requests that read another user's media" (o Liame não o pede: D-PC-68);
     - **medido na produção em 06/12/2026:** a conexão ativa da Meta do piloto já tem `instagram_basic`, `instagram_manage_insights` e `pages_read_engagement`;
     - continua [confirmar]: nenhuma das páginas traz os códigos de erro (a conta que não existe, a que não é profissional) nem o limite de chamadas; a página de códigos de erro do Instagram respondeu 404 nos dois endereços tentados. O Liame guarda o código que a Meta mandar, e todo código fora dos que ele conhece (o limite, a autorização, a permissão) vira `erro` com o código; o teste usa o 110, subcódigo 2207013, para a conta que não existe [confirmar o código real num teste com a conta do piloto];
     - continua [confirmar]: o `like_count` (nos exemplos ele some em alguns posts, sem dizer por quê; o Liame só conta as curtidas quando vêm) e o máximo de `media.limit(N)` por página (o Liame pede 50 e não segue o cursor).

4. **Mídia da própria conta**
   - O `media_url` de vídeo/Reels vem, **exceto** quando o áudio é protegido ou licenciado (inclusive o da biblioteca do Instagram) ou o vídeo foi marcado por direitos autorais. A exceção vale até para a própria conta.
   - Quando o `media_url` faltar, usar `permalink` ou `thumbnail_url`.
   - Carrossel: os filhos vêm pela aresta `children`. Filho de vídeo pode perder o `media_url`; imagem não perde.
   - Fontes: changelog de 30/07/2026; referência do IG Media v27.0: https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media

5. **Música no Reels**
   - Existe a **Instagram Audio API** (changelog de 01/06/2026): `GET /ig_audio?audio_type=music|original_sound`.
   - O áudio entra no Reel na criação, por `audio_configuration{audio_id, audio_volume, video_volume}`.
   - Funciona só no Facebook Login ou no Unified Login, com `instagram_basic` + `instagram_content_publish`.
   - A música é "authorized for third party use", e a seleção pode diferir da do app.
   - Fonte: https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api (exemplos em v22.0, sem data).
   - `audio_name` só dá nome ao áudio do Reel, e só se renomeia uma vez.

#### B) Brasil: jurídico

1. **CDC, art. 37.** Caput: "É proibida toda publicidade enganosa ou abusiva".
   - §1º: é enganosa a informação "inteira ou parcialmente falsa, ou ... mesmo por omissão, capaz de induzir em erro o consumidor a respeito da natureza, características, qualidade, quantidade...".
   - §3º: há enganosa por omissão quando falta "dado essencial".
   - Fonte: https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm (Lei de 11/09/1990, texto compilado).
2. **CONAR**
   - O Código (CBAP) **não tem anexo de IA** (os anexos vão de A a X): https://www.conar.org.br/codigos
   - Dispositivos que se aplicam:
     - art. 27: apresentação verdadeira, sem apresentação visual que engane;
     - art. 34: imagem de pessoa viva só com autorização "prévia e expressa";
     - Anexo H, item 1.8: apresentar corretamente "sabor, tamanho, conteúdo/peso".
   - **Guia de Influenciadores 2026, item 1.3.1 "Inteligência Artificial":** o CBAP vale para conteúdo "gerado, editado ou segmentado" com IA. Todos continuam responsáveis e devem evitar "apresentação visual ou sonora, simulações ... que possam induzir o consumidor a erro quanto aos atributos".
   - A nota 6 do guia diz que ele **não cria dever de aviso (disclosure)** de IA.
   - Aprovado em 11/05/2026, publicado em 12/05/2026, com efeitos desde 01/06/2026: https://conar.wpenginepowered.com/wp-content/uploads/2026/05/260525_GUIA_INFLUENCIADORES_CONAR_v6.pdf (o link está em https://www.conar.org.br/diretrizes).
   - Decisão: Representação 134/23 (Volkswagen/AlmapBBDO, Elis Regina recriada por IA), arquivada em 2023: http://www.conar.org.br/processos/detcaso.php?id=6354. A página me devolveu erro 403, então a data e os fundamentos ficam [confirmar].
3. **PL 2338/2023: não é lei.**
   - O Senado aprovou em 10/12/2024 e mandou à Câmara em 17/03/2025: https://www25.senado.leg.br/web/atividade/materias/-/materia/157233
   - Na Câmara, a situação é "Aguardando Parecer do(a) Relator(a) na Comissão Especial" (relator Aguinaldo Ribeiro desde 20/05/2025). A última ação foi uma apensação em 13/11/2026, e não há parecer votado: https://www.camara.leg.br/proposicoesWeb/fichadetramitacao?idProposicao=2487262
   - Portanto, nenhuma regra de rótulo para conteúdo sintético vale por esse projeto. O que o texto do Senado prevê sobre isso: [confirmar].
4. **LGPD e transferência internacional**
   - LGPD, art. 33: a transferência internacional só é permitida nos casos listados, entre eles "cláusulas-padrão contratuais" (inciso II, alínea b): https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm
   - Resolução CD/ANPD nº 19, de 23/08/2024: regulamenta a transferência internacional e traz as cláusulas-padrão (Anexo II), que se adotam **sem modificação**, num prazo de 12 meses da publicação: https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados (página sem data).
5. **Direito de imagem**
   - CC, art. 20: a pessoa pode proibir o uso da própria imagem, com direito a indenização, quando ele atingir a honra ou "se destinar a fins comerciais", salvo se ela autorizou: https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm
   - CF, art. 5º, X: "são invioláveis a intimidade, a vida privada, a honra e a imagem das pessoas", com direito a indenização: https://www.planalto.gov.br/ccivil_03/constituicao/constituicao.htm

#### C) Bibliotecas abertas (licença e data)

1. **Recorte de fundo**

   | Item | Licença | Fonte e data |
   |---|---|---|
   | BiRefNet (código) | MIT | https://github.com/ZhengPeng7/BiRefNet (push 30/11/2026) |
   | BiRefNet (pesos) | MIT | https://huggingface.co/ZhengPeng7/BiRefNet (04/02/2026) |
   | BiRefNet_lite (pesos) | MIT | https://huggingface.co/ZhengPeng7/BiRefNet_lite (29/08/2026) |
   | BiRefNet_lite em ONNX | MIT | https://huggingface.co/onnx-community/BiRefNet_lite-ONNX (26/10/2025) |
   | rembg | MIT | https://github.com/danielgatis/rembg (v2.0.88, 24/11/2026) |
   | Pesos u2net, u2netp e silueta | Apache-2.0 | https://github.com/xuebinqin/U-2-Net |
   | Pesos isnet-general-use | Apache-2.0 | https://github.com/xuebinqin/DIS |
   | Pesos birefnet-* do rembg | MIT | os mesmos do BiRefNet |
   | `bria-rmbg` (RMBG-2.0) | CC BY-NC 4.0, **não comercial** | https://huggingface.co/briaai/RMBG-2.0 |

2. **Voz em pt-BR rodando em CPU**
   - **Kokoro-82M**
     - Pesos e código sob Apache-2.0: https://huggingface.co/hexgrad/Kokoro-82M (10/04/2025).
     - Tem pt-BR, com as vozes `pf_dora`, `pm_alex` e `pm_santa`, e os fonemas saem do espeak-ng `pt-br`.
     - O próprio arquivo de vozes avisa que o suporte a idiomas além do inglês pode ser "absent or thin": https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md
     - O espeak-ng é GPL-3.0 (https://github.com/espeak-ng/espeak-ng). O efeito disso no uso comercial fica [confirmar com advogado].
   - **Piper**
     - O `rhasspy/piper` (MIT) está arquivado. O desenvolvimento passou para https://github.com/OHF-Voice/piper1-gpl, sob GPL-3.0-or-later (v1.8.0, 04/09/2026), que embute o espeak-ng.
     - O projeto **não dá licença sobre as vozes**: o direito vem dos dados de toda a cadeia de treino (`docs/LICENSING.md` e `docs/COMMERCIAL_USE.md`, atualizado em 01/12/2026).
     - Na lista comercial:
       - `pt_BR-cadu-medium` e `pt_BR-jeff-medium`: CC0, com base rdh também CC0;
       - `pt_BR-faber-medium`: CC0, com base hifi_tts_92 em CC BY 4.0, o que obriga a dar crédito.
     - Fora da lista: `pt_BR-edresson-low` (CC BY 4.0, com base "ryan").
     - Cuidado: as vozes foram retreinadas no fim de 2026, e cópia baixada antes não vale. Conferir o `MODEL_CARD` de cada voz: https://huggingface.co/rhasspy/piper-voices (01/12/2026).
   - **XTTS-v2**
     - Licença CPML: "allows only non-commercial use of a machine learning model and its outputs". Fica fora para SaaS: https://huggingface.co/coqui/XTTS-v2 (11/12/2023).

3. **Arte e carrossel por código**
   - **Satori:** MPL-2.0 (npm 0.64.3, 01/12/2026): https://github.com/vercel/satori
   - **resvg:** Apache-2.0 **ou** MIT (v0.50.0, 11/11/2026): https://github.com/linebender/resvg
   - **resvg-js:** MPL-2.0. A versão estável no npm é a 2.6.2, de 26/03/2024; a `next` é a 2.7.0-alpha.2: https://github.com/thx/resvg-js

4. **Vídeo por código**
   - **MoviePy:** MIT (v2.2.1, 21/05/2025): https://github.com/Zulko/moviepy
   - **FFmpeg**
     - É LGPL v2.1+ por padrão. As partes GPL só entram com `--enable-gpl`, e aí o programa inteiro passa a ser GPL v2+.
     - Os filtros `vf_zoompan.c` (para o Ken Burns) e `vf_xfade.c` (para transições) são LGPL.
     - A libx264 está na lista das bibliotecas GPL.
     - Fonte: https://github.com/FFmpeg/FFmpeg/blob/master/LICENSE.md (versão n9.1, 19/11/2026).
   - **auto-editor:** Unlicense, ou seja, domínio público (31.11.0, 28/11/2026): https://github.com/WyattBlue/auto-editor

5. **Geração de imagem com pesos abertos**
   - **FLUX.1-schnell**
     - Apache-2.0: pode ser usado para "personal, scientific, and commercial purposes".
     - 12B parâmetros, gera em 1 a 4 passos, e o download pede um formulário de acesso.
     - Fonte: https://huggingface.co/black-forest-labs/FLUX.1-schnell (19/11/2026).
   - **SD 3.5**
     - Stability AI Community License: uso grátis abaixo de US$ 1.000.000 de receita anual.
     - Acima disso a licença termina e é preciso pedir outra à Stability.
     - As imagens geradas são de quem gerou.
     - Fonte: https://stability.ai/community-license-agreement (Last Updated 05/07/2024).
   - **SDXL:** CreativeML Open RAIL++-M: https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0 (30/10/2023). Termos de uso: [confirmar].
   - **Em CPU** (medidas do FastSD CPU, MIT, num Core i7-12700, no README de https://github.com/rupeshs/fastsdcpu, atualizado em 21/11/2026):
     - FLUX.1-schnell em int4, 512×512, 3 passos: cerca de **4 min 30 s** e ~30 GB de RAM;
     - FLUX.3 Image Klein em int4, 512×512, 4 passos: cerca de 36 s e 8 a 9 GB de RAM;
     - SDXS-512 com 1 passo: 0,82 s.
   - O README diz que os modelos SD/SDXL Turbo são "research purpose only". Licença do Klein e do SDXS: [confirmar].

6. **Ampliar foto**
   - **Real-ESRGAN:** BSD-3-Clause; o último release é o v0.3.0, de 20/09/2022: https://github.com/xinntao/Real-ESRGAN
   - **Versão em ONNX:** o `qualcomm/Real-ESRGAN-x4plus` (BSD-3-Clause, 02/12/2026) publica um ONNX float (v0.68.0): https://huggingface.co/qualcomm/Real-ESRGAN-x4plus
   - **No Node:** `onnxruntime-node`, MIT, versão 1.31.1 (26/10/2026, npm).

7. **Legenda pela fala**
   - **whisper.cpp:** MIT confirmado (v1.9.6, 23/11/2026): https://github.com/ggml-org/whisper.cpp
   - **Pesos do Whisper:** MIT, no repositório `openai/whisper`.

#### D) O símbolo de IA visível e os canais (lido em 11/12/2026, para a W15g do `plano-a7.md`)

1. **TikTok** [O]: as regras de compartilhamento para desenvolvedores (`developers.tiktok.com/doc/content-sharing-guidelines`, "Last updated November 30, 2026") dizem que "your apps and integrations should not superimpose or otherwise include any brand name, logo, watermark, other promotional branding, link or promotional text, on or in any content which is shared to TikTok". No Direct Post (5b): "API Clients should not add promotional watermarks/logos to creators' content." Consequência para o Liame: o pacote do TikTok leva o original, sem o símbolo de IA.
2. **Meta**: a marca d'água no Reels e a área segura estão na §20.3. A marca de IA que o Liame manda (`is_ai_generated`, o "AI info") continua valendo com ou sem o símbolo visível (item A).
3. **Brasil** [confirmar]: nada novo lido nesta data. Pelo item B, não há lei que obrigue a rotular o conteúdo feito com IA: o PL 2338/2023 não é lei, e o Guia de Influenciadores do CONAR (item 1.3.1, nota 6) não cria dever de aviso. O plano não afirma obrigação legal de rotular; o símbolo é escolha de transparência do dono (D-A7-127), e a pessoa pode tirá-lo.
4. **Não achei** [NC]: se um símbolo pequeno conta como "watermarked" no ranking do Reels; os botões da direita do Reels na área segura; a regra dos anúncios da Meta e do Google com mídia criada por IA; a regra do TikTok para o rótulo de conteúdo de IA.

#### Não achei / [confirmar]

- A página de ajuda da Meta que dizia "imagem não precisa de rótulo" não abriu. Falta saber se a regra de 02/12/2026 exige rótulo em foto realista ou em foto só ajustada (luz, fundo), e o que é a "penalidade" além de sair das recomendações.
- Campo da Marketing API para declarar IA em anúncio comum.
- Se o `like_count` vem pelo `business_discovery` (o exemplo da documentação mostra o campo; a referência diz que é omitido).
- Uso comercial das músicas da Audio API e as regiões onde ela funciona.
- Data e fundamentos da Representação CONAR 134/23 (a página devolveu erro 403).
- O que o texto do PL 2338 aprovado no Senado diz sobre conteúdo sintético.
- Termos de uso do SDXL (OpenRAIL++); licenças do FLUX.3 Klein e do SDXS.
- Qualidade do Kokoro em pt-BR; efeito da GPL do espeak-ng; se o `kokoro-js` fala pt-BR.
- Licença dos pesos do Real-ESRGAN publicados como release (presumo a mesma BSD-3 do repositório).

### 20.7 Bibliotecas para produzir vídeo, além do Remotion (pesquisa de 02/12/2026; plano-conteudo.md §18.8)

Fontes: a API do GitHub (licença, último push e release), o npm, a API do Hugging Face e as páginas oficiais linkadas. "Parado" quer dizer mais de 18 meses sem release nem commit.

**Achado principal:** o FFmpeg que vem com o Remotion é GPLv2+, da linha 7.1, e foi compilado com `--disable-filters`, deixando só ~29 filtros. Ele tem `loudnorm`, `atempo`, `amix`, `volume`, `scale` e `zscale`. Faltam `scdet`, `deshake`, `vidstab`, `nlmeans`, `hqdn3d`, `lut3d`, `arnndn` e `afftdn` ([compile-ffmpeg.mjs, commit 65b3a85, 29/10/2026](https://github.com/remotion-dev/remotion/blob/main/packages/compositor/ffmpeg/build/compile-ffmpeg.mjs); [licença](https://www.remotion.dev/docs/miscellaneous/ffmpeg-license)).

**Relido em 11/12/2026, para o símbolo de IA da W15g** [O]: a lista inteira do mesmo arquivo (a etiqueta `n7.1`; o arquivo bruto não mostrou commit nem data) tem 29 filtros: `aformat`, `atrim`, `acopy`, `adelay`, `anullsrc`, `atempo`, `apad`, `amerge`, `amix`, `asetrate`, `asetpts`, `aresample`, `concat`, `loudnorm`, `colorspace`, `tinterlace`, `fieldorder`, `pan`, `volume`, `scale`, `sine`, `split`, `nullsrc`, `silencedetect`, `palettegen`, `paletteuse`, `zscale`, `tonemap` e `copy`. **Não tem `overlay`** nem `drawtext`: pôr o símbolo sobre o vídeo com esse ffmpeg não dá. As saídas: uma composição do Remotion (o símbolo é um elemento sobre o vídeo, sem filtro); o `ajustar_video` do DMS Graph (`logotipo`, §11); ou um ffmpeg completo à parte (a recomendação 1 desta seção).

#### 1. Edição/composição por código

| Nome | Faz | Licença | Roda em | CPU | Último release | Link |
|---|---|---|---|---|---|---|
| Revideo | Vídeo por código TS, com `renderVideo()` | MIT | Node + navegador headless | Sem GPU no README; sem medida | 0.11.0 (10/07/2026) | [GitHub](https://github.com/midrender/revideo) |
| HyperFrames | HTML/CSS → MP4; ~450 blocos; CLI feita para agentes | Apache-2.0, "no per-render fees" | Node 22.19+ + Chrome headless + FFmpeg | GPU não citada | v0.10.10 (02/12/2026) | [GitHub](https://github.com/heygen-com/hyperframes) |
| Motion Canvas | Animação por código, com editor | MIT | Navegador | — | v3.17.2 (14/12/2024): **parado** (sem release) | [GitHub](https://github.com/motion-canvas/motion-canvas) |
| editly | Edição declarativa + gl-transitions | MIT | Node + ffmpeg (headless-gl) | Sim | 0.15.0-rc.1; push 12/05/2025: **parado** | [GitHub](https://github.com/mifi/editly) |
| FFCreator | Vídeo em Node | MIT | Node | [confirmar] | 7.5.8 (27/07/2024): **parado** | [GitHub](https://github.com/tnfe/FFCreator) |
| Diffusion Studio core | Edição no navegador | MPL-2.0 | Navegador | — | 4.0.3 (30/11/2025) | [GitHub](https://github.com/diffusionstudio/core) |
| Mediabunny | Ler, escrever e converter MP4, WebM e MP3 | MPL-2.0 (aceita código fechado) | Navegador; Node via `@mediabunny/server` | Codificar em Node [confirmar] | v1.66.5 (26/11/2026); o Remotion é patrocinador | [GitHub](https://github.com/Vanilagy/mediabunny) |
| MLT/melt | Framework + CLI | LGPL-2.1 | Binário C/C++ | Sim | v7.42.0 (03/10/2026) | [GitHub](https://github.com/mltframework/mlt) |
| fluent-ffmpeg | Wrapper do ffmpeg | MIT | Node | — | **Arquivado**; npm "no longer supported" | [GitHub](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg) |

#### 2. Peças do Remotion (4.0.548, de 30/11/2026)

O uso é "governed by the proprietary Remotion License" ([FAQ](https://www.remotion.dev/docs/license/faq.md)). É grátis até 3 pessoas. Acima disso, o plano Automators cobra US$ 0,01 por render, com mínimo de US$ 100/mês ([preços](https://www.remotion.dev/docs/license/pricing.md)).

| Pacote | Faz | package.json |
|---|---|---|
| [transitions](https://www.remotion.dev/docs/transitions) | `<TransitionSeries>`; 21 transições no código (fade, slide, wipe, flip, iris, cube, cross-zoom, film-burn…) ([pasta](https://github.com/remotion-dev/remotion/tree/main/packages/transitions/src/presentations)) | Remotion License |
| [captions](https://www.remotion.dev/docs/captions/api) | `parseSrt`, `parseVtt`, `createTikTokStyleCaptions` | MIT |
| [install-whisper-cpp](https://www.remotion.dev/docs/install-whisper-cpp/) | Transcrição local com `tokenLevelTimestamps` | MIT |
| lottie / rive | Lottie e Rive no vídeo | Remotion License |
| three | Cenas Three.js | MIT |
| [shapes](https://www.remotion.dev/docs/shapes) | Formas SVG: arrow, circle, heart, pie, star, triangle… | MIT |
| [animation-utils](https://www.remotion.dev/docs/animation-utils/) | `makeTransform`, `interpolateStyles` | MIT |
| [layout-utils](https://www.remotion.dev/docs/layout-utils) | `measureText`, `fitText`, `fillTextBox` | MIT |
| [media-parser](https://www.remotion.dev/docs/media-parser/) | Lê metadados. Em retirada: "moving to Mediabunny" | Remotion License |
| webcodecs | Situação [confirmar] | Remotion License |
| [Templates](https://www.remotion.dev/templates) | 20 grátis (TikTok, Audiogram, Render Server, Prompt to Video…) e 3 pagos | — |

#### 3. Animação

| Nome | Licença | Último release | Link |
|---|---|---|---|
| lottie-web | MIT | 5.13.0 (21/05/2025) | [GitHub](https://github.com/airbnb/lottie-web) |
| Rive (rive-wasm) | MIT | 2.57.0 (02/12/2026) | [GitHub](https://github.com/rive-app/rive-wasm) |
| GSAP | "Standard No Charge": uso comercial grátis, **mas não é open source**. Proíbe "tools that allow users to build visual animations without code" que concorram com o Webflow | 3.15.1 (30/11/2026) | [licença](https://gsap.com/standard-license) |
| anime.js | MIT | v5.0.0 (01/12/2026) | [GitHub](https://github.com/juliangarnier/anime) |
| three.js | MIT | r187 (30/10/2026) | [GitHub](https://github.com/mrdoob/three.js) |

#### 4. Corte e enquadramento 9:16

| Nome | Faz | Licença | Roda em | Último release | Link |
|---|---|---|---|---|---|
| PySceneDetect | Acha cortes (content, adaptive, threshold) e divide o vídeo | BSD-3 | Python/CLI, CPU | v0.7.3 (08/11/2026) | [GitHub](https://github.com/Breakthrough/PySceneDetect) |
| ffmpeg `scdet` | "Detect video scene change" | LGPL | ffmpeg completo (**não** o do Remotion) | — | [docs](https://ffmpeg.org/ffmpeg-filters.html) |
| smartcrop.js / -sharp | Recorte de imagem pelo conteúdo | MIT | Navegador / Node (sharp) | 2.0.5 (2021) / 2.0.8 (09/2023): **parado** | [GitHub](https://github.com/jwagner/smartcrop.js) |
| MediaPipe Tasks | Detecção de rosto e objeto | Apache-2.0; pesos [confirmar] | Python, Web (WASM), mobile; Node [confirmar] | v1.2.3 (11/11/2026) | [GitHub](https://github.com/google-ai-edge/mediapipe) |
| AutoFlip | Auto-reframe | — | — | "Support ended" (01/03/2023) | [guia](https://developers.google.com/edge/mediapipe/solutions/guide) |

#### 5. Ritmo e som

| Nome | Faz | Licença | Roda em | Último release | Link |
|---|---|---|---|---|---|
| web-audio-beat-detector | BPM e posição da 1ª batida (`guess()`) | MIT | Web Audio API; Node via node-web-audio-api (BSD-3) [confirmar] | 8.2.39 (26/08/2026) | [GitHub](https://github.com/chrisguttandin/web-audio-beat-detector) |
| music-tempo | BPM | MIT | JS | 2020: **parado** | [GitHub](https://github.com/killercrush/music-tempo) |
| `loudnorm` | EBU R128 | LGPL | **Já no ffmpeg do Remotion** | — | [docs](https://ffmpeg.org/ffmpeg-filters.html) |
| `afftdn` / `arnndn` | Redução de ruído (FFT / RNN, com modelo obrigatório) | LGPL; modelos do arnndn sem licença | ffmpeg completo | — | idem |
| rnnoise | Biblioteca C de redução de ruído | BSD-3; modelo [confirmar] | C | v0.2 (15/04/2024) | [GitHub](https://github.com/xiph/rnnoise) |

#### 6. Estabilização e melhoria

Arquivo que não está na lista GPL do FFmpeg = LGPL 2.1+ ([LICENSE.md](https://github.com/FFmpeg/FFmpeg/blob/master/LICENSE.md)).

| Filtro | Faz | Licença |
|---|---|---|
| `deshake` | Tira tremor de câmera na mão | LGPL |
| `vidstab*` | Estabilização em 2 passadas (`--enable-libvidstab`) | O FFmpeg ainda trata como GPL v2. A [vid.stab](https://github.com/georgmartius/vid.stab) virou LGPL-2.1+ só **depois** da v1.1.2 (29/07/2026) |
| `hqdn3d` | Denoise 3D | **GPL** |
| `nlmeans` | Denoise Non-Local Means | LGPL; custo em CPU [confirmar] |
| `lut3d` | LUT 3D (cor da marca) | LGPL |

#### 7. Geração por IA (pesos abertos)

Nenhum vídeo publica tempo em CPU.

| Nome | Licença código / pesos | Hardware publicado | Link |
|---|---|---|---|
| Wan 2.1/2.2 | Apache-2.0 / Apache-2.0 | 5 s em 720p "under 9 minutes" em GPU de consumo; ≥24 GB de VRAM | [GitHub](https://github.com/Wan-Video/Wan2.2) |
| LTX-Video / LTX-2 | Apache-2.0 / própria: grátis abaixo de US$ 10 mi de receita/ano | CUDA/MPS | [licença](https://github.com/Lightricks/LTX-2/blob/main/LICENSE-2) |
| CogVideoX | Apache-2.0 / 2B Apache; 5B com registro e até 1 mi de visitas/mês | GPU | [licença](https://huggingface.co/THUDM/CogVideoX-5b/blob/main/LICENSE) |
| Mochi 1 | Apache-2.0 / Apache-2.0 | GPU [confirmar] | [HF](https://huggingface.co/genmo/mochi-1-preview) |
| HunyuanVideo 1.5 | Tencent Community: exclui UE, Reino Unido e Coreia do Sul | GPU | [licença](https://github.com/Tencent-Hunyuan/HunyuanVideo-1.5/blob/master/LICENSE) |
| Stable Audio Open Small | MIT / Stability Community: grátis abaixo de US$ 1 mi, com registro | Até 11 s de áudio, gerado em menos de 8 s numa CPU Arm de celular; sem vocal realista | [notícia](https://stability.ai/news/stability-ai-and-arm-release-stable-audio-open-small-enabling-real-world-deployment-for-on-device-audio-control) |
| ACE-Step 1.5 | MIT / MIT | Menos de 4 GB de VRAM; aceita CPU, sem medida | [HF](https://huggingface.co/ACE-Step/Ace-Step1.5) |

#### 8. Música com licença

| Fonte | Termos | API | Link |
|---|---|---|---|
| Pixabay Music | Grátis, sem atribuição; proibido distribuir a faixa sozinha ("Standalone") | A API só tem imagens e vídeos; "mass downloads are not allowed" | [licença](https://pixabay.com/service/license-summary/), [API](https://pixabay.com/api/docs/) |
| Incompetech | CC com crédito obrigatório, ou licença paga sem crédito | Download manual | [licenças](https://incompetech.com/music/royalty-free/licenses/) |
| YouTube Audio Library | Sem Content ID no YouTube; fora dele, "consult a qualified lawyer" | Não tem API | [ajuda](https://support.google.com/youtube/answer/3376882) |
| Free Music Archive | Licença diferente em cada faixa | API oficial não encontrada | [site](https://freemusicarchive.org) |

#### Fora, e por quê

| Nome | Por quê |
|---|---|
| etro | GPL-3.0, entra no código |
| essentia.js | AGPL-3.0 |
| aubio | GPL-3.0 |
| MusicGen (pesos) | CC-BY-NC-4.0 |
| Modelos do `arnndn` (richardpl, GregorR) | Repositório sem licença |
| HunyuanVideo | Território excluído; só roda em GPU |
| AutoFlip, fluent-ffmpeg | Sem suporte / arquivado |
| `hqdn3d`, libvidstab ≤1.1.2 | GPL. Só como executável separado, como o ffmpeg GPLv2+ do Remotion [confirmar com o jurídico] |

#### Recomendação para o Liame

1. **Instalar um ffmpeg completo e separado** (achado principal). Ele traz `scdet`, `deshake`, `nlmeans`, `afftdn` e `lut3d`, todos LGPL (F4–F6): corte de cena, estabilização, limpeza e cor da marca.
2. **Ligar transitions, captions, install-whisper-cpp e layout-utils** (F2). Já estão na licença do Remotion: 21 transições, legenda por token e texto que cabe na caixa.
3. **Mediabunny** (F1) para metadados e trechos. O Remotion está trocando o media-parser por ele.
4. **Para o 9:16:** smartcrop-sharp nas fotos e MediaPipe num worker Python nos vídeos (F4), medindo na VPS antes.
5. **Para cortar na batida:** web-audio-beat-detector (F5), depois de confirmar que roda em Node.
6. **HyperFrames** (F1): avaliar só se o custo do Automators pesar.
7. **IA generativa fica fora** (F7: nada roda em CPU com medida publicada). A música vem de uma biblioteca curada, baixada à mão (F8).

#### [confirmar]

- Tempo de render em CPU do Revideo e do HyperFrames.
- Codificação do Mediabunny em Node.
- Situação do @remotion/webcodecs.
- MediaPipe em Node e a licença dos pesos.
- Custo do `nlmeans` em CPU.
- Licença do modelo do rnnoise.
- Beat detector em Node.
- VRAM do Mochi.
- Preço da licença paga e versão CC da Incompetech.
- Termos do download do YouTube.
- API do FMA.
- Se as receitas do Liame caem na proibição do GSAP.
- Leitura jurídica do ffmpeg GPL como executável separado.
