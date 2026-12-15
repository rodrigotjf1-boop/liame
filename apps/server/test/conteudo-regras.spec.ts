import { describe, expect, it } from 'vitest';
import { type ContextoDasRegras, conferirItens, diasEntre, type ItemProposto } from '../src/conteudo/regras.js';

// Plano de conteúdo, PC5, parte 1 (seção 7.3): as regras R1 a R7 que o código confere antes de a pessoa ver o calendário.

const item = (o: Partial<ItemProposto> = {}): ItemProposto => ({
  day: '2026-12-01',
  time: '18:00',
  format: 'foto',
  pillar: 'produto',
  photoId: 'foto-1',
  photoToProduce: false,
  productCode: null,
  dateRef: null,
  hashtags: 2,
  ...o,
});
const ctx = (o: Partial<ContextoDasRegras> = {}): ContextoDasRegras => ({
  from: '2026-12-01',
  to: '2026-12-07',
  quotaLeft: null,
  cap: { feed: 1, stories: 3, feedGapMin: 180 },
  scheduled: [],
  photosUsed: new Map(),
  productsForSale: null,
  datesAllowed: new Set(),
  mix: { reels: 2, carrossel: 1, foto: 3, story: 5 },
  ...o,
});
const regra = (r: ReturnType<typeof conferirItens>[number], rule: string) => r.checks.find((c) => c.rule === rule)!;

describe('as regras do plano de conteúdo (PC5, parte 1)', () => {
  it('um item bom passa em todas; a hora fora da janela cai na R1', () => {
    const [bom] = conferirItens([item()], ctx());
    expect(bom!.ok).toBe(true);
    expect(bom!.checks.map((c) => c.rule)).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
    const [cedo] = conferirItens([item({ time: '07:30' })], ctx());
    expect(regra(cedo!, 'R1')).toMatchObject({ ok: false, note: 'Fora da janela: o post sai entre 8h e 22h' });
  });

  it('R2: o teto do dia (com o que já está agendado), o espaço no feed, a cota e as hashtags', () => {
    const r = conferirItens([item({ time: '12:00' }), item({ time: '20:00', photoId: 'foto-2' })], ctx({ scheduled: [{ day: '2026-12-01', time: '09:00', format: 'feed' }] }));
    // O dia já tinha um post do feed e o teto é 1: os dois caem; o segundo conta o primeiro também.
    expect(regra(r[0]!, 'R2').ok).toBe(false);
    expect(regra(r[1]!, 'R2').note).toContain('já há 2 post(s) do feed');
    // O espaço: com o teto 2, o segundo a 2 horas do primeiro cai pelo espaço de 3 horas.
    const perto = conferirItens([item({ time: '12:00' }), item({ time: '14:00', photoId: 'foto-2' })], ctx({ cap: { feed: 2, stories: 3, feedGapMin: 180 } }));
    expect(regra(perto[1]!, 'R2').note).toContain('a menos de 3 h');
    // A cota da Meta e as hashtags.
    expect(regra(conferirItens([item()], ctx({ quotaLeft: 0 }))[0]!, 'R2').note).toContain('cota da Meta');
    expect(regra(conferirItens([item({ hashtags: 6 })], ctx())[0]!, 'R2').note).toContain('6 hashtags');
    // Os Stories têm o teto deles.
    const stories = conferirItens(Array.from({ length: 4 }, (_, i) => item({ format: 'story', time: `1${i}:00`, photoId: `foto-${i}` })), ctx({ mix: { reels: 0, carrossel: 0, foto: 0, story: 4 } }));
    expect(stories.map((s) => regra(s, 'R2').ok)).toEqual([true, true, true, false]);
  });

  it('R3: o formato que passa do mix pedido; R4: a foto usada há menos de 21 dias e a repetida no plano', () => {
    const r3 = conferirItens([item({ format: 'reels' }), item({ format: 'reels', day: '2026-12-02', photoId: 'foto-2' }), item({ format: 'reels', day: '2026-12-03', photoId: 'foto-3' })], ctx());
    expect(regra(r3[1]!, 'R3').ok).toBe(true);
    expect(regra(r3[2]!, 'R3')).toMatchObject({ ok: false, note: 'Passou do mix: 3 de 2 reels' });
    const r4 = conferirItens([item(), item({ day: '2026-12-05' })], ctx({ photosUsed: new Map([['foto-1', '2026-11-20']]) }));
    expect(regra(r4[0]!, 'R4').ok).toBe(false);
    expect(regra(r4[1]!, 'R4').ok).toBe(false);
    const livre = conferirItens([item()], ctx({ photosUsed: new Map([['foto-1', '2026-11-01']]) }));
    expect(regra(livre[0]!, 'R4').ok).toBe(true);
    expect(diasEntre('2026-11-01', '2026-12-01')).toBe(30);
  });

  it('R5: sem foto e sem "Foto a produzir"; R6: data sem fonte; R7: produto pausado e cardápio ainda não lido', () => {
    expect(regra(conferirItens([item({ photoId: null })], ctx())[0]!, 'R5').ok).toBe(false);
    expect(regra(conferirItens([item({ photoId: null, photoToProduce: true })], ctx())[0]!, 'R5').ok).toBe(true);
    expect(regra(conferirItens([item({ dateRef: 'pulso:feriado-x' })], ctx())[0]!, 'R6').ok).toBe(false);
    expect(regra(conferirItens([item({ dateRef: 'pulso:feriado-x' })], ctx({ datesAllowed: new Set(['pulso:feriado-x']) }))[0]!, 'R6').ok).toBe(true);
    expect(regra(conferirItens([item({ productCode: 'trio-08' })], ctx({ productsForSale: new Set(['batata-g']) }))[0]!, 'R7').ok).toBe(false);
    expect(regra(conferirItens([item({ productCode: 'trio-08' })], ctx())[0]!, 'R7').note).toContain('ainda não é lido');
  });

  it('R9 (PC20; D-PC-86): a IA cria só na forma que cria, nos pilares data e comunidade, sem produto e no formato da fonte', () => {
    const criado = (o: Partial<ItemProposto> = {}) => item({ pillar: 'data', photoId: null, photoToProduce: true, aiCreate: true, ...o });
    const cria = ctx({ creation: { formats: ['foto', 'story'] } });
    const [bom] = conferirItens([criado()], cria);
    expect(bom!.ok).toBe(true);
    expect(regra(bom!, 'R9')).toMatchObject({ ok: true, note: 'Criada pela IA (data ou comunidade, sem produto)' });
    expect(conferirItens([criado({ pillar: 'comunidade', format: 'story' })], cria)[0]!.ok).toBe(true);
    // O item sem a criação não ganha a R9: as sete de antes, como antes.
    expect(conferirItens([item()], cria)[0]!.checks.map((c) => c.rule)).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
    expect(regra(conferirItens([criado()], ctx())[0]!, 'R9')).toMatchObject({ ok: false, note: 'A forma do plano não cria com IA' });
    for (const pillar of ['produto', 'oferta', 'bastidor', 'prova'] as const) {
      expect(regra(conferirItens([criado({ pillar })], cria)[0]!, 'R9')).toMatchObject({ ok: false, note: 'A IA cria só nos pilares data e comunidade' });
    }
    expect(regra(conferirItens([criado({ productCode: 'trio-08' })], cria)[0]!, 'R9')).toMatchObject({ ok: false, note: 'A IA nunca cria o produto: ele vem da foto real' });
    expect(regra(conferirItens([criado({ format: 'reels' })], cria)[0]!, 'R9')).toMatchObject({ ok: false, note: 'A IA não cria este formato neste plano' });
    expect(conferirItens([criado({ format: 'reels' })], ctx({ creation: { formats: ['foto', 'story', 'reels'] } }))[0]!.ok).toBe(true);
    expect(regra(conferirItens([criado({ format: 'carrossel' })], cria)[0]!, 'R9').ok).toBe(false);
  });
});
