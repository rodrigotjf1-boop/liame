import { BrandDossierContent, type ContentBrandColor, type ContentImageTemplate, VisualIdentity } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { identidadeProposta } from '../src/conteudo/raio-x-imagens.js';
import { hashDoTexto, mudancas, textoDoDossie } from '../src/marca/dossie.js';
import {
  arrumarIdentidade,
  coresParaOsModelos,
  itensDaProposta,
  itensMantidos,
  mesmaIdentidade,
  mesmaProposta,
  mudancasDaIdentidade,
  propostaDoRaioX,
  recusasDaIdentidade,
  vistaDaIdentidade,
} from '../src/marca/identidade-visual.js';

// Plano de conteúdo, PC2, parte 2 (a identidade visual no dossiê; D-PC-31 e D-PC-32; P48, estados 11 e 12), sem banco:
// a proposta tirada do raio-x das imagens (as cores de cada papel, os modelos da marca e as frases de onde veio cada
// coisa), a comparação entre identidades (a régua de refazer a proposta e a de "confirmou como veio"), arrumar e recusar
// o que a pessoa manda (o contraste nunca recusa), a identidade como a tela mostra com o contraste de cada par, o que
// mudou entre versões, o texto da IA que não muda com ela, as cores para os modelos e o contrato (a versão 1 sem a parte).

/** A paleta do P48 (a mesma da parte 1). */
const PALETA: ContentBrandColor[] = [
  { hex: '#1c1a17', name: 'preto', weight_pct: 31, posts: 40 },
  { hex: '#c8232c', name: 'vermelho', weight_pct: 19, posts: 12 },
  { hex: '#f2b233', name: 'mostarda', weight_pct: 16, posts: 10 },
  { hex: '#f4e9d8', name: 'creme', weight_pct: 12, posts: 8 },
  { hex: '#8a4b22', name: 'marrom', weight_pct: 11, posts: 21 },
  { hex: '#ffffff', name: 'branco', weight_pct: 6, posts: 5 },
];

function modelo(description: string, posts: number, comPreco: number, text_place: string, kind = 'modelo'): ContentImageTemplate {
  return {
    kind,
    posts,
    media_ids: Array.from({ length: posts }, (_, i) => `${description.length}-${i}`),
    examples: [],
    reach_median: 500,
    with_text: comPreco,
    with_price: comPreco,
    text_place,
    colors: ['#1c1a17'],
    description,
    note: `${comPreco} dos ${posts} com o preço escrito na arte.`,
  };
}

const MODELOS: ContentImageTemplate[] = [
  modelo('Fundo preto, sem texto', 21, 0, 'sem_texto'),
  modelo('A mesma imagem de novo, fundo preto, texto embaixo', 5, 5, 'embaixo', 'repetido'),
  modelo('Fundo preto, texto embaixo, com preço', 9, 7, 'embaixo'),
  modelo('Cartaz só de texto, fundo creme', 4, 1, 'so_texto'),
  modelo('Fundo vermelho, texto em cima', 3, 0, 'em_cima'),
];

const identidade = () => identidadeProposta(PALETA, MODELOS)!;
const proposta = () => propostaDoRaioX(identidade(), MODELOS);

describe('a proposta do raio-x vira a identidade', () => {
  it('as cores de cada papel e os 3 maiores modelos que se repetem (a mesma imagem de novo não conta), com o nome de começo e o preço na maioria', () => {
    const p = proposta();
    expect(p.colors).toEqual({ background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' });
    expect(p.templates).toEqual([
      { name: 'Fundo preto, sem texto', description: 'Fundo preto, sem texto', text_place: 'sem_texto', with_price: false },
      { name: 'Fundo preto, texto embaixo, com preço', description: 'Fundo preto, texto embaixo, com preço', text_place: 'embaixo', with_price: true },
      { name: 'Cartaz só de texto, fundo creme', description: 'Cartaz só de texto, fundo creme', text_place: 'so_texto', with_price: false },
    ]);
    expect(p.notes).toBe('');
    // A proposta passa no contrato que o banco guarda.
    expect(VisualIdentity.safeParse(p).success).toBe(true);
  });

  it('os itens: as quatro cores (de onde veio cada uma) e um por modelo; com a identidade confirmada, a cor diferente vira "trocar"', () => {
    const itens = itensDaProposta(identidade(), MODELOS, null);
    expect(itens.slice(0, 4)).toEqual([
      { op: 'incluir', text: 'Fundo: #1c1a17 (preto)', before: null, why: 'a cor que mais pesa nas imagens (31% da área)' },
      { op: 'incluir', text: 'Texto: #ffffff (branco)', before: null, why: 'da paleta das imagens (6% da área)' },
      { op: 'incluir', text: 'Destaque e preço: #f2b233 (mostarda)', before: null, why: 'da paleta das imagens (16% da área)' },
      { op: 'incluir', text: 'Faixa: #c8232c (vermelho)', before: null, why: 'da paleta das imagens (19% da área)' },
    ]);
    expect(itens.slice(4).map((i) => [i.op, i.text, i.why])).toEqual([
      ['incluir', 'Modelo: Fundo preto, sem texto', '21 posts parecidos nas imagens. 0 dos 21 com o preço escrito na arte.'],
      ['incluir', 'Modelo: Fundo preto, texto embaixo, com preço', '9 posts parecidos nas imagens. 7 dos 9 com o preço escrito na arte.'],
      ['incluir', 'Modelo: Cartaz só de texto, fundo creme', '4 posts parecidos nas imagens. 1 dos 4 com o preço escrito na arte.'],
    ]);
    const confirmada: VisualIdentity = { ...proposta(), colors: { ...proposta().colors, band: '#b01e2a' } };
    const comConfirmada = itensDaProposta(identidade(), MODELOS, confirmada);
    expect(comConfirmada[3]).toEqual({ op: 'trocar', text: 'Faixa: #c8232c (vermelho)', before: 'Faixa: #b01e2a (vermelho)', why: 'da paleta das imagens (19% da área)' });
    expect(comConfirmada[0]!.op).toBe('incluir');
  });

  it('a cor que a paleta não tem: a de hoje dos modelos do Liame, com o porquê', () => {
    const uma = identidadeProposta([{ hex: '#1c1a17', name: 'preto', weight_pct: 100, posts: 5 }], [])!;
    const itens = itensDaProposta(uma, [], null);
    expect(itens).toHaveLength(4);
    expect(itens[3]).toEqual({ op: 'incluir', text: 'Faixa: #ff6b6b (vermelho)', before: null, why: 'a cor de hoje dos modelos do Liame: a paleta das imagens não tem uma que sirva' });
  });
});

describe('comparar identidades', () => {
  it('a mesma proposta: as cores e os modelos em qualquer ordem, sem olhar o nome dos modelos nem as observações', () => {
    const p = proposta();
    const outraOrdem: VisualIdentity = { ...p, templates: [...p.templates].reverse().map((m) => ({ ...m, name: `Nosso ${m.name}`.slice(0, 80) })), notes: 'Fotos de perto.' };
    expect(mesmaProposta(p, outraOrdem)).toBe(true);
    expect(mesmaProposta(p, { ...p, colors: { ...p.colors, text: '#f4e9d8' } })).toBe(false);
    expect(mesmaProposta(p, { ...p, templates: p.templates.slice(1) })).toBe(false);
    expect(mesmaProposta(p, { ...p, templates: p.templates.map((m, i) => (i === 0 ? { ...m, with_price: true } : m)) })).toBe(false);
  });

  it('a mesma identidade (confirmou como veio): tudo igual, inclusive o nome dos modelos e as observações', () => {
    const p = proposta();
    expect(mesmaIdentidade(p, structuredClone(p))).toBe(true);
    expect(mesmaIdentidade(p, { ...p, notes: 'Fotos de perto.' })).toBe(false);
    expect(mesmaIdentidade(p, { ...p, templates: p.templates.map((m, i) => (i === 1 ? { ...m, name: 'Faixa com o preço' } : m)) })).toBe(false);
  });

  it('os itens mantidos: a cor igual e o modelo que continua (mesmo com outro nome)', () => {
    const p = proposta();
    const corrigida: VisualIdentity = {
      colors: { ...p.colors, band: '#b01e2a' },
      templates: [{ ...p.templates[1]!, name: 'Faixa com o preço' }],
      notes: 'Fotos de perto.',
    };
    expect(itensMantidos(p, corrigida)).toEqual([0, 1, 2, 5]);
    expect(itensMantidos(p, p)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe('arrumar e recusar o que a pessoa manda', () => {
  const base: VisualIdentity = { colors: { background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' }, templates: [], notes: '' };

  it('tira o modelo de nome repetido (sem olhar acento nem maiúscula), na ordem em que a pessoa deixou', () => {
    const m = { description: '', text_place: 'embaixo', with_price: true };
    const v = arrumarIdentidade({ ...base, templates: [{ name: 'Faixa com preço', ...m }, { name: 'faixa com PRECO', ...m }, { name: 'Só a foto', ...m }] });
    expect(v.templates.map((t) => t.name)).toEqual(['Faixa com preço', 'Só a foto']);
  });

  it('o lugar do texto fora da lista e o dado pessoal no nome, na descrição ou nas observações, com o campo', () => {
    const v: VisualIdentity = {
      ...base,
      templates: [
        { name: 'Faixa', description: '', text_place: 'do_lado', with_price: false },
        { name: 'Ligue (21) 99876-5432', description: 'Fundo preto', text_place: 'embaixo', with_price: false },
      ],
      notes: 'Mande para contato@misterburgers.com.br',
    };
    expect(recusasDaIdentidade(v).map((e) => e.path)).toEqual(['identity.templates[0].text_place', 'identity.templates[1].name', 'identity.notes']);
  });

  it('o contraste nunca recusa (D-PC-32): o texto da mesma cor da faixa passa', () => {
    expect(recusasDaIdentidade({ ...base, colors: { ...base.colors, text: '#c8232c' } })).toEqual([]);
  });

  it('o contrato guarda o código da cor em minúsculas e recusa o código errado, o sexto modelo e as observações longas', () => {
    const v = VisualIdentity.parse({ colors: { background: ' #1C1A17 ', text: '#FFFFFF', highlight: '#F2B233', band: '#C8232C' } });
    expect(v).toEqual({ ...base, colors: { background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' } });
    expect(VisualIdentity.safeParse({ ...base, colors: { ...base.colors, band: '#C8232' } }).success).toBe(false);
    const m = { name: 'Modelo', text_place: 'embaixo' };
    expect(VisualIdentity.safeParse({ ...base, templates: Array.from({ length: 6 }, (_, i) => ({ ...m, name: `Modelo ${i}` })) }).success).toBe(false);
    expect(VisualIdentity.safeParse({ ...base, notes: 'x'.repeat(601) }).success).toBe(false);
  });
});

describe('a identidade como a tela mostra (D-PC-32)', () => {
  it('as cores com o nome e o contraste de cada par; a cor que não alcança fica, o modelo usa a tinta legível e o aviso traz o número', () => {
    const v = vistaDaIdentidade({ colors: { background: '#1c1a17', text: '#f2b233', highlight: '#f2b233', band: '#c8232c' }, templates: [], notes: '' });
    expect(v.colors.band).toEqual({ hex: '#c8232c', name: 'vermelho' });
    expect(v.contrast[0]).toMatchObject({ pair: 'texto_sobre_faixa', foreground: '#f2b233', passes: false, used: '#ffffff' });
    // 2,998:1 com uma casa cortada para baixo: "2,9:1" (PC2, as cores nos modelos: o número nunca parece passar).
    expect(v.contrast[0]!.warning).toBe('O texto (mostarda) sobre a faixa (vermelho) fica em 2,9:1, abaixo de 4,5:1: o modelo usa o branco (5,6:1).');
    expect(v.contrast[1]).toMatchObject({ pair: 'preco_sobre_destaque', used: '#0b0d17', passes: true, warning: null });
  });
});

describe('o que mudou e o texto da IA', () => {
  const p = proposta();

  it('confirmar, tirar, trocar uma cor, pôr e tirar modelo e mudar as observações', () => {
    expect(mudancasDaIdentidade(null, null)).toEqual([]);
    expect(mudancasDaIdentidade(null, p)).toEqual(['Identidade visual: confirmada']);
    expect(mudancasDaIdentidade(p, null)).toEqual(['Identidade visual: sem confirmação (os modelos voltam às cores de hoje do Liame)']);
    const depois: VisualIdentity = { colors: { ...p.colors, band: '#b01e2a' }, templates: [...p.templates.slice(0, 2), { ...p.templates[2]!, name: 'Aviso' }], notes: 'Fotos de perto.' };
    expect(mudancasDaIdentidade(p, depois)).toEqual([
      'Identidade visual: faixa #c8232c → #b01e2a',
      'Identidade visual: + Aviso',
      'Identidade visual: − Cartaz só de texto, fundo creme',
      'Identidade visual: as observações de estilo',
    ]);
  });

  it('a identidade entra no "o que mudou" do dossiê e não muda o texto que os funcionários de IA leem (nem o hash)', () => {
    const sem = BrandDossierContent.parse({ products: { items: ['Smash duplo'] } });
    const com = { ...sem, visual: p };
    expect(mudancas(sem, com)).toEqual(['Identidade visual: confirmada']);
    expect(textoDoDossie('Mister Burgers', com, [])).toBe(textoDoDossie('Mister Burgers', sem, []));
    expect(hashDoTexto(textoDoDossie('Mister Burgers', com, []))).toBe(hashDoTexto(textoDoDossie('Mister Burgers', sem, [])));
  });

  it('a versão 1 do conteúdo (sem a parte nova) abre pelo contrato, sem a identidade', () => {
    const v1 = BrandDossierContent.parse({ identity: { summary: 'Hamburgueria de bairro.' } });
    expect(v1.visual ?? null).toBeNull();
    expect(mudancas(v1, v1)).toEqual([]);
  });
});

describe('as cores para os modelos', () => {
  it('sem identidade confirmada, nada: o modelo segue com as cores de hoje do Liame', () => {
    expect(coresParaOsModelos(null)).toBeNull();
    expect(coresParaOsModelos(undefined)).toBeNull();
  });

  it('as confirmadas, quando os dois pares passam', () => {
    expect(coresParaOsModelos(proposta())).toEqual({ fundo: '#1c1a17', faixa: '#c8232c', textoDaFaixa: '#ffffff', destaque: '#f2b233', textoDoDestaque: '#0b0d17', avisos: [] });
  });

  it('o par que não alcança 4,5:1 usa a tinta legível, com o aviso e o número; o modelo nunca sai com texto ilegível', () => {
    const c = coresParaOsModelos({ ...proposta(), colors: { background: '#1c1a17', text: '#ffffff', highlight: '#1f4fbf', band: '#ffd54f' } })!;
    expect(c.faixa).toBe('#ffd54f');
    expect(c.textoDaFaixa).toBe('#0b0d17');
    expect(c.textoDoDestaque).toBe('#ffffff');
    expect(c.avisos).toHaveLength(1);
    expect(c.avisos[0]).toMatch(/^O texto \(branco\) sobre a faixa \(.+\) fica em 1,\d:1, abaixo de 4,5:1: o modelo usa a tinta escura \(\d+,\d:1\)\.$/);
  });

  it('a cor de meio-tom em que nenhuma tinta se lê: aquele papel vai na cor de hoje do Liame, com o aviso e o número (PC2, as cores nos modelos)', () => {
    const c = coresParaOsModelos({ ...proposta(), colors: { background: '#1c1a17', text: '#ffffff', highlight: '#c8551a', band: '#777777' } })!;
    expect(c).toMatchObject({ fundo: '#1c1a17', faixa: '#ff6b6b', textoDaFaixa: '#0b0d17', destaque: '#ffc24b', textoDoDestaque: '#0b0d17' });
    expect(c.avisos).toHaveLength(2);
    expect(c.avisos[0]).toMatch(/^A faixa \(.+\) não deixa nenhum texto legível: o branco, a tinta que mais contrasta, em 4,4:1, abaixo de 4,5:1\. O vídeo usa a cor do Liame neste lugar/);
    expect(c.avisos[1]).toMatch(/^O destaque \(.+\) não deixa nenhum preço legível: .+, a tinta que mais contrasta, fica em 4,4:1, abaixo de 4,5:1\. O vídeo usa a cor do Liame neste lugar/);
    // A identidade continua como a pessoa escolheu: a tela mostra a cor dela, e o fundo usado diz onde vai a do Liame.
    const v = vistaDaIdentidade({ ...proposta(), colors: { background: '#1c1a17', text: '#ffffff', highlight: '#c8551a', band: '#777777' } });
    expect(v.colors.band.hex).toBe('#777777');
    expect(v.contrast.map((p) => [p.background, p.used_background])).toEqual([
      ['#777777', '#ff6b6b'],
      ['#c8551a', '#ffc24b'],
    ]);
  });
});
