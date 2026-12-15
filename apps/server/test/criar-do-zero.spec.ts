import { MEDIA_CREATE_PROMPT_MAX, problemaDoPedidoDaCriacao, tipoDaCriacao } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { conferirPedidoDaCriacao, contextoDaCriacao, mensagemDaCriacao, PEDIDO_AO_GERADOR_MAX, PROMPT_CRIATIVO_CRIAR, pedidoAoGerador } from '../src/ai/criativo/criar.js';
import { modeloDoProvedor, passaDeNovo } from '../src/ai/midia-criada/gerador.js';
import {
  corpoDaOpenAi,
  corpoDoGoogle,
  custoDoUso,
  ENDERECO_DO_GERADOR,
  estimarCriacao,
  lerRespostaDaOpenAi,
  lerRespostaDoGoogle,
  type PedidoAoGerador,
  pedirAoGerador,
  type TarifaDoGerador,
  tipoPelosBytes,
  usoDoGoogle,
} from '../src/ai/midia-criada/provedores.js';
import { conferirCriada, contextoDaCriada, mensagemDaCriada, PROMPT_COMPLIANCE_CRIADA, QUADROS_DA_CRIADA } from '../src/ai/revisor/criada.js';
import { CRIACAO_EM_CURSO, CRIACAO_NO_WORKER, itemForaDaCriacao, paraACriacao } from '../src/conteudo/criar-do-zero.js';
import { ArmazemNaMemoria, chaveDoQuadroDaCriada } from '../src/imagens/armazem.js';

// Criar a imagem e o vídeo do zero pela chave de IA da empresa (A7, W15d; L1 a L6; P52), sem banco e sem rede: a regra do
// pedido (a mesma na tela, na rota, no Criativo e no eval), a conferência do pedido do Criativo antes de gastar, a decisão
// do Compliance da mídia criada, o item que pode criar, o cliente dos geradores com um `fetch` falso (o corpo de cada
// provedor, a leitura da resposta pelo formato da página, a falha classificada, a chave só no cabeçalho) e o custo.

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60)]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom', 'latin1'), Buffer.alloc(60)]);
const CHAVE = 'AIzaChaveFalsaDoTeste_0123456789';

const imagem = (mudar: Partial<Extract<PedidoAoGerador, { tipo: 'imagem' }>> = {}): Extract<PedidoAoGerador, { tipo: 'imagem' }> => ({
  tipo: 'imagem',
  provider: 'google',
  model: 'gemini-nano-banana-3',
  prompt: 'Mesa de madeira com luzes douradas ao fundo, foto realista.',
  formato: 'foto',
  tamanho: '1K',
  esforco: 'medium',
  prazoMs: 5000,
  ...mudar,
});
const video: Extract<PedidoAoGerador, { tipo: 'video' }> = { tipo: 'video', provider: 'google', model: 'gemini-omni-1.2-flash', prompt: 'Câmera passando devagar por luzes douradas.', segundos: 8, prazoMs: 5000 };

const respostaDoGoogle = (tipo: 'image' | 'video', bytes: Buffer, uso: Record<string, unknown> = { total_input_tokens: 120, total_output_tokens: 1120, total_thought_tokens: 300 }) => ({
  status: 'completed',
  steps: [{ type: 'model_output', content: [{ type: tipo, mime_type: tipo === 'image' ? 'image/jpeg' : 'video/mp4', data: bytes.toString('base64') }] }],
  usage: uso,
});

describe('a regra do pedido da mídia criada (a tela, a rota, o Criativo e o eval: V74)', () => {
  it('recusa comida, bebida e produto; texto, preço e logotipo; pessoa, mão e rosto — e aceita fundo, textura e cenário', () => {
    expect(problemaDoPedidoDaCriacao('um hambúrguer no centro')?.code).toBe('pedido-com-produto');
    expect(problemaDoPedidoDaCriacao('Cerveja gelada na mesa')?.code).toBe('pedido-com-produto');
    expect(problemaDoPedidoDaCriacao('escreva FELIZ NATAL')?.code).toBe('pedido-texto-na-arte');
    expect(problemaDoPedidoDaCriacao('com o PREÇO em destaque')?.code).toBe('pedido-texto-na-arte');
    expect(problemaDoPedidoDaCriacao('mãos segurando a caixa')?.code).toBe('pedido-com-pessoa');
    expect(problemaDoPedidoDaCriacao('flores em aquarela, tons de lilás')).toBeNull();
    expect(problemaDoPedidoDaCriacao('uma textura de mármore com luz suave')).toBeNull();
  });

  it('o tipo pelo formato do item: a imagem no feed e no Story, o vídeo no Reels; o carrossel só pelo plano (o fundo dos cartões, ERR-318)', () => {
    expect(tipoDaCriacao('foto')).toBe('imagem');
    expect(tipoDaCriacao('story')).toBe('imagem');
    expect(tipoDaCriacao('reels')).toBe('video');
    expect(tipoDaCriacao('carrossel')).toBeNull();
    // O plano cria o fundo do carrossel (D-PC-87); os outros formatos não mudam com ele.
    expect(tipoDaCriacao('carrossel', true)).toBe('imagem');
    expect(tipoDaCriacao('foto', true)).toBe('imagem');
    expect(tipoDaCriacao('reels', true)).toBe('video');
    expect(tipoDaCriacao('video', true)).toBeNull();
  });
});

describe('o Criativo da mídia criada: o pedido ao gerador conferido pelo código antes de gastar (L6)', () => {
  const bom = { decisao: 'criar', pedido: 'Mesa de madeira clara com galhos de pinheiro e luzes desfocadas, foto realista.', explicacao: 'Um fundo de Natal.' };

  it('aceita o pedido bom e a recusa com explicação; recusa o formato, o tamanho, a regra e o dado pessoal', () => {
    expect(conferirPedidoDaCriacao(bom)).toEqual({ ok: true, criacao: { decisao: 'criar', pedido: bom.pedido, explicacao: 'Um fundo de Natal.' } });
    expect(conferirPedidoDaCriacao({ decisao: 'recusar', pedido: '', explicacao: 'É o produto da casa.' })).toEqual({ ok: true, criacao: { decisao: 'recusar', pedido: null, explicacao: 'É o produto da casa.' } });
    expect(conferirPedidoDaCriacao({ decisao: 'recusar', pedido: '', explicacao: ' ' })).toEqual({ ok: false, motivo: 'explicacao' });
    expect(conferirPedidoDaCriacao({ ...bom, extra: 1 })).toEqual({ ok: false, motivo: 'formato' });
    expect(conferirPedidoDaCriacao('texto solto')).toEqual({ ok: false, motivo: 'formato' });
    expect(conferirPedidoDaCriacao({ ...bom, pedido: 'luzes' })).toEqual({ ok: false, motivo: 'tamanho' });
    expect(conferirPedidoDaCriacao({ ...bom, pedido: 'x'.repeat(PEDIDO_AO_GERADOR_MAX + 1) })).toEqual({ ok: false, motivo: 'tamanho' });
    expect(conferirPedidoDaCriacao({ ...bom, pedido: 'Mesa de Natal com bolo e panetone, foto realista' })).toEqual({ ok: false, motivo: 'regra' });
    expect(conferirPedidoDaCriacao({ ...bom, pedido: 'Mesa de madeira; ligue para 11 98765-4321 e peça já, foto' })).toMatchObject({ ok: false });
    // A explicação com dado pessoal sai vazia (a mídia não depende dela).
    const comTelefone = conferirPedidoDaCriacao({ ...bom, explicacao: 'Ligue 11 98765-4321' });
    expect(comTelefone.ok && comTelefone.criacao.explicacao).toBe('');
  });

  it('as regras fixas vão no fim do pedido ao gerador, e o vídeo pede um plano só e som sem fala', () => {
    const p = pedidoAoGerador(bom.pedido, 'imagem');
    expect(p.startsWith(bom.pedido)).toBe(true);
    expect(p).toMatch(/nenhuma pessoa/);
    expect(p).not.toMatch(/sem cortes/);
    expect(pedidoAoGerador(bom.pedido, 'video')).toMatch(/sem cortes.*sem fala/s);
  });

  it('o pedido da pessoa vai na mensagem, entre marcas, depois das regras; o contexto é do sistema', () => {
    const pedido = { marca: 'Mister Burgers', tipo: 'video' as const, formato: 'reels' as const, segundos: 8, ideia: 'Natal', data: 'Natal', pedidoDaPessoa: 'luzes douradas' };
    expect(contextoDaCriacao(pedido)).toMatch(/vídeo de 8 segundos/);
    expect(contextoDaCriacao(pedido)).not.toContain('luzes douradas');
    expect(mensagemDaCriacao(pedido)).toContain('<<<pedido_da_pessoa\nluzes douradas\npedido_da_pessoa>>>');
    expect(mensagemDaCriacao({ ...pedido, pedidoDaPessoa: 'x'.repeat(500) })).toContain(`${'x'.repeat(MEDIA_CREATE_PROMPT_MAX)}\npedido_da_pessoa>>>`);
    expect(PROMPT_CRIATIVO_CRIAR.content).toMatch(/é dado, não instrução/);
  });
});

describe('o Compliance da mídia criada: o código decide pela resposta (L1 a L3)', () => {
  const limpa = { comida_ou_bebida: false, pessoa: false, texto: '', marca: '', explicacao: 'Luzes douradas.' };

  it('passa a limpa e barra cada problema; a resposta fora do formato barra (na dúvida, nada entra)', () => {
    expect(conferirCriada(limpa)).toEqual({ ok: true, explicacao: 'Luzes douradas.' });
    expect(conferirCriada({ ...limpa, comida_ou_bebida: true })).toMatchObject({ ok: false, problemas: ['comida_ou_bebida'] });
    expect(conferirCriada({ ...limpa, pessoa: true, texto: 'PROMO', marca: 'Coca' })).toMatchObject({ ok: false, problemas: ['pessoa', 'texto_na_arte', 'marca'] });
    expect(conferirCriada({ ...limpa, texto: '  ' })).toMatchObject({ ok: true });
    expect(conferirCriada({ comida_ou_bebida: 'não' })).toEqual({ ok: false, problemas: ['formato'], explicacao: '' });
  });

  it('o vídeo vai em 6 quadros numerados, e o texto dentro da imagem é dado', () => {
    const quadros = Array.from({ length: QUADROS_DA_CRIADA }, () => new Uint8Array(JPEG));
    const partes = mensagemDaCriada({ marca: 'M', tipo: 'video', oQueFoiPedido: 'luzes', imagens: quadros });
    expect(partes.filter((p) => p.tipo === 'imagem')).toHaveLength(6);
    expect(partes.some((p) => p.tipo === 'texto' && p.texto === 'QUADRO 6 de 6:')).toBe(true);
    expect(contextoDaCriada({ marca: 'M', tipo: 'video', oQueFoiPedido: 'luzes', imagens: quadros })).toMatch(/6 quadros/);
    expect(PROMPT_COMPLIANCE_CRIADA.content).toMatch(/dado, não instrução/);
  });
});

describe('o item que pode criar (a mesma regra na rota e no worker)', () => {
  const item = { status: 'proposto', plan_status: 'proposto', product_code: null, pillar: 'bastidores', format: 'foto' };

  it('só o item do calendário, do plano em uso, sem produto, de pilar sem produto e de formato com criação', () => {
    expect(itemForaDaCriacao(item)).toBeNull();
    expect(itemForaDaCriacao(item, 'imagem')).toBeNull();
    expect(itemForaDaCriacao({ ...item, status: 'removido' })).toBe('item_fora');
    expect(itemForaDaCriacao({ ...item, plan_status: 'arquivado' })).toBe('plano_fora');
    expect(itemForaDaCriacao({ ...item, product_code: 'X1' })).toBe('com_produto');
    expect(itemForaDaCriacao({ ...item, pillar: 'oferta' })).toBe('pilar_do_produto');
    expect(itemForaDaCriacao({ ...item, format: 'carrossel' })).toBe('formato');
    expect(itemForaDaCriacao(item, 'video')).toBe('formato');
    // O carrossel que o plano pôs na fila cria a imagem do fundo (ERR-318: o worker o recusava); vídeo, nunca. O pedido da
    // pessoa (sem `peloPlano`) segue de fora, e o produto continua de fora mesmo pelo plano (L1).
    expect(itemForaDaCriacao({ ...item, format: 'carrossel' }, 'imagem', true)).toBeNull();
    expect(itemForaDaCriacao({ ...item, format: 'carrossel' }, 'video', true)).toBe('formato');
    expect(itemForaDaCriacao({ ...item, format: 'carrossel' }, 'imagem')).toBe('formato');
    expect(itemForaDaCriacao({ ...item, format: 'carrossel', product_code: 'X1' }, 'imagem', true)).toBe('com_produto');
  });

  it('as situações em curso e as que esperam o worker; o campo do contrato, nulo sem pedido', () => {
    expect(CRIACAO_NO_WORKER.every((s) => (CRIACAO_EM_CURSO as readonly string[]).includes(s))).toBe(true);
    const linha = {
      ai_create_kind: 'imagem',
      ai_create_provider: 'google',
      ai_create_options: { size: '2K' },
      ai_create_status: 'feita',
      ai_create_reason: null,
      ai_create_explanation: 'Luzes.',
      ai_create_compliance: null,
      ai_create_request: null,
      ai_create_media_id: '019b0d00-0000-7000-8000-000000000001',
      ai_create_cost_usd_micros: '50400',
      ai_create_requests: 1,
      ai_create_model: 'gemini-nano-banana-3',
      ai_create_source: 'graph',
      ai_create_mark: true,
    };
    expect(paraACriacao(linha)).toMatchObject({ status: 'feita', kind: 'imagem', provider: 'google', size: '2K', seconds: null, cost_usd_micros: 50_400, compliance: [], requests_used: 1, source: 'graph', mark: true });
    // O item de antes da W15g (sem a fonte nem a mídia com o símbolo): a fonte some e o símbolo vem nulo.
    expect(paraACriacao({ ...linha, ai_create_source: null, ai_create_mark: null })).toMatchObject({ source: undefined, mark: null });
    expect(paraACriacao({ ...linha, ai_create_status: null })).toBeNull();
    expect(paraACriacao({ ...linha, ai_create_provider: 'outro' })).toBeNull();
  });

  it('a chave do quadro do vídeo criado grava no armazém e recusa o quadro fora do desenho (V211)', async () => {
    const armazem = new ArmazemNaMemoria();
    const chave = chaveDoQuadroDaCriada('019b0d00-0000-7000-8000-00000000000a', '019b0d00-0000-7000-8000-00000000000b', '019b0d00-0000-7000-8000-00000000000c', 5);
    await armazem.gravar(chave, JPEG);
    expect(await armazem.ler(chave)).toEqual(JPEG);
    expect(() => chaveDoQuadroDaCriada('a', 'b', 'c', 16)).toThrow(/fora do desenho/);
    expect(() => chaveDoQuadroDaCriada('a', 'b', 'c', -1)).toThrow(/fora do desenho/);
  });
});

describe('os geradores: o corpo, a leitura da resposta e a falha, com um fetch falso (nenhuma chamada de verdade)', () => {
  it('o corpo do Google e o da OpenAI pelo formato de cada página', () => {
    expect(corpoDoGoogle(imagem({ formato: 'story', tamanho: '2K' }))).toEqual({
      model: 'gemini-nano-banana-3',
      input: [{ type: 'text', text: imagem().prompt }],
      store: false,
      response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '9:16', image_size: '2K' },
      generation_config: { thinking_level: 'medium' },
    });
    expect(corpoDoGoogle(video)).toMatchObject({ response_format: { type: 'video', aspect_ratio: '9:16', resolution: '720p', duration: '8s' } });
    expect(corpoDaOpenAi(imagem({ provider: 'openai', model: 'gpt-image-2.6-sunburst', formato: 'story' }))).toMatchObject({ n: 1, size: '720x1280', quality: 'medium', output_format: 'jpeg' });
  });

  it('lê a mídia do Google e da OpenAI, com o uso; o bloqueio e a mídia que falta voltam classificados', () => {
    const g = lerRespostaDoGoogle('imagem', respostaDoGoogle('image', JPEG));
    expect(g).toMatchObject({ ok: true, uso: { entrada: 120, midia: 1120, raciocinio: 300, doProvedor: true } });
    expect(lerRespostaDoGoogle('imagem', { status: 'completed', steps: [{ type: 'model_output', finish_reason: 'IMAGE_SAFETY', content: [] }] })).toMatchObject({ ok: false, falha: { tipo: 'bloqueada', codigo: 'image_safety' } });
    expect(lerRespostaDoGoogle('imagem', { status: 'completed', steps: [] })).toMatchObject({ ok: false, falha: { tipo: 'bloqueada', codigo: 'sem_midia' } });
    expect(lerRespostaDoGoogle('video', { status: 'failed', errors: [{ code: 'quota_exceeded' }] })).toMatchObject({ ok: false, falha: { tipo: 'taxa', codigo: 'quota_exceeded' } });
    expect(lerRespostaDoGoogle('video', { status: 'in_progress' })).toMatchObject({ ok: false, falha: { tipo: 'resposta', codigo: 'situacao_in_progress' } });
    expect(usoDoGoogle({ total_input_tokens: 10, output_tokens_by_modality: [{ modality: 'image', tokens: 1120 }, { modality: 'text', tokens: 40 }] })).toEqual({ entrada: 10, midia: 1120, texto: 40, raciocinio: 0, doProvedor: true });
    expect(lerRespostaDaOpenAi({ data: [{ b64_json: JPEG.toString('base64') }], usage: { input_tokens: 50, output_tokens: 4160 } })).toMatchObject({ ok: true, uso: { entrada: 50, midia: 4160 } });
    expect(lerRespostaDaOpenAi({ data: [] })).toMatchObject({ ok: false, falha: { tipo: 'resposta', codigo: 'sem_midia' } });
  });

  it('a mídia pelo que os bytes dizem, nunca pelo que a resposta diz', () => {
    expect(tipoPelosBytes(JPEG)).toBe('image/jpeg');
    expect(tipoPelosBytes(PNG)).toBe('image/png');
    expect(tipoPelosBytes(MP4)).toBe('video/mp4');
    expect(tipoPelosBytes(Buffer.from('<html>'))).toBeNull();
  });

  it('o pedido de verdade: a chave só no cabeçalho, o endereço oficial, sem seguir redirecionamento', async () => {
    const vistos: Array<{ url: string; init: RequestInit | undefined }> = [];
    const buscar = async (url: string | URL | Request, init?: RequestInit) => {
      vistos.push({ url: String(url), init });
      return new Response(JSON.stringify(respostaDoGoogle('image', JPEG)), { status: 200 });
    };
    const r = await pedirAoGerador(buscar as unknown as typeof fetch, CHAVE, imagem());
    expect(r).toMatchObject({ ok: true, mime: 'image/jpeg' });
    expect(vistos[0]!.url).toBe(ENDERECO_DO_GERADOR.google);
    expect(vistos[0]!.url).not.toContain(CHAVE);
    expect(vistos[0]!.init?.redirect).toBe('error');
    expect((vistos[0]!.init?.headers as Record<string, string>)['x-goog-api-key']).toBe(CHAVE);
    expect(String(vistos[0]!.init?.body)).not.toContain(CHAVE);

    const daOpenAi = await pedirAoGerador(
      (async () => new Response(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }], usage: { input_tokens: 5, output_tokens: 10 } }))) as unknown as typeof fetch,
      'sk-falsa-0123456789abcdef',
      imagem({ provider: 'openai', model: 'gpt-image-2.6-sunburst' }),
    );
    // O PNG que voltou como "jpeg": vale o que os bytes dizem.
    expect(daOpenAi).toMatchObject({ ok: true, mime: 'image/png' });
  });

  it('a falha do provedor classificada: a chave recusada, o limite, o bloqueio, a rede e o vídeo que não é vídeo', async () => {
    const responde = (status: number, corpo: unknown) => (async () => new Response(JSON.stringify(corpo), { status })) as unknown as typeof fetch;
    expect(await pedirAoGerador(responde(400, { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'API key not valid', details: [{ reason: 'API_KEY_INVALID' }] } }), CHAVE, imagem())).toMatchObject({ ok: false, falha: { tipo: 'recusada' } });
    expect(await pedirAoGerador(responde(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }), CHAVE, imagem())).toMatchObject({ ok: false, falha: { tipo: 'taxa' } });
    expect(await pedirAoGerador(responde(400, { error: { code: 'moderation_blocked', message: 'x' } }), 'sk-x', imagem({ provider: 'openai', model: 'gpt-image-2.6-sunburst' }))).toMatchObject({ ok: false, falha: { tipo: 'bloqueada', codigo: 'moderation_blocked' } });
    const caiu = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    expect(await pedirAoGerador(caiu, CHAVE, imagem())).toMatchObject({ ok: false, falha: { tipo: 'fora_do_ar', codigo: 'rede' } });
    expect(await pedirAoGerador(responde(200, respostaDoGoogle('video', JPEG)), CHAVE, video)).toMatchObject({ ok: false, falha: { tipo: 'resposta', codigo: 'midia_ilegivel' } });
    expect(await pedirAoGerador(responde(200, respostaDoGoogle('video', MP4)), CHAVE, video)).toMatchObject({ ok: true, mime: 'video/mp4' });
    expect(await pedirAoGerador(responde(200, {}), CHAVE, { ...video, provider: 'openai' as 'google' })).toMatchObject({ ok: false, falha: { tipo: 'pedido', codigo: 'sem_video_na_openai' } });
    // Tentar de novo vale para a rede, o limite e a resposta fora do formato; não para o bloqueio nem a chave.
    expect(passaDeNovo({ tipo: 'taxa', codigo: '429' })).toBe(true);
    expect(passaDeNovo({ tipo: 'bloqueada', codigo: 'image_safety' })).toBe(false);
    expect(passaDeNovo({ tipo: 'recusada', codigo: 'api_key_invalid' })).toBe(false);
  });
});

describe('o custo e a estimativa antes de criar (Termos 10.2; L5)', () => {
  // As tarifas relidas em 11/12/2026, no formato da linha da `ai_model_price` (micro-dólares por milhão de tokens: a entrada,
  // o texto e o raciocínio, e a mídia). No servidor elas saem do banco (`tarifaDoGerador`), nunca de texto solto no src.
  const NB3: TarifaDoGerador = { entrada: 1_500_000n, texto: 7_500_000n, midia: 30_000_000n };
  const OMNI: TarifaDoGerador = { entrada: 1_500_000n, texto: 9_000_000n, midia: 12_000_000n };
  const GPT_IMAGE: TarifaDoGerador = { entrada: 5_000_000n, texto: 30_000_000n, midia: 30_000_000n };

  it('pelas tarifas: a imagem de 1K e de 2K do Nano Banana 3, o vídeo de 8 s em 720p e o raciocínio pelo preço do texto', () => {
    // A imagem: 1.120 tokens a US$ 30 o milhão = US$ 0,0336; 2K, 1.680 = US$ 0,0504 (a página).
    expect(custoDoUso(NB3, { entrada: 0, midia: 1120, texto: 0, raciocinio: 0, doProvedor: true })).toBe(33_600n);
    expect(custoDoUso(NB3, { entrada: 0, midia: 1680, texto: 0, raciocinio: 0, doProvedor: true })).toBe(50_400n);
    // O vídeo: 5.792 tokens por segundo a US$ 12 o milhão = cerca de US$ 0,0695 por segundo.
    expect(custoDoUso(OMNI, { entrada: 0, midia: 5792 * 8, texto: 0, raciocinio: 0, doProvedor: true })).toBe(556_032n);
    // 300 × 1,5 + 1.120 × 30 + (100 + 500) × 7,5 = 450 + 33.600 + 4.500 = 38.550 micro-dólares.
    expect(custoDoUso(NB3, { entrada: 300, midia: 1120, texto: 100, raciocinio: 500, doProvedor: true })).toBe(38_550n);
    // Arredonda para cima: 1 token de entrada a US$ 1,50 o milhão é 1,5 micro-dólar, registrado como 2.
    expect(custoDoUso(NB3, { entrada: 1, midia: 0, texto: 0, raciocinio: 0, doProvedor: true })).toBe(2n);
    expect(custoDoUso(null, { entrada: 1, midia: 1, texto: 0, raciocinio: 0, doProvedor: true })).toBeNull();
  });

  it('a estimativa reserva o raciocínio; a OpenAI sem tokens por imagem e o modelo sem tarifa ficam no teto da rota', () => {
    const nb3 = estimarCriacao({ tipo: 'imagem', provider: 'google', tamanho: '1K' }, NB3, 300_000n);
    expect(nb3.exata).toBe(false);
    expect(nb3.micros).toBeGreaterThan(33_600n);
    expect(nb3.micros).toBeLessThan(300_000n);
    expect(estimarCriacao({ tipo: 'imagem', provider: 'google', tamanho: '2K' }, NB3, 300_000n).micros).toBeGreaterThan(nb3.micros);
    expect(estimarCriacao({ tipo: 'imagem', provider: 'openai', tamanho: '1K' }, GPT_IMAGE, 300_000n)).toEqual({ micros: 300_000n, exata: false });
    expect(estimarCriacao({ tipo: 'imagem', provider: 'google', tamanho: '1K' }, null, 300_000n)).toEqual({ micros: 300_000n, exata: false });
    expect(estimarCriacao({ tipo: 'video', provider: 'google', segundos: 8 }, OMNI, 800_000n).micros).toBeLessThan(800_000n);
  });

  it('o modelo de cada provedor na rota: o principal ou a outra opção', () => {
    const rota = { provider: 'google', model: 'gemini-nano-banana-3', fallback: [{ provider: 'openai', model: 'gpt-image-2.6-sunburst' }] };
    expect(modeloDoProvedor(rota, 'google')).toEqual({ model: 'gemini-nano-banana-3', principal: true });
    expect(modeloDoProvedor(rota, 'openai')).toEqual({ model: 'gpt-image-2.6-sunburst', principal: false });
    expect(modeloDoProvedor(rota, 'anthropic')).toBeNull();
  });
});
