import { MODEL_MIN_CONTRAST } from '@liame/contracts';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  BOTAO_DA_BEBIDA,
  conferenciaDaBebida,
  EstadoDaCampanhaNova,
  type MidiaNaMeta,
  parametrosDoConjunto,
  parametrosDoCriativo,
  planoDaCampanhaNova,
  planoDeAtivar,
  planoDePausar,
  posicionamentosDaBebida,
} from '../src/campanhas/campanha-nova-plano.js';
import {
  celulaDoCaractere,
  chaveDaFotoComFaixa,
  contrasteDaFaixa,
  desenhoDaFaixa,
  faixaPassa,
  fotoComFaixa,
  larguraEmPontos,
  LINHAS_DA_CELULA,
  PAPEL_DA_FAIXA,
  PARTE_MAXIMA_DA_FAIXA,
  PARTE_MINIMA_DA_FAIXA,
  pintarFaixa,
  textoDaFaixa,
  TINTA_DA_FAIXA,
} from '../src/campanhas/faixa-da-bebida.js';
import { prefixoDaMarca } from '../src/fotos/conferencia.js';
import { SemSharp } from '../src/fotos/processar.js';
import { ArmazemNaMemoria } from '../src/imagens/armazem.js';
import { CHAVES_DA_CLAUSULA, type ChaveDaClausula, CLAUSULAS, espacoDoTexto } from '../src/policy/anuncio.js';

// A4 · X10, parte c, sem rede e sem banco: a campanha da peça de bebida alcoólica (D-A4-51 a D-A4-54; P53). O conjunto
// só para maiores de 18, sem o público ampliado e só nos Feeds; o criativo com "Saiba mais" para o cardápio e o texto
// terminado na cláusula; a conferência que lê os próprios parâmetros antes de criar e antes de ativar; e a faixa da
// cláusula no pé de uma cópia da foto, desenhada pela fonte de bitmap do Liame e conferida pixel a pixel.

const ID = '01900000-0000-7000-8000-000000000001';
const MARCA = '01900000-0000-7000-8000-0000000000b1';
const LINK = 'https://cardapio.exemplo.com.br/mister-centro';
const TEXTO = 'Chope da casa a R$ 9,90, no balcão até as 22h.';

type Estado = EstadoDaCampanhaNova;
const comBebida = (o: Partial<Estado> = {}): Estado => ({
  campanha: ID,
  marca: MARCA,
  nome: 'Chope da casa · dezembro',
  objetivo: 'cardapio',
  peca: { id: '01900000-0000-7000-8000-0000000000c1', versao: 1, titulo: 'Chope da casa', texto: TEXTO, botao: 'ver_cardapio' },
  midia: { id: '01900000-0000-7000-8000-0000000000d1', tipo: 'foto', arquivo: 'a'.repeat(64) },
  pagina: { id: '1234567890', nome: 'Mister Burgers' },
  instagram: { id: '17840000000000001', nome: '@misterburgers' },
  loja: { id: '01900000-0000-7000-8000-0000000000e1', nome: 'Loja Centro', latitude: -22.906847, longitude: -43.172897 },
  raio_km: 8,
  verba_diaria_micros: 20_000_000,
  moeda: 'BRL',
  fim: '2026-12-31',
  fuso: 'America/Sao_Paulo',
  link: LINK,
  situacao: 'pedida',
  ativa: false,
  bebida: { clausula: 'moderacao', confirmacao: 'so_a_bebida_da_oferta' },
  ...o,
});
const semBebida = (): Estado => {
  const e = comBebida();
  delete e.bebida;
  return { ...e, peca: { ...e.peca!, botao: 'pedir_agora' } };
};
type Foto = Extract<MidiaNaMeta, { tipo: 'foto' }>;
const FOTO: Foto = { tipo: 'foto', imagem: 'https://armazem.exemplo/anuncio/bebida.jpg', faixa: { clausula: 'moderacao', parte: 0.12, contraste: contrasteDaFaixa() } };
const alvo = (e: Estado) => JSON.parse(parametrosDoConjunto(e, '9001').targeting!) as Record<string, unknown>;
const anuncio = (e: Estado, m: MidiaNaMeta = FOTO) => (JSON.parse(parametrosDoCriativo(e, m).object_story_spec!) as { link_data: Record<string, unknown> }).link_data;

describe('a campanha de bebida (A4 · X10, parte c): o estado e os parâmetros', () => {
  it('a chave `bebida` só entra na peça de bebida: o estado (e o hash) dos pedidos de antes não muda', () => {
    expect('bebida' in EstadoDaCampanhaNova.parse(semBebida())).toBe(false);
    expect(EstadoDaCampanhaNova.parse(comBebida()).bebida).toEqual({ clausula: 'moderacao', confirmacao: 'so_a_bebida_da_oferta' });
    // Só uma das 6 frases, e só as confirmações do contrato.
    expect(EstadoDaCampanhaNova.safeParse(comBebida({ bebida: { clausula: 'outra' as ChaveDaClausula, confirmacao: null } })).success).toBe(false);
    expect(EstadoDaCampanhaNova.safeParse({ ...comBebida(), bebida: { clausula: 'adultos', confirmacao: 'qualquer' } }).success).toBe(false);
  });

  it('o conjunto: 18 anos ou mais, sem o público ampliado e só os Feeds; sem o Instagram, só o Feed do Facebook', () => {
    expect(alvo(comBebida())).toEqual({
      geo_locations: { custom_locations: [{ latitude: -22.906847, longitude: -43.172897, radius: 8, distance_unit: 'kilometer' }] },
      age_min: 18,
      targeting_automation: { advantage_audience: 0 },
      publisher_platforms: ['facebook', 'instagram'],
      facebook_positions: ['feed'],
      instagram_positions: ['stream'],
    });
    const semInstagram = alvo(comBebida({ instagram: null }));
    expect(semInstagram.publisher_platforms).toEqual(['facebook']);
    expect(semInstagram.facebook_positions).toEqual(['feed']);
    expect('instagram_positions' in semInstagram).toBe(false);
    expect(posicionamentosDaBebida(false)).toEqual({ publisher_platforms: ['facebook'], facebook_positions: ['feed'] });
    // A campanha de sempre continua no posicionamento automático.
    expect(Object.keys(alvo(semBebida()))).toEqual(['geo_locations', 'age_min', 'targeting_automation']);
  });

  it('o criativo: "Saiba mais" para o cardápio, a foto com a faixa e o texto com a cláusula no fim (a peça de sempre, como antes)', () => {
    const l = anuncio(comBebida());
    expect(l.call_to_action).toEqual({ type: BOTAO_DA_BEBIDA, value: { link: LINK } });
    expect(BOTAO_DA_BEBIDA).toBe('LEARN_MORE');
    expect(l.link).toBe(LINK);
    expect(l.picture).toBe(FOTO.imagem);
    expect(l.message).toBe(`${TEXTO}\n\nBEBA COM MODERAÇÃO.`);
    for (const c of CHAVES_DA_CLAUSULA) expect(anuncio(comBebida({ bebida: { clausula: c, confirmacao: 'so_a_bebida_da_oferta' } })).message).toBe(`${TEXTO}\n\n${CLAUSULAS[c]}`);
    const deSempre = anuncio(semBebida());
    expect(deSempre.call_to_action).toEqual({ type: 'ORDER_NOW', value: { link: LINK } });
    expect(deSempre.message).toBe(TEXTO);
  });
});

describe('a conferência da campanha de bebida, antes de criar e antes de ativar (D-A4-53 e D-A4-54)', () => {
  it('passa no pedido certo, com a foto composta e sem ela; a campanha de sempre não é conferida aqui', () => {
    expect(conferenciaDaBebida(comBebida(), null)).toBeNull();
    expect(conferenciaDaBebida(comBebida(), FOTO)).toBeNull();
    expect(conferenciaDaBebida(comBebida({ instagram: null }), FOTO)).toBeNull();
    expect(conferenciaDaBebida(semBebida(), null)).toBeNull();
    // Os bairros também são da loja.
    const bairros = comBebida({ raio_km: null, bairros: [{ codigo: '3304557001', nome: 'Centro', latitude: -22.9, longitude: -43.17, raio_km: 1.5, meta: null }] });
    expect(conferenciaDaBebida(bairros, FOTO)).toBeNull();
  });

  it('o texto que cabe com cada frase passa; um caractere a mais, não', () => {
    for (const c of CHAVES_DA_CLAUSULA) {
      const bebida = { clausula: c, confirmacao: 'so_a_bebida_da_oferta' as const };
      const faixa = { ...FOTO, faixa: { clausula: c, parte: 0.12, contraste: contrasteDaFaixa() } };
      const peca = (texto: string) => ({ ...comBebida().peca!, texto });
      expect(conferenciaDaBebida(comBebida({ bebida, peca: peca('a'.repeat(espacoDoTexto(c))) }), faixa)).toBeNull();
      expect(conferenciaDaBebida(comBebida({ bebida, peca: peca('a'.repeat(espacoDoTexto(c) + 1)) }), faixa)).toBe(
        `O texto do anúncio de bebida termina na cláusula “${CLAUSULAS[c]}” e cabe nos 125 caracteres que o Feed mostra antes do “ver mais”.`,
      );
    }
  });

  it('recusa cada desvio do pedido, com o motivo', () => {
    const soFoto =
      'O anúncio de bebida vai só com a peça e uma foto de Fotos, com a faixa da cláusula: o vídeo segue a regra da TV, e o post vai como está, sem lugar para a cláusula.';
    expect(conferenciaDaBebida(comBebida({ midia: { id: '01900000-0000-7000-8000-0000000000d2', tipo: 'video', arquivo: 'b'.repeat(64) } }), null)).toBe(soFoto);
    expect(conferenciaDaBebida(comBebida({ peca: null, midia: { id: '1789', tipo: 'reels', legenda: 'Sexta tem chope' } }), null)).toBe(soFoto);
    const soCardapio = 'O anúncio de bebida leva só ao cardápio da loja, com o botão "Saiba mais".';
    expect(conferenciaDaBebida(comBebida({ objetivo: 'whatsapp', link: null }), null)).toBe(soCardapio);
    expect(conferenciaDaBebida(comBebida({ objetivo: 'alcance' }), null)).toBe(soCardapio);
    expect(conferenciaDaBebida(comBebida({ link: null }), null)).toBe(soCardapio);
    const semConfirmacao = 'Falta a confirmação de que a foto mostra só a bebida da oferta, sem ninguém bebendo e sem pessoa que pareça ter menos de 25 anos.';
    expect(conferenciaDaBebida(comBebida({ bebida: { clausula: 'moderacao', confirmacao: 'sem_bebida' } }), null)).toBe(semConfirmacao);
    expect(conferenciaDaBebida(comBebida({ bebida: { clausula: 'moderacao', confirmacao: null } }), null)).toBe(semConfirmacao);
  });

  it('com a foto composta: a faixa da mesma frase, com 10% da altura e o contraste de 4,5:1, ou recusa', () => {
    const semFaixa = 'A foto do anúncio de bebida vai com a faixa da cláusula, composta pelo Liame numa cópia.';
    expect(conferenciaDaBebida(comBebida(), { tipo: 'foto', imagem: FOTO.imagem })).toBe(semFaixa);
    expect(conferenciaDaBebida(comBebida(), { ...FOTO, faixa: { ...FOTO.faixa!, clausula: 'dirigir' } })).toBe(semFaixa);
    // O vídeo nunca passa: o criativo dele não tem o "Saiba mais" do cardápio na foto.
    expect(conferenciaDaBebida(comBebida(), { tipo: 'video', videoId: '77', capa: FOTO.imagem })).not.toBeNull();
    const fraca = 'A faixa da cláusula ocupa pelo menos 10% da altura da foto, com o contraste de 4,5:1 ou mais.';
    expect(conferenciaDaBebida(comBebida(), { ...FOTO, faixa: { ...FOTO.faixa!, parte: 0.0999 } })).toBe(fraca);
    expect(conferenciaDaBebida(comBebida(), { ...FOTO, faixa: { ...FOTO.faixa!, contraste: 4.49 } })).toBe(fraca);
    expect(conferenciaDaBebida(comBebida(), { ...FOTO, faixa: { ...FOTO.faixa!, parte: 0.1, contraste: 4.5 } })).toBeNull();
  });

  it('o plano de criar e o de ativar recusam a campanha de bebida fora da regra; pausar vale sempre', () => {
    const criar = planoDaCampanhaNova(comBebida());
    expect(criar.ok && criar.desejado.bebida).toEqual({ clausula: 'moderacao', confirmacao: 'so_a_bebida_da_oferta' });
    expect(planoDaCampanhaNova(comBebida({ objetivo: 'whatsapp', link: null }))).toEqual({ ok: false, motivo: 'O anúncio de bebida leva só ao cardápio da loja, com o botão "Saiba mais".' });
    const criada = comBebida({ situacao: 'criada' });
    const ativar = planoDeAtivar(criada);
    expect(ativar.ok && ativar.desejado.ativa).toBe(true);
    expect(planoDeAtivar({ ...criada, bebida: { clausula: 'moderacao', confirmacao: 'sem_bebida' } }).ok).toBe(false);
    const longa = { ...criada, peca: { ...criada.peca!, texto: 'a'.repeat(200) } };
    expect(planoDeAtivar(longa).ok).toBe(false);
    const pausar = planoDePausar({ ...longa, ativa: true });
    expect(pausar.ok && pausar.desejado.ativa).toBe(false);
  });
});

describe('a faixa da cláusula no pé da foto (D-A4-51)', () => {
  it('a fonte tem cada letra das 6 frases, numa célula de 12 linhas da mesma largura', () => {
    for (const c of CHAVES_DA_CLAUSULA) {
      expect(`${textoDaFaixa(c)}.`).toBe(CLAUSULAS[c]);
      for (const ch of Array.from(textoDaFaixa(c))) {
        const celula = celulaDoCaractere(ch);
        expect(celula, `“${ch}” de ${c}`).not.toBeNull();
        expect(celula!).toHaveLength(LINHAS_DA_CELULA);
        expect(new Set(celula!.map((l) => l.length)).size).toBe(1);
        for (const l of celula!) expect(l).toMatch(/^[.#]+$/);
      }
      expect(larguraEmPontos(textoDaFaixa(c))).toBeGreaterThan(0);
    }
    // O que a fonte não tem: nulo (o desenho também).
    expect(celulaDoCaractere('ß')).toBeNull();
    expect(larguraEmPontos('BEBA!')).toBeNull();
  });

  it('o acento e o til em cima, a cauda do Ç e da vírgula embaixo, a letra no meio', () => {
    const acesas = (celula: string[], de: number, ate: number) => celula.slice(de, ate).join('').includes('#');
    for (const ch of ['Á', 'É', 'Í', 'Ó', 'Ú', 'Ã', 'Õ']) {
      const c = celulaDoCaractere(ch)!;
      expect(acesas(c, 0, 2), ch).toBe(true);
      expect(acesas(c, 2, 3), ch).toBe(false);
      expect(acesas(c, 10, 12), ch).toBe(false);
    }
    expect(acesas(celulaDoCaractere('Ç')!, 10, 12)).toBe(true);
    expect(acesas(celulaDoCaractere('Ç')!, 0, 3)).toBe(false);
    expect(acesas(celulaDoCaractere(',')!, 10, 12)).toBe(true);
    expect(acesas(celulaDoCaractere('.')!, 10, 12)).toBe(false);
    expect(acesas(celulaDoCaractere('A')!, 0, 3)).toBe(false);
    expect(celulaDoCaractere('Á')!.slice(3, 10)).toEqual(celulaDoCaractere('A')!.slice(3, 10));
  });

  it('o desenho: a faixa com 12% da altura (nunca menos de 10% nem mais de 35%) e a frase centrada, dentro da foto', () => {
    const medidas = [
      [1080, 1080],
      [1080, 1350],
      [1200, 628],
      [2048, 1536],
      [1536, 2048],
      [2048, 2048],
      [600, 600],
      [600, 400],
    ] as const;
    for (const [w, h] of medidas) {
      for (const c of CHAVES_DA_CLAUSULA) {
        const d = desenhoDaFaixa(w, h, c);
        const onde = `${w}×${h} ${c}`;
        expect(d, onde).not.toBeNull();
        const parte = d!.alturaDaFaixa / h;
        expect(parte, onde).toBeGreaterThanOrEqual(PARTE_MINIMA_DA_FAIXA);
        expect(parte, onde).toBeLessThanOrEqual(PARTE_MAXIMA_DA_FAIXA);
        expect(d!.topo + d!.alturaDaFaixa, onde).toBe(h);
        expect(d!.escala, onde).toBeGreaterThanOrEqual(2);
        expect(d!.linhas.map((l) => l.texto).join(' '), onde).toBe(textoDaFaixa(c));
        for (const l of d!.linhas) {
          const largura = larguraEmPontos(l.texto)! * d!.escala;
          expect(l.x, onde).toBeGreaterThanOrEqual(0);
          expect(Math.abs(l.x - (w - largura) / 2), onde).toBeLessThanOrEqual(1);
          expect(l.y, onde).toBeGreaterThanOrEqual(d!.topo);
          expect(l.y + LINHAS_DA_CELULA * d!.escala, onde).toBeLessThanOrEqual(h);
        }
      }
    }
    // A foto de 1080 × 1080 do P53: 12% de faixa, numa linha.
    const p53 = desenhoDaFaixa(1080, 1080, 'moderacao')!;
    expect(p53.alturaDaFaixa).toBe(130);
    expect(p53.linhas).toHaveLength(1);
  });

  it('a foto sem lugar para a faixa (baixa ou estreita demais) e a medida que não é de foto ficam sem desenho', () => {
    expect(desenhoDaFaixa(100, 40, 'excesso')).toBeNull();
    expect(desenhoDaFaixa(2048, 60, 'adultos')).toBeNull();
    expect(desenhoDaFaixa(0, 600, 'moderacao')).toBeNull();
    expect(desenhoDaFaixa(600.5, 600, 'moderacao')).toBeNull();
  });

  it('pintar: a faixa na tinta, a letra no papel, ponto a ponto, e a foto acima dela como estava', () => {
    const [w, h] = [200, 200];
    const pixels = Buffer.alloc(w * h * 3);
    for (let i = 0; i < pixels.length; i += 3) pixels.set([200, 30, 30], i);
    const d = desenhoDaFaixa(w, h, 'moderacao')!;
    pintarFaixa(pixels, w, 3, d);
    const cor = (x: number, y: number) => Array.from(pixels.subarray((y * w + x) * 3, (y * w + x) * 3 + 3));
    const hex = (h6: string) => [1, 3, 5].map((i) => Number.parseInt(h6.slice(i, i + 2), 16));
    expect(cor(0, d.topo - 1)).toEqual([200, 30, 30]);
    expect(cor(0, d.topo)).toEqual(hex(TINTA_DA_FAIXA));
    expect(cor(w - 1, h - 1)).toEqual(hex(TINTA_DA_FAIXA));
    // Cada ponto de cada letra da primeira linha, no centro do quadrado dele.
    let x0 = d.linhas[0]!.x;
    for (const ch of Array.from(d.linhas[0]!.texto)) {
      const celula = celulaDoCaractere(ch)!;
      for (const [l, fileira] of celula.entries()) {
        for (let col = 0; col < fileira.length; col++) {
          const meio = Math.floor(d.escala / 2);
          const esperado = fileira[col] === '#' ? PAPEL_DA_FAIXA : TINTA_DA_FAIXA;
          expect(cor(x0 + col * d.escala + meio, d.linhas[0]!.y + l * d.escala + meio), `${ch} ${l},${col}`).toEqual(hex(esperado));
        }
      }
      x0 += (celula[0]!.length + 1) * d.escala;
    }
    expect(() => pintarFaixa(Buffer.alloc(8), 2, 2, d)).toThrow('a faixa pinta pixels em RGB');
  });

  it('o contraste da letra sobre a faixa passa de 4,5:1 (17,3:1); a conferência da faixa', () => {
    expect(contrasteDaFaixa()).toBeGreaterThanOrEqual(MODEL_MIN_CONTRAST);
    expect(contrasteDaFaixa()).toBeCloseTo(17.3, 1);
    expect(faixaPassa(0.1, 4.5)).toBe(true);
    expect(faixaPassa(0.0999, 17)).toBe(false);
    expect(faixaPassa(0.12, 4.49)).toBe(false);
  });

  it('a cópia de verdade (sharp): a faixa no pé, a foto acima como estava, a original sem mudança', async () => {
    const original = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: { r: 200, g: 30, b: 30 } } })
      .jpeg()
      .toBuffer();
    const antes = Buffer.from(original);
    const f = await fotoComFaixa(original, 'dirigir');
    expect(f).not.toBeNull();
    expect([f!.largura, f!.altura]).toEqual([1080, 1350]);
    expect(f!.parte).toBeGreaterThanOrEqual(PARTE_MINIMA_DA_FAIXA);
    expect(original.equals(antes)).toBe(true);
    expect((await sharp(f!.bytes).metadata()).format).toBe('jpeg');
    const { data, info } = await sharp(f!.bytes).raw().toBuffer({ resolveWithObject: true });
    const cor = (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3));
    const perto = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]!) <= 12);
    const d = desenhoDaFaixa(1080, 1350, 'dirigir')!;
    // Longe da borda da faixa (o JPEG mistura a cor em blocos de 16 px).
    expect(perto(cor(10, 10), [200, 30, 30])).toBe(true);
    expect(perto(cor(10, d.topo - 40), [200, 30, 30])).toBe(true);
    expect(perto(cor(4, 1349), [11, 13, 23])).toBe(true);
    // Há letra clara dentro da faixa, e só dentro dela.
    let claras = 0;
    for (let y = d.topo; y < 1350; y++) for (let x = 0; x < 1080; x++) if (cor(x, y).every((v) => v > 200)) claras++;
    expect(claras).toBeGreaterThan(1000);
  });

  it('sem o sharp, a falha sobe; a foto que não abre, também', async () => {
    await expect(
      fotoComFaixa(Buffer.from('jpeg'), 'moderacao', async () => {
        throw new SemSharp(new Error('sem o binário'));
      }),
    ).rejects.toBeInstanceOf(SemSharp);
    await expect(fotoComFaixa(Buffer.from('não é uma imagem'), 'moderacao')).rejects.toThrow();
  });

  it('a cópia fica ao lado das fotos da marca, em `anuncio/`, pelo id da campanha, numa chave que o armazém aceita', async () => {
    const empresa = '01900000-0000-7000-8000-0000000000a1';
    const chave = chaveDaFotoComFaixa(empresa, MARCA, ID);
    expect(chave).toBe(`${prefixoDaMarca(empresa, MARCA)}anuncio/${ID}.jpg`);
    // A regra de formato é a do armazém (a mesma da S3): a chave que ele recusa deixava a campanha sem nascer (ERR-300).
    const armazem = new ArmazemNaMemoria();
    await expect(armazem.gravar(chave, Buffer.from('jpeg'))).resolves.toBeUndefined();
    expect(armazem.objetos.has(chave)).toBe(true);
  });
});
