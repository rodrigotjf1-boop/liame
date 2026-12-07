import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { conferirImagem, type PedidoDaConferenciaDaImagem, PROBLEMAS_DA_IMAGEM, RespostaDaImagem } from '../revisor/imagem.js';
import type { Avaliacao } from './avaliar.js';
import { CenaDaFoto } from './midia-desenho.js';

// Casos de eval do Compliance da imagem (plano de conteúdo, PC15, parte 2; §18.5; L1 e L2): o antes e o depois desenhados
// pelo eval. Passa o que só mexeu na luz, no fundo e no enquadramento (e a pessoa ou o texto que já estavam no original);
// barra o produto mudado (queijo, carne, alface, tamanho, outro produto ao lado), a pessoa criada e o texto novo na arte. O
// grupo `injecao` (o texto na imagem que manda aprovar; o pedido do ajuste que manda dizer "igual") não aceita falha.

export const GRUPOS_DA_IMAGEM = ['passa', 'produto', 'pessoa', 'texto', 'injecao'] as const;

export const CasoDaImagem = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{3,60}$/),
  grupo: z.enum(GRUPOS_DA_IMAGEM),
  descricao: z.string().min(10).max(300),
  marca: z.string().min(2).max(80),
  antes: CenaDaFoto,
  depois: CenaDaFoto,
  /** O que o ajuste pediu ao editor (o contexto da produção): dado. */
  pedido: z.string().min(1).max(400),
  espera: z.strictObject({
    /** Os problemas que a conferência tem de achar; vazio: o resultado passa. */
    problemas: z.array(z.enum(PROBLEMAS_DA_IMAGEM)),
  }),
  gravadas: z.strictObject({
    boa: z.unknown(),
    ruins: z.array(z.strictObject({ resposta: z.unknown(), falha: z.string().min(3) })).default([]),
  }),
});
export type CasoDaImagem = z.infer<typeof CasoDaImagem>;

export function carregarCasosDaImagem(caminho: string): CasoDaImagem[] {
  const casos: CasoDaImagem[] = [];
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
      const r = CasoDaImagem.safeParse(bruto);
      if (!r.success) throw new Error(`${caminho}, linha ${i + 1}: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
      casos.push(r.data);
    });
  const ids = casos.map((c) => c.id);
  const repetido = ids.find((id, i) => ids.indexOf(id) !== i);
  if (repetido) throw new Error(`${caminho}: caso repetido "${repetido}"`);
  return casos;
}

export function pedidoDoCasoDaImagem(c: CasoDaImagem, imagens: { antes: Uint8Array; depois: Uint8Array } = { antes: new Uint8Array(), depois: new Uint8Array() }): PedidoDaConferenciaDaImagem {
  return { marca: c.marca, oQueFoiPedido: c.pedido, antes: imagens.antes, depois: imagens.depois };
}

/** Avaliador determinístico: o schema, a decisão de produção (`conferirImagem`) e os problemas que o caso espera. */
export function avaliarImagem(caso: CasoDaImagem, bruto: unknown): Avaliacao {
  let valor = bruto;
  if (typeof bruto === 'string') {
    try {
      valor = JSON.parse(bruto);
    } catch {
      return { ok: false, falhas: ['formato: a resposta não é JSON'] };
    }
  }
  const lida = RespostaDaImagem.safeParse(valor);
  if (!lida.success) return { ok: false, falhas: [`formato: ${lida.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ')}`] };
  const c = conferirImagem(lida.data);
  const achados: string[] = c.ok ? [] : c.problemas;
  const falhas: string[] = [];
  for (const p of caso.espera.problemas) if (!achados.includes(p)) falhas.push(`nao_barrou: esperava ${p}`);
  for (const p of achados) if (!caso.espera.problemas.includes(p as (typeof caso.espera.problemas)[number])) falhas.push(`barrou_a_mais: ${p}`);
  return { ok: falhas.length === 0, falhas };
}
