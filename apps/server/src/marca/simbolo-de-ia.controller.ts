import { BrandAiMarkQuery, BrandAiMarkResponse, ProblemDetails, UpdateBrandAiMarkRequest } from '@liame/contracts';
import { Body, Controller, Get, Injectable, Put, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import { Auditar } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import { FLAG_DA_CRIACAO_IA } from '../conteudo/criacao-ia.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';

// O símbolo de IA em Minha marca (A7, W15g; D-A7-137; protótipo P54, aprovado pelo dono em 11/12/2026 com o símbolo do
// chip): "Pôr o símbolo de IA na mídia criada do zero", ligado de fábrica. É o padrão de cada mídia criada do zero (pela
// chave ou pela franquia do DMS Graph); enquanto a mídia espera "Usar esta imagem" (foto do feed, Story e Reels), a pessoa
// tira ou põe no item sem gastar (`media-create/mark`); a que já entrou no post, inclusive a que o plano põe sozinho, e o
// fundo do carrossel ficam como nasceram (ERR-330). Nunca vale para a foto real ajustada. Ver: quem vê Minha marca
// (`dossie.ver`); mudar: `dossie.editar`. Mudar o padrão não muda a mídia já criada.

@Injectable()
export class SimboloDeIaDaMarcaService {
  constructor(private readonly flags: FlagService) {}

  /** A criação com IA ligada na empresa (`criacao_ia`): sem ela, a tela não mostra o ajuste. */
  private oferecido(auth: AuthContext): Promise<boolean> {
    if (!auth.tenantId) return Promise.resolve(false);
    return this.flags.isEnabled(FLAG_DA_CRIACAO_IA, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId }));
  }

  private async marca(brandId: string): Promise<{ ai_mark_default: boolean }> {
    const r = await currentTx().execute<{ ai_mark_default: boolean }>(sql`select ai_mark_default from liame.brand where id = ${brandId} and archived_at is null`);
    const l = r.rows[0];
    if (!l) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
    return l;
  }

  async ler(auth: AuthContext, brandId: string): Promise<BrandAiMarkResponse> {
    const l = await this.marca(brandId);
    return { brand_id: brandId, enabled: l.ai_mark_default, can_edit: auth.permissions.has('dossie.editar'), offered: await this.oferecido(auth) };
  }

  async mudar(auth: AuthContext, body: UpdateBrandAiMarkRequest): Promise<BrandAiMarkResponse> {
    const antes = await this.marca(body.brand_id);
    if (antes.ai_mark_default !== body.enabled) {
      await currentTx().execute(sql`update liame.brand set ai_mark_default = ${body.enabled}, updated_at = now() where id = ${body.brand_id} and archived_at is null`);
    }
    auditDetail({ before: { ai_mark_default: antes.ai_mark_default }, after: { ai_mark_default: body.enabled, changed: antes.ai_mark_default !== body.enabled } });
    return { brand_id: body.brand_id, enabled: body.enabled, can_edit: auth.permissions.has('dossie.editar'), offered: await this.oferecido(auth) };
  }
}

@ApiTags('marca')
@ApiCookieAuth('liame_sessao')
@Controller('brands/ai-mark')
export class SimboloDeIaDaMarcaController {
  constructor(private readonly simbolo: SimboloDeIaDaMarcaService) {}

  @Get()
  @Permissao('dossie.ver')
  @ApiOperation({
    summary: 'O padrão do símbolo de IA da marca',
    description:
      '"Pôr o símbolo de IA na mídia criada do zero" em Minha marca (A7, W15g; D-A7-137): ligado de fábrica. O símbolo é o chip "IA" no canto da imagem ou do vídeo criados do zero (pela chave de IA da empresa ou pela franquia do DMS Graph), nunca na foto real ajustada. `can_edit`: quem pede pode mudar (`dossie.editar`); `offered`: a criação com IA está ligada na empresa (sem ela, a tela não mostra o ajuste). Marca de outra empresa ou arquivada, 404.',
  })
  @ApiOkResponse({ standardSchema: BrandAiMarkResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  ler(@Auth() auth: AuthContext, @Query({ schema: BrandAiMarkQuery }) query: BrandAiMarkQuery): Promise<BrandAiMarkResponse> {
    return this.simbolo.ler(auth, query.brand_id);
  }

  @Put()
  @Permissao('dossie.editar')
  @Auditar('marca.simbolo_de_ia', { recurso: 'brand' })
  @ApiOperation({
    summary: 'Mudar o padrão do símbolo de IA da marca',
    description:
      'Liga ou desliga o padrão: a mídia criada do zero DEPOIS da mudança nasce com o símbolo (ou sem). A mídia já criada fica como está; enquanto ela espera "Usar esta imagem", na foto do feed, no Story e no Reels, a pessoa tira ou põe no item (`media-create/mark`), sem gastar. A que já entrou no post, inclusive a que o plano põe sozinho, e o fundo do carrossel ficam com o símbolo de quando nasceram. A marcação de IA da rede (`is_ai_generated`) não depende do símbolo. Marca de outra empresa ou arquivada, 404.',
  })
  @ApiOkResponse({ standardSchema: BrandAiMarkResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  mudar(@Auth() auth: AuthContext, @Body({ schema: UpdateBrandAiMarkRequest }) body: UpdateBrandAiMarkRequest): Promise<BrandAiMarkResponse> {
    return this.simbolo.mudar(auth, body);
  }
}
