import { z } from 'zod';
import { ChaveNoLugarDoCodigo } from './passkeys.js';

// O anúncio de bebida alcoólica em Minha marca (A4, X10; `plano-a4.md` §3.1 e D-A4-50 e D-A4-51; protótipo P53,
// aprovado pelo dono em 07/12/2026). Duas chaves: a função `anuncio_bebida`, que a distribuição liga por empresa, e o
// ajuste "Anúncios com bebida alcoólica" da marca, que só o Dono liga, com a declaração da empresa e a chave de acesso
// ou o código do app. O Dono e o Administrador desligam, sem código; quem vem de uma agência só vê. A cláusula de
// advertência é uma das 6 frases comuns às Resoluções 01, 02 e 03 de 2008 do CONAR, posta pelo código, nunca pela IA.
// Listas que crescem vão como texto na resposta (V23); no pedido, a lista fechada.

const Slug = z.string().regex(/^[a-z0-9_]+$/).max(60);
const CodigoDoApp = z.string().trim().regex(/^\d{6}$/, { error: 'O código tem 6 dígitos' });

/** A frase da cláusula (D-A4-51): `moderacao` ("BEBA COM MODERAÇÃO.") é a de padrão. */
export const ALCOHOL_WARNING_KEYS = ['moderacao', 'adultos', 'excesso', 'exagero', 'menos', 'dirigir'] as const;
export const AlcoholWarningKey = z.enum(ALCOHOL_WARNING_KEYS);
export type AlcoholWarningKey = z.infer<typeof AlcoholWarningKey>;

export const BrandAlcoholAdsQuery = z.strictObject({ brand_id: z.uuid() });
export type BrandAlcoholAdsQuery = z.infer<typeof BrandAlcoholAdsQuery>;

/** Uma frase da cláusula: a chave, o texto que vai à Meta e à faixa, e quanto texto do Criativo cabe com ela nos 125 do Feed. */
export const AlcoholWarning = z.strictObject({
  key: Slug,
  text: z.string(),
  body_max: z.int().min(1).max(125),
});
export type AlcoholWarning = z.infer<typeof AlcoholWarning>;

export const BrandAlcoholAdsResponse = z.strictObject({
  brand_id: z.uuid(),
  /** A função `anuncio_bebida` (e a do Criativo) ligada pela distribuição para a empresa. Sem ela, nada se liga. */
  available: z.boolean(),
  /** O ajuste da marca ligado: com `available`, o Criativo escreve a peça de bebida. */
  enabled: z.boolean(),
  /** A frase da cláusula da marca (a de padrão quando nunca foi escolhida). */
  warning: Slug,
  warnings: z.array(AlcoholWarning),
  /** O texto da declaração que o Dono confirma hoje: a versão e os itens, com o nome da marca. */
  declaration: z.strictObject({ version: z.int().min(1), items: z.array(z.string()) }),
  /** A versão que o Dono declarou ao ligar (nula se nunca ligou). */
  declared_version: z.int().min(1).nullable(),
  enabled_by_name: z.string().nullable(),
  enabled_at: z.string().nullable(),
  /** Como o Dono confirmou que era ele: `chave` ou `totp`. */
  confirmed_with: Slug.nullable(),
  disabled_by_name: z.string().nullable(),
  disabled_at: z.string().nullable(),
  /** O nome do Dono da empresa, para a tela dizer quem liga. */
  owner_name: z.string().nullable(),
  /** Quem pode o quê (o servidor confere de novo em cada pedido). */
  can_enable: z.boolean(),
  can_disable: z.boolean(),
  can_change_warning: z.boolean(),
  /** As campanhas de bebida da marca que estão no ar agora (para "Pausar as N" depois de desligar). */
  live_campaigns: z.int().min(0),
  /**
   * A ativação de cada campanha de bebida no ar que ainda não tem um pedido de pausar esperando: "Pausar as N" pede a
   * volta de cada uma (`POST /v1/actions/{id}/undo`), que espera a aprovação com o código do app, como todo pedido na Meta.
   */
  live_campaign_activations: z.array(z.uuid()),
});
export type BrandAlcoholAdsResponse = z.infer<typeof BrandAlcoholAdsResponse>;

export const EnableBrandAlcoholAdsRequest = z.strictObject({
  brand_id: z.uuid(),
  /** A versão do texto da declaração que a pessoa leu (a de `declaration.version`): mudou no meio, 409. */
  declaration_version: z.int().min(1).max(1000),
  /** As três afirmações da declaração marcadas; sem elas, 422 com o motivo. */
  declaration_accepted: z.boolean(),
  /** A frase da cláusula; sem ela, fica a que a marca já tem. */
  warning: AlcoholWarningKey.optional(),
  code: CodigoDoApp.optional(),
  passkey: ChaveNoLugarDoCodigo,
});
export type EnableBrandAlcoholAdsRequest = z.infer<typeof EnableBrandAlcoholAdsRequest>;

export const DisableBrandAlcoholAdsRequest = z.strictObject({ brand_id: z.uuid() });
export type DisableBrandAlcoholAdsRequest = z.infer<typeof DisableBrandAlcoholAdsRequest>;

export const UpdateBrandAlcoholWarningRequest = z.strictObject({ brand_id: z.uuid(), warning: AlcoholWarningKey });
export type UpdateBrandAlcoholWarningRequest = z.infer<typeof UpdateBrandAlcoholWarningRequest>;
