import type { AiKeyProvider, MediaCreateProvider, MediaCreateSize } from '@liame/contracts';
import { classificarFalha, type FalhaDaChave } from '../chave-da-empresa.js';
import type { Esforco } from '../modelos.js';

// A ligação com os geradores de imagem e de vídeo pela chave de IA da empresa (A7, W15d; `docs/base-conhecimento.md`
// §10.3, as páginas oficiais relidas em 11/12/2026). Pelo `fetch` do Node, sem SDK (a regra das dependências): o Google
// pela Interactions API (`POST /v1beta/interactions`, a imagem e o vídeo) e a OpenAI pelo `POST /v1/images/generations`
// (só a imagem: a API do Sora acabou em 24/09/2026). Em todo pedido:
// - a chave vai só no cabeçalho (`x-goog-api-key` no Google, `Authorization: Bearer` na OpenAI), nunca no endereço, no log,
//   na auditoria nem no erro; `redirect: 'error'` (a chave não segue para outro endereço) e o prazo da rota;
// - no Google, `store: false`: sem ele, o Google guarda a interação por 55 dias no nível pago. O vídeo volta DENTRO da
//   resposta (até 4 MB pela página): a entrega por endereço pede `store: true` e fica de fora [NC: a rodada paga confere
//   que 8 s em 720p cabem];
// - a resposta é lida pelo formato da página: a mídia em base64, o uso (os tokens) e a falha classificada pelo provedor
//   (`classificarFalha`, a mesma da conferência da chave). O bloqueio de conteúdo (a moderação da OpenAI, os códigos de
//   segurança do Google) é definitivo: o mesmo pedido seria barrado de novo;
// - o custo sai do uso que o provedor devolve, pela tarifa do modelo na `ai_model_price` (a migration 0202, lida pelo
//   `GeradorDeMidia`); sem o uso, a estimativa (marcada). Nenhuma tarifa nem id de modelo aqui (A3-1).
// Funções puras, com o `fetch` injetado: os testes simulam o provedor e nada chama ninguém de verdade.

export type Buscar = typeof fetch;

export const ENDERECO_DO_GERADOR = {
  google: 'https://generativelanguage.googleapis.com/v1beta/interactions',
  openai: 'https://api.openai.com/v1/images/generations',
} as const;

/** A revisão da Interactions API que os exemplos do Google mandam (`Api-Revision`, lido em 11/12/2026). */
export const REVISAO_DA_API_DO_GOOGLE = '2026-05-20';

/** A mídia que volta: a imagem até 20 MB e o vídeo até 50 MB (decodificados); acima disso, a resposta é recusada. */
export const MIDIA_MAX_BYTES = { imagem: 20 * 1024 * 1024, video: 50 * 1024 * 1024 } as const;

/**
 * A tarifa de um gerador, em micro-dólares por milhão de tokens: `entrada` (o texto do pedido), `texto` (o texto e o
 * raciocínio que saem; o Google cobra o raciocínio "por padrão" e não deixa desligar no Nano Banana 3) e `midia` (a imagem
 * ou o vídeo que sai). Vem da `ai_model_price` (`input`, `output` e `media_output`, a migration 0202, com as páginas
 * relidas em 11/12/2026), nunca do código: o modelo vem da rota, e o preço, da tabela versionada (A3-1).
 */
export type TarifaDoGerador = { entrada: bigint; texto: bigint; midia: bigint };

/** Os tokens de saída de uma imagem do Nano Banana 3, por tamanho (a página: 1K = 1.120, 2K = 1.680). */
export const TOKENS_DA_IMAGEM_DO_GOOGLE: Readonly<Record<MediaCreateSize, number>> = { '1K': 1120, '2K': 1680 };
/** Os tokens de saída de um segundo de vídeo do Gemini Omni 1.2 Flash em 720p (a página: 5.792). */
export const TOKENS_POR_SEGUNDO_DO_VIDEO = 5792;
/**
 * O raciocínio que a estimativa reserva antes de criar [NC]: a página não diz quanto o gerador pensa numa imagem ou num
 * vídeo. A rodada paga mede (o `total_thought_tokens` de cada caso) e este número passa a ser o medido.
 */
export const RACIOCINIO_ESTIMADO = 2000;
/** O texto do pedido ao gerador, na estimativa: até 1.500 letras, perto de 4 letras por token. */
export const ENTRADA_ESTIMADA = 400;

export type FormatoDaCriacao = 'foto' | 'story' | 'reels';

export type PedidoAoGerador =
  | { tipo: 'imagem'; provider: 'google' | 'openai'; model: string; prompt: string; formato: 'foto' | 'story'; tamanho: MediaCreateSize; esforco: Esforco | null; prazoMs: number }
  | { tipo: 'video'; provider: 'google'; model: string; prompt: string; segundos: number; prazoMs: number };

/** O uso que o gerador devolve (ou o estimado, `doProvedor` falso), em tokens. */
export type UsoDoGerador = { entrada: number; midia: number; texto: number; raciocinio: number; doProvedor: boolean };

/** A falha: a do provedor classificada (D-A7-114), o bloqueio de conteúdo ou a resposta fora do formato. */
export type FalhaDaGeracao = { tipo: FalhaDaChave['tipo'] | 'bloqueada' | 'resposta'; codigo: string };

export type ResultadoDoGerador =
  | { ok: true; bytes: Buffer; mime: 'image/jpeg' | 'image/png' | 'image/webp' | 'video/mp4'; uso: UsoDoGerador; latenciaMs: number }
  | { ok: false; falha: FalhaDaGeracao; uso: UsoDoGerador | null; latenciaMs: number };

/**
 * A proporção de cada formato: o feed em 1:1 (a lista de proporções do Nano Banana 3 traz o 1:1; o 4:5 não aparece na
 * página) e o Story e o Reels em 9:16 (a página não lista o 9:16 do Nano Banana 3 por inteiro [NC]: a rodada paga confere).
 */
export const PROPORCAO_DO_FORMATO: Readonly<Record<FormatoDaCriacao, '1:1' | '9:16'>> = { foto: '1:1', story: '9:16', reels: '9:16' };

/**
 * O tamanho da imagem na OpenAI: múltiplos de 16, entre 655.360 e 8.294.400 pixels (a página, 11/12/2026). O Story de 1K
 * em 576 × 1024 fica abaixo do mínimo: 720 × 1280.
 */
export const TAMANHO_NA_OPENAI: Readonly<Record<'foto' | 'story', Readonly<Record<MediaCreateSize, string>>>> = {
  foto: { '1K': '1024x1024', '2K': '2048x2048' },
  story: { '1K': '720x1280', '2K': '1152x2048' },
};

/** O esforço da rota vira o raciocínio do Nano Banana 3 (`minimal`, `medium`, `high`) e a qualidade da OpenAI. */
export function raciocinioDoGoogle(esforco: Esforco | null): 'minimal' | 'medium' | 'high' | null {
  if (!esforco) return null;
  if (esforco === 'low') return 'minimal';
  return esforco === 'medium' ? 'medium' : 'high';
}

/**
 * Os códigos de bloqueio de conteúdo do Google (a página de geração de imagem, 11/12/2026; onde eles aparecem na resposta
 * a página não diz [NC]: o Liame procura nos erros e no motivo de parada dos passos) e o da moderação da OpenAI.
 */
export const BLOQUEIOS: ReadonlySet<string> = new Set([
  'image_safety',
  'image_prohibited_content',
  'image_recitation',
  'image_other',
  'no_image',
  'safety',
  'prohibited_content',
  'content_blocked',
  'moderation_blocked',
]);

/** O HTTP de cada código de erro do Google (a tabela da página), para classificar a falha que volta com 200 e `failed`. */
const STATUS_DO_CODIGO: Readonly<Record<string, number>> = {
  invalid_request: 400,
  failed_precondition: 400,
  parameter_unknown: 400,
  authentication: 401,
  payment_required: 402,
  permission_denied: 403,
  not_found: 404,
  model_not_found: 404,
  rate_limit_exceeded: 429,
  quota_exceeded: 429,
  too_many_requests: 429,
  api_error: 500,
  service_unavailable: 503,
  deadline_exceeded: 504,
};

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const inteiro = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
const codigoCurto = (v: unknown): string | null => (typeof v === 'string' && /^[a-z0-9_]{1,60}$/i.test(v) ? v.toLowerCase() : null);

/** O corpo da requisição ao Google (a imagem ou o vídeo), pelo formato da página. */
export function corpoDoGoogle(p: PedidoAoGerador): Record<string, unknown> {
  const base = { model: p.model, input: [{ type: 'text', text: p.prompt }], store: false };
  if (p.tipo === 'video') {
    return { ...base, response_format: { type: 'video', aspect_ratio: PROPORCAO_DO_FORMATO.reels, resolution: '720p', duration: `${p.segundos}s` } };
  }
  const raciocinio = raciocinioDoGoogle(p.esforco);
  return {
    ...base,
    response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: PROPORCAO_DO_FORMATO[p.formato], image_size: p.tamanho },
    ...(raciocinio ? { generation_config: { thinking_level: raciocinio } } : {}),
  };
}

/** O corpo da requisição à OpenAI (só a imagem). */
export function corpoDaOpenAi(p: Extract<PedidoAoGerador, { tipo: 'imagem' }>): Record<string, unknown> {
  const qualidade = p.esforco === 'xhigh' || p.esforco === 'max' ? p.esforco : (p.esforco ?? 'medium');
  return { model: p.model, prompt: p.prompt, n: 1, size: TAMANHO_NA_OPENAI[p.formato][p.tamanho], quality: qualidade, output_format: 'jpeg', output_compression: 90, moderation: 'auto' };
}

/** A falha pelo HTTP e pelo corpo, com o bloqueio de conteúdo à parte. */
function falhaDoCorpo(provider: 'google' | 'openai', status: number, corpo: string): FalhaDaGeracao {
  let j: Record<string, unknown> | null = null;
  try {
    j = objeto(JSON.parse(corpo));
  } catch {
    j = null;
  }
  const erro = objeto(j?.error);
  const codigo = codigoCurto(erro?.code);
  if (codigo && BLOQUEIOS.has(codigo)) return { tipo: 'bloqueada', codigo };
  return classificarFalha(provider as AiKeyProvider, status, corpo);
}

/** Lê a resposta do Google (`status`, `steps`, `errors` e `usage`, pela página de 11/12/2026). */
export function lerRespostaDoGoogle(tipo: 'imagem' | 'video', j: unknown): { ok: true; bytes: Buffer; mime: string; uso: UsoDoGerador } | { ok: false; falha: FalhaDaGeracao; uso: UsoDoGerador | null } {
  const r = objeto(j);
  const uso = usoDoGoogle(objeto(r?.usage));
  const erros = lista(r?.errors).map((e) => codigoCurto(objeto(e)?.code)).filter((c): c is string => c !== null);
  const paradas = lista(r?.steps).map((s) => codigoCurto(objeto(s)?.finish_reason)).filter((c): c is string => c !== null);
  const bloqueio = [...erros, ...paradas].find((c) => BLOQUEIOS.has(c));
  if (bloqueio) return { ok: false, falha: { tipo: 'bloqueada', codigo: bloqueio }, uso };
  if (r?.status !== 'completed') {
    const codigo = erros[0];
    if (r?.status === 'failed' && codigo) {
      const f = classificarFalha('google', STATUS_DO_CODIGO[codigo] ?? 400, JSON.stringify({ error: { code: codigo } }));
      return { ok: false, falha: { tipo: f.tipo, codigo }, uso };
    }
    return { ok: false, falha: { tipo: 'resposta', codigo: `situacao_${codigoCurto(r?.status) ?? 'desconhecida'}` }, uso };
  }
  for (const passo of lista(r?.steps)) {
    const s = objeto(passo);
    if (s?.type !== 'model_output') continue;
    for (const parte of lista(s.content)) {
      const c = objeto(parte);
      if (c?.type !== (tipo === 'imagem' ? 'image' : 'video') || typeof c.data !== 'string') continue;
      const bytes = Buffer.from(c.data, 'base64');
      const mime = typeof c.mime_type === 'string' ? c.mime_type : '';
      if (!bytes.length) continue;
      if (bytes.length > MIDIA_MAX_BYTES[tipo]) return { ok: false, falha: { tipo: 'resposta', codigo: 'midia_grande' }, uso };
      return { ok: true, bytes, mime, uso: uso ?? semUso() };
    }
  }
  return { ok: false, falha: { tipo: 'bloqueada', codigo: 'sem_midia' }, uso };
}

function semUso(): UsoDoGerador {
  return { entrada: 0, midia: 0, texto: 0, raciocinio: 0, doProvedor: false };
}

/** O uso do Google: a entrada, a saída por modalidade (a imagem ou o vídeo à parte do texto) e o raciocínio. */
export function usoDoGoogle(u: Record<string, unknown> | null): UsoDoGerador | null {
  if (!u) return null;
  let midia = 0;
  let texto = 0;
  const porModalidade = lista(u.output_tokens_by_modality);
  for (const m of porModalidade) {
    const o = objeto(m);
    const n = inteiro(o?.tokens);
    if (o?.modality === 'image' || o?.modality === 'video') midia += n;
    else texto += n;
  }
  // Sem a divisão por modalidade, a saída inteira conta como mídia (a tarifa mais alta das duas).
  if (!porModalidade.length) midia = inteiro(u.total_output_tokens);
  return { entrada: inteiro(u.total_input_tokens), midia, texto, raciocinio: inteiro(u.total_thought_tokens), doProvedor: true };
}

/** Lê a resposta da OpenAI (`data[0].b64_json` e `usage`). */
export function lerRespostaDaOpenAi(j: unknown): { ok: true; bytes: Buffer; mime: string; uso: UsoDoGerador } | { ok: false; falha: FalhaDaGeracao; uso: UsoDoGerador | null } {
  const r = objeto(j);
  const u = objeto(r?.usage);
  const uso: UsoDoGerador | null = u
    ? { entrada: inteiro(objeto(u.input_tokens_details)?.text_tokens) || inteiro(u.input_tokens), midia: inteiro(u.output_tokens), texto: 0, raciocinio: 0, doProvedor: true }
    : null;
  const b64 = objeto(lista(r?.data)[0])?.b64_json;
  if (typeof b64 !== 'string' || !b64) return { ok: false, falha: { tipo: 'resposta', codigo: 'sem_midia' }, uso };
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length > MIDIA_MAX_BYTES.imagem) return { ok: false, falha: { tipo: 'resposta', codigo: 'midia_grande' }, uso };
  return { ok: true, bytes, mime: 'image/jpeg', uso: uso ?? semUso() };
}

/** O tipo da mídia pelos primeiros bytes (nunca pelo que a resposta diz): JPEG, PNG, WebP ou MP4. */
export function tipoPelosBytes(b: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | 'video/mp4' | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (b.length >= 12 && b.subarray(4, 8).toString('latin1') === 'ftyp') return 'video/mp4';
  return null;
}

/**
 * Pede a mídia ao gerador. Nunca lança pelo provedor: a falha volta classificada (a rede e o prazo, `fora_do_ar`). A chave
 * só no cabeçalho; nada do corpo de erro do provedor sai daqui além do código conhecido.
 */
export async function pedirAoGerador(buscar: Buscar, chave: string, p: PedidoAoGerador, relogio: () => number = Date.now): Promise<ResultadoDoGerador> {
  const inicio = relogio();
  const latencia = () => Math.max(0, relogio() - inicio);
  const google = p.provider === 'google';
  if (p.tipo === 'video' && !google) return { ok: false, falha: { tipo: 'pedido', codigo: 'sem_video_na_openai' }, uso: null, latenciaMs: 0 };
  const corpo = google ? corpoDoGoogle(p) : corpoDaOpenAi(p as Extract<PedidoAoGerador, { tipo: 'imagem' }>);
  const cabecalhos: Record<string, string> = google
    ? { 'content-type': 'application/json', 'x-goog-api-key': chave, 'Api-Revision': REVISAO_DA_API_DO_GOOGLE }
    : { 'content-type': 'application/json', authorization: `Bearer ${chave}` };
  let resposta: Response;
  try {
    resposta = await buscar(google ? ENDERECO_DO_GERADOR.google : ENDERECO_DO_GERADOR.openai, {
      method: 'POST',
      headers: cabecalhos,
      body: JSON.stringify(corpo),
      redirect: 'error',
      signal: AbortSignal.timeout(p.prazoMs),
    });
  } catch (err) {
    const tempo = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return { ok: false, falha: { tipo: 'fora_do_ar', codigo: tempo ? 'tempo_esgotado' : 'rede' }, uso: null, latenciaMs: latencia() };
  }
  let texto: string;
  try {
    texto = await resposta.text();
  } catch {
    return { ok: false, falha: { tipo: 'fora_do_ar', codigo: 'resposta_cortada' }, uso: null, latenciaMs: latencia() };
  }
  if (!resposta.ok) return { ok: false, falha: falhaDoCorpo(p.provider, resposta.status, texto), uso: null, latenciaMs: latencia() };
  let j: unknown;
  try {
    j = JSON.parse(texto);
  } catch {
    return { ok: false, falha: { tipo: 'resposta', codigo: 'resposta_invalida' }, uso: null, latenciaMs: latencia() };
  }
  const lida = google ? lerRespostaDoGoogle(p.tipo, j) : lerRespostaDaOpenAi(j);
  if (!lida.ok) return { ok: false, falha: lida.falha, uso: lida.uso, latenciaMs: latencia() };
  const mime = tipoPelosBytes(lida.bytes);
  const esperado = p.tipo === 'video' ? mime === 'video/mp4' : mime !== null && mime !== 'video/mp4';
  if (!mime || !esperado) return { ok: false, falha: { tipo: 'resposta', codigo: 'midia_ilegivel' }, uso: lida.uso, latenciaMs: latencia() };
  return { ok: true, bytes: lida.bytes, mime, uso: lida.uso, latenciaMs: latencia() };
}

/** O que a estimativa precisa saber da criação: o tipo, o provedor e o tamanho ou a duração (o modelo vem da rota). */
export type AlvoDaEstimativa = { tipo: 'imagem'; provider: MediaCreateProvider; tamanho: MediaCreateSize } | { tipo: 'video'; provider: MediaCreateProvider; segundos: number };

/**
 * O uso que a estimativa supõe antes de criar (o raciocínio reservado; a entrada do pedido escrito pelo Criativo), pelo
 * jeito de contar de cada provedor: o Google diz os tokens da imagem por tamanho e os do vídeo por segundo; a OpenAI não diz
 * quantos tokens uma imagem gasta, e fica sem estimativa por tokens (vale o teto da rota).
 */
export function usoEstimado(p: AlvoDaEstimativa): UsoDoGerador | null {
  if (p.tipo === 'video') return { entrada: ENTRADA_ESTIMADA, midia: TOKENS_POR_SEGUNDO_DO_VIDEO * p.segundos, texto: 0, raciocinio: RACIOCINIO_ESTIMADO, doProvedor: false };
  if (p.provider === 'google') return { entrada: ENTRADA_ESTIMADA, midia: TOKENS_DA_IMAGEM_DO_GOOGLE[p.tamanho], texto: 0, raciocinio: RACIOCINIO_ESTIMADO, doProvedor: false };
  return null;
}

/** O custo de um uso, em micro-dólares, pela tarifa do modelo; nulo sem tarifa (custo que não se mede não se gasta). */
export function custoDoUso(tarifa: TarifaDoGerador | null, uso: UsoDoGerador): bigint | null {
  if (!tarifa) return null;
  const total = BigInt(uso.entrada) * tarifa.entrada + BigInt(uso.midia) * tarifa.midia + BigInt(uso.texto + uso.raciocinio) * tarifa.texto;
  // Arredonda para cima: o custo registrado nunca fica abaixo do real.
  return (total + 999_999n) / 1_000_000n;
}

/**
 * A estimativa de uma opção antes de criar, em micro-dólares. Nunca é exata: o raciocínio é reservado, e a OpenAI não dá o
 * preço por imagem (vale o teto de UMA criação da rota). Sem tarifa na tabela, também o teto da rota.
 */
export function estimarCriacao(p: AlvoDaEstimativa, tarifa: TarifaDoGerador | null, tetoDaRota: bigint): { micros: bigint; exata: boolean } {
  const uso = usoEstimado(p);
  const custo = uso ? custoDoUso(tarifa, uso) : null;
  return { micros: custo ?? tetoDaRota, exata: false };
}
