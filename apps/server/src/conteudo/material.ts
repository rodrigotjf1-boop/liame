import { VIDEO_CUTS_LIMITS } from '@liame/contracts';
import type { Tx } from '@liame/database';
import { type SQL, sql } from 'drizzle-orm';
import { diasDoPeriodo, diasLivresDaFoto, FOTOS_NO_PEDIDO, usosDaFoto } from '../ai/estrategista/conteudo.js';
import { fotosDeLadoNaEscolha, grupoDaFoto, ultimoUsoDaR4 } from '../fotos/biblioteca.js';
import type { PostParaTrazer } from '../fotos/trazer-do-instagram.js';
import { situacaoParaTrazer } from '../fotos/trazer-do-instagram.js';
import { type VideoComCopia, versaoDoInstagram } from '../fotos/versao-do-instagram.js';
import { FOTOS_NA_MONTAGEM, FOTOS_NO_CARROSSEL_DA_PECA, mesmoProduto } from './pecas.js';
import { escolherOsTrechos, type TrechoDoVideo, type VideoComTrechos } from './trechos-do-reels.js';

// A conferência do material antes do calendário (plano de conteúdo, PC12, parte 2; `plano-conteudo.md` §18.3), por código,
// sem IA e sem custo: para o período e o mix de um pedido de plano, quantas peças de cada formato saem com o que a marca
// tem em Fotos, quantas o código do Liame monta e quantas faltam. A mídia é a mesma lista que o Estrategista recebe
// (`midiasDoCalendario`, as 60 de `FOTOS_NO_PEDIDO`, sem as que a escolha automática deixa de lado), com a R4 do período
// (`usosDaFoto`: uma vez, e de novo só 21 dias depois; as quase iguais contam como uma só). A conta é gulosa, numa ordem
// fixa (`conferirMaterial`): é a estimativa que a tela mostra antes de pedir, não a escolha das peças (a peça da semana
// escolhe a mídia de cada item na hora). Com `montar_com_o_que_tem`, o pedido usa o mix ajustado (`mixComOQueTem`).

export type Formato = 'reels' | 'carrossel' | 'foto' | 'story';
export type MixDoPedido = Record<Formato, number>;
/** Os formatos na ordem da resposta. */
export const FORMATOS: readonly Formato[] = ['reels', 'carrossel', 'foto', 'story'];
/** Os formatos do feed: as vagas do ajuste andam só entre eles (as de Stories são outras vagas do dia, D-PC-21). */
const DO_FEED: readonly Formato[] = ['reels', 'carrossel', 'foto'];
/** O máximo de cada formato no pedido (o `Mix` do contrato). */
export const TETO_DO_FORMATO: Readonly<Record<Formato, number>> = { reels: 31, carrossel: 31, foto: 31, story: 93 };

/** De onde sai cada peça, na ordem da conta. */
export type FonteDoMaterial = 'video_inteiro' | 'foto' | 'carrossel_de_fotos' | 'trechos_dos_videos' | 'fotos_montadas' | 'video_no_story' | 'foto_no_story';
/** Por que falta: sem a mídia, ou a função do formato desligada (a peça da semana sai com o mesmo motivo). */
export type MotivoDaFalta = 'sem_material' | 'videos_desligados' | 'stories_desligados';

/** As funções que a conta usa. `momentos` já vem com a do vídeo montado (o "Os melhores momentos" é do vídeo montado). */
export type FuncoesDoMaterial = { videos: boolean; stories: boolean; montagem: boolean; momentos: boolean };

/** Uma mídia de Fotos que serve a algum formato (a foto do produto ou o vídeo), como a conta lê. */
export type MidiaDoMaterial = {
  id: string;
  tipo: 'foto' | 'video';
  produto: string | null;
  /** O grupo das quase iguais (a mesma chave em todas do grupo); nulo sem grupo. */
  grupo: string | null;
  /** O último dia em que a mídia (ou uma do grupo) saiu ou vai sair (R4); nulo se nunca. */
  ultimoUso: string | null;
  /** Editada pelo DMS Graph: o vídeo montado não a aceita. */
  editada: boolean;
  /** O vídeo vai inteiro ao Instagram (como está, ou com a cópia reduzida pronta ou a caminho). */
  inteiro: boolean;
  /** O vídeo tem trechos lidos que bastam, sozinhos, para o Reels com os trechos (`escolherOsTrechos`). */
  trechos: boolean;
};

export type EntradaDoMaterial = {
  de: string;
  ate: string;
  mix: MixDoPedido;
  funcoes: FuncoesDoMaterial;
  midias: readonly MidiaDoMaterial[];
  /**
   * Os formatos em que a IA cria o que falta (PC20; as formas 3 a 5 com a fonte): neles, o que falta de material sai criado
   * (`comIa`), e "Montar com o que tem" não os encolhe. Ausente ou vazio: a conta de sempre (a tela e as formas 1 e 2).
   */
  criados?: readonly Formato[];
};

export type FormatoConferido = {
  formato: Formato;
  pedido: number;
  /** Com a mídia da marca como está. */
  daMarca: number;
  /** Montadas pelo código do Liame, sem IA. */
  montadas: number;
  /** Criadas pela IA no que falta de material (PC20; só com `criados`); zero na conta de sempre. */
  comIa: number;
  faltam: number;
  motivo: MotivoDaFalta | null;
  fontes: Array<{ fonte: FonteDoMaterial; pecas: number }>;
};

export type ConferenciaDoMaterial = {
  formatos: FormatoConferido[];
  totais: { pedido: number; comMaterial: number; daMarca: number; montadas: number; comIa: number; faltam: number };
  /** As mídias que servem e estão livres em algum dia do período, e os vídeos com trechos que bastam. */
  material: { fotos: number; videos: number; videosComTrechos: number };
};

/** Uma mídia (ou um grupo de quase iguais) com os usos que a R4 deixa no período. */
type Unidade = { chave: string; tipo: 'foto' | 'video'; produto: string | null; editada: boolean; inteiro: boolean; trechos: boolean; usos: number };

/** As unidades da conta: as quase iguais são uma só (D-PC-37), com os usos do período pela R4 do Estrategista. */
function unidadesDoPeriodo(midias: readonly MidiaDoMaterial[], de: string, ate: string): Unidade[] {
  const dias = diasDoPeriodo(de, ate);
  const porChave = new Map<string, Unidade>();
  for (const m of midias) {
    const chave = m.grupo ?? m.id;
    const ja = porChave.get(chave);
    if (!ja) {
      const usos = usosDaFoto(diasLivresDaFoto({ ref: '', id: m.id, video: m.tipo === 'video', produto: m.produto, descricao: null, ultimoUso: m.ultimoUso }, dias));
      porChave.set(chave, { chave, tipo: m.tipo, produto: m.produto, editada: m.editada, inteiro: m.tipo === 'video' && m.inteiro, trechos: m.tipo === 'video' && m.trechos, usos });
    } else if (ja.tipo === m.tipo) {
      ja.produto ??= m.produto;
      ja.editada &&= m.editada;
      ja.inteiro ||= m.inteiro;
      ja.trechos ||= m.trechos;
    }
  }
  return [...porChave.values()].filter((u) => u.usos > 0);
}

/** As unidades agrupadas pelo produto escrito em Fotos (`mesmoProduto`, a régua do carrossel e da montagem), na ordem. */
function porProduto(unidades: readonly Unidade[]): Unidade[][] {
  const grupos: Unidade[][] = [];
  for (const u of unidades) {
    if (!u.produto) continue;
    const g = grupos.find((x) => mesmoProduto(x[0]!.produto, u.produto));
    if (g) g.push(u);
    else grupos.push([u]);
  }
  return grupos;
}

/**
 * Confere o material para o mix pedido, por formato, numa conta gulosa e nesta ordem (cada passo usa o que os de antes
 * deixaram):
 *   1. Reels com o vídeo inteiro (da marca; com a função `videos`);
 *   2. foto com a foto (da marca): as sem produto primeiro, depois as do produto com menos fotos (as maiores séries ficam
 *      para o carrossel e a montagem);
 *   3. carrossel com 2 fotos do mesmo produto, de grupos diferentes (montado pelo Liame; a peça leva de 2 a 5);
 *   4. Reels com os trechos de um vídeo (montado; `video_momentos`): conta um vídeo por Reels, o mínimo que o corte prende;
 *   5. Reels com 3 fotos do mesmo produto, sem a editada (montado; `video_montado`);
 *   6. Story com o vídeo inteiro (da marca; com `videos`) e com uma foto (montado; com a função `stories`).
 * O que sobra do pedido falta, com o motivo: a função desligada do formato, ou `sem_material`.
 */
export function conferirMaterial(e: EntradaDoMaterial): ConferenciaDoMaterial {
  const unidades = unidadesDoPeriodo(e.midias, e.de, e.ate);
  const resto = new Map(unidades.map((u) => [u.chave, u.usos]));
  const daMarca: MixDoPedido = { reels: 0, carrossel: 0, foto: 0, story: 0 };
  const montadas: MixDoPedido = { reels: 0, carrossel: 0, foto: 0, story: 0 };
  const fontes: Record<Formato, FormatoConferido['fontes']> = { reels: [], carrossel: [], foto: [], story: [] };
  const falta = (f: Formato): number => Math.max(0, e.mix[f] - daMarca[f] - montadas[f]);
  const usar = (u: Unidade): void => {
    resto.set(u.chave, (resto.get(u.chave) ?? 0) - 1);
  };
  const anotar = (f: Formato, fonte: FonteDoMaterial, pecas: number, deQuem: 'marca' | 'liame'): void => {
    if (pecas <= 0) return;
    fontes[f].push({ fonte, pecas });
    (deQuem === 'marca' ? daMarca : montadas)[f] += pecas;
  };
  /** Uma peça por uso, na ordem da lista. */
  const tirar = (lista: readonly Unidade[], n: number): number => {
    let pecas = 0;
    for (const u of lista) {
      while (pecas < n && (resto.get(u.chave) ?? 0) > 0) {
        usar(u);
        pecas += 1;
      }
      if (pecas >= n) break;
    }
    return pecas;
  };
  /** Uma peça por `porPeca` unidades diferentes do mesmo produto, das com mais usos que sobram (empate: a ordem da lista). */
  const juntar = (lista: readonly Unidade[], porPeca: number, n: number): number => {
    let pecas = 0;
    for (const doProduto of porProduto(lista)) {
      while (pecas < n) {
        const comUso = doProduto.filter((u) => (resto.get(u.chave) ?? 0) > 0).sort((a, b) => (resto.get(b.chave) ?? 0) - (resto.get(a.chave) ?? 0));
        if (comUso.length < porPeca) break;
        for (const u of comUso.slice(0, porPeca)) usar(u);
        pecas += 1;
      }
    }
    return pecas;
  };

  const fotos = unidades.filter((u) => u.tipo === 'foto');
  const videos = unidades.filter((u) => u.tipo === 'video');
  const inteiros = videos.filter((v) => v.inteiro);
  const tamanho = new Map<string, number>();
  for (const g of porProduto(fotos)) for (const u of g) tamanho.set(u.chave, g.length);
  const soltas = [...fotos].sort((a, b) => (a.produto ? 1 : 0) - (b.produto ? 1 : 0) || (tamanho.get(a.chave) ?? 0) - (tamanho.get(b.chave) ?? 0));

  if (e.funcoes.videos) anotar('reels', 'video_inteiro', tirar(inteiros, falta('reels')), 'marca');
  anotar('foto', 'foto', tirar(soltas, falta('foto')), 'marca');
  anotar('carrossel', 'carrossel_de_fotos', juntar(fotos, FOTOS_NO_CARROSSEL_DA_PECA.min, falta('carrossel')), 'liame');
  if (e.funcoes.videos && e.funcoes.momentos) {
    anotar(
      'reels',
      'trechos_dos_videos',
      tirar(
        videos.filter((v) => v.trechos),
        falta('reels'),
      ),
      'liame',
    );
  }
  if (e.funcoes.videos && e.funcoes.montagem) {
    anotar(
      'reels',
      'fotos_montadas',
      juntar(
        fotos.filter((f) => !f.editada),
        FOTOS_NA_MONTAGEM.min,
        falta('reels'),
      ),
      'liame',
    );
  }
  if (e.funcoes.stories) {
    if (e.funcoes.videos) anotar('story', 'video_no_story', tirar(inteiros, falta('story')), 'marca');
    anotar('story', 'foto_no_story', tirar(soltas, falta('story')), 'liame');
  }

  const formatos = FORMATOS.map((f): FormatoConferido => {
    const sobra = falta(f);
    const motivo: MotivoDaFalta | null =
      sobra === 0 ? null : f === 'reels' && !e.funcoes.videos ? 'videos_desligados' : f === 'story' && !e.funcoes.stories ? 'stories_desligados' : 'sem_material';
    // A IA cria só o que falta por material (a função desligada continua faltando): nas formas que criam, no formato dela.
    const comIa = motivo === 'sem_material' && (e.criados ?? []).includes(f) ? sobra : 0;
    const faltam = sobra - comIa;
    return { formato: f, pedido: e.mix[f], daMarca: daMarca[f], montadas: montadas[f], comIa, faltam, motivo: faltam === 0 ? null : motivo, fontes: fontes[f] };
  });
  const soma = (fn: (x: FormatoConferido) => number): number => formatos.reduce((s, x) => s + fn(x), 0);
  const chaves = new Set(unidades.map((u) => u.chave));
  const livres = e.midias.filter((m) => chaves.has(m.grupo ?? m.id));
  return {
    formatos,
    totais: {
      pedido: soma((x) => x.pedido),
      comMaterial: soma((x) => x.daMarca + x.montadas + x.comIa),
      daMarca: soma((x) => x.daMarca),
      montadas: soma((x) => x.montadas),
      comIa: soma((x) => x.comIa),
      faltam: soma((x) => x.faltam),
    },
    material: {
      fotos: livres.filter((m) => m.tipo === 'foto').length,
      videos: livres.filter((m) => m.tipo === 'video').length,
      videosComTrechos: livres.filter((m) => m.tipo === 'video' && m.trechos).length,
    },
  };
}

/** O total do mix. */
export const totalDoMix = (mix: Readonly<MixDoPedido>): number => FORMATOS.reduce((s, f) => s + mix[f], 0);

/** O que o ajuste mudou num formato. */
export type MudancaDoMix = { formato: Formato; de: number; para: number };

/**
 * O mix ajustado ao material (`montar_com_o_que_tem`; §18.3): cada formato fica com o que sai com material; as vagas que
 * faltam no feed passam, uma a uma, aos formatos do feed que ainda têm material (pela ordem do pedido: o formato mais
 * pedido primeiro; empate, Reels, carrossel e foto), conferindo o mix inteiro de novo a cada vaga, até o teto do formato.
 * Assim o total fica quando dá; senão, reduz. Os Stories só diminuem (são outras vagas do dia). Devolve o mix e o "de →
 * para" de cada formato que mudou.
 */
export function mixComOQueTem(e: EntradaDoMaterial): { mix: MixDoPedido; mudancas: MudancaDoMix[] } {
  const base = conferirMaterial(e);
  let mix = Object.fromEntries(base.formatos.map((x) => [x.formato, x.daMarca + x.montadas + x.comIa])) as MixDoPedido;
  let sobra = DO_FEED.reduce((s, f) => s + (base.formatos.find((x) => x.formato === f)?.faltam ?? 0), 0);
  const ordem = [...DO_FEED].sort((a, b) => e.mix[b] - e.mix[a]);
  while (sobra > 0) {
    let andou = false;
    for (const f of ordem) {
      if (sobra === 0) break;
      if (mix[f] >= TETO_DO_FORMATO[f]) continue;
      const tentativa = { ...mix, [f]: mix[f] + 1 };
      if (conferirMaterial({ ...e, mix: tentativa }).totais.faltam === 0) {
        mix = tentativa;
        sobra -= 1;
        andou = true;
      }
    }
    if (!andou) break;
  }
  return { mix, mudancas: FORMATOS.filter((f) => mix[f] !== e.mix[f]).map((f) => ({ formato: f, de: e.mix[f], para: mix[f] })) };
}

/** Os posts do Instagram que ainda podem vir para Fotos (o "pode" de `situacaoParaTrazer`), por tipo: à parte da conta. */
export function contarDoInstagram(posts: Iterable<PostParaTrazer>): { fotos: number; carrosseis: number; videos: number } {
  const conta = { fotos: 0, carrosseis: 0, videos: 0 };
  for (const p of posts) {
    if (situacaoParaTrazer(p).situacao !== 'pode') continue;
    if (p.kind === 'foto') conta.fotos += 1;
    else if (p.kind === 'carrossel') conta.carrosseis += 1;
    else conta.videos += 1;
  }
  return conta;
}

// ------------------------------------------------------------ as leituras (na transação de quem chama)

/** A mídia de Fotos como o calendário lê: o que o Estrategista recebe e o que a conferência do material usa. */
export type LinhaDaMidia = VideoComCopia & {
  id: string;
  kind: string;
  product: string | null;
  description: string;
  grupo: string | null;
  ultimo: string | null;
  editada: boolean;
};

/**
 * As Fotos do calendário (a lista que o Estrategista recebe; `fotosDoCalendario` do worker): as prontas, as que nunca
 * saíram primeiro, com o último dia em que cada uma saiu (R4, `ultimoUsoDaR4`) e o grupo, sem as que a escolha automática
 * deixa de lado (o filtro no `where`, antes do teto), até `FOTOS_NO_PEDIDO`. Com o que a conferência do material lê a mais
 * (a edição e a versão do vídeo para o Instagram). A mídia criada pela IA (A7, W15d) não entra: ela vai só ao item em que
 * a pessoa a pediu e usou ("Usar esta imagem"). Com `semAsPecasDoPlano` (a troca de um item do plano), a peça de um item
 * DESTE plano (PC13) não conta como uso da foto: os outros itens prendem as fotos deles pela troca (`fotosComOsOutros`) e
 * o próprio sai para dar lugar à alternativa; contada, a foto do item ficava presa no dia dele (ERR-315).
 */
export async function midiasDoCalendario(tx: Tx, brandId: string, fuso: string, semAsPecasDoPlano?: string): Promise<LinhaDaMidia[]> {
  const deLado = [...(await fotosDeLadoNaEscolha(tx, brandId)).keys()];
  const contaOPost = semAsPecasDoPlano
    ? (p: SQL) => sql`not exists (select 1 from liame.content_plan_item pi where pi.plan_id = ${semAsPecasDoPlano} and pi.post_id = ${p}.id)`
    : undefined;
  return (
    await tx.execute<LinhaDaMidia>(sql`
      select f.id, f.kind, f.product, f.description, ${grupoDaFoto(sql`f.id`)} as grupo, ${ultimoUsoDaR4(sql`f.id`, fuso, contaOPost)} as ultimo,
             f.edited_at is not null as editada, f.object_key, f.width, f.height, f.bytes, f.duration_ms,
             f.instagram_status, f.instagram_bytes, f.instagram_width, f.instagram_height
        from liame.brand_photo f
       where f.brand_id = ${brandId} and f.status = 'pronta' and f.removed_at is null and f.ai_created_at is null
         ${deLado.length ? sql`and f.id not in ${deLado}` : sql``}
       order by ultimo nulls first, f.created_at desc, f.id
       limit ${FOTOS_NO_PEDIDO}`)
  ).rows;
}

/**
 * Os vídeos que dão trechos para o Reels com os trechos, na ordem de `ids`, até `limite`, cada um com os trechos lidos
 * (`brand_photo_segment`): os trechos lidos (`segments_status = 'lidos'`), não montados pelo Liame (o vídeo montado não
 * volta como fonte), sem edição e com pelo menos 3 segundos (a régua dos cortes). A peça da semana e a conferência do
 * material leem por aqui (a mesma regra).
 */
export async function videosComTrechos(tx: Tx, tenantId: string, ids: readonly string[], limite = ids.length): Promise<VideoComTrechos[]> {
  if (!ids.length || limite <= 0) return [];
  const prontos = new Map(
    (
      await tx.execute<{ id: string; duration_ms: number }>(sql`
        select f.id, f.duration_ms from liame.brand_photo f
          join liame.brand_photo_analysis a on a.photo_id = f.id and a.segments_status = 'lidos'
         where f.id in ${[...ids]} and f.tenant_id = ${tenantId} and f.kind = 'video'
           and f.montage_id is null and f.edited_at is null and f.duration_ms >= ${VIDEO_CUTS_LIMITS.minVideoMs}`)
    ).rows.map((l) => [l.id, Number(l.duration_ms)]),
  );
  const escolhidos = ids.filter((id) => prontos.has(id)).slice(0, limite);
  if (!escolhidos.length) return [];
  const trechos = (
    await tx.execute<{ photo_id: string; position: number; start_ms: number; end_ms: number; cut_score: string | null; sound: string }>(sql`
      select photo_id, position, start_ms, end_ms, cut_score, sound from liame.brand_photo_segment
       where tenant_id = ${tenantId} and photo_id in ${escolhidos}
       order by photo_id, position`)
  ).rows;
  return escolhidos.map((id) => ({
    id,
    duracaoMs: prontos.get(id)!,
    trechos: trechos
      .filter((t) => t.photo_id === id)
      .map((t): TrechoDoVideo => ({ posicao: Number(t.position), inicioMs: Number(t.start_ms), fimMs: Number(t.end_ms), notaDaCena: t.cut_score === null ? null : Number(t.cut_score), som: t.sound })),
  }));
}

/** A mídia que serve a algum formato (a foto do produto ou o vídeo) como a conta lê; nula nos outros tipos. */
export function midiaDoMaterial(l: LinhaDaMidia, comTrechos: ReadonlySet<string>): MidiaDoMaterial | null {
  if (l.kind !== 'foto_produto' && l.kind !== 'video') return null;
  const video = l.kind === 'video';
  return {
    id: l.id,
    tipo: video ? 'video' : 'foto',
    produto: l.product,
    grupo: l.grupo,
    ultimoUso: l.ultimo,
    editada: l.editada,
    inteiro: video && versaoDoInstagram(l) !== 'nao_deu',
    trechos: video && comTrechos.has(l.id),
  };
}

/** Os vídeos da lista cujos trechos bastam, sozinhos, para o Reels com os trechos. */
export async function videosQueDaoTrechos(tx: Tx, tenantId: string, linhas: readonly LinhaDaMidia[]): Promise<Set<string>> {
  const videos = await videosComTrechos(
    tx,
    tenantId,
    linhas.filter((l) => l.kind === 'video').map((l) => l.id),
  );
  return new Set(videos.filter((v) => escolherOsTrechos([v]) !== null).map((v) => v.id));
}
