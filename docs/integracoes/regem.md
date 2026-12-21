# Contrato Regem → Liame (vendas da loja)

> **Versão 1 · 29/09/2026**, com as emendas da leitura do código do Regem (plano da trilha C, 29/09/2026): venda `removido`, `faturado_em`, cupom e uso apagados como lápide, estorno só pela situação, `cardapio_url` e o grupo dos canais sem captura de clique. ADR-019 e `plano-a25.md` (C1a, C1b, C1c, C3a, C3b). O Regem é a **autoridade** do pedido, da receita e do custo (Metric Authority Matrix, `data-model.md` §4.1). Este contrato é o que o Regem implementa (rotas só da nuvem) e o que o conector do Liame (F4) consome. As convenções (autorização, cursor, versão, erros, idempotência) são as do [contrato de cupons](cupons.md) §1 e §2; os cupons seguem aquele contrato.

## 1. Autorização (C1a, C1b)

- **Token por loja:** opaco, com o prefixo `rgm_it_`, guardado no Regem só em hash (SHA-256).
  - Cada token tem uma loja, os escopos, quem autorizou, a data de criação, o último uso e a revogação.
  - **Nunca** reusar o token do `servidor_local` nem outra credencial (ERR-108 do Regem).
- **Filtro:** empresa **e** loja do token em toda consulta das rotas novas. O Regem roda com a RLS desligada (ADR-003 do Liame, §11 do plano).

| Escopo | Libera | Observação |
| --- | --- | --- |
| `pedidos.ler` | pedidos confirmados e cancelados, itens, canal, cupom usado e origem do clique | — |
| `clientes.telefone.ler` | id e telefone do cliente no pedido | sem este escopo, `cliente` vem `null`; o caminho B (conversa → pedido) precisa dele |
| `custos.ler` | custo por item | só se quem autorizou tem permissão financeira no Regem (presidente); sem ele, `custo_centavos` vem `null` |
| `clientes.anonimizacao.ler` | avisos de cliente anonimizado | para o Liame apagar o cliente pseudonimizado |
| `cupons.ler`, `cupons.uso.ler`, `cupons.criar` | contrato de cupons | — |
| `clientes.audiencias.ler` | o tamanho de cada público do perfil do cliente e quantos dele aceitaram ofertas (§2.6) | só os números, nenhum cliente; permissão sensível e opcional no clique do Liame, que nasce desligada |

- **Token do piloto (decisão do dono, 29/09/2026):** sai sem `clientes.telefone.ler` e sem `custos.ler`, só com os outros 5 escopos. O Liame já trata isso pelo contrato: `cliente` e `custo_centavos` vêm `null`, o caminho B (conversa → pedido) fica desligado, e os Resultados mostram "margem incompleta", sem veredito. Liberar os dois depois é emitir um token novo e revogar o antigo.
  - **Desde 01/10/2026, 04:03, o piloto usa o token da autorização pela loja** (o dono conectou pelo Liame): pedidos, custo, aviso de anonimização, cupons, usos e criar cupom, **sem `clientes.telefone.ler`**. O token da distribuição (que tinha os 7 escopos, diferente da decisão acima) foi revogado na troca.

- **Como o token nasce (produto, C1b):**
  1. No Liame, "Conectar Regem" abre `https://app.dmsregem.com/integracoes/autorizar?cliente=liame&state=…&code_challenge=…&code_challenge_method=S256&redirect_uri=https://api.agencialiame.com/v1/oauth/callback`.
  2. No Regem (no ar desde 01/10/2026, Regem #599), o presidente escolhe as lojas e o que libera. Só o presidente autoriza; sem sessão, ele entra e volta para a página.
     - **Vão sempre:** `pedidos.ler`, `clientes.anonimizacao.ler`, `cupons.ler` e `cupons.uso.ler`.
     - **Com chave, a decisão é dele:** `custos.ler` (nasce ligada; só para quem tem "Ver valores em R$" no Regem) e `cupons.criar` (nasce desligada).
     - **`clientes.telefone.ler` não sai por esta página** (decisão do dono, 01/10/2026): só pelo console da distribuição. Com o caminho B (RegemCast), será uma autorização nova.
     - Os escopos valem igual para todas as lojas marcadas na mesma autorização.
  3. O Regem volta com `code` (uso único, 10 minutos) e `state`. Se a pessoa cancela, volta com `error=access_denied` e `state`. Pedido com endereço de volta fora da lista, sem `state` ou sem PKCE S256 para na página do Regem e não redireciona.
  4. O worker do Liame troca o código por um token por loja, entre servidores, em `POST {base}/autorizacao/token`, com o corpo JSON `{ code, code_verifier, redirect_uri, client_id, client_secret }` (`client_id` = `liame`; o segredo é o da distribuição).
     - **Uma tentativa:** a primeira troca gasta o código, dando certo ou não. Só o segredo de cliente errado não gasta.
     - Erros em `application/problem+json`: **401** `cliente-invalido`; **400** `autorizacao-invalida` (código desconhecido, vencido, já usado, endereço de volta diferente, PKCE que não confere, quem autorizou deixou de ser presidente, loja apagada).
  5. A resposta traz `{ "lojas": [{ "loja_id", "loja_nome", "empresa_nome", "fuso", "moeda", "escopos", "cardapio_url", "token" }] }`. O token de cada loja aparece só aqui.
  6. **Loja que já tinha token do Liame** (o piloto, ou uma autorização anterior): o Regem revoga o antigo na mesma transação em que o novo nasce. No Liame, ligar a loja pela autorização nova passa a MESMA conta para a credencial nova (a loja do Liame e o histórico ficam), e a autorização antiga que ficar sem loja nenhuma é encerrada na mesma operação.
  7. No Regem, o presidente vê e revoga em **Configurações → Aplicativos conectados**, por loja ou todas.
- **No piloto:** a distribuição emite o token no console do Regem e o grava direto no cofre do Liame, sem passar pelo usuário.
- **Revogação:**
  - `POST {base}/autorizacao/revogar` (com o próprio token) revoga no Regem — o Liame chama ao revogar a autorização inteira e, desde a P2 parte 2, ao revogar **uma loja** na tela de Contas (só o token dela);
  - token revogado no Regem devolve **401**, e o Liame marca a conta como `desconectada`.

### 1.1 A credencial do Hub DMS (F3, parte B; 21/10/2026)

O Regem aceita, ao lado do `rgm_it_` e com a mesma loja, os mesmos escopos e as mesmas rotas, o **token do DMS ID** do aplicativo do Liame (`Authorization: Bearer <token>`, recurso `https://api.dmsregem.com/api/v1/integracao`) com o **segredo da ligação** da loja no cabeçalho `DMS-Ligacao` (Regem #690, desligada até a distribuição ligar `DMS_ID_LIGADO`). Valem as permissões que a loja deu E o token tem.

- **A troca automática:** `POST {base}/dms-id/ligacao` com o token do DMS ID e `{ "token_integracao": "rgm_it_…" }` → `{ ligacao, prefixo, loja_id, permissoes, segredo_em }`. A ligação tem o **mesmo id** do token: limite, idempotência e aviso seguem o mesmo id, e revogar o token (por qualquer caminho) derruba a ligação. Repetir a troca **gira o segredo** (o anterior para de valer): no Liame, só a rotina da comparação troca, e guarda no cofre (`connected_account.ligacao_secret_id`) com o resumo do `rgm_it_` de onde veio. Com a via desligada no Regem, a troca responde 404.
- **As recusas** vêm em `application/problem+json`, com o tipo no fim do `type` (`https://api.dmsregem.com/problemas/<tipo>`) e `WWW-Authenticate` em todo 401: `token-invalido` (o `rgm_it_` que não vale, **ou**, pela via nova, o token do DMS ID), `ligacao-invalida` (a mesma para todo motivo: ausente, revogada, girada, de outro aplicativo, do token revogado, do aplicativo fora da lista da distribuição), `escopo-insuficiente` (403; o token sem nenhuma permissão do Regem recebe as 15 de uma vez), `integracao-parada` (503, com `Retry-After`).
- **Quem recusa, no Liame** (`connectors/regem/acesso-da-loja.ts`, ERR-149): pelo `rgm_it_`, todo 401 é da loja (`desconectada`). Pela ligação, o `rgm_it_` fica de reserva: a recusa do acesso ou da permissão repete a chamada pelo token, e é a recusa dele que decide; a ligação recusada (`ligacao-invalida`) sai do cofre, se ainda for a que a chamada usou. Sem reserva (a loja só com a ligação, §1.2), só `ligacao-invalida` é da loja; o `token-invalido` e o DMS ID que recusa o aplicativo são do aplicativo.
- **Quando o Liame lê por ela:** só com `REGEM_PELA_LIGACAO` (desligada; liga depois do critério da comparação, decisão F3-6: 7 dias seguidos sem diferença e 30 leituras ou mais de cada rota) e com a ligação do `rgm_it_` de agora no cofre. A descoberta das lojas, o registro pela distribuição e a revogação da loja que tem `rgm_it_` seguem por ele. O cupom de campanha também vai pela ligação (decisão F3-5), com o token que pede `cupons.criar`.

### 1.2 A loja só com a ligação (F3, parte C; 21/10/2026)

A autorização por clique do Regem (Regem #706 e #708, desligada até a distribuição ligar `AUTORIZACAO_POR_CLIQUE`; base de conhecimento §11) entrega **uma ligação por loja e nenhum `rgm_it_`**: na troca, o Regem descarta o segredo do token da loja e revoga, na mesma transação, o acesso que a loja tinha com o Liame (o `rgm_it_`, a ligação da troca automática, um clique anterior). No Liame, a credencial é `regem_ligacao` (`connections/oauth.ts`: `{ lojas: [{ loja_id, ligacao, prefixo, escopos }] }`), a credencial principal da conexão (`credential_secret_id`), como a do clique do RegemCast. Quem a cria é a conexão por clique do Regem no Liame (§1.3, com a flag `regem_por_clique`, desligada para todos).

- **A leitura** vai sempre pela ligação, sem depender de `REGEM_PELA_LIGACAO` (não há `rgm_it_` de onde trocar nem para onde voltar), e **sem reserva**: só `ligacao-invalida` desconecta a loja; o `token-invalido` (o token do DMS ID recusado mesmo depois de pedir outro) e o DMS ID que recusa o aplicativo são falha passageira, sem "conecte de novo" (ERR-149).
- **A descoberta** (`descobrirLojasPelaLigacao`): cada ligação diz a loja dela pela `GET {base}/loja`, com o token do DMS ID que pede as permissões do aplicativo inteiro (as de escrita incluem as de leitura). A `/loja` pela ligação devolve as que valem na chamada, e assim elas são as que o presidente liberou (o "pode criar cupom" da loja sai delas). A ligação recusada fica de fora; com todas recusadas, a conexão precisa ser refeita.
- **O aviso** é registrado pela ligação (`aviso.via = 'ligacao'`), e **o cupom** vai por ela, com o token que pede `cupons.criar` (F3-5).
- **Desligar uma loja e revogar a conexão** revogam no Regem pela ligação: `POST {base}/autorizacao/revogar` com o token do DMS ID e o `DMS-Ligacao` (o Regem revoga a linha da ligação, que é a do acesso da loja). Pela ligação, só `ligacao-invalida` conta como "já revogada"; o `token-invalido` sobe, o token do DMS ID é pedido de novo uma vez, e a falha que sobrar fica no log (a ligação já saiu do cofre do Liame; o dono revoga em "Aplicativos conectados" do Regem).
- **A comparação** (F3-6) deixa a loja fora (não há `rgm_it_` para comparar), com o motivo, e a vê de novo no dia seguinte.

### 1.3 Conectar o Regem por clique (F3, parte C; 21/10/2026)

Para a empresa com a flag `regem_por_clique` (desligada para todos; quem liga é a distribuição, depois da comparação F3-6, decisão C-4) e com o aplicativo do Liame no DMS ID, "Conectar o Regem" vai pela autorização por clique, no contrato da B1 do RegemCast (base de conhecimento §11). Sem a flag, segue a autorização de 01/10 (C1b, §1), que volta ao mesmo endereço.

1. **O pedido empurrado (RFC 9126):** `POST /v1/connections` (fora da transação da requisição): o banco numa transação curta, o pedido ao Regem depois, sem transação aberta, e a conexão com o evento de auditoria noutra transação curta. O Liame chama `POST {base}/autorizacao/pedido` com o token do DMS ID (as 7 permissões do aplicativo) e `response_type=code`, `client_id` (o aplicativo do Liame no DMS ID), `redirect_uri` (`https://api.agencialiame.com/v1/oauth/callback`), `scope` (as 7: as 4 necessárias e, como opcionais que nascem desligadas na página, `custos.ler`, `clientes.telefone.ler` e `cupons.criar`), `state`, `code_challenge` S256 e a conta que pede (`conta_nome` = a empresa, `conta_cnpj` quando cadastrado, `conta_email` = quem conecta, `conta_marca`). O Regem fora do ar dá 502 `plataforma-indisponivel`; o pedido recusado, 503.
2. **A página:** `{REGEM_AUTH_URL}/integracoes/autorizar?client_id=…&request_uri=…`, só o aplicativo e o número do pedido. A conexão guarda `authorization_flow = 'clique'` (migration 0077), e é por ele que a volta, a troca e os textos da tela seguem o clique.
3. **A volta:** `/v1/oauth/callback` com `code`, `state` e `iss`. O `iss` tem de ser a origem do `REGEM_API_URL` (RFC 9207): outro, ou nenhum, deixa a conexão em erro (`emissor_invalido`) antes da troca. A volta da C1b, sem `iss`, segue como sempre.
4. **A troca (worker):** `POST {base}/autorizacao/token` com o token do DMS ID e `grant_type=authorization_code`, `code`, `code_verifier`, `redirect_uri`, `client_id` → uma ligação por loja. O Liame guarda a credencial `regem_ligacao` (§1.2) no cofre (propósito `oauth_regem`) e descobre as lojas pela `/loja` de cada ligação. Uma tentativa só: o código vale uma vez.
5. **Ligar as lojas:** como sempre. A loja que estava ligada por outra autorização passa para esta (no Regem, o acesso antigo dela foi revogado na troca), e a ligação da troca automática do `rgm_it_` de antes (`ligacao_secret_id`) sai do cofre.

**Da distribuição, antes de ligar a flag:** no Regem, `AUTORIZACAO_POR_CLIQUE=true` com a razão social e o CNPJ da DMS, o endereço de volta do Liame em `INTEGRACAO_LIAME_REDIRECT_URIS` e o aplicativo do Liame em `DMS_ID_APLICATIVOS` (Regem, `docs/integracao-dms-id.md` §9); no Liame, as três do DMS ID também no `liame-api` (`configuracao.md`).

## 2. Rotas (C1c)

Endereço base: `https://api.dmsregem.com/api/v1/integracao`. Rotas **só da nuvem** (`@CloudOnly()`).

### 2.1 `GET {base}/loja` · qualquer escopo

Quem é a loja do token: `{ "loja_id", "loja_nome", "empresa_nome", "fuso", "moeda", "escopos": [...], "cardapio_url" }`.

- O Liame usa na conexão: nome da loja, fuso e escopos concedidos.
- Depois, relê a rota **uma vez por dia por loja**, na reconciliação, e atualiza o `cardapio_url` quando ele muda (30/09/2026). Campo ausente mantém o endereço gravado; `null` tira o cardápio da loja.
- `cardapio_url` é o endereço público do cardápio online da loja (ou `null` sem cardápio). O construtor de links do Liame (F5) só aceita destino dentro dele (V33).

### 2.2 `GET {base}/pedidos` · `pedidos.ler`

- **Parâmetros:**
  - `cursor`, `limite`;
  - `confirmados_desde` (instante; só na carga inicial de 90 dias, D-A2.5-5).
- **O que entra:**
  - todo pedido **confirmado** da loja, de qualquer origem (cardápio online, WhatsApp, balcão, mesa, totem, marketplaces), e o **cancelado** depois de confirmado;
  - pedido que nunca foi confirmado não entra;
  - a mesma venda aparece uma vez só: a do pedido externo pelo id do pedido; a de balcão, mesa ou totem direto pela comanda sem pedido. É a regra do faturamento do Painel (`comandaEhDeCanal`).
  - A comanda sem pedido só sai depois de 10 minutos sem mudança. Se ela for publicada e depois virar parte de um pedido, sai de novo com **`situacao: "removido"`**: o Liame a tira das contas (não é cancelamento).

```json
{
  "itens": [
    {
      "id": "0b4f…",
      "versao": 17,
      "atualizado_em": "2026-09-26T23:00:01.412Z",
      "canal": "cardapio",
      "grupo_canal": "cardapio",
      "situacao": "confirmado",
      "moeda": "BRL",
      "fuso": "America/Sao_Paulo",
      "receita_centavos": 5990,
      "desconto_loja_centavos": 500,
      "estornado_centavos": 0,
      "cupom": "COMBOSEXTA",
      "cliente": { "id": "5c1e…", "telefone": "+5521999998888", "novo": true },
      "criado_em": "2026-09-26T22:58:00Z",
      "confirmado_em": "2026-09-26T23:00:00Z",
      "faturado_em": "2026-09-26T22:58:00Z",
      "cancelado_em": null,
      "itens": [
        { "id": "it-1", "produto_id": "p-9", "nome": "Burger da casa", "quantidade": "2", "receita_centavos": 4000, "custo_centavos": 1600 },
        { "id": "it-2", "produto_id": "p-3", "nome": "Refrigerante lata", "quantidade": "1", "receita_centavos": 990, "custo_centavos": null }
      ],
      "origem": {
        "capturado_em": "2026-09-24T20:41:07Z",
        "lk": "Qx7Lm2Pa",
        "utm_source": "meta", "utm_medium": "paid", "utm_campaign": "Combo sexta", "utm_content": null, "utm_term": null,
        "campaign_id": "120215566778899", "adset_id": "120215566770000", "adgroup_id": null, "ad_id": "120215566771111",
        "gclid": null, "gbraid": null, "wbraid": null, "fbclid": "IwAR0…"
      }
    }
  ],
  "proximo_cursor": "…",
  "tem_mais": true
}
```

- **`receita_centavos`:** a **definição única de faturamento do Regem** (`common/faturamento.ts`).
  - Entra: produto, taxa de entrega quando é da loja, taxas de serviço.
  - Não entra: gorjeta.
  - Reduz: só o desconto bancado pela loja.
  - O Liame não recalcula (D-A2.5-6). A soma dos pedidos confirmados de um dia, pelo `faturado_em` no fuso da loja, tem de bater ao centavo com o **"Faturamento" do Painel** da loja (critério A2.5-2). O "Relatório de vendas" do Regem soma de outro jeito e não é a referência.
- **`faturado_em`:** o instante que o Painel usa para pôr a venda no dia (pedido: a criação; comanda: o fechamento). O Liame agrupa a receita por ele. A janela da atribuição continua contando até `confirmado_em`.
- **`desconto_loja_centavos`:** informativo, já descontado da receita.
- **`cupom`:** o código do cupom usado. É o do Regem (cardápio, balcão) ou, no pedido de plataforma de pedidos integrada (Anota AI, CardápioWeb), o código que ela manda no desconto (Regem #594, 30/09/2026). Pedido de marketplace nunca traz cupom. O Liame grava em maiúsculas e compara sem diferenciar maiúsculas e minúsculas (F6).
- **`estornado_centavos`:** na v1 é sempre 0. O Regem não tem estorno parcial: cancelar desfaz a venda inteira, e isso chega pela `situacao`.
- **`situacao`:** `confirmado`, `cancelado` (depois de confirmado) ou `removido` (venda que deixou de existir sozinha, acima).
- **`grupo_canal`** (o Regem mapeia o `canal` dele):

  | Grupo | Canais do Regem |
  | --- | --- |
  | `cardapio` | `cardapio` (o único com captura do clique, C3a) |
  | `whatsapp` | pedido do bot de WhatsApp, quando houver marcador próprio. Hoje o bot manda o link do cardápio, e o pedido entra como `cardapio` |
  | `presencial` | comanda de `balcao`, `mesa` e `totem`; pedido do `totem` e do GoGeM |
  | `marketplace` | `ifood`, `99food`, `keeta`, `open_delivery`, `rappi`, `ubereats` |
  | `outro` | `anotaai`, `cardapio_web`, `delivery_direto`, `manual` e o que aparecer (sem captura de clique: só cupom atribui) |

- **Marketplace:** `cliente` **sempre `null`**, mesmo que o Regem saiba quem é (decisão de 09/09/2026, D-A2.5-11).
- **`cliente`:**
  - vem só com `clientes.telefone.ler`; `telefone` em E.164 ou `null`;
  - o Liame transforma o telefone em índice cego na chegada e **não o guarda** (ADR-019 item 8);
  - `novo`: primeiro pedido do cliente na loja, ou `null` se o Regem não souber.
- **`itens[].custo_centavos`:** custo efetivo da ficha técnica × quantidade. `null` quando não há ficha ou o token não tem `custos.ler`: margem desconhecida ≠ zero.
- **`origem` (C3a):**
  - é o clique captado pelo cardápio online no **primeiro acesso** da sessão e guardado até o checkout;
  - fica numa tabela própria só da nuvem (`pedido_origem`), sem coluna nova no `pedido_externo`;
  - é `null` quando não houve captura;
  - os valores vão **como vieram na URL** (o Liame valida o formato).
- **`versao`:** cresce a cada mudança do pedido que altere algum campo acima: confirmação, cancelamento, item, cupom, cliente, origem.
- **`atualizado_em`:** vem de uma tabela de versões só da nuvem, carimbada depois que a venda foi gravada de vez, e não do `updated_at` do pedido, que chega com a hora da máquina da loja. É o que mantém o cursor sem buracos.
- **Custo:** o do momento da leitura (o mesmo da Curva ABC). Mudar o custo depois não gera versão nova: para o Liame, vale o custo da primeira leitura da venda.

### 2.3 `GET {base}/clientes/anonimizados` · `clientes.anonimizacao.ler`

Parâmetros: `cursor`, `limite`. Devolve `{ "itens": [{ "id": "<cliente_id>", "anonimizado_em": "…", "versao": 1, "atualizado_em": "…" }], … }`. O Liame apaga o cliente pseudonimizado ligado a esse id **em até 1 dia** (critério A2.5-7; Contrato de dados 7.2).

### 2.4 Cupons

Pelo [contrato de cupons](cupons.md), no mesmo endereço base (`{base}/cupons`, `{base}/cupons/usos`).

### 2.5 `GET {base}/pedidos/bairros` · `pedidos.ler` (plano da região, R3, parte 2; 12/11/2026)

Os pedidos de entrega da loja **somados por bairro**, para "Bairros para atacar e para defender" em Sua região (D-RG-8, D-RG-36 a D-RG-39). Rota nova do Regem, aditiva, sob o `pedidos.ler` que o Liame já tem: as frases do escopo ganharam "e as entregas somadas por bairro, sem dado do cliente" no console, na página de autorização e na tela. **Só para os produtos da DMS:** um aplicativo de parceiro recebe 403. O acesso da empresa inteira recebe 400, porque a rota é por loja. No Regem: PR #946, `afa33df9`, com o manifesto e o OpenAPI publicados (veredito aditiva, contrato 1.0.0).

- **Parâmetros:** `de` e `ate` (AAAA-MM-DD, no fuso da loja), até 92 dias contando os dois. A janela pode ir além de hoje: os dias futuros vêm vazios.
- **Erros:**
  - 400 `parametro-invalido`: sem `de`/`ate`, fora do formato, dia que não existe, `de` depois de `ate` ou mais de 92 dias;
  - 403 `escopo-insuficiente`: sem `pedidos.ler`, ou o pedido vem de um parceiro.
- **A régua é a de `GET /pedidos`:** os pedidos de entrega confirmados, o dia pela hora do pedido no fuso da loja e a receita líquida, sem a gorjeta. A soma usa as vendas já carimbadas, a mesma base de `/pedidos`.
- **Corpo:** `{ loja_id, de, ate, fuso, minimo: 5, bairros: [{ bairro, cidade, uf, pedidos, receita_micros }], outros: { bairros, pedidos, receita_micros }, sem_bairro: { pedidos, receita_micros }, retirada_e_balcao: { pedidos } }`.
  - O bairro com menos de `minimo` pedidos vai somado em `outros`, sem o nome.
  - Os bairros vêm por pedidos (do maior para o menor), depois pela receita e depois pelo nome.
  - Nunca vem cliente, telefone, rua, número nem CEP.
- **O agrupamento:**
  - é por bairro e cidade, sem distinguir maiúscula de minúscula; o nome que sai é a grafia mais frequente;
  - sem a cidade no pedido (o cardápio do Regem não grava), vale a do cardápio da loja;
  - a `uf` é a mais frequente do bairro;
  - um "bairro" que é distância (frete por raio, "~3.2 km") vai para `sem_bairro`.
- **A 99** só entra com `vendas.99food.ler`. O Liame não tem esse escopo, então a 99 nunca entra: nem nos bairros, nem em outros, nem em sem bairro, nem em retirada.
- **No Liame:**
  - **A leitura** é feita pela rotina das vendas, como extra (`conferirBairros`):
    - uma vez por dia por loja; depois de uma falha, 6 horas;
    - só com a função `regiao` ligada na marca;
    - as 4 semanas completas até ontem;
    - a resposta de outra loja não entra.
  - **A gravação** guarda só as somas, na tabela `region_order_district`. A leitura substitui a anterior, e a conta desligada leva junto o que foi lido.
  - **No retrato,** os bairros do município da loja são casados com o Censo pelo nome, e os bairros da área de entrega sem o mínimo entram como "menos de 5". A conta de atacar e defender está em `regiao/bairros.ts`.

### 2.6 `GET {base}/clientes/audiencias` · `clientes.audiencias.ler`

No ar desde 21/11/2026 (Regem #1232, migração 483; F9 parte 1 do plano do perfil do cliente do Regem, §11 "Liame"). Para o Liame planejar campanha e anúncio pelo tamanho do público, sem saber quem são os clientes.

- **Sem parâmetros**, sem cursor: a resposta é um retrato lido na hora (uma consulta, ~0,3 s na loja piloto).
- **A permissão:** só da classe DMS (fora do teto do parceiro), **sensível** no manifesto, **opcional** no clique do Liame e nascendo desligada; o presidente da loja liga. Sem ela, **403** `escopo-insuficiente`. Ela sozinha não abre nenhuma outra rota.

```json
{
  "perfil_ligado": true,
  "calculado_em": "2026-11-21T09:00:00.000Z",
  "minimo": 5,
  "clientes_com_perfil": 1840,
  "aceitaram_ofertas": 212,
  "publicos": [
    { "chave": "campeoes", "rotulo": "Campeões", "grupo": "segmento", "clientes": 312, "aceitaram_ofertas": 41 },
    { "chave": "dinheiro", "rotulo": "Pedem no dinheiro no bolso", "grupo": "evento", "clientes": 88, "aceitaram_ofertas": null }
  ]
}
```

- **`publicos`:** sempre os mesmos 12, na mesma ordem (os da campanha do Regem e de Delivery › Clientes):
  - `grupo = segmento` (pela recência, frequência e valor): `campeoes`, `leais`, `recentes`, `atencao`, `em_risco`, `inativos`;
  - `grupo = ritmo`: `atrasado` (passou do próprio ritmo de pedir);
  - `grupo = evento` (o que move o cliente): `dinheiro` (o dinheiro no bolso), `feriado`, `comemorativa`, `loja` (os eventos da loja);
  - `grupo = interesse`: `olhou` (olhou um produto e não pediu).
  - A `chave` é estável (o Liame guarda por ela); o `rotulo` é o nome em pt-BR que a loja vê no Regem e pode mudar.
- **`clientes`:** quantos clientes estão no público. **`aceitaram_ofertas`:** quantos deles receberiam hoje uma campanha montada com o perfil — aceitaram ofertas **clicando** (no cardápio ou no WhatsApp), não pediram para sair e têm telefone.
- **`null` = de 1 a 4** (abaixo do `minimo`): não se informa, para ninguém ser reconhecido num público pequeno. **`0` = nenhum.** O Liame mostra "menos de 5", nunca zero, e não tenta deduzir o número por diferença.
- **Quem conta:** só o cliente **direto** da loja que tem perfil. Ficam de fora, sem regra a mais: quem só pediu por aplicativo de entrega (iFood, 99 — contrato do iFood cl. 16.3.3), quem pediu para não ser analisado e quem foi esquecido. Nada vem das conversas do WhatsApp.
- **Qual loja:** a do token. Na empresa de várias lojas, conta o cliente que tem a loja do token como a principal dele.
- **`perfil_ligado: false`:** o módulo "Perfil do cliente" está desligado na empresa; `publicos` vem vazio e os números `null`. Não é erro: o Liame mostra "a loja não usa o perfil do cliente".
- **`calculado_em`:** quando o Regem calculou o perfil pela última vez (recalcula toda manhã). `null` = nunca. Ler mais de uma vez por dia não traz nada novo.
- **Ficam para depois (no plano do Regem):** o perfil de cada cliente sem nome (`clientes.perfil.ler` — precisa de um pseudônimo com segredo da distribuição, porque o Liame já lê o id do cliente com o telefone), a lista para anúncio (`clientes.audiencias.exportar`, decisão jurídica antes) e o aviso "evento chegando".

### 2.7 `POST {base}/marketing/resumo` · `marketing.resumo.enviar` (plano de conteúdo, PC10; Regem PC11a, migration 541 de lá)

A primeira escrita do Liame no Regem que não é cupom: o resumo do marketing da loja, que o Regem guarda (`marketing_resumo`, só nuvem) para o Mister ler (D-PC-12: o Mister nunca chama o Liame no meio da conversa). O formato é o do Regem (`dto/marketing-resumo-integracao.dto.ts`, `marketing-resumo.regras.ts`, `docs/openapi.json` de lá); o Liame guarda a cópia do formato 1 em `connectors/regem/resumo-marketing.ts` e confere o corpo por ela antes de mandar.

- **A permissão:** `marketing.resumo.enviar`, opcional e desligada na página do clique (D-PC-40), num grupo próprio, "O que o Liame envia ao seu Regem" (D-PC-41); com a ligação que já existe, o "pede mais" mostra só ela e "Liberar o resumo". **Só pela ligação** (o console não a emite no `rgm_it_`): o Liame manda com o token do DMS ID que pede só ela e o segredo da ligação no `DMS-Ligacao`; valem as permissões da loja E as do token. O DMS ID precisa liberar a permissão para o aplicativo do Liame (da distribuição).
- **O corpo** (`formato: 1`): `tipo` `semana` (a referência é `periodo.de`, a segunda; 7 dias), `dia` (a referência é `periodo.ate`; de 1 a 7 dias) ou `aviso` (a referência é a chave `[a-z0-9][a-z0-9._:-]{0,79}`, a mesma para abrir e fechar; sem período e sem blocos); `gerado_em` ISO com fuso (até 5 minutos à frente do relógio do Regem); `blocos` `plano` (A), `desempenho` (B), `vendas` (C), `campanhas` (D), `objetivo` (E), `material` (F), `agenda` (G), `sugestoes` (H) e `avisos` (I), ao menos um; `aviso {tipo: conta_desconectada|publicacao_falhou|aprovacao_vencendo|plano_acabando, situacao: aberto|fechado, desde, ate, prazo, conta, formato, tentativas, quantidade, link}`. Contagens inteiras; dinheiro em `_centavos`; números com até 4 casas. **O campo fora do formato é recusado** (422 `formato-invalido`), em qualquer nível. O texto livre (o nome do produto, da campanha e da data; a sugestão e o porquê) é curto e sem quebra de linha, endereço da internet, e-mail, @ de perfil, 10 dígitos seguidos (telefone, CPF, CNPJ) ou chave de acesso. Os links só do endereço do Liame (`https`, a origem da lista `INTEGRACAO_LIAME_LINKS` do Regem; padrão `https://app.agencialiame.com`). Até 64 KB (413 `corpo-grande`).
- **As respostas:** 200 `{ id, tipo, referencia, gerado_em, recebido_em, situacao }`, com `situacao` `gravado` (este envio é o que vale; a repetição igual devolve a mesma resposta, com `Idempotent-Replayed: true`) ou `ignorado` (o Regem já tem um mais novo pela hora de geração); 403 `permissao-retirada` (a loja não liberou ou tirou: pare de mandar); 409 `resumo-em-conflito` (a mesma hora de geração com outro conteúdo); 413; 422 `formato-invalido` ou `formato-nao-suportado`. O Regem guarda 13 meses e apaga 30 dias depois de a loja perder a permissão (D-PC-49).
- **No Liame** (`worker/resumo-mister.service.ts`, migration 0188, a função `resumo_mister`): o resumo da semana na segunda às 07:00 no fuso da loja, a atualização do dia e os avisos na hora, numa fila durável com o corpo congelado (a repetição manda o mesmo corpo com a mesma `gerado_em`); "enviado" só com o 200 conferido; o 403 para a loja até a credencial mudar ou um dia depois, sem alarde; o 409, o 413 e o 422 ficam `recusado`, com a frase do Regem (defeito do Liame); o 404 (a rota ainda não no ar) espera 6 horas; o resto é falha passageira, com espera crescente. O que vai em cada bloco e o que fica de fora: `plano-conteudo.md` §17 e `andamento.md`.
- **O plano acabando (AG0, B4 e B5; 16/12/2026, sem mudar o formato):** o `prazo` é o instante em que o plano acaba (a meia-noite que abre o dia seguinte ao último, no fuso da loja); quando o aviso começa é o Liame quem decide (`DIAS_DO_AVISO_DO_FIM`, `conteudo/fim-do-plano.ts`, o único lugar do número), e o Regem escreve o último dia (12 horas antes do prazo, no fuso da loja) e só manda a mensagem a partir das 9h da loja. O aviso fecha quando alguém pede o próximo plano (e quando o plano acaba: o Regem, com o prazo vencido, fecha sem mensagem); se esse pedido é recusado, cancelado ou falha, o aviso volta como caso NOVO, com a referência do episódio seguinte (`plano-acabando:<plano>:1`, `:2`…, `referenciaDoAviso` em `conteudo/resumo-mister.ts`), porque o Regem não reabre a referência que já fechou; uma vez por volta, nunca a cada leitura. Os outros avisos seguem com a própria chave.

### 2.8 `{base}/marketing/pedidos-de-plano` · `marketing.plano.atender` (P55; migration 603 de lá, 0210 daqui)

O pedido do próximo plano que um presidente faz ao Mister (D-PC-97 a D-PC-102). O Regem guarda o pedido e avisa (3.2); o Liame busca, cria o plano e responde. Nada da conversa vem: só os campos e o nome de quem pediu.

- **A permissão:** `marketing.plano.atender`, opcional e desligada na página do clique, como a do resumo ("Buscar os pedidos de plano que você faz ao Mister"). **Só pela ligação** (o `rgm_it_` não a tem): o Liame chama com o token do DMS ID que pede só ela e o segredo da ligação no `DMS-Ligacao`. O DMS ID precisa liberar a permissão para o aplicativo do Liame (da distribuição). Sem ela na loja: 403 `permissao-retirada`.
- **`GET {base}/marketing/pedidos-de-plano`** → `{ pedidos: [...] }`: os pedidos abertos da loja no prazo (`aguardando` ou `buscado`), até 20, com os mesmos campos da busca. Não marca nada.
- **`GET {base}/marketing/pedidos-de-plano/{id}`** → o pedido inteiro: `id`, `loja_id`, `situacao` (`aguardando`, `buscado`, `pronto`, `nao_deu`, `ja_havia` ou `vencido`), `periodo {inicio, fim}`, `formatos [{formato: foto|carrossel|reels|stories|video, quantidade}]`, `objetivo`, `produto_destaque` (nulo sem ele), `pedido_por {nome}`, `pedido_em`, `vence_em` (D-PC-100: 1 hora para buscar; a primeira busca dá mais 1 hora para responder, e o Liame guarda o prazo que ela devolve) e `buscado_em`. 404 `pedido-nao-encontrado`; 410 `pedido-vencido`.
- **`POST {base}/marketing/pedidos-de-plano/{id}/resposta`** (até 8 KB): `situacao` `pronto` com `plano {inicio, fim, postagens, custo_usd, fotos_faltando, decidir_ate, link}`; `nao_deu` com `motivo` (`montagem_falhou`, `limite_do_mes`, `limite_de_custo`, `formato_desligado`, `conta_desconectada`, `funcao_desligada` ou `outro`: a frase que a pessoa lê é do Regem); ou `ja_havia` com `plano`, `quem_pediu` (o primeiro nome) e `pedido_em`. A mesma resposta de novo devolve a primeira, com `Idempotent-Replayed: true`. 409 `resposta-em-conflito` (já valeu outra) ou `pedido-vencido`; 413 `corpo-grande`; 422 `formato-invalido`. O link só na origem do app do Liame, em `https`.
- **No Liame** (`connectors/regem/pedido-de-plano.ts`, `worker/pedidos-pelo-mister.service.ts`, migration 0210; as funções `resumo_mister` e `plano_conteudo`): a vez de cada loja (na hora do aviso e, de reserva, a cada 10 minutos), um pedido por id do Regem, o plano pelo mesmo serviço da tela e a resposta congelada numa fila que repete em 1, 2, 5 e 10 minutos até o prazo do pedido. O 403 para a leitura da loja até a credencial mudar, um aviso chegar ou um dia depois; a resposta que esperava volta para a fila se a permissão volta no prazo. O 409, o 410, o 413 e o 422 encerram; o 404 da lista (a rota ainda não no ar) espera 6 horas. Loja com a permissão e a marca desligada: o Liame responde `funcao_desligada`, em vez de deixar a pessoa esperar uma hora.
- **O que não vai à IA:** o `objetivo` só vale se for um dos do Liame; o `produto_destaque`, só se existir no ranking da marca (entra o nome do Liame, nunca o que veio); o nome de quem pediu só se guarda e se mostra.

## 3. Eventos (C3b)

No ar no Regem desde 01/10/2026 (PR #603, migration 304). O aviso é **só gatilho de frescor**: o Liame lê pela rota com cursor em seguida. Aviso perdido, repetido ou fora de ordem não muda o resultado; sem avisos, a leitura com cursor a cada 15 minutos e a reconciliação diária bastam (D-A2.5-5).

### 3.1 Registro · qualquer escopo

Quem registra é o Liame, com o token da loja (o usuário não configura nada):

- `PUT {base}/webhook` com `{ "url": "https://api.agencialiame.com/v1/inbox/regem/<connection_id>", "segredo": "whsec_…" }` → 200 com a situação (`url`, `registrado_em`, `pausado`, `motivo_pausa`, `ultimo_envio_em`, `ultimo_status_http`, `falhas_seguidas`, `entregues`). O segredo nunca volta. Repetir o registro religa o que estava pausado.
- `GET {base}/webhook` → a situação (404 se não há registro); `DELETE {base}/webhook` → 204.
- O endereço tem de estar **dentro da lista que a distribuição do Regem liberou** para o Liame (padrão: `https://api.agencialiame.com/v1/inbox/regem/`, com um trecho só depois dele, o id da conexão). Fora dela: 422 `endereco-nao-permitido`. O Regem nunca faz chamada para endereço escolhido por quem tem só o token, e não segue redirecionamento.
- O segredo segue o Standard Webhooks (`whsec_` + base64 de 24 a 64 bytes) e fica cifrado no Regem. Formato errado: 400 `parametro-invalido`. Regem sem a chave de segredos: 503 `aviso-indisponivel`.
- Token revogado: o Regem para de avisar e apaga o registro.

No Liame, o segredo é **um por conexão** (cofre, `oauth_connection.inbox_secret_id`), criado no primeiro registro; cada loja da conexão registra o mesmo endereço e o mesmo segredo com o token dela. O registro acontece na leitura das vendas, depois da carga inicial, e é repetido uma vez por dia; se falhar, de hora em hora. Falha no registro nunca falha a leitura. Revogar a conexão tira o segredo do cofre.

Pela credencial do Hub DMS (§1.1), o registro vai pela ligação; como ela tem o id do token, é o mesmo registro. Na passagem de uma credencial para a outra, a leitura registra de novo na hora, pela nova (o cursor dos pedidos guarda por qual foi: `aviso.via`; sem ela, o registro é de antes da F3, pelo token).

### 3.2 O aviso

`POST` no endereço registrado, no padrão **Standard Webhooks** (cabeçalhos `webhook-id`, `webhook-timestamp` e `webhook-signature`, HMAC-SHA256 de `id.timestamp.corpo`):

- `pedido.alterado` → `{ "tipo": "pedido.alterado", "id": "<pedido_id>", "versao": 18, "loja_id": "<loja_id>" }`
- `cliente.anonimizado` → `{ "tipo": "cliente.anonimizado", "id": "<cliente_id>", "loja_id": "<loja_id>" }`
- `cupom.alterado` e `cupom.usado` (contrato de cupons §4), também com `loja_id`.
- `marketing.plano.pedido` → `{ "tipo": "marketing.plano.pedido", "id": "<pedido_id>", "loja_id": "<loja_id>" }` (P55, §2.8), com o `webhook-id` `pedido-plano-<pedido_id>`. Sai na hora do pedido, fora do limite de um por minuto, e só da loja com `marketing.plano.atender` liberada.

Regras do envio:

- `loja_id` é a loja **do token** que registrou (não a do recurso): uma conexão pode ter várias lojas no mesmo endereço, e é por ele que o Liame sabe qual reler. Sem `loja_id`, o Liame relê todas as lojas da conexão.
- **No máximo um aviso por loja por minuto**, e um aviso vale por várias mudanças: o `id` é o da mais recente. Não é uma lista do que mudou.
- Só vira aviso o que a leitura da loja devolveria: o recurso que o escopo do token libera, já carimbado há mais de 15 segundos (quando o aviso chega, a rota com cursor já devolve a mudança).
- O Regem espera resposta 2xx em até 5 segundos. Falha: nova tentativa com recuo de 1 minuto a 1 hora, sem perder a posição. Pausa depois de 3 dias de falha, ou de 1 hora respondendo 404/410 (a conexão não existe mais); o próximo registro religa.

No Liame, o inbox (`POST /v1/inbox/regem/{connection_id}`) confere a assinatura com o segredo da conexão, grava o evento cru e deduplica pelo `webhook-id`; o worker põe a loja na vez. Se o aviso chega no meio de uma leitura da mesma loja, a leitura termina e a loja é lida de novo em seguida. O `marketing.plano.pedido` põe a loja na vez dos pedidos de plano, não na das vendas.

## 4. Captura do clique no cardápio (C3a)

- **Parâmetros lidos no primeiro acesso:** `lk`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `campaign_id`, `adset_id`, `adgroup_id`, `ad_id`, `gclid`, `gbraid`, `wbraid` e `fbclid`, com a hora da captura.
- **Onde ficam:** guardados na sessão do pedido (não em cookie de terceiros) até o checkout; vão para `pedido_origem` com o id do pedido.
  - Novo acesso com outros parâmetros **substitui** a captura: vale o último clique antes do pedido.
  - Sem parâmetro nenhum, a captura anterior continua.
- **Formato:** o que chega com formato estranho ou comprimento acima de 1.024 caracteres é descartado.
- **Aviso de privacidade:** entra no cardápio da loja (a loja é controladora). O texto é aprovado pelo dono (A0-6; P-R).
- **Uso:** medir a venda da própria loja é medição. **Enviar à plataforma** (conversões, A5) é outra finalidade e exige consentimento com prova (C3c; base §6).
