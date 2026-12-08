import type { AutonomyItem, AutonomyResponse, TeamActivityItem, TeamActivityResponse, TeamMember, TeamResponse, TeamShadowDecision, TeamShadowResponse } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ConversaProvider } from '@/components/conversa/contexto';
import type { Historico } from '@/components/equipe/bloco-historico';
import { EquipeConteudo } from '@/components/equipe/equipe-conteudo';
import {
  acaoDa,
  acertoDo,
  agoraDoCriativo,
  agoraDoCrm,
  agoraDoSocial,
  aindaNaoLigado,
  alvoDe,
  atividadeDo,
  avisosDa,
  crmNaoLigado,
  custoDo,
  custoNaTela,
  dataDe,
  diaDaLoja,
  diaDoPost,
  emReais,
  fichaDo,
  fraseDaSombra,
  gruposDa,
  historicoDo,
  linhaDaSombra,
  mesDe,
  modoDo,
  notaDaCotacao,
  perguntaSobre,
  podeConversarSobre,
  porcento,
  portoesDe,
  quandoNaFrase,
  rodadaDa,
  seloDaIa,
  situacaoDo,
  socialNaoLigado,
  trabalhosDoSocial,
  trouxeDoCrm,
  usdDeMicros,
} from '@/components/equipe/textos';
import { itensVisiveis, NAVEGACAO, temModos, tituloDa } from '@/components/shell/navegacao';
import { BEBIDA_NO_CRIATIVO_PRO, type BebidaNaEquipe, MENSAGENS_SEM_BEBIDA, SOCIAL_SEM_BEBIDA } from '@/components/criativos/bebida-textos';
import { quandoComHora } from '@/lib/formato';
import type { Modo } from '@/lib/modo';

// "Sua equipe" (A3 · P7, aprovado em 03/10/2026; mockups/prototipo-equipe.html): as frases e os números saem do que a
// API manda (`/v1/team`, `/v1/team/members/:key/activity`, `/v1/team/shadow` e `/v1/autonomy`); a tela é desenhada
// pelo mesmo componente do navegador.

const AGORA = new Date('2026-10-03T17:40:00Z');
const nbsp = (s: string) => s.replaceAll('R$ ', `R$${String.fromCharCode(160)}`).replaceAll('US$ ', `US$${String.fromCharCode(160)}`);
const uuid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PTAX = { rate: '5.2238', date: '2026-10-02', source: 'bcb_ptax_venda' };
const stat = (key: string, value: number | string, unit = 'qtd') => ({ key, value: String(value), unit });

const membro = (key: string, over: Partial<TeamMember> = {}): TeamMember => ({
  key,
  kind: ['relatorios', 'compliance', 'trafego'].includes(key) ? 'regra' : 'ia',
  status: key === 'trafego' ? 'sombra' : 'ativo',
  working_now: false,
  can_pause: key !== 'compliance',
  paused: null,
  cost: { usd_micros: '0', calls: 0 },
  stats: [],
  ...over,
});

function equipe(over: Partial<TeamResponse> = {}, membros: Record<string, Partial<TeamMember>> = {}): TeamResponse {
  return {
    brand_id: uuid(1),
    month: { from: '2026-10-01', to: '2026-10-31', timezone: 'America/Sao_Paulo' },
    ai: { enabled: true, spent_usd_micros: '4340000', ceiling_usd_micros: '20000000', band: 'livre' },
    usd_brl: PTAX,
    stop: null,
    members: ['lia', 'analista', 'relatorios', 'compliance', 'estrategista', 'pesquisador', 'trafego'].map((k) => membro(k, membros[k])),
    can_manage: true,
    can_stop: true,
    generated_at: AGORA.toISOString(),
    ...over,
  };
}

const item = (over: Partial<TeamActivityItem>): TeamActivityItem => ({
  at: '2026-10-03T15:00:00.000Z',
  kind: 'respondeu',
  subject: null,
  detail: null,
  period: null,
  count: null,
  rules: [],
  by: null,
  mine: false,
  feedback: null,
  ...over,
});

const decisao = (over: Partial<TeamShadowDecision> = {}): TeamShadowDecision => ({
  id: uuid(50),
  decided_on: '2026-10-03',
  campaign: { id: uuid(60), name: 'Delivery noite', provider: 'meta_ads' },
  tool: 'orcamento_reduzir',
  percent: 20,
  confidence_pct: '76.0',
  status: 'aberta',
  evaluate_on: '2026-10-10',
  human_action: null,
  human_action_on: null,
  agreement: null,
  regret_label: null,
  regret_micros: null,
  ...over,
});

const LIMITES = { sample_size: 30, agreement_min_pct: 80, worse_max_pct: 10, regret_max_micros: '0', confidence_min_pct: 70, sample_after_rejection: 30 };

const autonomiaItem = (over: Partial<AutonomyItem> = {}): AutonomyItem => ({
  connected_account_id: uuid(70),
  provider: 'meta_ads',
  account_name: 'CA - Mister Burguer',
  tool: 'orcamento_reduzir',
  action: 'orcamento.reduzir',
  mode: 'SHADOW',
  mode_source: { policy: 'padrao', version: null },
  readiness: { computed_on: '2026-10-03', rule_version: 1, sample_size: 22, agreement_pct: '86.0', worse_pct: '5.0', regret_sum_micros: '-41200000', confidence_avg_pct: '76.4', missing: ['amostra'] },
  proposal: null,
  ...over,
});

const autonomia = (items: AutonomyItem[], podeDecidir = true): AutonomyResponse => ({ brand_id: uuid(1), items, thresholds: LIMITES, can_decide: podeDecidir, generated_at: AGORA.toISOString() });
const sombra = (items: TeamShadowDecision[], over: Partial<TeamShadowResponse> = {}): TeamShadowResponse => ({
  brand_id: uuid(1),
  rule_version: 1,
  last_run: { on: '2026-10-03', status: 'feito', at: '2026-10-03T09:31:00.000Z' },
  items,
  has_more: false,
  generated_at: AGORA.toISOString(),
  ...over,
});

const nada = () => {};
function desenhar(over: {
  t?: TeamResponse;
  autonomia?: AutonomyResponse | null;
  sombra?: TeamShadowResponse | null;
  historicos?: Record<string, Historico>;
  escolhido?: string;
  modo?: Modo;
  parando?: boolean;
  desligando?: string | null;
  recusando?: string | null;
  /** A pessoa conversa com a LIA (o painel do shell em volta da tela). */
  comConversa?: boolean;
  /** O anúncio de bebida da marca (X10, P53). */
  bebida?: BebidaNaEquipe | null;
}): string {
  const dentro = (tela: ReturnType<typeof createElement>) => (over.comConversa ? createElement(ConversaProvider, { disponivel: true, children: tela }) : tela);
  return renderToStaticMarkup(
    dentro(createElement(EquipeConteudo, {
      t: over.t ?? equipe(),
      autonomia: over.autonomia === undefined ? autonomia([]) : over.autonomia,
      sombra: over.sombra === undefined ? sombra([]) : over.sombra,
      historicos: over.historicos ?? {},
      escolhido: over.escolhido ?? 'lia',
      mostraDetalhe: false,
      modo: over.modo ?? 'lite',
      agora: AGORA,
      nomeDaMarca: 'Mister Burgers',
      bebida: over.bebida,
      topo: { ocupado: null, parando: over.parando ?? false, aoPedirParada: nada, aoParar: nada, aoRetomar: nada },
      membro: { ocupado: null, desligando: over.desligando ?? null, aoPedirDesligar: nada, aoDesligar: nada, aoLigar: nada, aoIrParaPro: nada, aoRecarregarHistorico: nada },
      prontidao: { ocupado: null, recusando: over.recusando ?? null, aoAprovar: nada, aoPedirRecusa: nada, aoRecusar: nada, aoVoltarParaSombra: nada, linha: null, voltando: null, aoEscolherLinha: nada, aoPedirVolta: nada },
      quem: { souDono: true, podePedir: true },
      aoEscolher: nada,
      aoVoltar: nada,
    })),
  );
}
const historico = (items: TeamActivityItem[], hasMore = false): Historico => ({
  tipo: 'ok',
  dados: { brand_id: uuid(1), member: 'analista', since: '2026-07-05T17:40:00.000Z', items, has_more: hasMore, generated_at: AGORA.toISOString() } satisfies TeamActivityResponse,
});

describe('Sua equipe: o custo de IA em reais pela cotação de referência (D-A3-14)', () => {
  it('dólar em reais só com inteiros, igual ao servidor; sem cotação, a tela mostra o dólar', () => {
    expect(emReais(4_340_000n, '5.2238')).toBe(22_671_292n);
    expect(emReais(1n, '5.5')).toBe(6n);
    expect(usdDeMicros('4340000')).toBe(nbsp('US$ 4,34'));
    expect(usdDeMicros('1234567890')).toBe(nbsp('US$ 1.234,57'));
    expect(custoNaTela('4340000', PTAX)).toBe(nbsp('R$ 22,67'));
    expect(custoNaTela('4340000', null)).toBe(nbsp('US$ 4,34'));
  });

  it('a tela diz de onde vem o valor em reais: a fonte, o dia e a cotação', () => {
    expect(notaDaCotacao(PTAX)).toBe(nbsp('Valor aproximado em reais, pela PTAX de venda do Banco Central de 02/10/2026 (US$ 1 = R$ 5,2238). O custo e o teto de IA são medidos em dólar.'));
    expect(notaDaCotacao({ ...PTAX, rate: '5.0' })).toContain(nbsp('R$ 5,0000'));
    expect(notaDaCotacao(null)).toBeNull();
    expect(seloDaIa(equipe())).toBe(nbsp('IA em outubro: R$ 22,67 de R$ 104,48'));
    expect(seloDaIa(equipe({ usd_brl: null }))).toBe(nbsp('IA em outubro: US$ 4,34 de US$ 20,00'));
  });

  it('datas do calendário, sem fuso no meio', () => {
    expect(mesDe('2026-10-01')).toBe('outubro');
    expect(dataDe('2026-10-02')).toBe('02/10/2026');
    expect(diaDaLoja('2026-10-03', AGORA)).toBe('hoje');
    expect(diaDaLoja('2026-09-27', AGORA)).toBe('27/09');
    // O instante dentro de uma frase: hoje e ontem sem o "em".
    expect(quandoNaFrase('2026-10-03T15:00:00.000Z', AGORA)).toMatch(/^hoje, \d\d:\d\d$/);
    expect(quandoNaFrase('2026-09-30T15:00:00.000Z', AGORA)).toMatch(/^em 30\/09, \d\d:\d\d$/);
  });
});

describe('Sua equipe: a situação, o modo e os grupos da lista', () => {
  it('o selo de cada situação', () => {
    expect(situacaoDo(membro('lia')).rotulo).toBe('Online');
    expect(situacaoDo(membro('relatorios')).rotulo).toBe('Em espera');
    expect(situacaoDo(membro('estrategista', { working_now: true }))).toMatchObject({ rotulo: 'Trabalhando', classe: 'st st--trabalhando' });
    expect(situacaoDo(membro('trafego')).rotulo).toBe('Em sombra');
    expect(situacaoDo(membro('lia', { status: 'parado' })).rotulo).toBe('Parado');
    expect(situacaoDo(membro('pesquisador', { status: 'desligado' })).rotulo).toBe('Desligado');
    expect(situacaoDo(membro('lia', { status: 'desligado_pela_liame' }))).toMatchObject({ rotulo: 'Desligado pela Liame', ponto: false });
  });

  it('o modo: como cada um trabalha; o Gestor de tráfego mostra Sugerir quando alguma ação foi promovida', () => {
    expect(modoDo(membro('lia'), null).rotulo).toBe('Conversa');
    expect(modoDo(membro('relatorios'), null)).toEqual({ rotulo: 'Auto · relatório', classe: 'modo-chip modo-chip--auto' });
    expect(modoDo(membro('trafego'), [autonomiaItem()]).rotulo).toBe('Sombra');
    expect(modoDo(membro('trafego'), [autonomiaItem({ mode: 'SUGGEST' })]).rotulo).toBe('Sombra e Sugerir');
    expect(modoDo(membro('pesquisador', { status: 'desligado' }), null).rotulo).toBe('Desligado');
  });

  it('os grupos: quem trabalha, quem está em sombra e quem a empresa desligou', () => {
    const g = gruposDa(equipe({}, { pesquisador: { status: 'desligado' }, lia: { status: 'parado' } }));
    expect(g.ativos.map((m) => m.key)).toEqual(['lia', 'analista', 'relatorios', 'compliance', 'estrategista']);
    expect(g.sombra.map((m) => m.key)).toEqual(['trafego']);
    expect(g.desligados.map((m) => m.key)).toEqual(['pesquisador']);
  });

  it('a linha de cada um na lista: o que fez no mês, ou o que faz', () => {
    expect(atividadeDo(membro('analista', { stats: [stat('explicacoes', 52)] }), 'outubro', AGORA)).toBe('Explicou 52 números em outubro');
    expect(atividadeDo(membro('analista'), 'outubro', AGORA)).toBe('Explica os números quando você pede');
    expect(atividadeDo(membro('compliance', { stats: [stat('textos_conferidos', 138), stat('textos_barrados', 9)] }), 'outubro', AGORA)).toBe('Conferiu 138 textos em outubro e barrou 9');
    expect(atividadeDo(membro('estrategista', { working_now: true }), 'outubro', AGORA)).toBe('Montando um plano');
    expect(atividadeDo(membro('estrategista', { stats: [stat('planos_esperando', 1)] }), 'outubro', AGORA)).toBe('1 plano espera você');
    expect(atividadeDo(membro('trafego', { stats: [stat('recomendacoes', 26)] }), 'outubro', AGORA)).toBe('Recomendou 26 ações em outubro, sem mexer em nada');
    const pausa = { by: { id: uuid(9), name: 'Rodrigo' }, at: '2026-09-30T21:20:00.000Z', reason: null };
    expect(atividadeDo(membro('pesquisador', { status: 'desligado', paused: pausa }), 'outubro', AGORA)).toBe(`Desligado por Rodrigo ${quandoNaFrase(pausa.at, AGORA)}`);
  });
});

describe('Sua equipe: acerto e custo do mês', () => {
  it('o acerto de cada um, contado pelo servidor', () => {
    const analista = membro('analista', { stats: [stat('explicacoes', 41), stat('fez_sentido', 34), stat('discordo', 3), stat('retiradas_na_conferencia', 0)] });
    expect(acertoDo(analista, 'outubro')).toEqual([
      { valor: '34', rotulo: 'de 41 explicações marcadas "Fez sentido" (82%)' },
      { valor: '3', rotulo: '"Discordo", com o motivo' },
      { valor: '0', rotulo: 'respostas retiradas na conferência dos números' },
    ]);
    const compliance = membro('compliance', { stats: [stat('textos_conferidos', 138), stat('textos_barrados', 9)] });
    expect(acertoDo(compliance, 'outubro')).toEqual([
      { valor: '9', rotulo: 'textos barrados em outubro' },
      { valor: '138', rotulo: 'textos conferidos' },
    ]);
    // O Gestor de tráfego mostra a sombra e a prontidão no lugar do acerto.
    expect(acertoDo(membro('trafego'), 'outubro')).toEqual([]);
  });

  it('o custo em reais pela cotação, com o que foi feito; quem trabalha por regra não custa', () => {
    const t = equipe();
    expect(custoDo(membro('analista', { cost: { usd_micros: '1310000', calls: 52 }, stats: [stat('explicacoes', 52)] }), t)).toEqual({ valor: nbsp('R$ 6,84'), rotulo: '52 explicações' });
    expect(custoDo(membro('compliance'), t)).toEqual({ valor: nbsp('R$ 0,00'), rotulo: 'as regras rodam no código' });
    // Com o revisor de IA ligado para a empresa, o custo do Compliance é o dele; as regras seguem sem custo.
    const comRevisor = custoDo(membro('compliance', { cost: { usd_micros: '1310000', calls: 130 } }), t);
    expect(comRevisor).toEqual({ valor: nbsp('R$ 6,84'), rotulo: '130 chamadas ao revisor de IA; as regras rodam no código' });
    expect(custoDo(membro('compliance', { cost: { usd_micros: '0', calls: 1 } }), t).rotulo).toBe('1 chamada ao revisor de IA; as regras rodam no código');
    expect(custoDo(membro('trafego'), t).rotulo).toBe('nesta fase, as recomendações são por regra');
    expect(custoDo(membro('lia', { cost: { usd_micros: '1800000', calls: 61 }, stats: [stat('respostas', 61)] }), equipe({ usd_brl: null }))).toEqual({ valor: nbsp('US$ 1,80'), rotulo: '61 respostas' });
  });
});

describe('Sua equipe: os avisos do topo', () => {
  it('IA desligada, equipe parada pela empresa e pela Liame', () => {
    expect(avisosDa(equipe(), AGORA)).toEqual([]);
    expect(avisosDa(equipe({ ai: { enabled: false, spent_usd_micros: '0', ceiling_usd_micros: '20000000', band: 'livre' } }), AGORA).map((a) => a.titulo)).toEqual(['A IA está desligada nesta empresa']);
    const parada = { id: uuid(80), level: 'tenant', by_company: true, since: '2026-10-03T17:22:00.000Z', reason: 'Equipe parada pela tela Sua equipe.', by: { id: uuid(9), name: 'Rodrigo' } };
    const [daEmpresa] = avisosDa(equipe({ stop: parada }), AGORA);
    expect(daEmpresa).toMatchObject({ tipo: 'perigo', titulo: `A equipe está parada desde ${quandoComHora(parada.since, AGORA)}, por Rodrigo` });
    expect(daEmpresa!.texto).toContain('até você retomar');
    const [daLiame] = avisosDa(equipe({ stop: { ...parada, by_company: false, by: null } }), AGORA);
    expect(daLiame!.titulo).toContain('parada pela Liame');
    expect(daLiame!.texto).toContain('até a Liame retomar');
  });

  it('o teto: a faixa é a pior entre o dia e o mês, e a tela diz qual dos dois passou', () => {
    const peloMes = avisosDa(equipe({ ai: { enabled: true, spent_usd_micros: '14500000', ceiling_usd_micros: '20000000', band: 'alerta' } }), AGORA)[0]!;
    expect(peloMes).toMatchObject({ tipo: 'atencao', titulo: 'O uso de IA de outubro passou de 70% do teto da empresa' });
    expect(peloMes.texto).toContain(nbsp('R$ 75,75 de R$ 104,48 em outubro.'));
    // O mês está folgado: quem passou foi o teto do dia.
    const peloDia = avisosDa(equipe({ ai: { enabled: true, spent_usd_micros: '4340000', ceiling_usd_micros: '20000000', band: 'economico' } }), AGORA)[0]!;
    expect(peloDia.titulo).toBe('O uso de IA de hoje passou de 80% do teto do dia');
    const noTeto = avisosDa(equipe({ ai: { enabled: true, spent_usd_micros: '20000000', ceiling_usd_micros: '20000000', band: 'bloqueado' } }), AGORA)[0]!;
    expect(noTeto).toMatchObject({ tipo: 'perigo', titulo: 'O uso de IA de outubro chegou ao teto da empresa' });
  });
});

describe('Sua equipe: "O que fez" em frases', () => {
  const linha = (over: Partial<TeamActivityItem>) => historicoDo(item(over), AGORA);

  it('a conversa da própria pessoa vem pelo nome; a dos outros, sem o assunto e sem quem perguntou', () => {
    expect(linha({ subject: 'Como foi a semana?', mine: true, by: { id: uuid(9), name: 'Rodrigo' }, feedback: 'fez_sentido' })).toEqual({
      quando: quandoComHora('2026-10-03T15:00:00.000Z', AGORA),
      titulo: 'Respondeu na conversa "Como foi a semana?"',
      texto: 'Com a fonte de cada número. Você marcou "Fez sentido".',
    });
    expect(linha({})).toMatchObject({ titulo: 'Respondeu a uma pergunta', texto: 'Com a fonte de cada número.' });
  });

  it('explicações, revisão, textos barrados e retirados', () => {
    expect(linha({ kind: 'explicou_resultados', mine: true, feedback: 'discordo' })).toMatchObject({ titulo: 'Explicou os resultados', texto: 'Com a fonte de cada número. Você discordou; o motivo ficou guardado.' });
    expect(linha({ kind: 'gerou_revisao', detail: 'lia', period: { from: '2026-09-21', to: '2026-09-27' } })).toMatchObject({ titulo: 'Gerou a revisão de 21/09 a 27/09', texto: 'Com a leitura da LIA.' });
    expect(linha({ kind: 'enviou_revisao', count: 3, period: { from: '2026-09-21', to: '2026-09-27' } })).toMatchObject({ titulo: 'Enviou a revisão de 21/09 a 27/09 por e-mail', texto: 'Para 3 pessoas.' });
    expect(linha({ kind: 'barrou_texto', detail: 'analista', count: 1, rules: ['promessa_de_resultado'] })).toMatchObject({
      titulo: 'Barrou um texto do Analista de dados',
      texto: 'Regra: promessa de resultado. Ele não apareceu: ficou o que o sistema escreve.',
    });
    expect(linha({ kind: 'barrou_texto', detail: 'pesquisador', count: 3, rules: ['dado_pessoal'] }).titulo).toBe('Barrou 3 textos do Pesquisador');
    // O revisor de IA: as categorias dele vêm no campo das regras, e a tela diz o que ele apontou.
    expect(linha({ kind: 'barrou_texto', detail: 'lia', count: 1, rules: ['tom'] })).toMatchObject({
      titulo: 'Barrou um texto da LIA',
      texto: 'O revisor de IA apontou o tom. Ele não apareceu: ficou o que o sistema escreve.',
    });
    expect(linha({ kind: 'barrou_texto', detail: 'estrategista', count: 1, rules: ['tom', 'clareza', 'alegacao'] }).texto).toBe(
      'O revisor de IA apontou o tom, a clareza e uma alegação que ninguém pode provar. Ele não apareceu: ficou o que o sistema escreve.',
    );
    expect(linha({ kind: 'retirada_na_conferencia', detail: 'revisor', count: 1, rules: ['alegacao'] }).texto).toBe(
      'Barrado pelo Compliance. O revisor de IA apontou uma alegação que ninguém pode provar. Ficou o que o sistema escreve.',
    );
    expect(linha({ kind: 'retirada_na_conferencia', detail: 'revisor', count: 1 }).texto).toBe('Barrado pelo revisor de IA. Ficou o que o sistema escreve.');
    expect(linha({ kind: 'retirada_na_conferencia', detail: 'revisor_sem_resposta', count: 1 }).texto).toBe(
      'O revisor de IA não respondeu, e sem a revisão dele o texto não aparece. Ficou o que o sistema escreve.',
    );
    // Categoria que a tela ainda não conhece junto de outra: cai no texto das regras, sem inventar.
    expect(linha({ kind: 'barrou_texto', detail: 'lia', count: 1, rules: ['tom', 'categoria_nova'] }).texto).toBe('Regra: tom, categoria nova. Ele não apareceu: ficou o que o sistema escreve.');
    expect(linha({ kind: 'retirada_na_conferencia', detail: 'numero_fora', count: 1 })).toMatchObject({
      titulo: 'Um texto não passou na conferência',
      texto: 'Citava um número que o sistema não calculou. Ficou o que o sistema escreve.',
    });
  });

  it('planos, páginas, sombra e autonomia; o que a tela não conhece vira uma linha genérica', () => {
    expect(linha({ kind: 'plano_aprovado', subject: 'Smash em dobro', mine: true }).texto).toBe('Você aprovou.');
    expect(linha({ kind: 'plano_recusado', subject: null, by: { id: uuid(8), name: 'Juliana' } })).toMatchObject({ titulo: 'Plano recusado', texto: 'Juliana recusou. Ele guardou o motivo.' });
    expect(linha({ kind: 'montou_plano', subject: 'Smash em dobro', detail: 'oferta', count: 2 }).texto).toBe('Oferta, versão 2. Nada vai ao ar sem a decisão de uma pessoa.');
    expect(linha({ kind: 'leu_pagina', subject: 'exemplo.com.br', detail: 'concorrente', count: 2 })).toMatchObject({
      titulo: 'Leu a página de exemplo.com.br',
      texto: 'Trouxe sugestões para 2 partes de Minha marca. Nada entra sem alguém confirmar.',
    });
    expect(linha({ kind: 'pagina_recusada', detail: 'robots' }).texto).toBe('O site pede para não ser lido por robôs.');
    expect(linha({ kind: 'recomendou', subject: 'Delivery noite', detail: 'orcamento_reduzir', count: 20 })).toMatchObject({
      titulo: 'Recomendou reduzir a verba em 20%: Delivery noite',
      texto: 'Em sombra: nada mudou na plataforma.',
    });
    expect(linha({ kind: 'promocao_aprovada', detail: 'orcamento_reduzir', mine: true }).titulo).toBe('Promoção aprovada: reduzir a verba');
    expect(linha({ kind: 'desligado', by: { id: uuid(8), name: 'Juliana' } }).texto).toBe('Juliana desligou. O histórico ficou guardado.');
    expect(linha({ kind: 'coisa_nova_do_servidor' }).titulo).toBe('Registrou um trabalho');
  });
});

describe('Sua equipe: a sombra e a prontidão do Gestor de tráfego', () => {
  it('cada recomendação na tabela: o que ele faria, o que a pessoa fez e o resultado', () => {
    expect(linhaDaSombra(decisao(), AGORA)).toEqual({ dia: 'hoje', campanha: 'Delivery noite', eleFaria: 'Reduzir a verba em 20%', voceFez: 'Nada ainda', resultado: 'compara em 10/10' });
    expect(linhaDaSombra(decisao({ decided_on: '2026-09-27', human_action: 'reduziu_verba', human_action_on: '2026-09-27', agreement: 'mesma_direcao', evaluate_on: '2026-10-04' }), AGORA)).toMatchObject({
      dia: '27/09',
      voceFez: 'Reduziu a verba no mesmo dia',
      resultado: 'mesma direção · compara em 04/10',
    });
    const avaliada = decisao({ status: 'avaliada', human_action: 'nenhuma', agreement: 'nenhuma', regret_label: 'teria_melhorado', regret_micros: '-18400000' });
    expect(linhaDaSombra(avaliada, AGORA)).toMatchObject({ voceFez: 'Nada', resultado: nbsp('teria rendido R$ 18,40 a mais') });
    expect(linhaDaSombra({ ...avaliada, tool: 'campanha_pausar', percent: null, regret_label: 'teria_piorado', regret_micros: '6100000' }, AGORA)).toMatchObject({
      eleFaria: 'Pausar a campanha',
      resultado: nbsp('teria rendido R$ 6,10 a menos'),
    });
    expect(linhaDaSombra(decisao({ status: 'avaliada', human_action: 'aumentou_verba', human_action_on: '2026-10-05', agreement: 'mesma_direcao', regret_label: 'sem_dado' }), AGORA)).toMatchObject({
      voceFez: 'Aumentou a verba em 05/10',
      resultado: 'mesma direção · sem como comparar',
    });
    expect(linhaDaSombra(decisao({ status: 'descartada' }), AGORA).resultado).toBe('sem como comparar');
    expect(acaoDa('orcamento_aumentar', null)).toBe('aumentar a verba');
  });

  it('a frase do Lite: recomendações do mês, mesma direção e o resultado na soma', () => {
    const escrita = (m: TeamMember) => fraseDaSombra(m, 'outubro').partes.map((p) => p.texto).join('');
    const cheio = membro('trafego', { stats: [stat('recomendacoes', 26), stat('comparaveis', 22), stat('mesma_direcao', 19), stat('arrependimento', '-41200000', 'brl_micros')] });
    expect(escrita(cheio)).toBe(nbsp('Em outubro, ele recomendou 26 ações. Das 22 que já dá para comparar, em 19 você fez o mesmo ou foi na mesma direção. Na soma, as recomendações dele teriam rendido R$ 41,20 a mais do que o que foi feito.'));
    expect(escrita(membro('trafego', { stats: [stat('recomendacoes', 2)] }))).toBe('Em outubro, ele recomendou 2 ações. Ainda não dá para comparar nenhuma: a comparação sai 7 dias depois de cada recomendação.');
    expect(escrita(membro('trafego'))).toContain('ainda não recomendou nada');
  });

  it('a última rodada: o dia, a versão das regras e o que foi registrado', () => {
    const r = rodadaDa(sombra([decisao(), decisao({ id: uuid(51), decided_on: '2026-09-27' })]), AGORA)!;
    expect(r).toMatchObject({ dia: 'hoje', nota: 'regras da sombra, versão 1', aviso: null });
    expect(r.passos[2]!.texto).toBe('Registrou 1 recomendação, sem mexer em nada');
    expect(rodadaDa(sombra([], { last_run: { on: '2026-10-02', status: 'dado_velho', at: '2026-10-03T09:31:00.000Z' } }), AGORA)).toMatchObject({ dia: '02/10', aviso: expect.stringContaining('os dados das contas não estavam em dia') });
    expect(rodadaDa(sombra([], { last_run: null }), AGORA)).toBeNull();
  });

  it('os cinco portões, com o valor de agora e o que falta', () => {
    const a = autonomiaItem();
    expect(alvoDe(a)).toBe('Meta Ads · Reduzir a verba');
    expect(portoesDe(a, LIMITES).map((p) => [p.chave, p.valor, p.passou])).toEqual([
      ['amostra', '22 de 30', false],
      ['concordancia', '86% (mín. 80%)', true],
      ['piora', '5% (máx. 10%)', true],
      ['arrependimento', nbsp('R$ 41,20 melhor que você'), true],
      ['confianca', '76,4% (mín. 70%)', true],
    ]);
    // Antes da primeira decisão avaliada não há retrato: nenhum portão passou.
    expect(portoesDe(autonomiaItem({ readiness: null }), LIMITES).every((p) => !p.passou)).toBe(true);
    expect(porcento(null)).toBe('—');
  });
});

describe('Sua equipe: a tela', () => {
  it('Lite: a lista em grupos, o detalhe do escolhido, o custo em reais com a fonte e só o acontecimento mais recente', () => {
    const t = equipe({}, { analista: { cost: { usd_micros: '1310000', calls: 52 }, stats: [stat('explicacoes', 52), stat('fez_sentido', 34), stat('discordo', 3)] } });
    const html = desenhar({
      t,
      escolhido: 'analista',
      historicos: { analista: historico([item({ kind: 'explicou_resultados', mine: true, feedback: 'fez_sentido' }), item({ kind: 'explicou_aviso', at: '2026-10-02T12:00:00.000Z' })]) },
    });
    expect(html).toContain('Trabalhando para você');
    expect(html).toContain('Chegam nas próximas fases');
    // O Criativo (P12), o CRM e mensageria (P16) e o Social media (P21) saíram das próximas fases: a que falta é a A8.
    expect(html).toContain('Na fase A8');
    expect(html).not.toContain('Na fase A4');
    expect(html).not.toContain('Na fase A5');
    expect(html).not.toContain('Na fase A6');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('Modo: Explica');
    expect(html).toContain('Custo em outubro');
    expect(html).toContain(nbsp('R$ 6,84'));
    expect(html).toContain('PTAX de venda do Banco Central de 02/10/2026');
    expect(html).toContain('Modelos de IA: automático');
    expect(html).toContain('Explicou os resultados');
    // No Lite, só o mais recente, com o caminho para o resto.
    expect(html).not.toContain('Explicou um aviso da Atenção');
    expect(html).toContain('Ver tudo no Pro');
    expect(html).toContain('Desligar este funcionário');
    expect(html).toContain('Parar a equipe');
  });

  it('Pro: o histórico inteiro; o Compliance não desliga; quem só vê não tem os botões', () => {
    const html = desenhar({
      modo: 'pro',
      escolhido: 'analista',
      historicos: { analista: historico([item({ kind: 'explicou_resultados' }), item({ kind: 'explicou_aviso', at: '2026-10-02T12:00:00.000Z' })], true) },
    });
    expect(html).toContain('Explicou um aviso da Atenção');
    expect(html).toContain('Aqui estão os 2 acontecimentos mais recentes dos últimos 90 dias.');
    expect(html).not.toContain('Modelos de IA: automático');
    expect(desenhar({ escolhido: 'compliance' })).toContain('O Compliance não desliga');
    const soVe = desenhar({ t: equipe({ can_manage: false, can_stop: false }), escolhido: 'analista' });
    expect(soVe).not.toContain('Desligar este funcionário');
    expect(soVe).not.toContain('Parar a equipe');
  });

  it('confirmações na linha: parar a equipe e desligar um funcionário, com o motivo opcional', () => {
    const parar = desenhar({ parando: true });
    expect(parar).toContain('Para todos os funcionários de IA agora, em todas as marcas da empresa.');
    expect(parar).toContain('btn--perigo-cheio');
    const desligar = desenhar({ escolhido: 'pesquisador', desligando: 'pesquisador' });
    expect(desligar).toContain('Desligar Pesquisador nesta marca? Ele para de trabalhar e de custar; o histórico fica guardado.');
    expect(desligar).toContain('Motivo (opcional)');
  });

  it('equipe parada, IA desligada e funcionário desligado', () => {
    const parada = { id: uuid(80), level: 'tenant', by_company: true, since: '2026-10-03T17:22:00.000Z', reason: 'x', by: { id: uuid(9), name: 'Rodrigo' } };
    const parado = desenhar({ t: equipe({ stop: parada }, { lia: { status: 'parado' } }) });
    expect(parado).toContain('A equipe está parada desde');
    expect(parado).toContain('Retomar a equipe');
    expect(parado).not.toContain('eqp-bt-parar');
    const semIa = desenhar({ t: equipe({ ai: { enabled: false, spent_usd_micros: '0', ceiling_usd_micros: '20000000', band: 'livre' } }, { lia: { status: 'desligado_pela_liame' } }) });
    expect(semIa).toContain('A IA está desligada nesta empresa');
    expect(semIa).toContain('Desligado pela Liame');
    expect(semIa).not.toContain('Parar a equipe');
    expect(semIa).not.toContain('Desligar este funcionário');
    const pausa = { by: { id: uuid(9), name: 'Rodrigo' }, at: '2026-09-30T21:20:00.000Z', reason: 'não quero que ele leia o site dos concorrentes por enquanto' };
    const desligado = desenhar({ t: equipe({}, { pesquisador: { status: 'desligado', paused: pausa } }), escolhido: 'pesquisador' });
    expect(desligado).toContain('Desligados');
    expect(desligado).toContain('Desligado por Rodrigo em');
    expect(desligado).toContain('Motivo: &quot;não quero que ele leia o site dos concorrentes por enquanto&quot;');
    expect(desligado).toContain('Ligar de novo');
    expect(desligado).toContain('Modo: Desligado');
  });

  it('funcionário de uma fase seguinte: entra depois, não trabalha ainda', () => {
    const html = desenhar({ escolhido: 'cro' });
    expect(html).toContain('Ele entra na fase <b>A8</b> do roadmap. Até lá, não trabalha para a Mister Burgers.');
    expect(html).not.toContain('O que fez');
  });

  it('Gestor de tráfego no Lite: a frase da sombra e o que falta; no Pro, a rodada, a tabela e os portões', () => {
    const t = equipe({}, { trafego: { stats: [stat('recomendacoes', 26), stat('comparaveis', 22), stat('mesma_direcao', 19), stat('arrependimento', '-41200000', 'brl_micros')] } });
    const a = autonomia([autonomiaItem(), autonomiaItem({ tool: 'campanha_pausar', action: 'campanha.pausar', readiness: null })]);
    const s = sombra([decisao()]);
    const lite = desenhar({ t, autonomia: a, sombra: s, escolhido: 'trafego' });
    expect(lite).toContain('Em outubro, ele recomendou ');
    expect(lite).toContain('<b>Ainda não.</b>');
    // Só a amostra falta: quatro portões passaram.
    expect(lite).toContain('4 de 5');
    expect(lite).toContain('faltam <b>8</b> decisões comparáveis');
    expect(lite).not.toContain('<table');
    expect(lite).toContain('Nunca, nesta fase:');
    const pro = desenhar({ t, autonomia: a, sombra: s, escolhido: 'trafego', modo: 'pro' });
    expect(pro).toContain('Rodada de hoje');
    expect(pro).toContain('Recomendações em sombra, o que você fez e o resultado');
    expect(pro).toContain('Prontidão por conta e por ação');
    expect(pro).toContain('aria-label="4 de 5 portões"');
    expect(pro).toContain('Falta:');
    expect(pro).toContain('Meta Ads · Pausar a campanha');
  });

  it('a promoção: a proposta com aprovar e recusar; aprovada, com o caminho de volta; quem não decide só lê', () => {
    const proposta = { id: uuid(90), status: 'pendente', from_mode: 'SHADOW' as const, to_mode: 'SUGGEST' as const, sample_size: 31, proposed_at: '2026-10-03T09:31:00.000Z', decided_by: null, decided_at: null, policy_version: null, undone_by: null, undone_at: null, reason: null, next_sample_size: null };
    const pronto = autonomiaItem({ readiness: { computed_on: '2026-10-03', rule_version: 1, sample_size: 31, agreement_pct: '84.0', worse_pct: '6.0', regret_sum_micros: '-58900000', confidence_avg_pct: '77.0', missing: [] }, proposal: proposta });
    const pendente = desenhar({ autonomia: autonomia([pronto]), escolhido: 'trafego' });
    expect(pendente).toContain('Proposta do sistema: Meta Ads · Reduzir a verba, de Sombra para Sugerir');
    expect(pendente).toContain('Aprovar a promoção');
    expect(pendente).toContain('Quem decide é você');
    const recusando = desenhar({ autonomia: autonomia([pronto]), escolhido: 'trafego', recusando: proposta.id });
    expect(recusando).toContain('Recusar a promoção? Ele segue em sombra nessa ação.');
    const semDecidir = desenhar({ autonomia: autonomia([pronto], false), escolhido: 'trafego' });
    expect(semDecidir).not.toContain('Aprovar a promoção');
    expect(semDecidir).toContain('Quem decide é o Dono ou o Administrador.');

    const aprovada = { ...proposta, status: 'aprovada', decided_by: { id: uuid(9), name: 'Rodrigo' }, decided_at: '2026-10-03T17:22:00.000Z', policy_version: 2 };
    const emSugerir = desenhar({ autonomia: autonomia([{ ...pronto, mode: 'SUGGEST', mode_source: { policy: 'marca', version: 2 }, proposal: aprovada }]), escolhido: 'trafego' });
    expect(emSugerir).toContain('Meta Ads · Reduzir a verba está em Sugerir');
    expect(emSugerir).toContain('regra de autonomia, versão 2');
    expect(emSugerir).toContain('Voltar para sombra');
    expect(emSugerir).toContain('Modo: Sombra e Sugerir');

    const recusada = { ...proposta, status: 'recusada', decided_by: { id: uuid(9), name: 'Rodrigo' }, decided_at: '2026-10-03T17:22:00.000Z', next_sample_size: 61 };
    const depois = desenhar({ autonomia: autonomia([{ ...pronto, proposal: recusada }]), escolhido: 'trafego' });
    expect(depois).toContain('Promoção recusada por Rodrigo');
    expect(depois).toContain('O sistema só propõe de novo com 61 decisões comparáveis.');
  });

  it('a prontidão e a lista da sombra que não carregaram não derrubam a tela', () => {
    const html = desenhar({ autonomia: null, sombra: null, escolhido: 'trafego', modo: 'pro' });
    expect(html).toContain('Não foi possível carregar a prontidão.');
    expect(html).toContain('Não foi possível carregar a lista das recomendações.');
    expect(desenhar({ escolhido: 'lia', historicos: { lia: { tipo: 'erro' } } })).toContain('Não foi possível carregar o histórico.');
  });
});

describe('menu: "Sua equipe" depois de Resultados e da Verba do mês, para quem acompanha as campanhas, com Lite e Pro', () => {
  const agencia = NAVEGACAO.find((g) => g.id === 'agencia')!;

  it('o item, a permissão e o título', () => {
    const i = agencia.itens.findIndex((x) => x.href === '/equipe');
    expect(agencia.itens.slice(i - 7, i).map((x) => x.href)).toEqual(['/verba', '/mensagens', '/avaliacoes', '/comentarios', '/direct', '/agenda', '/criativos']);
    expect(agencia.itens[i]).toEqual({ href: '/equipe', rotulo: 'Sua equipe', icone: 'users', permissao: 'campanhas.ver', modos: true });
    expect(itensVisiveis(agencia, (p) => p !== 'campanhas.ver', 'lite').map((x) => x.href)).not.toContain('/equipe');
    expect(tituloDa('/equipe')).toBe('Sua equipe');
    expect(temModos('/equipe', () => true)).toBe(true);
  });
});

describe('Sua equipe: "Conversar sobre ele" (P7)', () => {
  it('a pergunta que abre a conversa já fala do funcionário, com o nome da tela', () => {
    expect(perguntaSobre('analista')).toBe('Quero falar sobre o trabalho do Analista de dados: o que ele fez este mês?');
    expect(perguntaSobre('relatorios')).toBe('Quero falar sobre o trabalho de Relatórios: o que ele fez este mês?');
    expect(perguntaSobre('trafego')).toBe('Quero falar sobre o trabalho do Gestor de tráfego: o que ele fez este mês?');
  });

  it('o botão aparece para quem conversa com a LIA, com ela ativa; sobre a própria LIA, não', () => {
    const t = equipe();
    expect(podeConversarSobre('analista', t, true)).toBe(true);
    expect(podeConversarSobre('compliance', t, true)).toBe(true);
    expect(podeConversarSobre('lia', t, true)).toBe(false);
    // Sem a conversa (quem não tem `conversa.usar`, ou fora do shell), com a IA desligada ou com a LIA desligada nesta marca.
    expect(podeConversarSobre('analista', t, false)).toBe(false);
    expect(podeConversarSobre('analista', equipe({ ai: { ...t.ai, enabled: false } }), true)).toBe(false);
    expect(podeConversarSobre('analista', equipe({}, { lia: { status: 'desligado' } }), true)).toBe(false);
  });

  it('na tela: ao lado de desligar; no Compliance, antes da nota; sem a conversa, a tela fica como era', () => {
    const analista = desenhar({ escolhido: 'analista', comConversa: true });
    expect(analista).toContain('id="eqp-bt-conversar"');
    expect(analista).toContain('Conversar sobre ele');
    expect(analista.indexOf('Conversar sobre ele')).toBeLessThan(analista.indexOf('Desligar este funcionário'));
    const compliance = desenhar({ escolhido: 'compliance', comConversa: true });
    expect(compliance.indexOf('Conversar sobre ele')).toBeLessThan(compliance.indexOf('O Compliance não desliga'));
    expect(desenhar({ escolhido: 'lia', comConversa: true })).not.toContain('Conversar sobre ele');
    expect(desenhar({ escolhido: 'analista' })).not.toContain('Conversar sobre ele');
    // Confirmando o desligamento, a linha é só da confirmação.
    expect(desenhar({ escolhido: 'analista', comConversa: true, desligando: 'analista' })).not.toContain('Conversar sobre ele');
  });
});

describe('o CRM e mensageria em Sua equipe (A5 · P16, aprovado em 09/10/2026)', () => {
  const RODRIGO = { id: uuid(9), name: 'Rodrigo' };
  /** As mensagens do protótipo: 2 propostas, 1 aprovada e enviada, 1 esperando; 12 pedidos com o cupom, R$ 540,00 no caixa. */
  const MENSAGENS = [stat('mensagens_propostas', 2), stat('mensagens_enviadas', 1), stat('mensagens_recusadas', 0), stat('mensagens_esperando', 1), stat('pedidos_com_cupom', 12), stat('caixa_com_cupom', '540000000', 'brl_micros'), stat('retiradas_na_conferencia', 0)];
  const SEM_MENSAGENS = MENSAGENS.map((s) => stat(s.key, 0, s.unit));
  const com = (chave: string, valor: number | string) => MENSAGENS.map((s) => (s.key === chave ? stat(chave, valor, s.unit) : s));
  const crm = (over: Partial<TeamMember> = {}): TeamMember => membro('crm', { stats: MENSAGENS, in_progress: null, blocked_by: null, cost: { usd_micros: '17000', calls: 2 }, ...over });
  const comCrm = (over: Partial<TeamMember> = {}, daEquipe: Partial<TeamResponse> = {}): TeamResponse => {
    const t = equipe(daEquipe);
    return { ...t, members: [...t.members, crm(over)] };
  };
  const nomes = (ms: TeamMember[]) => ms.map((m) => m.key);
  const frase = (m: TeamMember, t = comCrm()) => {
    const a = agoraDoCrm(m, t);
    return { faixa: a.faixa, titulo: a.bloco?.titulo ?? null, texto: a.bloco ? a.bloco.frase.map((x) => x.texto).join('') : null, aprovacoes: a.bloco?.aprovacoes ?? null };
  };

  it('sai de "Chegam nas próximas fases" e entra com quem trabalha; desligado, ou ainda não ligado pela Liame, fica com os desligados', () => {
    expect(nomes(gruposDa(comCrm()).ativos)).toEqual(['lia', 'analista', 'relatorios', 'compliance', 'estrategista', 'pesquisador', 'crm']);
    expect(nomes(gruposDa(comCrm({ status: 'desligado' })).desligados)).toEqual(['crm']);
    // A IA está ligada e as chaves dele, não: fica com os desligados, com o selo da Liame.
    const naoLigado = comCrm({ status: 'desligado_pela_liame' });
    expect(nomes(gruposDa(naoLigado).desligados)).toEqual(['crm']);
    expect(nomes(gruposDa(naoLigado).ativos)).not.toContain('crm');
    expect([crmNaoLigado(crm({ status: 'desligado_pela_liame' }), naoLigado), aindaNaoLigado(crm({ status: 'desligado_pela_liame' }), naoLigado), aindaNaoLigado(crm(), comCrm())]).toEqual([true, true, false]);
    // Com a IA inteira desligada, ele segue como os outros funcionários de IA (na lista de sempre).
    const semIa = comCrm({ status: 'desligado_pela_liame' }, { ai: { enabled: false, spent_usd_micros: '0', ceiling_usd_micros: '20000000', band: 'livre' } });
    expect(nomes(gruposDa(semIa).ativos)).toContain('crm');
    // A resposta de um servidor que ainda não manda o CRM: ele só não aparece.
    expect(nomes(gruposDa(equipe()).ativos)).not.toContain('crm');
  });

  it('o selo, o modo "Aprovação" e a linha da lista em cada situação', () => {
    expect(situacaoDo(crm()).rotulo).toBe('Em espera');
    expect(modoDo(crm(), null).rotulo).toBe('Aprovação');
    expect(modoDo(crm({ status: 'desligado' }), null).rotulo).toBe('Desligado');
    const linha = (over: Partial<TeamMember>) => atividadeDo(crm(over), 'outubro', AGORA);
    expect(linha({})).toBe('1 mensagem espera a sua decisão');
    expect(linha({ stats: com('mensagens_esperando', 2) })).toBe('2 mensagens esperam a sua decisão');
    expect(linha({ stats: com('mensagens_esperando', 0) })).toBe('Propôs 2 mensagens em outubro');
    expect(linha({ stats: SEM_MENSAGENS })).toBe('Sem proposta de mensagem em outubro');
    expect(linha({ blocked_by: 'sem_regemcast', stats: SEM_MENSAGENS })).toBe('Espera a conexão com o RegemCast');
    expect(linha({ blocked_by: 'sem_oferta', stats: SEM_MENSAGENS })).toBe('Espera a primeira oferta em Minha marca');
    expect(linha({ blocked_by: 'sem_desconto', stats: SEM_MENSAGENS })).toBe('Espera o desconto do cupom em Mensagens');
    // O pedido que espera a decisão vem antes: é o que a pessoa resolve agora.
    expect(linha({ blocked_by: 'sem_desconto' })).toBe('1 mensagem espera a sua decisão');
    expect(linha({ status: 'desligado_pela_liame' })).toBe('Ainda não ligado para esta empresa');
    expect(linha({ status: 'parado' })).toBe('Parado com a equipe');
  });

  it('"Mensagens em outubro", o que elas trouxeram e o custo de IA', () => {
    expect(acertoDo(crm(), 'outubro')).toEqual([
      { valor: '2', rotulo: 'mensagens propostas' },
      { valor: '1', rotulo: 'aprovada e enviada' },
      { valor: '1', rotulo: 'esperando a sua decisão' },
      { valor: '0', rotulo: 'barradas na conferência' },
    ]);
    // A recusada só aparece quando há; a barrada no singular.
    expect(acertoDo(crm({ stats: com('mensagens_recusadas', 1) }), 'outubro').at(-1)).toEqual({ valor: '1', rotulo: 'recusada por você' });
    expect(acertoDo(crm({ stats: com('retiradas_na_conferencia', 1) }), 'outubro')[3]).toEqual({ valor: '1', rotulo: 'barrada na conferência' });
    // O que trouxeram: os pedidos com o cupom e o valor no caixa. Sem mensagem enviada no mês, o bloco não existe.
    expect(trouxeDoCrm(crm())).toEqual([
      { valor: '12', rotulo: 'pedidos com o cupom das mensagens' },
      { valor: nbsp('R$ 540,00'), rotulo: 'confirmados no caixa' },
    ]);
    expect(trouxeDoCrm(crm({ stats: [...com('pedidos_com_cupom', 1).filter((s) => s.key !== 'caixa_com_cupom'), stat('caixa_com_cupom', '45000000', 'brl_micros')] }))![0]).toEqual({ valor: '1', rotulo: 'pedido com o cupom das mensagens' });
    expect(trouxeDoCrm(crm({ stats: com('mensagens_enviadas', 0) }))).toBeNull();
    expect(trouxeDoCrm(crm({ stats: SEM_MENSAGENS }))).toBeNull();
    expect(custoDo(crm(), comCrm())).toEqual({ valor: nbsp('R$ 0,09'), rotulo: 'custo de IA para escrever 2 mensagens' });
    expect(custoDo(crm({ stats: SEM_MENSAGENS, cost: { usd_micros: '0', calls: 0 } }), comCrm())).toEqual({ valor: nbsp('R$ 0,00'), rotulo: 'ele só custa quando escreve' });
  });

  it('o que a ficha diz de agora: esperando a pessoa, nada esperando, nenhuma proposta, sem RegemCast, sem o desconto e sem oferta', () => {
    expect(frase(crm())).toEqual({
      faixa: null,
      titulo: 'Esperando você',
      texto: '1 mensagem espera a sua decisão em Aprovações. Lá você vê o texto, quem recebe, quando sai e quanto pode custar.',
      aprovacoes: true,
    });
    expect(frase(crm({ stats: com('mensagens_esperando', 0) }))).toMatchObject({ titulo: 'Nada esperando você', texto: 'As mensagens de outubro já foram decididas. O que foi enviado e o que trouxe está em Mensagens.', aprovacoes: false });
    expect(frase(crm({ stats: SEM_MENSAGENS }))).toMatchObject({ titulo: 'Nenhuma proposta ainda', texto: 'Nenhuma proposta de mensagem em outubro. Quando ele propuser uma, ela chega em Aprovações.' });
    // Sem o RegemCast e sem oferta: só a faixa, com o caminho que resolve.
    expect(frase(crm({ blocked_by: 'sem_regemcast', stats: SEM_MENSAGENS }))).toEqual({
      faixa: { tipo: 'acao', icone: 'plug', titulo: 'O RegemCast não está conectado', texto: 'É o RegemCast que envia as mensagens e guarda os contatos. Sem ele, o CRM e mensageria não tem para quem propor.', destino: { href: '/contas', rotulo: 'Abrir Contas conectadas' } },
      titulo: null,
      texto: null,
      aprovacoes: null,
    });
    expect(frase(crm({ blocked_by: 'sem_oferta', stats: SEM_MENSAGENS })).faixa).toMatchObject({ titulo: 'Minha marca ainda não tem oferta', destino: { href: '/marca', rotulo: 'Abrir Minha marca' } });
    // Sem o desconto do cupom das mensagens: a faixa de Mensagens, numa frase que vale para quem define e para quem só vê.
    expect(frase(crm({ blocked_by: 'sem_desconto', stats: SEM_MENSAGENS }))).toEqual({
      faixa: {
        tipo: 'acao',
        icone: 'ticket',
        titulo: 'Falta definir o desconto do cupom das mensagens',
        texto: 'Cada mensagem leva um cupom só dela, e o desconto dele é definido uma vez pelo Dono ou pelo Administrador, em Mensagens. Sem isso, o CRM e mensageria não propõe mensagem.',
        destino: { href: '/mensagens', rotulo: 'Abrir Mensagens' },
      },
      titulo: null,
      texto: null,
      aprovacoes: null,
    });
    // O pedido que já espera a decisão segue à vista, embaixo da faixa.
    expect(frase(crm({ blocked_by: 'sem_desconto' }))).toMatchObject({ titulo: 'Esperando você', aprovacoes: true, faixa: { titulo: 'Falta definir o desconto do cupom das mensagens' } });
    // Não ligado pela Liame: nada a dizer de agora.
    expect(agoraDoCrm(crm({ status: 'desligado_pela_liame' }), comCrm())).toEqual({ faixa: null, bloco: null });
  });

  it('a fila das propostas: preparando é trabalho em andamento; o rascunho que espera o modelo diz o que falta; o pedido que espera a decisão nunca some', () => {
    const OFERTA = 'Combo sexta: smash, batata e refri por R$ 34,90';
    const DESDE = '2026-10-09T12:00:00.000Z';
    const preparando = (kind: string | null, subject: string | null, count: number) => ({ working_now: true, in_progress: { subject, count, by: null, since: DESDE, kind } });
    const esperandoOModelo = (blocked_by: string, subject: string | null) => ({ blocked_by, in_progress: { subject, count: 412, by: null, since: DESDE, kind: 'promocao' } });
    const semEspera = com('mensagens_esperando', 0);

    // O selo e a linha da lista.
    expect(situacaoDo(crm(preparando('promocao', OFERTA, 412))).rotulo).toBe('Trabalhando');
    const linha = (over: Partial<TeamMember>) => atividadeDo(crm(over), 'outubro', AGORA);
    expect(linha({ ...preparando('promocao', OFERTA, 412), stats: semEspera })).toBe('Preparando uma proposta de promoção');
    expect(linha(preparando('volte_a_pedir', null, 96))).toBe('Preparando uma proposta de volte a pedir; 1 mensagem espera você');
    expect(linha({ ...preparando('motivo_novo', null, 96), stats: semEspera })).toBe('Preparando uma proposta de mensagem');
    expect(linha({ ...esperandoOModelo('modelo_sem_envio', 'Sexta em dobro'), stats: semEspera })).toBe('O rascunho do modelo espera o envio para a Meta');
    expect(linha({ ...esperandoOModelo('modelo_em_analise', 'Sexta em dobro'), stats: semEspera })).toBe('O modelo da mensagem está em análise na Meta');
    // O que espera a decisão da pessoa vem antes do que espera a Meta.
    expect(linha(esperandoOModelo('modelo_sem_envio', 'Sexta em dobro'))).toBe('1 mensagem espera a sua decisão');

    // Preparando: o bloco "Agora", com o motivo, a oferta e as pessoas; sem faixa.
    expect(frase(crm({ ...preparando('promocao', OFERTA, 412), stats: semEspera }))).toEqual({
      faixa: null,
      titulo: 'Agora',
      texto: `Está preparando uma proposta de promoção da oferta “${OFERTA}”, para 412 pessoas: escreve o texto, que passa pela conferência, e deixa o rascunho do modelo no RegemCast. Com o modelo aprovado pela Meta, o pedido chega em Aprovações.`,
      aprovacoes: false,
    });
    // Sem a oferta (o "volte a pedir", ou quem não vê as campanhas), com 1 pessoa, e com um pedido esperando a decisão.
    expect(frase(crm(preparando('volte_a_pedir', null, 1)))).toMatchObject({
      titulo: 'Agora',
      texto: 'Está preparando uma proposta de volte a pedir, para 1 pessoa: escreve o texto, que passa pela conferência, e deixa o rascunho do modelo no RegemCast. Com o modelo aprovado pela Meta, o pedido chega em Aprovações. 1 mensagem espera a sua decisão em Aprovações.',
      aprovacoes: true,
    });

    // O rascunho que ninguém enviou ainda para a Meta: a faixa (sem caminho: a espera é fora do Liame) e o bloco.
    expect(frase(crm({ ...esperandoOModelo('modelo_sem_envio', 'Sexta em dobro'), stats: semEspera }))).toEqual({
      faixa: {
        tipo: 'atencao',
        icone: 'clock',
        titulo: 'O modelo de “Sexta em dobro” ainda não foi enviado para a análise da Meta',
        texto: 'Ele escreveu o rascunho, e o Compliance conferiu. Quem envia o modelo para a Meta é uma pessoa, no RegemCast. Só com o modelo aprovado ele consegue montar o pedido de envio.',
        destino: null,
      },
      titulo: 'Esperando o modelo',
      texto: 'O rascunho de “Sexta em dobro” está pronto no RegemCast. Depois que a Meta aprovar o modelo, ele monta o pedido de envio, que chega em Aprovações.',
      aprovacoes: false,
    });
    // Enviado, em análise na Meta; e sem o nome da mensagem (quem não vê as campanhas).
    const emAnalise = frase(crm({ ...esperandoOModelo('modelo_em_analise', null), stats: semEspera }));
    expect(emAnalise.faixa).toMatchObject({ tipo: 'atencao', titulo: 'O modelo da mensagem está em análise na Meta', texto: 'Uma pessoa já enviou o modelo para a Meta, que ainda analisa. Só com o modelo aprovado ele consegue montar o pedido de envio.', destino: null });
    expect(emAnalise.texto).toBe('O rascunho da mensagem foi enviado para a Meta. Depois que a Meta aprovar o modelo, ele monta o pedido de envio, que chega em Aprovações.');
    // Com um pedido esperando a decisão, o bloco é o dele (com o atalho), e a faixa do modelo fica.
    const comDecisao = frase(crm(esperandoOModelo('modelo_sem_envio', 'Sexta em dobro')));
    expect(comDecisao).toMatchObject({ titulo: 'Esperando você', aprovacoes: true });
    expect(comDecisao.faixa?.titulo).toContain('ainda não foi enviado');
    // Sem oferta em Minha marca, o pedido que já espera a decisão também segue à vista.
    expect(frase(crm({ blocked_by: 'sem_oferta' }))).toMatchObject({ titulo: 'Esperando você', aprovacoes: true, faixa: { titulo: 'Minha marca ainda não tem oferta' } });

    // O número do rascunho só aparece quando há.
    const numeros = (n: number) => acertoDo(crm({ stats: [...MENSAGENS, stat('rascunhos_esperando_o_modelo', n)] }), 'outubro').map((x) => `${x.valor} ${x.rotulo}`);
    expect(numeros(1)).toEqual(['2 mensagens propostas', '1 aprovada e enviada', '1 esperando a sua decisão', '1 rascunho esperando o modelo', '0 barradas na conferência']);
    expect(numeros(2)[3]).toBe('2 rascunhos esperando o modelo');
    expect(numeros(0)).toEqual(['2 mensagens propostas', '1 aprovada e enviada', '1 esperando a sua decisão', '0 barradas na conferência']);
  });

  it('o histórico da fila: o rascunho do modelo, a barrada sem o texto, a descartada e a que falhou', () => {
    const h = (over: Partial<TeamActivityItem>) => historicoDo(item(over), AGORA);
    expect(h({ kind: 'escreveu_rascunho', subject: 'Sexta em dobro', detail: 'promocao', count: 412 })).toMatchObject({
      titulo: 'Escreveu o rascunho do modelo de “Sexta em dobro”',
      texto: 'O Compliance conferiu e o texto passou. Falta uma pessoa enviar o modelo para a análise da Meta, no RegemCast.',
    });
    expect(h({ kind: 'escreveu_rascunho', subject: null }).titulo).toBe('Escreveu o rascunho do modelo de uma mensagem');
    // A barrada diz o que barrou, em palavras; o texto não foi guardado, e não há nome de mensagem.
    expect(h({ kind: 'mensagem_barrada', detail: 'promocao', rules: ['oferta', 'regras_da_liame'] })).toMatchObject({
      titulo: 'A conferência barrou uma mensagem de promoção',
      texto: 'Motivo: preço, número ou benefício que não está na oferta nem no cupom e regra de texto da Liame. Nada foi para o RegemCast, e o texto não foi guardado.',
    });
    expect(h({ kind: 'mensagem_barrada', detail: 'volte_a_pedir', rules: ['regras_da_marca', 'formato', 'item_novo'] }).texto).toBe(
      'Motivo: o que a marca nunca diz, ou o nome de um concorrente, formato que a Meta não aceita num modelo e item novo. Nada foi para o RegemCast, e o texto não foi guardado.',
    );
    expect(h({ kind: 'mensagem_barrada', detail: null, rules: [] })).toMatchObject({ titulo: 'A conferência barrou uma mensagem dele', texto: 'Nada foi para o RegemCast, e o texto não foi guardado.' });
    expect(h({ kind: 'proposta_descartada', subject: 'Sexta em dobro', detail: 'modelo_recusado' })).toMatchObject({ titulo: 'A proposta “Sexta em dobro” não virou pedido', texto: 'A Meta recusou o modelo. Nada foi enviado.' });
    expect(h({ kind: 'proposta_descartada', detail: 'motivo_novo' })).toMatchObject({ titulo: 'Uma proposta de mensagem não virou pedido', texto: 'A proposta foi descartada. Nada foi enviado.' });
    expect(h({ kind: 'proposta_falhou', detail: 'ia_fora_do_ar' })).toMatchObject({ titulo: 'Não conseguiu concluir uma proposta de mensagem', texto: 'A IA não respondeu. Nada foi enviado.' });
    expect(h({ kind: 'proposta_falhou', subject: 'Volte a pedir', detail: 'regemcast_fora_do_ar' })).toMatchObject({ titulo: 'Não conseguiu concluir a proposta “Volte a pedir”', texto: 'O RegemCast não respondeu. Nada foi enviado.' });
  });

  it('desenhado: preparando (o selo "Trabalhando" e o bloco "Agora") e esperando o modelo (a faixa sem botão e o bloco)', () => {
    const DESDE = '2026-10-09T12:00:00.000Z';
    const semEspera = com('mensagens_esperando', 0);
    const preparando = desenhar({ t: comCrm({ working_now: true, stats: semEspera, in_progress: { subject: 'Combo sexta', count: 412, by: null, since: DESDE, kind: 'promocao' } }), escolhido: 'crm' });
    expect(preparando).toContain('Trabalhando');
    expect(preparando).toContain('<h3>Agora</h3>');
    expect(preparando).toContain('<b>promoção</b>');
    expect(preparando).toContain('da oferta “Combo sexta”, para 412 pessoas');
    expect(preparando).not.toContain('id="eqp-bt-aprovacoes"');
    expect(preparando).toContain('Preparando uma proposta de promoção');

    const esperando = desenhar({
      t: comCrm({ blocked_by: 'modelo_sem_envio', stats: [...semEspera, stat('rascunhos_esperando_o_modelo', 1)], in_progress: { subject: 'Sexta em dobro', count: 412, by: null, since: DESDE, kind: 'promocao' } }),
      escolhido: 'crm',
    });
    expect(esperando).toContain('O modelo de “Sexta em dobro” ainda não foi enviado para a análise da Meta');
    expect(esperando).toContain('<h3>Esperando o modelo</h3>');
    expect(esperando).toContain('<b>“Sexta em dobro”</b>');
    expect(esperando).toContain('rascunho esperando o modelo');
    expect(esperando).toContain('O rascunho do modelo espera o envio para a Meta');
    // A espera é fora do Liame: a faixa não leva a lugar nenhum daqui.
    for (const fora of ['href="/contas"', 'href="/marca"', 'id="eqp-bt-aprovacoes"']) expect(esperando, fora).not.toContain(fora);
    expect(esperando).toContain('id="eqp-crm-modo"');
    expect(`${preparando}${esperando}`).not.toMatch(/NaN|undefined|\[object Object\]/);
  });

  it('o histórico: a proposta, o envio aprovado, a recusa, o cancelamento, o prazo que acabou e a falha', () => {
    const h = (over: Partial<TeamActivityItem>) => historicoDo(item(over), AGORA);
    expect(h({ kind: 'propos_mensagem', subject: 'Sexta em dobro', count: 412 })).toMatchObject({
      titulo: 'Propôs “Sexta em dobro” para 412 pessoas',
      texto: 'O pedido foi para Aprovações: nenhuma mensagem sai sem a aprovação de uma pessoa, com o código do app.',
    });
    expect(h({ kind: 'propos_mensagem', subject: 'Combo', count: 1 }).titulo).toBe('Propôs “Combo” para 1 pessoa');
    expect(h({ kind: 'propos_mensagem', subject: null, count: 412 }).titulo).toBe('Propôs uma mensagem');
    expect(h({ kind: 'mensagem_enviada', subject: 'Sobremesa por nossa conta', count: 176, mine: true, by: RODRIGO })).toMatchObject({
      titulo: '“Sobremesa por nossa conta” aprovada: o envio foi para o RegemCast',
      texto: 'Você aprovou. O que foi entregue e o que trouxe está em Mensagens.',
    });
    expect(h({ kind: 'mensagem_enviada', by: RODRIGO }).texto).toBe('Rodrigo aprovou. O que foi entregue e o que trouxe está em Mensagens.');
    expect(h({ kind: 'mensagem_recusada', subject: 'Combo kids' })).toMatchObject({ titulo: '“Combo kids” recusada', texto: 'Uma pessoa recusou o pedido. Nada foi enviado.' });
    expect(h({ kind: 'mensagem_cancelada' })).toMatchObject({ titulo: 'Pedido de mensagem cancelado', texto: 'O pedido saiu da fila antes da decisão. Nada foi enviado.' });
    expect(h({ kind: 'mensagem_expirou', subject: 'Promoção antiga' })).toMatchObject({ titulo: '“Promoção antiga” expirou sem decisão', texto: 'Ninguém decidiu no prazo. Nada foi enviado.' });
    expect(h({ kind: 'mensagem_falhou', subject: 'Volte a pedir' })).toMatchObject({ titulo: '“Volte a pedir” aprovada, mas não enviada', texto: 'O envio falhou. O motivo está no pedido, em Aprovações.' });
  });

  it('desenhado: a ficha no desenho dos outros, com "Abrir Mensagens" no lugar de "Conversar sobre ele" e o modo Aprovação à vista', () => {
    const html = desenhar({ t: comCrm(), escolhido: 'crm', comConversa: true });
    expect(html).toContain('<h2 id="eqp-det-t" tabindex="-1">CRM e mensageria</h2>');
    expect(html).toContain('Mensagens de WhatsApp');
    expect(html).toContain('Modo: Aprovação');
    expect(html).toContain('href="/mensagens"');
    expect(html).toContain('Abrir Mensagens');
    expect(html).not.toContain('Conversar sobre ele');
    expect(html).toContain('<h3>Esperando você</h3>');
    expect(html).toContain('<b>1 mensagem espera a sua decisão</b>');
    expect(html).toContain('id="eqp-bt-aprovacoes"');
    expect(html).toContain('href="/aprovacoes"');
    expect(html).toContain('<h3>Como ele trabalha</h3>');
    expect(html).toContain('nenhuma mensagem sai sozinha');
    expect(html).toContain('<h3>Mensagens em outubro</h3>');
    expect(html).not.toContain('<h3>Acerto</h3>');
    expect(html).toContain('<h3>O que as mensagens trouxeram</h3>');
    expect(html).toContain('O custo de cada envio, cobrado pela Meta, está em Mensagens: ele não entra no teto de IA nem na Verba do mês.');
    expect(html).toContain('O custo de cada mensagem escrita é medido pelo Liame');
    expect(html).toContain('Desligar este funcionário');
    expect(html).toContain('<b>Nunca:</b> enviar sem a sua aprovação com o código do app; ver nome ou telefone de cliente;');
    // Só um funcionário segue nas próximas fases (o de CRO e páginas; o Social media entrou na A6).
    expect(html.match(/Na fase A\d/g)).toHaveLength(1);
    expect(html).not.toMatch(/NaN|undefined|\[object Object\]/);
    // Nenhum telefone na ficha.
    expect(html).not.toMatch(/\+55\d{10,11}/);
  });

  it('desenhado: sem RegemCast, sem o desconto e sem oferta, o caminho que resolve; desligado, o que continua valendo; não ligado, sem botão nem números', () => {
    const semRegemcast = desenhar({ t: comCrm({ blocked_by: 'sem_regemcast', stats: SEM_MENSAGENS }), escolhido: 'crm' });
    expect(semRegemcast).toContain('O RegemCast não está conectado');
    expect(semRegemcast).toContain('href="/contas"');
    expect(semRegemcast).toContain('Abrir Contas conectadas');
    expect(semRegemcast).not.toContain('id="eqp-crm-agora"');
    // O modo dele continua à vista: ele pode trabalhar assim que houver para quem propor.
    expect(semRegemcast).toContain('id="eqp-crm-modo"');
    expect(semRegemcast).not.toContain('O que as mensagens trouxeram');
    const semOferta = desenhar({ t: comCrm({ blocked_by: 'sem_oferta', stats: SEM_MENSAGENS }), escolhido: 'crm' });
    expect(semOferta).toContain('Minha marca ainda não tem oferta');
    expect(semOferta).toContain('href="/marca"');
    const semDesconto = desenhar({ t: comCrm({ blocked_by: 'sem_desconto', stats: SEM_MENSAGENS }), escolhido: 'crm' });
    expect(semDesconto).toContain('Falta definir o desconto do cupom das mensagens');
    expect(semDesconto).toContain('href="/mensagens"');
    expect(semDesconto).not.toContain('id="eqp-crm-agora"');
    expect(semDesconto).toContain('id="eqp-crm-modo"');

    const pausa = { by: RODRIGO, at: '2026-09-30T21:20:00.000Z', reason: null };
    const desligado = desenhar({ t: comCrm({ status: 'desligado', paused: pausa }), escolhido: 'crm' });
    expect(desligado).toContain('Desligado por Rodrigo em');
    expect(desligado).toContain('ele não propõe mensagem nova e não custa nada. O pedido que já está em Aprovações segue lá: dá para aprovar ou recusar. Envio em andamento segue no RegemCast, e dá para pausar em Aprovações.');
    expect(desligado).toContain('Ligar de novo');
    expect(desligado).toContain('Abrir Mensagens');
    expect(desligado).toContain('<h3>Esperando você</h3>');

    const naoLigado = desenhar({ t: comCrm({ status: 'desligado_pela_liame', stats: SEM_MENSAGENS }), escolhido: 'crm' });
    expect(naoLigado).toContain('O CRM e mensageria ainda não está ligado para esta empresa');
    expect(naoLigado).toContain('Quem liga é a Liame, a pedido do dono. Enquanto isso, ninguém propõe mensagem e ele não custa nada.');
    expect(naoLigado).toContain('Desligado pela Liame');
    for (const fora of ['Abrir Mensagens', 'Ligar de novo', 'Desligar este funcionário', 'Mensagens em outubro', 'Custo em outubro', 'id="eqp-crm-agora"', 'id="eqp-crm-modo"']) expect(naoLigado, fora).not.toContain(fora);
    // Quem não gerencia a equipe vê a ficha e o atalho, sem o botão de desligar.
    const soVe = desenhar({ t: comCrm({}, { can_manage: false }), escolhido: 'crm' });
    expect(soVe).toContain('Abrir Mensagens');
    expect(soVe).not.toContain('Desligar este funcionário');
    // Sobre ele não há "Conversar sobre ele": o atalho é a tela Mensagens.
    expect(podeConversarSobre('crm', comCrm(), true)).toBe(false);
    expect(perguntaSobre('crm')).toBe('Quero falar sobre o trabalho do CRM e mensageria: o que ele fez este mês?');
  });
});

describe('o Criativo em Sua equipe (A4 · P12, aprovado em 09/10/2026)', () => {
  const RODRIGO = { id: uuid(9), name: 'Rodrigo' };
  /** As peças do protótipo: 5 escritas em 2 pedidos, 2 aprovadas, 2 esperando, 1 barrada, 1 versão refeita, 3 de hoje. */
  const PECAS = [stat('pedidos', 2), stat('pecas_escritas', 5), stat('pecas_aprovadas', 2), stat('pecas_recusadas', 0), stat('versoes_refeitas', 1), stat('pecas_hoje', 3), stat('pecas_esperando', 2), stat('pecas_barradas', 1), stat('retiradas_na_conferencia', 0)];
  const SEM_PECAS = PECAS.map((s) => stat(s.key, 0));
  const criativo = (over: Partial<TeamMember> = {}): TeamMember => membro('criativo', { stats: PECAS, in_progress: null, blocked_by: null, cost: { usd_micros: '30000', calls: 3 }, ...over });
  const comCriativo = (over: Partial<TeamMember> = {}, daEquipe: Partial<TeamResponse> = {}): TeamResponse => {
    const t = equipe(daEquipe);
    return { ...t, members: [...t.members, criativo(over)] };
  };
  const nomes = (ms: TeamMember[]) => ms.map((m) => m.key);
  const frase = (m: TeamMember, t = comCriativo()) => {
    const a = agoraDoCriativo(m, t, AGORA);
    return { faixa: a.faixa, titulo: a.bloco?.titulo ?? null, texto: a.bloco ? a.bloco.frase.map((p) => p.texto).join('') : null };
  };

  it('sai de "Chegam nas próximas fases" e entra com quem trabalha; desligado, ou ainda não ligado pela Liame, fica com os desligados', () => {
    expect(nomes(gruposDa(comCriativo()).ativos)).toEqual(['lia', 'analista', 'relatorios', 'compliance', 'estrategista', 'pesquisador', 'criativo']);
    expect(nomes(gruposDa(comCriativo({ status: 'desligado' })).desligados)).toEqual(['criativo']);
    // A IA está ligada e a chave dele, não: fica com os desligados, com o selo da Liame.
    const naoLigado = comCriativo({ status: 'desligado_pela_liame' });
    expect(nomes(gruposDa(naoLigado).desligados)).toEqual(['criativo']);
    expect(nomes(gruposDa(naoLigado).ativos)).not.toContain('criativo');
    expect(situacaoDo(criativo({ status: 'desligado_pela_liame' })).rotulo).toBe('Desligado pela Liame');
    // Com a IA inteira desligada, ele segue como os outros funcionários de IA (na lista de sempre).
    const semIa = comCriativo({ status: 'desligado_pela_liame' }, { ai: { enabled: false, spent_usd_micros: '0', ceiling_usd_micros: '20000000', band: 'livre' } });
    expect(nomes(gruposDa(semIa).ativos)).toContain('criativo');
    // A resposta de um servidor que ainda não manda o Criativo: ele só não aparece.
    expect(nomes(gruposDa(equipe()).ativos)).not.toContain('criativo');
  });

  it('o selo, o modo "A pedido" e a linha da lista em cada situação', () => {
    expect(situacaoDo(criativo()).rotulo).toBe('Em espera');
    expect(situacaoDo(criativo({ working_now: true })).rotulo).toBe('Trabalhando');
    expect(modoDo(criativo(), null).rotulo).toBe('A pedido');
    expect(modoDo(criativo({ status: 'desligado' }), null).rotulo).toBe('Desligado');
    const linha = (over: Partial<TeamMember>) => atividadeDo(criativo(over), 'outubro', AGORA);
    expect(linha({})).toBe('Escreveu 3 peças hoje; 2 esperam você');
    expect(linha({ working_now: true, in_progress: { subject: 'Combo sexta', count: 3, by: RODRIGO, since: '2026-10-03T17:20:00.000Z' } })).toBe('Escrevendo 3 peças');
    expect(linha({ working_now: true, in_progress: { subject: null, count: null, by: RODRIGO, since: '2026-10-03T17:20:00.000Z' } })).toBe('Escrevendo outra versão de uma peça');
    expect(linha({ blocked_by: 'sem_oferta', stats: SEM_PECAS })).toBe('Espera a primeira oferta em Minha marca');
    expect(linha({ blocked_by: 'limite_de_ia_do_dia' })).toBe('O limite de IA de hoje acabou; 2 esperam você');
    expect(linha({ blocked_by: 'limite_de_ia_do_mes', stats: SEM_PECAS })).toBe('O limite de IA do mês acabou');
    expect(linha({ stats: SEM_PECAS })).toBe('Sem pedido de peça em outubro');
    expect(linha({ stats: [...SEM_PECAS.filter((s) => s.key !== 'pecas_escritas'), stat('pecas_escritas', 1)] })).toBe('Escreveu 1 peça em outubro');
    expect(linha({ stats: [...SEM_PECAS.filter((s) => s.key !== 'pecas_esperando'), stat('pecas_esperando', 1)] })).toBe('1 peça espera você');
    expect(linha({ status: 'desligado_pela_liame' })).toBe('Ainda não ligado para esta empresa');
    expect(linha({ status: 'parado' })).toBe('Parado com a equipe');
  });

  it('"Peças em outubro" e o custo: o que foi escrito, o que a pessoa decidiu, o que espera e o que a conferência barrou', () => {
    expect(acertoDo(criativo(), 'outubro')).toEqual([
      { valor: '5', rotulo: 'peças escritas, em 2 pedidos' },
      { valor: '2', rotulo: 'aprovadas por você' },
      { valor: '2', rotulo: 'esperando a sua decisão' },
      { valor: '1', rotulo: 'barrada na conferência' },
    ]);
    // Sem nada, só os três de sempre; a recusada só aparece quando há.
    expect(acertoDo(criativo({ stats: SEM_PECAS }), 'outubro').map((n) => n.rotulo)).toEqual(['peças escritas', 'aprovadas por você', 'esperando a sua decisão']);
    expect(acertoDo(criativo({ stats: [...PECAS.filter((s) => s.key !== 'pecas_recusadas'), stat('pecas_recusadas', 2)] }), 'outubro').at(-1)).toEqual({ valor: '2', rotulo: 'recusadas por você' });
    expect(custoDo(criativo(), comCriativo())).toEqual({ valor: nbsp('R$ 0,16'), rotulo: '2 pedidos e 1 versão refeita' });
    expect(custoDo(criativo({ stats: SEM_PECAS, cost: { usd_micros: '0', calls: 0 } }), comCriativo())).toEqual({ valor: nbsp('R$ 0,00'), rotulo: 'ele só custa quando alguém pede' });
  });

  it('o que a ficha diz de agora: esperando a pessoa, escrevendo, sem pedido, sem oferta e sem limite de IA', () => {
    expect(frase(criativo())).toEqual({
      faixa: null,
      titulo: 'Esperando você',
      texto: '2 peças passaram na conferência e esperam a sua decisão. 1 foi barrada: dá para editar o texto, pedir outra ou recusar.',
    });
    expect(frase(criativo({ stats: [...PECAS.filter((s) => s.key !== 'pecas_esperando'), stat('pecas_esperando', 0)] })).texto).toBe('1 peça foi barrada na conferência: dá para editar o texto, pedir outra ou recusar.');
    const escrevendo = criativo({ working_now: true, in_progress: { subject: 'Combo sexta: smash, batata e refri por R$ 34,90', count: 3, by: RODRIGO, since: '2026-10-03T17:20:00.000Z' } });
    expect(frase(escrevendo)).toMatchObject({ titulo: 'Agora' });
    expect(frase(escrevendo).texto).toBe(`Está escrevendo 3 peças para a oferta “Combo sexta: smash, batata e refri por R$ 34,90”, pedidas por Rodrigo ${quandoNaFrase('2026-10-03T17:20:00.000Z', AGORA)}. Elas aparecem em Criativos já conferidas.`);
    const refazendo = criativo({ working_now: true, in_progress: { subject: null, count: null, by: null, since: '2026-10-03T17:20:00.000Z' } });
    expect(frase(refazendo).texto).toBe(`Está escrevendo outra versão de uma peça, pedida ${quandoNaFrase('2026-10-03T17:20:00.000Z', AGORA)}. Ela aparece em Criativos já conferida.`);
    expect(frase(criativo({ stats: SEM_PECAS }))).toEqual({
      faixa: null,
      titulo: 'Ele só trabalha quando alguém pede',
      texto: 'Nenhum pedido de peça em outubro. Quem opera campanhas pede uma peça em Criativos, para uma oferta de Minha marca.',
    });
    expect(frase(criativo({ stats: [...SEM_PECAS.filter((s) => s.key !== 'pecas_escritas'), stat('pecas_escritas', 2)] }))).toMatchObject({ titulo: 'Nada esperando você', texto: 'As peças de outubro já foram decididas. Para pedir outra, abra Criativos.' });
    // Minha marca sem oferta: só a faixa, com o caminho para lá.
    expect(frase(criativo({ blocked_by: 'sem_oferta', stats: SEM_PECAS }))).toEqual({
      faixa: { tipo: 'acao', icone: 'info', titulo: 'Minha marca ainda não tem oferta', texto: 'O Criativo parte de uma oferta de lá: o nome, o que é e o preço que uma pessoa conferiu. Ele não inventa oferta nem preço.', marca: true },
      titulo: null,
      texto: null,
    });
    // O limite de IA: a faixa diz quando volta, e o que espera a pessoa segue à vista.
    const noLimite = frase(criativo({ blocked_by: 'limite_de_ia_do_dia' }));
    expect(noLimite.faixa).toEqual({ tipo: 'atencao', icone: 'alert', titulo: 'O limite de uso de IA de hoje foi atingido', texto: 'Pedir peça nova ou outra versão volta amanhã. As peças que já existem seguem em Criativos, para decidir.', marca: false });
    expect(noLimite.titulo).toBe('Esperando você');
    expect(frase(criativo({ blocked_by: 'limite_de_ia_do_mes' })).faixa).toMatchObject({ titulo: 'O limite de uso de IA de outubro foi atingido', texto: expect.stringContaining('volta quando o mês virar') });
    // Não ligado pela Liame: nada a dizer de agora.
    expect(agoraDoCriativo(criativo({ status: 'desligado_pela_liame' }), comCriativo(), AGORA)).toEqual({ faixa: null, bloco: null });
  });

  it('o histórico: o pedido atendido, a outra versão, o que ele não atendeu e o que as pessoas decidiram', () => {
    const h = (over: Partial<TeamActivityItem>) => historicoDo(item(over), AGORA);
    expect(h({ kind: 'escreveu_pecas', subject: 'Combo sexta', count: 3, barred: 1, by: RODRIGO, mine: true })).toMatchObject({
      titulo: 'Escreveu 3 peças para a oferta “Combo sexta”',
      texto: 'A seu pedido. A conferência barrou 1. Quem decide cada uma é uma pessoa, em Criativos.',
    });
    expect(h({ kind: 'escreveu_pecas', subject: null, count: 2, barred: 0, by: RODRIGO })).toMatchObject({ titulo: 'Escreveu 2 peças', texto: 'A pedido de Rodrigo. Todas passaram na conferência. Quem decide cada uma é uma pessoa, em Criativos.' });
    expect(h({ kind: 'escreveu_pecas', count: 1, barred: 0 }).texto).toBe('Ela passou na conferência. Quem decide cada uma é uma pessoa, em Criativos.');
    expect(h({ kind: 'escreveu_pecas', count: 2, barred: 2 }).texto).toContain('A conferência barrou todas.');
    expect(h({ kind: 'refez_peca', subject: 'Sexta é dia de combo', count: 2, detail: 'passou', mine: true, by: RODRIGO })).toMatchObject({ titulo: 'Refez a peça “Sexta é dia de combo”', texto: 'A seu pedido. A versão 2 passou na conferência.' });
    expect(h({ kind: 'refez_peca', count: 3, detail: 'barrou' })).toMatchObject({ titulo: 'Refez uma peça', texto: 'A versão 3 foi barrada na conferência.' });
    expect(h({ kind: 'pedido_recusado', subject: 'Smash e chope', detail: 'bebida_alcoolica' })).toMatchObject({
      titulo: 'Não escreveu para a oferta “Smash e chope”',
      texto: 'A oferta ou a instrução cita bebida alcoólica, e o anúncio de bebida não estava ligado em Minha marca.',
    });
    // X10: o ajuste desligado entre o pedido e a escrita.
    expect(h({ kind: 'pedido_recusado', subject: 'Chope gelado', detail: 'bebida_desligada' }).texto).toBe('O anúncio de bebida foi desligado em Minha marca antes de ele escrever.');
    expect(h({ kind: 'pedido_falhou', detail: 'ia_fora_do_ar' })).toMatchObject({ titulo: 'Não conseguiu atender um pedido de peça', texto: 'A IA não respondeu. Dá para pedir de novo em Criativos.' });
    expect(h({ kind: 'pedido_recusado', detail: 'motivo_novo' }).texto).toBe('O pedido foi recusado.');
    expect(h({ kind: 'peca_aprovada', subject: 'Sexta é dia de combo', mine: true, by: RODRIGO })).toMatchObject({ titulo: 'Peça “Sexta é dia de combo” aprovada', texto: 'Você aprovou. Ela está na biblioteca.' });
    expect(h({ kind: 'peca_recusada', by: RODRIGO })).toMatchObject({ titulo: 'Peça recusada', texto: 'Rodrigo recusou. O motivo ficou guardado.' });
    expect(h({ kind: 'peca_contestada', subject: 'Entrega em 20 minutos', by: RODRIGO }).texto).toBe('Rodrigo achou que a conferência errou. A peça segue barrada, e o motivo ficou guardado.');
  });

  it('desenhado: a ficha no desenho dos outros, com "Abrir Criativos" no lugar de "Conversar sobre ele"', () => {
    const html = desenhar({ t: comCriativo(), escolhido: 'criativo', comConversa: true });
    expect(html).toContain('<h2 id="eqp-det-t" tabindex="-1">Criativo</h2>');
    expect(html).toContain('Textos de anúncio');
    expect(html).toContain('Modo: A pedido');
    expect(html).toContain('href="/criativos"');
    expect(html).toContain('Abrir Criativos');
    expect(html).not.toContain('Conversar sobre ele');
    expect(html).toContain('<h3>Esperando você</h3>');
    expect(html).toContain('<b>2 peças passaram na conferência</b>');
    expect(html).toContain('<h3>Peças em outubro</h3>');
    expect(html).not.toContain('<h3>Acerto</h3>');
    expect(html).toContain('O custo de cada pedido é medido pelo Liame');
    expect(html).toContain('Desligar este funcionário');
    expect(html).toContain('<b>Nunca:</b> inventar oferta ou preço; aprovar a própria peça; publicar ou mandar algo para a Meta; trabalhar sem alguém pedir.');
    // Só um funcionário segue nas próximas fases (o CRM e mensageria entrou na equipe com o P16, e o Social media, com o P21).
    expect(html.match(/Na fase A\d/g)).toHaveLength(1);
    expect(html).not.toMatch(/NaN|undefined|\[object Object\]/);
  });

  it('desenhado: sem oferta, o caminho para Minha marca; desligado, o que continua valendo; não ligado, sem botão nem números', () => {
    const semOferta = desenhar({ t: comCriativo({ blocked_by: 'sem_oferta', stats: SEM_PECAS }), escolhido: 'criativo' });
    expect(semOferta).toContain('Minha marca ainda não tem oferta');
    expect(semOferta).toContain('href="/marca"');
    expect(semOferta).toContain('Abrir Minha marca');
    expect(semOferta).not.toContain('id="eqp-criativo-agora"');

    const pausa = { by: RODRIGO, at: '2026-09-30T21:20:00.000Z', reason: null };
    const desligado = desenhar({ t: comCriativo({ status: 'desligado', paused: pausa }), escolhido: 'criativo' });
    expect(desligado).toContain('Desligado por Rodrigo em');
    expect(desligado).toContain('ninguém pede peça nova nem outra versão, e ele não custa nada. As peças que já existem seguem em Criativos: dá para editar, aprovar ou recusar.');
    expect(desligado).toContain('Ligar de novo');
    expect(desligado).toContain('Abrir Criativos');
    expect(desligado).toContain('<h3>Esperando você</h3>');

    const naoLigado = desenhar({ t: comCriativo({ status: 'desligado_pela_liame', stats: SEM_PECAS }), escolhido: 'criativo' });
    expect(naoLigado).toContain('O Criativo ainda não está ligado para esta empresa');
    expect(naoLigado).toContain('Quem liga é a Liame, a pedido do dono. Enquanto isso, ninguém pede peça e ele não custa nada.');
    expect(naoLigado).toContain('Desligado pela Liame');
    for (const fora of ['Abrir Criativos', 'Ligar de novo', 'Desligar este funcionário', 'Peças em outubro', 'Custo em outubro', 'id="eqp-criativo-agora"']) expect(naoLigado, fora).not.toContain(fora);
    // Quem não gerencia a equipe vê a ficha e o atalho, sem o botão de desligar.
    const soVe = desenhar({ t: comCriativo({}, { can_manage: false }), escolhido: 'criativo' });
    expect(soVe).toContain('Abrir Criativos');
    expect(soVe).not.toContain('Desligar este funcionário');
  });
});

describe('o Social media em Sua equipe (A6 · P21, aprovado em 21/10/2026; por ora sem os posts)', () => {
  const RODRIGO = { id: uuid(9), name: 'Rodrigo' };
  /** As respostas do mês: 3 sugeridas, 1 aprovada e enviada ao Google, 1 esperando uma decisão. */
  const RESPOSTAS = [stat('respostas_propostas', 3), stat('respostas_aprovadas', 1), stat('respostas_recusadas', 0), stat('respostas_esperando', 1), stat('sugestoes_barradas', 0), stat('retiradas_na_conferencia', 0)];
  const SEM_RESPOSTAS = RESPOSTAS.map((s) => stat(s.key, 0, s.unit));
  const com = (chave: string, valor: number) => RESPOSTAS.map((s) => (s.key === chave ? stat(chave, valor, s.unit) : s));
  const social = (over: Partial<TeamMember> = {}): TeamMember => membro('social', { stats: RESPOSTAS, in_progress: null, blocked_by: null, cost: { usd_micros: '17000', calls: 2 }, ...over });
  const comSocial = (over: Partial<TeamMember> = {}, daEquipe: Partial<TeamResponse> = {}): TeamResponse => {
    const t = equipe(daEquipe);
    return { ...t, members: [...t.members, social(over)] };
  };
  const nomes = (ms: TeamMember[]) => ms.map((m) => m.key);
  const frase = (m: TeamMember, t = comSocial()) => {
    const a = agoraDoSocial(m, t, AGORA);
    return { faixa: a.faixa, titulo: a.bloco?.titulo ?? null, texto: a.bloco ? a.bloco.frase.map((x) => x.texto).join('') : null, aprovacoes: a.bloco?.aprovacoes ?? null };
  };
  const DESDE = '2026-10-03T15:20:00.000Z';
  const naFila = (count: number) => ({ subject: null, count, by: null, since: DESDE });

  it('sai de "Chegam nas próximas fases" e entra com quem trabalha; desligado, ou ainda não ligado pela Liame, fica com os desligados', () => {
    expect(nomes(gruposDa(comSocial()).ativos)).toEqual(['lia', 'analista', 'relatorios', 'compliance', 'estrategista', 'pesquisador', 'social']);
    expect(nomes(gruposDa(comSocial({ status: 'desligado' })).desligados)).toEqual(['social']);
    // A IA está ligada e as chaves dele (a função das sugestões e a resposta pelo Liame), não: fica com os desligados.
    const naoLigado = comSocial({ status: 'desligado_pela_liame' });
    expect(nomes(gruposDa(naoLigado).desligados)).toEqual(['social']);
    expect([socialNaoLigado(social({ status: 'desligado_pela_liame' }), naoLigado), aindaNaoLigado(social({ status: 'desligado_pela_liame' }), naoLigado), aindaNaoLigado(social(), comSocial())]).toEqual([
      true,
      true,
      false,
    ]);
    // Com a IA inteira desligada, ele segue como os outros funcionários de IA; e a resposta de um servidor que ainda não o manda: ele só não aparece.
    expect(nomes(gruposDa(comSocial({ status: 'desligado_pela_liame' }, { ai: { enabled: false, spent_usd_micros: '0', ceiling_usd_micros: '20000000', band: 'livre' } })).ativos)).toContain('social');
    expect(nomes(gruposDa(equipe()).ativos)).not.toContain('social');
  });

  it('o selo, o modo "Aprovação" e a linha da lista em cada situação, sem "a sua decisão" (V128)', () => {
    expect(situacaoDo(social()).rotulo).toBe('Em espera');
    expect(situacaoDo(social({ working_now: true, in_progress: naFila(2) })).rotulo).toBe('Trabalhando');
    expect(modoDo(social(), null).rotulo).toBe('Aprovação');
    expect(modoDo(social({ status: 'desligado' }), null).rotulo).toBe('Desligado');
    const linha = (over: Partial<TeamMember>) => atividadeDo(social(over), 'outubro', AGORA);
    expect(linha({})).toBe('1 resposta espera uma decisão');
    expect(linha({ stats: com('respostas_esperando', 2) })).toBe('2 respostas esperam uma decisão');
    expect(linha({ stats: com('respostas_esperando', 0) })).toBe('Sugeriu 3 respostas em outubro');
    expect(linha({ stats: SEM_RESPOSTAS })).toBe('Nenhuma resposta sugerida em outubro');
    expect(linha({ working_now: true, in_progress: naFila(2), stats: com('respostas_esperando', 0) })).toBe('Escrevendo as sugestões de 2 avaliações');
    expect(linha({ working_now: true, in_progress: naFila(1) })).toBe('Escrevendo as sugestões de 1 avaliação; 1 resposta espera uma decisão');
    expect(linha({ blocked_by: 'sem_perfil', stats: SEM_RESPOSTAS })).toBe('Espera uma loja do Perfil no Google conectada');
    expect(linha({ blocked_by: 'limite_de_ia_do_dia', in_progress: naFila(2) })).toBe('O limite de IA de hoje acabou; 1 resposta espera uma decisão');
    expect(linha({ blocked_by: 'limite_de_ia_do_mes', stats: SEM_RESPOSTAS })).toBe('O limite de IA do mês acabou');
    expect(linha({ status: 'desligado_pela_liame' })).toBe('Ainda não ligado para esta empresa');
    expect(linha({ status: 'parado' })).toBe('Parado com a equipe');
  });

  it('"Respostas em outubro" e o custo de IA', () => {
    expect(acertoDo(social(), 'outubro')).toEqual([
      { valor: '3', rotulo: 'respostas sugeridas' },
      { valor: '1', rotulo: 'aprovada e enviada ao Google' },
      { valor: '1', rotulo: 'esperando uma decisão' },
    ]);
    // A barrada e a recusada só aparecem quando há.
    const comMais = acertoDo(social({ stats: [...com('sugestoes_barradas', 1).filter((s) => s.key !== 'respostas_recusadas'), stat('respostas_recusadas', 2)] }), 'outubro');
    expect(comMais.slice(3)).toEqual([
      { valor: '1', rotulo: 'avaliação com as sugestões barradas' },
      { valor: '2', rotulo: 'recusadas' },
    ]);
    expect(acertoDo(social({ stats: com('respostas_propostas', 1) }), 'outubro')[0]).toEqual({ valor: '1', rotulo: 'resposta sugerida' });
    expect(custoDo(social(), comSocial())).toEqual({ valor: nbsp('R$ 0,09'), rotulo: 'custo de IA para sugerir 3 respostas' });
    expect(custoDo(social({ stats: SEM_RESPOSTAS, cost: { usd_micros: '0', calls: 0 } }), comSocial())).toEqual({ valor: nbsp('R$ 0,00'), rotulo: 'ele só custa quando escreve' });
  });

  it('o que a ficha diz de agora: esperando uma decisão, escrevendo, nada esperando, nenhuma ainda, sem loja do Perfil e no limite de IA', () => {
    const decisao = '1 resposta espera uma decisão em Aprovações. Lá, quem decide vê a avaliação e as sugestões, escolhe uma, ajusta se quiser e aprova com o código do app; a de 1 ou 2 estrelas, só o dono.';
    expect(frase(social())).toEqual({ faixa: null, titulo: 'Esperando uma decisão', texto: decisao, aprovacoes: true });
    expect(frase(social({ stats: com('respostas_esperando', 0) }))).toMatchObject({ titulo: 'Nada esperando uma decisão', texto: 'As respostas de outubro já foram decididas. As avaliações e as respostas estão em Avaliações.', aprovacoes: false });
    expect(frase(social({ stats: SEM_RESPOSTAS }))).toMatchObject({
      titulo: 'Ele sugere quando chega avaliação nova',
      texto: 'Nenhuma resposta sugerida em outubro. Quando o Liame lê uma avaliação nova sem resposta do Perfil no Google, ele escreve as sugestões, que chegam em Aprovações.',
    });
    // Escrevendo: quantas avaliações e desde quando espera a mais antiga; o pedido que espera a decisão não some.
    expect(frase(social({ working_now: true, in_progress: naFila(2), stats: com('respostas_esperando', 0) }))).toEqual({
      faixa: null,
      titulo: 'Agora',
      texto: `Está escrevendo as sugestões de 2 avaliações, a mais antiga na fila ${quandoNaFrase(DESDE, AGORA)}. O Compliance confere cada sugestão antes de o pedido chegar em Aprovações.`,
      aprovacoes: false,
    });
    expect(frase(social({ working_now: true, in_progress: naFila(1) }))).toMatchObject({
      texto: `Está escrevendo as sugestões de 1 avaliação, na fila ${quandoNaFrase(DESDE, AGORA)}. O Compliance confere cada sugestão antes de o pedido chegar em Aprovações. 1 resposta espera uma decisão em Aprovações.`,
      aprovacoes: true,
    });
    // Sem loja do Perfil: a faixa com o caminho que resolve; o pedido que já espera segue à vista.
    expect(frase(social({ blocked_by: 'sem_perfil', stats: SEM_RESPOSTAS }))).toEqual({
      faixa: {
        tipo: 'acao',
        icone: 'plug',
        titulo: 'Nenhuma loja do Perfil no Google conectada',
        texto: 'O Social media sugere a resposta às avaliações do Perfil no Google desta marca. Sem uma loja conectada, não há avaliação para ele responder.',
        destino: { href: '/contas', rotulo: 'Abrir Contas conectadas' },
      },
      titulo: null,
      texto: null,
      aprovacoes: null,
    });
    expect(frase(social({ blocked_by: 'sem_perfil' }))).toMatchObject({ titulo: 'Esperando uma decisão', aprovacoes: true });
    // No limite de IA: a faixa diz qual, quantas esperam e que dá para responder escrevendo (a espera passa sozinha: sem caminho).
    expect(frase(social({ blocked_by: 'limite_de_ia_do_dia', in_progress: naFila(2), stats: SEM_RESPOSTAS }))).toEqual({
      faixa: {
        tipo: 'atencao',
        icone: 'alert',
        titulo: 'O limite de uso de IA de hoje foi atingido',
        texto: '2 avaliações esperam as sugestões dele, que ficam para amanhã. Dá para responder escrevendo, em Avaliações.',
        destino: null,
      },
      titulo: null,
      texto: null,
      aprovacoes: null,
    });
    expect(frase(social({ blocked_by: 'limite_de_ia_do_mes', stats: SEM_RESPOSTAS })).faixa).toMatchObject({
      titulo: 'O limite de uso de IA de outubro foi atingido',
      texto: 'As sugestões ficam para quando o mês virar. Dá para responder escrevendo, em Avaliações.',
    });
    // Nada de "a sua decisão" nem de "você aprova": a de 1 ou 2 estrelas só o dono aprova (V128).
    for (const over of [{}, { working_now: true, in_progress: naFila(1) }, { blocked_by: 'sem_perfil' }]) expect(JSON.stringify(frase(social(over)))).not.toMatch(/sua decisão|você aprova|Esperando você/);
    // Não ligado pela Liame: nada a dizer de agora.
    expect(agoraDoSocial(social({ status: 'desligado_pela_liame' }), comSocial(), AGORA)).toEqual({ faixa: null, bloco: null });
  });

  it('o histórico: a resposta sugerida com a nota, as outras a pedido, a barrada sem o texto e o que aconteceu com o pedido', () => {
    const h = (over: Partial<TeamActivityItem>) => historicoDo(item(over), AGORA);
    expect(h({ kind: 'propos_resposta', count: 5 })).toMatchObject({
      titulo: 'Sugeriu a resposta a uma avaliação de 5 estrelas',
      texto: 'O pedido foi para Aprovações: nenhuma resposta sai sem a aprovação de uma pessoa, com o código do app.',
    });
    expect(h({ kind: 'propos_resposta', count: 1 }).titulo).toBe('Sugeriu a resposta a uma avaliação de 1 estrela');
    expect(h({ kind: 'propos_resposta', count: null }).titulo).toBe('Sugeriu a resposta a uma avaliação');
    expect(h({ kind: 'propos_outras', count: 2, mine: true, by: RODRIGO })).toMatchObject({ titulo: 'Escreveu outras sugestões para a avaliação de 2 estrelas', texto: 'A seu pedido. Elas entraram no mesmo pedido, em Aprovações.' });
    expect(h({ kind: 'propos_outras', count: 2, by: RODRIGO }).texto).toBe('A pedido de Rodrigo. Elas entraram no mesmo pedido, em Aprovações.');
    expect(h({ kind: 'sugestoes_barradas', count: 3, rules: ['regras_da_resposta', 'numeros'] })).toMatchObject({
      titulo: 'A conferência barrou as sugestões para a avaliação de 3 estrelas',
      texto:
        'Motivo: compensação prometida, o nome de alguém ou uma resolução que a loja não confirmou e um número que não está na avaliação nem em Minha marca. Nada foi para Aprovações, e o texto não foi guardado. Dá para responder escrevendo, em Avaliações.',
    });
    expect(h({ kind: 'sugestoes_barradas', count: null, rules: [] }).texto).toBe('Nada foi para Aprovações, e o texto não foi guardado. Dá para responder escrevendo, em Avaliações.');
    expect(h({ kind: 'resposta_aprovada', count: 5, mine: true, by: RODRIGO })).toMatchObject({
      titulo: 'Resposta à avaliação de 5 estrelas aprovada: foi para o Google',
      texto: 'Você aprovou. O Google confere antes de publicar; a situação está em Avaliações.',
    });
    expect(h({ kind: 'resposta_aprovada', count: null, by: RODRIGO })).toMatchObject({ titulo: 'Resposta aprovada: foi para o Google', texto: 'Rodrigo aprovou. O Google confere antes de publicar; a situação está em Avaliações.' });
    expect(h({ kind: 'resposta_recusada', count: 2 })).toMatchObject({ titulo: 'Resposta à avaliação de 2 estrelas recusada', texto: 'Uma pessoa recusou o pedido. Nada foi publicado.' });
    expect(h({ kind: 'resposta_retirada', detail: 'respondida_no_google' })).toMatchObject({ titulo: 'Tirou um pedido de resposta de Aprovações', texto: 'A avaliação foi respondida direto no Google. Nada foi publicado.' });
    expect(h({ kind: 'resposta_retirada', detail: 'avaliacao_mudou' }).texto).toBe('A pessoa editou a avaliação; as sugestões novas, para o texto de agora, chegam num pedido novo. Nada foi publicado.');
    expect(h({ kind: 'resposta_cancelada' })).toMatchObject({ titulo: 'Pedido de resposta cancelado', texto: 'O pedido saiu da fila antes da decisão. Nada foi publicado.' });
    expect(h({ kind: 'resposta_expirou' })).toMatchObject({ titulo: 'Pedido de resposta expirou sem decisão', texto: 'Ninguém decidiu no prazo. Nada foi publicado.' });
    expect(h({ kind: 'resposta_falhou' })).toMatchObject({ titulo: 'Resposta aprovada, mas não publicada', texto: 'O envio ao Google falhou. O motivo está no pedido, em Aprovações.' });
  });

  it('desenhado: a ficha no desenho dos outros, com "Abrir Avaliações" no lugar de "Conversar sobre ele" e o modo Aprovação à vista', () => {
    const html = desenhar({ t: comSocial(), escolhido: 'social', comConversa: true });
    expect(html).toContain('<h2 id="eqp-det-t" tabindex="-1">Social media</h2>');
    expect(html).toContain('Posts e avaliações');
    expect(html).toContain('Modo: Aprovação');
    expect(html).toContain('href="/avaliacoes"');
    expect(html).toContain('Abrir Avaliações');
    expect(html).not.toContain('Conversar sobre ele');
    expect(html).toContain('<h3>Esperando uma decisão</h3>');
    expect(html).toContain('<b>1 resposta espera uma decisão</b>');
    expect(html).toContain('id="eqp-bt-aprovacoes"');
    expect(html).toContain('id="eqp-social-agora"');
    expect(html).toContain('id="eqp-social-modo"');
    expect(html).toContain('nenhuma resposta sai sozinha');
    expect(html).toContain('<h3>Respostas em outubro</h3>');
    expect(html).not.toContain('<h3>Acerto</h3>');
    expect(html).not.toContain('O que as mensagens trouxeram');
    expect(html).toContain('O custo das sugestões de cada avaliação é medido pelo Liame');
    expect(html).toContain('Desligar este funcionário');
    expect(html).toContain('<b>Nunca:</b> publicar sem a aprovação de uma pessoa, com o código do app; prometer desconto, brinde ou reembolso numa resposta; citar o nome de quem avaliou;');
    // A ficha é de quem vê, e a de 1 ou 2 estrelas só o dono aprova: nada de "a sua decisão" (V128).
    expect(html).not.toContain('a sua decisão');
    expect(html).not.toMatch(/NaN|undefined|\[object Object\]/);
  });

  it('desenhado: sem loja do Perfil, o caminho que resolve; desligado, o que continua valendo; não ligado, sem botão nem números', () => {
    const semPerfil = desenhar({ t: comSocial({ blocked_by: 'sem_perfil', stats: SEM_RESPOSTAS }), escolhido: 'social' });
    expect(semPerfil).toContain('Nenhuma loja do Perfil no Google conectada');
    expect(semPerfil).toContain('href="/contas"');
    expect(semPerfil).not.toContain('id="eqp-social-agora"');
    // O modo dele continua à vista: ele trabalha assim que houver avaliação para responder.
    expect(semPerfil).toContain('id="eqp-social-modo"');

    const pausa = { by: RODRIGO, at: '2026-09-30T21:20:00.000Z', reason: 'Vamos responder à mão' };
    const desligado = desenhar({ t: comSocial({ status: 'desligado', paused: pausa }), escolhido: 'social' });
    expect(desligado).toContain('Desligado por Rodrigo em');
    expect(desligado).toContain('Motivo: &quot;Vamos responder à mão&quot;. Enquanto estiver desligado, ele não sugere resposta nesta marca e não custa nada. O pedido que já está em Aprovações segue lá: dá para aprovar ou recusar. Em Avaliações, dá para responder escrevendo.');
    expect(desligado).toContain('Ligar de novo');
    expect(desligado).toContain('Abrir Avaliações');
    expect(desligado).toContain('<h3>Esperando uma decisão</h3>');

    const naoLigado = desenhar({ t: comSocial({ status: 'desligado_pela_liame', stats: SEM_RESPOSTAS }), escolhido: 'social' });
    expect(naoLigado).toContain('O Social media ainda não está ligado para esta empresa');
    expect(naoLigado).toContain('Quem liga é a Liame, a pedido do dono. Enquanto isso, ele não sugere resposta e não custa nada. Em Avaliações, dá para responder escrevendo.');
    expect(naoLigado).toContain('Desligado pela Liame');
    for (const fora of ['Abrir Avaliações', 'Ligar de novo', 'Desligar este funcionário', 'Respostas em outubro', 'Custo em outubro', 'id="eqp-social-agora"', 'id="eqp-social-modo"']) expect(naoLigado, fora).not.toContain(fora);
    // Quem não gerencia a equipe vê a ficha e o atalho, sem o botão de desligar.
    const soVe = desenhar({ t: comSocial({}, { can_manage: false }), escolhido: 'social' });
    expect(soVe).toContain('Abrir Avaliações');
    expect(soVe).not.toContain('Desligar este funcionário');
    // Sobre ele não há "Conversar sobre ele": o atalho é a tela Avaliações.
    expect(podeConversarSobre('social', comSocial(), true)).toBe(false);
    expect(perguntaSobre('social')).toBe('Quero falar sobre o trabalho do Social media: o que ele fez este mês?');
  });
});

describe('o Social media com os posts (A6 · Z6, os posts, parte 3b; P21 inteiro)', () => {
  const RODRIGO = { id: uuid(9), name: 'Rodrigo' };
  /** Os posts do mês: 4 propostos, 2 publicados, 1 esperando, 1 recusado; e 3 respostas sugeridas. */
  const NUMEROS = [
    stat('posts_propostos', 4),
    stat('posts_publicados', 2),
    stat('posts_recusados', 1),
    stat('posts_esperando', 1),
    stat('posts_barrados', 0),
    stat('respostas_propostas', 3),
    stat('respostas_aprovadas', 2),
    stat('respostas_recusadas', 0),
    stat('respostas_esperando', 0),
    stat('sugestoes_barradas', 0),
    stat('retiradas_na_conferencia', 0),
  ];
  const SEM_NADA = NUMEROS.map((s) => stat(s.key, 0, s.unit));
  const com = (mudar: Record<string, number>) => NUMEROS.map((s) => (s.key in mudar ? stat(s.key, mudar[s.key]!, s.unit) : s));
  const social = (over: Partial<TeamMember> = {}): TeamMember =>
    membro('social', { stats: NUMEROS, in_progress: null, blocked_by: null, works_on: ['posts', 'respostas'], cost: { usd_micros: '23000', calls: 7 }, ...over });
  const comSocial = (over: Partial<TeamMember> = {}, daEquipe: Partial<TeamResponse> = {}): TeamResponse => {
    const t = equipe(daEquipe);
    return { ...t, members: [...t.members, social(over)] };
  };
  const frase = (m: TeamMember) => {
    const a = agoraDoSocial(m, comSocial(), AGORA);
    return { faixa: a.faixa, titulo: a.bloco?.titulo ?? null, texto: a.bloco ? a.bloco.frase.map((x) => x.texto).join('') : null, aprovacoes: a.bloco?.aprovacoes ?? null };
  };
  const DESDE = '2026-10-03T15:20:00.000Z';
  const dias = (count: number) => ({ subject: null, count, by: null, since: DESDE, kind: 'posts' });

  it('os trabalhos ligados: os posts, as respostas, os dois ou nenhum; sem a lista (a API de antes), só as respostas', () => {
    expect(trabalhosDoSocial({ works_on: ['posts'] })).toEqual({ posts: true, respostas: false });
    expect(trabalhosDoSocial({ works_on: ['respostas'] })).toEqual({ posts: false, respostas: true });
    expect(trabalhosDoSocial({ works_on: ['posts', 'respostas'] })).toEqual({ posts: true, respostas: true });
    expect(trabalhosDoSocial({ works_on: [] })).toEqual({ posts: true, respostas: true });
    expect(trabalhosDoSocial({})).toEqual({ posts: false, respostas: true });
    // A ficha: com os posts, a do P21 (o canal e a hora de agora); só com as respostas, a de antes.
    expect(fichaDo('social', social()).faz).toEqual([
      'Transforma o item da pauta da semana em post, com o texto de cada canal',
      'Escolhe a foto entre as Fotos da empresa e marca o post para as 19h do dia',
      'Propõe a resposta às avaliações do Google',
    ]);
    expect(fichaDo('social', social({ works_on: ['posts'] })).nunca).toEqual([
      'Publicar sem a sua aprovação com o código do app',
      'Criar imagem com IA ou usar foto que não seja das Fotos da empresa',
      'Publicar fora das 8h às 22h',
    ]);
    expect(fichaDo('social', social({ works_on: ['posts'] })).resumo).not.toContain('avaliações');
    expect(fichaDo('social', social({ works_on: ['respostas'] }))).toEqual(fichaDo('social', undefined));
    expect(diaDoPost('2026-10-30')).toBe('sexta, 30/10');
  });

  it('a linha da lista, os números do mês e o custo: os posts primeiro, as respostas ao lado', () => {
    const linha = (over: Partial<TeamMember>) => atividadeDo(social(over), 'outubro', AGORA);
    expect(linha({ blocked_by: 'sem_rede' })).toBe('Espera uma rede conectada para publicar');
    expect(linha({ blocked_by: 'sem_fotos' })).toBe('Espera as primeiras Fotos da empresa');
    expect(linha({ blocked_by: 'limite_de_ia_do_dia' })).toBe('O limite de IA de hoje acabou; 1 post espera a sua decisão');
    expect(linha({ working_now: true, in_progress: dias(1) })).toBe('Escrevendo o post da pauta; 1 post espera a sua decisão');
    expect(linha({ working_now: true, in_progress: dias(2), stats: com({ posts_esperando: 0 }) })).toBe('Escrevendo os posts de 2 dias da pauta');
    expect(linha({ working_now: true, in_progress: { subject: null, count: 3, by: null, since: DESDE }, stats: com({ posts_esperando: 0 }) })).toBe('Escrevendo as sugestões de 3 avaliações');
    expect(linha({})).toBe('1 post espera a sua decisão');
    expect(linha({ stats: com({ posts_esperando: 0, respostas_esperando: 2 }) })).toBe('2 respostas esperam uma decisão');
    expect(linha({ blocked_by: 'sem_pauta', stats: com({ posts_esperando: 0 }) })).toBe('Sem pauta aprovada nesta semana');
    expect(linha({ stats: com({ posts_esperando: 0 }) })).toBe('Propôs 4 posts em outubro');
    expect(linha({ stats: SEM_NADA })).toBe('Nenhum post proposto em outubro');

    expect(acertoDo(social(), 'outubro')).toEqual([
      { valor: '4', rotulo: 'posts propostos' },
      { valor: '2', rotulo: 'aprovados e publicados' },
      { valor: '1', rotulo: 'esperando a sua decisão' },
      { valor: '1', rotulo: 'recusado por você' },
      { valor: '3', rotulo: 'respostas a avaliações propostas' },
    ]);
    // Sem nada no mês, os três do P21 (zerados); o dia barrado aparece só quando houve; sem as respostas, nada delas.
    expect(acertoDo(social({ stats: SEM_NADA, works_on: ['posts'] }), 'outubro')).toEqual([
      { valor: '0', rotulo: 'posts propostos' },
      { valor: '0', rotulo: 'aprovados e publicados' },
      { valor: '0', rotulo: 'esperando a sua decisão' },
    ]);
    expect(acertoDo(social({ stats: com({ posts_barrados: 1 }), works_on: ['posts'] }), 'outubro')).toContainEqual({ valor: '1', rotulo: 'dia barrado na conferência' });
    expect(custoDo(social(), equipe()).rotulo).toBe('custo de IA para escrever 4 posts e 3 respostas');
    expect(custoDo(social({ stats: com({ respostas_propostas: 0 }) }), equipe()).rotulo).toBe('custo de IA para escrever 4 posts');
    expect(custoDo(social({ stats: SEM_NADA }), equipe()).rotulo).toBe('ele só custa quando escreve');
  });

  it('o que acontece agora: sem rede e sem Fotos com o caminho, o limite com os dias, escrevendo, esperando você e sem pauta', () => {
    expect(frase(social({ blocked_by: 'sem_rede' }))).toMatchObject({
      faixa: { tipo: 'acao', icone: 'plug', titulo: 'Nenhuma rede conectada para publicar', destino: { href: '/contas', rotulo: 'Abrir Contas conectadas' } },
      titulo: 'Esperando você',
      texto: '1 post espera a sua decisão em Aprovações: você vê o texto de cada canal, a foto e a hora, e aprova com o código do app.',
    });
    expect(frase(social({ blocked_by: 'sem_fotos', stats: SEM_NADA }))).toMatchObject({
      faixa: { tipo: 'acao', icone: 'camera', titulo: 'Nenhuma foto da empresa ainda', destino: { href: '/fotos', rotulo: 'Abrir Fotos' } },
      titulo: null,
    });
    expect(frase(social({ blocked_by: 'limite_de_ia_do_mes', in_progress: dias(2), stats: SEM_NADA })).faixa).toMatchObject({
      tipo: 'atencao',
      titulo: 'O limite de uso de IA de outubro foi atingido',
      texto: '2 dias da pauta esperam o post dele, que fica para quando o mês virar. Dá para fazer o post à mão, na Agenda.',
    });
    expect(frase(social({ working_now: true, in_progress: dias(1), stats: com({ posts_esperando: 0 }) }))).toMatchObject({
      titulo: 'Agora',
      texto: `Está escrevendo o post de 1 dia da pauta, na fila ${quandoNaFrase(DESDE, AGORA)}: o texto de cada canal e a foto, escolhida entre as Fotos da empresa. O Compliance confere antes de o pedido chegar em Aprovações.`,
      aprovacoes: false,
    });
    // O que espera a decisão nunca some: os posts e, com as respostas ligadas, as respostas.
    expect(frase(social({ stats: com({ respostas_esperando: 2 }) })).texto).toBe(
      '1 post espera a sua decisão e 2 respostas esperam uma decisão em Aprovações: você vê o texto de cada canal, a foto e a hora, e aprova com o código do app.',
    );
    expect(frase(social({ blocked_by: 'sem_pauta', stats: com({ posts_esperando: 0 }) }))).toMatchObject({
      titulo: 'Ele propõe a partir da pauta',
      texto: 'Nenhuma pauta aprovada nesta semana. Ele propõe um post para cada item da pauta da semana que o Estrategista monta e você aprova; as respostas às avaliações ele propõe quando chega avaliação nova.',
    });
    expect(frase(social({ stats: com({ posts_esperando: 0 }) }))).toMatchObject({ titulo: 'Nada esperando você', texto: 'Os posts de outubro já foram decididos. Eles estão na Agenda.' });
    expect(frase(social({ stats: SEM_NADA, works_on: ['posts'] })).texto).toBe(
      'Nenhum post proposto em outubro. Ele propõe o post de amanhã e o de depois de amanhã a partir da pauta da semana aprovada, e o pedido chega em Aprovações.',
    );
    expect(agoraDoSocial(social({ status: 'desligado_pela_liame' }), comSocial(), AGORA)).toEqual({ faixa: null, bloco: null });
  });

  it('o histórico dos posts: o dia, o item da pauta e as redes; nunca o texto do post', () => {
    const h = (over: Partial<TeamActivityItem>) => historicoDo(item(over), AGORA);
    const DIA = { from: '2026-10-30', to: '2026-10-30' };
    const ITEM = 'O combo de sexta, para lembrar do fim de semana';
    expect(h({ kind: 'propos_post', subject: ITEM, period: DIA, rules: ['instagram', 'facebook'] })).toMatchObject({
      titulo: 'Propôs o post de sexta, 30/10',
      texto: `Do item da pauta “${ITEM}”: no Instagram e na Página do Facebook, às 19:00. Espera a decisão em Aprovações.`,
    });
    expect(h({ kind: 'propos_post', subject: null, period: DIA, rules: ['instagram'] }).texto).toBe('No Instagram, às 19:00. Espera a decisão em Aprovações.');
    expect(h({ kind: 'post_barrado', subject: null, period: DIA, rules: ['regras_do_post', 'numeros'] })).toMatchObject({
      titulo: 'A conferência barrou o post de sexta, 30/10',
      texto:
        'Motivo: o link escrito, a chamada do canal errado, hashtags demais, ou "grátis", desconto ou preço que não estão no item nem em Minha marca e um número que não está no item, no dia nem em Minha marca. Nada foi para Aprovações, e o texto não foi guardado. Dá para fazer o post à mão, na Agenda.',
    });
    expect(h({ kind: 'post_sem_foto', period: DIA })).toMatchObject({
      titulo: 'Não propôs o post de sexta, 30/10',
      texto: 'Nenhuma das Fotos da empresa combinava com o item. Dá para enviar a foto em Fotos ou fazer o post à mão, na Agenda.',
    });
    expect(h({ kind: 'post_publicado', period: DIA, rules: ['instagram'], mine: true, by: RODRIGO })).toMatchObject({ titulo: 'O post de sexta, 30/10 saiu', texto: 'Você aprovou. Saiu no Instagram.' });
    expect(h({ kind: 'post_publicado', period: DIA, rules: ['instagram', 'facebook'], by: RODRIGO }).texto).toBe('Rodrigo aprovou. Saiu no Instagram e na Página do Facebook.');
    expect(h({ kind: 'post_nao_saiu', period: DIA })).toMatchObject({ titulo: 'O post de sexta, 30/10 não saiu', texto: 'Ele não saiu em nenhuma rede. O motivo está no post, na Agenda.' });
    expect(h({ kind: 'post_recusado', period: DIA })).toMatchObject({ titulo: 'Post de sexta, 30/10 recusado', texto: 'Uma pessoa recusou o pedido. Nada foi publicado.' });
    expect(h({ kind: 'post_cancelado', period: DIA }).titulo).toBe('Post de sexta, 30/10 cancelado');
    expect(h({ kind: 'post_expirou', period: null }).titulo).toBe('Pedido do post expirou sem decisão');
  });

  it('desenhado: a ficha do P21, com "Abrir a Agenda", "Posts em outubro" e o modo; desligado e não ligado com o texto dos posts', () => {
    const html = desenhar({ t: comSocial(), escolhido: 'social', comConversa: true });
    expect(html).toContain('Abrir a Agenda');
    expect(html).toContain('href="/agenda"');
    expect(html).not.toContain('Abrir Avaliações');
    expect(html).toContain('<h3>Esperando você</h3>');
    expect(html).toContain('<b>1 post espera a sua decisão</b>');
    expect(html).toContain('nenhum post sai sozinho');
    expect(html).toContain('<h3>Posts em outubro</h3>');
    expect(html).toContain('O custo de cada post e das sugestões de cada avaliação é medido pelo Liame');
    expect(html).toContain('<b>Nunca:</b> publicar sem a sua aprovação com o código do app; criar imagem com IA ou usar foto que não seja das Fotos da empresa;');
    expect(html).not.toMatch(/NaN|undefined|\[object Object\]/);

    const semRede = desenhar({ t: comSocial({ blocked_by: 'sem_rede', stats: SEM_NADA, works_on: ['posts'] }), escolhido: 'social' });
    expect(semRede).toContain('Nenhuma rede conectada para publicar');
    expect(semRede).toContain('href="/contas"');
    expect(semRede).toContain('O custo de cada post é medido pelo Liame');

    const pausa = { by: RODRIGO, at: '2026-09-30T21:20:00.000Z', reason: null };
    const desligado = desenhar({ t: comSocial({ status: 'desligado', paused: pausa }), escolhido: 'social' });
    expect(desligado).toContain('Enquanto estiver desligado, ele não propõe post nem resposta e não custa nada. O que já está em Aprovações segue lá, e o post aprovado sai na hora marcada (dá para cancelar na Agenda).');

    const naoLigado = desenhar({ t: comSocial({ status: 'desligado_pela_liame', stats: SEM_NADA, works_on: [] }), escolhido: 'social' });
    expect(naoLigado).toContain('Quem liga é a Liame, a pedido do dono. Enquanto isso, ninguém propõe post e ele não custa nada. O &quot;Novo post&quot; da Agenda continua para quem escreve à mão.');
    for (const fora of ['Abrir a Agenda', 'Posts em outubro', 'Custo em outubro', 'id="eqp-social-modo"']) expect(naoLigado, fora).not.toContain(fora);
  });
});

describe('Sua equipe com o anúncio de bebida (A4 · X10, P53)', () => {
  /** A equipe com o Criativo e o Social media; o Gestor de tráfego segue em sombra, como na `equipe()`. */
  const comOsTres = (): TeamResponse => {
    const t = equipe();
    return { ...t, members: [...t.members, membro('criativo', { in_progress: null, blocked_by: null }), membro('social', { in_progress: null, blocked_by: null })] };
  };
  const linhaDo = (html: string, chave: string) => {
    const i = html.indexOf(`id="eqp-item-${chave}"`);
    const fim = html.indexOf('</button>', i);
    return i < 0 ? '' : html.slice(i, fim);
  };
  const GESTOR = 'Na campanha de bebida, ele põe 18+, só os Feeds, o cardápio e “Saiba mais”, e confere tudo antes de criar e de ativar.';

  it('ligado: cada funcionário diz o que faz com a bebida, e a nota das mensagens; o nome da tarefa só no Pro', () => {
    const html = desenhar({ t: comOsTres(), bebida: 'ligado' });
    expect(linhaDo(html, 'criativo')).toContain('<span class="eqp-bebida">Ele escreve anúncio de bebida com o aviso obrigatório, só para maiores de 18.</span>');
    expect(linhaDo(html, 'trafego')).toContain(`<span class="eqp-bebida">${GESTOR}</span>`);
    expect(linhaDo(html, 'social')).toContain(`<span class="eqp-bebida">${SOCIAL_SEM_BEBIDA}</span>`);
    // Quem não mexe com anúncio fica sem a linha.
    for (const chave of ['lia', 'analista', 'relatorios', 'compliance', 'estrategista', 'pesquisador']) expect(linhaDo(html, chave), chave).not.toContain('eqp-bebida');
    expect(html).toContain(`<p class="explica-nota eqp-bebida-nota">Os anúncios com bebida alcoólica estão ligados em Minha marca. ${MENSAGENS_SEM_BEBIDA}</p>`);
    expect(html).not.toContain(BEBIDA_NO_CRIATIVO_PRO);
    expect(desenhar({ t: comOsTres(), bebida: 'ligado', modo: 'pro' })).toContain(`${MENSAGENS_SEM_BEBIDA} ${BEBIDA_NO_CRIATIVO_PRO}</p>`);
  });

  it('desligado ou ainda não disponível: o Criativo não escreve, o Gestor fica sem a linha; sem a leitura do ajuste, a tela fica como antes', () => {
    for (const modo of ['lite', 'pro'] as const) {
      const desligado = desenhar({ t: comOsTres(), bebida: 'desligado', modo });
      expect(linhaDo(desligado, 'criativo')).toContain('<span class="eqp-bebida">Ele não escreve anúncio de bebida alcoólica.</span>');
      expect(linhaDo(desligado, 'trafego')).not.toContain('eqp-bebida');
      expect(linhaDo(desligado, 'social')).toContain(SOCIAL_SEM_BEBIDA);
      expect(desligado).toContain(`Os anúncios com bebida alcoólica estão desligados em Minha marca. ${MENSAGENS_SEM_BEBIDA}</p>`);
      expect(desligado, modo).not.toContain(BEBIDA_NO_CRIATIVO_PRO);
    }
    const indisponivel = desenhar({ t: comOsTres(), bebida: 'indisponivel', modo: 'pro' });
    expect(linhaDo(indisponivel, 'criativo')).toContain('Ele não escreve anúncio de bebida alcoólica.');
    expect(indisponivel).toContain(`Os anúncios com bebida alcoólica ainda não estão disponíveis para a empresa. ${MENSAGENS_SEM_BEBIDA}</p>`);
    expect(indisponivel).not.toContain(BEBIDA_NO_CRIATIVO_PRO);
    // Quem não pode ver o ajuste (sem `dossie.ver`) ou a leitura que falhou: nada de bebida na tela.
    for (const bebida of [null, undefined]) {
      const semLeitura = desenhar({ t: comOsTres(), bebida, modo: 'pro' });
      for (const fora of ['eqp-bebida', 'bebida alcoólica']) expect(semLeitura, `${bebida}: ${fora}`).not.toContain(fora);
    }
  });
});
