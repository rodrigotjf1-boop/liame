import { BRAND_PHOTO_LIMITS, BRAND_PHOTO_QUALITY } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { FLAG_DO_PLANO_DE_CONTEUDO } from '../src/conteudo/conteudo.service.js';
import { type ContextoDasRegras, conferirItens, DIAS_SEM_REPETIR_FOTO, type ItemProposto } from '../src/conteudo/regras.js';
import { analisarImagem, type FotoAnalisada } from '../src/fotos/analise-da-foto.js';
import { aindaConferindo, MINUTOS_CONFERINDO, VEZ_DA_BIBLIOTECA, VEZ_DO_ENVIO } from '../src/fotos/biblioteca.js';
import {
  avisosDaQualidade,
  comoFoi,
  FLAG_DA_BIBLIOTECA,
  gruposDasQuaseIguais,
  LIMIAR_DA_PARTE_CLARA,
  listaDoPostgres,
  luzDoCinza,
  motivosDeLado,
  NITIDEZ_MINIMA,
  nitidezDoCinza,
  pedacosDoPhash,
  quaseIguais,
  umaPorGrupo,
  voltaEm,
} from '../src/fotos/qualidade.js';
import { CENAS, fotoGerada, lisa, pelaWhatsApp, reduzida } from './helpers/fotos-geradas.js';

// A biblioteca de Fotos por código (PC3, parte 1; `plano-conteudo.md` §6.1 e §12.6; D-PC-37), sem banco: a análise de
// cada foto pelas contas do servidor, com as fotos geradas pelo sharp da medida (as quatro cenas, a exposição em pontos,
// o desfoque e o tremido; nada do Instagram nem de cliente, nada gerado por IA): a escura pela parte mais clara, a tremida
// pela nitidez, a pequena pela largura (ERR-152), o vídeo só com a luz; o quase igual pela régua da PC2 (a mesma foto
// salva de novo, a do WhatsApp, as fotos diferentes); os pedaços do pHash que o banco usa para achar as candidatas; os
// grupos; o descanso dos 21 dias (os sete dias da semana e a virada do mês); "foi bem / foi mal"; e a R4 com o grupo.

const analisada = new Map<string, Promise<FotoAnalisada>>();
/** A análise de uma foto gerada, uma vez por arquivo (cada uma passa pelo sharp como no worker). */
function analise(chave: string, gerar: () => Promise<Buffer>, comNitidez = true): Promise<FotoAnalisada> {
  if (!analisada.has(chave)) analisada.set(chave, gerar().then((b) => analisarImagem(b, comNitidez)));
  return analisada.get(chave)!;
}
const avisos = (a: FotoAnalisada, largura = 1638) => avisosDaQualidade({ clara: a.luzClara, nitidez: a.nitidez, largura, video: false });

describe('A biblioteca de Fotos por código: a qualidade de cada foto (PC3, parte 1)', () => {
  it('a régua é a do contrato, e a função é a do plano de conteúdo', () => {
    expect(LIMIAR_DA_PARTE_CLARA).toBe(BRAND_PHOTO_QUALITY.lightHighMin);
    expect(NITIDEZ_MINIMA).toBe(BRAND_PHOTO_QUALITY.sharpnessMin);
    expect(DIAS_SEM_REPETIR_FOTO).toBe(BRAND_PHOTO_QUALITY.restDays);
    expect(FLAG_DA_BIBLIOTECA).toBe(FLAG_DO_PLANO_DE_CONTEUDO);
  });

  it('a luz: a escura é a em que nem a parte mais clara chega a 40 de 100, nas quatro cenas', async () => {
    for (const cena of CENAS) {
      const certa = await analise(`${cena}:0`, () => fotoGerada(cena));
      const meio = await analise(`${cena}:-0.5`, () => fotoGerada(cena, { pontos: -0.5 }));
      const tres = await analise(`${cena}:-3`, () => fotoGerada(cena, { pontos: -3 }));
      expect(avisos(certa), cena).not.toContain('escura');
      expect(avisos(meio), cena).not.toContain('escura');
      expect(avisos(tres), cena).toContain('escura');
      expect(certa.luzClara, cena).toBeGreaterThan(50);
      expect(tres.luzClara, cena).toBeLessThan(LIMIAR_DA_PARTE_CLARA);
    }
    // O lanche no fundo escuro bem exposto (o jeito da marca do piloto) tem a média baixa e não é escuro: a média não decide.
    const escuro = await analise('escuro:0', () => fotoGerada('escuro'));
    expect(escuro.luzMedia).toBeLessThan(25);
    expect(avisos(escuro)).not.toContain('escura');
  }, 120_000);

  it('a nitidez: a nítida e a de até 1,5 px de desfoque passam; a de 3 px e a tremida por 17 px ficam abaixo de 0,55', async () => {
    for (const cena of CENAS) {
      for (const desfoque of [0, 0.75, 1.5]) {
        const a = await analise(`${cena}:g${desfoque}`, () => fotoGerada(cena, { desfoque }));
        expect(a.nitidez, `${cena} ${desfoque}`).toBeGreaterThanOrEqual(NITIDEZ_MINIMA);
        expect(avisos(a), `${cena} ${desfoque}`).not.toContain('tremida');
      }
      const borrada = await analise(`${cena}:g3`, () => fotoGerada(cena, { desfoque: 3 }));
      const tremida = await analise(`${cena}:t17`, () => fotoGerada(cena, { tremido: 17 }));
      expect(avisos(borrada), cena).toContain('tremida');
      expect(avisos(tremida), cena).toContain('tremida');
    }
  }, 180_000);

  it('a imagem lisa não tem como ser medida: fica sem o aviso de tremida', async () => {
    const a = await analisarImagem(await lisa(), true);
    expect(a.nitidez).toBeNull();
    expect(avisos(a, 1200)).not.toContain('tremida');
    // As contas puras: sem pixels, nada.
    expect(luzDoCinza(new Uint8Array(0))).toBeNull();
    expect(nitidezDoCinza(new Uint8Array(4), 2, 2)).toBeNull();
  }, 60_000);

  it('o tamanho pela largura da cópia, como o Instagram mostra (ERR-152): um caso de cada orientação', () => {
    const boa = { clara: 80, nitidez: 0.8, video: false };
    // Em pé de 1.000 × 1.250: avisa; a quadrada de 1.080: não; a deitada de 1.600 × 900: não (sai com 1.080 de largura).
    expect(avisosDaQualidade({ ...boa, largura: 1000 })).toEqual(['pequena']);
    expect(avisosDaQualidade({ ...boa, largura: BRAND_PHOTO_LIMITS.instagramWidth })).toEqual([]);
    expect(avisosDaQualidade({ ...boa, largura: 1600 })).toEqual([]);
  });

  it('o vídeo: só a luz da capa (a nitidez de um quadro com movimento e o tamanho do vídeo não avisam)', () => {
    expect(avisosDaQualidade({ clara: 20, nitidez: 0.1, largura: 480, video: true })).toEqual(['escura']);
    expect(avisosDaQualidade({ clara: 80, nitidez: 0.1, largura: 480, video: true })).toEqual([]);
  });

  it('a foto pequena gerada (900 px de largura) mede nítida e avisa só o tamanho', async () => {
    const a = await analise('escuro:900', async () => reduzida(await fotoGerada('escuro'), 900));
    expect(a.nitidez!).toBeGreaterThanOrEqual(NITIDEZ_MINIMA);
    expect(avisos(a, 900)).toEqual(['pequena']);
  }, 60_000);
});

describe('A foto quase igual, pela régua da PC2 (PC3, parte 1)', () => {
  it('a mesma foto salva de novo e a do WhatsApp são quase iguais; as fotos diferentes, não', async () => {
    for (const cena of ['escuro', 'claro', 'arte'] as const) {
      const a = await analise(`${cena}:0`, () => fotoGerada(cena));
      const whatsapp = await analise(`${cena}:whatsapp`, async () => pelaWhatsApp(await fotoGerada(cena)));
      const de1080 = await analise(`${cena}:1080`, async () => reduzida(await fotoGerada(cena), 1080));
      expect(quaseIguais(a, whatsapp), cena).not.toBeNull();
      expect(quaseIguais(a, de1080), cena).not.toBeNull();
    }
    const pares: Array<[string, () => Promise<Buffer>, string, () => Promise<Buffer>]> = [
      ['escuro:0', () => fotoGerada('escuro'), 'outro_lanche', () => fotoGerada('outro_lanche')],
      ['claro:0', () => fotoGerada('claro'), 'outra_batata', () => fotoGerada('outra_batata')],
      ['arte:0', () => fotoGerada('arte'), 'arte_azul', () => fotoGerada('arte_azul')],
      ['escuro:0', () => fotoGerada('escuro'), 'claro:0', () => fotoGerada('claro')],
    ];
    for (const [ca, ga, cb, gb] of pares) expect(quaseIguais(await analise(ca, ga), await analise(cb, gb)), `${ca} × ${cb}`).toBeNull();
  }, 180_000);

  it('os pedaços do pHash: duas imagens com até 4 bits de diferença sempre dividem um pedaço no mesmo lugar', () => {
    let s = 12345;
    const aleatorio = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const hex = (bits: bigint) => bits.toString(16).padStart(16, '0');
    const sorteado = () => (BigInt(Math.floor(aleatorio() * 2 ** 32)) << 32n) | BigInt(Math.floor(aleatorio() * 2 ** 32));
    const falhas: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const a = sorteado();
      let b = a;
      const trocas = i % 5;
      const usados = new Set<number>();
      while (usados.size < trocas) usados.add(Math.floor(aleatorio() * 64));
      for (const bit of usados) b ^= 1n << BigInt(bit);
      const pa = pedacosDoPhash(hex(a))!;
      const pb = pedacosDoPhash(hex(b))!;
      if (!pa.some((p) => pb.includes(p))) falhas.push(`${hex(a)} × ${hex(b)}`);
    }
    expect(falhas).toEqual([]);
    // Com 5 bits, um em cada pedaço, nenhum pedaço fica igual: é o limite da régua (até 4 bits).
    const a = 0n;
    const b = (1n << 63n) | (1n << 50n) | (1n << 37n) | (1n << 24n) | (1n << 11n);
    const pa = pedacosDoPhash(hex(a))!;
    const pb = pedacosDoPhash(hex(b))!;
    expect(pa.some((p) => pb.includes(p))).toBe(false);
    // O lugar entra no pedaço: o mesmo valor em outro lugar não é candidato; e a lista vai num parâmetro só.
    expect(new Set(pa).size).toBe(5);
    expect(pedacosDoPhash('nao-e-hex-xxxxxx')).toBeNull();
    expect(listaDoPostgres([1, 8193, 16384])).toBe('{1,8193,16384}');
  });

  it('os grupos: a quase igual da quase igual entra no mesmo grupo, que é o menor id', () => {
    const g = gruposDasQuaseIguais([
      ['019a-c', '019a-b'],
      ['019a-b', '019a-a'],
      ['019a-e', '019a-d'],
    ]);
    expect(g.get('019a-c')).toBe('019a-a');
    expect(g.get('019a-b')).toBe('019a-a');
    expect(g.get('019a-a')).toBe('019a-a');
    expect(g.get('019a-e')).toBe('019a-d');
    expect(g.has('019a-z')).toBe(false);
    // O par marcado "não é igual" quem chama tira antes: sem ele, a corrente se parte.
    expect(gruposDasQuaseIguais([['019a-c', '019a-b']]).get('019a-a')).toBeUndefined();
  });

  it('o carrossel leva uma foto de cada grupo, nenhuma do grupo da foto do item', () => {
    const lista = [
      { id: 'a', grupo: 'G1' },
      { id: 'b', grupo: null },
      { id: 'c', grupo: 'G1' },
      { id: 'd', grupo: 'G2' },
      { id: 'e', grupo: 'G3' },
    ];
    expect(umaPorGrupo(lista, ['G3']).map((f) => f.id)).toEqual(['a', 'b', 'd']);
  });
});

describe('O descanso dos 21 dias e "foi bem / foi mal" (PC3, parte 1)', () => {
  it('volta 21 dias depois do último uso do grupo, em qualquer dia da semana e na virada do mês', () => {
    // Os sete dias de uma semana (de segunda a domingo): o dia da semana não muda a conta.
    for (let d = 0; d < 7; d++) {
      const dia = new Date(Date.parse('2026-11-23T12:00:00Z') + d * 86_400_000).toISOString().slice(0, 10);
      const volta = new Date(Date.parse(`${dia}T12:00:00Z`) + 21 * 86_400_000).toISOString().slice(0, 10);
      const vespera = new Date(Date.parse(`${volta}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
      expect(voltaEm(dia, dia), dia).toBe(volta);
      expect(voltaEm(dia, vespera), dia).toBe(volta);
      expect(voltaEm(dia, volta), dia).toBeNull();
    }
    expect(voltaEm('2026-11-30', '2026-12-01')).toBe('2026-12-21');
    expect(voltaEm('2026-12-31', '2027-01-01')).toBe('2027-01-21');
    expect(voltaEm('2027-02-07', '2027-02-10')).toBe('2027-02-28');
    expect(voltaEm('2028-02-08', '2028-02-10')).toBe('2028-02-29');
    // O uso agendado para depois de hoje também prende (a R4 conta o agendado).
    expect(voltaEm('2026-12-05', '2026-11-30')).toBe('2026-12-26');
    expect(voltaEm(null, '2026-11-30')).toBeNull();
  });

  it('foi bem: a última medida do plano acima da conta; foi mal: abaixo; nada a dizer nos outros', () => {
    expect(comoFoi([])).toBeNull();
    expect(comoFoi([{ dia: '2026-11-01', resultado: null }])).toBeNull();
    expect(comoFoi([{ dia: '2026-11-01', resultado: 'acima' }])).toBe('bem');
    expect(comoFoi([{ dia: '2026-11-01', resultado: 'abaixo' }])).toBe('mal');
    // A última decide, na ordem dos dias (não da lista).
    expect(comoFoi([{ dia: '2026-11-20', resultado: 'abaixo' }, { dia: '2026-10-01', resultado: 'acima' }])).toBe('mal');
    expect(comoFoi([{ dia: '2026-10-01', resultado: 'abaixo' }, { dia: '2026-11-20', resultado: 'acima' }])).toBe('bem');
    // Na média por último: nada a dizer, mesmo com um "acima" antes.
    expect(comoFoi([{ dia: '2026-10-01', resultado: 'acima' }, { dia: '2026-11-20', resultado: 'na_media' }])).toBeNull();
    // Sem número, sem a base, medindo e sem medida não contam: vale a última decidida.
    expect(
      comoFoi([
        { dia: '2026-10-01', resultado: 'acima' },
        { dia: '2026-11-20', resultado: 'sem_numero' },
        { dia: '2026-11-25', resultado: 'esperando' },
        { dia: '2026-11-26', resultado: 'sem_media' },
        { dia: '2026-11-27', resultado: null },
      ]),
    ).toBe('bem');
  });
});

describe('A R4 com o grupo das quase iguais (PC3, parte 1; D-PC-37)', () => {
  const A = '019a0000-0000-7000-8000-00000000000a';
  const B = '019a0000-0000-7000-8000-00000000000b';
  const C = '019a0000-0000-7000-8000-00000000000c';
  const item = (day: string, photoId: string | null): ItemProposto => ({ day, time: '18:00', format: 'foto', pillar: 'produto', photoId, photoToProduce: false, productCode: null, dateRef: null, hashtags: 0 });
  const ctx = (o: Partial<ContextoDasRegras> = {}): ContextoDasRegras => ({
    from: '2026-12-01',
    to: '2026-12-30',
    quotaLeft: null,
    cap: { feed: 3, stories: 3, feedGapMin: 60 },
    scheduled: [],
    photosUsed: new Map(),
    productsForSale: null,
    datesAllowed: new Set(),
    mix: { reels: 0, carrossel: 0, foto: 5, story: 0 },
    ...o,
  });
  const r4 = (c: ReturnType<typeof conferirItens>[number]) => c.checks.find((k) => k.rule === 'R4')!;

  it('duas quase iguais do mesmo grupo a menos de 21 dias no plano: a segunda não passa; sem o grupo, as duas passam', () => {
    const itens = [item('2026-12-02', A), item('2026-12-12', B), item('2026-12-23', C)];
    const comGrupo = conferirItens(itens, ctx({ photoGroup: new Map([[A, A], [B, A], [C, A]]) }));
    expect(r4(comGrupo[0]!).ok).toBe(true);
    expect(r4(comGrupo[1]!)).toEqual({ rule: 'R4', ok: false, note: 'A mesma foto, ou uma quase igual, em menos de 21 dias' });
    // A terceira, 21 dias depois da primeira (a segunda não entrou no plano, mas a conta guarda o dia dela): não passa.
    expect(r4(comGrupo[2]!).ok).toBe(false);
    const semGrupo = conferirItens(itens, ctx());
    expect(semGrupo.map((c) => r4(c).ok)).toEqual([true, true, true]);
    // 21 dias entre as duas do grupo: passa.
    const longe = conferirItens([item('2026-12-01', A), item('2026-12-22', B)], ctx({ photoGroup: new Map([[A, A], [B, A]]) }));
    expect(longe.map((c) => r4(c).ok)).toEqual([true, true]);
  });

  it('o último uso do grupo (o que quem monta o contexto já junta) prende a outra; a mensagem diz a quase igual só com grupo', () => {
    const c = conferirItens([item('2026-12-05', B)], ctx({ photosUsed: new Map([[B, '2026-11-30']]), photoGroup: new Map([[B, A]]) }));
    expect(r4(c[0]!)).toEqual({ rule: 'R4', ok: false, note: 'A mesma foto, ou uma quase igual, em menos de 21 dias' });
    const sem = conferirItens([item('2026-12-05', B)], ctx({ photosUsed: new Map([[B, '2026-11-30']]) }));
    expect(r4(sem[0]!)).toEqual({ rule: 'R4', ok: false, note: 'A mesma foto em menos de 21 dias' });
  });
});

describe('A escolha automática do plano deixa de lado a foto com aviso e a que foi mal (PC3, parte 2; D-PC-37)', () => {
  const foto = (o: Partial<Parameters<typeof motivosDeLado>[0]> = {}) => ({ analisada: true, avisos: [] as string[], marcadaBoa: false, veredito: null, ...o });

  it('o aviso da qualidade em aberto deixa de lado: a escura, a tremida e a pequena; a marcada boa volta', () => {
    for (const aviso of ['escura', 'tremida', 'pequena']) expect(motivosDeLado(foto({ avisos: [aviso] }))).toEqual(['aviso']);
    expect(motivosDeLado(foto({ avisos: ['escura', 'tremida'] }))).toEqual(['aviso']);
    expect(motivosDeLado(foto({ avisos: ['escura'], marcadaBoa: true }))).toEqual([]);
    expect(motivosDeLado(foto())).toEqual([]);
  });

  it('a sem análise entra (como antes da PC3), mesmo pequena; a quase igual entra (ela já descansa junto pela R4)', () => {
    expect(motivosDeLado(foto({ analisada: false, avisos: ['pequena'] }))).toEqual([]);
    expect(motivosDeLado(foto({ avisos: ['quase_igual'] }))).toEqual([]);
    // As contas da tela: a foto de 800 px sem análise avisa a pequena, e o plano pode escolhê-la.
    expect(avisosDaQualidade({ clara: null, nitidez: null, largura: 800, video: false })).toEqual(['pequena']);
  });

  it('a que foi mal fica de lado sem prazo, só pelo veredito (a última medida decidida abaixo da conta); a que foi bem, não', () => {
    expect(motivosDeLado(foto({ veredito: 'mal' }))).toEqual(['foi_mal']);
    expect(motivosDeLado(foto({ analisada: false, veredito: 'mal' }))).toEqual(['foi_mal']);
    expect(motivosDeLado(foto({ veredito: 'mal', avisos: ['escura'] }))).toEqual(['aviso', 'foi_mal']);
    // "A foto está boa" é a correção da qualidade, não do resultado: a que foi mal continua de lado.
    expect(motivosDeLado(foto({ veredito: 'mal', avisos: ['escura'], marcadaBoa: true }))).toEqual(['foi_mal']);
    expect(motivosDeLado(foto({ veredito: 'bem' }))).toEqual([]);
    // Só a pessoa a traz de volta: saindo de novo, a última medida decidida (na média ou acima) troca o veredito.
    expect(comoFoi([{ dia: '2026-11-20', resultado: 'na_media' }, { dia: '2026-10-01', resultado: 'abaixo' }])).toBeNull();
    expect(comoFoi([{ dia: '2026-11-20', resultado: 'sem_numero' }, { dia: '2026-10-01', resultado: 'abaixo' }])).toBe('mal');
  });

  it('a ligação espera a conferência da foto que acabou de entrar só por um prazo: a rotina parada não prende a ligação', () => {
    const agora = new Date('2026-12-01T15:00:00Z');
    const entrou = (minutos: number) => new Date(agora.getTime() - minutos * 60_000);
    const nova = { status: 'na_fila', priority: VEZ_DO_ENVIO, attempts: 0, updatedAt: entrou(0) };
    expect(aindaConferindo(nova, agora)).toBe(true);
    expect(aindaConferindo({ ...nova, updatedAt: entrou(MINUTOS_CONFERINDO - 1) }, agora)).toBe(true);
    // Passado o prazo (a rotina da análise parada), a ligação segue: a R4 da própria foto continua valendo.
    expect(aindaConferindo({ ...nova, updatedAt: entrou(MINUTOS_CONFERINDO) }, agora)).toBe(false);
    expect(aindaConferindo({ ...nova, updatedAt: entrou(60 * 24) }, agora)).toBe(false);
    // Só a primeira conferência da entrada: a já lida, a que já tentou, a da biblioteca antiga e a sem análise ligam.
    expect(aindaConferindo({ ...nova, status: 'lida' }, agora)).toBe(false);
    expect(aindaConferindo({ ...nova, attempts: 1 }, agora)).toBe(false);
    expect(aindaConferindo({ ...nova, priority: VEZ_DA_BIBLIOTECA }, agora)).toBe(false);
    expect(aindaConferindo({ status: null, priority: null, attempts: null, updatedAt: null }, agora)).toBe(false);
  });
});
