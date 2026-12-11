import type { AdPieceOptionsResponse, AdPieceResponse, AdPieceReview, AdPieceVersion, AlcoholWarning, BrandAlcoholAdsResponse, BrandPhoto, NewCampaignOptionsResponse } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ADMINISTRADOR_DESLIGA,
  agenciaSoVe,
  AINDA_NAO_DISPONIVEL,
  AVISO_18,
  BOTAO_DA_BEBIDA,
  cabeAFrase,
  campanhasNoArEmTexto,
  CONFERENCIAS_DA_BEBIDA,
  CONFIRMACAO_DA_BEBIDA,
  CONTINUA_DE_FORA,
  contagemDaClausula,
  contagemDoTextoDaBebida,
  DESTINO_DA_BEBIDA,
  DICA_DA_CONFIRMACAO_DA_BEBIDA,
  DICA_DA_DECLARACAO,
  depoisDeLigar,
  depoisDePausar,
  dicaDaFrase,
  FALTA_DECLARAR,
  faixaDasCampanhasNoAr,
  FRASE_DE_PADRAO_LITE,
  FRASE_MUDA_NO_EDITAR,
  fraseDaFaixa,
  fraseNoLite,
  GOOGLE_SEM_BEBIDA,
  itemDaBebida,
  LIBERA_DEPOIS,
  ligadoPor,
  linhaDaDeclaracao,
  MIDIA_DA_BEBIDA,
  marcaDaOferta,
  NOTA_DO_LIGAR,
  notaDaOfertaDeBebida,
  O_QUE_MUDA_AO_LIGAR,
  ONDE_FICA_A_CLAUSULA,
  PEDIDO_A_META_NA_BEBIDA,
  pecaDeBebidaNaCampanha,
  QUEM_VE_NA_BEBIDA,
  SEM_CONFIRMACAO_DA_BEBIDA,
  SO_CARDAPIO_NA_BEBIDA,
  SO_CARDAPIO_NA_CAMPANHA_DE_BEBIDA,
  SO_FOTO_NA_CAMPANHA_DE_BEBIDA,
  situacaoDaBebida,
  soODonoLiga,
  TESTE_SEM_BEBIDA,
  WHATSAPP_FORA_DA_BEBIDA,
} from '@/components/criativos/bebida-textos';
import { type CamposDaCampanha, conferirCampanha, erroDoPedido } from '@/components/criativos/campanha-nova-textos';
import { GavetaCampanhaNova, PreviaDoAnuncio } from '@/components/criativos/gaveta-campanha-nova';
import { PecaAberta } from '@/components/criativos/peca';
import { DialogoPedirPeca } from '@/components/criativos/pedir-peca';
import { itensDaConferencia, ofertaNoPedido } from '@/components/criativos/textos';
import { CartaoBebidaConteudo, type EstadoDaBebida, type PapelNaBebida, papelNaBebida } from '@/components/minha-marca/cartao-bebida';
import { GavetaLigarBebida } from '@/components/minha-marca/gaveta-ligar-bebida';
import { type Modo, ModoProvider } from '@/lib/modo';

// O anúncio de bebida alcoólica nas telas (A4, X10; protótipo P53, aprovado pelo dono em 07/12/2026): Minha marca (o
// cartão e a gaveta de ligar), as ofertas no pedido da peça, a peça aberta e a gaveta da campanha nova. O que a tela
// escreve sai do que a API manda; quem decide é o servidor, e a cláusula é posta pelo Liame, nunca pela IA.

// Os instantes saem do relógio local: a tela escreve a hora no fuso de quem lê (ERR-116).
const AGORA = new Date(2026, 11, 8, 15, 0);
const local = (h: number, m = 0, d = 8) => new Date(2026, 11, d, h, m).toISOString();
const uuid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const hash = (n: number) => String(n).padStart(64, '0');
const semMarcas = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const nada = () => {};
const contar = (t: string) => [...t].length;

/** As 6 frases do CONAR, com o espaço que cada uma deixa ao texto nos 125 caracteres do Feed (como o servidor manda). */
const TEXTOS = {
  moderacao: 'BEBA COM MODERAÇÃO.',
  adultos: 'ESTE PRODUTO É DESTINADO A ADULTOS.',
  excesso: 'EVITE O CONSUMO EXCESSIVO DE ÁLCOOL.',
  exagero: 'NÃO EXAGERE NO CONSUMO.',
  menos: 'QUEM BEBE MENOS, SE DIVERTE MAIS.',
  dirigir: 'SE FOR DIRIGIR NÃO BEBA.',
};
const FRASES: AlcoholWarning[] = Object.entries(TEXTOS).map(([key, text]) => ({ key, text, body_max: 125 - contar(text) - 2 }));
const MODERACAO = TEXTOS.moderacao;

const ajuste = (o: Partial<BrandAlcoholAdsResponse> = {}): BrandAlcoholAdsResponse => ({
  brand_id: uuid(1),
  available: true,
  enabled: false,
  warning: 'moderacao',
  warnings: FRASES,
  declaration: {
    version: 1,
    items: [
      'A Mister Burgers tem as licenças para vender bebida alcoólica em cada loja que anuncia.',
      'A Mister Burgers não vende, não serve nem entrega bebida alcoólica a menores de 18 anos.',
      'A Mister Burgers responde pelo anúncio de bebida que aprovar, com a cláusula e a regra de texto do Liame.',
    ],
  },
  declared_version: null,
  enabled_by_name: null,
  enabled_at: null,
  confirmed_with: null,
  disabled_by_name: null,
  disabled_at: null,
  owner_name: 'Rodrigo',
  can_enable: true,
  can_disable: false,
  can_change_warning: false,
  live_campaigns: 0,
  live_campaign_activations: [],
  ...o,
});
const LIGADO = ajuste({
  enabled: true,
  declared_version: 1,
  enabled_by_name: 'Rodrigo',
  enabled_at: local(14, 10),
  confirmed_with: 'chave',
  can_enable: false,
  can_disable: true,
  can_change_warning: true,
  live_campaigns: 2,
  live_campaign_activations: [uuid(90), uuid(91)],
});

describe('Minha marca: "Anúncios com bebida alcoólica" (P53)', () => {
  it('a situação vem da função da DMS primeiro; quem liga, quem ligou, a declaração e a frase', () => {
    expect(situacaoDaBebida({ available: false, enabled: false })).toEqual({ rotulo: 'Ainda não disponível', tom: 'espera' });
    // A DMS desligou a função com o ajuste ligado: vale a função.
    expect(situacaoDaBebida({ available: false, enabled: true })).toEqual({ rotulo: 'Ainda não disponível', tom: 'espera' });
    expect(situacaoDaBebida({ available: true, enabled: false })).toEqual({ rotulo: 'Desligado', tom: 'espera' });
    expect(situacaoDaBebida({ available: true, enabled: true })).toEqual({ rotulo: 'Ligado', tom: 'concluido' });
    expect(soODonoLiga('Rodrigo')).toBe('Só o Dono, Rodrigo, liga, com a declaração da empresa.');
    expect(soODonoLiga(null)).toBe('Só o Dono liga, com a declaração da empresa.');
    expect(agenciaSoVe('Mister Burgers')).toBe('Quem liga é o Dono da Mister Burgers; o Dono e o Administrador da empresa desligam.');
    expect(ligadoPor(LIGADO, AGORA)).toBe('Rodrigo (Dono), hoje, 14:10');
    expect(ligadoPor(ajuste(), AGORA)).toBeNull();
    expect(linhaDaDeclaracao(1)).toBe('Versão 1: as licenças, nada a menores de 18 e o anúncio que a empresa aprova');
    expect(linhaDaDeclaracao(null)).toBe('Ainda não declarada');
    expect([campanhasNoArEmTexto(0), campanhasNoArEmTexto(3)]).toEqual(['Nenhuma', '3']);
    // O espaço do texto vai da frase mais longa (87) à de padrão (104).
    expect(FRASES.map((f) => f.body_max)).toEqual([104, 88, 87, 100, 90, 99]);
    expect(dicaDaFrase(FRASES)).toBe('Cada peça pode usar outra, no Pro. A frase mais longa deixa menos espaço ao texto: de 87 a 104 caracteres.');
    expect(dicaDaFrase([])).toBe('Cada peça pode usar outra, no Pro.');
    expect(depoisDeLigar(MODERACAO)).toEqual({
      titulo: 'Anúncios com bebida alcoólica ligados',
      texto: 'O Criativo passa a escrever o anúncio das ofertas que citam bebida, com “BEBA COM MODERAÇÃO.” no fim do texto e na faixa da foto, só para maiores de 18.',
    });
  });

  it('desligado com campanhas no ar: a faixa e o "Pausar as N"; o Liame não pausa sozinho', () => {
    const desligado = (n: number, m: number, o: Partial<BrandAlcoholAdsResponse> = {}) =>
      faixaDasCampanhasNoAr(ajuste({ live_campaigns: n, live_campaign_activations: Array.from({ length: m }, (_, i) => uuid(90 + i)), ...o }));
    // Ligado, ou sem campanha no ar: sem faixa.
    expect(faixaDasCampanhasNoAr(LIGADO)).toBeNull();
    expect(desligado(0, 0)).toBeNull();
    expect(desligado(1, 1)).toEqual({
      titulo: 'Desligado. 1 campanha de bebida segue no ar',
      texto: 'O Liame não pausa sozinho. Sem o ajuste, ela não recebe peça nova e não pode ser ativada de novo.',
      rotulo: 'Pausar a campanha',
    });
    expect(desligado(3, 3)).toEqual({
      titulo: 'Desligado. 3 campanhas de bebida seguem no ar',
      texto: 'O Liame não pausa sozinho. Sem o ajuste, elas não recebem peça nova e não podem ser ativadas de novo.',
      rotulo: 'Pausar as 3',
    });
    // As que já têm o pedido de pausar esperando não voltam ao botão.
    expect(desligado(2, 1)).toMatchObject({ texto: expect.stringMatching(/ Uma já tem o pedido de pausar em Aprovações\.$/), rotulo: 'Pausar 1' });
    expect(desligado(3, 1)).toMatchObject({ texto: expect.stringMatching(/ 2 já têm o pedido de pausar em Aprovações\.$/), rotulo: 'Pausar 1' });
    expect(desligado(2, 0)).toMatchObject({ texto: expect.stringMatching(/ 2 já têm o pedido de pausar em Aprovações\.$/), rotulo: null });
    // A função desligada pela DMS com o ajuste ligado: as campanhas também seguem até alguém pausar.
    expect(desligado(1, 1, { available: false, enabled: true })).toMatchObject({ rotulo: 'Pausar a campanha' });

    expect(depoisDePausar(0, 0)).toEqual({ texto: 'Nenhum pedido de pausar saiu. Tente de novo, ou desfaça a ativação de cada campanha em Aprovações.', tipo: 'perigo' });
    expect(depoisDePausar(1, 0)).toEqual({ texto: 'O pedido de pausar está em Aprovações: aprove com o código do app para pausar na Meta.', tipo: 'ok' });
    expect(depoisDePausar(2, 1)).toEqual({
      texto: 'Os 2 pedidos de pausar estão em Aprovações: aprove com o código do app para pausar na Meta. Um não saiu: desfaça a ativação dele em Aprovações.',
      tipo: 'perigo',
    });
    expect(depoisDePausar(1, 2).texto).toMatch(/ 2 não saíram: desfaça a ativação deles em Aprovações\.$/);
  });

  it('quem é quem: o Dono liga; o Dono e o Administrador desligam; quem vem de uma agência só vê; pausar pede `campanhas.operar`', () => {
    const opera = (p: string) => p === 'campanhas.operar';
    expect(papelNaBebida({ role: 'dono', via_agency: null }, opera)).toEqual({ souDono: true, souAdmin: false, deAgencia: false, podePausar: true });
    expect(papelNaBebida({ role: 'administrador' }, () => false)).toEqual({ souDono: false, souAdmin: true, deAgencia: false, podePausar: false });
    // Pela agência, o papel não vale: só a situação.
    expect(papelNaBebida({ role: 'dono', via_agency: { id: uuid(80), name: 'Agência Norte' } }, opera)).toEqual({ souDono: false, souAdmin: false, deAgencia: true, podePausar: true });
    expect(papelNaBebida({ role: 'gestor', via_agency: null }, opera)).toEqual({ souDono: false, souAdmin: false, deAgencia: false, podePausar: true });
    expect(papelNaBebida(null, () => false)).toEqual({ souDono: false, souAdmin: false, deAgencia: false, podePausar: false });
  });

  const DONO: PapelNaBebida = { souDono: true, souAdmin: false, deAgencia: false, podePausar: true };
  const ADMIN: PapelNaBebida = { souDono: false, souAdmin: true, deAgencia: false, podePausar: true };
  const AGENCIA: PapelNaBebida = { souDono: false, souAdmin: false, deAgencia: true, podePausar: false };
  const LEITOR: PapelNaBebida = { souDono: false, souAdmin: false, deAgencia: false, podePausar: false };
  function cartao(b: BrandAlcoholAdsResponse | EstadoDaBebida, papel: PapelNaBebida, o: { modo?: Modo; desligar?: boolean; depois?: { titulo: string; texto: string } } = {}): string {
    return renderToStaticMarkup(
      createElement(CartaoBebidaConteudo, {
        estado: 'tipo' in b ? b : { tipo: 'ok' as const, b },
        papel,
        modo: o.modo ?? 'lite',
        agora: AGORA,
        nomeDaMarca: 'Mister Burgers',
        acao: { desligar: o.desligar ?? false, ocupado: false, trocando: false, pausando: false, depois: o.depois ?? null },
        titulo: createRef<HTMLHeadingElement>(),
        botaoDesligar: createRef<HTMLButtonElement>(),
        aoTentarDeNovo: nada,
        aoLigar: nada,
        aoPedirDesligar: nada,
        aoConfirmarDesligar: nada,
        aoCancelarDesligar: nada,
        aoTrocarFrase: nada,
        aoPausar: nada,
      }),
    );
  }

  it('o cartão lendo, com erro e ainda não disponível', () => {
    const lendo = cartao({ tipo: 'lendo' }, DONO);
    expect(lendo).toContain('aria-busy="true"');
    expect(semMarcas(lendo)).toContain('Anúncios com bebida alcoólica Carregando o ajuste…');
    const erro = semMarcas(cartao({ tipo: 'erro', texto: 'A conexão caiu.' }, DONO));
    expect(erro).toContain('Não foi possível ler o ajuste. A conexão caiu.');
    expect(erro).toContain('Tentar de novo');

    const indisponivel = cartao(ajuste({ available: false, can_enable: false }), DONO);
    const t = semMarcas(indisponivel);
    for (const x of ['Ainda não disponível', 'Só o Dono liga', AINDA_NAO_DISPONIVEL, LIBERA_DEPOIS]) expect(t, x).toContain(x);
    // O Dono vê o "Ligar" desligado, com o porquê ligado ao botão.
    const espera = indisponivel.match(/<button class="btn" type="button" disabled="" aria-describedby="([^"]+)">Ligar<\/button>/);
    expect(espera).not.toBeNull();
    expect(indisponivel).toContain(`id="${espera![1]}">${LIBERA_DEPOIS}</span>`);
    // Quem não é o Dono não vê o botão.
    const doAdmin = cartao(ajuste({ available: false, can_enable: false }), ADMIN);
    expect(doAdmin).not.toContain('>Ligar</button>');
    expect(semMarcas(doAdmin)).toContain('Só desligar');
  });

  it('desligado: o que muda ao ligar e o "Ligar" só para o Dono; os outros leem quem liga', () => {
    const doDono = cartao(ajuste(), DONO);
    for (const x of O_QUE_MUDA_AO_LIGAR) expect(semMarcas(doDono), x).toContain(x);
    expect(doDono).toMatch(/<button class="btn btn--primary" type="button" aria-haspopup="dialog">.*?Ligar<\/button>/);
    expect(semMarcas(doDono)).toContain('Desligado');
    const doAdmin = semMarcas(cartao(ajuste({ can_enable: false }), ADMIN));
    expect(doAdmin).toContain('Só o Dono, Rodrigo, liga, com a declaração da empresa.');
    expect(doAdmin).toContain('Só desligar');
    expect(doAdmin).not.toMatch(/ Ligar /);
    expect(semMarcas(cartao(ajuste({ can_enable: false }), AGENCIA))).toContain('Quem liga é o Dono da Mister Burgers; o Dono e o Administrador da empresa desligam.');
    expect(semMarcas(cartao(ajuste({ can_enable: false }), LEITOR))).toContain('Só a situação');
  });

  it('ligado: quem ligou, a declaração, a frase (escolhida no Pro), onde vale e as campanhas no ar; desligar na linha', () => {
    const lite = cartao(LIGADO, DONO);
    const t = semMarcas(lite);
    for (const x of [
      'Ligado por Rodrigo (Dono), hoje, 14:10',
      'A declaração Versão 1: as licenças, nada a menores de 18 e o anúncio que a empresa aprova',
      `A frase de padrão ${MODERACAO}`,
      'Vale para Todas as lojas da marca',
      'Campanhas de bebida no ar 2',
    ])
      expect(t, x).toContain(x);
    expect(lite).toContain('<button class="btn btn--perigo" type="button">Desligar</button>');
    expect(lite).not.toContain('<select');
    expect(lite).not.toContain('anuncio_bebida');
    expect(t).not.toContain('Confirmar a declaração nova');

    // No Pro, quem pode troca a frase de padrão ali mesmo, com o rótulo ligado e o porquê.
    const pro = cartao(LIGADO, DONO, { modo: 'pro' });
    const id = pro.match(/<label for="([^"]+)">A frase de padrão<\/label>/)?.[1];
    expect(id).toBeTruthy();
    expect(pro).toContain(`<select class="input" id="${id}"`);
    expect(pro.match(/<option /g)).toHaveLength(6);
    expect(pro).toContain('vale para as peças de bebida pedidas daqui em diante; a que já existe guarda a dela');
    expect(pro).toContain('<code>anuncio_bebida</code>');
    expect(pro).toContain('<code>marca.bebida_ligar</code>');
    // Sem poder trocar, a frase aparece escrita, também no Pro.
    expect(cartao({ ...LIGADO, can_change_warning: false }, DONO, { modo: 'pro' })).not.toContain('<select');

    // O texto da declaração mudou depois de ligar: o Dono confirma a versão nova.
    expect(semMarcas(cartao({ ...LIGADO, can_enable: true }, DONO))).toContain('Confirmar a declaração nova');
    // O Administrador desliga, sem código; quem vem de uma agência e quem só vê não.
    const doAdmin = semMarcas(cartao(LIGADO, ADMIN));
    expect(doAdmin).toContain('Desligar');
    expect(doAdmin).toContain(ADMINISTRADOR_DESLIGA);
    const daAgencia = semMarcas(cartao(LIGADO, AGENCIA));
    expect(daAgencia).toContain(agenciaSoVe('Mister Burgers'));
    expect(daAgencia).not.toContain('Desligar');
    expect(semMarcas(cartao({ ...LIGADO, can_disable: false }, LEITOR))).toContain('O Dono e o Administrador da empresa desligam.');

    // Desligar pede a confirmação na linha, com o que acontece com as campanhas no ar.
    const confirma = semMarcas(cartao(LIGADO, DONO, { desligar: true }));
    expect(confirma).toContain('2 campanhas de bebida estão no ar: elas seguem até você pausar. Desligar Manter ligado');
    expect(semMarcas(cartao({ ...LIGADO, live_campaigns: 1 }, DONO, { desligar: true }))).toContain('1 campanha de bebida está no ar: ela segue até você pausar.');
    expect(semMarcas(cartao({ ...LIGADO, live_campaigns: 0 }, DONO, { desligar: true }))).toContain('O Criativo para de escrever anúncio de bebida. Desligar não pede código.');
  });

  it('a faixa das campanhas no ar e a de depois de ligar, acima do cartão', () => {
    const desligado = ajuste({ live_campaigns: 2, live_campaign_activations: [uuid(90), uuid(91)] });
    const doDono = cartao(desligado, DONO);
    expect(semMarcas(doDono)).toContain('Desligado. 2 campanhas de bebida seguem no ar');
    expect(doDono).toMatch(/<button class="btn btn--sm btn--primary" type="button">.*?Pausar as 2<\/button>/);
    expect(doDono.indexOf('faixa')).toBeLessThan(doDono.indexOf('mk-bebida-tit'));
    // Quem não opera as campanhas lê onde se pede a pausa.
    const doLeitor = cartao(desligado, LEITOR);
    expect(doLeitor).not.toContain('Pausar as 2');
    expect(semMarcas(doLeitor)).toContain('Quem opera as campanhas pede a pausa em Aprovações.');
    const depois = semMarcas(cartao(LIGADO, DONO, { depois: depoisDeLigar(MODERACAO) }));
    expect(depois).toContain('Anúncios com bebida alcoólica ligados');
  });

  const gavetaDeLigar = (b: BrandAlcoholAdsResponse, modo: Modo, confirmar: { temApp: boolean; temChave: boolean }) =>
    renderToStaticMarkup(
      createElement(ModoProvider, {
        inicial: modo,
        children: createElement(GavetaLigarBebida, {
          ajuste: b,
          nomeDaMarca: 'Mister Burgers',
          reserva: createRef<HTMLElement>(),
          aoLigar: nada,
          aoRecarregar: nada,
          aoFechar: nada,
          confirmar,
        }),
      }),
    );

  it('a gaveta de ligar: o que muda, o que continua de fora, a declaração e a frase (Lite e Pro)', () => {
    const html = gavetaDeLigar(ajuste(), 'lite', { temApp: true, temChave: true });
    const t = semMarcas(html);
    for (const x of ['Ligar os anúncios com bebida alcoólica', `O que muda: ${NOTA_DO_LIGAR}`, 'O que continua de fora', ...CONTINUA_DE_FORA, 'A declaração da Mister Burgers', `${DICA_DA_DECLARACAO} Versão 1 do texto.`])
      expect(t, x).toContain(x);
    // As três afirmações, desmarcadas, cada uma no seu rótulo, ligadas à dica.
    expect(html.match(/<label class="check"><input type="checkbox"(?![^>]*checked)[^>]*aria-describedby="[^"]+-decl-d"[^>]*\/><span>A Mister Burgers /g)).toHaveLength(3);
    expect(t).toContain(`A frase da cláusula ${MODERACAO} ${FRASE_DE_PADRAO_LITE}`);
    expect(html).not.toContain('<select');
    expect(t).not.toContain(FALTA_DECLARAR);
    // No Pro, as 6 frases, com o rótulo ligado.
    const pro = gavetaDeLigar(ajuste(), 'pro', { temApp: true, temChave: true });
    const id = pro.match(/<label for="([^"]+)">A frase de padrão da marca<\/label>/)?.[1];
    expect(id).toBeTruthy();
    expect(pro).toContain(`<select class="input" id="${id}"`);
    expect(pro.match(/<option /g)).toHaveLength(6);
    expect(semMarcas(pro)).toContain(dicaDaFrase(FRASES));
  });

  it('a gaveta de ligar: a chave de acesso primeiro e o código do app ao lado; sem nenhum dos dois, o caminho', () => {
    const ambos = semMarcas(gavetaDeLigar(ajuste(), 'lite', { temApp: true, temChave: true }));
    expect(ambos).toContain('Confirmar que é você Só o Dono liga. Desligar não pede código.');
    expect(ambos.indexOf('Ligar com a chave de acesso')).toBeGreaterThan(-1);
    expect(ambos.indexOf('Ligar com a chave de acesso')).toBeLessThan(ambos.indexOf('Ou o código do app'));
    expect(ambos).toContain('Ligar com o código');
    const soApp = gavetaDeLigar(ajuste(), 'lite', { temApp: true, temChave: false });
    expect(semMarcas(soApp)).toContain('O código do app autenticador');
    expect(soApp).not.toContain('Ligar com a chave de acesso');
    expect(soApp).toContain('<button class="btn btn--primary" type="submit">Ligar com o código</button>');
    const nenhum = semMarcas(gavetaDeLigar(ajuste(), 'lite', { temApp: false, temChave: false }));
    expect(nenhum).toContain('Ative o app autenticador ou uma chave de acesso em Segurança para ligar.');
    expect(nenhum).not.toContain('Ligar com o código');
  });
});

// ------------------------------------------------------------------ as ofertas e o pedido da peça

type BebidaDasOpcoes = NonNullable<AdPieceOptionsResponse['alcohol']>;
const naOpcao = (o: Partial<BebidaDasOpcoes> = {}): BebidaDasOpcoes => ({
  available: true,
  enabled: true,
  warning: 'moderacao',
  warning_text: MODERACAO,
  body_max: 104,
  warnings: FRASES,
  can_enable: false,
  owner_name: 'Rodrigo',
  ...o,
});
type Oferta = AdPieceOptionsResponse['offers'][number];
/** O chope com o caminho aberto: o servidor não barra a bebida, e manda as palavras que leu. */
const CHOPE: Oferta = { text: 'Chope Brahma 300 ml por R$ 9,90', has_value: true, problems: [], alcohol_words: ['chope'] };
/** Com o caminho fechado, a bebida barra, como antes da X10. */
const CHOPE_FECHADO: Oferta = { ...CHOPE, problems: [{ reason: 'bebida_alcoolica', excerpt: 'Chope' }] };
const EM_DOBRO: Oferta = { text: 'Chope em dobro às quintas', has_value: false, problems: [{ reason: 'oferta_de_unidades', excerpt: 'em dobro' }], alcohol_words: ['chope'] };
const SMASH: Oferta = { text: 'Combo sexta: smash, batata e refri por R$ 34,90', has_value: true, problems: [] };
const IA: NonNullable<AdPieceOptionsResponse['ai']> = {
  band: 'livre',
  day: { spent_usd_micros: '1498000', ceiling_usd_micros: '4000000' },
  month: { spent_usd_micros: '9000000', ceiling_usd_micros: '60000000' },
  remaining_usd_micros: '2502000',
  binding: 'dia',
  pieces_today_usd_micros: '258000',
  request_estimate: { usd_micros: '10000', basis: 'historico', sample: 6 },
  fits: true,
};
const opcoesDaPeca = (offers: Oferta[], alcohol: BebidaDasOpcoes | undefined): AdPieceOptionsResponse => ({
  brand_id: uuid(1),
  available: true,
  reason: null,
  ai: IA,
  usd_brl: { rate: '5.0000', date: '2026-12-07', source: 'bcb_ptax_venda' },
  dossier_version: 3,
  offers,
  ...(alcohol ? { alcohol } : {}),
  reference_ads: [],
  reference_period: { from: '2026-11-30', to: '2026-12-06' },
  limits: { variations_min: 1, variations_max: 4, instruction_max: 300 },
  in_progress: null,
});

describe('as ofertas que citam bebida, no pedido da peça (P53)', () => {
  it('com o caminho aberto: a oferta vai pela bebida, marcada; a de mais de uma unidade não vai', () => {
    const aberta = naOpcao();
    expect(ofertaNoPedido(CHOPE, aberta)).toEqual({
      texto: CHOPE.text,
      impedida: null,
      semPreco: false,
      marca: { rotulo: 'Bebida: anúncio com a cláusula, 18+', tom: 'ia' },
      deBebida: true,
      irParaMinhaMarca: false,
    });
    expect(ofertaNoPedido(EM_DOBRO, aberta)).toEqual({
      texto: EM_DOBRO.text,
      impedida: 'A oferta tem mais de uma unidade (“em dobro”). O anúncio de bebida mostra uma unidade só, sem palavra de excesso. Mude a oferta em Minha marca.',
      semPreco: true,
      marca: { rotulo: 'Mais de uma unidade: sem anúncio', tom: 'perigo' },
      deBebida: false,
      irParaMinhaMarca: true,
    });
    // A oferta sem bebida segue como era.
    expect(ofertaNoPedido(SMASH, aberta)).toEqual({ texto: SMASH.text, impedida: null, semPreco: false, marca: null, deBebida: false, irParaMinhaMarca: false });
    // Outro problema impede como antes, e a marca diz que não vira anúncio.
    const comDado = ofertaNoPedido({ ...CHOPE, problems: [{ reason: 'dado_pessoal', excerpt: '(21) 99999-0000' }] }, aberta);
    expect(comDado).toMatchObject({ impedida: 'Esta oferta não vai ao Criativo: dado pessoal.', marca: { rotulo: 'Cita bebida: sem anúncio' }, deBebida: false });
    expect(notaDaOfertaDeBebida(CHOPE, aberta)).toBe(
      'Esta oferta cita bebida alcoólica (chope): a peça segue o caminho da bebida. O Liame põe a cláusula “BEBA COM MODERAÇÃO.” no fim do texto e numa faixa no pé da foto; o texto do Criativo fica com até 104 caracteres; a campanha vai só para maiores de 18, só nos Feeds, para o cardápio, com “Saiba mais”.',
    );
    expect(notaDaOfertaDeBebida({ alcohol_words: ['chope', 'vinho', 'caipirinha', 'gin'] }, aberta)).toContain('(chope, vinho e caipirinha)');
  });

  it('com o caminho fechado: o que falta e quem liga; ainda não disponível: a DMS libera', () => {
    const fechado = ofertaNoPedido(CHOPE_FECHADO, naOpcao({ enabled: false, can_enable: true }));
    expect(fechado).toEqual({
      texto: CHOPE.text,
      impedida:
        'O Criativo não escreve anúncio de bebida alcoólica (esta oferta cita chope) enquanto “Anúncios com bebida alcoólica” estiver desligado em Minha marca. Você liga lá, com a declaração da empresa.',
      semPreco: false,
      marca: { rotulo: 'Cita bebida: sem anúncio', tom: 'espera' },
      deBebida: false,
      irParaMinhaMarca: true,
    });
    expect(ofertaNoPedido(CHOPE_FECHADO, naOpcao({ enabled: false })).impedida).toMatch(/ Quem liga é o Dono, Rodrigo\.$/);
    expect(ofertaNoPedido(CHOPE_FECHADO, naOpcao({ enabled: false, owner_name: null })).impedida).toMatch(/ Quem liga é o Dono\.$/);
    expect(ofertaNoPedido(CHOPE_FECHADO, naOpcao({ available: false, enabled: false }))).toMatchObject({
      impedida: 'Ainda não disponível. O Criativo não escreve anúncio que cita bebida alcoólica (esta oferta cita chope). A DMS libera esse anúncio para cada empresa depois da avaliação.',
      irParaMinhaMarca: false,
    });
    expect(marcaDaOferta(CHOPE, undefined)).toEqual({ rotulo: 'Cita bebida: sem anúncio', tom: 'espera' });
    expect(marcaDaOferta(SMASH, naOpcao())).toBeNull();
  });

  const pedir = (o: AdPieceOptionsResponse) =>
    renderToStaticMarkup(createElement(DialogoPedirPeca, { opcoes: o, anuncioInicial: null, reserva: { current: null }, aoFechar: nada, aoPedir: async () => null }));
  /** O rádio do destino com o valor dado. A ordem dos atributos é a do React (o `checked` e o `value` vão no fim), não a do JSX. */
  const destino = (html: string, valor: string) =>
    [...html.matchAll(/<input[^>]*name="pp-destino"[^>]*>/g)].map((m) => m[0]).find((e) => e.includes(`value="${valor}"`)) ?? '';

  it('o pedido da peça de bebida: a marca na lista, a nota, só o cardápio e a instrução sem o que a peça não diz', () => {
    const html = pedir(opcoesDaPeca([CHOPE, EM_DOBRO, SMASH], naOpcao()));
    const t = semMarcas(html);
    // A primeira oferta que vai é a escolhida: aqui, a de bebida.
    expect(t).toContain(`${CHOPE.text} · Bebida: anúncio com a cláusula, 18+`);
    expect(t).toContain(`${EM_DOBRO.text} · Mais de uma unidade: sem anúncio`);
    expect(t).toContain(notaDaOfertaDeBebida(CHOPE, naOpcao()));
    expect(t).toContain(SO_CARDAPIO_NA_BEBIDA);
    expect(destino(html, 'whatsapp')).toContain('disabled=""');
    expect(destino(html, 'cardapio')).toContain('checked=""');
    expect(destino(html, 'cardapio')).not.toContain('disabled');
    // Sem a bebida escolhida, o pedido fica como era.
    const semBebida = pedir(opcoesDaPeca([SMASH, CHOPE], naOpcao()));
    expect(semMarcas(semBebida)).not.toContain(SO_CARDAPIO_NA_BEBIDA);
    expect(destino(semBebida, 'whatsapp')).toMatch(/^<input /);
    expect(destino(semBebida, 'whatsapp')).not.toContain('disabled');
    // Caminho fechado: a oferta de bebida diz o que falta e leva a Minha marca.
    const fechado = semMarcas(pedir(opcoesDaPeca([CHOPE_FECHADO, SMASH], naOpcao({ enabled: false, can_enable: true }))));
    expect(fechado).toContain(`${CHOPE.text} · Cita bebida: sem anúncio`);
  });
});

// ------------------------------------------------------------------ a peça aberta

const CORPO = 'Chope Brahma 300 ml gelado na Loja Centro, com o smash da casa, por R$ 9,90.';
const conferenciaDaBebida = (bebida: AdPieceReview['items'][number] = { item: 'bebida_alcoolica', status: 'passou', findings: [] }): AdPieceReview => ({
  status: bebida.status,
  items: [
    { item: 'oferta', status: 'passou', findings: [] },
    { item: 'regras_da_liame', status: 'passou', findings: [] },
    { item: 'regras_da_marca', status: 'passou', findings: [] },
    { item: 'tamanho', status: 'passou', findings: [] },
    bebida,
  ],
  cites_value: true,
  characters: { title: 19, body: contar(CORPO) },
  recommended: { title: 27, body: 104 },
});
const versaoDaBebida = (o: Partial<AdPieceVersion> = {}): AdPieceVersion => ({
  version: 1,
  title: 'Chope gelado na Centro',
  body: CORPO,
  button: 'ver_cardapio',
  review: conferenciaDaBebida(),
  content_hash: hash(1),
  author: 'criativo',
  cost_usd_micros: '4000',
  created_by: null,
  created_at: local(14, 10),
  warning: { key: 'moderacao', text: MODERACAO, full_body: `${CORPO}\n\n${MODERACAO}` },
  ...o,
});
const pecaDaBebida = (o: Partial<AdPieceResponse> = {}): AdPieceResponse => ({
  id: uuid(101),
  brand_id: uuid(1),
  request_id: uuid(50),
  status: 'aprovada',
  offer: CHOPE.text,
  destination: 'cardapio',
  ai_generated: true,
  redoing: false,
  current: versaoDaBebida(),
  decided_by: { id: uuid(9), name: 'Rodrigo' },
  decided_at: local(14, 40),
  created_at: local(14, 10),
  updated_at: local(14, 40),
  ...o,
});

describe('a peça de bebida aberta (P53)', () => {
  it('a conferência: as regras do CONAR no item da bebida, e a cláusula no que o Feed mostra', () => {
    const itens = itensDaConferencia(conferenciaDaBebida(), CHOPE.text, 'Mister Burgers');
    expect(itens.at(-1)).toEqual({
      chave: 'bebida_alcoolica',
      situacao: 'ok',
      titulo: 'Segue as regras da peça de bebida',
      texto: `${CONFERENCIAS_DA_BEBIDA.join('; ')}. E o texto com a cláusula cabe no que o Feed mostra antes do “ver mais”.`,
    });
    const barrou = itemDaBebida('falha', [
      { kind: 'bebida_imperativo', field: 'texto', excerpt: 'Peça já' },
      { kind: 'aviso_fora_do_feed', field: 'texto', excerpt: '110 de 104' },
    ]);
    expect(barrou).toEqual({
      titulo: 'Bate numa regra da peça de bebida',
      texto: 'O texto tem apelo imperativo de consumo (“Peça já”) e mais caracteres do que cabem antes da cláusula (110 de 104): com ela, passaria do que o Feed mostra antes do “ver mais”.',
    });
    expect(itemDaBebida('falha', [{ kind: 'bebida_advertencia', field: 'texto', excerpt: 'Beba com moderação' }]).texto).toBe(
      'O texto tem frase de advertência escrita pelo Criativo, e a cláusula é posta só pelo Liame (“Beba com moderação”).',
    );
    expect(itemDaBebida('falha', []).texto).toBe('O texto tem um trecho que a regra da bebida não deixa.');
  });

  it('as contas da cláusula: o texto no espaço que a frase deixa e o total nos 125 do Feed', () => {
    const n = contar(CORPO);
    expect(contagemDaClausula(versaoDaBebida(), FRASES)).toEqual({
      texto: `Texto do Criativo: ${n} de 104 · com a cláusula: ${n + 2 + 19} de 125 caracteres, o que o Feed mostra antes do “ver mais”`,
      acima: false,
    });
    // Sem a lista das frases, só o total.
    expect(contagemDaClausula(versaoDaBebida(), [])?.texto).toBe(`Com a cláusula: ${n + 2 + 19} de 125 caracteres, o que o Feed mostra antes do “ver mais”`);
    expect(contagemDaClausula(versaoDaBebida({ warning: null }), FRASES)).toBeNull();
    const longo = 'x'.repeat(110);
    expect(contagemDaClausula(versaoDaBebida({ body: longo, warning: { key: 'moderacao', text: MODERACAO, full_body: `${longo}\n\n${MODERACAO}` } }), FRASES)?.acima).toBe(true);
    // A frase mais longa deixa 87: o mesmo texto cabe com a de padrão e não com ela.
    const excesso = FRASES.find((f) => f.key === 'excesso')!;
    const noventa = 'y'.repeat(90);
    expect(cabeAFrase(noventa, FRASES[0]!)).toEqual({ cabe: true, texto: 'Cabe: 111 de 125 caracteres.' });
    expect(cabeAFrase(noventa, excesso)).toEqual({
      cabe: false,
      texto: 'Não cabe neste texto: daria 128 de 125. Com ela, o texto do Criativo fica com até 87; peça outra versão com esta frase.',
    });
    expect(contagemDoTextoDaBebida(90, 87)).toEqual({ texto: '90 de 87 caracteres antes da cláusula (passa do espaço)', acima: true });
    expect(fraseDaFaixa(MODERACAO)).toBe('BEBA COM MODERAÇÃO');
    expect(fraseNoLite(MODERACAO)).toBe('A frase desta peça é “BEBA COM MODERAÇÃO.”. No Pro, dá para escolher outra das 6 frases do CONAR nesta peça.');
  });

  const aberta = (p: AdPieceResponse, pro: boolean) =>
    renderToStaticMarkup(
      createElement(PecaAberta, {
        detalhe: { id: p.id, estado: 'ok', peca: p },
        naLista: p,
        irmas: [p.id],
        pedido: null,
        opcoes: opcoesDaPeca([CHOPE], naOpcao()),
        nomeDaMarca: 'Mister Burgers',
        pro,
        pode: true,
        agora: AGORA,
        ocupado: null,
        aoVoltar: nada,
        aoAbrir: nada,
        aoTentarDeNovo: nada,
        aoAprovar: nada,
        aoRecusar: nada,
        aoSalvar: async () => null,
        aoPedirOutra: async () => null,
        aoContestar: async () => null,
        aoAvisar: nada,
        campanha: { atual: null, podePedir: true, aoUsar: nada },
        campanhaGoogle: { atual: null, podePedir: true, aoUsar: nada },
        teste: { aoTestar: nada },
      }),
    );

  it('desenhada: a cláusula posta pelo Liame, a faixa, "Saiba mais", onde fica a cláusula, e o teste e o Google de fora', () => {
    const lite = aberta(pecaDaBebida(), false);
    const t = semMarcas(lite);
    for (const x of [
      'Bebida alcoólica · 18+',
      `${MODERACAO} posta pelo Liame`,
      'A faixa no pé da foto: BEBA COM MODERAÇÃO',
      'Saiba mais',
      BOTAO_DA_BEBIDA,
      'Onde fica a cláusula de advertência',
      `${contar(CORPO)} de 104 caracteres antes da cláusula`,
      fraseNoLite(MODERACAO),
      ', e, na peça de bebida, as regras do CONAR para bebida alcoólica',
      'A peça vira uma campanha na Meta com uma foto da loja e a faixa da cláusula, só para maiores de 18 e só nos Feeds',
      'Usar numa campanha nova',
      TESTE_SEM_BEBIDA,
      GOOGLE_SEM_BEBIDA,
    ])
      expect(t, x).toContain(x);
    for (const [forte, resto] of ONDE_FICA_A_CLAUSULA) expect(lite, forte).toContain(`<li><b>${forte}</b>${resto}</li>`);
    expect(t).not.toContain('Ver cardápio');
    expect(t).not.toContain(FRASE_MUDA_NO_EDITAR);
    // O teste de criativo fica desligado, com o porquê ligado ao botão.
    expect(lite).toMatch(new RegExp(`<button class="btn btn--sm" type="button" disabled="" aria-describedby="pc-teste-bebida-${uuid(101)}">`));
    // No Pro, a frase muda pelo editar (versão nova, conferida de novo).
    const pro = semMarcas(aberta(pecaDaBebida(), true));
    expect(pro).toContain(FRASE_MUDA_NO_EDITAR);
    expect(pro).not.toContain(fraseNoLite(MODERACAO));
    // A peça sem a cláusula segue como era.
    const comum = semMarcas(aberta(pecaDaBebida({ current: versaoDaBebida({ warning: null, button: 'pedir_agora' }) }), false));
    for (const fora of ['Bebida alcoólica · 18+', 'posta pelo Liame', 'Onde fica a cláusula', TESTE_SEM_BEBIDA, GOOGLE_SEM_BEBIDA]) expect(comum, fora).not.toContain(fora);
  });
});

// ------------------------------------------------------------------ a campanha nova da peça de bebida

const LOJA = '0190a000-0000-7000-8000-000000000001';
const OUTRA = '0190a000-0000-7000-8000-000000000002';
const opcoesDaCampanha = (o: Partial<NewCampaignOptionsResponse> = {}): NewCampaignOptionsResponse => ({
  enabled: true,
  blocks: [],
  ad_account: { name: 'Mister Burgers', currency: 'BRL' },
  page: { name: 'Mister Burgers' },
  instagram: { name: '@misterburgers' },
  units: [
    { id: LOJA, name: 'Loja Centro', address: 'Rua da Assembleia, 10, Centro', has_address: true, delivery_radius_km: 4, menu_available: true, menu_block: null },
    { id: OUTRA, name: 'Loja Tijuca', address: 'Rua Conde de Bonfim, 20', has_address: true, delivery_radius_km: 3, menu_available: false, menu_block: 'A loja recebe os pedidos online por outra plataforma: use o objetivo de conversas no WhatsApp.' },
  ],
  campaign_cap_micros: 50_000_000,
  top_of_funnel: null,
  by_piece: [],
  by_reels: [],
  ...o,
});
const foto = (o: Partial<BrandPhoto> = {}): BrandPhoto =>
  ({ id: 'f1', brand_id: 'b', product: 'Chope', description: 'Copo de chope na bancada', width: 1080, height: 1350, kind: 'foto_produto', thumbnail_url: 'x', url: 'x', ...o }) as BrandPhoto;
const video = foto({ id: 'v1', kind: 'video', video: { width: 1080, height: 1920, duration_ms: 18_000, media_type: 'video/mp4', has_audio: true, has_cover: true } });
const campos = (o: Partial<CamposDaCampanha> = {}): CamposDaCampanha => ({ midia: 'f1', loja: LOJA, nome: 'Chope · dezembro', objetivo: 'cardapio', raio: 5, quem: 'raio', bairros: [], verba: '30,00', fim: '', confirmou: true, ...o });

describe('a campanha nova da peça de bebida (P53; D-A4-53 a D-A4-55)', () => {
  const hoje = '2026-12-08';

  it('a conferência da gaveta: só foto, a confirmação da foto e só o cardápio, como o servidor', () => {
    expect(conferirCampanha(campos(), opcoesDaCampanha(), [foto()], hoje, false, null, true)).toEqual({});
    expect(conferirCampanha(campos({ midia: 'v1' }), opcoesDaCampanha(), [video], hoje, false, null, true).midia).toBe(SO_FOTO_NA_CAMPANHA_DE_BEBIDA);
    expect(conferirCampanha(campos({ midia: null }), opcoesDaCampanha(), [foto()], hoje, false, null, true).midia).toBe('Escolha uma foto de Fotos.');
    expect(conferirCampanha(campos({ confirmou: false }), opcoesDaCampanha(), [foto()], hoje, false, null, true).confirmacao).toBe(SEM_CONFIRMACAO_DA_BEBIDA);
    expect(conferirCampanha(campos({ objetivo: 'whatsapp' }), opcoesDaCampanha(), [foto()], hoje, false, null, true).objetivo).toBe(SO_CARDAPIO_NA_CAMPANHA_DE_BEBIDA);
    expect(conferirCampanha(campos({ objetivo: 'alcance' }), opcoesDaCampanha(), [foto()], hoje, false, null, true).objetivo).toBe(SO_CARDAPIO_NA_CAMPANHA_DE_BEBIDA);
    // A loja sem o cardápio no Liame: vale o motivo dela.
    expect(conferirCampanha(campos({ loja: OUTRA }), opcoesDaCampanha(), [foto()], hoje, false, null, true).objetivo).toBe(
      'A loja recebe os pedidos online por outra plataforma: use o objetivo de conversas no WhatsApp.',
    );
    // A peça comum segue aceitando o vídeo e o WhatsApp.
    expect(conferirCampanha(campos({ midia: 'v1', objetivo: 'whatsapp' }), opcoesDaCampanha(), [video], hoje)).toEqual({});
    // A recusa do servidor vai para o campo certo.
    expect(erroDoPedido({ status: 422, code: 'bebida-so-foto', title: 't', detail: 'Na peça de bebida, só foto.' })).toEqual({ campo: 'midia', texto: 'Na peça de bebida, só foto.' });
    expect(erroDoPedido({ status: 422, code: 'bebida-so-cardapio', title: 't', detail: 'Só o cardápio.' })).toEqual({ campo: 'objetivo', texto: 'Só o cardápio.' });
  });

  const gaveta = (modo: Modo, midias: BrandPhoto[] | null = [foto()], o: Partial<NewCampaignOptionsResponse> = {}) =>
    renderToStaticMarkup(
      createElement(ModoProvider, {
        inicial: modo,
        children: createElement(GavetaCampanhaNova, {
          brandId: 'b',
          origem: { tipo: 'peca', peca: pecaDaBebida(), midias },
          opcoes: opcoesDaCampanha(o),
          hoje,
          aoFechar: nada,
          aoCriado: nada,
        }),
      }),
    );
  const entrada = (html: string, valor: string) => html.match(new RegExp(`<input[^>]*value="${valor}"[^>]*>`))?.[0] ?? '';

  it('a gaveta: 18+ no topo, a cláusula na peça, só foto, a confirmação dela, só o cardápio e o que o Liame põe', () => {
    const lite = gaveta('lite');
    const t = semMarcas(lite);
    for (const x of [
      `Só para maiores de 18. ${AVISO_18}`,
      `${MODERACAO} posta pelo Liame`,
      pecaDeBebidaNaCampanha({ text: MODERACAO }),
      'A foto',
      MIDIA_DA_BEBIDA,
      CONFIRMACAO_DA_BEBIDA,
      DICA_DA_CONFIRMACAO_DA_BEBIDA,
      `${DESTINO_DA_BEBIDA} ${WHATSAPP_FORA_DA_BEBIDA}`,
      'Quem vê e onde aparece',
      ...QUEM_VE_NA_BEBIDA.map(([dt, dd]) => `${dt} ${dd}`),
      'Botão do anúncio Saiba mais sempre esse no anúncio de bebida, para o cardápio',
      GOOGLE_SEM_BEBIDA,
    ])
      expect(t, x).toContain(x);
    expect(t).not.toContain('A foto ou o vídeo');
    expect(t).not.toContain('Melhorias automáticas da Meta');
    expect(t).not.toContain(PEDIDO_A_META_NA_BEBIDA);
    // O 18+ vem antes da peça.
    expect(t.indexOf('Só para maiores de 18.')).toBeLessThan(t.indexOf('A peça (o texto)'));
    // O vídeo fica desligado; só o cardápio fica de pé, já escolhido.
    expect(lite).toMatch(/<button type="button" aria-pressed="false" disabled="">.*?Vídeo<\/button>/);
    expect(entrada(lite, 'cardapio')).toContain('checked=""');
    expect(entrada(lite, 'cardapio')).not.toContain('disabled');
    for (const o of ['whatsapp', 'alcance', 'seguidores']) expect(entrada(lite, o), o).toContain('disabled=""');
    // A confirmação nasce desmarcada.
    expect(lite).not.toMatch(/<input type="checkbox"[^>]*checked=""/);
    // No Pro, o que vai no pedido à Meta.
    expect(semMarcas(gaveta('pro'))).toContain(PEDIDO_A_META_NA_BEBIDA);
  });

  it('a prévia: o texto termina na cláusula, a faixa no pé da foto e o botão "Saiba mais"', () => {
    const previa = (midia: BrandPhoto | null, instagram: boolean) =>
      renderToStaticMarkup(createElement(PreviaDoAnuncio, { peca: pecaDaBebida(), midia, objetivo: 'cardapio', nome: 'Mister Burgers', instagram }));
    for (const instagram of [false, true]) {
      const html = previa(foto(), instagram);
      const t = semMarcas(html);
      expect(t, String(instagram)).toContain(`${CORPO} ${MODERACAO} posta pelo Liame`);
      expect(html).toContain('<span class="pv-faixa"><span class="sr-only">A faixa no pé da foto: </span>BEBA COM MODERAÇÃO</span>');
      expect(html).toContain('<span class="pv-bt">Saiba mais</span>');
      expect(html.match(/pv-clausula/g)).toHaveLength(1);
    }
    // Sem foto ainda: o lugar dela pede a foto; o vídeo (que a gaveta não deixa) não leva faixa.
    expect(semMarcas(previa(null, false))).toContain('Escolha a foto');
    expect(previa(video, false)).not.toContain('pv-faixa');
    // A peça comum segue com o botão do objetivo e sem a cláusula.
    const comum = renderToStaticMarkup(
      createElement(PreviaDoAnuncio, {
        peca: pecaDaBebida({ current: versaoDaBebida({ warning: null }) }),
        midia: foto(),
        objetivo: 'cardapio',
        nome: 'Mister Burgers',
        instagram: false,
      }),
    );
    expect(comum).toContain('<span class="pv-bt">Pedir agora</span>');
    for (const fora of ['pv-clausula', 'pv-faixa']) expect(comum, fora).not.toContain(fora);
  });

  it('a loja sem o cardápio no Liame: a gaveta diz que não há anúncio de bebida nela', () => {
    const t = semMarcas(gaveta('lite', [foto()], { units: [opcoesDaCampanha().units[1]!] }));
    expect(t).toContain(`Sem o anúncio de bebida nesta loja. A loja recebe os pedidos online por outra plataforma: use o objetivo de conversas no WhatsApp. ${SO_CARDAPIO_NA_CAMPANHA_DE_BEBIDA}`);
  });
});
