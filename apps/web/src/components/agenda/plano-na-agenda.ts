import type { ContentPlan, ContentPlanCampaign, ContentPlanWeek } from '@liame/contracts';
import { enderecoDasPecas, formatoDaPeca, situacaoDaPeca } from '@/components/plano-conteudo/pecas-textos';
import type { NomeIcone } from '@/components/ui/icone';
import { moeda } from '@/lib/formato';
import { somaDias } from './textos';

// O plano de conteúdo na semana da Agenda (mockups/prototipo-plano-conteudo.html, P47: "a Agenda com os itens do plano"; e
// mockups/prototipo-campanhas-do-plano.html, P50: a campanha no dia dela). Os itens do plano aprovado que ainda não têm
// post (no plano, sendo preparados, esperando a foto, os que não saem) entram tracejados no dia deles, com a situação da
// peça (a mesma das Peças da semana, V74) e o caminho para elas; as campanhas que nasceram do plano entram nos dias em que
// estão no ar. A peça com post já está na semana como post: não se repete.

/** O plano que a semana mostra: o aprovado que cruza a semana (de segunda a domingo). */
export function planoDaSemana<P extends Pick<ContentPlan, 'id' | 'status' | 'from' | 'to'>>(planos: readonly P[], semana: string): P | null {
  const fim = somaDias(semana, 6);
  return planos.find((p) => p.status === 'aprovado' && p.from <= fim && p.to >= semana) ?? null;
}

export type PecaNaAgenda = {
  itemId: string;
  hora: string;
  ideia: string;
  formato: string;
  iconeDoFormato: NomeIcone;
  /** O ícone da situação: no plano, sendo preparada, esperando a foto; o alerta na que não sai. */
  icone: NomeIcone;
  rotulo: string;
  /** A peça que não vai sair (tirada, fora, barrada, falhou): o selo fica no tom de falha. */
  fim: boolean;
  /** As Peças da semana, na peça. */
  endereco: string;
};

const ICONE_DA_PECA: Record<string, NomeIcone> = { no_plano: 'calendar', esperando: 'clock', esperando_foto: 'camera' };

/**
 * As peças da semana sem post, por dia e na ordem da hora. A peça que já virou post fica com o post (o cartão dele na
 * semana); a que espera a aprovação única, também.
 */
export function pecasSemPost(planoId: string, w: ContentPlanWeek, agora: Date): Map<string, PecaNaAgenda[]> {
  const porDia = new Map<string, PecaNaAgenda[]>();
  const pecas = [...w.pieces].filter((p) => !p.post).sort((a, b) => `${a.day} ${a.time}`.localeCompare(`${b.day} ${b.time}`));
  for (const p of pecas) {
    const s = situacaoDaPeca(p, { podeAprovar: false, abre: w.opens_at, agora, oQue: null });
    const f = formatoDaPeca(p, undefined);
    const lista = porDia.get(p.day) ?? [];
    lista.push({
      itemId: p.item_id,
      hora: p.time,
      ideia: p.idea,
      formato: f.nome,
      iconeDoFormato: f.icone,
      icone: s.fim ? 'alert' : (ICONE_DA_PECA[p.status] ?? 'info'),
      rotulo: s.rotulo,
      fim: s.fim,
      endereco: `${enderecoDasPecas(planoId, w.start)}#p47-peca-${p.item_id}`,
    });
    porDia.set(p.day, lista);
  }
  return porDia;
}

/** O rótulo que o leitor de tela ouve na peça do plano: a hora, o formato, a ideia e a situação. */
export const rotuloDaPeca = (p: PecaNaAgenda, diaLongo: string): string => `${diaLongo}, ${p.hora}, ${p.formato} do plano de conteúdo: ${p.ideia}. ${p.rotulo}.`;

export type AnuncioNaAgenda = { id: string; nome: string; destaque: boolean; situacao: string; verba: string; endereco: string };

/** As campanhas que estão (ou estiveram) no ar; a pedida, a que não foi criada e a cancelada não entram na semana. */
const NO_AR: Record<string, string> = { no_ar: 'No ar', pausada: 'Pausada', terminou: 'Terminou' };

/**
 * As campanhas do plano no dia (D-PC-64): do primeiro dia no ar ao último; a que está no ar sem data de fim segue nos dias
 * seguintes, e a que terminou sem data de fim fica até hoje.
 */
export function anunciosDoDia(planoId: string, campanhas: readonly ContentPlanCampaign[], dia: string, hoje: string): AnuncioNaAgenda[] {
  return campanhas
    .filter((c) => {
      const situacao = NO_AR[c.situation];
      if (!situacao || !c.starts_on || dia < c.starts_on) return false;
      const ate = c.ends_on ?? (c.situation === 'terminou' ? hoje : null);
      return ate === null || dia <= ate;
    })
    .map((c) => ({
      id: c.id,
      nome: c.name,
      destaque: c.origin_kind === 'destaque',
      situacao: NO_AR[c.situation]!,
      verba: `${moeda(c.daily_budget_micros)} por dia`,
      endereco: `/agenda/plano?plano=${encodeURIComponent(planoId)}#p50-camps`,
    }));
}

/** O rótulo do anúncio para o leitor de tela: a situação, o nome, de onde veio e a verba. */
export const rotuloDoAnuncio = (a: AnuncioNaAgenda): string => `Anúncio ${a.situacao.toLowerCase()}: ${a.nome}, ${a.destaque ? 'a campanha do destaque' : 'uma campanha do plano'}, ${a.verba}.`;

/** A peça sem post e o anúncio também contam como "algo no dia" (o dia vazio diz "Nada marcado"). */
export const temAlgoNoDia = (posts: number, pecas: readonly PecaNaAgenda[] | undefined, anuncios: readonly AnuncioNaAgenda[]): boolean => posts > 0 || (pecas?.length ?? 0) > 0 || anuncios.length > 0;
