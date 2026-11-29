import { VideoModelColors } from '@liame/contracts';
import { Logger } from '@nestjs/common';
import type { FlagService } from '../flags/flag.service.js';
import type { CoresDosModelos } from '../marca/identidade-visual.js';
import { coresDosModelosEmUso } from '../marca/marca.service.js';

// As cores da marca no vídeo montado (plano de conteúdo, PC2, as cores nos modelos; D-PC-11 e D-PC-32): a identidade
// visual confirmada em Minha marca vira as cores que o pedido leva ao modelo do Remotion (`VideoRenderProps.colors`) e a
// prévia da tela recebe (`VideoMontageListResponse.colors`). As duas pela mesma leitura (`coresDosModelosEmUso`: a
// identidade confirmada, com a função `plano_conteudo` ligada) e pela mesma paleta no modelo e na tela (`videoPalette`).

const logger = new Logger('video-montado');

/**
 * As cores da identidade como o pedido do vídeo leva, papel por papel, com os nomes dela: o fundo, a faixa e as letras
 * sobre ela (o texto da marca ou a tinta legível, D-PC-32), o destaque e o preço sobre ele (a tinta legível). Conferidas
 * no formato do contrato (`#rrggbb`); a que não passa (não deveria: a identidade guarda o código em minúsculas e o código
 * escolhe a tinta) fica de fora com o aviso no log, e o vídeo sai com as cores de hoje do Liame.
 */
export function coresParaOVideo(c: CoresDosModelos): VideoModelColors | null {
  const lidas = VideoModelColors.safeParse({ background: c.fundo, band: c.faixa, band_text: c.textoDaFaixa, highlight: c.destaque, highlight_text: c.textoDoDestaque });
  if (lidas.success) return lidas.data;
  logger.warn('as cores da identidade visual não passam no formato do vídeo: o vídeo sai com as cores de hoje do Liame');
  return null;
}

/**
 * As cores da marca para o vídeo montado agora: com a função `plano_conteudo` ligada e a identidade confirmada na versão
 * atual de Minha marca, as dela; senão, nulas (o modelo sai com as cores de hoje do Liame). O serviço de montagem chama na
 * hora de montar; a lista dos vídeos montados, para a prévia. Na transação da empresa de quem chama.
 */
export async function coresDoVideoDaMarca(flags: FlagService, alvo: { tenantId: string; brandId: string; userId: string | null }): Promise<VideoModelColors | null> {
  const cores = await coresDosModelosEmUso(flags, alvo);
  return cores ? coresParaOVideo(cores) : null;
}
