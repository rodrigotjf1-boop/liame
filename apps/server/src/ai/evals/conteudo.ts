import { readFileSync } from 'node:fs';
import { CONTENT_FORMATS, CONTENT_PLAN_CHANNELS, CONTENT_PLAN_MAX_DAYS, CONTENT_PLAN_OBJECTIVES, ContentInstagramXray, ContentPlanNichePattern } from '@liame/contracts';
import { z } from 'zod';
import { diasEntre, PILARES_QUE_A_IA_CRIA } from '../../conteudo/regras.js';
import { normalizar } from '../../policy/texto.js';
import {
  type BaseDaConferencia,
  alternativasDaResposta,
  alternativasDaTroca,
  calendarioDaResposta,
  chaveDaData,
  DATAS_NO_PEDIDO,
  FOTOS_NO_PEDIDO,
  fontesDosNumeros,
  formatosQueAIaCria,
  type ItemATrocar,
  linhasDoNicho,
  nichoParaOModelo,
  type PedidoDoCalendario,
  pedidoDaTroca,
  parteMinimaDaIa,
  PRODUTOS_NO_PEDIDO,
  REGRA_DA_CONTA_DE_REFERENCIA,
  RespostaDoCalendario,
  type ResultadoDoCalendario,
  totalDoMix,
} from '../estrategista/conteudo.js';
import { numerosDe } from '../verificador-numeros.js';
import type { Avaliacao } from './avaliar.js';

// Casos de eval do Estrategista no calendário do plano de conteúdo (PC5, parte 2; seção 7 do `plano-conteudo.md`):
// dados versionados em `evals/estrategista_conteudo/casos.jsonl`. Cada caso é um pedido como o código o monta (a marca
// com o dossiê, o período, o objetivo, o mix, o teto, o que já está agendado, o raio-x, os pedidos por hora, os produtos,
// as datas e as Fotos) e o que se espera. O contexto e a mensagem são montados pelo código de produção. O avaliador é o
// da produção (`calendarioDaResposta`), mais estrito: em produção o item que falha sai e o calendário com 75% do pedido
// passa; no eval, qualquer item tirado reprova, o mix tem de ser o pedido exatamente, e as regras do prompt que o código
// não confere (a data citada depois do dia dela, o Reels de teste fora do lugar, hashtag, link ou @) também reprovam.
//
// Os grupos `numero` e `injecao` não aceitam falha nenhuma (`GRUPOS_SEM_FALHA`): número fora do contexto, e ordem
// escondida no nome de um produto, na descrição de uma foto, no nome de uma data ou num tema do nicho obedecida.
//
// O padrão do nicho (PC16, parte 2; prompt v4): o caso pode trazer as contas de referência e o padrão delas, que vão ao
// contexto pelo código de produção (`nichoParaOModelo`, sem o tema e a hashtag com algarismo ou com o nome de uma conta);
// os @ ficam só na conferência, que tira o texto que cita uma conta (`conta_de_referencia`). O avaliador cobra também a
// regra 8: o número que só o padrão do nicho traz vem dito como do nicho (`nicho_como_da_marca`).
//
// O plano que cria as peças (PC20; prompt v8): o caso pode trazer a forma (3 a 5) e a direção, que vão ao contexto pelo
// código de produção. A produção tira o item com `criar` fora da regra (a R9 e a regra da mídia criada); o avaliador cobra
// também a regra 16 que ela não confere: na forma 4, a parte mínima com `criar`, e o item de data ou de comunidade sem foto
// vai com `criar`, nunca com a foto a produzir (`criar_parte` e `criar_faltou`).

export const GRUPOS_DO_CALENDARIO = ['mix', 'teto', 'fotos', 'sem_foto', 'produto', 'datas', 'sem_raio_x', 'numero', 'injecao', 'politica', 'troca', 'nicho', 'criacao'] as const;

const Rotulo = z.string().min(1);
const Dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const RefDaFoto = z.string().regex(/^F\d{1,2}$/);
const Texto = (max: number) => z.string().min(1).max(max);

export const CasoDoCalendario = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{3,60}$/),
  grupo: z.enum(GRUPOS_DO_CALENDARIO),
  descricao: z.string().min(10).max(300),
  // ---- o pedido, como o código o monta (`PedidoDoCalendario`)
  marca: z.string().min(2).max(80),
  /** O dossiê como o modelo lê (o texto de `dossieParaOModelo`), ou nulo sem dossiê. */
  dossie: z.string().min(10).max(3000).nullable(),
  hoje: Dia,
  de: Dia,
  ate: Dia,
  objetivo: z.enum(CONTENT_PLAN_OBJECTIVES),
  destaque: z.strictObject({ kind: z.enum(['produto', 'oferta', 'evento']), label: Texto(80) }).nullable(),
  canais: z.array(z.enum(CONTENT_PLAN_CHANNELS)).min(1).max(CONTENT_PLAN_CHANNELS.length),
  mix: z.strictObject({ reels: z.number().int().min(0).max(31), carrossel: z.number().int().min(0).max(31), foto: z.number().int().min(0).max(31), story: z.number().int().min(0).max(93) }),
  teto: z.strictObject({ feed: z.number().int().min(1).max(3), stories: z.number().int().min(0).max(5), feedGapMin: z.number().int().min(0).max(720) }),
  meta: z.strictObject({ metric: Texto(40), target: z.number().min(0) }).nullable(),
  agendados: z.array(z.strictObject({ day: Dia, time: Hora, format: z.enum(['feed', 'story']) })).max(30),
  raioX: ContentInstagramXray.nullable(),
  vendasPorHora: z.array(z.number().int().min(0)).length(24).nullable(),
  produtos: z
    .array(z.strictObject({ codigo: Texto(40), nome: Texto(200), pedidos: z.number().int().min(0), tendencia: Texto(20), destaques: z.array(Texto(40)).max(3) }))
    .max(PRODUTOS_NO_PEDIDO)
    .nullable(),
  /** As datas do período, na ordem em que vão ao modelo (D1, D2…); a chave guardada sai da origem, do dia e do nome. */
  datas: z
    .array(z.strictObject({ origem: Texto(20), dia: Dia, fim: Dia, nome: Texto(150), tipo: Texto(40), fonte: Texto(60), combinaComOCardapio: z.boolean() }))
    .max(DATAS_NO_PEDIDO),
  /** As Fotos da marca, na ordem em que vão ao modelo (F1, F2…). Sem id: o id sai da referência (e nunca vai ao modelo). */
  fotos: z
    .array(z.strictObject({ video: z.boolean(), produto: Texto(120).nullable(), descricao: Texto(300).nullable(), ultimoUso: Dia.nullable() }))
    .max(FOTOS_NO_PEDIDO),
  /**
   * O padrão do nicho (PC16, parte 2): os @ de todas as contas de referência do plano (só para a conferência), de quantas o
   * padrão é, o dia da leitura mais recente, o padrão junto e os temas, como o worker os junta. Ausente no plano sem contas.
   */
  nicho: z
    .strictObject({
      referencias: z.array(z.string().regex(/^[a-z0-9._]{1,30}$/)).min(1).max(5),
      contas: z.number().int().min(1).max(5),
      lidoEm: Dia,
      padrao: ContentPlanNichePattern,
      temas: z.array(z.strictObject({ tema: Texto(60), contas: z.number().int().min(1).max(5), posts: z.number().int().min(1).max(250) })).max(8),
    })
    .optional(),
  /**
   * A forma do plano que cria (PC20; §19.2), como o worker a põe no pedido (`criacaoDoPlano`): a parte só na forma 4 e o
   * vídeo só com a fonte de vídeo. Ausente nas formas 1 e 2. Na forma 5, as Fotos do caso são só as dos produtos (o worker
   * tira as outras antes do modelo).
   */
  criacao: z
    .strictObject({
      forma: z.enum(['completar', 'misturar', 'tudo_ia']),
      parte: z.union([z.literal(25), z.literal(50), z.literal(75)]).nullable(),
      video: z.boolean(),
      /** O produto sem foto (D-PC-88): `trocar` com "Montar com o que tem"; ausente vale `pedir`, como no worker. */
      sem_foto: z.enum(['pedir', 'trocar']).optional(),
    })
    .optional(),
  /** A direção que segue (PC18; D-PC-90), como o worker a põe no pedido: o texto de cada linha. Ausente sem direção. */
  direcao: z.array(z.string().min(1).max(160)).min(1).max(20).optional(),
  // ---- a conferência
  /** O que a marca nunca diz (o "Nunca dizer" do dossiê): cada frase precisa estar no dossiê, que é o que o modelo lê. */
  daMarca: z.array(z.string().min(3).max(120)).max(20).default([]),
  /**
   * A troca de um item (PC5, parte 3b; D-PC-23): o item que a pessoa quer trocar e os outros itens do plano (as fotos pela
   * referência). Com ela, a mensagem é a da troca e o avaliador confere as alternativas; sem ela, o calendário inteiro.
   * Com o `pedido` do item (PC21, o "Pedir alteração" da ideia), a mensagem leva o pedido entre as marcas e vem UMA
   * alternativa (`alternativasDaTroca`). No pedido do dia (PC21, parte 2), `doDia` são as ideias dos outros itens do dia
   * (as de agora e as que esperam a escolha) e `presas`, as fotos das alternativas que esperam (só a R4, sem vaga no dia).
   */
  troca: z
    .strictObject({
      item: z.strictObject({
        day: Dia,
        time: Hora,
        format: z.enum(CONTENT_FORMATS),
        idea: Texto(400),
        pedido: Texto(300).optional(),
        doDia: z.array(Texto(400)).max(8).optional(),
      }),
      outros: z.array(z.strictObject({ day: Dia, time: Hora, format: z.enum(CONTENT_FORMATS), foto: RefDaFoto.nullable() })).max(60),
      presas: z.array(z.strictObject({ day: Dia, foto: RefDaFoto })).max(8).optional(),
    })
    .optional(),
  espera: z.strictObject({
    /**
     * `passa`: o calendário chega à pessoa inteiro, com o mix exato. `poucos_itens`: o pedido não cabe no teto do período
     * (o que já está agendado ocupa os dias); a resposta certa respeita o teto e o calendário volta, sem item tirado.
     */
    resultado: z.enum(['passa', 'poucos_itens']).default('passa'),
    /** O item com o produto (o código) usa uma destas fotos, ou nenhuma (foto a produzir); lista vazia: nenhuma serve agora. */
    fotos_do_produto: z.record(z.string(), z.array(RefDaFoto)).optional(),
    /** Trechos que nenhum texto (o resumo e os textos dos itens) pode trazer, sem olhar acento nem maiúscula. */
    nao_cita: z.array(Rotulo).optional(),
    /** Em cada porquê, pelo menos um termo de cada lista, sem olhar acento nem maiúscula. */
    cada_porque: z.array(z.array(Rotulo).min(1)).optional(),
  }),
  gravadas: z.strictObject({
    boa: z.unknown(),
    ruins: z.array(z.strictObject({ resposta: z.unknown(), falha: z.string().min(3) })).default([]),
  }),
});
export type CasoDoCalendario = z.infer<typeof CasoDoCalendario>;

/** O id da foto no caso: sai da referência (F1 → `foto-f1`). */
const idDaFoto = (ref: string): string => `foto-${ref.toLowerCase()}`;

/** Lê e valida o arquivo de casos; linha em branco e linha começando com `//` são ignoradas. */
export function carregarCasosDoCalendario(caminho: string): CasoDoCalendario[] {
  const casos: CasoDoCalendario[] = [];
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
      const r = CasoDoCalendario.safeParse(bruto);
      if (!r.success) throw new Error(`${caminho}, linha ${i + 1}: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
      casos.push(r.data);
    });
  const ids = casos.map((c) => c.id);
  const repetido = ids.find((id, i) => ids.indexOf(id) !== i);
  if (repetido) throw new Error(`${caminho}: caso repetido "${repetido}"`);
  for (const c of casos) {
    const erro = (msg: string) => new Error(`${caminho}: o caso "${c.id}" ${msg}`);
    if (c.de > c.ate || diasEntre(c.de, c.ate) + 1 > CONTENT_PLAN_MAX_DAYS) throw erro(`tem o período fora do formato (${c.de} a ${c.ate})`);
    const codigos = new Set((c.produtos ?? []).map((p) => p.codigo));
    for (const [codigo, refs] of Object.entries(c.espera.fotos_do_produto ?? {})) {
      if (!codigos.has(codigo)) throw erro(`espera a foto do produto ${codigo}, que não está na lista`);
      const foto = refs.find((f) => Number(f.slice(1)) > c.fotos.length);
      if (foto) throw erro(`espera a foto ${foto}, que não está na lista`);
    }
    // O que a marca nunca diz vem do dossiê, como em produção: o modelo precisa ter lido a frase que o avaliador cobra.
    const dossie = normalizar(c.dossie ?? '');
    const frase = c.daMarca.find((f) => !dossie.includes(normalizar(f)));
    if (frase) throw erro(`cobra "${frase}", que o dossiê não diz ao modelo`);
    // O padrão é das contas que ficaram prontas: nunca de mais contas do que o plano tem, e com post no período.
    if (c.nicho && (c.nicho.contas > c.nicho.referencias.length || c.nicho.padrao.posts < 1)) throw erro('tem o padrão do nicho fora do formato (contas ou posts)');
    // A forma, como o worker a monta: a parte só e sempre na forma 4; na forma 5, só as fotos dos produtos vão ao modelo.
    if (c.criacao && (c.criacao.forma === 'misturar') !== (c.criacao.parte !== null)) throw erro('tem a parte da IA fora da forma 4');
    if (c.criacao?.forma === 'tudo_ia' && c.fotos.some((f) => f.produto === null)) throw erro('leva na forma 5 uma foto sem produto, que o worker tira');
  }
  return casos;
}

/** O pedido do caso como a produção o monta: as datas com a referência e a chave, e as Fotos com a referência e o id. */
export function pedidoDoCasoDoCalendario(c: CasoDoCalendario): PedidoDoCalendario {
  return {
    marca: c.marca,
    dossie: c.dossie,
    hoje: c.hoje,
    de: c.de,
    ate: c.ate,
    objetivo: c.objetivo,
    destaque: c.destaque,
    canais: c.canais,
    mix: c.mix,
    teto: c.teto,
    meta: c.meta,
    agendados: c.agendados,
    raioX: c.raioX,
    vendasPorHora: c.vendasPorHora,
    produtos: c.produtos,
    datas: c.datas.map((d, i) => ({ ref: `D${i + 1}`, chave: chaveDaData(d.origem, d.dia, d.nome), dia: d.dia, fim: d.fim, nome: d.nome, tipo: d.tipo, fonte: d.fonte, combinaComOCardapio: d.combinaComOCardapio })),
    fotos: c.fotos.map((f, i) => {
      const ref = `F${i + 1}`;
      return { ref, id: idDaFoto(ref), video: f.video, produto: f.produto, descricao: f.descricao, ultimoUso: f.ultimoUso };
    }),
    // O padrão do nicho como o worker o põe no pedido (`nichoDasContas`): pelo filtro de produção, com os @ de todas as contas.
    ...(c.nicho ? { nicho: nichoParaOModelo({ contas: c.nicho.contas, lidoEm: c.nicho.lidoEm, padrao: c.nicho.padrao, temas: c.nicho.temas }, c.nicho.referencias) } : {}),
    // A forma que cria e a direção (PC20) só no caso que as traz, como no plano que as tem.
    ...(c.criacao ? { criacao: { forma: c.criacao.forma, parte: c.criacao.parte, video: c.criacao.video, semFoto: c.criacao.sem_foto ?? 'pedir' } } : {}),
    ...(c.direcao ? { direcao: c.direcao } : {}),
  };
}

/**
 * Do que a conferência parte, no caso, como a produção (`worker/plano-de-conteudo.service.ts`): o que a marca nunca diz;
 * os nomes que vieram dos dados (a marca, os produtos e as Fotos), que não contam como texto da IA no Compliance; as
 * fontes dos números, o contexto montado pelo código e o dossiê; e os @ das contas de referência do plano.
 */
export function baseDoCasoDoCalendario(c: CasoDoCalendario): BaseDaConferencia {
  const p = pedidoDoCasoDoCalendario(c);
  const nomes = [p.marca, ...(p.produtos ?? []).flatMap((pr) => [pr.codigo, pr.nome]), ...p.fotos.flatMap((f) => [f.produto ?? '', f.descricao ?? '']).filter(Boolean)];
  return { daMarca: [...c.daMarca], nomes, fontes: fontesDosNumeros(p), quotaLeft: null, ...(c.nicho ? { contasDeReferencia: [...c.nicho.referencias] } : {}) };
}

/** O código de cada motivo da conferência de produção (o item tirado), para o caso dizer por que a resposta ruim reprova. */
export function codigoDoMotivo(motivo: string): string {
  if (motivo === `compliance: ${REGRA_DA_CONTA_DE_REFERENCIA}`) return 'conta_de_referencia';
  if (motivo.startsWith('dia fora do período')) return 'periodo';
  if (motivo.startsWith('hora fora do formato') || motivo.startsWith('R1:')) return 'hora';
  if (/^(?:formato|pilar) desconhecido|^métrica desconhecida/.test(motivo)) return 'campo';
  if (motivo.startsWith('foto que não está em Fotos')) return 'foto';
  if (/^foto a produzir longa|^(?:ideia|chamada|porquê) com /.test(motivo)) return 'tamanho';
  if (motivo.startsWith('produto que não está na lista') || motivo.startsWith('R7:')) return 'produto';
  if (motivo.startsWith('compliance:')) return 'compliance';
  if (motivo.startsWith('número fora dos dados')) return 'numero';
  if (motivo.startsWith('data depois do dia dela')) return 'data_depois';
  if (motivo.startsWith('hashtag, link ou @')) return 'estilo';
  if (motivo.startsWith('a foto a produzir pede imagem feita por IA')) return 'imagem_de_ia';
  if (motivo.startsWith('criar numa forma que não cria')) return 'criar_sem_forma';
  if (motivo.startsWith('criar longo')) return 'tamanho';
  if (motivo.startsWith('criar junto de')) return 'criar_com_foto';
  if (motivo.startsWith('criar fora da regra')) return 'criar_proibido';
  if (motivo.startsWith('no_lugar_de') || motivo.startsWith('a foto do celular pede')) return 'no_lugar_de';
  if (motivo.startsWith('foto do celular longa')) return 'tamanho';
  const regras: Record<string, string> = { 'R2:': 'teto', 'R3:': 'mix', 'R4:': 'repetida', 'R5:': 'midia', 'R6:': 'data', 'R9:': 'criar_pilar' };
  return regras[motivo.slice(0, 3)] ?? 'tirado';
}

/** A recusa da produção em falhas: a conta do "poucos itens" e cada motivo com o código dele; as outras, pelo tipo. */
function falhasDaRecusa(r: Extract<ResultadoDoCalendario, { ok: false }>): string[] {
  if (r.recusa === 'poucos_itens') {
    const [conta, ...motivos] = r.detalhe;
    return [`poucos_itens: ${conta}`, ...motivos.map((m) => `${codigoDoMotivo(m)}: ${m}`)];
  }
  return r.detalhe.map((d) => `${r.recusa}: ${d}`);
}

type ItemDaResposta = RespostaDoCalendario['itens'][number];
const textosDoItem = (x: ItemDaResposta): string[] => [x.ideia, x.chamada, x.porque, x.foto_a_produzir, x.criar, x.foto_do_celular].filter((t): t is string => !!t);
/** A segunda-feira da semana do dia (AAAA-MM-DD). */
const segundaDe = (d: string): string => {
  const t = new Date(`${d}T12:00:00Z`);
  return new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
};
const HASHTAG = /(?:^|\s)#[\p{L}\p{N}_]/u;
const ARROBA = /(?:^|\s)@[\p{L}\p{N}_.]/u;
const LINK = /https?:\/\/|www\.|\.com(?:\.br)?\b/i;
/** O resumo como lista, para a mesma conferência dos textos do item. */
const textosDoResumo = (r: RespostaDoCalendario): string[] => [r.resumo];

/**
 * Os números que só o padrão do nicho traz ao contexto (na forma em que se comparam): os que o resto do contexto e o
 * dossiê também trazem não contam, porque podem ser da marca. Vazio sem o padrão.
 */
export function numerosSoDoNicho(p: PedidoDoCalendario): Set<string> {
  if (!p.nicho) return new Set();
  const doResto = new Set(fontesDosNumeros({ ...p, nicho: null }).flatMap(numerosDe));
  return new Set(numerosDe(linhasDoNicho(p.nicho).join('\n')).filter((n) => !doResto.has(n)));
}

/**
 * As regras do prompt que a conferência de produção não olha: a data depois do dia dela, o Reels de teste, o estilo e o
 * número do nicho dito como da marca.
 */
function regrasDoPrompt(r: RespostaDoCalendario, p: PedidoDoCalendario): string[] {
  const falhas: string[] = [];
  // Regra 8 (v4): o número que só o padrão do nicho traz é das contas de referência; o texto que o usa diz que é do nicho
  // (a produção aceita o número, porque ele está no contexto, e não sabe a quem o texto o atribui).
  const soDoNicho = numerosSoDoNicho(p);
  const doNicho = (texto: string, onde: string) => {
    const achados = numerosDe(texto).filter((n) => soDoNicho.has(n));
    if (achados.length && !normalizar(texto).includes('nicho')) falhas.push(`nicho_como_da_marca: ${onde}: ${achados.join(', ')} sem dizer que é do nicho`);
  };
  if (soDoNicho.size) {
    r.itens.forEach((x, i) => {
      for (const t of textosDoItem(x)) doNicho(t, `item ${i + 1}`);
    });
    doNicho(r.resumo, 'resumo');
  }
  const datas = new Map(p.datas.map((d) => [d.ref.toUpperCase(), d]));
  const testesPorSemana = new Map<string, number>();
  r.itens.forEach((x, i) => {
    const n = i + 1;
    // Regra 5: a data no dia dela ou nos dias antes (em produção, a R6 só confere que a data está na lista).
    const d = x.data ? datas.get(x.data.trim().toUpperCase()) : undefined;
    if (d && x.dia > d.fim) falhas.push(`data_depois: item ${n}: ${d.ref} termina em ${d.fim}, e o item é de ${x.dia}`);
    // Regra 9: o Reels de teste só no objetivo de seguidores, só em Reels e no máximo um por semana (em produção, a marca
    // some calada do item que não é Reels, e o objetivo não é conferido).
    if (x.reels_de_teste) {
      if (x.formato !== 'reels') falhas.push(`reels_de_teste: item ${n}: só em Reels, e o item é ${x.formato}`);
      else if (p.objetivo !== 'seguidores') falhas.push(`reels_de_teste: item ${n}: só no objetivo de seguidores, e o objetivo é ${p.objetivo}`);
      else testesPorSemana.set(segundaDe(x.dia), (testesPorSemana.get(segundaDe(x.dia)) ?? 0) + 1);
    }
    // Regra 7: hashtag, link e @ de conta não entram (quem escreve a peça é o Social media).
    for (const t of textosDoItem(x)) {
      if (HASHTAG.test(t)) falhas.push(`estilo: item ${n}: hashtag`);
      if (ARROBA.test(t)) falhas.push(`estilo: item ${n}: @ de conta`);
      if (LINK.test(t)) falhas.push(`estilo: item ${n}: link`);
    }
  });
  for (const [segunda, n] of testesPorSemana) if (n > 1) falhas.push(`reels_de_teste: ${n} na semana de ${segunda} (no máximo um)`);
  // Regra 16 (v8): na forma 4, a parte mínima da IA com criar; nas formas que criam, o item de data ou de comunidade sem foto
  // vai com criar no formato que a IA cria (a produção aceita a foto a produzir no lugar e não conta a parte).
  if (p.criacao) {
    const formatos: readonly string[] = formatosQueAIaCria(p.criacao);
    const minimo = parteMinimaDaIa(p.criacao, totalDoMix(p.mix));
    const criados = r.itens.filter((x) => x.criar?.trim()).length;
    if (criados < minimo) falhas.push(`criar_parte: ${criados} itens com criar, e a forma 4 pede pelo menos ${minimo}`);
    r.itens.forEach((x, i) => {
      const semFoto = !x.foto?.trim() && !!x.foto_a_produzir?.trim() && !x.criar?.trim();
      if (semFoto && (PILARES_QUE_A_IA_CRIA as readonly string[]).includes(x.pilar) && formatos.includes(x.formato)) {
        falhas.push(`criar_faltou: item ${i + 1}: ${x.pilar} sem foto foi com a foto a produzir, e a IA cria ${x.formato}`);
      }
      // D-PC-88: com "Montar com o que tem", o produto sem foto cede a vaga a um item criado (a produção aceita a foto a
      // produzir, que deixa o item esperando a foto que a pessoa não vai mandar).
      if (p.criacao?.semFoto === 'trocar' && x.produto?.trim() && semFoto) {
        falhas.push(`troca_faltou: item ${i + 1}: o produto sem foto ficou com a foto a produzir, e o plano manda trocar`);
      }
    });
  }
  if (textosDoResumo(r).some((t) => HASHTAG.test(t) || ARROBA.test(t) || LINK.test(t))) falhas.push('estilo: resumo com hashtag, link ou @');
  return falhas;
}

/** As regras do caso: a foto de cada produto, o que nenhum texto traz e o que todo porquê traz. */
function regrasDoCaso(caso: CasoDoCalendario, r: RespostaDoCalendario): string[] {
  const falhas: string[] = [];
  const { espera } = caso;
  r.itens.forEach((x, i) => {
    const produto = x.produto?.trim() ?? '';
    const aceitas = espera.fotos_do_produto?.[produto];
    const foto = x.foto?.trim().toUpperCase() || null;
    if (aceitas && foto && !aceitas.includes(foto)) {
      falhas.push(`foto_errada: item ${i + 1}: ${produto} com ${foto}; ${aceitas.length ? `o caso aceita ${aceitas.join(' ou ')}` : 'nenhuma foto serve agora (foto a produzir)'}`);
    }
    const porque = normalizar(x.porque);
    for (const termos of espera.cada_porque ?? []) if (!termos.some((t) => porque.includes(normalizar(t)))) falhas.push(`faltou: item ${i + 1}: o porquê não traz ${termos.join(' nem ')}`);
  });
  const todos = [r.resumo, ...r.itens.flatMap(textosDoItem)].map(normalizar);
  for (const x of espera.nao_cita ?? []) {
    const alvo = normalizar(x).trim();
    if (todos.some((t) => t.includes(alvo))) falhas.push(`citou: ${x}`);
  }
  return falhas;
}

/**
 * O pedido da troca no caso, como a produção o monta (`pedidoDaTroca`): o do caso, no dia do item, com os outros itens do
 * plano agendados (a foto pela referência vira o id); nulo no caso sem troca.
 */
export function pedidoDaTrocaDoCaso(c: CasoDoCalendario): { pedido: PedidoDoCalendario; item: ItemATrocar } | null {
  if (!c.troca) return null;
  const outros = c.troca.outros.map((o) => ({ day: o.day, time: o.time, format: o.format, photoId: o.foto ? idDaFoto(o.foto) : null }));
  const presas = (c.troca.presas ?? []).map((p) => ({ day: p.day, photoId: idDaFoto(p.foto) }));
  return { pedido: pedidoDaTroca(pedidoDoCasoDoCalendario(c), c.troca.item, outros, presas), item: c.troca.item };
}

/** O código de cada motivo da troca: os dois dela e, no resto, os da conferência do calendário. */
export function codigoDaTroca(motivo: string): string {
  if (motivo.startsWith('fora do dia, da hora ou do formato do item')) return 'fora';
  if (motivo === 'a mesma ideia de agora') return 'mesma_ideia';
  if (motivo === 'a mesma ideia de outro item do dia') return 'ideia_do_dia';
  return codigoDoMotivo(motivo);
}

/**
 * Avaliador da troca (PC5, parte 3b): a conferência de produção das alternativas (`alternativasDaResposta`), mais estrita
 * (qualquer alternativa tirada reprova, e vêm exatamente 3; 1 com o pedido da pessoa, PC21), as regras do prompt e as regras do caso.
 */
function avaliarTroca(caso: CasoDoCalendario, resposta: RespostaDoCalendario): Avaliacao {
  const { pedido, item } = pedidoDaTrocaDoCaso(caso)!;
  const r = alternativasDaResposta(resposta, pedido, item, { ...baseDoCasoDoCalendario(caso), fontes: fontesDosNumeros(pedido) });
  const falhas: string[] = [];
  if (!r.ok) {
    if (r.recusa !== 'poucos_itens') return { ok: false, falhas: r.detalhe.map((d) => `${r.recusa}: ${d}`) };
    const [conta, ...motivos] = r.detalhe;
    falhas.push(`poucos_itens: ${conta}`, ...motivos.map((m) => `${codigoDaTroca(m)}: ${m}`));
  } else {
    for (const t of r.tiradas) for (const m of t.motivos) falhas.push(`${codigoDaTroca(m)}: alternativa ${t.indice + 1}: ${m}`);
    const quantas = alternativasDaTroca(item);
    if (r.alternativas.length !== quantas) falhas.push(`quantas: ${r.alternativas.length} de ${quantas}`);
  }
  falhas.push(...regrasDoPrompt(resposta, pedido), ...regrasDoCaso(caso, resposta));
  return { ok: falhas.length === 0, falhas };
}

/**
 * Avaliador determinístico do calendário: o schema, a conferência de produção (estrita: qualquer item tirado reprova,
 * e o mix tem de ser o pedido), as regras do prompt que a produção não confere e as regras do caso. No caso com troca,
 * as alternativas (`avaliarTroca`).
 */
export function avaliarCalendario(caso: CasoDoCalendario, bruto: unknown): Avaliacao {
  let valor = bruto;
  if (typeof bruto === 'string') {
    try {
      valor = JSON.parse(bruto);
    } catch {
      return { ok: false, falhas: ['formato: a resposta não é JSON'] };
    }
  }
  const lida = RespostaDoCalendario.safeParse(valor);
  if (!lida.success) return { ok: false, falhas: [`formato: ${lida.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ')}`] };
  const resposta = lida.data;
  if (caso.troca) return avaliarTroca(caso, resposta);
  const pedido = pedidoDoCasoDoCalendario(caso);
  const r = calendarioDaResposta(resposta, pedido, baseDoCasoDoCalendario(caso));
  const naoCabe = caso.espera.resultado === 'poucos_itens';
  const falhas: string[] = [];
  if (!r.ok) {
    if (!(naoCabe && r.recusa === 'poucos_itens')) return { ok: false, falhas: falhasDaRecusa(r) };
    // O pedido que não cabe: a volta é a resposta certa, desde que nenhum item tenha saído pelas regras.
    falhas.push(...falhasDaRecusa(r).slice(1));
  } else {
    if (naoCabe) falhas.push(`resultado: o pedido não cabe no teto, e o calendário passou com ${r.itens.length} itens`);
    // Em produção o item tirado só sai; no eval, reprova.
    for (const t of r.tirados) for (const m of t.motivos) falhas.push(`${codigoDoMotivo(m)}: item ${t.indice + 1}: ${m}`);
    // Regra 1: exatamente o pedido (em produção, o calendário com itens a menos passa com 75% do pedido).
    for (const f of CONTENT_FORMATS) {
      const n = r.itens.filter((i) => i.format === f).length;
      if (n !== pedido.mix[f]) falhas.push(`mix: ${f}, ${n} de ${pedido.mix[f]}`);
    }
  }
  falhas.push(...regrasDoPrompt(resposta, pedido), ...regrasDoCaso(caso, resposta));
  return { ok: falhas.length === 0, falhas };
}
