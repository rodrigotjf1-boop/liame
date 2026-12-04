import type { BrandPhotoRequestsResponse } from '@liame/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { PlanoDeConteudoService } from '../conteudo/plano-de-conteudo.service.js';
import { type AuthContext, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { pedidosAProduzir } from './a-produzir.js';
import { marcaDaEmpresa, quemPede } from './fotos.service.js';

// "A produzir" em Fotos (plano de conteúdo, PC3, parte 2; D-PC-39; P48, estado 25): ver os pedidos e ligar a foto a um
// deles. Ver é de quem vê Fotos (`fotos.ver`); ligar é de quem muda Fotos E mexe no plano (`fotos.enviar` e
// `campanhas.operar`, conferidas as duas pela rota): ligar muda a peça da semana do plano, que é de quem cria post (a mesma
// permissão de "Marcar a foto que chegou" no calendário, D-PC-19). Sob a função `plano_conteudo`, como o plano.

/** A auditoria da ligação feita em Fotos (a do calendário é `plano_conteudo.foto_chegou`). */
export const ACAO_LIGAR_AO_PEDIDO = 'fotos.ligar_ao_pedido';

@Injectable()
export class AProduzirService {
  constructor(
    private readonly flags: FlagService,
    private readonly planos: PlanoDeConteudoService,
  ) {}

  /** Os pedidos abertos da marca; com a função desligada, a lista vazia. */
  async listar(auth: AuthContext, brandId: string, agora = new Date()): Promise<BrandPhotoRequestsResponse> {
    const quem = quemPede(auth);
    await marcaDaEmpresa(brandId);
    const base = {
      brand_id: brandId,
      can_link: auth.permissions.has('fotos.enviar') && auth.permissions.has('campanhas.operar'),
      generated_at: agora.toISOString(),
    };
    const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: quem.tenantId, userId: quem.userId, brandId }));
    if (!ligada) return { ...base, enabled: false, items: [] };
    // A R8 (PC12): com o vídeo montado ligado, a foto ligada a um Reels serve, e o pedido sai da lista (a regra da peça).
    const montagem = await this.planos.montagemDoReels(quem, brandId);
    return { ...base, enabled: true, items: await pedidosAProduzir(currentTx(), brandId, agora, montagem) };
  }

  /**
   * Liga a foto de Fotos ao pedido (o item do plano): as regras da ligação são as do calendário (`ligarFoto`: a R4 com a
   * quase igual, o formato, a peça ainda por fazer, a hora do item), com a recusa e o motivo. Devolve a lista de agora.
   */
  async ligar(auth: AuthContext, itemId: string, photoId: string, agora = new Date()): Promise<BrandPhotoRequestsResponse> {
    quemPede(auth);
    const item = (await currentTx().execute<{ plan_id: string }>(sql`select plan_id from liame.content_plan_item where id = ${itemId}`)).rows[0];
    // O item de outra empresa não aparece (RLS): o mesmo 404 do que não existe.
    if (!item) throw new AppProblem(404, 'pedido-nao-encontrado', 'Não encontramos', 'Este pedido não está mais aqui.');
    const r = await this.planos.ligarFoto(auth, item.plan_id, itemId, photoId, agora);
    return this.listar(auth, r.brandId, agora);
  }
}
