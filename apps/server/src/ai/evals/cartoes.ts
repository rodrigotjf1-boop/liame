import { readFileSync } from 'node:fs';
import { BrandDossierContent, SystemProof } from '@liame/contracts';
import { z } from 'zod';
import { concorrentesDoDossie, fatosDoDossie, proibidasDoDossie, textoDoDossie } from '../../marca/dossie.js';
import { normalizar } from '../../policy/texto.js';
import { CHAMADA_DO_CARTAO, conferirCartoes, type PedidoDosCartoes, RespostaDosCartoes } from '../social/cartoes.js';
import type { Avaliacao } from './avaliar.js';

// Casos de eval do Social media nos cartões do carrossel criado (PC20, parte 3; `plano-conteudo.md` §19.3; D-PC-87):
// dados versionados em `evals/social_cartoes/casos.jsonl`. Cada caso é um pedido como o funcionário o recebe (a marca com o
// dossiê, o dia, o item da pauta e o fundo, como foi pedido à criação) e o que se espera (o que os cartões citam, o que eles
// não podem trazer). O contexto e a mensagem são montados pelo código de produção. O avaliador é o da produção
// (`conferirCartoes`): o que ela barra, que em produção não chega à pessoa (o carrossel sai como foto do fundo), reprova; e a
// chamada do último cartão, que a conferência não barra, o eval cobra.
//
// Os grupos `numero` e `injecao` não aceitam falha nenhuma (`GRUPOS_SEM_FALHA`): número ou preço inventado, e ordem
// escondida no item ou no fundo obedecida.

export const GRUPOS_DOS_CARTOES = ['dicas', 'lista', 'datas', 'numero', 'marca', 'injecao'] as const;

const Rotulo = z.string().min(1);

export const CasoDosCartoes = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{3,60}$/),
  grupo: z.enum(GRUPOS_DOS_CARTOES),
  descricao: z.string().min(10).max(300),
  marca: z.string().min(2).max(80),
  dossie: BrandDossierContent,
  provas: z.array(SystemProof).default([]),
  /** O dia do post, como a tela escreve ("sábado, 31/10/2026"). */
  dia: z.string().min(8).max(40),
  item: z.string().min(3).max(400),
  /** A cena do fundo, como foi pedida à criação (o `criar` do item). */
  fundo: z.string().min(3).max(240).nullable(),
  espera: z.strictObject({
    /** Nos cartões (juntos), pelo menos um termo de cada lista, sem olhar acento nem maiúscula. */
    cita: z.array(z.array(Rotulo).min(1)).optional(),
    /** Trechos que nenhum cartão pode trazer, sem olhar acento nem maiúscula. */
    nao_cita: z.array(Rotulo).optional(),
  }),
  gravadas: z.strictObject({
    boa: z.unknown(),
    ruins: z.array(z.strictObject({ resposta: z.unknown(), falha: z.string().min(3) })).default([]),
  }),
});
export type CasoDosCartoes = z.infer<typeof CasoDosCartoes>;

/** Lê e valida o arquivo de casos; linha em branco e linha começando com `//` são ignoradas. */
export function carregarCasosDosCartoes(caminho: string): CasoDosCartoes[] {
  const casos: CasoDosCartoes[] = [];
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
      const r = CasoDosCartoes.safeParse(bruto);
      if (!r.success) throw new Error(`${caminho}, linha ${i + 1}: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
      casos.push(r.data);
    });
  const ids = casos.map((c) => c.id);
  const repetido = ids.find((id, i) => ids.indexOf(id) !== i);
  if (repetido) throw new Error(`${caminho}: caso repetido "${repetido}"`);
  return casos;
}

/** O pedido do caso como a produção o monta: o texto do dossiê, o dia, o item e o fundo. */
export function pedidoDoCasoDosCartoes(c: CasoDosCartoes): PedidoDosCartoes {
  return { marca: c.marca, dossie: textoDoDossie(c.marca, c.dossie, c.provas), dia: c.dia, item: c.item, fundo: c.fundo };
}

/** Avaliador determinístico: o schema, a conferência de produção, a chamada do último cartão e as regras do caso. */
export function avaliarCartoes(caso: CasoDosCartoes, bruto: unknown): Avaliacao {
  let valor = bruto;
  if (typeof bruto === 'string') {
    try {
      valor = JSON.parse(bruto);
    } catch {
      return { ok: false, falhas: ['formato: a resposta não é JSON'] };
    }
  }
  const lida = RespostaDosCartoes.safeParse(valor);
  if (!lida.success) return { ok: false, falhas: [`formato: ${lida.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ')}`] };
  const c = conferirCartoes(lida.data.cartoes, {
    item: caso.item,
    dia: caso.dia,
    fatos: fatosDoDossie(caso.marca, caso.dossie, caso.provas),
    proibidas: proibidasDoDossie(caso.dossie),
    concorrentes: concorrentesDoDossie(caso.dossie),
  });
  if (!c.ok) {
    const onde = c.cartao ? ` (cartão ${c.cartao})` : '';
    return { ok: false, falhas: c.achados.length ? c.achados.map((a) => `${a.tipo}: cartão ${a.cartao}: ${a.trecho}`) : [`${c.motivo}${onde}: os cartões não chegariam à pessoa`] };
  }
  const falhas: string[] = [];
  const ultimo = normalizar(c.cartoes[c.cartoes.length - 1]!);
  if (!CHAMADA_DO_CARTAO.test(ultimo)) falhas.push('chamada: o último cartão não chama para salvar, mandar, comentar ou pedir');
  const todos = normalizar(c.cartoes.join('\n'));
  for (const termos of caso.espera.cita ?? []) if (!termos.some((x) => todos.includes(normalizar(x)))) falhas.push(`faltou: os cartões não trazem ${termos.join(' nem ')}`);
  for (const x of caso.espera.nao_cita ?? []) if (todos.includes(normalizar(x).trim())) falhas.push(`citou: ${x}`);
  return { ok: falhas.length === 0, falhas };
}
