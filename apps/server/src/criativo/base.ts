import { BrandDossierContent, DOSSIER_CONTENT_VERSION } from '@liame/contracts';
import { sql } from 'drizzle-orm';
import type { ProblemaDoPedido } from '../ai/criativo/contexto.js';
import type { AchadoDaPeca } from '../ai/criativo/peca.js';
import { currentTx } from '../context/request-context.js';
import { concorrentesDoDossie, fatosDoDossie, proibidasDoDossie, textoDoDossie } from '../marca/dossie.js';
import { provasDoSistema } from '../marca/marca.service.js';
import { frasePromocaoRestrita } from '../policy/promocao.js';

// O que o Criativo e a conferência de cada peça precisam da marca (A4, X6): o dossiê de uma versão (a atual, ou a do
// pedido), com as provas que o sistema calcula. Roda na transação de quem chama, sob a RLS da empresa: a rota (as
// opções e o pedido) e o worker (a geração) leem do mesmo jeito.

export interface MarcaDoCriativo {
  nome: string;
  /** A versão do dossiê que foi lida. */
  versao: number;
  conteudo: BrandDossierContent;
  /** O dossiê como o modelo lê, com as provas do sistema. */
  dossie: string;
  /** O que a marca afirma de si: de onde a conferência tira os números. */
  fatos: string;
  proibidas: string[];
  concorrentes: string[];
}

/**
 * O dossiê da marca para o Criativo: a versão pedida ou, sem ela, a atual. Nulo quando a marca não existe (ou foi
 * arquivada), não tem dossiê, não tem essa versão ou o conteúdo é de um formato mais novo que o código.
 */
export async function marcaDoCriativo(brandId: string, fuso: string, agora: Date, versao?: number): Promise<MarcaDoCriativo | null> {
  const tx = currentTx();
  const marca = (await tx.execute<{ name: string }>(sql`select name from liame.brand where id = ${brandId} and archived_at is null`)).rows[0];
  if (!marca) return null;
  const l = (
    await tx.execute<{ content: unknown; content_version: number; version: number }>(
      versao === undefined
        ? sql`select content, content_version, version from liame.brand_dossier_version where brand_id = ${brandId} order by version desc limit 1`
        : sql`select content, content_version, version from liame.brand_dossier_version where brand_id = ${brandId} and version = ${versao}`,
    )
  ).rows[0];
  if (!l || l.content_version > DOSSIER_CONTENT_VERSION) return null;
  const conteudo = BrandDossierContent.parse(l.content);
  const provas = await provasDoSistema(brandId, fuso, agora);
  return {
    nome: marca.name,
    versao: l.version,
    conteudo,
    dossie: textoDoDossie(marca.name, conteudo, provas),
    fatos: fatosDoDossie(marca.name, conteudo, provas),
    proibidas: proibidasDoDossie(conteudo),
    concorrentes: concorrentesDoDossie(conteudo),
  };
}

const entreAspas = (t: string) => `"${t}"`;

/** Um achado da conferência da peça, em palavras para a tela (o que barra e o que só avisa). */
export function mensagemDoAchado(a: AchadoDaPeca): string {
  switch (a.tipo) {
    case 'preco_fora':
      return `O texto traz um valor que não é o da oferta (${entreAspas(a.trecho)}). O preço da peça é o da oferta de Minha marca.`;
    case 'numero_fora':
      return `O texto traz um número que não está na oferta nem em Minha marca (${entreAspas(a.trecho)}).`;
    case 'gratis_fora':
      return `O texto promete algo de graça (${entreAspas(a.trecho)}) e a oferta não diz isso.`;
    case 'politico_eleitoral':
      return `Conteúdo político ou eleitoral (${entreAspas(a.trecho)}).`;
    case 'promessa_de_resultado':
      return `Promessa de resultado (${entreAspas(a.trecho)}).`;
    case 'categoria_proibida':
      return `Categoria que as plataformas de anúncio proíbem ou restringem (${entreAspas(a.trecho)}).`;
    case 'dado_pessoal':
      return 'Dado pessoal no texto (telefone, e-mail ou documento).';
    case 'texto_longo':
      return 'Texto longo demais para conferir.';
    case 'link':
      return 'Endereço de site no texto: o anúncio leva ao destino escolhido, sem link no texto.';
    case 'bebida_alcoolica':
      return `Cita bebida alcoólica (${entreAspas(a.trecho)}): o Liame ainda não faz esse anúncio.`;
    case 'sorteio_sem_autorizacao':
    case 'gratis_se_atrasar':
    case 'brinde_por_avaliacao':
      return frasePromocaoRestrita({ regra: a.tipo, trecho: a.trecho });
    case 'concorrente':
      return `Cita um concorrente (${entreAspas(a.trecho)}).`;
    case 'regra_da_marca':
      return `Diz o que a marca não diz (${entreAspas(a.trecho)}).`;
    case 'acima_do_recomendado':
      return `Passa do tamanho que a Meta recomenda (${a.trecho} caracteres).`;
    // O item "Bebida alcoólica" da peça de bebida (X10; D-A4-52 e D-A4-51).
    case 'bebida_imperativo':
      return `Apelo imperativo de consumo (${entreAspas(a.trecho)}): o anúncio de bebida informa, não manda beber nem pedir.`;
    case 'bebida_excesso':
      return `Mais de uma unidade ou palavra de excesso (${entreAspas(a.trecho)}): o anúncio de bebida mostra uma unidade só.`;
    case 'bebida_advertencia':
      return `Frase de advertência no texto (${entreAspas(a.trecho)}): a cláusula é posta só pelo Liame, para não sair duas vezes nem trocada.`;
    case 'bebida_associacao':
      return `Associa a bebida ao que o CONAR não deixa (${entreAspas(a.trecho)}): ninguém bebendo, nem sucesso, direção, esporte, saúde, teor, desafio, trabalho, briga ou criança.`;
    case 'aviso_fora_do_feed':
      return `O texto passa do espaço antes da cláusula (${a.trecho} caracteres): com ela, passaria dos 125 que o Feed mostra antes do "ver mais". Encurte o texto.`;
  }
}

/**
 * O que impede o pedido, em palavras para a tela: o que é, com o trecho, e o que fazer. `funcaoDaBebida`: a função
 * `anuncio_bebida` está ligada para a empresa (X10), e a bebida barra só porque o ajuste de Minha marca está desligado.
 */
export function mensagemDoProblema(p: ProblemaDoPedido, funcaoDaBebida = false): string {
  if (p.motivo === 'sorteio_sem_autorizacao' || p.motivo === 'gratis_se_atrasar' || p.motivo === 'brinde_por_avaliacao') {
    return `${p.campo === 'oferta' ? 'Na oferta de Minha marca' : 'Na instrução'}: ${frasePromocaoRestrita({ regra: p.motivo, trecho: p.trecho })}`;
  }
  if (p.campo === 'variacoes') return `Peça ${p.trecho} peças por vez.`;
  if (p.campo === 'destino') return 'O anúncio de bebida leva só ao cardápio da loja, com o botão "Saiba mais": o WhatsApp fica de fora.';
  if (p.campo === 'oferta') {
    switch (p.motivo) {
      case 'politico_eleitoral':
        return `A oferta tem conteúdo político ou eleitoral (${entreAspas(p.trecho)}): o Liame não faz anúncio disso.`;
      case 'categoria_proibida':
        return `A oferta é de uma categoria que as plataformas de anúncio proíbem ou restringem (${entreAspas(p.trecho)}).`;
      case 'bebida_alcoolica':
        return funcaoDaBebida
          ? `A oferta cita bebida alcoólica (${entreAspas(p.trecho)}): o Criativo só escreve esse anúncio com "Anúncios com bebida alcoólica" ligado em Minha marca, pelo Dono.`
          : `A oferta cita bebida alcoólica (${entreAspas(p.trecho)}): o Criativo ainda não escreve esse anúncio, que pede aviso obrigatório.`;
      case 'oferta_de_unidades':
        return `A oferta tem mais de uma unidade (${entreAspas(p.trecho)}): o anúncio de bebida mostra uma unidade só, sem palavra de excesso. Mude a oferta em Minha marca.`;
      case 'dado_pessoal':
        return 'A oferta tem dado pessoal (telefone, e-mail ou documento): tire-o em Minha marca.';
      default:
        return `A oferta não pode ir ao Criativo como está (${entreAspas(p.trecho)}).`;
    }
  }
  switch (p.motivo) {
    case 'regra_da_marca':
      return `A instrução usa o que a marca não diz (${entreAspas(p.trecho)}). Tire esse trecho.`;
    case 'dado_pessoal':
      return 'A instrução tem dado pessoal (telefone, e-mail ou documento). Tire-o.';
    case 'bebida_alcoolica':
      return funcaoDaBebida
        ? `A instrução cita bebida alcoólica (${entreAspas(p.trecho)}): o Criativo só escreve esse anúncio com "Anúncios com bebida alcoólica" ligado em Minha marca, pelo Dono.`
        : `A instrução cita bebida alcoólica (${entreAspas(p.trecho)}): o Criativo ainda não escreve esse anúncio.`;
    case 'regra_da_bebida':
      return `A instrução bate numa regra da peça de bebida (${entreAspas(p.trecho)}): nada de apelo para beber, mais de uma unidade, associação (como trabalho, direção, saúde ou sucesso) ou frase de advertência (a cláusula é posta pelo Liame). Tire esse trecho.`;
    case 'concorrente':
      return `A instrução cita um concorrente (${entreAspas(p.trecho)}): anúncio não cita concorrente.`;
    case 'link':
      return 'A instrução tem endereço de site: o anúncio leva ao destino escolhido, sem link no texto.';
    case 'preco_fora_da_oferta':
      return `A instrução traz um valor que a oferta não tem (${entreAspas(p.trecho)}). O preço vem da oferta: para mudar, atualize a oferta em Minha marca.`;
    case 'instrucao_longa':
      return `A instrução passa do tamanho: ${p.trecho}.`;
    default:
      return `A instrução bate numa regra da Liame (${entreAspas(p.trecho)}). Tire esse trecho.`;
  }
}
