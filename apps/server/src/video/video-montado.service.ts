import {
  type CreateVideoMontageRequest,
  VIDEO_MOMENTS_TITLE,
  VIDEO_MONTAGE_LIMITS,
  VIDEO_TEMPLATE_RULES,
  type VideoCut,
  type VideoMontageListResponse,
  type VideoMontageResponse,
  type VideoTextsRequest,
  type VideoTextsResponse,
} from '@liame/contracts';
import { type Database, type Tx, uuidv7 } from '@liame/database';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { baseDoPedido } from '../ai/criativo/contexto.js';
import { conferirPeca } from '../ai/criativo/peca.js';
import { AiError, AiGateway } from '../ai/gateway.js';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { registrarRecusa } from '../ai/recusas.js';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import { type ConferenciaDosCortes, conferirCortes, LIMITES_DOS_CORTES, TOTAL_DOS_CORTES } from '../ai/social/cortes.js';
import { SOCIAL } from '../ai/social/prompt.js';
import {
  contextoDosTextosDoVideo,
  mensagemDosTextosDoVideo,
  type MidiaParaOVideo,
  PROMPT_SOCIAL_VIDEO,
  RespostaDosTextosDoVideo,
  TAREFA_SOCIAL_VIDEO,
  textosDaResposta,
  WORKFLOW_DO_SOCIAL_VIDEO,
} from '../ai/social/video.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { marcaDoCriativo } from '../criativo/base.js';
import { DATABASE } from '../database/database.module.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { coresDoVideoDaMarca } from './cores-do-video.js';
import { FLAG_DOS_MELHORES_MOMENTOS } from './cortes-do-social.service.js';
import { normalizar, REGRAS_DE_TEXTO_VERSAO } from '../policy/texto.js';
import { contarNaFrente } from '../worker/fila-do-video.js';

// O vídeo montado pelo Liame (A6 · Z15, parte 2a; P43 aprovado em 11/11/2026; D-A6-133 a D-A6-138): os pedidos e a
// fila. A rota confere tudo antes de pôr na fila: a função ligada, as fotos ou o vídeo de Fotos que o modelo aceita
// (prontos, da marca, na ordem; o vídeo montado não entra de novo), a logo de Minha marca (quando a pessoa liga a
// opção), o som original só com vídeo, o limite do dia (10 por marca; o que não deu não conta) e os textos pelo
// Compliance, como nas peças (o preço só o de uma oferta em vigor em Minha marca; as regras do Liame; o que a marca não
// diz). A tabela é a fila: o serviço de montagem (`liame-render`, parte 2b) pega o mais antigo, um por vez.

export const FLAG_DO_VIDEO_MONTADO = 'video_montado';
// "Os melhores momentos" (A6 · Z16; D-A6-154): a função `video_momentos` (`FLAG_DOS_MELHORES_MOMENTOS`, do pedido dos
// cortes), por cima do vídeo montado, desligada; sem ela, o modelo é recusado.

type Quem = { tenantId: string; userId: string };

type Linha = {
  id: string;
  brand_id: string;
  template: VideoMontageResponse['template'];
  format: VideoMontageResponse['format'];
  duration_s: number;
  media_ids: string[];
  title: string;
  price_line: string | null;
  cta: string;
  cuts: VideoCut[] | null;
  with_logo: boolean;
  sound: VideoMontageResponse['sound'];
  status: VideoMontageResponse['status'];
  progress: number;
  error: string | null;
  photo_id: string | null;
  created_at: Date | string;
  started_at: Date | string | null;
  finished_at: Date | string | null;
  /** O `created_at` com os microssegundos (o texto do banco): a chave da fila, com o id. */
  chave_da_fila: string;
};

const iso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();
const COLUNAS = sql`id, brand_id, template, format, duration_s, media_ids, title, price_line, cta, cuts, with_logo, sound, status, progress, error, photo_id, created_at, started_at, finished_at, created_at::text as chave_da_fila`;

function recusa(code: string, title: string, detail: string, path?: string, errors?: { path: string; message: string }[]): AppProblem {
  return new AppProblem(422, code, title, detail, {}, errors ?? (path ? [{ path, message: detail }] : undefined));
}
function conflito(code: string, title: string, detail: string): AppProblem {
  return new AppProblem(409, code, title, detail);
}

/** O texto do vídeo como o Compliance lê: o título como título; a linha do preço e a chamada como texto. */
export function textoParaConferir(b: Pick<CreateVideoMontageRequest, 'title' | 'price_line' | 'cta'>): { titulo: string; texto: string } {
  return { titulo: b.title ?? '', texto: [b.price_line, b.cta].filter(Boolean).join(' · ') };
}

/**
 * Os vídeos da marca de hoje que contam no limite do dia (o que não deu não conta; o da peça do plano conta, PC12) e
 * quando o limite volta, no fuso da empresa (na transação de quem chama). `agora` é o relógio de quem chama (V34).
 */
export async function videosMontadosHoje(tx: Tx, tenantId: string, brandId: string, agora?: Date): Promise<{ used: number; resets_at: string }> {
  const ref = agora ? sql`${agora.toISOString()}::timestamptz` : sql`now()`;
  const r = await tx.execute<{ usados: number; volta: Date | string }>(sql`
    with fuso as (select coalesce((select timezone from liame.organization where id = ${tenantId}), 'America/Sao_Paulo') as tz),
    dia as (select (date_trunc('day', ${ref} at time zone fuso.tz) at time zone fuso.tz) as inicio from fuso)
    select (select count(*)::int from liame.video_montage v, dia
             where v.brand_id = ${brandId} and v.tenant_id = ${tenantId} and v.status <> 'nao_deu' and v.created_at >= dia.inicio) as usados,
           (select (date_trunc('day', ${ref} at time zone fuso.tz) + interval '1 day') at time zone fuso.tz from fuso) as volta`);
  const l = r.rows[0]!;
  return { used: Number(l.usados), resets_at: iso(l.volta) };
}

/** Os segundos com uma casa, como a pessoa lê ("1,5 s"). */
const segundos = (ms: number): string => `${(Math.round(ms / 100) / 10).toLocaleString('pt-BR')} s`;

/** O porquê da recusa da régua dos cortes no pedido de montagem, em palavras, e o campo (A6 · Z16; D-A6-152). */
export function recusaDosCortes(
  c: Extract<ConferenciaDosCortes, { ok: false }>,
  cortes: readonly VideoCut[],
  duracaoS: number,
): { detail: string; errors: { path: string; message: string }[] } {
  const n = c.corte === null ? 0 : c.corte + 1;
  const campo = (sufixo: string) => (c.corte === null ? 'cuts' : `cuts.${c.corte}.${sufixo}`);
  const um = (path: string, message: string) => ({ detail: message, errors: [{ path, message }] });
  switch (c.motivo) {
    case 'quantidade':
      return um('cuts', `O vídeo leva de ${LIMITES_DOS_CORTES.minimo} a ${LIMITES_DOS_CORTES.maximo} cortes.`);
    case 'video_fora':
      return um(campo('media_id'), `O corte ${n} não está num dos vídeos escolhidos.`);
    case 'tempo_fora':
      return um(campo('end_ms'), `O corte ${n} passa do fim do vídeo.`);
    case 'corte_curto':
      return um(campo('end_ms'), `O corte ${n} tem menos de ${segundos(LIMITES_DOS_CORTES.corteMinimoS * 1000)}.`);
    case 'corte_longo':
      return um(campo('end_ms'), `O corte ${n} tem mais de ${segundos(LIMITES_DOS_CORTES.corteMaximoS * 1000)}.`);
    case 'repetido':
      return um(campo('start_ms'), `O corte ${n} repete um pedaço de outro corte do mesmo vídeo.`);
    case 'total_fora': {
      const total = cortes.reduce((t, k) => t + Math.max(0, k.end_ms - k.start_ms), 0);
      const piso = duracaoS * TOTAL_DOS_CORTES.minimoDaDuracao * 1000;
      return um('cuts', `Os cortes somam ${segundos(total)}: o vídeo de ${duracaoS} s leva de ${segundos(piso)} a ${duracaoS} s de cortes.`);
    }
    case 'vazio':
      return um(campo('caption'), `Escreva a legenda do corte ${n}.`);
    case 'longo':
      return um(campo('caption'), `A legenda do corte ${n} passa de ${LIMITES_DOS_CORTES.legenda} letras.`);
    case 'emoji_ou_hashtag':
      return um(campo('caption'), `A legenda do corte ${n} tem emoji ou hashtag: tire para seguir.`);
    case 'dado_pessoal':
      return um(campo('caption'), `A legenda do corte ${n} tem um dado pessoal (telefone, e-mail ou documento): tire para seguir.`);
    case 'compliance': {
      const motivo = (tipo: string) =>
        tipo === 'preco_fora' ? 'o preço não é o de uma oferta em vigor em Minha marca' : tipo === 'regra_da_marca' ? 'a marca não diz isso (Minha marca)' : 'uma regra do Liame barra este texto';
      // O Compliance lê as legendas juntas: o trecho (sem acento e em minúsculas, como o Compliance compara) diz de qual
      // corte veio.
      const errors = c.achados.map((a) => {
        const i = cortes.findIndex((k) => normalizar(k.caption).includes(normalizar(a.trecho)));
        return { path: i >= 0 ? `cuts.${i}.caption` : 'cuts', message: `"${a.trecho}": ${motivo(a.tipo)}` };
      });
      return { detail: `O Compliance barrou: ${c.achados.map((a) => `"${a.trecho}" (${motivo(a.tipo)})`).join('; ')}.`, errors };
    }
  }
}

@Injectable()
export class VideoMontadoService {
  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
    private readonly gateway: AiGateway,
  ) {}

  private quem(auth: AuthContext): Quem {
    if (!auth.tenantId) throw new AppProblem(403, 'sem-empresa-ativa', 'Escolha uma empresa', 'Selecione uma empresa com acesso ativo.');
    return { tenantId: auth.tenantId, userId: auth.userId };
  }

  private async marca(quem: Quem, brandId: string): Promise<void> {
    const r = await currentTx().execute(sql`select 1 from liame.brand where id = ${brandId} and tenant_id = ${quem.tenantId} and archived_at is null`);
    if (!r.rows[0]) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
  }

  private ligada(quem: Quem, brandId: string): Promise<boolean> {
    return this.flags.isEnabled(FLAG_DO_VIDEO_MONTADO, this.flags.context({ tenantId: quem.tenantId, userId: quem.userId, brandId }));
  }

  private momentosLigados(quem: Quem, brandId: string): Promise<boolean> {
    return this.flags.isEnabled(FLAG_DOS_MELHORES_MOMENTOS, this.flags.context({ tenantId: quem.tenantId, userId: quem.userId, brandId }));
  }

  /** Os vídeos de hoje que contam no limite (o que não deu não conta) e quando o limite volta, no fuso da empresa. */
  private hoje(quem: Quem, brandId: string): Promise<{ used: number; resets_at: string }> {
    return videosMontadosHoje(currentTx(), quem.tenantId, brandId);
  }

  /** Quantos estão na frente de cada pedido da fila, de todas as marcas (a fila é uma só no serviço de montagem). */
  private async naFrente(linhas: Linha[]): Promise<Map<string, number>> {
    const naFila = linhas.filter((l) => l.status === 'na_fila');
    if (!naFila.length || !this.database) return new Map();
    return contarNaFrente(this.database, naFila.map((l) => ({ id: l.id, chave: l.chave_da_fila })));
  }

  private resposta(l: Linha, frente: Map<string, number>): VideoMontageResponse {
    return {
      id: l.id,
      brand_id: l.brand_id,
      template: l.template,
      format: l.format,
      duration_s: l.duration_s,
      media_ids: l.media_ids,
      title: l.title,
      price_line: l.price_line,
      cta: l.cta,
      cuts: l.cuts ?? null,
      with_logo: l.with_logo,
      sound: l.sound,
      status: l.status,
      progress: l.progress,
      error: l.error,
      queue_ahead: l.status === 'na_fila' ? (frente.get(l.id) ?? 0) : null,
      photo_id: l.photo_id,
      created_at: iso(l.created_at),
      started_at: l.started_at ? iso(l.started_at) : null,
      finished_at: l.finished_at ? iso(l.finished_at) : null,
    };
  }

  /** Os pedidos mais recentes da marca, o limite do dia, se há logo em Minha marca e as cores da marca para a prévia. */
  async lista(auth: AuthContext, brandId: string): Promise<VideoMontageListResponse> {
    const quem = this.quem(auth);
    await this.marca(quem, brandId);
    const tx = currentTx();
    const linhas = (await tx.execute<Linha>(sql`select ${COLUNAS} from liame.video_montage where brand_id = ${brandId} order by created_at desc, id desc limit 20`)).rows;
    const frente = await this.naFrente(linhas);
    const logo = await tx.execute(sql`select 1 from liame.brand where id = ${brandId} and logo_id is not null`);
    const hoje = await this.hoje(quem, brandId);
    const enabled = await this.ligada(quem, brandId);
    return {
      enabled,
      moments_enabled: enabled && (await this.momentosLigados(quem, brandId)),
      today: { used: hoje.used, limit: VIDEO_MONTAGE_LIMITS.perDay, resets_at: hoje.resets_at },
      has_logo: Boolean(logo.rows[0]),
      // As cores da marca para a prévia: a mesma leitura que o serviço de montagem faz na hora de montar.
      colors: enabled ? await coresDoVideoDaMarca(this.flags, { tenantId: quem.tenantId, brandId, userId: quem.userId }) : null,
      items: linhas.map((l) => this.resposta(l, frente)),
    };
  }

  /** Um pedido da empresa. */
  async obter(auth: AuthContext, id: string): Promise<VideoMontageResponse> {
    const quem = this.quem(auth);
    const l = (await currentTx().execute<Linha>(sql`select ${COLUNAS} from liame.video_montage where id = ${id} and tenant_id = ${quem.tenantId}`)).rows[0];
    if (!l) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Este vídeo não está aqui.');
    return this.resposta(l, await this.naFrente([l]));
  }

  /** Confere o pedido e o põe na fila. */
  async criar(auth: AuthContext, body: CreateVideoMontageRequest): Promise<VideoMontageResponse> {
    const tx = currentTx();
    const quem = this.quem(auth);
    await this.marca(quem, body.brand_id);
    if (!(await this.ligada(quem, body.brand_id))) throw conflito('funcao-desligada', 'Função desligada', 'O vídeo montado não está ligado para esta empresa.');
    const momentos = body.template === 'momentos';
    if (momentos && !(await this.momentosLigados(quem, body.brand_id))) {
      throw conflito('funcao-desligada', 'Função desligada', '"Os melhores momentos" não estão ligados para esta empresa.');
    }

    // O modelo: quantas fotos ou vídeos, se aceita vídeo, a linha do preço, as durações, os textos e os cortes.
    const regra = VIDEO_TEMPLATE_RULES[body.template];
    const ids = [...new Set(body.media_ids)];
    if (ids.length !== body.media_ids.length) throw recusa('midia-repetida', 'Foto repetida', 'Cada foto entra uma vez só no vídeo.', 'media_ids');
    if (ids.length < regra.min || ids.length > regra.max) {
      const coisa = regra.onlyVideo ? 'vídeos' : 'fotos';
      const quantas = regra.min === regra.max ? `${regra.min} foto${regra.video ? ' ou vídeo' : ''}` : `de ${regra.min} a ${regra.max} ${coisa}`;
      throw recusa('midias-do-modelo', 'Quantidade de fotos', `Este modelo leva ${quantas}.`, 'media_ids');
    }
    if (body.price_line && !regra.price) throw recusa('preco-no-modelo', 'Sem linha do preço', 'Este modelo não leva a linha do preço.', 'price_line');
    if (!regra.durations.includes(body.duration_s)) {
      throw recusa('duracao-do-modelo', 'Duração', `Este modelo dura ${regra.durations.slice(0, -1).join(', ')} ou ${regra.durations.at(-1)} segundos.`, 'duration_s');
    }
    if (regra.texts) {
      if (!body.title) throw recusa('falta-o-titulo', 'Falta o título', 'Escreva o título do vídeo.', 'title');
      if (!body.cta) throw recusa('falta-a-chamada', 'Falta a chamada', 'Escreva a chamada do vídeo.', 'cta');
    } else if (body.title || body.cta) {
      throw recusa('texto-no-modelo', 'Sem título nem chamada', 'Este modelo leva a legenda de cada corte, sem título nem chamada.', body.title ? 'title' : 'cta');
    }
    if (momentos && !body.cuts) throw recusa('faltam-os-cortes', 'Faltam os cortes', 'Peça os cortes ao Social media, ou escolha os cortes, antes de montar.', 'cuts');
    if (!momentos && body.cuts) throw recusa('cortes-no-modelo', 'Sem cortes', 'Só "Os melhores momentos" levam cortes.', 'cuts');

    // As fotos e o vídeo de Fotos: prontos, da marca; o vídeo montado não entra de novo.
    const midias = (
      await tx.execute<{ id: string; kind: string | null; montage_id: string | null; duration_ms: number | null; has_audio: boolean | null }>(sql`
        select id, kind, montage_id, duration_ms, has_audio from liame.brand_photo
         where id in ${ids} and tenant_id = ${quem.tenantId} and brand_id = ${body.brand_id} and status = 'pronta' and edited_at is null and removed_at is null`)
    ).rows;
    if (midias.length !== ids.length) throw recusa('midia-fora-das-fotos', 'Foto não encontrada', 'Escolha fotos ou vídeos prontos de Fotos desta marca.', 'media_ids');
    if (midias.some((m) => m.montage_id)) throw recusa('midia-montada', 'Vídeo montado', 'Um vídeo montado pelo Liame não entra de novo numa montagem.', 'media_ids');
    const video = midias.find((m) => m.kind === 'video');
    if (video && !regra.video) throw recusa('video-no-modelo', 'Só fotos', 'Este modelo leva só fotos. Para usar um vídeo, escolha "Novidade da casa".', 'media_ids');
    if (regra.onlyVideo && midias.some((m) => m.kind !== 'video')) throw recusa('so-videos', 'Só vídeos', 'Este modelo leva só vídeos de Fotos.', 'media_ids');
    if (body.sound === 'original' && !video) throw recusa('som-sem-video', 'Sem vídeo', 'O som original só vale quando o vídeo da loja entra no modelo.', 'sound');
    // O vídeo da loja toca uma vez, do começo: ele precisa ter pelo menos a duração escolhida (parte 3). Nos "Melhores
    // momentos", a régua dos cortes confere cada corte dentro do vídeo dele.
    if (!momentos && video && (video.duration_ms ?? 0) < body.duration_s * 1000) {
      const tem = Math.floor((video.duration_ms ?? 0) / 1000);
      throw recusa('video-curto', 'Vídeo curto', `O vídeo tem ${tem} s: escolha uma duração de até ${tem} s, ou outro vídeo.`, 'duration_s');
    }
    // O som original: nos "Melhores momentos", o de cada corte; recusado só quando nenhum dos vídeos tem som.
    if (body.sound === 'original' && midias.filter((m) => m.kind === 'video').every((m) => m.has_audio === false)) {
      throw recusa('video-sem-som', 'Vídeo sem som', momentos ? 'Nenhum destes vídeos tem som: escolha "Sem música".' : 'Este vídeo não tem som: escolha "Sem música".', 'sound');
    }

    // A logo de Minha marca.
    if (body.with_logo) {
      const logo = await tx.execute(sql`select 1 from liame.brand where id = ${body.brand_id} and logo_id is not null`);
      if (!logo.rows[0]) throw recusa('sem-logo', 'Falta a logo', 'Envie a logo do restaurante em Minha marca para usar a opção da logo.', 'with_logo');
    }

    // O limite do dia.
    const hoje = await this.hoje(quem, body.brand_id);
    if (hoje.used >= VIDEO_MONTAGE_LIMITS.perDay) {
      throw conflito('limite-do-dia', 'Limite do dia', `A marca já montou ${VIDEO_MONTAGE_LIMITS.perDay} vídeos hoje: o limite volta à meia-noite.`);
    }

    // Os textos pelo Compliance, como nas peças: o preço só o de uma oferta em vigor; as regras do Liame; o que a marca
    // não diz. O tamanho é da Meta (das peças de anúncio) e não vale aqui.
    const fuso = (await tx.execute<{ timezone: string | null }>(sql`select timezone from liame.organization where id = ${quem.tenantId}`)).rows[0]?.timezone ?? 'America/Sao_Paulo';
    const marca = await marcaDoCriativo(body.brand_id, fuso, new Date());
    const ofertas = marca?.conteudo.offers.items ?? [];
    const daMarca = { fatos: marca?.fatos ?? '', proibidas: marca?.proibidas ?? [], concorrentes: marca?.concorrentes ?? [] };

    // Os cortes dos "Melhores momentos" pela régua dos cortes (D-A6-152), a mesma da proposta do Social media, com o autor
    // `pessoa` (a pessoa pode ter mudado as legendas): cada corte num dos vídeos escolhidos e dentro dele, o tamanho, sem
    // pedaço repetido, o total perto da duração e as legendas pelo Compliance. O que fica gravado é o conferido.
    let cortes: VideoCut[] | null = null;
    if (momentos && body.cuts) {
      const posicao = new Map(ids.map((id, i) => [id, i]));
      const fora = body.cuts.findIndex((c) => !posicao.has(c.media_id));
      if (fora >= 0) throw recusa('corte-fora-dos-videos', 'Corte fora dos vídeos', `O corte ${fora + 1} não está num dos vídeos escolhidos.`, `cuts.${fora}.media_id`);
      const duracao = new Map(midias.map((m) => [m.id, m.duration_ms ?? 0]));
      const c = conferirCortes(
        body.cuts.map((k) => ({ video: posicao.get(k.media_id)!, inicioMs: k.start_ms, fimMs: k.end_ms, legenda: k.caption })),
        { duracaoS: body.duration_s, ofertas, videos: ids.map((id) => ({ duracaoMs: duracao.get(id) ?? 0 })) },
        daMarca,
        'pessoa',
      );
      if (!c.ok) {
        const r = recusaDosCortes(c, body.cuts, body.duration_s);
        throw recusa(c.motivo === 'compliance' ? 'texto-barrado' : 'cortes-fora-da-regua', c.motivo === 'compliance' ? 'O Compliance barrou a legenda' : 'Os cortes', r.detail, undefined, r.errors);
      }
      cortes = c.cortes.map((k) => ({ media_id: ids[k.video]!, start_ms: k.inicioMs, end_ms: k.fimMs, caption: k.legenda }));
    }

    const base = baseDoPedido({ oferta: ofertas.join('; '), instrucao: null }, daMarca);
    const conferencia = momentos ? null : conferirPeca(textoParaConferir(body), base, 'pessoa');
    const barrados = (conferencia?.itens ?? []).filter((i) => i.item !== 'tamanho' && i.situacao === 'barrou').flatMap((i) => i.achados);
    if (barrados.length) {
      const motivo = (tipo: string) =>
        tipo === 'preco_fora' ? 'o preço não é o de uma oferta em vigor em Minha marca' : tipo === 'regra_da_marca' ? 'a marca não diz isso (Minha marca)' : 'uma regra do Liame barra este texto';
      throw recusa(
        'texto-barrado',
        'O Compliance barrou o texto',
        `O Compliance barrou: ${barrados.map((a) => `"${a.trecho}" (${motivo(a.tipo)})`).join('; ')}.`,
        undefined,
        // O texto do Compliance junta a linha do preço e a chamada: o trecho diz de qual das duas veio.
        barrados.map((a) => ({
          path: a.campo === 'titulo' ? 'title' : body.price_line && body.price_line.toLowerCase().includes(a.trecho.toLowerCase()) ? 'price_line' : 'cta',
          message: `"${a.trecho}": ${motivo(a.tipo)}`,
        })),
      );
    }

    const id = uuidv7();
    await tx.execute(sql`
      insert into liame.video_montage (id, tenant_id, brand_id, template, format, duration_s, media_ids, title, price_line, cta, cuts, with_logo, sound, requested_by)
      values (${id}, ${quem.tenantId}, ${body.brand_id}, ${body.template}, ${body.format}, ${body.duration_s}, ${`{${ids.join(',')}}`}::uuid[],
              ${momentos ? VIDEO_MOMENTS_TITLE : body.title}, ${body.price_line ?? null}, ${momentos ? '' : body.cta},
              ${cortes ? JSON.stringify(cortes) : null}::jsonb, ${body.with_logo}, ${body.sound}, ${quem.userId})`);
    auditDetail({
      resourceId: id,
      before: null,
      after: { brand_id: body.brand_id, template: body.template, format: body.format, duration_s: body.duration_s, media: ids.length, ...(cortes ? { cuts: cortes.length } : {}) },
    });
    return this.obter(auth, id);
  }

  /**
   * Os textos do vídeo pelo Social media (parte 3b; D-A6-135): a leitura numa transação curta (a marca, a função, as
   * fotos escolhidas, o funcionário e Minha marca); a IA sem transação aberta (a rota espera o modelo por segundos); a
   * proposta conferida pelo Compliance antes de voltar. Sem a IA, `sem_ia` com o motivo, e a pessoa escreve os textos;
   * a proposta barrada conta em Sua equipe, sem o texto.
   */
  async textos(auth: AuthContext, body: VideoTextsRequest): Promise<VideoTextsResponse> {
    const quem = this.quem(auth);
    if (!this.database) throw new AppProblem(503, 'sem-banco', 'Indisponível', 'Tente de novo em instantes.');
    // Os "Melhores momentos" não levam título nem chamada: os cortes e as legendas vêm do pedido dos cortes (A6 · Z16).
    if (!VIDEO_TEMPLATE_RULES[body.template].texts) {
      throw recusa('texto-no-modelo', 'Sem título nem chamada', 'Este modelo leva a legenda de cada corte: peça os cortes ao Social media.', 'template');
    }
    const database = this.database;
    const ids = [...new Set(body.media_ids)];
    const lido = await naTransacaoDaEmpresa(database, quem, async () => {
      const tx = currentTx();
      await this.marca(quem, body.brand_id);
      if (!(await this.ligada(quem, body.brand_id))) throw conflito('funcao-desligada', 'Função desligada', 'O vídeo montado não está ligado para esta empresa.');
      const midias = (
        await tx.execute<{ id: string; kind: string; product: string | null; description: string }>(sql`
          select id, kind, product, description from liame.brand_photo
           where id in ${ids} and tenant_id = ${quem.tenantId} and brand_id = ${body.brand_id} and status = 'pronta' and edited_at is null
             and removed_at is null and montage_id is null`)
      ).rows;
      if (midias.length !== ids.length) throw recusa('midia-fora-das-fotos', 'Foto não encontrada', 'Escolha fotos ou vídeos prontos de Fotos desta marca.', 'media_ids');
      const porId = new Map(midias.map((m) => [m.id, m]));
      const ativo = await funcionarioAtivo(tx, { tenantId: quem.tenantId, brandId: body.brand_id, agentKey: SOCIAL.key, ativoPorPadrao: SOCIAL.ativoPorPadrao });
      const fuso = (await tx.execute<{ timezone: string | null }>(sql`select timezone from liame.organization where id = ${quem.tenantId}`)).rows[0]?.timezone ?? 'America/Sao_Paulo';
      const nome = (await tx.execute<{ name: string }>(sql`select name from liame.brand where id = ${body.brand_id}`)).rows[0]!.name;
      return {
        ativo,
        nome,
        marca: await marcaDoCriativo(body.brand_id, fuso, new Date()),
        midias: ids.map((id): MidiaParaOVideo => {
          const m = porId.get(id)!;
          return { produto: m.product, descricao: m.description || null, video: m.kind === 'video' };
        }),
      };
    });

    const semIa = (reason: NonNullable<VideoTextsResponse['reason']>, extra: { voltaEm?: Date; usageId?: string } = {}): VideoTextsResponse => ({
      origin: 'sem_ia',
      reason,
      texts: null,
      offer: null,
      retry_at: extra.voltaEm ? extra.voltaEm.toISOString() : null,
      usage_id: extra.usageId ?? null,
    });
    if (!lido.ativo) return semIa('funcionario_desligado');
    if (!(await this.gateway.ligada({ tenantId: quem.tenantId, userId: quem.userId, brandId: body.brand_id }))) return semIa('ia_desligada');

    const marca = lido.marca;
    const pedido = {
      marca: lido.nome,
      dossie: marca?.dossie ?? `Marca "${lido.nome}": Minha marca ainda não foi preenchida.`,
      modelo: body.template,
      ofertas: marca?.conteudo.offers.items ?? [],
      midias: lido.midias,
    };
    let r: Awaited<ReturnType<AiGateway['structured']>>;
    try {
      r = await this.gateway.structured({
        tenantId: quem.tenantId,
        brandId: body.brand_id,
        userId: quem.userId,
        workflow: WORKFLOW_DO_SOCIAL_VIDEO,
        task: TAREFA_SOCIAL_VIDEO,
        promptVersion: `${PROMPT_SOCIAL_VIDEO.key}@${PROMPT_SOCIAL_VIDEO.version}`,
        instructions: PROMPT_SOCIAL_VIDEO.content,
        context: contextoDosTextosDoVideo(pedido),
        messages: [{ role: 'user', content: mensagemDosTextosDoVideo(pedido) }],
        schema: RespostaDosTextosDoVideo,
      });
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      return semIa(err.code === 'desligada' ? 'ia_desligada' : err.code, { voltaEm: err.detalhe.voltaEm });
    }

    const recusar = async (kind: string, rules: string[], reason: 'formato' | 'barrado'): Promise<VideoTextsResponse> => {
      await registrarRecusa(database, {
        tenantId: quem.tenantId,
        brandId: body.brand_id,
        userId: quem.userId,
        usageId: r.usageId,
        member: SOCIAL.key,
        workflow: WORKFLOW_DO_SOCIAL_VIDEO,
        kind,
        rules,
        rulesVersion: kind === 'compliance' ? REGRAS_DE_TEXTO_VERSAO : null,
      });
      return semIa(reason, { usageId: r.usageId });
    };
    const resposta = RespostaDosTextosDoVideo.safeParse(r.object);
    if (!resposta.success) return recusar('formato', [], 'formato');
    const c = textosDaResposta(resposta.data, pedido, { fatos: marca?.fatos ?? '', proibidas: marca?.proibidas ?? [], concorrentes: marca?.concorrentes ?? [] });
    if (!c.ok) {
      const doCompliance = c.motivo === 'compliance' || c.motivo === 'dado_pessoal';
      return recusar(doCompliance ? 'compliance' : c.motivo, c.motivo === 'dado_pessoal' ? ['dado_pessoal'] : c.achados.map((a) => a.tipo), 'barrado');
    }
    return {
      origin: 'ia',
      reason: null,
      texts: { title: c.textos.title, price_line: c.textos.price_line, cta: c.textos.cta },
      offer: c.textos.offer,
      retry_at: null,
      usage_id: r.usageId,
    };
  }
}
