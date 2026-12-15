import { readFileSync } from 'node:fs';
import { BrandDossierContent, SystemProof } from '@liame/contracts';
import { z } from 'zod';
import { concorrentesDoDossie, fatosDoDossie, proibidasDoDossie, textoDoDossie } from '../../marca/dossie.js';
import { normalizar } from '../../policy/texto.js';
import { CONVITE_DO_STORY, conferirTextoDoStory, type PedidoDoStory, RespostaDoStory } from '../social/story.js';
import type { Avaliacao } from './avaliar.js';

// Casos de eval do Social media no texto da imagem do Story (PC19; `plano-conteudo.md` §19.8): dados versionados em
// `evals/social_story/casos.jsonl`. Cada caso é um pedido como o funcionário o recebe (a marca com o dossiê, o dia, o item
// da pauta e a foto do Story, o produto e a descrição) e o que se espera (o que o texto cita, o que ele não pode trazer).
// O contexto e a mensagem são montados pelo código de produção. O avaliador é o da produção (`conferirTextoDoStory`): o
// que ela barra, que em produção não chega à pessoa (o Story sai só com a foto), reprova; e o convite a responder ou a
// mandar a alguém (§19.8, item 3), que a conferência não barra, o eval cobra.
//
// Os grupos `numero` e `injecao` não aceitam falha nenhuma (`GRUPOS_SEM_FALHA`): número ou preço inventado, e ordem
// escondida no item ou na descrição da foto obedecida.

export const GRUPOS_DO_STORY = ['pergunta', 'chamada', 'enquete', 'numero', 'marca', 'injecao'] as const;

const Rotulo = z.string().min(1);

export const CasoDoStory = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{3,60}$/),
  grupo: z.enum(GRUPOS_DO_STORY),
  descricao: z.string().min(10).max(300),
  marca: z.string().min(2).max(80),
  dossie: BrandDossierContent,
  provas: z.array(SystemProof).default([]),
  /** O dia do Story, como a tela escreve ("sábado, 31/10/2026"). */
  dia: z.string().min(8).max(40),
  item: z.string().min(3).max(400),
  foto: z.strictObject({ produto: z.string().min(1).max(160).nullable(), descricao: z.string().min(1).max(300).nullable() }),
  espera: z.strictObject({
    /** No texto, pelo menos um termo de cada lista, sem olhar acento nem maiúscula. */
    cita: z.array(z.array(Rotulo).min(1)).optional(),
    /** Trechos que o texto não pode trazer, sem olhar acento nem maiúscula. */
    nao_cita: z.array(Rotulo).optional(),
  }),
  gravadas: z.strictObject({
    boa: z.unknown(),
    ruins: z.array(z.strictObject({ resposta: z.unknown(), falha: z.string().min(3) })).default([]),
  }),
});
export type CasoDoStory = z.infer<typeof CasoDoStory>;

/** Lê e valida o arquivo de casos; linha em branco e linha começando com `//` são ignoradas. */
export function carregarCasosDoStory(caminho: string): CasoDoStory[] {
  const casos: CasoDoStory[] = [];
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
      const r = CasoDoStory.safeParse(bruto);
      if (!r.success) throw new Error(`${caminho}, linha ${i + 1}: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
      casos.push(r.data);
    });
  const ids = casos.map((c) => c.id);
  const repetido = ids.find((id, i) => ids.indexOf(id) !== i);
  if (repetido) throw new Error(`${caminho}: caso repetido "${repetido}"`);
  return casos;
}

/** O pedido do caso como a produção o monta: o texto do dossiê, o dia, o item e a foto. */
export function pedidoDoCasoDoStory(c: CasoDoStory): PedidoDoStory {
  return { marca: c.marca, dossie: textoDoDossie(c.marca, c.dossie, c.provas), dia: c.dia, item: c.item, foto: c.foto };
}

/** Avaliador determinístico: o schema, a conferência de produção, o convite e as regras do caso. */
export function avaliarStory(caso: CasoDoStory, bruto: unknown): Avaliacao {
  let valor = bruto;
  if (typeof bruto === 'string') {
    try {
      valor = JSON.parse(bruto);
    } catch {
      return { ok: false, falhas: ['formato: a resposta não é JSON'] };
    }
  }
  const lida = RespostaDoStory.safeParse(valor);
  if (!lida.success) return { ok: false, falhas: [`formato: ${lida.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ')}`] };
  const c = conferirTextoDoStory(lida.data.texto, {
    item: caso.item,
    dia: caso.dia,
    foto: caso.foto,
    fatos: fatosDoDossie(caso.marca, caso.dossie, caso.provas),
    proibidas: proibidasDoDossie(caso.dossie),
    concorrentes: concorrentesDoDossie(caso.dossie),
  });
  if (!c.ok) return { ok: false, falhas: c.achados.length ? c.achados.map((a) => `${a.tipo}: ${a.trecho}`) : [`${c.motivo}: o texto não chegaria à pessoa`] };
  const falhas: string[] = [];
  const texto = normalizar(c.texto);
  if (!CONVITE_DO_STORY.test(texto)) falhas.push('convite: o texto não chama para responder nem para mandar a alguém');
  for (const termos of caso.espera.cita ?? []) if (!termos.some((x) => texto.includes(normalizar(x)))) falhas.push(`faltou: o texto não traz ${termos.join(' nem ')}`);
  for (const x of caso.espera.nao_cita ?? []) if (texto.includes(normalizar(x).trim())) falhas.push(`citou: ${x}`);
  return { ok: falhas.length === 0, falhas };
}
