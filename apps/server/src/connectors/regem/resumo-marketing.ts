import { z } from 'zod';

// O resumo do marketing que o Liame manda ao Regem para o Mister (plano de conteúdo, PC10; §9 de `docs/plano-conteudo.md`;
// D-PC-12, D-PC-40 a D-PC-49). A rota é a da PC11a do Regem: `POST {base}/marketing/resumo`, com a permissão
// `marketing.resumo.enviar`, opcional e desligada no clique (só pela ligação da loja). O Regem manda no formato: esta é a
// cópia do formato 1 de lá (`backend/src/modules/integracao-api/dto/marketing-resumo-integracao.dto.ts` e
// `marketing-resumo.regras.ts`), campo a campo, com a regra de cada decorador, e o campo desconhecido recusado
// (`strictObject`), como o Regem recusa (422 `formato-invalido`, nunca descarta). O corpo que sai é conferido aqui antes do
// envio: o que o Regem recusaria não sai (é defeito do Liame, e fica visível para a distribuição).
//
// O que nunca vai (§9.2): dado de cliente (nome, telefone), texto de comentário ou de Direct, segredo ou token. O formato não
// tem campo para nada disso, e o texto livre (o nome de um produto, de uma campanha, de uma data; a sugestão e o porquê)
// passa pela mesma régua do Regem (`motivoDoTexto`): curto, sem quebra de linha, sem endereço da internet, sem e-mail, sem @
// de perfil, sem 10 dígitos seguidos (telefone, CPF, CNPJ) e sem nada que pareça chave de acesso.

/** A permissão da rota no Regem (D-PC-40). */
export const ESCOPO_DO_RESUMO = 'marketing.resumo.enviar' as const;
/** A versão do formato que o Regem entende (a outra volta 422 `formato-nao-suportado`). */
export const FORMATO_DO_RESUMO = 1 as const;
/** O corpo cabe em 64 KB (o Regem recusa acima: 413 `corpo-grande`). */
export const TAMANHO_MAXIMO_DO_RESUMO = 64 * 1024;

export const TIPOS_DO_RESUMO = ['semana', 'dia', 'aviso'] as const;
export type TipoDoResumo = (typeof TIPOS_DO_RESUMO)[number];
export const FORMATOS_DE_POST = ['foto', 'carrossel', 'reels', 'stories', 'video'] as const;
export type FormatoDoResumo = (typeof FORMATOS_DE_POST)[number];
export const ORIGENS_DA_CAMPANHA = ['post', 'plano', 'manual'] as const;
export const SITUACOES_DO_OBJETIVO = ['no_caminho', 'abaixo', 'acima'] as const;
export const TIPOS_DA_AGENDA = ['data_comemorativa', 'evento', 'tendencia'] as const;
export const ACOES_DA_SUGESTAO = ['continuar', 'ajustar', 'mudar'] as const;
export const TIPOS_DE_AVISO = ['conta_desconectada', 'publicacao_falhou', 'aprovacao_vencendo', 'plano_acabando'] as const;
export type TipoDoAviso = (typeof TIPOS_DE_AVISO)[number];
export const SITUACOES_DO_AVISO = ['aberto', 'fechado'] as const;
export const CONTAS_DO_AVISO = ['instagram', 'facebook', 'meta'] as const;

/** Uma palavra-chave estável (o objetivo, a métrica, a situação da campanha): minúsculas e `_`, até 40. */
export const FORMATO_DA_CHAVE = /^[a-z][a-z0-9_]{0,39}$/;
/** A chave do aviso (a referência do tipo aviso): minúsculas, números e `._:-`, até 80; a mesma para abrir e fechar. */
export const FORMATO_DA_CHAVE_DO_AVISO = /^[a-z0-9][a-z0-9._:-]{0,79}$/;

/** Caractere de controle e os separadores de linha e de parágrafo do Unicode (pela classe, como o Regem: LIC-306). */
const CONTROLE = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const ENDERECO = /(https?:\/\/|www\.)/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PERFIL = /(^|[^\w])@\w/;
// 10 dígitos ou mais seguidos (com espaço, ponto, traço ou parênteses no meio): telefone, CPF, CNPJ.
const DIGITOS = /\d(?:[\s.()-]*\d){9,}/;
const PREFIXO_DE_CHAVE = /\b(rgm_it_|dms_lg_|whsec_|sk-[a-z0-9]|bearer\s)/i;
const TOKEN_JWT = /\beyJ[\w-]{8,}\.[\w-]{8,}/;
const SEQUENCIA_LONGA = /[A-Za-z0-9_+/=-]{32,}/;
const ESPACO = /\s/;

/**
 * O texto livre que pode entrar, pela régua do Regem (`motivoDoTexto` de `marketing-resumo.regras.ts`, a mesma ordem e as
 * mesmas expressões): devolve o motivo da recusa, ou nulo. Os textos têm teto conhecido (até 300), então as expressões
 * rodam sobre texto curto (V41).
 */
export function motivoDoTexto(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return 'precisa ser texto';
  const t = v.trim();
  if (!t) return 'não pode ficar vazio';
  if (v.length > max) return `pode ter até ${max} caracteres`;
  if (casa(CONTROLE, v)) return 'não pode ter quebra de linha nem caractere de controle';
  if (casa(ENDERECO, v)) return 'não pode ter endereço da internet (o link vai no campo link)';
  if (casa(EMAIL, v)) return 'não pode ter e-mail';
  if (casa(PERFIL, v)) return 'não pode ter @ de perfil';
  if (casa(DIGITOS, v)) return 'não pode ter telefone ou documento';
  if (casa(PREFIXO_DE_CHAVE, v) || casa(TOKEN_JWT, v)) return 'não pode ter chave de acesso';
  if (casa(SEQUENCIA_LONGA, v)) return 'não pode ter sequência longa sem espaço (parece chave de acesso)';
  return null;
}

/** A expressão fixa casa com o texto (já com o teto de tamanho conferido por quem chama). */
function casa(expressao: RegExp, texto: string): boolean {
  return expressao.test(texto);
}

/** "AAAA-MM-DD" que existe no calendário, entre 2000 e 2200 (a régua do Regem). */
export function dataValida(v: unknown): boolean {
  if (typeof v !== 'string' || v.length !== 10) return false;
  const [a, m, d] = v.split('-').map(Number) as [number, number, number];
  if (!Number.isInteger(a) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (a < 2000 || a > 2200 || m < 1 || m > 12 || d < 1) return false;
  return v === `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` && d <= new Date(Date.UTC(a, m, 0)).getUTCDate();
}

/**
 * O link para a tela do Liame (D-PC-47): `https`, sem usuário e senha, sem espaço, até 500 caracteres, da origem do app do
 * Liame. O Regem só aceita os da lista dele (`INTEGRACAO_LIAME_LINKS`, padrão `https://app.agencialiame.com`).
 */
export function linkDoLiame(v: unknown, origem: string): boolean {
  if (typeof v !== 'string' || v.length < 10 || v.length > 500 || casa(ESPACO, v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password && u.origin === origem;
  } catch {
    return false;
  }
}

const UM_BILHAO = 1_000_000_000;
/** Quantas casas decimais tem um número (o `maxDecimalPlaces` do `IsNumber` do Regem). */
function casas(n: number): number {
  if (Number.isInteger(n)) return 0;
  const texto = String(n);
  if (texto.includes('e')) return 99;
  return (texto.split('.')[1] ?? '').length;
}

const Contagem = z.number().int().min(0).max(UM_BILHAO);
const Centavos = z.number().int().min(0).max(100 * UM_BILHAO);
const Numero = z
  .number()
  .min(-UM_BILHAO)
  .max(UM_BILHAO)
  .refine((n) => Number.isFinite(n) && casas(n) <= 4, { message: 'até 4 casas' });
const Data = z.string().refine(dataValida, { message: 'data AAAA-MM-DD que existe' });
const Instante = z.iso.datetime({ offset: true });
const Chave = z.string().regex(FORMATO_DA_CHAVE);
const TextoSeguro = (max: number) => z.string().refine((v) => motivoDoTexto(v, max) === null, { message: `texto seguro de até ${max}` });
const Link = z.string().min(10).max(500).nullable().optional();
const Formato = z.enum(FORMATOS_DE_POST);
const Uuid = z.uuid();

// A · o plano em andamento
const FormatoDoPlano = z.strictObject({ formato: Formato, planejados: Contagem, publicados: Contagem, atrasados: Contagem, falharam: Contagem });
const AprovacaoPendente = z.strictObject({ quantidade: Contagem, prazo: Instante.nullable().optional() });
const DiaDaAgenda = z.strictObject({ dia: Data, formato: Formato, quantidade: Contagem });
export const BlocoPlano = z.strictObject({
  objetivo: Chave,
  inicio: Data,
  fim: Data,
  formatos: z.array(FormatoDoPlano).max(10),
  aguardando_aprovacao: AprovacaoPendente,
  proximos_7_dias: z.array(DiaDaAgenda).max(70),
  link: Link,
});
export type BlocoPlano = z.infer<typeof BlocoPlano>;

// B · o desempenho do conteúdo
const DesempenhoDoFormato = z.strictObject({
  formato: Formato,
  posts: Contagem,
  alcance: Contagem,
  visualizacoes: Contagem,
  envios: Contagem,
  salvos: Contagem,
  comentarios: Contagem,
  alcance_medio: Numero,
});
const PostDoResumo = z.strictObject({ formato: Formato, publicado_em: Instante, alcance: Contagem, envios: Contagem, salvos: Contagem, link: Link });
const Comparacao = z.strictObject({ alcance_semana_anterior_pct: Numero.nullable().optional(), alcance_media_4_semanas_pct: Numero.nullable().optional() });
export const BlocoDesempenho = z.strictObject({
  formatos: z.array(DesempenhoDoFormato).max(10),
  // Como o DTO do Regem (PC11a): "Ainda não medido pelo Liame: null (nunca zero)".
  seguidores_ganhos: z.number().int().min(-UM_BILHAO).max(UM_BILHAO).nullable().optional(),
  visitas_perfil: Contagem.nullable().optional(),
  melhores: z.array(PostDoResumo).max(3),
  piores: z.array(PostDoResumo).max(3),
  comparacao: Comparacao.nullable().optional(),
});
export type BlocoDesempenho = z.infer<typeof BlocoDesempenho>;

// C · o que virou venda (dinheiro)
const VendasNoPeriodo = z.strictObject({ pedidos: Contagem, receita_centavos: Centavos });
const ProdutoDestacado = z.strictObject({ produto_id: Uuid.nullable().optional(), nome: TextoSeguro(80), antes: VendasNoPeriodo, durante: VendasNoPeriodo });
export const BlocoVendas = z.strictObject({ pedidos: Contagem, receita_centavos: Centavos, cupons_usados: Contagem, produto_destacado: ProdutoDestacado.nullable().optional() });
export type BlocoVendas = z.infer<typeof BlocoVendas>;

// D · as campanhas (dinheiro)
const CampanhaDoResumo = z.strictObject({
  nome: TextoSeguro(80),
  origem: z.enum(ORIGENS_DA_CAMPANHA),
  inicio: Data,
  fim: Data.nullable().optional(),
  verba_gasta_centavos: Centavos,
  verba_planejada_centavos: Centavos,
  pedidos: Contagem,
  receita_centavos: Centavos,
  situacao: Chave,
  link: Link,
});
export const BlocoCampanhas = z.strictObject({
  verba_gasta_centavos: Centavos,
  verba_planejada_centavos: Centavos,
  pedidos: Contagem,
  receita_centavos: Centavos,
  custo_por_pedido_centavos: Centavos.nullable().optional(),
  retorno: Numero.nullable().optional(),
  ritmo: Chave.nullable().optional(),
  itens: z.array(CampanhaDoResumo).max(20),
});
export type BlocoCampanhas = z.infer<typeof BlocoCampanhas>;

// E · o objetivo
export const BlocoObjetivo = z.strictObject({ metrica: Chave, meta: Numero, realizado: Numero, situacao: z.enum(SITUACOES_DO_OBJETIVO) });

// F · o material
const ItemAProduzir = z.strictObject({ nome: TextoSeguro(80), formato: Formato, produto_id: Uuid.nullable().optional() });
export const BlocoMaterial = z.strictObject({
  fotos_novas: Contagem,
  videos_novos: Contagem,
  itens_parados: Contagem,
  a_produzir: z.array(ItemAProduzir).max(30),
  link: Link,
});
export type BlocoMaterial = z.infer<typeof BlocoMaterial>;

// G · o que vem aí
const ItemDaAgenda = z.strictObject({ data: Data, tipo: z.enum(TIPOS_DA_AGENDA), nome: TextoSeguro(80), sugestao: TextoSeguro(200).nullable().optional() });
export const BlocoAgenda = z.strictObject({ itens: z.array(ItemDaAgenda).max(30) });
export type BlocoAgenda = z.infer<typeof BlocoAgenda>;

// H · as sugestões
const NumeroDaSugestao = z.strictObject({ chave: Chave, valor: Numero });
const SugestaoDoResumo = z.strictObject({
  acao: z.enum(ACOES_DA_SUGESTAO),
  texto: TextoSeguro(200),
  porque: TextoSeguro(300),
  numeros: z.array(NumeroDaSugestao).max(6),
  link: Link,
});
export const BlocoSugestoes = z.strictObject({ itens: z.array(SugestaoDoResumo).max(10) });
export type BlocoSugestoes = z.infer<typeof BlocoSugestoes>;

// I · os avisos
export const AvisoDoMarketing = z.strictObject({
  tipo: z.enum(TIPOS_DE_AVISO),
  situacao: z.enum(SITUACOES_DO_AVISO),
  desde: Instante,
  ate: Instante.nullable().optional(),
  prazo: Instante.nullable().optional(),
  // D-AG-19: só no plano acabando, o último dia para pedir o próximo sem perder a folga das peças.
  decidir_ate: Data.nullable().optional(),
  conta: z.enum(CONTAS_DO_AVISO).nullable().optional(),
  formato: Formato.nullable().optional(),
  tentativas: z.number().int().min(0).max(1000).nullable().optional(),
  quantidade: Contagem.nullable().optional(),
  link: Link,
});
export type AvisoDoMarketing = z.infer<typeof AvisoDoMarketing>;
export const BlocoAvisos = z.strictObject({ itens: z.array(AvisoDoMarketing).max(20) });
export type BlocoAvisos = z.infer<typeof BlocoAvisos>;

export const BlocosDoResumo = z.strictObject({
  plano: BlocoPlano.nullable().optional(),
  desempenho: BlocoDesempenho.nullable().optional(),
  vendas: BlocoVendas.nullable().optional(),
  campanhas: BlocoCampanhas.nullable().optional(),
  objetivo: BlocoObjetivo.nullable().optional(),
  material: BlocoMaterial.nullable().optional(),
  agenda: BlocoAgenda.nullable().optional(),
  sugestoes: BlocoSugestoes.nullable().optional(),
  avisos: BlocoAvisos.nullable().optional(),
});
export type BlocosDoResumo = z.infer<typeof BlocosDoResumo>;

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/**
 * O corpo inteiro (`EnviarResumoMarketing` do Regem), com as regras que cruzam campos (`problemasDoResumo` de lá): o
 * período e a referência de cada tipo, o que cada tipo leva. A hora de geração contra o relógio do Regem (até 5 minutos à
 * frente, não mais velha que 13 meses) é do relógio de lá: o Liame manda a hora em que gerou.
 */
export const ResumoMarketingRegem = z
  .strictObject({
    formato: z.literal(FORMATO_DO_RESUMO),
    tipo: z.enum(TIPOS_DO_RESUMO),
    referencia: z.string().regex(FORMATO_DA_CHAVE_DO_AVISO),
    periodo: z.strictObject({ de: Data, ate: Data }).nullable().optional(),
    gerado_em: Instante,
    blocos: BlocosDoResumo.nullable().optional(),
    aviso: AvisoDoMarketing.nullable().optional(),
  })
  .superRefine((c, ctx) => {
    const p = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (c.tipo === 'aviso') {
      if (c.periodo) p('o aviso não leva periodo');
      if (c.blocos) p('o aviso não leva blocos');
      if (!c.aviso) p('o tipo aviso precisa do campo aviso');
      return;
    }
    if (c.aviso) p(`o tipo ${c.tipo} não leva o campo aviso`);
    if (!c.periodo) return p(`o tipo ${c.tipo} precisa do periodo`);
    if (!c.blocos || !Object.values(c.blocos).some((b) => b !== undefined && b !== null)) p(`o tipo ${c.tipo} precisa de ao menos um bloco`);
    const dias = diasEntre(c.periodo.de, c.periodo.ate);
    if (dias < 0) p('periodo: "de" depois de "ate"');
    else if (c.tipo === 'semana' && dias !== 6) p('periodo da semana: 7 dias');
    else if (c.tipo === 'dia' && dias > 6) p('periodo da atualização do dia: de 1 a 7 dias');
    if (c.referencia !== (c.tipo === 'semana' ? c.periodo.de : c.periodo.ate)) p(`referencia do tipo ${c.tipo}`);
  });
export type ResumoMarketingRegem = z.infer<typeof ResumoMarketingRegem>;

/**
 * Os links do corpo (todos os campos `link`, em qualquer nível): a conferência da origem fica fora do esquema porque a
 * origem é a do app desta instalação.
 */
export function linksDoCorpo(v: unknown, achados: string[] = []): string[] {
  if (Array.isArray(v)) for (const x of v) linksDoCorpo(x, achados);
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (k === 'link' && typeof x === 'string') achados.push(x);
      else linksDoCorpo(x, achados);
    }
  }
  return achados;
}

/**
 * Confere o corpo antes de sair: o formato do Regem, os links da origem do app e o tamanho. Devolve os problemas (vazio =
 * pode sair). O que sai daqui recusado é defeito do Liame: a fila guarda e a distribuição vê.
 */
export function problemasDoCorpo(corpo: unknown, origemDoApp: string): string[] {
  const lido = ResumoMarketingRegem.safeParse(corpo);
  const problemas = lido.success ? [] : lido.error.issues.slice(0, 12).map((i) => `${i.path.join('.') || '(corpo)'}: ${i.message}`);
  for (const l of linksDoCorpo(corpo)) if (!linkDoLiame(l, origemDoApp)) problemas.push('link fora do endereço do Liame');
  if (Buffer.byteLength(JSON.stringify(corpo ?? null), 'utf8') > TAMANHO_MAXIMO_DO_RESUMO) problemas.push('o corpo passa de 64 KB');
  return problemas;
}

/** A resposta do Regem (`ResumoMarketingGuardado`): o resumo como ficou guardado. */
export const ResumoGuardadoRegem = z.object({
  id: z.string().min(1).max(100),
  tipo: z.enum(TIPOS_DO_RESUMO),
  referencia: z.string().max(80),
  gerado_em: z.string().max(60),
  recebido_em: z.string().max(60),
  situacao: z.enum(['gravado', 'ignorado']),
});
export type ResumoGuardadoRegem = z.infer<typeof ResumoGuardadoRegem>;
