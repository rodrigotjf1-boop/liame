import type {
  BrandAlcoholAdsResponse,
  DisableBrandAlcoholAdsRequest,
  EnableBrandAlcoholAdsRequest,
  UpdateBrandAlcoholWarningRequest,
} from '@liame/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ConfirmacaoService } from '../auth/confirmacao.service.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import {
  ajusteDaBebida,
  campanhasDeBebidaNoAr,
  DECLARACAO_DA_BEBIDA_VERSAO,
  FLAG_ANUNCIO_BEBIDA,
  itensDaDeclaracao,
  nomeDoDono,
  podeDesligarABebida,
  podeLigarABebida,
} from '../criativo/bebida.js';
import { FLAG_DO_CRIATIVO } from '../criativo/pecas.service.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { quemPede } from '../fotos/fotos.service.js';
import { CHAVES_DA_CLAUSULA, CLAUSULAS, espacoDoTexto } from '../policy/anuncio.js';

// O ajuste "Anúncios com bebida alcoólica" em Minha marca (A4, X10; `plano-a4.md` §3.1, item 8, D-A4-50 e D-A4-51;
// protótipo P53, aprovado pelo dono em 07/12/2026). Duas chaves abrem o caminho da peça de bebida: a função
// `anuncio_bebida` (e a do Criativo), que a distribuição liga por empresa, e este ajuste da marca. Só o Dono da empresa
// liga, com a declaração e a chave de acesso ou o código do app; o Dono e o Administrador desligam e trocam a frase da
// cláusula, sem código (desligar só diminui o risco, como pausar, D-A4-48); quem vem de uma agência só vê. O servidor
// confere de novo em cada pedido: a tela só esconde o botão. Tudo fica na auditoria, com a versão do texto declarado e a
// frase escolhida.

const soODono = () =>
  new AppProblem(403, 'so-o-dono', 'Só o Dono liga', 'Só o Dono da empresa liga o anúncio de bebida alcoólica, com a declaração da empresa. Quem vem de uma agência não liga.');
const soDonoOuAdministrador = () =>
  new AppProblem(403, 'so-dono-ou-administrador', 'Só o Dono e o Administrador', 'Só o Dono e o Administrador da empresa desligam o anúncio de bebida ou trocam a frase. Quem vem de uma agência só vê.');
const indisponivel = () =>
  new AppProblem(
    409,
    'bebida-indisponivel',
    'O anúncio de bebida ainda não está disponível',
    'A DMS libera o anúncio de bebida para cada empresa depois da avaliação do Criativo e do texto novo dos Termos de uso. Até lá, nada se liga.',
  );
const declaracaoMudou = () =>
  new AppProblem(409, 'declaracao-mudou', 'O texto da declaração mudou', 'O texto da declaração mudou enquanto a tela estava aberta. Leia o texto novo e confirme de novo.');
const naoLigado = () =>
  new AppProblem(409, 'bebida-nao-ligada', 'O anúncio de bebida está desligado', 'A frase da cláusula só muda com o anúncio de bebida ligado. Atualize a tela.');

@Injectable()
export class BebidaDaMarcaService {
  constructor(
    private readonly flags: FlagService,
    private readonly confirmacao: ConfirmacaoService,
  ) {}

  /** O ajuste como está, com o texto da declaração de hoje e o que a pessoa pode fazer (quem vê Minha marca). */
  async ler(auth: AuthContext, brandId: string): Promise<BrandAlcoholAdsResponse> {
    const { tenantId } = quemPede(auth);
    const nome = await this.marca(brandId);
    return this.resposta(auth, tenantId, brandId, nome);
  }

  /**
   * Ligar (D-A4-50): só o Dono, nunca pela agência; a função ligada para a empresa; a versão do texto que ele leu igual à
   * de hoje; as três afirmações marcadas; e a chave de acesso ou o código do app. Ligar de novo (com o texto novo, por
   * exemplo) grava a declaração de agora.
   */
  async ligar(auth: AuthContext, body: EnableBrandAlcoholAdsRequest): Promise<BrandAlcoholAdsResponse> {
    const { tenantId } = quemPede(auth);
    if (!podeLigarABebida(auth)) throw soODono();
    const nome = await this.marca(body.brand_id);
    if (!(await this.disponivel(tenantId, auth.userId, body.brand_id))) throw indisponivel();
    if (body.declaration_version !== DECLARACAO_DA_BEBIDA_VERSAO) throw declaracaoMudou();
    if (!body.declaration_accepted) {
      throw new AppProblem(422, 'declaracao-sem-aceite', 'Falta a declaração', 'Para ligar, o Dono confirma as três afirmações da declaração da empresa.', {}, [
        { path: 'declaration_accepted', message: 'Marque a declaração da empresa.' },
      ]);
    }
    const tx = currentTx();
    const confirmadoCom = await this.confirmacao.confirmar(tx, auth.userId, body);
    await tx.execute(sql`
      insert into liame.brand_alcohol_ads (brand_id, tenant_id) values (${body.brand_id}, ${tenantId})
      on conflict (brand_id) do nothing`);
    const antes = await this.travar(body.brand_id);
    const frase = body.warning ?? antes.warning;
    await tx.execute(sql`
      update liame.brand_alcohol_ads
         set enabled = true, warning = ${frase}, declaration_version = ${DECLARACAO_DA_BEBIDA_VERSAO}, enabled_by = ${auth.userId}, enabled_at = now(),
             confirmed_with = ${confirmadoCom}, disabled_by = null, disabled_at = null, updated_at = now()
       where brand_id = ${body.brand_id}`);
    auditDetail({
      resourceId: body.brand_id,
      before: { enabled: antes.enabled, warning: antes.warning, declaration_version: antes.declaration_version },
      after: { enabled: true, warning: frase, declaration_version: DECLARACAO_DA_BEBIDA_VERSAO, confirmed_with: confirmadoCom },
    });
    return this.resposta(auth, tenantId, body.brand_id, nome);
  }

  /**
   * Desligar: o Dono ou o Administrador, sem código, com a função ligada ou não (só diminui o risco). As campanhas de
   * bebida no ar continuam: a tela mostra "Pausar as N", e o Liame não pausa sozinho (D-A4-48). Já desligado, nada muda.
   */
  async desligar(auth: AuthContext, body: DisableBrandAlcoholAdsRequest): Promise<BrandAlcoholAdsResponse> {
    const { tenantId } = quemPede(auth);
    if (!podeDesligarABebida(auth)) throw soDonoOuAdministrador();
    const nome = await this.marca(body.brand_id);
    const antes = await this.travarSeExistir(body.brand_id);
    if (!antes?.enabled) {
      auditDetail({ resourceId: body.brand_id, after: { enabled: false }, reason: 'já estava desligado: nada mudou' });
      return this.resposta(auth, tenantId, body.brand_id, nome);
    }
    await currentTx().execute(sql`
      update liame.brand_alcohol_ads set enabled = false, disabled_by = ${auth.userId}, disabled_at = now(), updated_at = now()
       where brand_id = ${body.brand_id}`);
    auditDetail({
      resourceId: body.brand_id,
      before: { enabled: true, warning: antes.warning, declaration_version: antes.declaration_version },
      after: { enabled: false, campanhas_no_ar: await campanhasDeBebidaNoAr(currentTx(), body.brand_id) },
    });
    return this.resposta(auth, tenantId, body.brand_id, nome);
  }

  /**
   * A frase de padrão da marca (a escolha do Pro, D-A4-51): o Dono ou o Administrador, sem código, só com o ajuste
   * ligado. Vale para as peças pedidas daqui em diante; a peça que já existe guarda a frase dela.
   */
  async trocarFrase(auth: AuthContext, body: UpdateBrandAlcoholWarningRequest): Promise<BrandAlcoholAdsResponse> {
    const { tenantId } = quemPede(auth);
    if (!podeDesligarABebida(auth)) throw soDonoOuAdministrador();
    const nome = await this.marca(body.brand_id);
    const antes = await this.travarSeExistir(body.brand_id);
    if (!antes?.enabled) throw naoLigado();
    if (antes.warning === body.warning) {
      auditDetail({ resourceId: body.brand_id, after: { warning: body.warning }, reason: 'a mesma frase: nada mudou' });
      return this.resposta(auth, tenantId, body.brand_id, nome);
    }
    await currentTx().execute(sql`update liame.brand_alcohol_ads set warning = ${body.warning}, updated_at = now() where brand_id = ${body.brand_id}`);
    auditDetail({ resourceId: body.brand_id, before: { warning: antes.warning }, after: { warning: body.warning } });
    return this.resposta(auth, tenantId, body.brand_id, nome);
  }

  /** A marca desta empresa (a RLS limita), viva; o nome entra na declaração. Quem trava a mudança é a linha do ajuste. */
  private async marca(brandId: string): Promise<string> {
    const r = await currentTx().execute<{ name: string }>(sql`select name from liame.brand where id = ${brandId} and archived_at is null`);
    const l = r.rows[0];
    if (!l) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
    return l.name;
  }

  /** A função da distribuição: a do Criativo e a do anúncio de bebida, as duas ligadas para a empresa. */
  private async disponivel(tenantId: string, userId: string, brandId: string): Promise<boolean> {
    const ctx = this.flags.context({ tenantId, userId, brandId });
    return (await this.flags.isEnabled(FLAG_DO_CRIATIVO, ctx)) && (await this.flags.isEnabled(FLAG_ANUNCIO_BEBIDA, ctx));
  }

  private async travar(brandId: string): Promise<{ enabled: boolean; warning: string; declaration_version: number | null }> {
    const l = await this.travarSeExistir(brandId);
    if (!l) throw new Error('bebida da marca: a linha do ajuste não existe depois de criada');
    return l;
  }

  /** A linha do ajuste travada para a mudança (duas pessoas mudando juntas, uma de cada vez); nula se a marca nunca ligou. */
  private async travarSeExistir(brandId: string): Promise<{ enabled: boolean; warning: string; declaration_version: number | null } | null> {
    const r = await currentTx().execute<{ enabled: boolean; warning: string; declaration_version: number | null }>(sql`
      select enabled, warning, declaration_version from liame.brand_alcohol_ads where brand_id = ${brandId} for update`);
    return r.rows[0] ?? null;
  }

  private async resposta(auth: AuthContext, tenantId: string, brandId: string, nome: string): Promise<BrandAlcoholAdsResponse> {
    const tx = currentTx();
    const disponivel = await this.disponivel(tenantId, auth.userId, brandId);
    const ajuste = await ajusteDaBebida(tx, brandId);
    const podeMudar = podeDesligarABebida(auth);
    return {
      brand_id: brandId,
      available: disponivel,
      enabled: ajuste.ligado,
      warning: ajuste.clausula,
      warnings: CHAVES_DA_CLAUSULA.map((key) => ({ key, text: CLAUSULAS[key], body_max: espacoDoTexto(key) })),
      declaration: { version: DECLARACAO_DA_BEBIDA_VERSAO, items: itensDaDeclaracao(nome) },
      declared_version: ajuste.versaoDeclarada,
      enabled_by_name: ajuste.ligadoPorNome,
      enabled_at: ajuste.ligadoEm,
      confirmed_with: ajuste.confirmadoCom,
      disabled_by_name: ajuste.desligadoPorNome,
      disabled_at: ajuste.desligadoEm,
      owner_name: await nomeDoDono(tx, tenantId),
      can_enable: disponivel && podeLigarABebida(auth) && (!ajuste.ligado || ajuste.versaoDeclarada !== DECLARACAO_DA_BEBIDA_VERSAO),
      can_disable: podeMudar && ajuste.ligado,
      can_change_warning: podeMudar && ajuste.ligado,
      live_campaigns: await campanhasDeBebidaNoAr(tx, brandId),
    };
  }
}
