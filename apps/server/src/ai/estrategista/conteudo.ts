import { CONTENT_FORMATS, type ContentInstagramXray } from '@liame/contracts';
import { z } from 'zod';
import { chavesDoNome, textoComparavel } from '../../conteudo/produtos.js';
import { FAIXAS_DE_HORA, MINIMO_POR_FORMATO } from '../../conteudo/raio-x.js';
import { type Conferencia, type ContextoDasRegras, conferirItens, DIAS_SEM_REPETIR_FOTO, diasEntre, HORA_MAXIMA, HORA_MINIMA, type ItemProposto } from '../../conteudo/regras.js';
import { conferirTexto, nomesPoliticos } from '../../policy/texto.js';
import { dia } from '../registro/formatos.js';
import { conferirNumeros } from '../verificador-numeros.js';

// O calendário do plano de conteúdo que o Estrategista monta (PC5, parte 2; seção 7 do `plano-conteudo.md`), sem banco e
// sem modelo: o que ele lê (o pedido, o raio-x, os produtos, as datas, as Fotos e o que já está agendado, tudo calculado
// pelo código), o formato da resposta e a conferência. A IA propõe; o código decide o que pode (D-PC-2): o item que não
// passa nas regras R1 a R7, no Compliance ou na conferência dos números sai do calendário, e o calendário com itens de
// menos volta para o Estrategista. A geração (worker), o eval e os testes usam as mesmas funções.

export const TAREFA_ESTRATEGISTA_CONTEUDO = 'estrategista_conteudo';
export const WORKFLOW_DO_CONTEUDO = 'estrategista.conteudo';

export const PILARES = ['produto', 'bastidor', 'prova', 'oferta', 'data', 'comunidade'] as const;
export const METRICAS = ['alcance', 'envios', 'salvos', 'comentarios', 'seguidores', 'pedidos'] as const;
export type Formato = (typeof CONTENT_FORMATS)[number];
export type Objetivo = 'marca' | 'engajamento' | 'seguidores' | 'produto' | 'sugerir';

/** O que vai ao modelo, no máximo (o resto não cabe num pedido nem ajuda a escolher). */
export const FOTOS_NO_PEDIDO = 60;
export const PRODUTOS_NO_PEDIDO = 15;
export const DATAS_NO_PEDIDO = 40;
/** Os textos do item, no máximo (o Social media escreve a peça depois, na PC6). */
export const TAMANHO = { ideia: 300, chamada: 150, porque: 300, produzir: 200, resumo: 400 } as const;
/** O calendário que perdeu mais do que isto na conferência volta para o Estrategista (conta como tentativa). */
export const PARTE_MINIMA_DO_PEDIDO = 0.75;

/** A resposta do Estrategista: frouxa de propósito (o código confere cada campo e diz o que falhou). */
export const RespostaDoCalendario = z.strictObject({
  /** Uma ou duas frases com o que o plano propõe. */
  resumo: z.string(),
  itens: z.array(
    z.strictObject({
      /** AAAA-MM-DD, um dos dias do período. */
      dia: z.string(),
      /** HH:MM no fuso da loja. */
      hora: z.string(),
      formato: z.string(),
      pilar: z.string(),
      metrica: z.string(),
      /** A referência da foto ou do vídeo de Fotos (F1, F2…), ou nula. */
      foto: z.string().nullable(),
      /** O que fotografar quando nenhuma foto serve (nulo com foto). */
      foto_a_produzir: z.string().nullable(),
      ideia: z.string(),
      chamada: z.string().nullable(),
      /** O código do produto da lista (copiado exato), ou nulo. */
      produto: z.string().nullable(),
      /** A referência da data da lista (D1, D2…), ou nula. */
      data: z.string().nullable(),
      porque: z.string(),
      reels_de_teste: z.boolean(),
    }),
  ),
});
export type RespostaDoCalendario = z.infer<typeof RespostaDoCalendario>;

export interface FotoDoPedido {
  /** F1, F2…, na ordem em que vão ao modelo. */
  ref: string;
  id: string;
  video: boolean;
  produto: string | null;
  descricao: string | null;
  /**
   * O último dia em que a foto saiu num post do Liame (AAAA-MM-DD), ou nulo. Com as quase iguais (PC3, parte 1; D-PC-37),
   * o último dia do grupo inteiro: a foto do grupo que saiu põe as outras para descansar.
   */
  ultimoUso: string | null;
  /** O grupo das quase iguais (a mesma chave em todas do grupo: contam como a mesma foto na R4); nulo ou ausente sem grupo. */
  grupo?: string | null;
}

export interface DataDoPedido {
  /** D1, D2…, na ordem em que vão ao modelo. */
  ref: string;
  /** A chave da data guardada no item (`date_ref`): a origem, o dia e o nome. */
  chave: string;
  dia: string;
  fim: string;
  nome: string;
  tipo: string;
  fonte: string;
  combinaComOCardapio: boolean;
}

export interface ProdutoDoPedido {
  codigo: string;
  nome: string;
  pedidos: number;
  tendencia: string;
  destaques: string[];
}

export interface PedidoDoCalendario {
  marca: string;
  /** O dossiê como o modelo lê (`dossieParaOModelo().texto`), ou nulo sem dossiê. */
  dossie: string | null;
  hoje: string;
  de: string;
  ate: string;
  objetivo: Objetivo;
  destaque: { kind: 'produto' | 'oferta' | 'evento'; label: string } | null;
  canais: string[];
  mix: Record<Formato, number>;
  teto: { feed: number; stories: number; feedGapMin: number };
  meta: { metric: string; target: number } | null;
  /** O que já está agendado ou publicado nos dias do plano (fora dele): conta no teto. */
  agendados: Array<{ day: string; time: string; format: 'feed' | 'story' }>;
  /** O raio-x da conta; nulo com menos de 10 posts com números (o padrão do mercado, marcado como teste: D-PC-21). */
  raioX: ContentInstagramXray | null;
  /** Os pedidos da loja por hora (24 números), ou nulo sem o Regem. */
  vendasPorHora: number[] | null;
  /** Os produtos do ranking (os mais vendidos), ou nulo sem o Regem. */
  produtos: ProdutoDoPedido[] | null;
  datas: DataDoPedido[];
  fotos: FotoDoPedido[];
}

const DIAS_DA_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;
const NOME_DA_FAIXA: Record<string, string> = { madrugada: 'madrugada', manha: 'manhã', almoco: 'almoço', tarde: 'tarde', fim_da_tarde: 'fim da tarde', noite: 'noite' };
const NOME_DO_FORMATO: Record<string, string> = { reels: 'Reels', carrossel: 'carrossel', foto: 'foto', video: 'vídeo', story: 'Stories' };
const NOME_DO_DESTAQUE: Record<string, string> = {
  vende_bem_nunca_apareceu: 'vende bem e nunca apareceu no Instagram',
  margem_boa_pouca_venda: 'margem boa e pouca venda',
  subindo: 'vendas subindo',
};

/** O que cada objetivo pede (a tabela da seção 7.3). */
export const OBJETIVOS: Record<Objetivo, { nome: string; pesa: string; medido: string }> = {
  marca: { nome: 'Força da marca', pesa: 'Reels com o jeito da casa, carrossel de história e bastidor', medido: 'alcance e visualizações' },
  engajamento: { nome: 'Engajamento', pesa: 'carrossel, pergunta no texto e Stories', medido: 'envios, salvos e comentários por mil alcançados' },
  seguidores: { nome: 'Seguidores', pesa: 'Reels originais e conteúdo que se compartilha', medido: 'seguidores ganhos e visitas ao perfil' },
  produto: { nome: 'Divulgar um produto', pesa: 'o produto em Reels, carrossel e Stories, com o Story chamando para o link do perfil', medido: 'pedidos pelo link e pelo cupom' },
  sugerir: { nome: 'O Liame escolhe', pesa: 'o que o raio-x mostra que funciona na conta', medido: 'a métrica de cada item' },
};

const diaDaSemana = (d: string): string => DIAS_DA_SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]!;
const inteiro = (n: number | null | undefined): string | null => (n === null || n === undefined ? null : Math.round(n).toLocaleString('pt-BR'));
const decimal = (n: number | null | undefined): string | null => (n === null || n === undefined ? null : n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }));

/** Os dias do período, em ordem (AAAA-MM-DD). */
export function diasDoPeriodo(de: string, ate: string): string[] {
  const n = diasEntre(de, ate);
  return Array.from({ length: n + 1 }, (_, i) => new Date(Date.parse(`${de}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
}

/** A chave guardada da data (`date_ref`): a origem, o dia e o nome. */
export const chaveDaData = (origem: string, d: string, nome: string): string => `${origem}:${d}:${nome}`.slice(0, 200);

/**
 * As datas que vão ao modelo e que um item pode citar: a de nome político ou eleitoral fica de fora, pela mesma regra do
 * nome político da marca (`nomesPoliticos`, que nem chama a IA). Sem a data no contexto, o modelo não tem o que citar nem
 * o que explicar que deixou de fora (a 6ª rodada paga escreveu "sem data cívica de eleição" no resumo, e o Compliance
 * recusou o calendário). Vale no contexto e na conferência: o item que citar a data de fora sai pela R6.
 */
export function datasDoModelo(datas: readonly DataDoPedido[]): DataDoPedido[] {
  return datas.filter((d) => nomesPoliticos([d.nome]).length === 0);
}

/** As semanas do período (de segunda a domingo, cortadas no começo e no fim do período), em ordem. */
export function semanasDoPeriodo(de: string, ate: string): Array<[string, string]> {
  const semanas: Array<[string, string]> = [];
  for (const d of diasDoPeriodo(de, ate)) {
    const ultima = semanas[semanas.length - 1];
    if (ultima && new Date(`${d}T12:00:00Z`).getUTCDay() !== 1) ultima[1] = d;
    else semanas.push([d, d]);
  }
  return semanas;
}

/** O Reels de teste no contexto: no objetivo de seguidores, um por semana do período; nos outros, nenhum (regra 9). */
function linhaDoReelsDeTeste(p: PedidoDoCalendario): string {
  if (p.objetivo !== 'seguidores' || p.mix.reels === 0) return 'Reels de teste (reels_de_teste verdadeiro): nenhum neste plano; reels_de_teste vai falso em todo item.';
  const semanas = semanasDoPeriodo(p.de, p.ate).map(([a, b]) => (a === b ? `em ${a}` : `de ${a} a ${b}`));
  return `Reels de teste (reels_de_teste verdadeiro): no máximo um em cada semana do período (${semanas.join('; ')}), só em Reels; os outros itens vão com reels_de_teste falso. O "teste" que o porquê diz sem raio-x não é o Reels de teste.`;
}

/**
 * As linhas do raio-x para o modelo, com os números como a tela os mostra. Com `semVagaNoFeed` (o dia da semana e os dias
 * do período sem vaga no feed), o melhor horário que cai num dia lotado diz isso: o contexto não oferece horário de post
 * do feed em dia sem vaga (a 5ª e a 6ª rodadas pagas puseram um post do feed no domingo cheio, o melhor horário do raio-x).
 */
export function linhasDoRaioX(x: ContentInstagramXray, semVagaNoFeed?: ReadonlyMap<number, readonly string[]>): string[] {
  const linhas: string[] = [];
  const formatos = x.formats
    .filter((f) => f.posts > 0)
    .map((f) => {
      const partes = [`${NOME_DO_FORMATO[f.kind] ?? f.kind}: ${f.posts} posts${f.test ? ` (teste: menos de ${MINIMO_POR_FORMATO})` : ''}`];
      if (f.reach_mean !== null) partes.push(`alcance médio ${inteiro(f.reach_mean)}`);
      if (f.shares_per_1000 !== null) partes.push(`envios por mil ${decimal(f.shares_per_1000)}`);
      if (f.saves_per_1000 !== null) partes.push(`salvos por mil ${decimal(f.saves_per_1000)}`);
      return partes.join(', ');
    });
  linhas.push(`- Formatos: ${formatos.length ? formatos.join('; ') : 'nenhum post com números'}.`);
  const melhores = [...x.when.grid]
    .filter((c) => c.posts >= 2 && c.reach_median !== null)
    .sort((a, b) => (b.reach_median ?? 0) - (a.reach_median ?? 0))
    .slice(0, 4)
    .map((c) => {
      const faixa = FAIXAS_DE_HORA.find((f) => f.id === c.band);
      const horas = faixa ? ` (${faixa.de}h às ${faixa.ate}h)` : '';
      const lotados = semVagaNoFeed?.get(c.weekday) ?? [];
      const lotado = lotados.length ? `, mas neste plano ${lotados.join(' e ')} não tem vaga no feed (só Stories)` : '';
      return `${DIAS_DA_SEMANA[c.weekday]} ${NOME_DA_FAIXA[c.band] ?? c.band}${horas}: alcance mediano ${inteiro(c.reach_median)} em ${c.posts} posts${lotado}`;
    });
  if (melhores.length) linhas.push(`- Melhores horários pelo alcance: ${melhores.join('; ')}.`);
  if (x.when.weekdays_without_posts.length) linhas.push(`- Dias da semana sem post: ${x.when.weekdays_without_posts.map((d) => DIAS_DA_SEMANA[d]).join(', ')}.`);
  const t = x.trend;
  if (t.last.reach_mean !== null || t.previous.reach_mean !== null) {
    linhas.push(
      `- Alcance médio por post: de ${dia(t.last.from)} a ${dia(t.last.to)}, ${inteiro(t.last.reach_mean) ?? 'sem número'} (${t.last.posts} posts); de ${dia(t.previous.from)} a ${dia(t.previous.to)}, ${inteiro(t.previous.reach_mean) ?? 'sem número'} (${t.previous.posts} posts).`,
    );
  }
  if (x.captions.with_question_pct !== null) linhas.push(`- Legendas com pergunta: ${inteiro(x.captions.with_question_pct)}% dos posts.`);
  return linhas;
}

const minutosDaHora = (hora: string): number => {
  const [h, m] = hora.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const horaDosMinutos = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** O lugar que sobra num dia do período, pela mesma conta da R2 (`conferirItens`): o teto do dia, o espaço entre posts do feed e o agendado. */
export interface LugarDoDia {
  dia: string;
  /** Quantos posts do feed ainda cabem no dia: o teto menos o agendado, e só o que cabe nas horas livres. */
  feed: number;
  /** As faixas de hora (em minutos do dia) em que um post do feed pode sair, quando um post do feed agendado aperta o dia; nulo sem aperto. */
  janelas: Array<[number, number]> | null;
  stories: number;
  agendados: Array<{ time: string; format: 'feed' | 'story' }>;
}

/**
 * O que cabe em cada dia do período, já descontado o que está agendado: a conta que o modelo erra quando a faz sozinho
 * (a 1ª rodada paga, de 29/11/2026, pôs post do feed em dia cheio). É a régua da R2: o post do feed a menos de
 * `feedGapMin` minutos de outro sai; exatamente no espaço, vale.
 */
export function lugarDosDias(p: PedidoDoCalendario): LugarDoDia[] {
  const espaco = p.teto.feedGapMin;
  return diasDoPeriodo(p.de, p.ate).map((d) => {
    const doDia = p.agendados.filter((a) => a.day === d).sort((a, b) => a.time.localeCompare(b.time));
    const horasDoFeed = doDia.filter((a) => a.format === 'feed').map((a) => minutosDaHora(a.time));
    const sobraFeed = Math.max(0, p.teto.feed - horasDoFeed.length);
    const sobraStories = Math.max(0, p.teto.stories - (doDia.length - horasDoFeed.length));
    // As horas livres para o feed: a janela do dia sem o espaço em volta de cada post do feed já agendado.
    let janelas: Array<[number, number]> = [[HORA_MINIMA * 60, HORA_MAXIMA * 60]];
    if (espaco > 0) {
      for (const t of horasDoFeed) {
        janelas = janelas.flatMap(([a, b]): Array<[number, number]> => [
          ...(a <= t - espaco ? [[a, Math.min(b, t - espaco)] as [number, number]] : []),
          ...(b >= t + espaco ? [[Math.max(a, t + espaco), b] as [number, number]] : []),
        ]);
      }
    }
    // Quantos posts do feed ainda entram nas horas livres, um depois do outro com o espaço entre eles.
    let cabem = 0;
    let proxima = Number.NEGATIVE_INFINITY;
    for (const [a, b] of janelas) {
      let h = Math.max(a, proxima);
      while (cabem < sobraFeed && h <= b) {
        cabem += 1;
        proxima = h + espaco;
        h = proxima;
      }
    }
    return { dia: d, feed: cabem, janelas: horasDoFeed.length && espaco > 0 ? janelas : null, stories: sobraStories, agendados: doDia.map((a) => ({ time: a.time, format: a.format })) };
  });
}

/** Os dias do período em que a foto pode sair, pela régua da R4: a 21 dias ou mais da última vez, antes ou depois. */
export function diasLivresDaFoto(f: FotoDoPedido, dias: readonly string[]): string[] {
  return dias.filter((d) => !f.ultimoUso || Math.abs(diasEntre(f.ultimoUso, d)) >= DIAS_SEM_REPETIR_FOTO);
}

/** Quantos itens uma foto cobre nos dias livres dela: uma vez, e de novo só 21 dias depois (a R4 dentro do plano). */
export function usosDaFoto(livres: readonly string[]): number {
  let usos = 0;
  let ultimo: string | null = null;
  for (const d of livres) {
    if (ultimo === null || diasEntre(ultimo, d) >= DIAS_SEM_REPETIR_FOTO) {
      usos += 1;
      ultimo = d;
    }
  }
  return usos;
}

/**
 * A foto é do produto da lista? O produto da foto vem de Minha marca e o da lista, do Regem: casam pelo mesmo jeito do
 * ranking (`chavesDoNome`, palavras inteiras, sem acento nem maiúscula), num sentido ou no outro.
 */
export function fotoDoProduto(produtoDaFoto: string | null, nomeDoProduto: string): boolean {
  if (!produtoDaFoto) return false;
  const daFoto = ` ${textoComparavel(produtoDaFoto)} `;
  const doProduto = ` ${textoComparavel(nomeDoProduto)} `;
  return chavesDoNome(nomeDoProduto).some((c) => daFoto.includes(` ${c} `)) || chavesDoNome(produtoDaFoto).some((c) => doProduto.includes(` ${c} `));
}

/** Os dias livres em faixas seguidas ("de 2026-12-10 a 2026-12-13", "em 2026-12-07"). */
function faixasDeDias(livres: readonly string[]): string {
  const faixas: Array<[string, string]> = [];
  for (const d of livres) {
    const ultima = faixas[faixas.length - 1];
    if (ultima && diasEntre(ultima[1], d) === 1) ultima[1] = d;
    else faixas.push([d, d]);
  }
  return faixas.map(([a, b]) => (a === b ? `em ${a}` : `de ${a} a ${b}`)).join(' e ');
}

/** As vagas em palavras: "nenhuma vaga no feed", "1 vaga no feed", "2 vagas de Stories". */
const vagas = (n: number, de: string): string => (n === 0 ? `nenhuma vaga ${de}` : n === 1 ? `1 vaga ${de}` : `${n} vagas ${de}`);

/** As linhas do que cabe em cada dia e no período, em vagas, para o modelo copiar e contar em vez de calcular. */
function linhasDoLugar(p: PedidoDoCalendario): string[] {
  const lugares = lugarDosDias(p);
  const linhas = lugares.map((l) => {
    const horas = l.janelas ? `, só ${l.janelas.map(([a, b]) => (a === b ? `às ${horaDosMinutos(a)}` : `entre ${horaDosMinutos(a)} e ${horaDosMinutos(b)}`)).join(' ou ')}` : '';
    // Mais de um post do feed no dia: o espaço entre eles também (a 3ª rodada pôs dois a 2 h um do outro).
    const entreEles = l.feed > 1 && p.teto.feedGapMin > 0 ? `, a pelo menos ${Math.round(p.teto.feedGapMin / 60)} h um do outro` : '';
    const feed = l.feed === 0 ? vagas(0, 'no feed') : `${vagas(l.feed, 'no feed')}${horas}${entreEles}`;
    const agendado = l.agendados.length ? ` (já agendado: ${l.agendados.map((a) => `${a.format === 'story' ? 'Story' : 'post do feed'} às ${a.time}`).join(', ')})` : '';
    return `- ${l.dia} (${diaDaSemana(l.dia)}): ${feed}; ${vagas(l.stories, 'de Stories')}${agendado}`;
  });
  const cabeFeed = lugares.reduce((s, l) => s + l.feed, 0);
  const cabeStories = lugares.reduce((s, l) => s + l.stories, 0);
  const pedeFeed = p.mix.reels + p.mix.carrossel + p.mix.foto;
  linhas.push(`No período há ${vagas(cabeFeed, 'no feed')} e ${vagas(cabeStories, 'de Stories')}; o pedido usa ${pedeFeed} no feed e ${p.mix.story} de Stories.`);
  if (pedeFeed > cabeFeed || p.mix.story > cabeStories) {
    linhas.push('O pedido não cabe no teto, e o teto vence: ponha só os itens que cabem, sem passar o teto de nenhum dia, e diga no resumo que o resto não coube.');
  } else {
    // O pedido que ocupa todas as vagas não deixa escolha: o dia de cada post sai da lista (a 3ª rodada pôs três num dia de dois).
    if (pedeFeed > 0 && pedeFeed === cabeFeed) linhas.push('Os posts do feed do pedido ocupam todas as vagas do período: ponha em cada dia exatamente os posts do feed que cabem nele.');
    if (p.mix.story > 0 && p.mix.story === cabeStories) linhas.push('Os Stories do pedido ocupam todas as vagas do período: ponha em cada dia exatamente os Stories que cabem nele.');
  }
  return linhas;
}

const itens = (n: number): string => (n === 1 ? '1 item' : `${n} itens`);

/** As linhas das Fotos: cada uma com os dias em que está livre, e quantos itens as livres cobrem. */
function linhasDasFotos(p: PedidoDoCalendario, total: number): string[] {
  const dias = diasDoPeriodo(p.de, p.ate);
  const linhas = ['Fotos e vídeos de Fotos (cite pela referência; no fim de cada linha, se ela está livre no período):'];
  const livresPorProduto = new Map<string, string[]>();
  const presas: string[] = [];
  let usos = 0;
  // As quase iguais (PC3, parte 1; D-PC-37): as do mesmo grupo contam como a mesma foto, nos dias livres e nos itens que
  // cobrem (o grupo conta uma vez só). As referências de cada grupo, para a linha de cada uma dizer quais são.
  const doGrupo = new Map<string, string[]>();
  for (const f of p.fotos) if (f.grupo) doGrupo.set(f.grupo, [...(doGrupo.get(f.grupo) ?? []), f.ref]);
  const gruposContados = new Set<string>();
  for (const f of p.fotos) {
    const livres = diasLivresDaFoto(f, dias);
    const doMesmoGrupo = f.grupo ?? f.id;
    if (!gruposContados.has(doMesmoGrupo)) {
      gruposContados.add(doMesmoGrupo);
      usos += usosDaFoto(livres);
    }
    const partes = [f.ref, f.video ? 'vídeo' : 'foto', f.produto ?? 'sem produto'];
    if (f.descricao) partes.push(`"${f.descricao}"`);
    // A última vez pode ser depois de hoje: um post já agendado ou, na troca, outro item do plano (`pedidoDaTroca`).
    partes.push(f.ultimoUso ? `${f.ultimoUso > p.hoje ? 'vai sair em' : 'saiu em'} ${dia(f.ultimoUso)}` : 'nunca saiu');
    const iguais = f.grupo ? (doGrupo.get(f.grupo) ?? []).filter((r) => r !== f.ref) : [];
    if (iguais.length) partes.push(`quase igual a ${iguais.join(', ')} (contam como a mesma foto)`);
    partes.push(livres.length === dias.length ? 'livre no período inteiro' : livres.length ? `livre só ${faixasDeDias(livres)}` : `presa no período inteiro (menos de ${DIAS_SEM_REPETIR_FOTO} dias)`);
    linhas.push(`- ${partes.join(' · ')}`);
    const chave = f.produto ?? 'sem produto';
    if (!livres.length) presas.push(f.ref);
    else livresPorProduto.set(chave, [...(livresPorProduto.get(chave) ?? []), f.ref]);
  }
  if (!usos) {
    linhas.push('Nenhuma foto está livre no período: todo item vai com foto nula e foto_a_produzir (o que fotografar).');
    return linhas;
  }
  linhas.push(`Livres no período, pelo produto da foto: ${[...livresPorProduto].map(([produto, refs]) => `${produto}: ${refs.join(', ')}`).join('; ')}.${presas.length ? ` Presas: ${presas.join(', ')}.` : ''}`);
  linhas.push(diasEntre(p.de, p.ate) < DIAS_SEM_REPETIR_FOTO ? 'Cada foto entra no calendário uma vez só.' : `Cada foto entra no calendário no máximo uma vez a cada ${DIAS_SEM_REPETIR_FOTO} dias.`);
  if ([...doGrupo.values()].some((refs) => refs.length > 1)) linhas.push('As fotos quase iguais entre si contam como uma foto só: só uma delas entra no calendário nesse prazo.');
  linhas.push(
    usos < total
      ? `As fotos livres dão no máximo para ${itens(usos)}, e o pedido tem ${total}: pelo menos ${total - usos === 1 ? '1 item vai' : `${total - usos} itens vão`} com a foto nula e foto_a_produzir (o que fotografar).`
      : `As fotos livres dão no máximo para ${itens(usos)}, e o pedido tem ${total}.`,
  );
  // Sobrar foto livre não obriga a usá-la: a foto vai só no item que ela mostra.
  linhas.push('A foto vai só no item que ela mostra: no item de um produto, só uma foto livre dele (a lista de produtos diz quais); sem nenhuma, foto_a_produzir, mesmo que sobrem fotos livres.');
  return linhas;
}

/** O prazo da "Foto a produzir" (D-PC-24): a véspera do lote (6 dias antes da segunda da semana); na 1ª semana, a véspera do item. */
export function prazoDaFoto(diaDoItem: string, hoje: string): string {
  const semana = new Date(`${diaDoItem}T12:00:00Z`);
  const segunda = new Date(semana.getTime() - ((semana.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
  const vesperaDoLote = new Date(Date.parse(`${segunda}T12:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  const vesperaDoItem = new Date(Date.parse(`${diaDoItem}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const prazo = vesperaDoLote > hoje ? vesperaDoLote : vesperaDoItem;
  return prazo < hoje ? hoje : prazo;
}

/** O contexto do calendário: vai depois das instruções, igual para todo item, e é a fonte dos números do porquê. */
export function contextoDoCalendario(p: PedidoDoCalendario): string {
  const o = OBJETIVOS[p.objetivo];
  const dias = diasDoPeriodo(p.de, p.ate);
  const total = p.mix.reels + p.mix.carrossel + p.mix.foto + p.mix.story;
  const linhas: string[] = [
    `Hoje: ${dia(p.hoje)} (${diaDaSemana(p.hoje)}). As horas são do fuso da loja.`,
    `Marca: ${p.marca}.`,
    '',
    `Objetivo: ${o.nome}. Pesa mais: ${o.pesa}. Medido por: ${o.medido}.`,
    p.destaque ? `Destaque pedido: ${p.destaque.kind} "${p.destaque.label}".` : 'Destaque pedido: nenhum.',
    `Canais: Instagram${p.canais.includes('pagina') ? ', com cópia na Página do Facebook' : ''}.`,
    `Quantos de cada formato, exatamente (${total} itens): Reels ${p.mix.reels}, carrossel ${p.mix.carrossel}, foto ${p.mix.foto}, Stories ${p.mix.story}.`,
    `Teto por dia: até ${p.teto.feed} post(s) no feed (foto, carrossel ou Reels) e até ${p.teto.stories} Stories; entre dois posts do feed, pelo menos ${Math.round(p.teto.feedGapMin / 60)} h. Toda hora entre ${String(HORA_MINIMA).padStart(2, '0')}:00 e ${HORA_MAXIMA}:00.`,
    `A mesma foto não volta em menos de ${DIAS_SEM_REPETIR_FOTO} dias.`,
    p.meta ? `Meta do plano: ${p.meta.metric}, ${inteiro(p.meta.target)}.` : 'Meta do plano: nenhuma definida.',
    // As semanas do Reels de teste contadas pelo código (a 6ª rodada marcou os dois Reels da mesma semana).
    linhaDoReelsDeTeste(p),
    '',
    // O que cabe em cada dia vem contado pelo código, com o que já está agendado: o modelo copia melhor do que calcula.
    `Período do plano: de ${dia(p.de)} a ${dia(p.ate)}, ${dias.length === 1 ? '1 dia' : `${dias.length} dias`}. O que ainda cabe em cada dia, em vagas (o teto menos o que já está agendado; cada post do feed do calendário ocupa uma vaga no feed do dia dele, e cada Story, uma vaga de Stories):`,
    ...linhasDoLugar(p),
    '',
  ];
  // O dia da semana dos melhores horários que, neste plano, não tem vaga no feed.
  const semVagaNoFeed = new Map<number, string[]>();
  for (const l of lugarDosDias(p)) {
    if (l.feed > 0) continue;
    const semana = new Date(`${l.dia}T12:00:00Z`).getUTCDay();
    semVagaNoFeed.set(semana, [...(semVagaNoFeed.get(semana) ?? []), l.dia]);
  }
  if (p.raioX) linhas.push('Raio-x do Instagram da marca (as publicações lidas, no fuso da loja):', ...linhasDoRaioX(p.raioX, semVagaNoFeed), '');
  else linhas.push(`Raio-x do Instagram: a conta ainda tem poucos posts com números. Use o padrão do mercado (Reels e carrossel no fim da tarde e à noite, Stories ao longo do dia) e escreva "teste" no porquê de todo item.`, '');
  if (p.vendasPorHora && p.vendasPorHora.some((n) => n > 0)) {
    const horas = p.vendasPorHora.map((n, h) => (n > 0 ? `${h}h ${n}` : null)).filter(Boolean);
    linhas.push(`Pedidos da loja por hora (as 4 semanas completas até ontem): ${horas.join(', ')}.`, '');
  }
  if (p.produtos === null) linhas.push('Produtos: o Liame ainda não lê as vendas desta marca. Não cite produto pelo código.', '');
  else if (!p.produtos.length) linhas.push('Produtos: nenhuma venda nas 4 semanas até ontem. Não cite produto pelo código.', '');
  else {
    linhas.push('Produtos que mais vendem (o código do Regem, o nome, os pedidos das 4 semanas completas até ontem, a tendência, o destaque e as fotos livres dele):');
    // As fotos livres de cada produto: o item do produto só usa uma delas (a 4ª e a 5ª rodadas puseram a foto de outro
    // produto, ou a sem produto, no item do produto que não tinha foto livre).
    const livres = p.fotos.filter((f) => diasLivresDaFoto(f, dias).length > 0);
    for (const pr of p.produtos) {
      const destaques = pr.destaques.map((d) => NOME_DO_DESTAQUE[d]).filter(Boolean);
      const suas = livres.filter((f) => fotoDoProduto(f.produto, pr.nome)).map((f) => f.ref);
      const fotos = !p.fotos.length ? '' : suas.length ? ` · fotos livres dele: ${suas.join(', ')}` : ' · nenhuma foto livre dele: o item dele vai com foto_a_produzir';
      linhas.push(`- ${pr.codigo} · ${pr.nome} · ${pr.pedidos} pedidos · ${pr.tendencia}${destaques.length ? ` · ${destaques.join('; ')}` : ''}${fotos}`);
    }
    linhas.push('');
  }
  // A data de nome político não vai ao modelo (`datasDoModelo`).
  const datas = datasDoModelo(p.datas);
  if (!datas.length) linhas.push('Datas do período: nenhuma no calendário.', '');
  else {
    linhas.push('Datas do período (só estas; cite pela referência):');
    for (const d of datas) {
      const periodo = d.fim !== d.dia ? `${d.dia} a ${d.fim}` : `${d.dia} (${diaDaSemana(d.dia)})`;
      // Até que dia a data pode ser citada (no dia dela ou antes): na troca, o plano traz datas que acabaram antes do item.
      const ate = d.fim < p.de ? 'já terminou antes do período: não cite' : d.fim >= p.ate ? 'pode ser citada em qualquer dia do período' : `só em item até ${d.fim}`;
      linhas.push(`- ${d.ref}: ${periodo} · ${d.nome} · ${d.tipo}${d.combinaComOCardapio ? ' · combina com o cardápio' : ''} · fonte: ${d.fonte} · ${ate}`);
    }
    linhas.push('');
  }
  if (!p.fotos.length) linhas.push('Fotos: vazio. Todo item vai como Foto a produzir.', '');
  // Cada foto com os dias em que está livre (a R4 contada pelo código) e quantos itens as livres cobrem.
  else linhas.push(...linhasDasFotos(p, total), '');
  linhas.push('Dossiê da marca:', p.dossie ?? `MARCA: ${p.marca} (sem dossiê preenchido: siga o tom neutro e direto).`);
  return linhas.join('\n');
}

/** As partes do dossiê que não autorizam número: o que a marca nunca diz, os concorrentes e o exemplo de como não escrever. */
const PARTES_SEM_NUMERO = ['NUNCA DIZER', 'CONCORRENTES', 'EXEMPLO DE COMO NÃO'];

/**
 * De onde os números do calendário podem vir: o contexto sem o dossiê e, do dossiê, só o que a marca afirma de si (o que
 * ela proibiu não autoriza ninguém a escrevê-lo, como em `fatosDoDossie`). A produção e o eval usam a mesma.
 */
export function fontesDosNumeros(p: PedidoDoCalendario): string[] {
  const fatos = (p.dossie ?? '')
    .split('\n')
    .filter((l) => !PARTES_SEM_NUMERO.some((parte) => l.trimStart().toUpperCase().startsWith(parte)))
    .join('\n');
  return [contextoDoCalendario({ ...p, dossie: null }), fatos];
}

/** O que o Social media escreve depois, e não entra na ideia nem na chamada (regra 7 do prompt). */
const HASHTAG = /(?:^|\s)#[\p{L}\p{N}_]/u;
const ARROBA = /(?:^|\s)@[\p{L}\p{N}_.]/u;
const LINK = /https?:\/\/|www\.|\.com(?:\.br)?\b/i;
/** A foto a produzir é de verdade (D-A6-82): nada de imagem feita por inteligência artificial. */
const IMAGEM_DE_IA = /intelig[eê]ncia artificial|(?<![\p{L}])IA(?![\p{L}])|gerad[ao] por (?:computador|ia)|feit[ao] por (?:computador|ia)/iu;

/** A mensagem: o pedido em palavras do código (nenhum texto livre da pessoa vai ao modelo). */
export function mensagemDoCalendario(p: PedidoDoCalendario): string {
  return `Monte o calendário do plano de conteúdo de ${dia(p.de)} a ${dia(p.ate)}, com o objetivo "${OBJETIVOS[p.objetivo].nome}"${p.destaque ? ` e o destaque "${p.destaque.label}"` : ''}.`;
}

/** Um item conferido, pronto para gravar. */
export interface ItemDoCalendario {
  position: number;
  day: string;
  time: string;
  format: Formato;
  pillar: (typeof PILARES)[number];
  metric: (typeof METRICAS)[number];
  photoId: string | null;
  photoToProduce: { what: string; format: 'foto' | 'video'; due: string } | null;
  idea: string;
  cta: string | null;
  productCode: string | null;
  dateRef: string | null;
  why: string;
  trialReel: boolean;
  checks: Conferencia[];
}

export type ResultadoDoCalendario =
  | { ok: true; resumo: string; itens: ItemDoCalendario[]; tirados: Array<{ indice: number; motivos: string[] }> }
  | { ok: false; recusa: 'formato' | 'compliance' | 'numero' | 'poucos_itens'; detalhe: string[] };

/** Do que a conferência parte além do pedido: o que a marca nunca diz, os nomes dos dados e o que já existe. */
export interface BaseDaConferencia {
  daMarca: string[];
  /** Os nomes que vieram dos dados (marca, produtos, datas, fotos): não contam como texto da IA no Compliance. */
  nomes: string[];
  /** O texto de onde os números podem vir (o contexto e os fatos do dossiê). */
  fontes: string[];
  /** A cota de publicações da Meta que sobra nas últimas 24 horas, ou nula. */
  quotaLeft: number | null;
}

const ehDia = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));
const ehHora = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const incluiEm = <T extends string>(lista: readonly T[], v: string): v is T => (lista as readonly string[]).includes(v);

/**
 * Confere a resposta do Estrategista e devolve o calendário que pode chegar à pessoa. O item com campo fora do formato,
 * com foto, produto ou data que não estão nas listas, que falha nas regras R1 a R7, no Compliance ou nos números sai,
 * com o motivo; o resumo que falha recusa tudo. Com menos de 75% dos itens pedidos, o calendário volta.
 */
export function calendarioDaResposta(bruto: unknown, p: PedidoDoCalendario, base: BaseDaConferencia): ResultadoDoCalendario {
  const lida = RespostaDoCalendario.safeParse(bruto);
  if (!lida.success) return { ok: false, recusa: 'formato', detalhe: lida.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`) };
  const r = lida.data;
  const resumo = r.resumo.trim();
  if (resumo.length < 10 || resumo.length > TAMANHO.resumo) return { ok: false, recusa: 'formato', detalhe: [`resumo com ${resumo.length} caracteres`] };
  const achadosDoResumo = conferirTexto(resumo, { ignorar: base.nomes, daMarca: base.daMarca });
  if (achadosDoResumo.length) return { ok: false, recusa: 'compliance', detalhe: achadosDoResumo.map((a) => `resumo: ${a.regra}`) };
  const numerosDoResumo = conferirNumeros(resumo, base.fontes);
  if (!numerosDoResumo.ok) return { ok: false, recusa: 'numero', detalhe: numerosDoResumo.fora.map((n) => `resumo: ${n}`) };

  const fotos = new Map(p.fotos.map((f) => [f.ref.toUpperCase(), f]));
  // Só as datas que foram ao modelo: a de nome político ficou de fora e não pode ser citada (sai pela R6).
  const datasDoContexto = datasDoModelo(p.datas);
  const datas = new Map(datasDoContexto.map((d) => [d.ref.toUpperCase(), d]));
  const codigos = new Set((p.produtos ?? []).map((pr) => pr.codigo));
  const tirados: Array<{ indice: number; motivos: string[] }> = [];
  type Candidato = { indice: number; item: Omit<ItemDoCalendario, 'position' | 'checks'>; proposto: ItemProposto };
  const candidatos: Candidato[] = [];

  r.itens.forEach((x, indice) => {
    const motivos: string[] = [];
    if (!ehDia(x.dia) || x.dia < p.de || x.dia > p.ate) motivos.push(`dia fora do período (${x.dia})`);
    if (!ehHora(x.hora)) motivos.push(`hora fora do formato (${x.hora})`);
    if (!incluiEm(CONTENT_FORMATS, x.formato)) motivos.push(`formato desconhecido (${x.formato})`);
    if (!incluiEm(PILARES, x.pilar)) motivos.push(`pilar desconhecido (${x.pilar})`);
    if (!incluiEm(METRICAS, x.metrica)) motivos.push(`métrica desconhecida (${x.metrica})`);
    const foto = x.foto ? fotos.get(x.foto.trim().toUpperCase()) : undefined;
    if (x.foto && !foto) motivos.push(`foto que não está em Fotos (${x.foto})`);
    const produzir = foto ? null : (x.foto_a_produzir?.trim() ?? '') || null;
    if (produzir && produzir.length > TAMANHO.produzir) motivos.push('foto a produzir longa');
    const ideia = x.ideia.trim();
    const chamada = x.chamada?.trim() || null;
    const porque = x.porque.trim();
    if (ideia.length < 3 || ideia.length > TAMANHO.ideia) motivos.push(`ideia com ${ideia.length} caracteres`);
    if (chamada && chamada.length > TAMANHO.chamada) motivos.push(`chamada com ${chamada.length} caracteres`);
    if (porque.length < 3 || porque.length > TAMANHO.porque) motivos.push(`porquê com ${porque.length} caracteres`);
    const produto = x.produto?.trim() || null;
    if (produto && !codigos.has(produto)) motivos.push(`produto que não está na lista (${produto})`);
    const data = x.data ? datas.get(x.data.trim().toUpperCase()) : undefined;
    // A data que não está na lista vai para a R6 com a referência crua: a regra diz que ela não tem fonte.
    const dateRef = x.data ? (data?.chave ?? `?${x.data.trim().slice(0, 20)}`) : null;
    // A data no dia dela ou nos dias antes: depois que ela acabou, o item não fala mais dela.
    if (data && ehDia(x.dia) && x.dia > data.fim) motivos.push(`data depois do dia dela (${data.ref} termina em ${data.fim})`);
    const textos = [ideia, chamada, porque, produzir].filter((t): t is string => !!t);
    for (const a of conferirTexto(textos, { ignorar: base.nomes, daMarca: base.daMarca })) motivos.push(`compliance: ${a.regra}`);
    if ([ideia, chamada].some((t) => !!t && (HASHTAG.test(t) || ARROBA.test(t) || LINK.test(t)))) motivos.push('hashtag, link ou @ na ideia ou na chamada');
    if (produzir && IMAGEM_DE_IA.test(produzir)) motivos.push('a foto a produzir pede imagem feita por IA');
    // O porquê e a ideia podem citar o dia e a hora do próprio item, além do contexto.
    const numeros = conferirNumeros(textos, [...base.fontes, `${x.dia} ${dia(x.dia) ?? ''} ${x.hora}`]);
    if (!numeros.ok) motivos.push(`número fora dos dados: ${numeros.fora.slice(0, 3).join(', ')}`);
    if (motivos.length) {
      tirados.push({ indice, motivos });
      return;
    }
    const formato = x.formato as Formato;
    candidatos.push({
      indice,
      item: {
        day: x.dia,
        time: x.hora,
        format: formato,
        pillar: x.pilar as ItemDoCalendario['pillar'],
        metric: x.metrica as ItemDoCalendario['metric'],
        photoId: foto?.id ?? null,
        photoToProduce: produzir ? { what: produzir, format: formato === 'reels' ? 'video' : 'foto', due: prazoDaFoto(x.dia, p.hoje) } : null,
        idea: ideia,
        cta: chamada,
        productCode: produto,
        dateRef,
        why: porque,
        // O Reels de teste só no Reels e só no objetivo de seguidores (D-PC-17); nos outros, a marca não vale.
        trialReel: x.reels_de_teste && formato === 'reels' && p.objetivo === 'seguidores',
      },
      proposto: { day: x.dia, time: x.hora, format: formato, pillar: x.pilar as ItemProposto['pillar'], photoId: foto?.id ?? null, photoToProduce: !!produzir, productCode: produto, dateRef, hashtags: 0 },
    });
  });

  // As regras do código, na ordem do dia e da hora (o teto do dia conta o que veio antes).
  candidatos.sort((a, b) => (a.item.day === b.item.day ? a.item.time.localeCompare(b.item.time) : a.item.day.localeCompare(b.item.day)));
  const ctx: ContextoDasRegras = {
    from: p.de,
    to: p.ate,
    quotaLeft: base.quotaLeft,
    cap: p.teto,
    scheduled: p.agendados,
    photosUsed: new Map(p.fotos.filter((f) => f.ultimoUso).map((f) => [f.id, f.ultimoUso!])),
    // As quase iguais do mesmo grupo são a mesma foto também dentro do plano (D-PC-37).
    photoGroup: new Map(p.fotos.filter((f) => f.grupo).map((f) => [f.id, f.grupo!])),
    productsForSale: null,
    datesAllowed: new Set(datasDoContexto.map((d) => d.chave)),
    mix: p.mix,
  };
  const conferidos = conferirItens(
    candidatos.map((c) => c.proposto),
    ctx,
  );
  const itens: ItemDoCalendario[] = [];
  conferidos.forEach((c, i) => {
    const cand = candidatos[i]!;
    if (!c.ok) {
      tirados.push({ indice: cand.indice, motivos: c.checks.filter((k) => !k.ok).map((k) => `${k.rule}: ${k.note}`) });
      return;
    }
    itens.push({ ...cand.item, position: itens.length, checks: c.checks });
  });

  const pedidos = p.mix.reels + p.mix.carrossel + p.mix.foto + p.mix.story;
  if (itens.length < Math.ceil(pedidos * PARTE_MINIMA_DO_PEDIDO)) {
    const motivos = tirados.flatMap((t) => t.motivos);
    return { ok: false, recusa: 'poucos_itens', detalhe: [`${itens.length} de ${pedidos} itens passaram`, ...[...new Set(motivos)].slice(0, 7)] };
  }
  tirados.sort((a, b) => a.indice - b.indice);
  return { ok: true, resumo, itens, tirados };
}

// ------------------------------------------------------------ a troca de um item (PC5, parte 3b; D-PC-23)

/** Quantas alternativas a pessoa recebe para trocar um item, e quantas trocas cabem num plano. */
export const ALTERNATIVAS_DA_TROCA = 3;
export const TROCAS_POR_PLANO = 20;

/** O item que a pessoa quer trocar: o dia, a hora e o formato ficam; a ideia de agora vai para o modelo não repetir. */
export interface ItemATrocar {
  day: string;
  time: string;
  format: Formato;
  idea: string;
}

/** A mensagem da troca, em palavras do código: o item de agora (a ideia já conferida) e o que se pede. */
export function mensagemDaTroca(item: ItemATrocar): string {
  return `Troque o item de ${dia(item.day)} às ${item.time} (${NOME_DO_FORMATO[item.format] ?? item.format}): devolva ${ALTERNATIVAS_DA_TROCA} alternativas no mesmo dia, na mesma hora e no mesmo formato, cada uma com outra ideia, diferente desta: "${item.idea}".`;
}

/**
 * O pedido da troca: o do plano, com o período só no dia do item e o mix de um item do formato dele. Os outros itens do
 * plano entram como agendados (contam no teto do dia) e as fotos deles contam para os 21 dias (a data mais perto do dia
 * do item vale, antes ou depois).
 */
export function pedidoDaTroca(
  p: PedidoDoCalendario,
  item: ItemATrocar,
  outros: ReadonlyArray<{ day: string; time: string; format: Formato; photoId: string | null; photoGroup?: string | null }>,
): PedidoDoCalendario {
  const perto = (a: string | null, b: string): string => (a === null || Math.abs(diasEntre(b, item.day)) < Math.abs(diasEntre(a, item.day)) ? b : a);
  // O outro item com a foto, ou com uma quase igual do mesmo grupo (D-PC-37), prende a foto como a mesma.
  const mesma = (o: (typeof outros)[number], f: FotoDoPedido): boolean =>
    o.photoId !== null && (o.photoId === f.id || (f.grupo != null && (o.photoGroup ?? null) === f.grupo));
  const fotos = p.fotos.map((f) => {
    let ultimo = f.ultimoUso;
    for (const o of outros) if (mesma(o, f)) ultimo = perto(ultimo, o.day);
    return { ...f, ultimoUso: ultimo };
  });
  return {
    ...p,
    de: item.day,
    ate: item.day,
    mix: { reels: 0, carrossel: 0, foto: 0, story: 0, [item.format]: 1 },
    agendados: [...p.agendados, ...outros.map((o) => ({ day: o.day, time: o.time, format: o.format === 'story' ? ('story' as const) : ('feed' as const) }))],
    fotos,
  };
}

export type ResultadoDaTroca =
  | { ok: true; alternativas: ItemDoCalendario[]; tiradas: Array<{ indice: number; motivos: string[] }> }
  | { ok: false; recusa: 'formato' | 'compliance' | 'numero' | 'poucos_itens'; detalhe: string[] };

/**
 * Confere as alternativas de um item: cada uma como um calendário de um item só (as mesmas regras, o mesmo Compliance e
 * os mesmos números), no dia, na hora e no formato do item, e com outra ideia. O resumo que falha recusa tudo; sem
 * nenhuma que passe, a troca volta. Devolve até 3.
 */
export function alternativasDaResposta(bruto: unknown, p: PedidoDoCalendario, item: ItemATrocar, base: BaseDaConferencia): ResultadoDaTroca {
  const lida = RespostaDoCalendario.safeParse(bruto);
  if (!lida.success) return { ok: false, recusa: 'formato', detalhe: lida.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`) };
  // O resumo, uma vez: sem item nenhum, a conferência só olha o resumo e diz "poucos itens" quando ele passa.
  const doResumo = calendarioDaResposta({ resumo: lida.data.resumo, itens: [] }, p, base);
  if (!doResumo.ok && doResumo.recusa !== 'poucos_itens') return doResumo;
  const ideiaDeAgora = item.idea.trim().toLowerCase();
  const alternativas: ItemDoCalendario[] = [];
  const tiradas: Array<{ indice: number; motivos: string[] }> = [];
  lida.data.itens.forEach((x, indice) => {
    if (alternativas.length === ALTERNATIVAS_DA_TROCA) return;
    if (x.dia !== item.day || x.hora !== item.time || x.formato !== item.format) {
      tiradas.push({ indice, motivos: [`fora do dia, da hora ou do formato do item (${x.dia} ${x.hora} ${x.formato})`] });
      return;
    }
    if (x.ideia.trim().toLowerCase() === ideiaDeAgora) {
      tiradas.push({ indice, motivos: ['a mesma ideia de agora'] });
      return;
    }
    const r = calendarioDaResposta({ resumo: lida.data.resumo, itens: [x] }, p, base);
    if (!r.ok) {
      tiradas.push({ indice, motivos: r.detalhe.slice(1) });
      return;
    }
    if (r.tirados.length || !r.itens[0]) {
      tiradas.push({ indice, motivos: r.tirados.flatMap((t) => t.motivos) });
      return;
    }
    alternativas.push({ ...r.itens[0], position: alternativas.length });
  });
  if (!alternativas.length) return { ok: false, recusa: 'poucos_itens', detalhe: ['nenhuma alternativa passou', ...[...new Set(tiradas.flatMap((t) => t.motivos))].slice(0, 7)] };
  return { ok: true, alternativas, tiradas };
}
