import { z } from 'zod';
import { dataValida, FORMATO_DA_CHAVE, FORMATOS_DE_POST, linkDoLiame, motivoDoTexto } from './resumo-marketing.js';

// O pedido do próximo plano que sai da conversa com o Mister (P55; §20 de `docs/plano-conteudo.md`; D-PC-97 a D-PC-102). Um
// presidente da loja pede "um igual" pelo WhatsApp; o Regem guarda o pedido, avisa o Liame (o aviso é só gatilho: nada do
// pedido vai nele) e o Liame busca, monta e responde pela ligação da loja, com a permissão `marketing.plano.atender`,
// opcional e desligada no clique. O Regem manda no formato: esta é a cópia do contrato de lá
// (`backend/src/modules/integracao-api/marketing-pedido-plano.regras.ts` e `dto/marketing-pedido-plano.dto.ts`), campo a
// campo. O que chega é DADO de outro sistema: o objetivo e o produto são conferidos contra o que o Liame conhece antes de
// virar pedido de plano, e o nome de quem pediu só se mostra (D-PC-98). O que sai é conferido aqui antes do envio: o que o
// Regem recusaria (campo desconhecido = 422) é defeito do Liame, e fica visível para a distribuição.

/** A permissão das três rotas no Regem (D-PC-97). */
export const ESCOPO_DO_PEDIDO_DE_PLANO = 'marketing.plano.atender' as const;
/** O `tipo` do aviso que o Regem manda no mesmo endereço dos outros avisos. */
export const TIPO_DO_AVISO_DO_PEDIDO = 'marketing.plano.pedido' as const;
/** Quantos pedidos a lista do Regem traz de cada vez (os abertos e ainda no prazo). */
export const PEDIDOS_POR_LISTA = 20;
/** A resposta cabe em 8 KB (o Regem recusa acima: 413 `corpo-grande`). */
export const TAMANHO_MAXIMO_DA_RESPOSTA = 8 * 1024;

/** Os motivos do "não deu" que o Regem aceita: a frase que o presidente lê é a do Regem. */
export const MOTIVOS_DO_NAO_DEU = ['montagem_falhou', 'limite_do_mes', 'limite_de_custo', 'formato_desligado', 'conta_desconectada', 'funcao_desligada', 'outro'] as const;
export type MotivoDoNaoDeu = (typeof MOTIVOS_DO_NAO_DEU)[number];

/** As situações em que o Regem já não espera resposta. */
export const SITUACOES_ACABADAS_NO_REGEM: readonly string[] = ['pronto', 'nao_deu', 'ja_havia', 'vencido'];

const Data = z.string().refine(dataValida, { message: 'data AAAA-MM-DD que existe' });
const Instante = z.iso.datetime({ offset: true });

/** Um pedido, como a lista e a busca devolvem. O campo novo do Regem não derruba a leitura (não é `strictObject`). */
export const PedidoDePlanoRegem = z.object({
  id: z.uuid(),
  loja_id: z.string().min(1).max(100),
  situacao: z.string().regex(/^[a-z_]+$/).max(40),
  pedido_em: Instante,
  vence_em: Instante,
  pedido_por: z.object({ nome: z.string().max(300) }),
  periodo: z.object({ inicio: Data, fim: Data }),
  formatos: z
    .array(z.object({ formato: z.enum(FORMATOS_DE_POST), quantidade: z.int().min(1).max(100) }))
    .min(1)
    .max(FORMATOS_DE_POST.length),
  objetivo: z.string().regex(FORMATO_DA_CHAVE).nullable(),
  produto_destaque: z.string().max(80).nullable(),
});
export type PedidoDePlanoRegem = z.infer<typeof PedidoDePlanoRegem>;

/** A lista dos pedidos abertos: só o id decide o que buscar (o pedido inteiro vem da busca, que marca `buscado` lá). */
export const PedidosDePlanoRegem = z.object({ pedidos: z.array(z.object({ id: z.uuid(), situacao: z.string().max(40) })).max(100) });
export type PedidosDePlanoRegem = z.infer<typeof PedidosDePlanoRegem>;

const Contagem = z.int().min(0).max(1000);
const Dolares = z
  .number()
  .min(0)
  .max(1000)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, { message: 'até 2 casas' });

/** O corpo da resposta (`ResponderPedidoDePlano` do Regem), com as regras que cruzam campos (`problemasDaResposta` de lá). */
export const RespostaDoPedidoRegem = z
  .strictObject({
    situacao: z.enum(['pronto', 'nao_deu', 'ja_havia']),
    motivo: z.enum(MOTIVOS_DO_NAO_DEU).optional(),
    plano: z
      .strictObject({
        inicio: Data.optional(),
        fim: Data.optional(),
        postagens: Contagem.optional(),
        custo_usd: Dolares.optional(),
        fotos_faltando: Contagem.optional(),
        decidir_ate: Data.optional(),
        link: z.string().min(10).max(500).optional(),
      })
      .optional(),
    quem_pediu: z
      .string()
      .refine((v) => motivoDoTexto(v, 60) === null, { message: 'texto seguro de até 60' })
      .optional(),
    pedido_em: Instante.optional(),
  })
  .superRefine((c, ctx) => {
    const p = (message: string) => ctx.addIssue({ code: 'custom', message });
    if ((c.situacao === 'nao_deu') !== (c.motivo !== undefined)) p('o motivo vai só, e sempre, no "nao_deu"');
    if (c.situacao === 'pronto' && !c.plano) p('o "pronto" leva o plano');
    if (c.situacao === 'nao_deu' && c.plano) p('o "nao_deu" não leva o plano');
    if (c.situacao !== 'ja_havia' && (c.quem_pediu !== undefined || c.pedido_em !== undefined)) p('quem_pediu e pedido_em vão só no "ja_havia"');
    // Só a conferência da forma da resposta que o Liame monta (o fim do período não vem antes do começo): recusa, nunca libera
    // acesso nem função.
    // nosemgrep: ajinabraham.njsscan.generic.logic_bypass.node_logic_bypass
    if (c.plano?.inicio && c.plano.fim && c.plano.inicio > c.plano.fim) p('o fim do plano vem antes do começo');
  });
export type RespostaDoPedidoRegem = z.infer<typeof RespostaDoPedidoRegem>;

/** O que o Regem devolve à resposta gravada (ou repetida). */
export const RespostaGravadaRegem = z.object({
  id: z.string().min(1).max(100),
  situacao: z.string().regex(/^[a-z_]+$/).max(40),
  respondido_em: z.string().max(60),
});
export type RespostaGravadaRegem = z.infer<typeof RespostaGravadaRegem>;

/** Confere a resposta antes de sair: o formato do Regem, o link do app e o tamanho. Vazio = pode sair. */
export function problemasDaRespostaDoPedido(corpo: unknown, origemDoApp: string): string[] {
  const lido = RespostaDoPedidoRegem.safeParse(corpo);
  const problemas = lido.success ? [] : lido.error.issues.slice(0, 12).map((i) => `${i.path.join('.') || '(corpo)'}: ${i.message}`);
  const link = lido.success ? lido.data.plano?.link : undefined;
  if (link !== undefined && !linkDoLiame(link, origemDoApp)) problemas.push('link fora do endereço do Liame');
  if (Buffer.byteLength(JSON.stringify(corpo ?? null), 'utf8') > TAMANHO_MAXIMO_DA_RESPOSTA) problemas.push('a resposta passa de 8 KB');
  return problemas;
}
