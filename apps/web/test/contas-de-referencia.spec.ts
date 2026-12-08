import type { ContentPlan, ContentPlanDetailResponse, ContentPlanItem, ContentPlanNiche, ContentPlanNichePattern, ContentPlansResponse } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CalendarioConteudo } from '@/components/plano-conteudo/calendario-conteudo';
import { ArrobaDaConta } from '@/components/plano-conteudo/arroba-da-conta';
import { CampoDasContas } from '@/components/plano-conteudo/campo-das-contas';
import { CartaoDoPlanoVista } from '@/components/plano-conteudo/cartao-do-plano';
import {
  andamentoDasContas,
  conferirContaNova,
  contagemDasContas,
  contasIniciais,
  CUSTO_DOS_TEMAS,
  ERRO_DO_FORMATO,
  ERRO_REPETIDA,
  ERRO_SEM_NOME,
  errosDasContas,
  fonteDoNicho,
  linhaDosTemas,
  linhasDoPadrao,
  normalizarConta,
  numerosDaConta,
  oQueOCustoSoma,
  situacaoDaConta,
  temasDaConta,
  usoDoNicho,
} from '@/components/plano-conteudo/contas-de-referencia-textos';
import { DialogoPlanejar } from '@/components/plano-conteudo/dialogo-planejar';
import { PadraoDoNicho } from '@/components/plano-conteudo/padrao-do-nicho';
import { estadoDoCartao } from '@/components/plano-conteudo/textos';
import type { Problema } from '@/lib/api';
import { ModoProvider } from '@/lib/modo';

// As contas de referência na tela (PC16, partes 1 e 2; o P51, `refsHtml`; D-PC-68): a conferência da gaveta (a mesma regra
// do servidor), o corpo e as recusas do servidor em cada conta, a linha do andamento e "O padrão do nicho" no resumo do
// plano, dizendo o que é verdade: o Liame lê os números e o Pesquisador os temas das legendas (que não ficam), e o uso no
// calendário sai da situação que o servidor dá (usado, sem o padrão, esperando), com "Usada no plano" em cada conta usada.
// As horas saem do relógio local (V113): o arquivo passa também com `TZ=UTC`.

const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
const AGORA = new Date(2026, 11, 6, 15, 30);
const HOJE = '2026-12-06';
const MARCA = '0190d2b0-0000-7000-8000-000000000050';
const PLANO = '0190d2b0-0000-7000-8000-000000000070';
const NBSP = String.fromCharCode(160);
/** O HTML como texto: o espaço duro vira espaço, e os pontos de quebra do @ (`<wbr/>`, conferidos à parte) saem. */
const sem = (s: string) => s.replaceAll(NBSP, ' ').replaceAll('<wbr/>', '');
const nada = () => {};

function plano(extra: Partial<ContentPlan> = {}): ContentPlan {
  return {
    id: PLANO,
    brand_id: MARCA,
    unit_id: null,
    status: 'proposto',
    from: '2026-12-07',
    to: '2026-12-13',
    objective: 'engajamento',
    highlight: null,
    channels: ['instagram'],
    mix: { reels: 1, carrossel: 0, foto: 1, story: 0 },
    daily_cap: { feed: 1, stories: 3, feed_gap_min: 180 },
    goal: null,
    material_choice: 'montar_e_pedir',
    mix_changes: [],
    summary: null,
    swaps_used: 0,
    ai_cost_usd: null,
    error: null,
    requested_by: 'Rodrigo',
    approved_at: null,
    created_at: local(2026, 12, 6, 15, 0),
    ...extra,
  };
}

/** O padrão da conta A do teste de banco (Tóquio): 10 posts em 90 dias, as três faixas e as hashtags. */
const PADRAO: ContentPlanNichePattern = {
  posts: 10,
  window_days: 90,
  per_week: 0.8,
  formats: [
    { format: 'reels', posts: 4, share: 0.4, comments: { median: 25, posts: 4 }, views: { median: 2500, posts: 4 }, likes: { median: 200, posts: 2 } },
    { format: 'carrossel', posts: 3, share: 0.3, comments: { median: 7, posts: 3 }, views: { median: null, posts: 0 }, likes: { median: 60, posts: 3 } },
    { format: 'foto', posts: 1, share: 0.1, comments: { median: 3, posts: 1 }, views: { median: null, posts: 0 }, likes: { median: null, posts: 0 } },
  ],
  hours: [
    { from: 6, to: 8, posts: 4, share: 0.4 },
    { from: 12, to: 14, posts: 3, share: 0.3 },
  ],
  hashtags: [
    { tag: 'smash', posts: 7 },
    { tag: 'artesanal', posts: 4 },
  ],
  timezone: 'Asia/Tokyo',
};

/** Os temas das legendas da conta A (PC16, parte 2): o assunto e de quantas legendas saiu. */
const TEMAS_A = [
  { topic: 'bastidores da chapa', posts: 4 },
  { topic: 'lançamento de sabor', posts: 3 },
];
const NAO_LIDA = { followers_count: null, media_count: null, read_at: null, pattern: null, themes: null, themes_status: null, used_by_strategist: false };

/** O nicho do plano já montado: a conta A lida, com os temas, e usada no calendário; as outras, cada uma numa situação. */
function nicho(extra: Partial<ContentPlanNiche> = {}): ContentPlanNiche {
  return {
    accounts: [
      {
        username: 'burguer.rei',
        status: 'lida',
        meta_code: null,
        followers_count: 12000,
        media_count: 340,
        read_at: local(2026, 12, 6, 15, 10),
        pattern: PADRAO,
        themes: TEMAS_A,
        themes_status: 'lidos',
        used_by_strategist: true,
      },
      { username: 'smash_da_vila', status: 'na_fila', meta_code: null, ...NAO_LIDA },
      { username: 'pessoal.123', status: 'nao_encontrada', meta_code: null, ...NAO_LIDA },
      { username: 'outra.loja', status: 'sem_permissao', meta_code: '10', ...NAO_LIDA },
      { username: 'nao.existe', status: 'erro', meta_code: '110/2207013', ...NAO_LIDA },
    ],
    pattern: PADRAO,
    themes: TEMAS_A.map((t) => ({ ...t, accounts: 1 })),
    source: 'business_discovery',
    read_at: local(2026, 12, 6, 15, 10),
    used_by_strategist: true,
    strategist_status: 'usado',
    ...extra,
  };
}
/** Um item do calendário, para os números do resumo aparecerem (a linha do custo de IA). */
const ITEM: ContentPlanItem = {
  id: '0190d2b0-0000-7000-8000-000000000101',
  position: 1,
  day: '2026-12-08',
  time: '18:00',
  format: 'foto',
  pillar: 'produto',
  metric: 'envios',
  photo_id: null,
  photo_to_produce: null,
  template: null,
  idea: 'O smash no balcão',
  cta: null,
  link_url: null,
  product_code: null,
  date_ref: null,
  why: 'Teste: a foto no fim da tarde.',
  trial_reel: false,
  collaborators: null,
  status: 'proposto',
  checks: [],
  alternatives_status: null,
  alternatives: null,
  alternatives_error: null,
};
const problema = (status: number, code: string, detail: string, errors?: Problema['errors']): Problema => ({ status, code, title: 'Recusado', detail, ...(errors ? { errors } : {}) });
const campo = (contas: string[], erros = { campo: null as string | null, porConta: {} as Record<number, string> }) =>
  sem(renderToStaticMarkup(createElement(CampoDasContas, { contas, erros, desligado: false, aoMudar: nada })));

describe('as contas de referência: a conferência da gaveta (a mesma regra do servidor)', () => {
  it('normaliza como o servidor guarda: sem espaços, sem o @ da frente e em minúsculas', () => {
    expect(normalizarConta('  @Burguer.Rei ')).toBe('burguer.rei');
    expect(normalizarConta('@@smash _da_vila')).toBe('smash_da_vila');
    expect(normalizarConta('   ')).toBe('');
  });

  it('o vazio, o fora do formato (31 letras, acento, hífen), a repetida; 30 letras passam', () => {
    expect(conferirContaNova(' @ ', [])).toEqual({ erro: ERRO_SEM_NOME });
    expect(conferirContaNova('a'.repeat(31), [])).toEqual({ erro: ERRO_DO_FORMATO });
    expect(conferirContaNova('pão.quente', [])).toEqual({ erro: ERRO_DO_FORMATO });
    expect(conferirContaNova('burguer-rei', [])).toEqual({ erro: ERRO_DO_FORMATO });
    expect(conferirContaNova('@Burguer.Rei', ['burguer.rei'])).toEqual({ erro: ERRO_REPETIDA });
    expect(conferirContaNova('a'.repeat(30), [])).toEqual({ conta: 'a'.repeat(30) });
    expect(conferirContaNova('@Smash_Da_Vila', ['burguer.rei'])).toEqual({ conta: 'smash_da_vila' });
  });

  it('"N de 5" e, cheia, o máximo', () => {
    expect(contagemDasContas(0)).toBe('0 de 5.');
    expect(contagemDasContas(2)).toBe('2 de 5.');
    expect(contagemDasContas(5)).toBe('5 de 5: o máximo.');
  });

  it('o pedido começa das contas do "Pedir de novo", senão das do último pedido; normalizadas, sem repetir, até 5', () => {
    expect(contasIniciais(null, null)).toEqual([]);
    expect(contasIniciais(null, plano({ reference_accounts: ['burguer.rei', 'smash_da_vila'] }))).toEqual(['burguer.rei', 'smash_da_vila']);
    expect(contasIniciais(plano({ reference_accounts: ['falhou.antes'] }), plano({ reference_accounts: ['burguer.rei'] }))).toEqual(['falhou.antes']);
    // O plano de base sem contas não herda as do último (o pedido de antes era sem elas).
    expect(contasIniciais(plano(), plano({ reference_accounts: ['burguer.rei'] }))).toEqual([]);
    expect(contasIniciais(null, plano({ reference_accounts: ['A1', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'] }))).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
  });
});

describe('as contas de referência: as recusas do servidor', () => {
  it('o 422 contas-de-referencia: cada conta pela posição do que foi enviado; o máximo no campo inteiro', () => {
    const r = errosDasContas(
      problema(422, 'contas-de-referencia', '2 pontos nas contas de referência. Nada foi salvo.', [
        { path: 'reference_accounts.0', message: 'Esta é a conta da própria marca.' },
        { path: 'reference_accounts.2', message: ERRO_DO_FORMATO },
      ]),
    );
    expect(r).toEqual({ campo: null, porConta: { 0: 'Esta é a conta da própria marca.', 2: ERRO_DO_FORMATO } });
    expect(errosDasContas(problema(422, 'contas-de-referencia', 'x', [{ path: 'reference_accounts', message: 'Até 5 contas de referência: tire 1 conta.' }]))).toEqual({
      campo: 'Até 5 contas de referência: tire 1 conta.',
      porConta: {},
    });
  });

  it('o 409 funcao-desligada nas contas vai ao campo; a função do plano desligada e as outras recusas seguem a regra de sempre', () => {
    const frase = 'As contas de referência ainda não estão ligadas para esta empresa. Peça o plano sem elas.';
    expect(errosDasContas(problema(409, 'funcao-desligada', frase, [{ path: 'reference_accounts', message: frase }]))).toEqual({ campo: frase, porConta: {} });
    expect(errosDasContas(problema(409, 'funcao-desligada', 'O plano de conteúdo ainda não está ligado para esta empresa.'))).toBeNull();
    expect(errosDasContas(problema(409, 'plano-em-andamento', 'Já há um plano.'))).toBeNull();
    expect(errosDasContas(problema(400, 'validacao', 'x', [{ path: 'from', message: 'x' }]))).toBeNull();
  });
});

describe('o andamento e o padrão do nicho em palavras', () => {
  it('a linha do andamento: as situações contadas, e que o Estrategista não espera; sem o detalhe, só quantas', () => {
    expect(andamentoDasContas(['a', 'b', 'c', 'd', 'e'], nicho())).toBe(
      'As 5 contas de referência: 1 lida, 1 na fila e 3 com problema. O Estrategista não espera essa leitura; o que fazer com cada uma está no resumo do plano.',
    );
    expect(andamentoDasContas(['a'], nicho({ accounts: [nicho().accounts[1]!] }))).toBe('A conta de referência: 1 na fila. O Estrategista não espera essa leitura.');
    expect(andamentoDasContas(['a', 'b'], null)).toBe('As 2 contas de referência: o Liame lê os números públicos e os temas das legendas delas pela Meta. O Estrategista não espera essa leitura.');
    expect(andamentoDasContas(['a'], null)).toBe('A conta de referência: o Liame lê os números públicos e os temas das legendas dela pela Meta. O Estrategista não espera essa leitura.');
    // O limite da Meta conta como na fila (o Liame tenta de novo sozinho).
    const limite = nicho({ accounts: [{ ...nicho().accounts[1]!, status: 'limite' }, nicho().accounts[0]!] });
    expect(andamentoDasContas(['a', 'b'], limite)).toBe('As 2 contas de referência: 1 lida e 1 na fila. O Estrategista não espera essa leitura.');
  });

  it('cada situação com o que fazer: a não profissional, tirar ou trocar; sem permissão, conectar a Meta de novo; o erro com o código', () => {
    expect(situacaoDaConta({ status: 'lida', meta_code: null })).toEqual({ nome: 'Lida', tipo: 'ok', oQueFazer: null });
    expect(situacaoDaConta({ status: 'na_fila', meta_code: null })).toMatchObject({ nome: 'Na fila', tipo: 'espera' });
    expect(situacaoDaConta({ status: 'limite', meta_code: '4' })).toMatchObject({ nome: 'Esperando a Meta', tipo: 'espera' });
    expect(situacaoDaConta({ status: 'nao_encontrada', meta_code: null }).oQueFazer).toContain('não é profissional');
    expect(situacaoDaConta({ status: 'nao_encontrada', meta_code: null }).oQueFazer).toContain('Tire a conta ou troque por outra');
    expect(situacaoDaConta({ status: 'sem_permissao', meta_code: '10' }).oQueFazer).toContain('Conecte a Meta de novo em Contas conectadas');
    expect(situacaoDaConta({ status: 'erro', meta_code: '110/2207013' })).toMatchObject({ nome: 'Não deu para ler', tipo: 'problema' });
    expect(situacaoDaConta({ status: 'erro', meta_code: '110/2207013' }).oQueFazer).toContain('(código 110/2207013)');
    expect(situacaoDaConta({ status: 'erro', meta_code: null }).oQueFazer).not.toContain('código');
    // A situação que o servidor venha a ter aparece pelo código, sem quebrar.
    expect(situacaoDaConta({ status: 'nova_situacao', meta_code: null })).toEqual({ nome: 'Situação "nova_situacao"', tipo: 'espera', oQueFazer: null });
  });

  it('os números escritos: formatos com a fatia, a semana, as faixas no fuso da loja, as medianas com de quantos posts, curtidas só onde vieram, hashtags', () => {
    expect(linhasDoPadrao(PADRAO)).toEqual([
      ['Posts no período', '10 posts nos últimos 90 dias'],
      ['Formatos', 'Reels 40% (4), carrosséis 30% (3), foto 10% (1)'],
      ['Posts por semana', '0,8 por conta, em média'],
      ['Horários (no fuso da loja)', '6h–8h: 40%, 12h–14h: 30%'],
      ['Comentários por post (mediana)', 'Reels 25 (de 4 posts), carrosséis 7 (de 3 posts), fotos 3 (de 1 post)'],
      ['Visualizações por post (mediana)', 'Reels 2.500 (de 4 posts)'],
      ['Curtidas por post (mediana)', 'Reels 200 (de 2 posts), carrosséis 60 (de 3 posts)'],
      ['Hashtags mais usadas', '#smash (7), #artesanal (4)'],
    ]);
    // Sem curtidas em nenhum formato (todas escondidas), a linha não aparece; sem posts no período, só a contagem.
    const semCurtidas = { ...PADRAO, formats: PADRAO.formats.map((f) => ({ ...f, likes: { median: null, posts: 0 } })) };
    expect(linhasDoPadrao(semCurtidas).map(([k]) => k)).not.toContain('Curtidas por post (mediana)');
    expect(linhasDoPadrao({ ...PADRAO, posts: 0, formats: [], hours: [], hashtags: [], per_week: 0 })).toEqual([['Posts no período', '0 posts nos últimos 90 dias']]);
  });

  it('a fonte com a data da leitura e o uso no calendário pela situação do servidor: usado (com quantas contas), sem o padrão, esperando e o resto', () => {
    expect(fonteDoNicho(nicho(), AGORA)).toBe(
      'Business Discovery da Meta, lido hoje, 15:10. O Estrategista usou no calendário o padrão de 1 conta (a marcada "Usada no plano") como referência de horários, formatos e assuntos, depois do raio-x da sua conta quando ele existe. Nenhuma conta é copiada nem citada.',
    );
    expect(fonteDoNicho(nicho({ read_at: null, strategist_status: 'esperando', used_by_strategist: false }), AGORA)).toBe(
      'Business Discovery da Meta, ainda sem leitura. O Estrategista usa as contas que estiverem lidas quando começar o calendário; ele não espera a leitura.',
    );
    const a = nicho().accounts[0]!;
    expect(usoDoNicho(nicho({ accounts: [a, { ...a, username: 'smash_da_vila' }, { ...a, username: 'outra.loja', used_by_strategist: false }] }))).toContain(
      'o padrão de 2 contas (as marcadas "Usada no plano")',
    );
    expect(usoDoNicho(nicho({ strategist_status: 'sem_padrao', used_by_strategist: false }))).toBe(
      'O calendário começou antes de alguma conta ficar pronta (lida e com post nos últimos 90 dias): este plano foi montado sem o padrão do nicho.',
    );
    expect(usoDoNicho(nicho({ strategist_status: 'nao_usado', used_by_strategist: false }))).toBe('Este plano foi montado sem o padrão do nicho.');
    // A situação que o servidor venha a ter nunca diz que o padrão foi usado.
    expect(usoDoNicho(nicho({ strategist_status: 'outra_situacao' }))).toBe('Este plano foi montado sem o padrão do nicho.');
  });

  it('os temas das legendas: juntos no bloco (de quantas contas e legendas) e os de cada conta, ou por que não há', () => {
    expect(linhaDosTemas(nicho().themes)).toEqual(['Temas das legendas', 'bastidores da chapa (1 conta, 4 legendas); lançamento de sabor (1 conta, 3 legendas)']);
    expect(linhaDosTemas([{ topic: 'smash na chapa', accounts: 2, posts: 1 }])).toEqual(['Temas das legendas', 'smash na chapa (2 contas, 1 legenda)']);
    expect(linhaDosTemas([])).toBeNull();
    expect(temasDaConta(nicho().accounts[0]!)).toBe('Temas das legendas: bastidores da chapa (4 legendas), lançamento de sabor (3 legendas).');
    expect(temasDaConta({ themes: [{ topic: 'promoção da semana', posts: 1 }], themes_status: 'lidos' })).toBe('Temas das legendas: promoção da semana (1 legenda).');
    // A conta não lida, ou lida antes da parte 2: nada.
    expect(temasDaConta({ themes: null, themes_status: null })).toBeNull();
    const motivos: Record<string, string> = {
      nenhum: 'Nenhum tema ficou: só fica o assunto que se repete em 3 legendas ou mais, sem nome, dado pessoal nem número que elas não tenham.',
      sem_legendas: 'Os posts lidos não têm legenda com texto: nenhum tema para tirar.',
      instrucao: 'Uma legenda trazia ordens para a IA: nada das legendas desta conta foi usado.',
      ia_desligada: 'Os temas não foram lidos: a IA está desligada para a empresa.',
      ia_pausada: 'Os temas não foram lidos: a IA está pausada pela distribuição.',
      sem_rota: 'Os temas não foram lidos: a IA desta tarefa ainda não está liberada.',
      teto: 'Os temas não foram lidos: o teto de gasto de IA foi atingido.',
      limite: 'Os temas não foram lidos: o limite de uso de IA foi atingido.',
      pesquisador_desligado: 'Os temas não foram lidos: o Pesquisador está desligado em Sua equipe.',
      falhou: 'Os temas não foram lidos: a IA não respondeu a tempo ou respondeu fora do formato.',
    };
    for (const [situacao, frase] of Object.entries(motivos)) expect(temasDaConta({ themes: situacao === 'nenhum' ? [] : null, themes_status: situacao })).toBe(frase);
    // `lidos` sem tema diz o mesmo que `nenhum`; a situação nova, pelo código, sem quebrar.
    expect(temasDaConta({ themes: [], themes_status: 'lidos' })).toBe(motivos.nenhum);
    expect(temasDaConta({ themes: null, themes_status: 'nova_situacao' })).toBe('Temas: situação "nova_situacao".');
  });

  it('o que o custo de IA do plano soma: com contas de referência, os temas delas também', () => {
    expect(oQueOCustoSoma(['burguer.rei'])).toBe('o calendário, as trocas e os temas das contas de referência');
    expect(oQueOCustoSoma([])).toBe('o calendário e as trocas');
    expect(oQueOCustoSoma(undefined)).toBe('o calendário e as trocas');
  });

  it('a linha de cada conta lida: os seguidores e os posts do período', () => {
    expect(numerosDaConta(nicho().accounts[0]!)).toBe('12.000 seguidores · 10 posts em 90 dias');
    expect(numerosDaConta(nicho().accounts[1]!)).toBeNull();
  });
});

describe('as telas das contas de referência', () => {
  it('o campo na gaveta: o rótulo ligado, a dica com o que é verdade, "Adicionar", cada conta com "Tirar" e "N de 5"', () => {
    const html = campo(['burguer.rei', 'smash_da_vila']);
    expect(html).toContain('Contas de referência <span class="campo-dica">(opcional)</span>');
    const id = /<input[^>]*id="([^"]+)"/.exec(html)![1]!;
    expect(html).toContain(`<label for="${id}">Conta no Instagram</label>`);
    expect(html).toContain('placeholder="@conta"');
    expect(html).toContain('Business Discovery da Meta');
    // A dica diz o que acontece (PC16, parte 2): os temas pela IA com o custo, o uso no calendário e o que fica guardado.
    expect(html).toContain('e o Pesquisador tira dos textos das legendas os assuntos que se repetem, com a IA: ');
    expect(html).toContain(CUSTO_DOS_TEMAS);
    expect(CUSTO_DOS_TEMAS).toMatch(/^cerca de US\$ \d+,\d{2} por conta, no máximo US\$ \d+,\d{2}$/);
    expect(html).toContain(', somado ao custo do plano. O Estrategista usa esse padrão no calendário como referência, depois do raio-x da sua conta, e ele aparece no resumo do plano.');
    expect(html).toContain('As imagens, os vídeos e as legendas dessas contas não são guardados nem entram no plano ou na sua biblioteca, porque são de outra pessoa: só os temas ficam, por 90 dias.');
    expect(html).not.toContain('ainda não usa esses números');
    expect(html).toContain('aria-label="Tirar @burguer.rei"');
    expect(html).toContain('<span>@smash_da_vila</span>');
    expect(html).toContain('2 de 5.');
    expect(html).toContain('>Adicionar</button>');
  });

  it('cheia: o campo e "Adicionar" desligados e "5 de 5: o máximo"; o erro do campo e o de cada conta ligados aos controles', () => {
    const cheia = campo(['a1', 'a2', 'a3', 'a4', 'a5']);
    expect(cheia).toContain('5 de 5: o máximo.');
    expect(/<input[^>]*disabled/.test(cheia)).toBe(true);
    expect(/<button class="btn" type="button" disabled="">/.test(cheia)).toBe(true);
    const comErro = campo(['casabrasa', 'burguer.rei'], { campo: 'Até 5 contas de referência: tire 1 conta.', porConta: { 0: 'Esta é a conta da própria marca.' } });
    const erroCampo = /<p class="campo-erro" id="([^"]+)">Até 5 contas/.exec(comErro)![1]!;
    expect(comErro).toMatch(new RegExp(`<input[^>]*aria-describedby="[^"]* ${erroCampo}"`));
    expect(comErro).toContain('aria-invalid="true"');
    const erroConta = /<li class="campo-erro" id="([^"]+)"><b>@casabrasa:<\/b> Esta é a conta da própria marca.<\/li>/.exec(comErro)![1]!;
    expect(comErro).toContain(`aria-label="Tirar @casabrasa" aria-describedby="${erroConta}"`);
    expect(comErro).toContain('class="p51-ref p51-ref--erro"');
    expect(comErro).not.toContain('aria-label="Tirar @burguer.rei" aria-describedby');
  });

  it('a gaveta: sem a função, sem o campo; com ela, o campo começa das contas do último pedido', () => {
    const base = { brandId: MARCA, hoje: HOJE, vigente: null, base: null, podeVerMarca: false, aoFechar: nada, aoPedir: nada };
    const sem1 = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { ...base, ultimo: plano({ reference_accounts: ['burguer.rei'] }) })));
    expect(sem1).not.toContain('Contas de referência');
    const com = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { ...base, criacaoIa: true, ultimo: plano({ reference_accounts: ['burguer.rei'] }) })));
    expect(com).toContain('Contas de referência');
    expect(com).toContain('aria-label="Tirar @burguer.rei"');
    expect(com).toContain('1 de 5.');
    // O campo fica por último, depois de "Onde sai".
    expect(com.indexOf('Contas de referência')).toBeGreaterThan(com.indexOf('Onde sai'));
  });

  it('"O padrão do nicho": os números escritos, a fonte, e cada conta com a situação e o que fazer (Contas conectadas na sem permissão)', () => {
    const html = sem(renderToStaticMarkup(createElement(PadraoDoNicho, { nicho: nicho(), agora: AGORA })));
    expect(html).toContain('<h3 class="p47-sub-t" id="p51-nicho-t">O padrão do nicho</h3>');
    expect(html).toContain('Business Discovery da Meta, lido hoje, 15:10.');
    expect(html).toContain('<dt>Formatos</dt><dd>Reels 40% (4), carrosséis 30% (3), foto 10% (1)</dd>');
    expect(html).toContain('<dt>Hashtags mais usadas</dt><dd>#smash (7), #artesanal (4)</dd>');
    expect(html).toContain('<b>@burguer.rei</b><span class="st st--concluido">Lida</span>');
    expect(html).toContain('12.000 seguidores · 10 posts em 90 dias');
    expect(html).toContain('<b>@pessoal.123</b><span class="st st--perigo">Não encontrada</span>');
    expect(html).toContain('<b>@smash_da_vila</b><span class="st st--espera">Na fila</span>');
    expect(html).toContain('<a href="/contas">Abrir Contas conectadas</a>');
    expect(html.match(/Abrir Contas conectadas/g)).toHaveLength(1);
    // PC16, parte 2: os temas juntos no bloco, os de cada conta, "Usada no plano" só na conta usada e o uso na fonte.
    expect(html).toContain('<dt>Temas das legendas</dt><dd>bastidores da chapa (1 conta, 4 legendas); lançamento de sabor (1 conta, 3 legendas)</dd>');
    expect(html).toContain('<b>@burguer.rei</b><span class="st st--concluido">Lida</span><span class="st st--info">Usada no plano</span></span>');
    expect(html.match(/Usada no plano<\/span>/g)).toHaveLength(1);
    expect(html).toContain('<span class="p51-nicho-txt">Temas das legendas: bastidores da chapa (4 legendas), lançamento de sabor (3 legendas).</span>');
    expect(html).toContain('O Estrategista usou no calendário o padrão de 1 conta (a marcada &quot;Usada no plano&quot;) como referência');
    // A conta lida sem temas diz por quê; o plano que começou antes de alguma conta ficar pronta diz que não usou.
    const semTemas = sem(
      renderToStaticMarkup(
        createElement(PadraoDoNicho, {
          nicho: nicho({
            accounts: [{ ...nicho().accounts[0]!, themes: null, themes_status: 'instrucao', used_by_strategist: false }, nicho().accounts[1]!],
            themes: [],
            strategist_status: 'sem_padrao',
            used_by_strategist: false,
          }),
          agora: AGORA,
        }),
      ),
    );
    expect(semTemas).toContain('<span class="p51-nicho-txt">Uma legenda trazia ordens para a IA: nada das legendas desta conta foi usado.</span>');
    expect(semTemas).not.toContain('Usada no plano</span>');
    expect(semTemas).not.toContain('<dt>Temas das legendas</dt>');
    expect(semTemas).toContain('<dt>Formatos</dt>');
    expect(semTemas).toContain('este plano foi montado sem o padrão do nicho.');
    // Sem nenhuma lida: o aviso no lugar dos números.
    const semLida = sem(
      renderToStaticMarkup(
        createElement(PadraoDoNicho, {
          nicho: nicho({ pattern: null, themes: [], read_at: null, strategist_status: 'esperando', used_by_strategist: false, accounts: [nicho().accounts[1]!] }),
          agora: AGORA,
        }),
      ),
    );
    expect(semLida).toContain('Nenhuma conta lida ainda');
    expect(semLida).not.toContain('<dt>Formatos</dt>');
    expect(semLida).not.toContain('Temas das legendas');
    expect(semLida).toContain('ele não espera a leitura.');
  });

  it('no cartão da Agenda, o plano montando com contas traz a linha do andamento; sem contas, nada', () => {
    const lista = (p: ContentPlan): ContentPlansResponse => ({ brand_id: MARCA, availability: { status: 'disponivel' }, plans: [p], generated_at: AGORA.toISOString() });
    const desenhar = (p: ContentPlan, n: ContentPlanNiche | null) => {
      const estado = estadoDoCartao(lista(p));
      if (estado.tipo === 'desligado') throw new Error('desligado');
      return sem(renderToStaticMarkup(createElement(CartaoDoPlanoVista, { estado, podeOperar: true, podeAprovar: true, agora: AGORA, nicho: n })));
    };
    const montando = plano({ status: 'montando', reference_accounts: ['burguer.rei', 'smash_da_vila', 'pessoal.123', 'outra.loja', 'nao.existe'] });
    expect(desenhar(montando, nicho())).toContain('As 5 contas de referência: 1 lida, 1 na fila e 3 com problema.');
    expect(desenhar(montando, null)).toContain('As 5 contas de referência: o Liame lê os números públicos e os temas das legendas delas pela Meta.');
    expect(desenhar(plano({ status: 'montando' }), null)).not.toContain('contas de referência');
  });

  it('na página do plano: a faixa do montando com o andamento; o resumo com "O padrão do nicho" e as contas no pedido', () => {
    const d = (p: Partial<ContentPlan>, n?: ContentPlanNiche, items: ContentPlanItem[] = []): ContentPlanDetailResponse => ({ plan: plano(p), items, content_hash: 'a'.repeat(64), ...(n ? { niche: n } : {}) });
    const cru = (det: ContentPlanDetailResponse) =>
      renderToStaticMarkup(
        createElement(ModoProvider, {
          inicial: 'pro',
          children: createElement(CalendarioConteudo, {
            d: det,
            hoje: HOJE,
            agora: AGORA,
            podeOperar: true,
            podeAprovar: true,
            nomesDosProdutos: new Map(),
            semana: 1,
            ocupado: null,
            mudou: false,
            erroDoPlano: null,
            confirmando: null,
            aberto: null,
            trocando: null,
            aoSemana: nada,
            aoAbrir: nada,
            aoTrocar: nada,
            aoTirar: nada,
            aoVoltar: nada,
            aoAprovar: nada,
            aoPerguntar: nada,
            aoConfirmar: nada,
            aoDesistir: nada,
          }),
        }),
      );
    const desenhar = (det: ContentPlanDetailResponse) => sem(cru(det));
    const contas = ['burguer.rei', 'smash_da_vila', 'pessoal.123', 'outra.loja', 'nao.existe'];
    const montando = desenhar(d({ status: 'montando', reference_accounts: contas }, nicho()));
    expect(montando).toContain('As 5 contas de referência: 1 lida, 1 na fila e 3 com problema.');
    expect(montando).toContain('O padrão do nicho');
    expect(montando).toContain('<dt>Contas de referência</dt><dd>@burguer.rei, @smash_da_vila, @pessoal.123, @outra.loja, @nao.existe</dd>');
    // Cada @ do pedido com a quebra depois de "." e "_" (a medida em 375 px partia "artes/anal" no meio).
    expect(cru(d({ reference_accounts: contas }, nicho()))).toContain('<dd>@burguer.<wbr/>rei, @smash_<wbr/>da_<wbr/>vila, @pessoal.<wbr/>123, @outra.<wbr/>loja, @nao.<wbr/>existe</dd>');
    const semContas = desenhar(d({}));
    expect(semContas).not.toContain('O padrão do nicho');
    expect(semContas).not.toContain('Contas de referência');
    // O custo de IA do plano soma a leitura dos temas quando há contas de referência (PC16, parte 2).
    const custo = (det: ContentPlanDetailResponse) => /Custo de IA até aqui<\/span><span class="p47-num-v">[^<]*<\/span><span class="p47-num-o">([^<]*)</.exec(desenhar(det))?.[1];
    expect(custo(d({ reference_accounts: contas, ai_cost_usd: 0.05 }, nicho(), [ITEM]))).toBe('o calendário, as trocas e os temas das contas de referência');
    expect(custo(d({ ai_cost_usd: 0.05 }, undefined, [ITEM]))).toBe('o calendário e as trocas');
    expect(custo(d({ reference_accounts: contas }, nicho(), [ITEM]))).toBe('o Estrategista ainda não foi chamado');
  });

  it('o @ quebra só depois de "." e "_" (a coluna estreita não parte a palavra no meio): no campo, no erro da conta e no nicho', () => {
    expect(renderToStaticMarkup(createElement(ArrobaDaConta, { conta: 'hamburgueria.artesanal_bhz2026' }))).toBe('@hamburgueria.<wbr/>artesanal_<wbr/>bhz2026');
    expect(renderToStaticMarkup(createElement(ArrobaDaConta, { conta: 'casabrasa' }))).toBe('@casabrasa');
    const doCampo = renderToStaticMarkup(createElement(CampoDasContas, { contas: ['smash_da_vila'], erros: { campo: null, porConta: { 0: 'Esta é a conta da própria marca.' } }, desligado: false, aoMudar: nada }));
    expect(doCampo).toContain('<span>@smash_<wbr/>da_<wbr/>vila</span>');
    expect(doCampo).toContain('<b>@smash_<wbr/>da_<wbr/>vila:</b> Esta é a conta da própria marca.');
    expect(doCampo).toContain('aria-label="Tirar @smash_da_vila"');
    const doNicho = renderToStaticMarkup(createElement(PadraoDoNicho, { nicho: nicho(), agora: AGORA }));
    expect(doNicho).toContain('<b>@burguer.<wbr/>rei</b>');
    expect(doNicho).toContain('<b>@smash_<wbr/>da_<wbr/>vila</b>');
  });
});
