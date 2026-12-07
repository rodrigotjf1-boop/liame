import { describe, expect, it } from 'vitest';
import { CONNECTORS, flagsDeEscrita } from '../src/actions/connectors.js';
import { perfilAvaliacaoConnector } from '../src/actions/perfil-avaliacao.js';
import {
  apagarNoPerfil,
  corpoDoPostNoPerfil,
  type DependenciasDoPerfil,
  lojaNoCaminho,
  postDoPerfil,
  postJaNoPerfil,
} from '../src/actions/post-no-perfil.js';
import { pedeUmPostNovo } from '../src/actions/post-publicacao.js';
import { type ClienteConector, ErroConector } from '../src/connectors/cliente-http.js';
import { FLAG_PERFIL_GOOGLE } from '../src/connectors/google-business/perfil-google.js';
import { FLAG_DOS_POSTS } from '../src/connectors/meta/publicacao.js';
import {
  type CanalParaTentar,
  type EstadoDoPost,
  formatoForaDoPerfil,
  HORAS_PARA_TENTAR_DE_NOVO,
  novaTentativa,
  PERFIL_SO_COM_UMA_FOTO,
  planoDeTentarDeNovo,
  planoDoPost,
} from '../src/posts/post-plano.js';

// A6, Z5 (07/12/2026): o post no Perfil da Empresa no Google, o terceiro canal do post, sem rede e sem banco. A loja no
// caminho, a leitura do que o Google devolve (sem confiar em nada), a conferência de "já saiu", o corpo com o botão
// "Pedir online" só com o link do post (D-A6-16), o apagar que conta o que já não existe como apagado, as flags do pedido
// (a dos posts e a do Perfil), o Perfil só com uma foto, o limite de 1.500 caracteres e a nova tentativa com três canais.

const LOJA = 'accounts/111/locations/222';
const NOME = `${LOJA}/localPosts/abc_DEF-123`;
const CRIADO = new Date('2026-12-07T12:00:00Z');

describe('a loja do Perfil no caminho e o que o Google devolve', () => {
  it('a loja: `accounts/N/locations/N`, conferida parte a parte; o resto recusa sem chamar o Google', () => {
    expect(lojaNoCaminho('accounts/111', 'locations/222')).toBe(LOJA);
    for (const [conta, loja] of [
      [null, 'locations/222'],
      ['accounts/111', 'locations/abc'],
      ['accounts/111/x', 'locations/222'],
      ['accounts/111', 'locations/222/localPosts'],
      ['contas/111', 'locations/222'],
      ['accounts/../111', 'locations/222'],
      ['accounts/111', 'locations/'],
    ] as const) {
      expect(() => lojaNoCaminho(conta, loja)).toThrow(ErroConector);
    }
  });

  it('o post: o nome no formato da loja, a situação e o endereço na busca só `https` de um domínio do Google, até 500', () => {
    const bom = { name: NOME, state: 'LIVE', searchUrl: 'https://local.google.com/place?id=1&lpsid=abc', summary: 'Smash hoje', createTime: CRIADO.toISOString() };
    expect(postDoPerfil(bom, LOJA)).toEqual({ nome: NOME, situacao: 'LIVE', endereco: bom.searchUrl, texto: 'Smash hoje', criadoEm: CRIADO });
    expect(postDoPerfil({ ...bom, searchUrl: 'https://google.com/x' }, LOJA)?.endereco).toBe('https://google.com/x');
    // O endereço que não serve fica de fora; o post continua lido.
    for (const ruim of [
      'http://local.google.com/place',
      'https://google.com.golpe.com/x',
      'https://golpegoogle.com/x',
      'javascript:alert(1)',
      `https://local.google.com/${'a'.repeat(480)}`,
      'não é endereço',
    ]) {
      expect(postDoPerfil({ ...bom, searchUrl: ruim }, LOJA)).toMatchObject({ nome: NOME, endereco: null });
    }
    // O nome de outra loja, fora do formato ou ausente: nulo.
    expect(postDoPerfil({ ...bom, name: 'accounts/111/locations/999/localPosts/abc' }, LOJA)).toBeNull();
    expect(postDoPerfil({ ...bom, name: `${LOJA}/localPosts/../x` }, LOJA)).toBeNull();
    // A conferência é letra a letra (sem regex, V48): parte a mais, id vazio, longo ou com outro caractere, número com letra.
    for (const ruim of [`${LOJA}/localPosts/abc/x`, `${LOJA}/localPosts/`, `${LOJA}/localPosts/${'a'.repeat(201)}`, `${LOJA}/localPosts/a.b`, `${LOJA}/localPosts/a%2Fb`, 'accounts/1a/locations/2/localPosts/x', `/${LOJA}/localPosts/x`]) {
      expect(postDoPerfil({ ...bom, name: ruim }, LOJA), ruim).toBeNull();
    }
    expect(postDoPerfil({ ...bom, name: `${LOJA}/localPosts/${'a'.repeat(200)}` }, LOJA)?.nome).toBe(`${LOJA}/localPosts/${'a'.repeat(200)}`);
    expect(postDoPerfil({ ...bom, name: `${LOJA}/localPosts/aZ_9-x` }, LOJA)?.nome).toBe(`${LOJA}/localPosts/aZ_9-x`);
    expect(postDoPerfil({ ...bom, name: undefined }, LOJA)).toBeNull();
    expect(postDoPerfil(null, LOJA)).toBeNull();
    // A situação fora do formato e a hora que não é hora ficam nulas.
    expect(postDoPerfil({ ...bom, state: 'live; drop' }, LOJA)?.situacao).toBeNull();
    for (const ruim of ['', 'Live', 'LIVE ', 'A'.repeat(41)]) expect(postDoPerfil({ ...bom, state: ruim }, LOJA)?.situacao, ruim).toBeNull();
    expect(postDoPerfil({ ...bom, state: 'LOCAL_POST_STATE_UNSPECIFIED' }, LOJA)?.situacao).toBe('LOCAL_POST_STATE_UNSPECIFIED');
    expect(postDoPerfil({ ...bom, createTime: 'ontem' }, LOJA)?.criadoEm).toBeNull();
  });

  it('"já saiu?": o mesmo texto, criado depois do post no Liame, que outro post ainda não guardou; senão, nulo', () => {
    const item = (o: Record<string, unknown> = {}) => ({ name: NOME, state: 'LIVE', summary: 'Smash hoje', createTime: '2026-12-07T12:05:00Z', ...o });
    expect(postJaNoPerfil({ localPosts: [item()] }, LOJA, 'Smash hoje', CRIADO, new Set())).toMatchObject({ nome: NOME });
    expect(postJaNoPerfil({ localPosts: [item({ summary: 'Outro texto' })] }, LOJA, 'Smash hoje', CRIADO, new Set())).toBeNull();
    expect(postJaNoPerfil({ localPosts: [item({ createTime: '2026-12-07T11:59:00Z' })] }, LOJA, 'Smash hoje', CRIADO, new Set())).toBeNull();
    expect(postJaNoPerfil({ localPosts: [item({ createTime: undefined })] }, LOJA, 'Smash hoje', CRIADO, new Set())).toBeNull();
    expect(postJaNoPerfil({ localPosts: [item()] }, LOJA, 'Smash hoje', CRIADO, new Set([NOME]))).toBeNull();
    expect(postJaNoPerfil({ localPosts: 'nada' }, LOJA, 'Smash hoje', CRIADO, new Set())).toBeNull();
    expect(postJaNoPerfil(null, LOJA, 'Smash hoje', CRIADO, new Set())).toBeNull();
    // O REJECTED também é achado: quem chama decide que não saiu.
    expect(postJaNoPerfil({ localPosts: [item({ state: 'REJECTED' })] }, LOJA, 'Smash hoje', CRIADO, new Set())?.situacao).toBe('REJECTED');
  });

  it('o corpo: o texto, a foto pelo endereço e o botão "Pedir online" (ORDER) só com o link do post (D-A6-16)', () => {
    const foto = 'https://armazem.exemplo/foto.jpg?assinatura=x';
    expect(corpoDoPostNoPerfil('Smash hoje', foto, 'https://cardapio.exemplo.com.br/?utm_source=google')).toEqual({
      languageCode: 'pt-BR',
      summary: 'Smash hoje',
      topicType: 'STANDARD',
      media: [{ mediaFormat: 'PHOTO', sourceUrl: foto }],
      callToAction: { actionType: 'ORDER', url: 'https://cardapio.exemplo.com.br/?utm_source=google' },
    });
    expect(corpoDoPostNoPerfil('Smash hoje', foto, null)).not.toHaveProperty('callToAction');
    expect(corpoDoPostNoPerfil('Smash hoje', foto, '')).not.toHaveProperty('callToAction');
  });
});

describe('apagar no Perfil', () => {
  const deps = (responde: () => unknown): { d: DependenciasDoPerfil; urls: string[] } => {
    const urls: string[] = [];
    const cliente = {
      requisitar: async (p: { url: string }) => {
        urls.push(p.url);
        return { corpo: responde() };
      },
    } as unknown as ClienteConector;
    return { d: { acesso: async () => 'acesso', cliente: () => cliente, base: 'https://perfil.exemplo', versao: async () => 'v4' }, urls };
  };

  it('apagou agora: verdadeiro; o que já não existe (404) conta como apagado: falso; a recusa sobe', async () => {
    const ok = deps(() => ({}));
    await expect(apagarNoPerfil(ok.d, 'acesso', NOME)).resolves.toBe(true);
    expect(ok.urls).toEqual([`https://perfil.exemplo/v4/${NOME}`]);
    const sumiu = deps(() => {
      throw new ErroConector('definitivo', 'google_business', 'Requested entity was not found.', 404);
    });
    await expect(apagarNoPerfil(sumiu.d, 'acesso', NOME)).resolves.toBe(false);
    const recusa = deps(() => {
      throw new ErroConector('permissao', 'google_business', 'The caller does not have permission', 403);
    });
    await expect(apagarNoPerfil(recusa.d, 'acesso', NOME)).rejects.toMatchObject({ tipo: 'permissao' });
  });

  it('o nome fora do formato da loja não chega ao Google', async () => {
    const d = deps(() => ({}));
    for (const nome of ['accounts/1/locations/2', 'accounts/1/locations/2/localPosts/../../x', `${LOJA}/localPosts/a?b=c`]) {
      await expect(apagarNoPerfil(d.d, 'acesso', nome)).rejects.toBeInstanceOf(ErroConector);
    }
    expect(d.urls).toEqual([]);
  });
});

describe('as flags do pedido na loja do Perfil', () => {
  const POST = 'post:01a1b2c3-0000-7000-8000-000000000001';

  it('o post pede as duas, a dos posts e a do Perfil; a resposta à avaliação, a dela; o provedor segue com a da avaliação', () => {
    const perfil = CONNECTORS.google_business!;
    expect(flagsDeEscrita(perfil, POST)).toEqual([FLAG_DOS_POSTS, FLAG_PERFIL_GOOGLE]);
    expect(flagsDeEscrita(perfil, 'avaliacao:loja/123')).toEqual([perfilAvaliacaoConnector.writeFlag]);
    expect(flagsDeEscrita(perfil, null)).toEqual([perfilAvaliacaoConnector.writeFlag]);
    expect(perfil.writeFlag).toBe(perfilAvaliacaoConnector.writeFlag);
    expect(perfilAvaliacaoConnector.writeFlag).toBe('perfil_google_write');
    // Os canais da Meta seguem com a flag do provedor, a dos posts.
    expect(flagsDeEscrita(CONNECTORS.instagram!, POST)).toEqual([FLAG_DOS_POSTS]);
  });
});

describe('o plano do post com o Perfil no Google', () => {
  const ID = '01a1b2c3-0000-7000-8000-000000000001';
  const base: EstadoDoPost = {
    post: ID,
    foto: { id: '01a1b2c3-0000-7000-8000-000000000002', sha256: 'a'.repeat(64) },
    recorte: null,
    hora: '2026-12-07T15:00:00.000Z',
    hora_local: '12:00',
    canais: [
      { canal: 'instagram', conta: 'conta-ig', texto: 'Smash duplo hoje.', situacao: 'aguardando' },
      { canal: 'google', conta: 'conta-perfil', texto: 'Smash duplo hoje.', situacao: 'aguardando', botao: 'https://cardapio.exemplo.com.br/?utm_source=google' },
    ],
  };

  it('só o post com uma foto: o Story, o vídeo e o carrossel com o Perfil recusam; sem o Perfil, seguem', () => {
    expect(formatoForaDoPerfil(base)).toBeNull();
    expect(formatoForaDoPerfil({ ...base, formato: 'story' })).toBe(PERFIL_SO_COM_UMA_FOTO);
    expect(formatoForaDoPerfil({ ...base, video: null })).toBe(PERFIL_SO_COM_UMA_FOTO);
    expect(formatoForaDoPerfil({ ...base, itens: [] })).toBe(PERFIL_SO_COM_UMA_FOTO);
    const semPerfil = { ...base, canais: [base.canais[0]!] };
    expect(formatoForaDoPerfil({ ...semPerfil, formato: 'story' })).toBeNull();
    expect(planoDoPost({ ...base, formato: 'story' })).toEqual({ ok: false, motivo: PERFIL_SO_COM_UMA_FOTO });
    const saiu = { ...base, canais: [{ ...base.canais[0]!, situacao: 'publicado' as const }, base.canais[1]!] };
    expect(planoDoPost(base).ok).toBe(true);
    expect(planoDeTentarDeNovo({ ...saiu, itens: [1, 2].map((posicao) => ({ posicao, foto: base.foto, recorte: null })) })).toEqual({ ok: false, motivo: PERFIL_SO_COM_UMA_FOTO });
  });

  it('o texto do Perfil até 1.500 caracteres', () => {
    const comTexto = (texto: string): EstadoDoPost => ({ ...base, canais: [base.canais[0]!, { ...base.canais[1]!, texto }] });
    expect(planoDoPost(comTexto('a'.repeat(1500))).ok).toBe(true);
    expect(planoDoPost(comTexto('a'.repeat(1501)))).toEqual({ ok: false, motivo: 'O texto no Perfil no Google passa de 1.500 caracteres.' });
  });

  it('a nova tentativa com três canais: um no ar e dois de volta à espera saem juntos', () => {
    const tres: EstadoDoPost = {
      ...base,
      canais: [
        { ...base.canais[0]!, situacao: 'publicado' },
        { canal: 'facebook', conta: 'conta-pagina', texto: 'Smash duplo hoje. liame.link/abc', situacao: 'aguardando' },
        base.canais[1]!,
      ],
    };
    const plano = planoDeTentarDeNovo(tres);
    expect(plano.ok).toBe(true);
    if (plano.ok) expect(plano.desejado.canais.map((c) => c.situacao)).toEqual(['publicado', 'publicado', 'publicado']);
    // Nenhum no ar: nada a tentar (o vídeo sem preparo é da Meta, e o Perfil não leva vídeo).
    expect(planoDeTentarDeNovo({ ...tres, canais: tres.canais.map((c) => ({ ...c, situacao: 'aguardando' as const })) }).ok).toBe(false);
  });

  it('quando dá: os canais que faltam, juntos; se algum pede post novo, não dá para o conjunto', () => {
    const SAIU_EM = new Date('2026-12-07T15:00:00Z');
    const depois = (h: number) => new Date(SAIU_EM.getTime() + h * 3_600_000);
    const c = (canal: CanalParaTentar['canal'], o: Partial<CanalParaTentar> = {}): CanalParaTentar => ({ canal, situacao: 'falhou', publicadoEm: null, pedePostNovo: false, ...o });
    const ig = c('instagram', { situacao: 'publicado', publicadoEm: SAIU_EM });
    expect(novaTentativa('falhou', [ig, c('facebook'), c('google')], depois(1))).toEqual({
      ok: true,
      canal: 'facebook',
      canais: ['facebook', 'google'],
      ate: depois(HORAS_PARA_TENTAR_DE_NOVO),
    });
    expect(novaTentativa('falhou', [ig, c('facebook', { situacao: 'publicado', publicadoEm: SAIU_EM }), c('google')], depois(1))).toMatchObject({ ok: true, canais: ['google'] });
    expect(novaTentativa('falhou', [ig, c('facebook'), c('google', { pedePostNovo: true })], depois(1))).toEqual({ ok: false, motivo: 'pede_post_novo' });
    expect(novaTentativa('falhou', [ig, c('facebook'), c('google')], depois(24))).toEqual({ ok: false, motivo: 'passou_o_prazo' });
  });

  it('os motivos do Perfil que pedem um post novo: a recusa pela política do Google e a tentativa sem conferir; a função desligada passa', () => {
    expect(pedeUmPostNovo('O Google recusou o post pela política de conteúdo dele. O post não saiu no Perfil no Google. Faça um post novo, com outro texto ou outra foto.')).toBe(true);
    expect(
      pedeUmPostNovo(
        'Uma tentativa anterior pode ter publicado este post no Perfil no Google, e o Google não deixou o Liame conferir. Para não publicar duas vezes, o Liame não tentou de novo: confira no Perfil e, se o post não estiver lá, faça um post novo.',
      ),
    ).toBe(true);
    expect(pedeUmPostNovo('O arquivo da foto deste post não está mais guardado no Liame. O post não saiu no Perfil no Google. Faça um post novo.')).toBe(true);
    expect(pedeUmPostNovo('A função do Perfil no Google está desligada para esta empresa. O post não saiu no Perfil no Google. Com ela ligada de novo, use "Tentar de novo".')).toBe(false);
    expect(
      pedeUmPostNovo('O Google recusou a autorização desta loja (ela foi revogada ou venceu). Conecte o Google de novo em Contas conectadas. O post não saiu no Perfil no Google.'),
    ).toBe(false);
  });
});
