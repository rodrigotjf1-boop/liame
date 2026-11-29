import { z } from 'zod';
import { ContentColorContrast } from './conteudo.js';

// Minha marca (A3, I8; protótipo P6, aguardando aprovação): o dossiê da marca, que os funcionários de IA leem
// antes de escrever qualquer coisa. Ele é estruturado em nove partes (ordem da tela e do texto para o modelo),
// tem versões (cada vez que alguém salva, nasce uma; voltar a uma anterior é salvar outra) e não guarda dado
// pessoal de cliente (telefone, e-mail e documento são recusados ao salvar). As provas que o sistema calcula
// (como "mais de 500 pedidos por semana") não são guardadas: saem dos números na hora.
//
// O dossiê guardado é lido por este mesmo contrato: campo novo aqui nasce OPCIONAL ou com valor padrão, para a
// versão antiga continuar abrindo.

const Slug = z.string().regex(/^[a-z0-9_]+$/).max(60);

/** As nove partes, na ordem da tela e do texto para o modelo. */
export const DOSSIER_SECTIONS = ['identidade', 'voz', 'produtos', 'ofertas', 'provas', 'proibido', 'concorrentes', 'regiao', 'datas'] as const;
export const DossierSection = z.enum(DOSSIER_SECTIONS);
export type DossierSection = z.infer<typeof DossierSection>;

/**
 * Versão do contrato do conteúdo: muda quando o formato guardado muda. A 2 (PC2, parte 2) trouxe a identidade visual
 * (`visual`); a versão 1 guardada abre sem ela (nula: sem identidade confirmada).
 */
export const DOSSIER_CONTENT_VERSION = 2;

const Texto = (max: number) => z.string().trim().max(max);
const Item = z.string().trim().min(1).max(160);
const ItemComMotivo = z.strictObject({ text: Item, why: Texto(200).default('') });

// ---------------------------------------------------------------- a identidade visual (PC2, parte 2; D-PC-31 e D-PC-32)
// Uma parte a mais de Minha marca, "Identidade visual" (P48, estados 11 e 12): as cores por papel, os modelos que a
// marca usa e as observações de estilo. O raio-x das imagens propõe (a sugestão do sistema); a pessoa confirma como veio
// ou corrige, e cada confirmação é uma versão do dossiê. Ela serve aos modelos de vídeo e de carrossel montados por
// código e fica FORA do texto que os funcionários de IA leem (o hash desse texto não muda com ela). Não é uma das nove
// partes de `DOSSIER_SECTIONS` (as partes do texto da IA): no banco, a sugestão dela leva a parte `identidade_visual`.

/** A parte da identidade visual nas sugestões do dossiê (`brand_dossier_suggestion.section`). */
export const VISUAL_IDENTITY_SECTION = 'identidade_visual';

/** Os limites da identidade visual: até 5 modelos, o nome com até 80 letras e as observações com até 600 (P48). */
export const VISUAL_IDENTITY_LIMITS = { templates: 5, templateName: 80, templateDescription: 200, notes: 600 } as const;

/** Onde fica o texto num modelo, como o raio-x das imagens diz (`text_place`). */
export const VISUAL_TEMPLATE_TEXT_PLACES = ['sem_texto', 'so_texto', 'em_cima', 'no_meio', 'embaixo', 'espalhado'] as const;

/** O código de uma cor (`#rrggbb`); a pessoa pode escrever em maiúsculas, e ele é guardado em minúsculas. */
const CorDaMarca = z.string().trim().toLowerCase().regex(/^#[0-9a-f]{6}$/);

/** Um modelo que a marca usa: o nome que a pessoa dá e o que o raio-x das imagens viu nele. */
export const VisualIdentityTemplate = z.strictObject({
  /** O nome que a pessoa dá ao modelo (de começo, a descrição do raio-x). */
  name: z.string().trim().min(1).max(VISUAL_IDENTITY_LIMITS.templateName),
  /** O modelo em palavras, pelo código do raio-x ("Fundo preto, texto embaixo, com preço"). */
  description: Texto(VISUAL_IDENTITY_LIMITS.templateDescription).default(''),
  /** Onde fica o texto: `sem_texto`, `so_texto`, `em_cima`, `no_meio`, `embaixo` ou `espalhado`. */
  text_place: Slug,
  /** A maioria dos posts do modelo tem o preço escrito na arte. */
  with_price: z.boolean().default(false),
});
export type VisualIdentityTemplate = z.infer<typeof VisualIdentityTemplate>;

/** A identidade visual da marca: a cor de cada papel, os modelos e as observações de estilo. */
export const VisualIdentity = z.strictObject({
  /**
   * A cor de cada papel: o fundo (atrás do produto e nas artes), o texto (as letras sobre a faixa), o destaque e o preço
   * (o preço e os selos) e a faixa (com o nome do produto).
   */
  colors: z.strictObject({ background: CorDaMarca, text: CorDaMarca, highlight: CorDaMarca, band: CorDaMarca }),
  templates: z.array(VisualIdentityTemplate).max(VISUAL_IDENTITY_LIMITS.templates).default([]),
  /** As observações de estilo, em texto curto (sem dado pessoal, como o resto do dossiê). */
  notes: Texto(VISUAL_IDENTITY_LIMITS.notes).default(''),
});
export type VisualIdentity = z.infer<typeof VisualIdentity>;

/** O dossiê inteiro. Parte vazia é parte não preenchida (a tela mostra "Ainda não preenchida"). */
export const BrandDossierContent = z.strictObject({
  identity: z
    .strictObject({
      /** O que a marca é, em uma frase. */
      summary: Texto(240).default(''),
      /** Para quem vende. */
      audience: Texto(240).default(''),
      /** O que a diferencia. */
      differentiator: Texto(240).default(''),
      /** Desde quando existe (ano), ou vazio. */
      since: z.union([z.string().regex(/^(19|20)\d{2}$/), z.literal('')]).default(''),
      /**
       * Os termos de busca da loja (R9, D-RG-98): como alguém procura uma casa como esta no Google ("hambúrguer"). Viram os
       * temas de busca da campanha do Google; não entram no texto dos funcionários de IA (D-RG-101).
       */
      search_terms: z.array(z.string().trim().min(1).max(40)).max(3).default([]),
    })
    .default({ summary: '', audience: '', differentiator: '', since: '', search_terms: [] }),
  voice: z
    .strictObject({
      /** Até quatro jeitos de falar ("Descontraída", "Direta"). */
      traits: z.array(z.string().trim().min(1).max(40)).max(4).default([]),
      /** Regras de escrita ("Frases curtas."). */
      rules: z.array(Item).max(10).default([]),
      /** Um exemplo de como sim e um de como não. */
      do_example: Texto(240).default(''),
      dont_example: Texto(240).default(''),
    })
    .default({ traits: [], rules: [], do_example: '', dont_example: '' }),
  products: z.strictObject({ items: z.array(Item).max(20).default([]) }).default({ items: [] }),
  offers: z.strictObject({ items: z.array(Item).max(20).default([]) }).default({ items: [] }),
  /** Provas informadas por uma pessoa (nota em plataforma, prêmio), cada uma com quem informou e quando. */
  proof: z.strictObject({ stated: z.array(ItemComMotivo).max(10).default([]) }).default({ stated: [] }),
  /** O que a marca nunca diz; somam-se às regras da Liame, que valem para todas as marcas e não saem. */
  forbidden: z.strictObject({ items: z.array(ItemComMotivo).max(30).default([]) }).default({ items: [] }),
  competitors: z.strictObject({ items: z.array(ItemComMotivo).max(10).default([]) }).default({ items: [] }),
  region: z
    .strictObject({
      /** Onde entrega (bairros ou distância; sem endereço de cliente). */
      area: Texto(240).default(''),
      /** Tem retirada no balcão. */
      pickup: z.boolean().default(false),
    })
    .default({ area: '', pickup: false }),
  seasonality: z.strictObject({ items: z.array(Item).max(12).default([]) }).default({ items: [] }),
  /**
   * A identidade visual confirmada (PC2, parte 2; D-PC-31); nula (ou ausente, na versão 1 do conteúdo) sem confirmação:
   * os modelos de vídeo e de carrossel seguem com as cores de hoje do Liame. Não entra no texto dos funcionários de IA.
   * Muda só por `PUT /v1/brand-dossier/visual-identity`: ao salvar o dossiê inteiro, vale a da versão atual.
   */
  visual: VisualIdentity.nullable().optional(),
});
export type BrandDossierContent = z.infer<typeof BrandDossierContent>;

// ---------------------------------------------------------------- os termos de busca da loja (R9; D-RG-98 e D-RG-99)
// A mesma regra na tela (ao pôr o termo) e no servidor (ao salvar): a tela não deixa pôr, o servidor recusa de novo.

/** Até 3 termos de até 40 letras: com o nome do bairro, o tema fica dentro dos 80 caracteres do Google. */
export const BRAND_SEARCH_TERMS = { max: 3, maxLength: 40 } as const;

/** Marcas de rede que nenhum termo usa, além dos concorrentes de Minha marca: anúncio do Liame não usa marca de concorrente. */
export const KNOWN_CHAIN_BRANDS = [
  'Burger King',
  "McDonald's",
  "Bob's",
  "Habib's",
  'Giraffas',
  'Subway',
  'KFC',
  'Popeyes',
  'Pizza Hut',
  "Domino's",
  'Spoleto',
  'China in Box',
  'Outback',
  'Madero',
] as const;

/** Para comparar: sem acento, sem apóstrofo, minúsculas e só letras e números separados por um espaço. */
const comparavel = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** O nome aparece no termo como palavra inteira ("Bob's" em "bobs burger", não em "kebobs"). */
const temONome = (termo: string, nome: string): boolean => {
  const n = comparavel(nome);
  return n.length >= 2 && ` ${comparavel(termo)} `.includes(` ${n} `);
};

/**
 * "perto de mim" e "delivery" o Liame já põe nos temas (D-RG-99): escritos no termo, saem, e `stripped` diz para a tela
 * avisar. O termo que era só isso fica vazio.
 */
export function cleanSearchTerm(raw: string): { term: string; stripped: boolean } {
  const original = raw.replace(/\s+/g, ' ').trim();
  let term = original;
  for (;;) {
    const next = term
      .replace(/(^|\s+)(perto de mim|delivery)$/i, '')
      .replace(/^delivery(\s+de)?(\s+|$)/i, '')
      .trim();
    if (next === term) break;
    term = next;
  }
  return { term, stripped: term !== original };
}

/**
 * O que impede um termo já limpo (D-RG-99), ou nulo: vazio, comprido, repetido (com os outros termos e com a categoria do
 * Perfil da Empresa no Google, quando se sabe), com o nome de um concorrente de Minha marca ou de uma marca de rede. As
 * regras de texto (as da Liame e o que a marca não diz) o servidor confere junto, e a tela pelo teste de frase.
 */
export function searchTermProblem(term: string, ctx: { others: readonly string[]; competitors: readonly string[]; category?: string | null }): string | null {
  if (!term) return 'Escreva o que a loja vende, como “hambúrguer”: “perto de mim” e “delivery” o Liame já põe.';
  const letras = [...term].length;
  if (letras > BRAND_SEARCH_TERMS.maxLength) return `“${term}” tem ${letras} letras; o máximo é ${BRAND_SEARCH_TERMS.maxLength}, para o tema com o nome do bairro caber no Google.`;
  const k = comparavel(term);
  if (ctx.category && comparavel(ctx.category) === k) return `“${term}” já vem da categoria do Perfil da Empresa no Google.`;
  if (ctx.others.some((o) => comparavel(o) === k)) return `“${term}” já está na lista.`;
  const concorrente = [...ctx.competitors, ...KNOWN_CHAIN_BRANDS].find((c) => temONome(term, c));
  if (concorrente) return `“${term}” tem o nome de um concorrente (${concorrente}): anúncio do Liame não usa a marca de concorrente.`;
  return null;
}

/**
 * O começo dos temas de busca da campanha do Google, pela regra do servidor (D-RG-85): cada termo com "perto de mim" e o
 * segundo (ou o único) com "delivery". Os bairros de quem vê entram depois, ao criar a campanha. Sem termo, nada.
 */
export function searchThemesStart(terms: readonly string[]): string[] {
  if (!terms.length) return [];
  const b = terms[1] ?? terms[0]!;
  return [...terms.map((t) => `${t} perto de mim`), `${b} delivery`];
}

export const DossierVersionSource = z.enum(['pessoa', 'sugestao', 'restaurada', 'mesclada']);
export type DossierVersionSource = z.infer<typeof DossierVersionSource>;

/** Quem salvou, quando, como e o que mudou. */
export const BrandDossierVersionMeta = z.strictObject({
  version: z.number().int().min(1),
  source: DossierVersionSource,
  /** A versão para a qual voltou, quando `source` é `restaurada`. */
  restored_from: z.number().int().min(1).nullable(),
  /** Nulo quando a pessoa saiu da empresa. */
  created_by: z.strictObject({ id: z.uuid(), name: z.string() }).nullable(),
  created_at: z.iso.datetime(),
  /** O que mudou sobre a versão anterior, em frases curtas ("O que não pode dizer: + gourmet"). */
  changes: z.array(z.string()),
});
export type BrandDossierVersionMeta = z.infer<typeof BrandDossierVersionMeta>;

export const BrandDossierQuery = z.strictObject({ brand_id: z.uuid() });
export type BrandDossierQuery = z.infer<typeof BrandDossierQuery>;

/** O número de uma versão, no caminho da rota. */
export const DossierVersionNumber = z.coerce.number().int().min(1).max(1_000_000);

/** Uma prova calculada pelo sistema (nunca digitada), com a fonte. */
export const SystemProof = z.strictObject({ text: z.string(), source: z.string() });
export type SystemProof = z.infer<typeof SystemProof>;

export const DossierSectionStatus = z.strictObject({
  section: DossierSection,
  /** `confirmada`: tem conteúdo salvo por uma pessoa; `vazia`: nada ainda; `sugestao`: há sugestão esperando conferência. */
  status: z.enum(['confirmada', 'vazia', 'sugestao']),
});
export type DossierSectionStatus = z.infer<typeof DossierSectionStatus>;

export const BrandDossierResponse = z.strictObject({
  brand_id: z.uuid(),
  brand_name: z.string(),
  /** Nulo quando ninguém salvou ainda (o conteúdo vem vazio). */
  version: BrandDossierVersionMeta.nullable(),
  content: BrandDossierContent,
  system_proof: z.array(SystemProof),
  sections: z.array(DossierSectionStatus),
  /** O texto que os funcionários de IA leem, em ordem fixa, e o hash dele (muda só quando o texto muda). */
  model_text: z.string(),
  model_text_hash: z.string().regex(/^[0-9a-f]{64}$/),
  /** A pessoa pode salvar, voltar a uma versão e usar sugestão (o dono e o administrador). */
  can_edit: z.boolean(),
  generated_at: z.iso.datetime(),
});
export type BrandDossierResponse = z.infer<typeof BrandDossierResponse>;

export const SaveBrandDossierRequest = z.strictObject({
  brand_id: z.uuid(),
  /** A versão que a pessoa abriu (0 quando o dossiê estava vazio). Se outra pessoa salvou depois, volta 409. */
  base_version: z.number().int().min(0),
  /** O dossiê inteiro. A identidade visual (`visual`) não muda por aqui: vale a da versão atual. */
  content: BrandDossierContent,
  /** A pessoa juntou as duas versões depois de um 409 (a versão nasce como `mesclada`). */
  merged: z.boolean().optional(),
});
export type SaveBrandDossierRequest = z.infer<typeof SaveBrandDossierRequest>;

export const BrandDossierVersionListResponse = z.strictObject({
  items: z.array(BrandDossierVersionMeta),
});
export type BrandDossierVersionListResponse = z.infer<typeof BrandDossierVersionListResponse>;

export const BrandDossierVersionResponse = z.strictObject({
  meta: BrandDossierVersionMeta,
  content: BrandDossierContent,
});
export type BrandDossierVersionResponse = z.infer<typeof BrandDossierVersionResponse>;

export const RestoreBrandDossierRequest = z.strictObject({
  brand_id: z.uuid(),
  /** A versão para a qual voltar. */
  version: z.number().int().min(1),
  /** A versão atual que a pessoa estava vendo. */
  base_version: z.number().int().min(1),
});
export type RestoreBrandDossierRequest = z.infer<typeof RestoreBrandDossierRequest>;

/** Testar uma frase nas regras da Liame e nas da marca, sem IA. */
export const CheckBrandPhraseRequest = z.strictObject({
  brand_id: z.uuid(),
  text: z.string().trim().min(1).max(2000),
  /** A lista que a pessoa está editando e ainda não salvou; sem ela, vale a da versão atual. */
  forbidden: z.array(Item).max(30).optional(),
});
export type CheckBrandPhraseRequest = z.infer<typeof CheckBrandPhraseRequest>;

export const BrandPhraseHit = z.strictObject({
  /** De quem é a regra: da Liame (valem para todas as marcas) ou da marca. */
  owner: z.enum(['liame', 'marca']),
  /** `politico_eleitoral`, `promessa_de_resultado`, `categoria_proibida`, `dado_pessoal` ou `regra_da_marca`. */
  rule: z.string().regex(/^[a-z_]+$/),
  /** O que bateu: a frase da marca ou o nome da regra da Liame (nunca o dado pessoal em si). */
  text: z.string(),
  why: z.string().nullable(),
});
export type BrandPhraseHit = z.infer<typeof BrandPhraseHit>;
export const CheckBrandPhraseResponse = z.strictObject({
  ok: z.boolean(),
  hits: z.array(BrandPhraseHit),
});
export type CheckBrandPhraseResponse = z.infer<typeof CheckBrandPhraseResponse>;

/** Um item de uma sugestão: incluir, tirar ou trocar, com o porquê (números do sistema, com a fonte). */
export const BrandDossierSuggestionItem = z.strictObject({
  op: z.enum(['incluir', 'tirar', 'trocar']),
  text: z.string().min(1).max(160),
  /** O texto atual, quando é troca. */
  before: z.string().max(160).nullable(),
  why: z.string().max(240),
});
export type BrandDossierSuggestionItem = z.infer<typeof BrandDossierSuggestionItem>;

export const BrandDossierSuggestion = z.strictObject({
  id: z.uuid(),
  section: DossierSection,
  /** Quem sugeriu: o sistema (pelas vendas e cupons, sem IA), a LIA ou o Pesquisador. */
  source: z.enum(['sistema', 'lia', 'pesquisador']),
  items: z.array(BrandDossierSuggestionItem),
  based_on_version: z.number().int().min(0),
  created_at: z.iso.datetime(),
});
export type BrandDossierSuggestion = z.infer<typeof BrandDossierSuggestion>;

export const BrandDossierSuggestionListResponse = z.strictObject({
  items: z.array(BrandDossierSuggestion),
});
export type BrandDossierSuggestionListResponse = z.infer<typeof BrandDossierSuggestionListResponse>;

export const UseBrandDossierSuggestionRequest = z.strictObject({
  /** A versão que a pessoa estava vendo. */
  base_version: z.number().int().min(0),
  /** As posições dos itens marcados (pelo menos um). */
  items: z.array(z.number().int().min(0).max(19)).min(1).max(20),
});
export type UseBrandDossierSuggestionRequest = z.infer<typeof UseBrandDossierSuggestionRequest>;

// ---------------------------------------------------------------- a identidade visual: ler e confirmar (PC2, parte 2)

const CodigoDaCor = z.string().regex(/^#[0-9a-f]{6}$/);
/** Uma cor da identidade: o código (a fonte) e o nome em palavras, pelo código do Liame (`preto`, `mostarda`…). */
const CorComNome = z.strictObject({ hex: CodigoDaCor, name: z.string().max(40) });

/** A identidade visual como a tela mostra: as cores com o nome, os modelos, as observações e o contraste de cada par. */
export const VisualIdentityView = z.strictObject({
  colors: z.strictObject({ background: CorComNome, text: CorComNome, highlight: CorComNome, band: CorComNome }),
  templates: z.array(VisualIdentityTemplate).max(VISUAL_IDENTITY_LIMITS.templates),
  notes: z.string().max(VISUAL_IDENTITY_LIMITS.notes),
  /**
   * Cada par que o modelo usa, medido pelo código (D-PC-32): o texto sobre a faixa e o preço sobre o destaque, com 4,5:1
   * no mínimo. A cor que não alcança fica como a pessoa escolheu; o modelo usa a tinta legível (`used`, o branco ou a
   * tinta escura, a que contrastar mais) e `warning` diz o número medido. Nunca barra a confirmação.
   */
  contrast: z.array(ContentColorContrast).max(4),
});
export type VisualIdentityView = z.infer<typeof VisualIdentityView>;

export const VisualIdentityResponse = z.strictObject({
  brand_id: z.uuid(),
  /** A versão atual do dossiê (a que vai em `base_version` ao confirmar); nula quando ninguém salvou ainda. */
  version: BrandDossierVersionMeta.nullable(),
  /**
   * A identidade confirmada na versão atual, com o contraste de cada par; nula sem confirmação (os vídeos montados pelo
   * Liame seguem com as cores de hoje do Liame).
   */
  confirmed: VisualIdentityView.nullable(),
  /** A versão em que a identidade de agora foi confirmada: quem confirmou (nulo quando saiu da empresa) e quando. */
  confirmed_in: z
    .strictObject({ version: z.number().int().min(1), created_by: z.strictObject({ id: z.uuid(), name: z.string() }).nullable(), created_at: z.iso.datetime() })
    .nullable(),
  /**
   * Os vídeos montados pelo Liame saem agora com as cores da identidade confirmada (plano de conteúdo, PC2): há
   * identidade confirmada e a função `plano_conteudo` está ligada (a mesma regra do serviço de montagem e da prévia do
   * vídeo). Falso sem confirmação ou com a função desligada: os modelos saem com as cores de hoje do Liame, e a identidade
   * confirmada continua guardada em Minha marca.
   */
  used_by_models: z.boolean(),
  /**
   * A proposta do raio-x das imagens que espera a conferência (a sugestão do sistema, refeita aqui quando o raio-x muda;
   * a anterior sai). Nula sem proposta: a leitura das imagens não terminou, a função `plano_conteudo` está desligada, a
   * proposta é a identidade confirmada, ou a pessoa já decidiu esta mesma proposta (confirmou, corrigiu ou descartou).
   */
  proposal: z
    .strictObject({
      /** A sugestão: vai em `suggestion_id` ao confirmar a partir dela; descartar é `POST /v1/brand-dossier/suggestions/{id}/discard`. */
      suggestion_id: z.uuid(),
      based_on_version: z.number().int().min(0),
      created_at: z.iso.datetime(),
      identity: VisualIdentityView,
      /** De onde veio cada cor e cada modelo, em frases curtas (`incluir`, ou `trocar` com a confirmada em `before`). */
      items: z.array(BrandDossierSuggestionItem).max(20),
    })
    .nullable(),
  /** A pessoa pode confirmar e corrigir (o Dono e o Administrador). */
  can_edit: z.boolean(),
  generated_at: z.iso.datetime(),
});
export type VisualIdentityResponse = z.infer<typeof VisualIdentityResponse>;

export const SaveVisualIdentityRequest = z.strictObject({
  brand_id: z.uuid(),
  /** A versão que a pessoa abriu (0 quando o dossiê estava vazio). Se outra pessoa salvou depois, volta 409. */
  base_version: z.number().int().min(0),
  /** A identidade como a pessoa confirma: a proposta como veio, ou corrigida (as cores, os modelos e as observações). */
  identity: VisualIdentity,
  /** A proposta de onde a pessoa partiu (`proposal.suggestion_id`): ela fica como usada. Sem ela, a proposta pendente fica. */
  suggestion_id: z.uuid().optional(),
  /** A pessoa juntou as duas versões depois de um 409 (a versão nasce como `mesclada`). */
  merged: z.boolean().optional(),
});
export type SaveVisualIdentityRequest = z.infer<typeof SaveVisualIdentityRequest>;

// O Pesquisador (A3, I12): a pessoa informa uma página (o site ou o cardápio da marca, a página de um concorrente), o
// Liame lê e o que serve vira sugestão no dossiê. A página não fica guardada: só o pedido, a situação e os rótulos
// conferidos. A tela é o cartão "Páginas lidas" de Minha marca (P25, aprovado em 21/10/2026).

export const RESEARCH_KINDS = ['site', 'cardapio', 'concorrente'] as const;
export const ResearchKind = z.enum(RESEARCH_KINDS);
export type ResearchKind = z.infer<typeof ResearchKind>;

export const CreateResearchRequest = z.strictObject({
  brand_id: z.uuid(),
  kind: ResearchKind,
  /** O endereço da página, como a pessoa copia do navegador (https). */
  url: z.string().trim().min(9).max(2048),
});
export type CreateResearchRequest = z.infer<typeof CreateResearchRequest>;

export const ResearchListQuery = z.strictObject({ brand_id: z.uuid() });
export type ResearchListQuery = z.infer<typeof ResearchListQuery>;

export const ResearchResponse = z.strictObject({
  id: z.uuid(),
  brand_id: z.uuid(),
  /** `site`, `cardapio` ou `concorrente`. */
  kind: Slug,
  url: z.string(),
  host: z.string(),
  /** `pendente`, `lendo`, `concluida`, `recusada` (robots.txt, texto que tenta dar ordens, página sem texto) ou `falhou`. */
  status: Slug,
  /** O porquê, quando recusada ou falhou: `robots`, `instrucao_na_pagina`, `sem_texto`, `nao_e_pagina`, `grande_demais`, `fora_do_ar`, `nao_achou`, `rede_interna`… */
  reason: Slug.nullable(),
  /** As partes do dossiê que ganharam sugestão com esta leitura (vazia quando não havia nada novo). */
  sections: z.array(Slug),
  requested_by: z.strictObject({ id: z.uuid(), name: z.string() }).nullable(),
  created_at: z.string(),
  finished_at: z.string().nullable(),
});
export type ResearchResponse = z.infer<typeof ResearchResponse>;

export const ResearchListResponse = z.strictObject({
  items: z.array(ResearchResponse),
  /**
   * Se dá para pedir uma leitura agora (a mesma conferência do pedido): `disponivel`; `ia_desligada` (a IA desta
   * empresa); `desligado_pela_liame` (o Pesquisador fora do plano desta marca); `pesquisador_desligado` (a empresa o
   * desligou nesta marca, em Sua equipe).
   */
  availability: z.strictObject({ status: Slug }),
  /** O limite do dia desta marca: as leituras já pedidas (nunca acima do limite), o limite e quando a conta recomeça (a janela é o dia em UTC). */
  daily: z.strictObject({ used: z.number().int().min(0), limit: z.number().int().min(1), resets_at: z.string() }),
});
export type ResearchListResponse = z.infer<typeof ResearchListResponse>;

// ---------------------------------------------------------------- a logo do restaurante (A6 · Z15, parte 1; D-A6-138)

/**
 * A logo do restaurante em Minha marca: PNG ou JPG, até 1 MB (SVG não, porque pode levar código). O servidor regrava em
 * JPEG sobre fundo branco, cabendo em 512 × 512 px: o vídeo montado pelo Liame a põe num selo redondo.
 */
export const BRAND_LOGO_LIMITS = {
  maxBytes: 1024 * 1024,
  minShortSide: 32,
  maxLongSide: 4000,
  storedMaxWidth: 512,
  storedMaxHeight: 512,
} as const;

export const BrandLogoResponse = z.strictObject({
  brand_id: z.uuid(),
  /** A logo regravada pelo servidor; o endereço vale poucos minutos. Nulo sem logo. */
  logo: z
    .strictObject({
      url: z.string().nullable(),
      width: z.int().min(1).max(BRAND_LOGO_LIMITS.storedMaxWidth),
      height: z.int().min(1).max(BRAND_LOGO_LIMITS.storedMaxHeight),
      updated_at: z.string(),
    })
    .nullable(),
  /** O armazenamento de imagens está configurado (sem ele, a logo não é aceita). */
  logo_available: z.boolean(),
});
export type BrandLogoResponse = z.infer<typeof BrandLogoResponse>;
