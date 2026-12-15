import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ContentPlan, ContentPlanDirectionItem, ContentPlanDirectionReading, ContentPlanMaterialCheck } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CampoDasFormas } from '@/components/plano-conteudo/campo-das-formas';
import { type CargaDaConferencia, ConferenciaDoMaterial } from '@/components/plano-conteudo/conferencia-do-material';
import { DialogoPlanejar } from '@/components/plano-conteudo/dialogo-planejar';
import {
  conferirDirecao,
  contaDaLeitura,
  corpoDaDirecao,
  erroDaDirecao,
  fraseDaLeituraQueNaoSaiu,
  GUARDAR_SEM_TEXTO,
  type LeituraNaTela,
  leituraVale,
  NOME_DO_MODELO_VAZIO,
  resumoDoModelo,
  textoMudou,
} from '@/components/plano-conteudo/direcao-textos';
import {
  corpoDasFormas,
  custoDaOpcao,
  erroDaForma,
  faixaSemFonte,
  formaDoPlano,
  formasDoPedido,
  franquiaDaForma,
  fraseDaCriacao,
  fraseDaParte,
  type GraphDasFormas,
  motivoSemFonte,
  somaDoAjuste,
} from '@/components/plano-conteudo/formas-textos';
import { OQueOPlanoCobre } from '@/components/plano-conteudo/o-que-o-plano-cobre';
import { type Cobertura, ORIGENS } from '@/components/plano-conteudo/ver-e-analisar';
import type { Problema } from '@/lib/api';

// As formas de criar e a direção do plano na tela (PC18; `plano-conteudo.md` §19.2, §19.6 e §19.9; D-PC-83 a D-PC-96; o
// P51 v3): o custo de cada forma pela conta do contrato (a MESMA do servidor, V74) sobre a conferência do material, o que
// desliga as formas 3 a 5 e o que resolve, o corpo do pedido só com o que a forma usa (V158), a leitura da direção que vale
// para o texto de agora, as recusas do servidor no campo certo, e os dois campos desenhados na gaveta "Planejar conteúdo".
// Os números do custo foram feitos à mão com o material do teste do servidor (`test/formas-de-criar.spec.ts`): 10 peças, 8
// com material; a base (o calendário e os textos) é US$ 0,186.

const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const MARCA = id(50);
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const nada = () => {};

function conferencia(creation: ContentPlanMaterialCheck['creation']): ContentPlanMaterialCheck {
  return {
    brand_id: MARCA,
    from: '2026-12-15',
    to: '2026-12-21',
    functions: { videos: true, stories: true, video_montado: true, video_momentos: true },
    totals: { requested: 10, with_material: 8, from_brand: 7, assembled: 1, ai_adjusted: 0, missing: 2 },
    formats: [
      { format: 'foto', requested: 4, from_brand: 3, assembled: 0, ai_adjusted: 0, missing: 1, reason: 'sem_material', sources: [{ kind: 'foto', count: 3 }] },
      { format: 'reels', requested: 2, from_brand: 0, assembled: 1, ai_adjusted: 0, missing: 1, reason: 'sem_material', sources: [{ kind: 'trechos_dos_videos', count: 1 }] },
      { format: 'story', requested: 4, from_brand: 4, assembled: 0, ai_adjusted: 0, missing: 0, reason: null, sources: [{ kind: 'foto_no_story', count: 4 }] },
    ],
    material: { photos: 7, videos: 1, videos_with_segments: 1 },
    instagram: { status: 'disponivel', photos: 0, carousels: 0, videos: 0 },
    adjusted_mix: { reels: 1, carrossel: 0, foto: 3, story: 4 },
    mix_changes: [],
    checked_at: '2026-12-14T12:00:00.000Z',
    ...(creation ? { creation } : {}),
  };
}

const LIGACAO = { account_name: 'Mister Burgers', connected_at: '2026-12-01T12:00:00.000Z', connected_by: 'Rodrigo', permissions: ['editar_imagem', 'imagens.criar'], last_used_at: null };
const CRIA = { offered: true, image: true, video: true, video_quota: { used: 0, total: 60 }, resets_on: '2027-01-01' };
const GRAPH: GraphDasFormas = { enabled: true, link: LIGACAO, quota: { used: 8, total: 30 }, create: CRIA };
const PELO_GRAPH = { source: 'graph', reason: null, video: true };
const PELA_CHAVE = { source: 'chave', reason: null, video: true };
const SEM_FONTE = { source: null, reason: 'sem_conexao', video: false };
const escolha = (mudar: Partial<{ parte: 25 | 50 | 75; ajustar: boolean; direcao: boolean }> = {}) => ({ parte: 50 as const, ajustar: false, direcao: false, ...mudar });
const problema = (extra: Partial<Problema>): Problema => ({ status: 409, code: 'x', title: 'Recusado', ...extra });

describe('as cinco formas: o custo pela conta do contrato e o que desliga as formas 3 a 5', () => {
  it('pelo DMS Graph: o custo de cada forma, em imagens e segundos da franquia e em dólar de IA', () => {
    const c = formasDoPedido(conferencia(PELO_GRAPH), GRAPH, escolha());
    expect(c.pecas).toBe(10);
    expect(c.comMaterial).toBe(8);
    // Forma 1: só a base. Forma 2: as 7 fotos que dá para ajustar (3 do feed e 4 do Story), 7 × 0,014 a mais.
    expect(custoDaOpcao(c.formas.originais, null)).toBe('Perto de US$ 0,186 de IA.');
    expect(custoDaOpcao(c.formas.ajustes, null)).toBe('7 imagens da franquia, e perto de US$ 0,284 de IA.');
    // Forma 3: cria a foto que falta (0,014) e o Reels que falta (0,027, 6 s).
    expect(c.formas.completar).toMatchObject({ disponivel: true, criadas: 2, videos: { segundos: 6 } });
    expect(custoDaOpcao(c.formas.completar, 'graph')).toBe('1 imagem e 6 s da franquia, e perto de US$ 0,227 de IA.');
  });

  it('pela chave da empresa: o que vai ao provedor dela, sem a franquia', () => {
    const c = formasDoPedido(conferencia(PELA_CHAVE), GRAPH, escolha());
    expect(custoDaOpcao(c.formas.completar, 'chave')).toBe('Perto de US$ 0,227 de IA, e 1 imagem e 6 s pela chave de IA da empresa, ao preço do provedor.');
    expect(franquiaDaForma(c.formas.completar, 'chave', GRAPH)).toEqual({
      texto: 'Pela chave de IA da empresa: 1 imagem e 6 s.',
      detalhe: 'Não usa a franquia do DMS Graph; vale o preço do provedor da chave.',
      naoCabe: false,
    });
  });

  it('a franquia que não cabe: as que cabem, na ordem dos dias, e as outras seguem a forma de baixo', () => {
    const pouca: GraphDasFormas = { ...GRAPH!, quota: { used: 28, total: 30 } };
    const c = formasDoPedido(conferencia(PELO_GRAPH), pouca, escolha({ ajustar: true }));
    // Forma 3 com "Ajustar também os originais": 7 ajustes + 1 criada = 8 imagens; restam 2.
    const f = franquiaDaForma(c.formas.completar, 'graph', pouca)!;
    expect(f.naoCabe).toBe(true);
    expect(f.texto).toBe('Dá para criar 3 das 9.');
    expect(f.detalhe).toContain('Restam 2 imagens e 60 s de vídeo neste mês');
    expect(f.detalhe).toContain('As outras 6 seguem a forma de baixo');
  });

  it('"A IA cria N" na conferência do material (PC20, parte 3): pela forma escolhida, só com o que ela cria', () => {
    const c = formasDoPedido(conferencia(PELO_GRAPH), GRAPH, escolha());
    expect(fraseDaCriacao(c.formas.completar)).toBe('A IA cria 2: 1 imagem e 1 vídeo de 6 s.');
    // As formas 1 e 2 não criam; a forma desligada também não; sem a forma escolhida, nada.
    expect(fraseDaCriacao(c.formas.originais)).toBeNull();
    expect(fraseDaCriacao(c.formas.ajustes)).toBeNull();
    expect(fraseDaCriacao({ ...c.formas.completar, disponivel: false })).toBeNull();
    expect(fraseDaCriacao(null)).toBeNull();
    // Depois da frase do material, no mesmo parágrafo.
    const html = sem(
      renderToStaticMarkup(
        createElement(ConferenciaDoMaterial, {
          ids: 'x',
          carga: { tipo: 'ok', c: conferencia(PELO_GRAPH) },
          saida: 'montar_e_pedir',
          enviando: false,
          aoEscolher: nada,
          aoTentar: nada,
          criacao: fraseDaCriacao(c.formas.completar),
        }),
      ),
    );
    expect(html.replaceAll('<!-- -->', '')).toContain('Faltam 2. A IA cria 2: 1 imagem e 1 vídeo de 6 s.</p>');
  });

  it('sem a fonte para criar, as formas 3 a 5 ficam desligadas e dizem o que resolve; as formas 1 e 2 continuam', () => {
    const c = formasDoPedido(conferencia(SEM_FONTE), null, escolha());
    expect([c.formas.originais.disponivel, c.formas.ajustes.disponivel]).toEqual([true, true]);
    expect([c.formas.completar.disponivel, c.formas.misturar.disponivel, c.formas.tudo_ia.disponivel]).toEqual([false, false, false]);
    expect(motivoSemFonte(SEM_FONTE, null)).toBe('conecte o DMS Graph ou informe a chave de IA da empresa, em Contas conectadas.');
    expect(faixaSemFonte(SEM_FONTE, null)?.titulo).toBe('Falta uma fonte para criar');
    // O Graph conectado só para ajustar: pelo motivo do servidor, ou pela situação do Graph que a pessoa vê.
    const soAjustar = { source: null, reason: 'sem_permissao', video: false };
    expect(motivoSemFonte(soAjustar, null)).toMatch(/^libere a criação no cartão do DMS Graph \(Contas conectadas › DMS Graph › "Liberar criar imagem e vídeo"\)/);
    expect(motivoSemFonte(SEM_FONTE, { ...GRAPH!, create: { ...CRIA, image: false } })).toMatch(/^libere a criação/);
    expect(faixaSemFonte(soAjustar, null)?.titulo).toBe('A criação não está liberada no DMS Graph');
    expect(motivoSemFonte({ source: null, reason: 'em_avaliacao', video: false }, null)).toMatch(/^a criação pelo DMS Graph ainda não foi liberada pelo Liame/);
    // Com a fonte, e sem a função, nenhuma faixa.
    expect(faixaSemFonte(PELO_GRAPH, GRAPH)).toBeNull();
    expect(faixaSemFonte({ source: null, reason: 'funcao', video: false }, null)).toBeNull();
  });

  it('a franquia de imagem que acabou desliga as formas 3 a 5 pelo Graph, com o dia em que volta', () => {
    const acabou: GraphDasFormas = { ...GRAPH!, quota: { used: 30, total: 30 } };
    const c = formasDoPedido(conferencia(PELO_GRAPH), acabou, escolha());
    expect(c.formas.completar.disponivel).toBe(false);
    expect(motivoSemFonte(PELO_GRAPH, acabou)).toBe('a franquia de imagem do DMS Graph neste mês acabou. Volta em 01/01/2027. Até lá, só pela chave de IA da empresa, em Contas conectadas.');
    expect(faixaSemFonte(PELO_GRAPH, acabou)?.texto).toContain('Foram 30 de 30 imagens neste mês');
    // Pela chave, a franquia do Graph não importa.
    expect(formasDoPedido(conferencia(PELA_CHAVE), acabou, escolha()).formas.completar.disponivel).toBe(true);
  });

  it('a parte da forma 4 e o "Ajustar também os originais": o que a IA cria e o que o ajuste soma', () => {
    const c = formasDoPedido(conferencia(PELO_GRAPH), GRAPH, escolha());
    expect(fraseDaParte(c.formas.misturar, 50)).toBe('Neste plano, a IA cria 5 das 10 peças. Se o seu material não der, ela cria o resto, nunca o produto.');
    // Quando a parte pede mais do que dá sem o produto, a frase diz por quê.
    expect(fraseDaParte({ ...c.formas.misturar, criadas: 6 }, 75)).toContain('a IA cria 6 das 10 peças: o máximo sem o produto, que ela não cria');
    const com = formasDoPedido(conferencia(PELO_GRAPH), GRAPH, escolha({ ajustar: true })).formas.completar;
    expect(somaDoAjuste(com, c.formas.completar, false)).toBe('Soma 7 imagens da franquia e perto de US$ 0,098 de IA.');
    expect(somaDoAjuste(com, c.formas.completar, true)).toBe('Já está no custo acima.');
    // A direção soma a leitura ao custo de todas as formas.
    expect(formasDoPedido(conferencia(PELO_GRAPH), GRAPH, escolha({ direcao: true })).formas.originais.usd).toBeGreaterThan(c.formas.originais.usd);
  });

  it('o corpo leva só o que a forma usa (V158): a parte só na forma 4, o ajuste só nas 3 e 4 e só marcado', () => {
    expect(corpoDasFormas('originais', 50, true)).toEqual({ ai_level: 'originais' });
    expect(corpoDasFormas('ajustes', 50, true)).toEqual({ ai_level: 'ajustes' });
    expect(corpoDasFormas('completar', 75, true)).toEqual({ ai_level: 'completar', ai_adjust_originals: true });
    expect(corpoDasFormas('completar', 75, false)).toEqual({ ai_level: 'completar' });
    expect(corpoDasFormas('misturar', 25, false)).toEqual({ ai_level: 'misturar', ai_share: 25 });
    expect(corpoDasFormas('tudo_ia', 75, true)).toEqual({ ai_level: 'tudo_ia' });
  });

  it('a recusa do servidor nas formas volta ao campo; a de outro campo, não', () => {
    expect(erroDaForma(problema({ status: 422, errors: [{ path: 'ai_share', message: 'Escolha a parte.' }] }))).toBe('Escolha a parte.');
    expect(erroDaForma(problema({ errors: [{ path: 'ai_level', message: 'Desligada.' }] }))).toBe('Desligada.');
    expect(erroDaForma(problema({ errors: [{ path: 'mix', message: 'Outro.' }] }))).toBeNull();
  });

  it('"A forma de criar" do plano: a frase, a parte e o ajuste; o plano de antes é "Só os originais"', () => {
    expect(formaDoPlano({ ai_level: 'misturar', ai_share: 25, ai_adjust_originals: true })).toEqual({
      nome: 'Originais e criados pela IA',
      texto: 'O seu material e uma parte criada pela IA, para variar. A parte mínima da IA: 1 em 4. O seu material também é ajustado ("Ajustar também os originais").',
    });
    expect(formaDoPlano({ ai_level: 'completar', ai_share: null, ai_adjust_originals: false }).texto).toMatch(/cria o que falta\. O seu material é usado como está\.$/);
    expect(formaDoPlano({ ai_level: undefined }).nome).toBe('Só os originais');
  });
});

const item = (text: string, status: 'segue' | 'nao_da', who: string | null = 'estrategista', note: string | null = null): ContentPlanDirectionItem => ({ text, status, who, reason: status === 'nao_da' ? 'api_nao_publica' : null, note });

function lida(texto: string, mudar: Partial<ContentPlanDirectionReading> = {}): LeituraNaTela {
  return {
    texto,
    r: { id: id(900), status: 'lida', items: [item('Série de 4 semanas', 'segue')], discarded: 0, ai_cost_usd: 0.0064, read_at: '2026-12-14T12:00:00.000Z', expires_at: '2026-12-21T12:00:00.000Z', ...mudar },
  };
}

describe('a direção do plano: a leitura que vale, as frases e o corpo do pedido', () => {
  it('a leitura vale para o MESMO texto (sem os espaços das pontas), com id e dentro dos 7 dias', () => {
    const agora = new Date('2026-12-14T15:00:00.000Z');
    expect(leituraVale(lida('A história do pão'), '  A história do pão \n', agora)).toBe(true);
    expect(leituraVale(lida('A história do pão'), 'A história do pão e da carne', agora)).toBe(false);
    expect(leituraVale(lida('A história do pão'), 'A história do pão', new Date('2026-12-22T00:00:00.000Z'))).toBe(false);
    expect(leituraVale(lida('A história do pão', { id: null, status: 'teto' }), 'A história do pão', agora)).toBe(false);
    expect(leituraVale(null, 'x', agora)).toBe(false);
    expect(textoMudou(lida('A'), 'A ')).toBe(false);
    expect(textoMudou(lida('A'), 'B')).toBe(true);
  });

  it('a conta da leitura e o porquê da leitura que não saiu', () => {
    expect(contaDaLeitura([item('a', 'segue')])).toBe('1 direção: 1 vai seguir e 0 não dá.');
    expect(contaDaLeitura([item('a', 'segue'), item('b', 'segue', 'criativo'), item('c', 'nao_da', null)])).toBe('3 direções: 2 vão seguir e 1 não dá.');
    expect(fraseDaLeituraQueNaoSaiu('instrucao')).toContain('tenta dar ordens à IA');
    expect(fraseDaLeituraQueNaoSaiu('pesquisador_desligado')).toContain('Ligue-o em Sua equipe');
    expect(fraseDaLeituraQueNaoSaiu('qualquer')).toBe('A leitura não saiu. Tente de novo, ou peça o plano sem a direção.');
  });

  it('o corpo: nada sem texto; com texto, a leitura, o modelo e o nome do modelo novo limpo', () => {
    expect(corpoDaDirecao({ texto: '   ', leituraId: id(900), modeloId: id(1), guardarComo: 'x' })).toEqual({});
    expect(corpoDaDirecao({ texto: ' A série ', leituraId: id(900), modeloId: null, guardarComo: '  Dezembro,   a série  ' })).toEqual({
      direction: 'A série',
      direction_reading_id: id(900),
      save_direction_as: 'Dezembro, a série',
    });
    expect(corpoDaDirecao({ texto: 'A', leituraId: null, modeloId: id(1), guardarComo: null })).toEqual({ direction: 'A', direction_model_id: id(1) });
  });

  it('a conferência da tela: guardar o modelo pede o texto e o nome', () => {
    expect(conferirDirecao({ texto: '', guardar: false, nomeGuardar: '' })).toBeNull();
    expect(conferirDirecao({ texto: ' ', guardar: true, nomeGuardar: 'Dezembro' })).toEqual({ campo: 'direcao', texto: GUARDAR_SEM_TEXTO });
    expect(conferirDirecao({ texto: 'A série', guardar: true, nomeGuardar: '   ' })).toEqual({ campo: 'guardar', texto: NOME_DO_MODELO_VAZIO });
    expect(conferirDirecao({ texto: 'A série', guardar: true, nomeGuardar: 'Dezembro' })).toBeNull();
  });

  it('a recusa do servidor vai ao campo certo, e a leitura que não vale mais é lida de novo', () => {
    expect(erroDaDirecao(problema({ errors: [{ path: 'direction_reading_id', message: 'Leia de novo.' }] }))).toEqual({ campo: 'direcao', texto: 'Leia de novo.', lerDeNovo: true });
    expect(erroDaDirecao(problema({ errors: [{ path: 'save_direction_as', message: 'Repetido.' }] }))).toEqual({ campo: 'guardar', texto: 'Repetido.', lerDeNovo: false });
    expect(erroDaDirecao(problema({ status: 404, errors: [{ path: 'direction_model_id', message: 'Sumiu.' }] }))?.campo).toBe('modelo');
    expect(erroDaDirecao(problema({ errors: [{ path: 'mix', message: 'x' }] }))).toBeNull();
  });

  it('o resumo do modelo na lista: uma linha, até 150 letras', () => {
    const r = resumoDoModelo(`Primeira\n\nlinha ${'a'.repeat(300)}`);
    expect(r.startsWith('Primeira linha ')).toBe(true);
    expect(r).toHaveLength(150);
    expect(r.endsWith('…')).toBe(true);
  });
});

const ok = (c: ContentPlanMaterialCheck): CargaDaConferencia => ({ tipo: 'ok', c });
const campo = (mudar: Partial<Parameters<typeof CampoDasFormas>[0]> = {}) =>
  sem(
    renderToStaticMarkup(
      createElement(CampoDasFormas, {
        ids: 'g',
        forma: null,
        parte: 50,
        ajustar: false,
        direcao: false,
        carga: ok(conferencia(PELO_GRAPH)),
        graph: GRAPH,
        erro: null,
        enviando: false,
        aoEscolher: nada,
        aoParte: nada,
        aoAjustar: nada,
        ...mudar,
      }),
    ),
  );

describe('"Como criar as peças?" desenhado', () => {
  it('as cinco formas, nenhuma marcada, cada uma com o rótulo ligado e o custo descrito', () => {
    const html = campo();
    expect(html).toContain('<legend>Como criar as peças?</legend>');
    const radios = [...html.matchAll(/<input type="radio" id="(g-forma-[a-z_]+)"([^>]*)\/>/g)].map((r) => ({ id: r[1]!, atributos: r[2]! }));
    expect(radios.map((r) => /value="([^"]+)"/.exec(r.atributos)?.[1])).toEqual(['originais', 'ajustes', 'completar', 'misturar', 'tudo_ia']);
    for (const r of radios) {
      expect(r.atributos).not.toContain('checked');
      expect(r.atributos).not.toContain('disabled');
      expect(html).toContain(`<label class="opcao" for="${r.id}">`);
      expect(r.atributos).toContain(`aria-describedby="${r.id}-custo `);
    }
    expect(html).toContain('<b>3 · A IA completa o que falta</b>');
    expect(html).toContain('Nas formas 3 a 5, a IA nunca cria');
    // Sem forma escolhida, a linha da franquia do mês.
    expect(html).toContain('A franquia do DMS Graph neste mês: 8 de 30 imagens e 0 de 60 s de vídeo já usados');
  });

  it('sem a fonte, as formas 3 a 5 desligadas com o motivo e a faixa; enquanto a conferência lê, o custo espera', () => {
    const html = campo({ carga: ok(conferencia(SEM_FONTE)), graph: null });
    const desligadas = [...html.matchAll(/<input type="radio" id="g-forma-([a-z_]+)"[^>]*disabled=""/g)].map((r) => r[1]);
    expect(desligadas).toEqual(['completar', 'misturar', 'tudo_ia']);
    expect(html).toContain('Desligada: conecte o DMS Graph ou informe a chave de IA da empresa, em Contas conectadas.');
    expect(html).toContain('<b>Falta uma fonte para criar</b>');
    const lendo = campo({ carga: { tipo: 'lendo' } });
    expect(lendo.match(/O custo aparece com a conferência do material\./g)).toHaveLength(5);
    expect(lendo).not.toContain('disabled=""');
  });

  it('a forma 4 escolhida: a parte logo abaixo dela (Metade marcada), a frase e o "Ajustar também os originais"', () => {
    const html = campo({ forma: 'misturar' });
    expect(html).toMatch(/<input type="radio" id="g-forma-misturar"[^>]*checked=""/);
    expect(html).toContain('A parte criada pela IA, no mínimo');
    expect(html).toContain('<button type="button" aria-pressed="true">Metade</button>');
    expect(html).toContain('Neste plano, a IA cria 5 das 10 peças.');
    expect(html).toContain('<b>Ajustar também os originais</b>');
    expect(html.indexOf('A parte criada pela IA')).toBeGreaterThan(html.indexOf('id="g-forma-misturar"'));
    expect(html.indexOf('A parte criada pela IA')).toBeLessThan(html.indexOf('id="g-forma-tudo_ia"'));
    // A forma 5 não tem parte nem ajuste.
    expect(campo({ forma: 'tudo_ia' })).not.toContain('Ajustar também os originais</b>');
  });

  it('o erro da forma fica no campo e descreve os rádios', () => {
    const html = campo({ erro: 'Escolha como criar as peças.' });
    expect(html).toContain('<p class="campo-erro" id="g-e-forma">Escolha como criar as peças.</p>');
    expect(html).toMatch(/aria-describedby="g-forma-originais-custo g-forma-dica g-e-forma"/);
  });
});

describe('a gaveta "Planejar conteúdo" com as formas e a direção', () => {
  const base = { brandId: MARCA, hoje: '2026-12-14', vigente: null, base: null, podeVerMarca: false, aoFechar: nada, aoPedir: nada };

  it('com as duas funções: as cinco formas no lugar dos dois níveis, e a direção logo depois', () => {
    const html = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { ...base, criacaoIa: true, formasLigadas: true })));
    expect(html).toContain('<legend>Como criar as peças?</legend>');
    expect(html).not.toContain('Como a IA pode usar o seu material?');
    expect(html).toContain('A direção do plano <span class="campo-dica">(opcional)</span>');
    expect(html).toContain('<label for="');
    expect(html).toMatch(/<textarea class="input" id="[^"]+-direcao" data-campo="direcao" maxLength="4000" rows="6"/);
    expect(html).toContain('0 de 4.000 letras');
    expect(html).toContain('Ver o que o Liame entendeu');
    expect(html).toContain('Guardar esta direção como modelo da marca');
    expect(html).toContain('O texto é dado, nunca ordem');
    expect(html.indexOf('A direção do plano')).toBeGreaterThan(html.indexOf('Como criar as peças?'));
  });

  it('sem a `criacao_ia`: a direção sem as formas; sem a `formas_e_direcao`: a gaveta de antes', () => {
    const soDirecao = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { ...base, formasLigadas: true })));
    expect(soDirecao).toContain('A direção do plano');
    expect(soDirecao).not.toContain('Como criar as peças?');
    expect(soDirecao).not.toContain('Como a IA pode usar o seu material?');
    const antes = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { ...base, criacaoIa: true })));
    expect(antes).toContain('Como a IA pode usar o seu material?');
    expect(antes).not.toContain('A direção do plano');
    expect(antes).not.toContain('Como criar as peças?');
  });
});

describe('"O que o plano cobre" com a forma e a direção', () => {
  const zerada = Object.fromEntries(ORIGENS.map((o) => [o, 0])) as Cobertura['origem'];
  const c: Cobertura = { total: 1, objetivo: { nome: 'Divulgar um produto', mede: null, metricas: [] }, origem: { ...zerada, marca: 1 }, formatos: [], produtos: [], semProduto: 1, datas: [] };
  const plano = (direction: ContentPlan['direction']) => ({ ai_level: 'completar', ai_share: null, ai_adjust_originals: true, direction });

  it('a forma do pedido e a lista conferida da direção, com o modelo; o texto da direção não aparece', () => {
    const html = sem(
      renderToStaticMarkup(
        createElement(OQueOPlanoCobre, {
          c,
          plano: plano({ text: 'O TEXTO INTEIRO', model_name: 'Dezembro', items: [item('Série de 4 semanas', 'segue', 'criativo'), item('Publicar no TikTok', 'nao_da', null, 'O Liame não publica no TikTok.')] }),
        }),
      ),
    );
    expect(html).toContain('A forma de criar');
    expect(html).toContain('<b>A IA completa o que falta.</b> O seu material como está, e a IA cria o que falta. O seu material também é ajustado');
    expect(html).toContain('Do modelo da marca &quot;Dezembro&quot;.');
    expect(html).toContain('2 direções: 1 vai seguir e 1 não dá.');
    expect(html).toContain('Vai seguir · Criativo');
    expect(html).toContain('O Liame não publica no TikTok.');
    expect(html).not.toContain('O TEXTO INTEIRO');
  });

  it('sem direção, a frase; sem a função, nenhuma das duas partes', () => {
    expect(sem(renderToStaticMarkup(createElement(OQueOPlanoCobre, { c, plano: plano(null) })))).toContain('Sem direção: o plano segue o raio-x da marca, o objetivo e o destaque.');
    const sem18 = sem(renderToStaticMarkup(createElement(OQueOPlanoCobre, { c })));
    expect(sem18).not.toContain('A forma de criar');
    expect(sem18).not.toContain('A direção do plano');
  });

  it('a franquia do DMS Graph (PC20, parte 3; D-PC-89): o que o plano criou contra o que restava no pedido', () => {
    const fmt = (formato: string, criado: number) => ({ formato, nome: formato, n: criado + 1, origem: { ...zerada, criado, marca: 1 } });
    const comCriadas: Cobertura = { ...c, total: 5, formatos: [fmt('foto', 2), fmt('reels', 1)] };
    const ver = (create_source: ContentPlan['create_source']) =>
      sem(renderToStaticMarkup(createElement(OQueOPlanoCobre, { c: comCriadas, plano: { ...plano(null), create_source } }))).replaceAll('<!-- -->', '');

    const graph = ver({ source: 'graph', quota: { images: 10, seconds: 60 } });
    expect(graph).toContain('A franquia do DMS Graph');
    expect(graph).toContain('<b>Imagens</b> · este plano: 2</span><span>2 de 10</span>');
    expect(graph).toContain('aria-label="2 das 10 imagens que restavam no pedido"');
    expect(graph).toContain('width:20%');
    expect(graph).toContain('Restavam 10 imagens quando o plano foi pedido, divididas com o Regem e com a edição de foto.');
    expect(graph).toContain('<b>Vídeo</b> · este plano: 6 s</span><span>6 de 60 s</span>');
    expect(graph).toContain('Restavam 60 s quando o plano foi pedido.');
    expect(graph).not.toContain('não respondeu');

    // O Graph não respondeu no pedido: o que o plano criou, sem a conta da franquia.
    const semLeitura = ver({ source: 'graph', quota: null });
    expect(semLeitura).toContain('<b>Imagens</b> · este plano: 2</span><span>2 imagens</span>');
    expect(semLeitura).toContain('O DMS Graph não respondeu quando o plano foi pedido: a franquia foi conferida a cada criação.');
    // Sem a franquia lida, a linha não tem a barra (a legenda das origens, mais acima, tem a cor do "criado").
    expect(semLeitura).not.toContain('imagens criadas pelo plano"');
    expect(semLeitura).not.toContain('das 10 imagens');

    // Pela chave da empresa, uma frase, sem a franquia; o plano que não cria, nada.
    const chave = ver({ source: 'chave', quota: null });
    expect(chave).toContain('A criação pela chave da empresa');
    expect(chave).toContain('Pela chave de IA da empresa: 2 imagens e 6 s. Não usa a franquia do DMS Graph; vale o preço do provedor da chave.');
    expect(ver(undefined)).not.toContain('p51-cb-franq');
  });
});

describe('a folha do plano: as peças das formas e da direção quebram a linha no estreito', () => {
  const FOLHA = readFileSync(join(__dirname, '..', 'src', 'styles', 'plano-conteudo.css'), 'utf8');
  const regra = (seletor: string): string => {
    const linha = FOLHA.split('\n').find((l) => l.startsWith(`${seletor} {`));
    if (!linha) throw new Error(`a regra ${seletor} não está na folha`);
    return linha;
  };

  it('nada rola para o lado: as caixas encolhem e o texto quebra a palavra', () => {
    for (const s of ['.p51-forma', '.p51-forma-extra', '.p51-modelo', '.p51-lida li', '.p51-g-sec', '.p51-nunca']) expect(regra(s)).toContain('min-width: 0');
    for (const s of ['.p51-franq p', '.p51-lida li > b', '.p51-modelo > p', '.opcao-txt .p51-custo-op']) expect(regra(s)).toContain('overflow-wrap: anywhere');
    expect(regra('.p51-forma-extra .seg button')).toContain('white-space: normal');
    expect(regra('.p51-direcao textarea.input')).toContain('max-width: 100%');
  });
});
