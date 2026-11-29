import type { ContentPlan, ContentPlanAdjustment, ContentPlanAdjustmentChange, ContentPlanItem } from '@liame/contracts';
import { ddmm, somaDias } from '@/components/agenda/textos';
import type { Problema } from '@/lib/api';
import { diasDaSemana, numeroDaSemana, quandoDoInstante, semanasDasPecas } from './pecas-textos';
import { diaCurto, emFrase, formatoDoItem, mixEmPalavras, nomeDoPilar } from './textos';

// O ajuste da semana na tela (mockups/prototipo-plano-conteudo.html, P47 estado 25, aprovado em 28/11/2026; plano de
// conteúdo, PC8, parte 2; D-PC-22 e D-PC-28). Funções puras: o que `GET /v1/content/plans/{id}/adjustments` manda vira a
// página do ajuste (as regras do "o que mudar" com a nota, as mudanças com o antes e o depois, as semanas que não mudam, o
// mix e até quando vale) e cada recusa da decisão vira uma frase. Quem decide é o servidor (o hash do que a pessoa viu, o
// prazo, o calendário aprovado); aprovar não publica nem gasta: cada peça ainda passa pelo lote da semana.

/** O endereço da página do ajuste, na Agenda. */
export const enderecoDoAjuste = (planoId: string): string => `/agenda/plano/ajuste?plano=${encodeURIComponent(planoId)}`;

// ------------------------------------------------------------------ qual ajuste a página mostra

/** O ajuste que espera a decisão e ainda vale (a rotina expira o vencido a cada 10 minutos: até lá, a tela já não oferece). */
export function ajusteQueEspera(ajustes: readonly ContentPlanAdjustment[], agora: Date): ContentPlanAdjustment | null {
  return ajustes.find((a) => a.status === 'proposto' && Date.parse(a.expires_at) > agora.getTime()) ?? null;
}

/** O ajuste da página: o que espera a decisão; sem ele, o mais novo. Os outros vão na lista curta dos anteriores. */
export function ajusteDaPagina(ajustes: readonly ContentPlanAdjustment[], agora: Date): { atual: ContentPlanAdjustment | null; anteriores: ContentPlanAdjustment[] } {
  const atual = ajusteQueEspera(ajustes, agora) ?? ajustes[0] ?? null;
  return { atual, anteriores: ajustes.filter((a) => a !== atual) };
}

// ------------------------------------------------------------------ a situação

/** A situação do ajuste: o rótulo e a classe do selo. Quem não aprova lê "Espera a decisão" (V128). */
export function situacaoDoAjuste(a: Pick<ContentPlanAdjustment, 'status' | 'expires_at'>, ctx: { podeAprovar: boolean; agora: Date }): { rotulo: string; classe: string } {
  switch (a.status) {
    case 'proposto':
      if (Date.parse(a.expires_at) <= ctx.agora.getTime()) return { rotulo: 'Venceu', classe: 'st--espera' };
      return { rotulo: ctx.podeAprovar ? 'Espera a sua decisão' : 'Espera a decisão', classe: 'st--aguardando' };
    case 'aprovado':
      return { rotulo: 'Aprovado', classe: 'st--concluido' };
    case 'recusado':
      return { rotulo: 'Recusado', classe: 'st--espera' };
    case 'expirado':
      return { rotulo: 'Venceu sem resposta', classe: 'st--espera' };
    case 'sem_mudanca':
      return { rotulo: 'Sem mudança', classe: 'st--espera' };
    default:
      return { rotulo: a.status, classe: 'st--espera' };
  }
}

/** "1 mudança", "5 mudanças". */
export const mudancas = (n: number): string => (n === 1 ? '1 mudança' : `${n} mudanças`);

/** "semana 3", "semanas 3 e 4" (pelo número de cada semana no plano); vazio sem semana. */
export function semanasEmPalavras(plano: Pick<ContentPlan, 'from' | 'to'>, semanas: readonly string[]): string {
  const n = semanas.map((s) => numeroDaSemana(plano, s)).filter((x) => x > 0);
  if (!n.length) return '';
  return n.length === 1 ? `semana ${n[0]}` : `semanas ${emFrase(n.map(String))}`;
}

/** O título da página: "Ajuste do plano · semanas 3 e 4" (sem semana que mude, a segunda do ajuste). */
export function tituloDoAjuste(plano: Pick<ContentPlan, 'from' | 'to'>, a: Pick<ContentPlanAdjustment, 'weeks' | 'week_start'>): string {
  const s = semanasEmPalavras(plano, a.weeks);
  return s ? `Ajuste do plano · ${s}` : `Ajuste do plano · segunda, ${ddmm(a.week_start)}`;
}

/** A semana que o ajuste olhou (a anterior à segunda dele), se é uma semana do plano. */
export function semanaMedida(plano: Pick<ContentPlan, 'from' | 'to'>, a: Pick<ContentPlanAdjustment, 'week_start'>): string | null {
  const antes = somaDias(a.week_start, -7);
  return semanasDasPecas(plano).includes(antes) ? antes : null;
}

/** Até quando o ajuste vale: "segunda, 14/12, às 09:00". Sem resposta, o plano segue como foi aprovado (D-PC-28). */
export const prazoDoAjuste = (a: Pick<ContentPlanAdjustment, 'expires_at'>, agora: Date): string => quandoDoInstante(a.expires_at, agora);

// ------------------------------------------------------------------ as regras do "o que mudar"

/** Cada regra do "o que mudar" (seção 7.5), na ordem, com o nome que a pessoa lê. */
export const REGRAS_DO_AJUSTE: ReadonlyArray<{ regra: string; nome: string }> = [
  { regra: 'formato_abaixo', nome: 'O formato abaixo da conta por 3 semanas perde espaço' },
  { regra: 'hora_que_rendeu', nome: 'A hora que rendeu mais ganha espaço' },
  { regra: 'tema_que_foi_bem', nome: 'O tema que foi bem volta com outra foto' },
];
export const nomeDaRegraDoAjuste = (r: string): string => REGRAS_DO_AJUSTE.find((x) => x.regra === r)?.nome ?? r;

/** As regras do ajuste, na ordem da seção 7.5; a que o servidor não mandou não aparece. */
export function regrasDoAjuste(a: Pick<ContentPlanAdjustment, 'rules'>): Array<{ regra: string; nome: string; mudancas: number; nota: string }> {
  const ordem = (r: string) => {
    const i = REGRAS_DO_AJUSTE.findIndex((x) => x.regra === r);
    return i < 0 ? REGRAS_DO_AJUSTE.length : i;
  };
  return [...a.rules].sort((x, y) => ordem(x.rule) - ordem(y.rule)).map((r) => ({ regra: r.rule, nome: nomeDaRegraDoAjuste(r.rule), mudancas: r.changes, nota: r.note }));
}

// ------------------------------------------------------------------ as mudanças

const NOME_DO_FORMATO: Record<string, string> = { reels: 'Reels', carrossel: 'carrossel', foto: 'foto', story: 'Story' };
const formatoNaFrase = (f: string): string => NOME_DO_FORMATO[f] ?? f;
/** O formato com o artigo: "o Reels", "o carrossel", "a foto", "o Story". */
const comArtigo = (f: string): string => `${f === 'foto' ? 'a' : 'o'} ${formatoNaFrase(f)}`;

/** A mídia do item em palavras (a foto de Fotos ou a "Foto a produzir"). */
function midiaNaFrase(c: ContentPlanAdjustmentChange['before']): string | null {
  if (c.photo_to_produce) return `Foto a produzir: ${c.photo_to_produce.what}`;
  if (c.photo_id) return 'Uma foto ou um vídeo de Fotos';
  if (c.photo_id === null && c.photo_to_produce === null) return 'Sem mídia';
  return null;
}

export type CampoDaMudanca = { campo: string; antes: string; depois: string };

/** O antes e o depois de cada campo que a mudança toca, em palavras (só os que mudam). */
export function camposDaMudanca(m: Pick<ContentPlanAdjustmentChange, 'before' | 'after'>): CampoDaMudanca[] {
  const a = m.before;
  const d = m.after;
  const campos: CampoDaMudanca[] = [];
  const par = (campo: string, antes: string | null | undefined, depois: string | null | undefined) => {
    if (antes === undefined && depois === undefined) return;
    const x = antes ?? '—';
    const y = depois ?? '—';
    if (x !== y) campos.push({ campo, antes: x, depois: y });
  };
  par('Formato', a.format === undefined ? undefined : formatoNaFrase(a.format), d.format === undefined ? undefined : formatoNaFrase(d.format));
  par('Hora', a.time, d.time);
  par('Ideia', a.idea, d.idea);
  par('Pilar', a.pillar === undefined ? undefined : nomeDoPilar(a.pillar), d.pillar === undefined ? undefined : nomeDoPilar(d.pillar));
  par('Chamada', a.cta === undefined ? undefined : (a.cta ?? 'sem chamada'), d.cta === undefined ? undefined : (d.cta ?? 'sem chamada'));
  par('Produto', a.product_code === undefined ? undefined : a.product_code ? `código ${a.product_code} no Regem` : 'nenhum', d.product_code === undefined ? undefined : d.product_code ? `código ${d.product_code} no Regem` : 'nenhum');
  const temMidia = 'photo_id' in a || 'photo_to_produce' in a || 'photo_id' in d || 'photo_to_produce' in d;
  if (temMidia) par('Mídia', midiaNaFrase(a), midiaNaFrase(d));
  return campos;
}

export type MudancaNaTela = {
  /** O que muda, numa frase: "O Reels de ter 15/12, 18:00 vira carrossel". */
  titulo: string;
  /** O dia, a hora e a regra que puxou. */
  onde: string;
  regra: string;
  /** A frase da regra com os números (do servidor; nenhuma vem da IA). */
  porque: string;
  campos: CampoDaMudanca[];
  /** Depois da aprovação: "Entrou" ou "Ficou de fora" e o motivo; nulo enquanto espera. */
  resultado: { rotulo: string; classe: string; motivo: string | null } | null;
};

/** Por que a mudança ficou de fora na aprovação, em palavras. */
export function motivoDeFora(motivo: string | null): string | null {
  switch (motivo) {
    case 'item_mudou':
      return 'O item mudou depois da proposta: a mudança não valia mais.';
    case 'semana_abriu':
      return 'O lote da semana abriu antes da aprovação: as peças já estavam sendo preparadas.';
    case 'regras':
      return 'A mudança não cabia mais nas regras do plano (R1 a R7).';
    case null:
      return null;
    default:
      return 'A mudança não valia mais na hora da aprovação.';
  }
}

/**
 * Uma mudança na tela. `item`: o item do calendário de agora (o formato e a hora de antes vêm da mudança quando ela os
 * troca; os outros, do item).
 */
export function mudancaNaTela(m: ContentPlanAdjustmentChange, item: Pick<ContentPlanItem, 'format' | 'time' | 'trial_reel'> | undefined): MudancaNaTela {
  const formato = m.before.format ?? item?.format ?? '';
  const hora = m.before.time ?? item?.time ?? '';
  const nome = item?.trial_reel ? 'o Reels de teste' : formato ? comArtigo(formato) : 'o item';
  const de = `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${diaCurto(m.day)}${hora ? `, ${hora}` : ''}`;
  let titulo: string;
  if (m.kind === 'formato' && m.after.format) titulo = `${de} vira ${formatoNaFrase(m.after.format)}`;
  else if (m.kind === 'hora' && m.after.time) titulo = `${de} passa para as ${m.after.time}`;
  else if (m.kind === 'tema') titulo = `${de} muda de tema: “${m.after.idea ?? ''}”`;
  else titulo = `${de} muda`;
  const regra = nomeDaRegraDoAjuste(m.rule);
  const resultado =
    m.outcome === 'aplicada'
      ? { rotulo: 'Entrou', classe: 'st--concluido', motivo: null }
      : m.outcome === 'pulada'
        ? { rotulo: 'Ficou de fora', classe: 'st--espera', motivo: motivoDeFora(m.skipped_reason ?? 'outro') }
        : null;
  return { titulo, onde: `${diaCurto(m.day)}${hora ? `, ${hora}` : ''}`, regra, porque: m.reason, campos: camposDaMudanca(m), resultado };
}

/** Depois da aprovação: quantas entraram e quantas ficaram de fora. */
export function resumoDaDecisao(a: Pick<ContentPlanAdjustment, 'changes'>): { entraram: number; fora: number } {
  return { entraram: a.changes.filter((m) => m.outcome === 'aplicada').length, fora: a.changes.filter((m) => m.outcome === 'pulada').length };
}

// ------------------------------------------------------------------ as semanas que não mudam e o mix

/**
 * As semanas do plano que o ajuste não muda, com o porquê: a que já passou (ou começou) e a cujo lote já abriu (as peças
 * já existem; tirar uma peça continua no lote da semana).
 */
export function semanasQueNaoMudam(plano: Pick<ContentPlan, 'from' | 'to'>, a: Pick<ContentPlanAdjustment, 'weeks' | 'week_start'>): Array<{ semana: string; rotulo: string; porque: string }> {
  const mudam = new Set(a.weeks);
  return semanasDasPecas(plano)
    .filter((s) => !mudam.has(s))
    .map((s) => {
      const rotulo = `Semana ${numeroDaSemana(plano, s)} · ${diasDaSemana(plano, s).texto}`;
      if (s < a.week_start) return { semana: s, rotulo, porque: 'Já tinha começado ou passado quando o ajuste saiu.' };
      return { semana: s, rotulo, porque: 'O lote dela já tinha aberto: as peças já estavam sendo preparadas e não mudam por aqui.' };
    });
}

/** O mix antes e depois, em palavras; `muda`: alguma troca de formato mexeu nele. */
export function mixDoAjuste(a: Pick<ContentPlanAdjustment, 'mix_before' | 'mix_after'>): { antes: string; depois: string; muda: boolean } {
  const chaves = ['reels', 'carrossel', 'foto', 'story'] as const;
  const muda = chaves.some((k) => a.mix_before[k] !== a.mix_after[k]);
  return { antes: mixEmPalavras(a.mix_before), depois: mixEmPalavras(a.mix_after), muda };
}

// ------------------------------------------------------------------ os números que decidiram (o Pro)

const FAIXAS: Record<string, string> = { madrugada: 'da madrugada', manha: 'da manhã', almoco: 'do almoço', tarde: 'da tarde', fim_da_tarde: 'do fim da tarde', noite: 'da noite' };
const pct = (d: number | null): string => (d === null ? 'sem medida' : `${d > 0 ? '+' : ''}${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(d)}%`);

/** Os números que decidiram as regras, com o período de cada um (P47, estado 28). */
export function numerosDoAjuste(a: Pick<ContentPlanAdjustment, 'basis'>): string[] {
  const b = a.basis;
  const linhas: string[] = [`${b.measured_items} ${b.measured_items === 1 ? 'item medido' : 'itens medidos'} da marca nas semanas que as regras olham.`];
  for (const f of b.formats) {
    const semanas = f.weeks.map((w) => `semana de ${ddmm(w.start)}: ${pct(w.diff_pct)}${w.items ? ` em ${w.items}` : ''}`).join('; ');
    linhas.push(`${formatoDoItem({ format: f.format, trial_reel: false }).nome} contra a média da conta · ${semanas}${f.below_3_weeks ? ' (abaixo nas 3)' : ''}.`);
  }
  for (const f of b.bands) linhas.push(`Os itens ${FAIXAS[f.band] ?? f.band}: ${f.items} ${f.items === 1 ? 'medido' : 'medidos'}, ${pct(f.diff_pct)} contra a média da conta, nas 4 últimas semanas.`);
  if (b.winner) linhas.push(`O tema que foi melhor: o item de ${ddmm(b.winner.day)}, ${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(b.winner.value)} contra ${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(b.winner.baseline)} da conta (${pct(b.winner.diff_pct)}).`);
  return linhas;
}

// ------------------------------------------------------------------ a decisão

/**
 * A recusa de aprovar ou recusar o ajuste, em palavras, e se a página lê de novo (o ajuste ou o calendário mudou, o prazo
 * passou, alguém já decidiu). `mudou`: o ajuste que a pessoa viu não é mais o de agora (a faixa pede para conferir).
 */
export function erroDoAjuste(p: Problema): { texto: string; reler: boolean; mudou: boolean } {
  switch (p.code) {
    case 'ajuste-mudou':
      return { texto: 'O ajuste mudou desde que você abriu. A página já mostra o de agora: confira de novo antes de decidir.', reler: true, mudou: true };
    case 'ajuste-expirado':
      return { texto: 'Este ajuste venceu na segunda-feira, às 9h: o plano seguiu como estava. Nada mudou.', reler: true, mudou: false };
    case 'ajuste-nao-aprovavel':
    case 'ajuste-nao-recusavel':
      return { texto: 'Este ajuste já foi decidido ou venceu. A página mostra a situação de agora.', reler: true, mudou: false };
    case 'plano-nao-aprovado':
      return { texto: 'O calendário não está mais aprovado: o ajuste não vale para ele. Nada mudou.', reler: true, mudou: false };
    case 'plano-mudou':
      return { texto: 'O calendário mudou depois deste ajuste: ele não vale mais. Nada mudou; confira o calendário de agora.', reler: true, mudou: false };
    case 'funcao-desligada':
      return { texto: 'O plano de conteúdo está desligado para esta empresa: quem liga é a Liame, a pedido do dono. Nada mudou.', reler: false, mudou: false };
    case 'nao-encontrado':
      return { texto: 'Este ajuste não está mais neste plano. A página lê de novo.', reler: true, mudou: false };
    default: {
      const texto = p.detail ?? p.errors?.[0]?.message ?? p.title;
      return { texto: p.status >= 500 && p.trace_id ? `${texto} Código de rastreio: ${p.trace_id}` : texto, reler: false, mudou: false };
    }
  }
}

/** A linha de um ajuste anterior, na lista curta: a semana, a situação e o que aconteceu. */
export function linhaDoAnterior(a: ContentPlanAdjustment, agora: Date): { titulo: string; texto: string; situacao: { rotulo: string; classe: string } } {
  const situacao = situacaoDoAjuste(a, { podeAprovar: false, agora });
  const titulo = `Ajuste de segunda, ${ddmm(a.week_start)}`;
  const quem = a.decided_by && a.decided_at ? ` por ${a.decided_by}, ${quandoDoInstante(a.decided_at, agora)}` : '';
  let texto: string;
  if (a.status === 'aprovado') {
    const r = resumoDaDecisao(a);
    texto = `Aprovado${quem}: ${r.entraram === 1 ? '1 mudança entrou' : `${r.entraram} mudanças entraram`}${r.fora ? `, ${r.fora} ${r.fora === 1 ? 'ficou' : 'ficaram'} de fora` : ''}.`;
  } else if (a.status === 'recusado') texto = `Recusado${quem}: o plano seguiu como estava.`;
  else if (a.status === 'expirado' || (a.status === 'proposto' && Date.parse(a.expires_at) <= agora.getTime())) texto = `Ninguém decidiu até ${quandoDoInstante(a.expires_at, agora)}: o plano seguiu como estava.`;
  else if (a.status === 'sem_mudanca') texto = 'Nenhuma regra pediu mudança nesta semana.';
  else if (a.status === 'proposto') texto = `${mudancas(a.changes.length)}, esperando a decisão até ${quandoDoInstante(a.expires_at, agora)}.`;
  else texto = `${mudancas(a.changes.length)}.`;
  return { titulo, texto, situacao };
}
