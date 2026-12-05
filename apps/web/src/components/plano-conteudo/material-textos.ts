import type { ContentPlan, ContentPlanMaterialCheck, ContentPlanMaterialCheckRequest, ContentPlanMaterialFormat, CreateContentPlanRequest } from '@liame/contracts';
import type { Problema } from '@/lib/api';
import { type CamposDoPedido, conferirPedido, diasDoPeriodo, emFrase, FORMATO_NO_MIX, type Formato, FORMATOS, mixDoPeriodo, mixEmPalavras } from './textos';

// A conferência do material no pedido do plano (mockups/prototipo-plano-cria-com-ia.html, P51 aprovado em 04/12/2026;
// plano de conteúdo, PC12, parte 2; `plano-conteudo.md` §18.3; D-PC-70). Funções puras: o que
// `POST /v1/content/plans/material-check` manda vira a linha "O material dá para…", a divisão por formato com o motivo do
// que falta e as três saídas; a saída escolhida vira o `material_choice` do pedido. Quem conta é o servidor (por código,
// sem IA e sem custo); aqui só se escreve o que ele respondeu.

/** As três saídas do P51: montar com o que tem, montar e pedir o material (o padrão) e mandar o material agora. */
export type SaidaDoMaterial = 'montar_com_o_que_tem' | 'montar_e_pedir' | 'mandar';
export const SAIDAS_DO_MATERIAL: readonly SaidaDoMaterial[] = ['montar_com_o_que_tem', 'montar_e_pedir', 'mandar'];
export const ROTULO_DA_SAIDA: Record<SaidaDoMaterial, string> = {
  montar_com_o_que_tem: 'Montar com o que tem',
  montar_e_pedir: 'Montar e pedir o material',
  mandar: 'Mandar o material agora',
};

/** Até quanto do pedido pode faltar para a recomendada ser "Montar com o que tem" (D-PC-70: até 20%). */
const FALTA_PARA_COM_O_QUE_TEM = 0.2;

/** O corpo da conferência: o período e o mix do pedido (o mesmo que vai no pedido); nulo enquanto o período ou o mix não fecham. */
export function pedidoDaConferencia(c: CamposDoPedido, brandId: string, ctx: Parameters<typeof conferirPedido>[1]): ContentPlanMaterialCheckRequest | null {
  const e = conferirPedido(c, ctx);
  if (e.inicio || e.fim || e.mix) return null;
  return { brand_id: brandId, from: c.inicio, to: c.fim, mix: mixDoPeriodo(c.mix, diasDoPeriodo(c.inicio, c.fim)) };
}

/** A chave de uma conferência: o mesmo período e o mesmo mix dão a mesma resposta (a tela só lê de novo quando mudam). */
export const chaveDaConferencia = (p: ContentPlanMaterialCheckRequest): string => `${p.from}|${p.to}|${FORMATOS.map((f) => p.mix[f]).join(',')}`;

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

/** "O material dá para 31 das 40 peças: 21 com o que você tem, 6 montadas pelo Liame, 4 ajustadas com IA. Faltam 9." (P51; §18.3). */
export function fraseDoMaterial(c: Pick<ContentPlanMaterialCheck, 'totals'>): string {
  const t = c.totals;
  const das = t.requested === 1 ? 'da peça do pedido' : `das ${t.requested} peças`;
  const falta = t.missing ? (t.missing === 1 ? 'Falta 1.' : `Faltam ${t.missing}.`) : 'Não falta nada.';
  if (!t.with_material) return `O material ainda não dá para nenhuma ${t.requested === 1 ? 'peça do pedido' : `das ${t.requested} peças`}. ${falta}`;
  const partes: string[] = [];
  if (t.from_brand) partes.push(`${t.from_brand} com o que você tem`);
  if (t.assembled) partes.push(`${plural(t.assembled, 'montada', 'montadas')} pelo Liame`);
  if (t.ai_adjusted) partes.push(plural(t.ai_adjusted, 'ajustada com IA', 'ajustadas com IA'));
  return `O material dá para ${t.with_material} ${das}: ${partes.join(', ')}. ${falta}`;
}

/** O nome do formato na conferência (o mesmo do mix do pedido: Reels, Carrossel, Foto, Story). */
export const nomeDoFormato = (f: string): string => (FORMATOS as readonly string[]).includes(f) ? FORMATO_NO_MIX[f as Formato].nome : f;

/** Cada parte de um formato, na ordem da barra (P51): "3 da marca · 2 montadas · 1 falta". */
export type ParteDoFormato = { tipo: 'marca' | 'montado' | 'ajustado' | 'falta'; n: number; rotulo: string };
export function partesDoFormato(f: ContentPlanMaterialFormat): ParteDoFormato[] {
  const p: ParteDoFormato[] = [];
  if (f.from_brand) p.push({ tipo: 'marca', n: f.from_brand, rotulo: `${f.from_brand} da marca` });
  if (f.assembled) p.push({ tipo: 'montado', n: f.assembled, rotulo: plural(f.assembled, 'montada', 'montadas') });
  if (f.ai_adjusted) p.push({ tipo: 'ajustado', n: f.ai_adjusted, rotulo: plural(f.ai_adjusted, 'ajustada com IA', 'ajustadas com IA') });
  if (f.missing) p.push({ tipo: 'falta', n: f.missing, rotulo: plural(f.missing, 'falta', 'faltam') });
  return p;
}

/** Como ler as barras (a legenda do P51), na ordem das partes. */
export const LEGENDA_DAS_PARTES: ReadonlyArray<{ tipo: ParteDoFormato['tipo']; rotulo: string }> = [
  { tipo: 'marca', rotulo: 'Da marca' },
  { tipo: 'montado', rotulo: 'Montado pelo Liame' },
  { tipo: 'ajustado', rotulo: 'Ajustado com IA' },
  { tipo: 'falta', rotulo: 'Esperando material' },
];

/** Por que falta, em palavras (o código fica fora da tela; o mesmo motivo que a peça da semana leva). */
const MOTIVO_DA_FALTA: Record<string, string> = {
  sem_material: 'Falta foto ou vídeo de Fotos que sirva a este formato no período.',
  videos_desligados: 'Os vídeos estão desligados para esta empresa: o Reels não sai sem eles.',
  stories_desligados: 'Os Stories estão desligados para esta empresa.',
};
export const motivoDaFalta = (codigo: string | null): string | null => (codigo ? (MOTIVO_DA_FALTA[codigo] ?? null) : null);

/**
 * Os posts do Instagram que ainda podem vir para Fotos, à parte da conta (P51: "Os posts do Instagram"): só com a conta
 * lida e algum post para trazer; eles entram na conta depois de chegarem em Fotos.
 */
export function linhaDoInstagram(ig: ContentPlanMaterialCheck['instagram']): string | null {
  if (ig.status !== 'disponivel') return null;
  const p: string[] = [];
  if (ig.photos) p.push(plural(ig.photos, 'foto', 'fotos'));
  if (ig.carousels) p.push(plural(ig.carousels, 'carrossel', 'carrosséis'));
  if (ig.videos) p.push(plural(ig.videos, 'vídeo', 'vídeos'));
  if (!p.length) return null;
  const um = ig.photos + ig.carousels + ig.videos === 1;
  return `Do seu Instagram, ainda ${um ? 'pode vir' : 'podem vir'} para Fotos: ${emFrase(p)}. ${um ? 'Ele não entra' : 'Eles não entram'} nesta conta até chegar${um ? '' : 'em'} em Fotos (Fotos › Do seu Instagram).`;
}

/** A marca não tem nada em Fotos que sirva ao período (nem foto nem vídeo). */
export const marcaSemMaterial = (c: Pick<ContentPlanMaterialCheck, 'material'>): boolean => c.material.photos === 0 && c.material.videos === 0;

/** A parte do pedido que falta, em %, com uma casa (P51: "22,5%"). */
export function faltaEmPorcento(c: Pick<ContentPlanMaterialCheck, 'totals'>): number {
  return c.totals.requested ? Math.round((c.totals.missing / c.totals.requested) * 1000) / 10 : 0;
}
const porcento = (v: number): string => `${Number.isInteger(v) ? v : v.toFixed(1).replace('.', ',')}%`;

/** A saída recomendada (D-PC-70): "Montar com o que tem" quando faltam até 20% das peças; acima, "Montar e pedir o material". Sem falta, nenhuma. */
export function saidaRecomendada(c: Pick<ContentPlanMaterialCheck, 'totals'>): SaidaDoMaterial | null {
  if (!c.totals.missing || !c.totals.requested) return null;
  return c.totals.missing / c.totals.requested <= FALTA_PARA_COM_O_QUE_TEM ? 'montar_com_o_que_tem' : 'montar_e_pedir';
}

/** A dica de "Como seguir": "Faltam 9 de 40 (22,5%): acima de 20%, a recomendada é montar e pedir o material." */
export function textoDaRecomendada(c: Pick<ContentPlanMaterialCheck, 'totals'>): string | null {
  const r = saidaRecomendada(c);
  if (!r) return null;
  const base = `${c.totals.missing === 1 ? 'Falta 1' : `Faltam ${c.totals.missing}`} de ${c.totals.requested} (${porcento(faltaEmPorcento(c))})`;
  return r === 'montar_com_o_que_tem' ? `${base}: até 20%, a recomendada é montar com o que tem.` : `${base}: acima de 20%, a recomendada é montar e pedir o material.`;
}

/** O "de → para" do ajuste ao material, com os formatos em palavras: "Reels 8 → 5, Carrossel 4 → 7". */
export function mudancasDoMix(m: ContentPlan['mix_changes']): string {
  return m.map((x) => `${nomeDoFormato(x.format)} ${x.from} → ${x.to}`).join(', ');
}

/** A linha de "O que o plano cobre" com o mix ajustado (P51; PC12, parte 2); nula sem ajuste. */
export const linhaDoMixAjustado = (m: ContentPlan['mix_changes']): string | null => (m.length ? `O plano mudou o mix para caber no material: ${mudancasDoMix(m)}.` : null);

const totalDoMix = (m: ContentPlan['mix']): number => m.reels + m.carrossel + m.foto + m.story;

/** O texto de cada saída, com os números da conferência (P51, "Como seguir"). */
export function textoDaSaida(s: SaidaDoMaterial, c: Pick<ContentPlanMaterialCheck, 'totals' | 'adjusted_mix' | 'mix_changes'>): string {
  if (s === 'mandar') return 'Abre o envio de Fotos em outra aba. A conferência roda de novo quando você voltar.';
  if (s === 'montar_e_pedir') {
    const n = c.totals.missing;
    const quem = n === 1 ? 'O item sem material fica esperando a foto ou o vídeo até o prazo dele' : `Os ${n} itens sem material ficam esperando a foto ou o vídeo até o prazo de cada um`;
    return `${quem}. Se o material não chegar, entra outra mídia que sirva; se nenhuma servir, o item sai.`;
  }
  const total = totalDoMix(c.adjusted_mix);
  if (!total) return 'Nenhum post do pedido tem material agora: com o que tem, o plano não sai. Mande o material ou monte e peça.';
  const mudou = c.mix_changes.length ? `: ${mudancasDoMix(c.mix_changes)}` : '';
  return `O mix se ajusta ao material, e o plano diz o que mudou${mudou}. O plano fica com ${plural(total, 'item', 'itens')}.`;
}

/** O mix que "Montar com o que tem" usaria agora, em palavras (o servidor ajusta de novo ao pedir, pelos números de então). */
export const mixAjustadoEmPalavras = (c: Pick<ContentPlanMaterialCheck, 'adjusted_mix'>): string => mixEmPalavras(c.adjusted_mix);

/**
 * O `material_choice` do pedido: "Montar com o que tem" só vai com a conferência de agora na tela (a pessoa viu o mix
 * ajustado); sem ela (lendo, com erro, ou sem falta), o padrão, "Montar e pedir o material".
 */
export function escolhaDoMaterial(s: SaidaDoMaterial, conferenciaNaTela: boolean): NonNullable<CreateContentPlanRequest['material_choice']> {
  return s === 'montar_com_o_que_tem' && conferenciaNaTela ? 'montar_com_o_que_tem' : 'montar_e_pedir';
}

/** A recusa do pedido por falta de material (422 `material-insuficiente`): a frase do servidor e a saída "Mandar o material agora". */
export const faltaMaterial = (p: Problema): boolean => p.code === 'material-insuficiente';

/** "O que o plano cobre": a escolha do material em palavras. */
export const escolhaEmPalavras = (v: string): string => (v === 'montar_com_o_que_tem' ? ROTULO_DA_SAIDA.montar_com_o_que_tem : ROTULO_DA_SAIDA.montar_e_pedir);

/** O endereço do envio de Fotos da marca (o caminho que já existe: a página de Fotos, com "Enviar fotos"). */
export const enderecoDoEnvio = (brandId: string): string => `/fotos?marca=${encodeURIComponent(brandId)}`;
