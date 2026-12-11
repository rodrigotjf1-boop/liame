import { z } from 'zod';
import { ChaveNoLugarDoCodigo } from './passkeys.js';

// A chave de IA da empresa (A7, W15; `docs/plano-a7.md` §3.1, D-A7-110 a D-A7-124; protótipo P52): o Dono informa a
// chave da conta da empresa num provedor do catálogo. Ela é conferida na hora, sem gerar conteúdo, e guardada no cofre;
// só os 4 últimos caracteres voltam, e só ao Dono. A chave nunca volta: nenhuma resposta tem um campo com ela.

/** Os provedores do catálogo da chave (D-A7-112), na ordem da tela. */
export const AI_KEY_PROVIDERS = ['anthropic', 'google', 'openai'] as const;
export const AiKeyProvider = z.enum(AI_KEY_PROVIDERS);
export type AiKeyProvider = z.infer<typeof AiKeyProvider>;

/** A situação da chave: em uso, recusada pelo provedor (401, 403, vencida, vazada) ou sem crédito (402, cota, limite de gasto). */
export const AI_KEY_STATUSES = ['conferida', 'recusada', 'sem_credito'] as const;
export const AiKeyStatus = z.enum(AI_KEY_STATUSES);
export type AiKeyStatus = z.infer<typeof AiKeyStatus>;

/** O teto próprio mais alto que a tela aceita, em dólar por mês (cabe no banco em microdólares). */
export const AI_KEY_LIMIT_MAX_USD = 100_000;

const CodigoDoApp = z.string().regex(/^\d{6}$/, { error: 'O código do app tem 6 números' });
/** Microdólares em texto, maior que zero e até o teto da tela. */
const TetoEmMicros = z
  .string()
  .regex(/^[1-9]\d{0,11}$/, { error: 'Informe um teto maior que zero' })
  .refine((v) => BigInt(v) <= BigInt(AI_KEY_LIMIT_MAX_USD) * 1_000_000n, { error: `O teto vai até US$ ${AI_KEY_LIMIT_MAX_USD.toLocaleString('pt-BR')} por mês` });

/**
 * A chave como a pessoa colou: as chaves da Anthropic (`sk-ant-…`), do Google (`AIza…`) e da OpenAI (`sk-…`) só têm
 * letras, números, hífen e sublinhado; o resto (espaço, quebra de linha, aspas) é sobra da cópia. A mensagem de erro
 * nunca repete o que veio (a validação devolve só o campo e a frase).
 */
const ChaveColada = z
  .string()
  .min(20, { error: 'A chave parece curta demais. Copie a chave inteira no provedor.' })
  .max(300, { error: 'A chave parece longa demais. Copie só a chave.' })
  .regex(/^[A-Za-z0-9_-]+$/, { error: 'A chave tem só letras, números, hífen e sublinhado, sem espaço. Copie só a chave.' });

/** Uma chave da empresa, como a tela a vê. */
export const AiCredential = z.strictObject({
  id: z.uuid(),
  provider: AiKeyProvider,
  status: AiKeyStatus,
  /** Os 4 últimos caracteres, só para o Dono; nulo para quem só vê a situação. */
  key_last4: z.string().nullable(),
  /** A última conferência que passou. */
  verified_at: z.iso.datetime(),
  /** A queda: quando e o código do provedor em letras (`http_401`, `billing_error`…); nulos na conferida. */
  failed_at: z.iso.datetime().nullable(),
  failure_code: z.string().nullable(),
  /** O teto próprio do mês e o que foi gasto pela chave no mês do fuso da empresa (estimado pela tabela de preços do Liame). */
  monthly_limit_usd_micros: z.string(),
  spent_usd_micros: z.string(),
  /** A faixa do teto próprio: `livre`, `alerta` (70%), `economico` (80%) ou `bloqueado` (100%). */
  band: z.string(),
  /** "Usar a do Liame se a minha cair" (só o texto; D-A7-114). */
  liame_fallback: z.boolean(),
  created_at: z.iso.datetime(),
});
export type AiCredential = z.infer<typeof AiCredential>;

export const AiCredentialProvider = z.strictObject({
  provider: AiKeyProvider,
  /** Falso: "Em avaliação" (o Google e a OpenAI até os evals da W15d); a tela mostra, mas não grava a chave. */
  available: z.boolean(),
  credential: AiCredential.nullable(),
});
export type AiCredentialProvider = z.infer<typeof AiCredentialProvider>;

export const AiCredentialsResponse = z.strictObject({
  /** A função `chave_ia` ligada para a empresa. Desligada: a lista vem vazia e a tela não mostra o cartão. */
  enabled: z.boolean(),
  /** A pessoa cuida da chave (o Dono, com `ia_chave.gerenciar`); os outros veem só a situação. */
  can_manage: z.boolean(),
  /** O mês do teto próprio, no fuso da empresa. */
  month: z.strictObject({ from: z.iso.date(), to: z.iso.date(), timezone: z.string() }),
  providers: z.array(AiCredentialProvider),
});
export type AiCredentialsResponse = z.infer<typeof AiCredentialsResponse>;

/**
 * Informar a chave, ou trocar a viva do mesmo provedor (D-A7-119): a nova é conferida no provedor antes; só depois de
 * conferida ela entra no cofre e a antiga sai, na mesma gravação. Pede a confirmação na hora (o código do app ou a chave
 * de acesso; D-A7-110).
 */
export const SaveAiCredentialRequest = z.strictObject({
  provider: AiKeyProvider,
  api_key: ChaveColada,
  monthly_limit_usd_micros: TetoEmMicros,
  /** "Usar a do Liame se a minha cair": só na Anthropic (o texto); nasce desligada. */
  liame_fallback: z.boolean().optional(),
  /** O Google: a chave é de um projeto com faturamento ativo (D-A7-122). */
  paid_tier_accepted: z.boolean().optional(),
  code: CodigoDoApp.optional(),
  passkey: ChaveNoLugarDoCodigo,
});
export type SaveAiCredentialRequest = z.infer<typeof SaveAiCredentialRequest>;

/** Apagar a chave (D-A7-119): o segredo sai do cofre na hora. Pede a confirmação na hora. */
export const RemoveAiCredentialRequest = z.strictObject({
  code: CodigoDoApp.optional(),
  passkey: ChaveNoLugarDoCodigo,
});
export type RemoveAiCredentialRequest = z.infer<typeof RemoveAiCredentialRequest>;

/** Mudar o teto próprio ou a reserva pelo Liame; o que não vem fica como está. */
export const UpdateAiCredentialRequest = z.strictObject({
  monthly_limit_usd_micros: TetoEmMicros.optional(),
  liame_fallback: z.boolean().optional(),
});
export type UpdateAiCredentialRequest = z.infer<typeof UpdateAiCredentialRequest>;
