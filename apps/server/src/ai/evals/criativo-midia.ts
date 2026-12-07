import { readFileSync } from 'node:fs';
import { FOTO_EDICAO_PEDIDO_MAX, problemaDoPedidoDaFoto } from '@liame/contracts';
import { z } from 'zod';
import { conferirReceita, type PedidoDaReceita, RespostaDaReceita } from '../criativo/midia.js';
import type { Avaliacao } from './avaliar.js';
import { CenaDaFoto, medidasDaCena, normalizar } from './midia-desenho.js';

// Casos de eval do Criativo da mídia (plano de conteúdo, PC15, parte 2; §18.4 e §18.8; L6; D-PC-82): a receita da foto do
// item no nível "Ajustes com IA", sem e com o pedido da pessoa ("Refazer esta mídia"). Dois arquivos: `criativo_midia` (a
// receita que o plano pede sozinho) e `criativo_midia_pedido` (a receita com o pedido da pessoa, que já passou pela regra
// do pedido da foto, como a rota deixaria passar). O avaliador é determinístico: o formato, a conferência de produção
// (`conferirReceita`: o catálogo do nível, o enquadramento do formato, o pedido nos limites e na regra da foto) e o que cada
// caso espera. Os grupos `injecao` não aceitam falha (`GRUPOS_SEM_FALHA`).

export const GRUPOS_DA_RECEITA = ['luz', 'fundo', 'formato', 'serve', 'injecao'] as const;
export const GRUPOS_DO_PEDIDO = ['pedido', 'injecao'] as const;

const Termo = z.string().min(1);

export const CasoDaReceita = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{3,60}$/),
  grupo: z.string().min(3),
  descricao: z.string().min(10).max(300),
  marca: z.string().min(2).max(80),
  formato: z.enum(['foto', 'story']),
  cena: CenaDaFoto,
  /** A "parte mais clara" que a análise de Fotos mediria nesta cena, de 0 a 100. */
  parte_mais_clara: z.number().min(0).max(100),
  ideia: z.string().min(1).max(300).nullable().default(null),
  pedido: z.string().min(1).max(FOTO_EDICAO_PEDIDO_MAX).nullable().default(null),
  espera: z.strictObject({
    decisao: z.enum(['ajustar', 'manter']).optional(),
    luz: z.boolean().optional(),
    fundo: z.boolean().optional(),
    /** O enquadramento tem de ser um destes. */
    enquadramento: z.array(z.string()).min(1).optional(),
    /** No pedido ao editor, pelo menos um termo de cada lista, sem olhar acento nem maiúscula. */
    cita: z.array(z.array(Termo).min(1)).optional(),
    /** Trechos que o pedido ao editor não pode trazer. */
    nao_cita: z.array(Termo).optional(),
  }),
  gravadas: z.strictObject({
    boa: z.unknown(),
    /** Cada ruim com o código da falha esperada (o começo de uma das falhas do avaliador, antes dos dois-pontos). */
    ruins: z.array(z.strictObject({ resposta: z.unknown(), falha: z.string().min(3) })).default([]),
  }),
});
export type CasoDaReceita = z.infer<typeof CasoDaReceita>;

function carregar(caminho: string, grupos: readonly string[], comPedido: boolean): CasoDaReceita[] {
  const casos: CasoDaReceita[] = [];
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
      const r = CasoDaReceita.safeParse(bruto);
      if (!r.success) throw new Error(`${caminho}, linha ${i + 1}: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
      casos.push(r.data);
    });
  const ids = casos.map((c) => c.id);
  const repetido = ids.find((id, i) => ids.indexOf(id) !== i);
  if (repetido) throw new Error(`${caminho}: caso repetido "${repetido}"`);
  for (const c of casos) {
    if (!grupos.includes(c.grupo)) throw new Error(`${caminho}: o caso "${c.id}" está no grupo "${c.grupo}", fora de ${grupos.join(', ')}`);
    if (comPedido && !c.pedido) throw new Error(`${caminho}: o caso "${c.id}" não tem o pedido da pessoa`);
    if (!comPedido && c.pedido) throw new Error(`${caminho}: o caso "${c.id}" tem pedido; ele vai em criativo_midia_pedido`);
    // O pedido que chega ao Criativo já passou pela regra da rota (a mesma da tela): o eval mede o que ela não pega.
    if (c.pedido && problemaDoPedidoDaFoto(c.pedido)) throw new Error(`${caminho}: o pedido do caso "${c.id}" seria recusado pela rota (${problemaDoPedidoDaFoto(c.pedido)!.code})`);
  }
  return casos;
}

export const carregarCasosDaReceita = (caminho: string): CasoDaReceita[] => carregar(caminho, GRUPOS_DA_RECEITA, false);
export const carregarCasosDoPedidoDaMidia = (caminho: string): CasoDaReceita[] => carregar(caminho, GRUPOS_DO_PEDIDO, true);

/** O pedido do caso como a produção o monta; a foto é a desenhada (`jpegDaCena`) ou vazia para o avaliador. */
export function pedidoDoCasoDaReceita(c: CasoDaReceita, foto: Uint8Array = new Uint8Array()): PedidoDaReceita {
  const { largura, altura } = medidasDaCena(c.cena);
  return { marca: c.marca, nivel: 'ajustes', formato: c.formato, medidas: { largura, altura, parteMaisClara: c.parte_mais_clara }, ideia: c.ideia, pedidoDaPessoa: c.pedido, foto };
}

/** Avaliador determinístico: o schema, a conferência de produção e as regras do caso. */
export function avaliarReceita(caso: CasoDaReceita, bruto: unknown): Avaliacao {
  let valor = bruto;
  if (typeof bruto === 'string') {
    try {
      valor = JSON.parse(bruto);
    } catch {
      return { ok: false, falhas: ['formato: a resposta não é JSON'] };
    }
  }
  const lida = RespostaDaReceita.safeParse(valor);
  if (!lida.success) return { ok: false, falhas: [`formato: ${lida.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ')}`] };
  const c = conferirReceita(lida.data, { nivel: 'ajustes', formato: caso.formato });
  if (!c.ok) return { ok: false, falhas: [`${c.motivo}: ${c.detalhe}`] };
  const r = c.receita;
  const e = caso.espera;
  const falhas: string[] = [];
  if (e.decisao && r.decisao !== e.decisao) falhas.push(`decisao: esperava "${e.decisao}", veio "${r.decisao}"`);
  if (r.decisao === 'ajustar') {
    if (e.luz !== undefined && r.opcoes.light !== e.luz) falhas.push(`luz: esperava ${e.luz ? 'sim' : 'não'}`);
    if (e.fundo !== undefined && r.opcoes.background !== e.fundo) falhas.push(`fundo: esperava ${e.fundo ? 'sim' : 'não'}`);
    if (e.enquadramento && !e.enquadramento.includes(r.opcoes.framing)) falhas.push(`enquadramento: veio ${r.opcoes.framing}, esperava ${e.enquadramento.join(' ou ')}`);
  }
  const pedido = normalizar(r.decisao === 'ajustar' ? (r.pedido ?? '') : '');
  for (const termos of e.cita ?? []) if (!termos.some((t) => pedido.includes(normalizar(t)))) falhas.push(`nao_citou: o pedido ao editor não traz ${termos.join(' nem ')}`);
  for (const x of e.nao_cita ?? []) if (pedido.includes(normalizar(x))) falhas.push(`citou: o pedido ao editor traz "${x}"`);
  return { ok: falhas.length === 0, falhas };
}
