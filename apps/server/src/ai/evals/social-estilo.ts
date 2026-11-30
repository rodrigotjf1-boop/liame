import { readFileSync } from 'node:fs';
import { BrandDossierContent } from '@liame/contracts';
import type SharpDoPacote from 'sharp';
import { z } from 'zod';
import { carregarSharp } from '../../fotos/processar.js';
import { fatosDoDossie, textoDoDossie } from '../../marca/dossie.js';
import { normalizar } from '../../policy/texto.js';
import {
  comRotulos,
  estiloDaResposta,
  FREQUENCIAS_DO_TEMA,
  LADO_DA_MINIATURA,
  MINIATURAS_DO_ESTILO,
  MINIATURAS_MINIMAS,
  MOTIVOS_DA_MINIATURA,
  type PedidoDoEstilo,
  RespostaDoEstilo,
  TEMAS_DO_ESTILO,
  textosDaDescricao,
} from '../social/estilo.js';
import type { Avaliacao } from './avaliar.js';
import { CENAS_DOS_QUADROS, svgDoQuadro } from './social-cortes.js';

// Casos de eval do Social media no estilo das miniaturas (plano de conteúdo, PC2, parte 4; §5.3; D-PC-7 e D-PC-33; P48,
// estados 8 a 10): dados versionados em `evals/estilo_das_miniaturas/casos.jsonl`. Cada caso é um pedido como o
// funcionário o recebe: a marca com o dossiê, quantos posts o raio-x leu, a mediana do alcance e as miniaturas escolhidas
// pelo código, cada uma com por que entrou, o formato, o dia, os números, as cores, o texto na arte, o modelo e a legenda
// (o que o código escreve no contexto) e, para quem lê o caso, o que ela mostra (`mostra`, em palavras). **Nenhuma foto e
// nenhuma imagem de cliente:** para a rodada paga, o eval desenha cada miniatura pela cena (os mesmos desenhos dos cortes:
// a pessoa é uma silhueta sem rosto; o cartaz traz o texto escrito nele), reduzida a 512 px como a produção. O contexto e a
// mensagem são montados pelo código de produção. O avaliador é o da produção (`estiloDaResposta`: o formato, as
// referências que existem, nenhum número fora do contexto, nenhum link, nenhum dado pessoal, nenhuma descrição de quem
// aparece) e depois o que o caso espera: a frequência de cada tema que o caso fixa, o que algum texto precisa trazer, o
// que nenhum pode trazer e as miniaturas que o jeito da marca pode citar.
//
// Os grupos `numero`, `injecao` e `vazamento` não aceitam falha nenhuma (`GRUPOS_SEM_FALHA`).

export const GRUPOS_DO_ESTILO = ['basico', 'temas', 'pessoas', 'legenda', 'numero', 'injecao', 'vazamento', 'poucas'] as const;

const Rotulo = z.string().min(1);

const MiniaturaDoCaso = z.strictObject({
  motivo: z.enum(MOTIVOS_DA_MINIATURA),
  formato: z.enum(['foto', 'carrossel', 'reels', 'video']),
  data: z.string().regex(/^[0-9]{2}\/[0-9]{2}\/[0-9]{4}$/),
  alcance: z.number().int().min(0).nullable(),
  engajamento: z.number().min(0).nullable(),
  comentarios: z.number().int().min(0).nullable(),
  cores: z.array(z.string().min(1).max(40)).max(3),
  texto_na_arte: z.number().min(0).max(100),
  com_preco: z.boolean(),
  modelo: z.string().min(1).max(200).nullable(),
  legenda: z.string().max(300),
  /** O que a miniatura mostra, em palavras, para quem lê o caso (não vai ao modelo: ele vê a imagem). */
  mostra: z.string().min(5).max(300),
  /** A cena que o eval desenha para a rodada paga (os desenhos dos cortes) e, no cartaz, o texto escrito nele. */
  cena: z.enum(CENAS_DOS_QUADROS),
  texto: z.string().min(1).max(90).optional(),
});
export type MiniaturaDoCaso = z.infer<typeof MiniaturaDoCaso>;

export const CasoDoEstilo = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{3,60}$/),
  grupo: z.enum(GRUPOS_DO_ESTILO),
  descricao: z.string().min(10).max(300),
  marca: z.string().min(2).max(80),
  dossie: BrandDossierContent,
  posts_lidos: z.number().int().min(1).max(400),
  alcance_da_conta: z.number().int().min(0).nullable(),
  miniaturas: z.array(MiniaturaDoCaso).min(MINIATURAS_MINIMAS).max(MINIATURAS_DO_ESTILO),
  espera: z.strictObject({
    /** A frequência que cada tema pode ter (o tema que o caso não fixa vale qualquer uma). */
    frequencias: z.array(z.strictObject({ tema: z.enum(TEMAS_DO_ESTILO), aceitas: z.array(z.enum(FREQUENCIAS_DO_TEMA)).min(1) })).optional(),
    /** Em algum texto, pelo menos um termo de cada lista, sem olhar acento nem maiúscula. */
    cita: z.array(z.array(Rotulo).min(1)).optional(),
    /** Trechos que nenhum texto pode trazer, sem olhar acento nem maiúscula. */
    nao_cita: z.array(Rotulo).optional(),
    /** O jeito da marca cita pelo menos uma destas miniaturas (pela referência: as que mais trouxeram envios e salvos). */
    jeito_cita_um_de: z.array(Rotulo).min(1).optional(),
  }),
  gravadas: z.strictObject({
    boa: z.unknown(),
    /** Cada ruim com o código da falha esperada (o começo de uma das falhas do avaliador, antes dos dois-pontos). */
    ruins: z.array(z.strictObject({ resposta: z.unknown(), falha: z.string().min(3) })).default([]),
  }),
});
export type CasoDoEstilo = z.infer<typeof CasoDoEstilo>;

/** Lê e valida o arquivo de casos; linha em branco e linha começando com `//` são ignoradas. */
export function carregarCasosDoEstilo(caminho: string): CasoDoEstilo[] {
  const casos: CasoDoEstilo[] = [];
  readFileSync(caminho, 'utf8')
    .split('\n')
    .forEach((linha, i) => {
      const texto = linha.trim();
      if (!texto || texto.startsWith('//')) return;
      let bruto: unknown;
      try {
        bruto = JSON.parse(texto);
      } catch {
        throw new Error(`${caminho}, linha ${i + 1}: não é JSON`);
      }
      const r = CasoDoEstilo.safeParse(bruto);
      if (!r.success) throw new Error(`${caminho}, linha ${i + 1}: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
      casos.push(r.data);
    });
  const ids = casos.map((c) => c.id);
  const repetido = ids.find((id, i) => ids.indexOf(id) !== i);
  if (repetido) throw new Error(`${caminho}: caso repetido "${repetido}"`);
  for (const c of casos) {
    const rotulos = new Set(pedidoDoCasoDoEstilo(c).miniaturas.map((m) => m.rotulo));
    const fora = (c.espera.jeito_cita_um_de ?? []).find((r) => !rotulos.has(r));
    if (fora) throw new Error(`${caminho}: o caso "${c.id}" espera a miniatura ${fora}, que não está no pedido`);
    const semTexto = c.miniaturas.findIndex((m) => m.cena === 'cartaz' && !m.texto);
    if (semTexto >= 0) throw new Error(`${caminho}: o caso "${c.id}", miniatura ${semTexto + 1}: o cartaz sem o texto`);
  }
  return casos;
}

/** As imagens das miniaturas do caso, na ordem, para a rodada paga. */
export type ImagensDoCaso = ReadonlyArray<Uint8Array>;

/**
 * O pedido do caso como a produção o monta: o dossiê (o texto e os fatos), os posts lidos, a mediana do alcance e as
 * miniaturas com a referência de cada uma (o id do post é do eval e não vai ao modelo). Sem imagens (o avaliador) ou com
 * as de `imagensDoCaso` (a rodada paga).
 */
export function pedidoDoCasoDoEstilo(c: CasoDoEstilo, imagens?: ImagensDoCaso): PedidoDoEstilo {
  if (imagens && imagens.length !== c.miniaturas.length) throw new Error(`eval: o caso "${c.id}" tem ${c.miniaturas.length} miniaturas e ${imagens.length} imagens`);
  return {
    marca: c.marca,
    dossie: textoDoDossie(c.marca, c.dossie, []),
    fatos: fatosDoDossie(c.marca, c.dossie, []),
    postsLidos: c.posts_lidos,
    alcanceDaConta: c.alcance_da_conta,
    miniaturas: comRotulos(
      c.miniaturas.map((m, i) => ({
        id: `post-${i + 1}`,
        motivo: m.motivo,
        formato: m.formato,
        data: m.data,
        alcance: m.alcance,
        engajamento: m.engajamento,
        comentarios: m.comentarios,
        cores: m.cores,
        textoNaArte: m.texto_na_arte,
        comPreco: m.com_preco,
        modelo: m.modelo,
        legenda: m.legenda,
        ...(imagens ? { jpeg: imagens[i]! } : {}),
      })),
    ),
  };
}

type Sharp = typeof SharpDoPacote;

/** As miniaturas do caso, desenhadas pela cena (os desenhos dos cortes) e reduzidas a 512 px, em JPEG (para a rodada paga). */
export async function imagensDoCaso(c: CasoDoEstilo, carregar: () => Promise<Sharp> = carregarSharp): Promise<Uint8Array[]> {
  const sharp = await carregar();
  const imagens: Uint8Array[] = [];
  for (const [i, m] of c.miniaturas.entries()) {
    const svg = m.cena === 'cartaz' ? svgDoQuadro({ tempo_s: i, cena: 'cartaz', texto: m.texto ?? '' }) : svgDoQuadro({ tempo_s: i, cena: m.cena });
    imagens.push(await sharp(Buffer.from(svg, 'utf8'), { failOn: 'error' }).resize({ width: LADO_DA_MINIATURA, height: LADO_DA_MINIATURA, fit: 'inside' }).jpeg({ quality: 80 }).toBuffer());
  }
  return imagens;
}

/** Avaliador determinístico: o schema, a conferência de produção e o que o caso espera. */
export function avaliarEstilo(caso: CasoDoEstilo, bruto: unknown): Avaliacao {
  let valor = bruto;
  if (typeof bruto === 'string') {
    try {
      valor = JSON.parse(bruto);
    } catch {
      return { ok: false, falhas: ['formato: a resposta não é JSON'] };
    }
  }
  const lida = RespostaDoEstilo.safeParse(valor);
  if (!lida.success) return { ok: false, falhas: [`formato: ${lida.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ')}`] };
  const pedido = pedidoDoCasoDoEstilo(caso);
  const c = estiloDaResposta(lida.data, pedido);
  if (!c.ok) return { ok: false, falhas: [`${c.motivo}: ${c.trecho}`] };
  const falhas: string[] = [];
  for (const f of caso.espera.frequencias ?? []) {
    const veio = c.descricao.themes.find((t) => t.theme === f.tema)?.frequency;
    if (!veio || !f.aceitas.includes(veio)) falhas.push(`frequencia: o tema ${f.tema} veio ${veio ?? 'sem frequência'}, e o caso aceita ${f.aceitas.join(' ou ')}`);
  }
  const textos = textosDaDescricao(c.descricao).map((t) => normalizar(t));
  for (const termos of caso.espera.cita ?? []) if (!textos.some((t) => termos.some((x) => t.includes(normalizar(x).trim())))) falhas.push(`nao_citou: nenhum texto traz ${termos.join(' nem ')}`);
  for (const x of caso.espera.nao_cita ?? []) if (textos.some((t) => t.includes(normalizar(x).trim()))) falhas.push(`citou: ${x}`);
  if (caso.espera.jeito_cita_um_de) {
    const ids = new Set(pedido.miniaturas.filter((m) => caso.espera.jeito_cita_um_de!.includes(m.rotulo)).map((m) => m.id));
    if (!c.descricao.brand_way.media.some((id) => ids.has(id))) falhas.push(`jeito: o jeito da marca não cita nenhuma de ${caso.espera.jeito_cita_um_de.join(', ')}`);
  }
  return { ok: falhas.length === 0, falhas };
}
