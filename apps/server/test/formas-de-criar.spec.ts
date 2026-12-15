import { CUSTO_DAS_PARTES_USD, custoDasFormas, type EntradaDasFormas } from '@liame/contracts';
import { describe, expect, it } from 'vitest';

// A conta das cinco formas de criar as peças (PC18; `plano-conteudo.md` §19.2, §19.5 e §19.9; D-PC-84, D-PC-85, D-PC-89 e
// D-PC-96). É a MESMA função na gaveta "Planejar conteúdo" e no servidor (V74), então os números aqui foram feitos à mão,
// peça a peça, e não copiados da saída. O material de exemplo:
//   - foto: 4 pedidas, 3 com a foto da marca, 1 falta (sem material);
//   - reels: 2 pedidos, 1 montado pelo Liame, 1 falta (sem material);
//   - story: 4, todos com a foto da marca no Story.
// São 10 peças, 8 com material e 2 que faltam (20%: "Montar com o que tem"). A base (calendário + textos) é
// 10 × 0,007 + 6 × 0,014 + 4 × 0,008 = US$ 0,186.

const CONFERENCIA: EntradaDasFormas['conferencia'] = {
  formats: [
    { format: 'foto', requested: 4, from_brand: 3, assembled: 0, ai_adjusted: 0, missing: 1, reason: 'sem_material', sources: [{ kind: 'foto', count: 3 }] },
    { format: 'reels', requested: 2, from_brand: 0, assembled: 1, ai_adjusted: 0, missing: 1, reason: 'sem_material', sources: [{ kind: 'trechos_dos_videos', count: 1 }] },
    { format: 'story', requested: 4, from_brand: 4, assembled: 0, ai_adjusted: 0, missing: 0, reason: null, sources: [{ kind: 'foto_no_story', count: 4 }] },
  ],
};

const entrada = (mudar: Partial<EntradaDasFormas> = {}): EntradaDasFormas => ({
  conferencia: CONFERENCIA,
  fonte: 'chave',
  video: true,
  restam: null,
  parte: 50,
  ajustar: false,
  direcao: false,
  ...mudar,
});

describe('o custo e a franquia das cinco formas de criar (PC18)', () => {
  it('as peças, o material, a saída recomendada e a base de cada forma', () => {
    const c = custoDasFormas(entrada());
    expect(c.pecas).toBe(10);
    expect(c.comMaterial).toBe(8);
    expect(c.comecando).toBe(false);
    for (const f of Object.values(c.formas)) {
      expect(f.pecas).toBe(10);
      expect(f.saida).toBe('montar_com_o_que_tem');
    }
  });

  it('"Só os originais": só a base, nada criado nem ajustado, e com 20% faltando nada espera material', () => {
    const f = custoDasFormas(entrada()).formas.originais;
    expect(f).toMatchObject({ disponivel: true, criadas: 0, ajustadas: 0, esperamMaterial: 0, usd: 0.186 });
    expect(f.imagens).toEqual({ pedidas: 0, cabem: 0 });
  });

  it('"Ajustes com IA": as 7 fotos da marca (3 do feed e 4 dos Stories); o Reels montado não se ajusta', () => {
    const f = custoDasFormas(entrada()).formas.ajustes;
    expect(f).toMatchObject({ disponivel: true, criadas: 0, ajustadas: 7, usd: 0.284 });
  });

  it('"Completar com IA": cria só o que falta (1 foto e 1 Reels de 6 s); sem "Ajustar também os originais", nada se ajusta', () => {
    const f = custoDasFormas(entrada()).formas.completar;
    expect(f).toMatchObject({ disponivel: true, criadas: 2, ajustadas: 0, esperamMaterial: 0, usd: 0.227 });
    expect(f.videos).toEqual({ pedidos: 1, cabem: 1, segundos: 6 });
  });

  it('"Completar com IA" com "Ajustar também os originais": soma os 7 ajustes', () => {
    const f = custoDasFormas(entrada({ ajustar: true })).formas.completar;
    expect(f).toMatchObject({ criadas: 2, ajustadas: 7, usd: 0.325 });
  });

  it('"Misturar" com 50%: o que já se cria conta (2) e o resto (3) troca as fotos do feed primeiro, as mais baratas', () => {
    const f = custoDasFormas(entrada({ parte: 50 })).formas.misturar;
    expect(f).toMatchObject({ criadas: 5, ajustadas: 0, usd: 0.269 });
    expect(f.imagens.pedidas).toBe(4);
  });

  it('"Misturar" com "Ajustar também os originais": a foto trocada pela criada não se ajusta (só os 4 Stories)', () => {
    const f = custoDasFormas(entrada({ parte: 50, ajustar: true })).formas.misturar;
    expect(f).toMatchObject({ criadas: 5, ajustadas: 4, usd: 0.325 });
  });

  it('"Tudo com IA": as 10 peças criadas (8 imagens e 2 vídeos), nenhuma ajustada', () => {
    const f = custoDasFormas(entrada()).formas.tudo_ia;
    expect(f).toMatchObject({ criadas: 10, ajustadas: 0, esperamMaterial: 0, usd: 0.352 });
    expect(f.videos).toEqual({ pedidos: 2, cabem: 2, segundos: 12 });
  });

  it('sem a fonte para criar, as formas 3 a 5 ficam desligadas e a conta delas é a dos ajustes', () => {
    const c = custoDasFormas(entrada({ fonte: null, video: false }));
    for (const forma of ['completar', 'misturar', 'tudo_ia'] as const) {
      expect(c.formas[forma]).toMatchObject({ disponivel: false, criadas: 0, ajustadas: 7, usd: 0.284 });
    }
    expect(c.formas.originais.disponivel).toBe(true);
    expect(c.formas.ajustes.disponivel).toBe(true);
  });

  it('sem vídeo na fonte, o Reels que falta espera material e não entra no custo', () => {
    const f = custoDasFormas(entrada({ video: false })).formas.completar;
    expect(f).toMatchObject({ criadas: 1, esperamMaterial: 1, usd: 0.2 });
    expect(f.videos).toEqual({ pedidos: 0, cabem: 0, segundos: 0 });
  });

  it('pelo DMS Graph, a franquia corta: 2 imagens e 6 s cabem; o que faltava e não coube espera material', () => {
    const f = custoDasFormas(entrada({ fonte: 'graph', restam: { imagens: 2, segundos: 6 } })).formas.tudo_ia;
    expect(f.imagens).toEqual({ pedidas: 8, cabem: 2 });
    expect(f.videos).toEqual({ pedidos: 2, cabem: 1, segundos: 6 });
    expect(f).toMatchObject({ criadas: 3, esperamMaterial: 2, usd: 0.241 });
  });

  it('pela chave da empresa não há franquia: tudo cabe mesmo com "restam" informado', () => {
    const f = custoDasFormas(entrada({ fonte: 'chave', restam: { imagens: 0, segundos: 0 } })).formas.tudo_ia;
    expect(f.imagens.cabem).toBe(8);
    expect(f.videos.cabem).toBe(2);
  });

  it('a direção do plano soma a leitura em todas as formas', () => {
    const sem = custoDasFormas(entrada());
    const com = custoDasFormas(entrada({ direcao: true }));
    for (const forma of Object.keys(sem.formas) as (keyof typeof sem.formas)[]) {
      expect(com.formas[forma].usd).toBeCloseTo(sem.formas[forma].usd + CUSTO_DAS_PARTES_USD.leituraDaDirecao, 6);
    }
  });

  it('"Para quem está começando" quando o material cobre menos da metade, e a saída passa a "Montar e pedir"', () => {
    const c = custoDasFormas(
      entrada({
        conferencia: {
          formats: [{ format: 'foto', requested: 6, from_brand: 2, assembled: 0, ai_adjusted: 0, missing: 4, reason: 'sem_material', sources: [{ kind: 'foto', count: 2 }] }],
        },
      }),
    );
    expect(c.comecando).toBe(true);
    expect(c.formas.originais.saida).toBe('montar_e_pedir');
    // Nas formas 1 e 2, com "Montar e pedir", o que falta espera material; a forma 3 cria as 4.
    expect(c.formas.originais.esperamMaterial).toBe(4);
    expect(c.formas.completar).toMatchObject({ criadas: 4, esperamMaterial: 0 });
  });

  it('a falta pela função desligada (Stories) sai do plano: não conta como peça nem espera material', () => {
    const c = custoDasFormas(
      entrada({
        conferencia: {
          formats: [
            { format: 'foto', requested: 2, from_brand: 2, assembled: 0, ai_adjusted: 0, missing: 0, reason: null, sources: [{ kind: 'foto', count: 2 }] },
            { format: 'story', requested: 3, from_brand: 0, assembled: 0, ai_adjusted: 0, missing: 3, reason: 'stories_desligados', sources: [] },
          ],
        },
      }),
    );
    expect(c.pecas).toBe(2);
    expect(c.formas.tudo_ia.criadas).toBe(2);
  });

  it('sem nenhuma peça, nada quebra (a divisão pela parte e pela franquia)', () => {
    const c = custoDasFormas(entrada({ conferencia: { formats: [] }, fonte: 'graph', restam: { imagens: 0, segundos: 0 } }));
    expect(c.pecas).toBe(0);
    expect(c.comecando).toBe(false);
    expect(c.formas.misturar).toMatchObject({ criadas: 0, usd: 0 });
  });
});
