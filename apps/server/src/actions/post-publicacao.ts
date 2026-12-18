import { createHmac } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import type { Tx } from '@liame/database';
import { Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { contaConectada } from '../connections/conectada.js';
import type { CredencialGuardada } from '../connections/oauth.js';
import { type ClienteConector, ErroConector } from '../connectors/cliente-http.js';
import {
  CODIGOS_DO_VIDEO_RECUSADO,
  CONTEINER_EM_PREPARO,
  COTA_DE_POSTS,
  comoSaiNaPagina,
  ESPERA_DO_CONTEINER_MS,
  enderecoDoEnvioNaPagina,
  enderecoDoPost,
  enderecoNaPagina,
  FLAG_DOS_POSTS,
  fotoJaNaPagina,
  idDaResposta,
  idDoPostDaPagina,
  idDoVideoNaPagina,
  limiteDePosts,
  MAIOR_FOTO_DA_PAGINA_BYTES,
  PREPARO_DO_VIDEO_MS,
  postDoStoryNaPagina,
  postJaNaPagina,
  postJaPublicado,
  REELS_DA_PAGINA,
  RUPLOAD_OFICIAL,
  type SituacaoDoConteiner,
  situacaoDoConteiner,
  situacaoDoVideoNaPagina,
  STORY_DA_PAGINA,
  STORY_DO_INSTAGRAM,
  storyJaNaPagina,
  tokenDaPagina,
  VIDEO_EM_PREPARO,
  videoJaNaPagina,
} from '../connectors/meta/publicacao.js';
import { FLAG_PERFIL_GOOGLE } from '../connectors/google-business/perfil-google.js';
import { conferirAntesDePublicar, pecaAgendadaDoPost } from '../conteudo/criacao-ia.js';
import { storyComTexto, TextoForaDaImagem } from '../conteudo/texto-na-imagem.js';
import { chaveDaMiniatura, chaveDoRecorteDoItem, chaveDoRecorteDoPost, recorteDoInstagram } from '../fotos/conferencia.js';
import { type ArquivoDoInstagram, arquivoDoInstagram } from '../fotos/versao-do-instagram.js';
import { VALIDADE_DO_ENDERECO_S } from '../fotos/fotos.service.js';
import { type ArmazemDeImagens, FalhaDoArmazem } from '../imagens/armazem.js';
import { linkComRastreio } from '../links/construtor.js';
import {
  type CanalDaMeta,
  type CanalDoPost,
  CANAIS_DA_META,
  CANAIS_DO_POST,
  canaisParaTirar,
  ehCanalDoPost,
  type EstadoDoPost,
  horaLocal,
  PERFIL_SO_COM_UMA_FOTO,
  postDoRecurso,
  PROVEDOR_DO_CANAL,
  querApagar,
  recusaNaHoraDeApagar,
  recusaNaHoraDeSair,
  type SituacaoDoCanal,
} from '../posts/post-plano.js';
import { ORIGEM_DO_LINK_NO_PERFIL } from '../posts/link-do-post.js';
import { postComMidiaDeIa } from '../posts/midia-de-ia.js';
import { PRIMEIRA_LEITURA_MIN } from '../posts/numeros-do-post.js';
import { cabeNaProporcao, type ProporcaoDoCarrossel, recortarNaProporcao, recortarParaOInstagram } from '../posts/recorte.js';
import type { ApplyOptions, ApplyResult, Connector, ReadResult, ResourceRef } from './connectors.js';
import {
  apagarNoPerfil,
  corpoDoPostNoPerfil,
  type DependenciasDoPerfil,
  lojaNoCaminho,
  postJaNoPerfil,
  postsRecentesDoPerfil,
  publicarNoPerfil,
} from './post-no-perfil.js';
import type { ResourceState } from './tools.js';

// O post da marca pelo Action Service (A6, Z5b; `plano-a6.md` D-A6-3, D-A6-7 e D-A6-8): publicar o post que uma pessoa
// aprovou com o código do app, na hora marcada. Só com a flag de escrita `social_write` ligada, que nasce desligada: sem
// ela, nenhum pedido passa do trilho.
//
// O recurso é o post: `resource_id` = `post:<id do post no Liame>`; `account_id` é a conta do primeiro canal (o Instagram,
// quando ele está no post; senão, a Página), e o provedor do pedido é o dela (`instagram` ou `facebook_page`): a trava
// por conta vale para ela no executor, e para a conta do outro canal aqui (decisão técnica D-A6-32).
//
// - O estado é o post como o Liame o guarda: a foto pelo resumo do arquivo (o que sai é o aprovado, A6-10), o recorte, a
//   hora (com a hora no fuso da empresa, que o plano confere com a janela das 8h às 22h) e cada canal com a conta, o texto
//   e a situação. A conta desligada da marca, ou de outra marca, vira nula: o plano recusa.
// - A versão é a do post (`social_post.version`), que sobe a cada mudança do que o post é: o trilho confere antes de
//   escrever. A situação de cada canal não sobe a versão: a tentativa seguinte continua valendo para o mesmo post.
// - Cada canal sai por conta própria (D-A6-7: a aprovação vale para o conjunto; um canal que não sai não segura o
//   outro). O que é passageiro (o contêiner em preparo, o limite, a rede fora do ar) faz o pedido inteiro esperar; a
//   volta seguinte pula o canal que já saiu.
//
// O Instagram (parte 2; base §2.2, reconferida em 29/10/2026): o contêiner (`POST /{ig}/media`, com o endereço assinado
// da foto, que a Meta busca na hora, e a legenda), a situação dele (`status_code`) e a publicação (`media_publish`), com
// o token da autorização da Meta que ligou o Instagram à marca. O post sai UMA vez (A6-9):
//   1. antes de tudo, os posts recentes do Instagram: o que já saiu com a mesma legenda desde a criação do post no Liame
//      é o desta tentativa (a anterior publicou, e a resposta não chegou), e nada sai de novo;
//   2. o contêiner da tentativa anterior é conferido antes de criar outro: o publicado conta como feito; o pronto é
//      publicado; o que ainda prepara a foto faz o pedido esperar um minuto (o adiamento do trilho, que não desfaz o que
//      já foi gravado: o contêiner fica guardado no canal);
//   3. o limite de posts pela API (`content_publishing_limit`) antes de criar o contêiner (A6-11): no limite, o pedido
//      espera, em vez de a Meta recusar;
//   4. a foto que não cabe no Instagram vai recortada na posição aprovada (D-A6-21), num arquivo à parte no
//      armazenamento, que sai assim que o Instagram busca a imagem.
// A Página do Facebook (parte 3; base §2.2, reconferida em 29/10/2026): o token da Página pela lista das Páginas da
// autorização (`me/accounts`, com as tarefas de quem autorizou: publicar pede `CREATE_CONTENT`) e a foto inteira com a
// legenda (`POST /{página}/photos`, até 4 MB). Uma vez só: antes de publicar, as fotos da Página (a mesma legenda desde
// a criação do post é a desta tentativa); depois de uma tentativa sem resposta, sem essa lista não publica de novo.
// O Perfil da Empresa no Google (A6, Z5, 07/12/2026; base §2.2, reconferida em 07/12/2026; `post-no-perfil.ts`): a loja do
// Perfil ligada à marca (provedor `google_business`), com o acesso do Google da autorização dela, a foto inteira pelo
// endereço assinado e o texto (`localPosts`), e o botão "Pedir online" (`ORDER`) com o link só do post (D-A6-16). Uma vez
// só, como na Página: depois de uma tentativa, os posts da loja antes de publicar (o mesmo texto desde a criação do post);
// sem essa lista, depois de uma tentativa sem resposta, não publica de novo. O post que o Google recusa pela política dele
// (`REJECTED`) fica como não saiu, com o motivo. Só o post com uma foto: o Story, o vídeo e o carrossel ficam na Meta.
// Os tokens saem do cofre (ou da Meta, ou do Google) só na hora de chamar e nunca vão para log, estado ou auditoria.
//
// O carrossel (PC7, parte 1; base §2.2, reconferida em 28/11/2026): de 2 a 10 fotos. No Instagram, um contêiner para
// cada foto (recortada na proporção do carrossel, a da primeira) e o do carrossel com a legenda, conferido e publicado como
// o da foto; a conferência de "já saiu" é a mesma (pela legenda, depois de um contêiner deste post), e o limite do dia
// conta UMA publicação. Na Página, as fotos inteiras sem post e o post pelo `feed`, com as fotos em `attached_media`; a
// conferência de "já saiu" lê os posts da Página pelo texto.
//
// Apagar das redes (Z5d, parte 6; D-A6-57; base §2.2, reconferida em 30/10/2026): o pedido `post_apagar` deseja o post com
// os canais no ar apagados, e o mesmo conector tira o post de cada um (`DELETE` no post do Instagram, que pede a permissão
// `instagram_manage_contents` na autorização; `DELETE` no post da Página, com o token dela). O canal que sai do ar fica
// `apagado`; o que não sai continua publicado, e o porquê vai na frase do pedido. A trava da conta do outro canal é a da
// ferramenta de apagar: a trava de publicar não segura o apagar.

const META = 'meta_ads';

/** O que o post precisa do resto do app; ligado na subida (API e worker). */
export type DependenciasDoPost = {
  lerSegredo: (tx: Tx, secretId: string) => Promise<string | null>;
  /** O cliente dos conectores, de uma tentativa por chamada: quem tenta de novo é o trilho, que confere antes. */
  cliente: () => ClienteConector;
  /** Endereço da Graph API (o oficial em produção). */
  graphUrl: string;
  appSecret: string | null;
  /** A versão da API registrada para cada capacidade (Capability Registry). */
  versao: (capacidade: CapacidadeDoPost) => Promise<string>;
  armazem: Pick<ArmazemDeImagens, 'ler' | 'gravar' | 'apagar' | 'enderecoDeLeitura'>;
  /**
   * A trava ligada para a conta de um canal que não é a do pedido (a do pedido o executor já conferiu), na ferramenta do
   * pedido (`post_publicar` para publicar e tentar de novo; `post_apagar` para apagar das redes): o motivo, ou nulo. Sem
   * ela (os testes que não a ligam), nenhuma trava.
   */
  trava?: (tx: Tx, alvo: { tenantId: string; brandId: string; provider: string; accountId: string; tool: string }) => Promise<string | null>;
  /** O recorte da foto (o sharp, por padrão; os testes trocam). Nulo: a foto cabe inteira. */
  recortar?: (bytes: Buffer, posicao: number) => Promise<Buffer | null>;
  /** Quanto esperar depois de criar o contêiner para a primeira conferência (os testes zeram). */
  esperaDoConteinerMs?: number;
  /** Endereço do envio do vídeo à Página (o `rupload` oficial em produção; A6, Z10). */
  ruploadUrl?: string;
  /**
   * Os produtos à venda da marca pelo código do Regem, para a R7 na conferência antes de publicar (PC13): a mesma lista
   * que a R7 do calendário lê. O Liame ainda não lê o cardápio (a R7 de hoje recebe nula e não barra); sem ela, nula.
   */
  produtosAVenda?: (tx: Tx, alvo: { tenantId: string; brandId: string }) => Promise<ReadonlySet<string> | null>;
  /** O Perfil da Empresa no Google (A6, Z5): o acesso, o cliente e o endereço. Sem ele, o post não sai lá ("não disponível"). */
  perfil?: DependenciasDoPerfil;
  /**
   * A função ligada para a conta de um canal (A6, Z5: a `perfil_google`, na loja do Perfil). O trilho confere as flags da
   * conta do pedido; a do Perfil, quando ele não é o primeiro canal, é conferida aqui, na hora de mexer nele. Sem ela (os
   * testes que não a ligam), ligada.
   */
  funcaoLigada?: (alvo: { tenantId: string; brandId: string; accountId: string; flag: string }) => Promise<boolean>;
};

/**
 * As capacidades da Meta que o post usa, no registro: publicar no Instagram e ler o que foi publicado lá (0087); a lista
 * das Páginas da autorização (0085); publicar a foto na Página e ler as fotos e o post dela (0088); e o vídeo na Página
 * (0120): o Reels, o vídeo comum e a situação do vídeo.
 */
export type CapacidadeDoPost =
  | 'instagram_publish'
  | 'instagram_media'
  | 'pages'
  | 'pagina_publish'
  | 'pagina_media'
  | 'pagina_reels'
  | 'pagina_video'
  | 'pagina_video_media'
  // O Story da Página (0136; A6, Z13): publicar a foto ou o vídeo como Story e ler os Stories dela.
  | 'pagina_story'
  | 'pagina_story_media'
  // O carrossel na Página (0175; PC7, parte 1): o post com várias fotos (`feed`) e os posts dela, para a conferência de
  // "já saiu" (`pagina_posts`, 0123).
  | 'pagina_feed'
  | 'pagina_posts';

/** Quanto vale o endereço do vídeo e da capa que a Meta busca: o máximo que o bucket aceita (10 minutos), com folga. */
const VALIDADE_DO_VIDEO_S = 590;

/** Depois de criar o contêiner, quanto esperar até a primeira conferência: a foto pequena costuma ficar pronta em segundos. */
const PRIMEIRA_CONFERENCIA_MS = 5_000;
/** No limite de posts do dia, quanto esperar até tentar de novo (o limite é de 24 horas, em janela móvel). */
const ESPERA_DA_COTA_MS = 60 * 60_000;
/** Quantos posts recentes (ou fotos da Página) a tentativa olha antes de publicar (o desta tentativa é dos mais novos). */
const RECENTES = 25;

/** A frase de cada canal: o que não saiu, e onde. */
const NAO_SAIU: Record<CanalDoPost, string> = {
  instagram: 'O post não saiu no Instagram.',
  facebook: 'O post não saiu na Página do Facebook.',
  google: 'O post não saiu no Perfil no Google.',
};
const NO_CANAL: Record<CanalDoPost, string> = { instagram: 'no Instagram', facebook: 'na Página do Facebook', google: 'no Perfil no Google' };
/** A rede como sujeito da frase (V121). */
const A_REDE: Record<CanalDoPost, string> = { instagram: 'O Instagram', facebook: 'A Página do Facebook', google: 'O Google' };
const SEM_ACESSO = (c: CanalDoPost) =>
  c === 'google'
    ? `O Google recusou a autorização desta loja (ela foi revogada ou venceu). Conecte o Google de novo em Contas conectadas. ${NAO_SAIU.google}`
    : `A Meta recusou o acesso desta conta (a autorização foi revogada ou venceu). Conecte a Meta de novo em Contas conectadas. ${NAO_SAIU[c]}`;
const SEM_PERMISSAO: Record<CanalDoPost, string> = {
  instagram: `A Meta não deixou o Liame publicar neste Instagram: a permissão de publicar não está concedida, ou a conta deixou de ser profissional. Conecte a Meta de novo em Contas conectadas e confirme a permissão de publicar. ${NAO_SAIU.instagram}`,
  facebook: `A Meta não deixou o Liame publicar nesta Página: a permissão de publicar não está concedida, ou quem autorizou não pode criar conteúdo nela. Conecte a Meta de novo em Contas conectadas com uma pessoa que administra a Página. ${NAO_SAIU.facebook}`,
  google: `O Google não deixou o Liame publicar por esta loja: a conta do Google que autorizou não cuida mais do perfil, ou o perfil não está verificado. Autorize de novo em Contas conectadas, com a conta que cuida do perfil. ${NAO_SAIU.google}`,
};
const FOTO_RECUSADA = (c: CanalDoPost) => `${A_REDE[c]} não aceitou a foto deste post. ${NAO_SAIU[c]} Faça um post novo com outra foto.`;
const NAO_ACEITOU = (c: CanalDoPost) => `${A_REDE[c]} não aceitou o post. ${NAO_SAIU[c]}`;
const SEM_ARQUIVO = (c: CanalDoPost) => `O arquivo da foto deste post não está mais guardado no Liame. ${NAO_SAIU[c]} Faça um post novo.`;
// O Perfil no Google (A6, Z5, 07/12/2026): o post que o Google recusou pela política de conteúdo dele (`REJECTED`), e a
// tentativa sem resposta que não deu para conferir (a lista dos posts da loja recusada).
const RECUSADO_PELO_GOOGLE = `O Google recusou o post pela política de conteúdo dele. ${NAO_SAIU.google} Faça um post novo, com outro texto ou outra foto.`;
const SEM_CONFERIR_NO_PERFIL =
  'Uma tentativa anterior pode ter publicado este post no Perfil no Google, e o Google não deixou o Liame conferir. Para não publicar duas vezes, o Liame não tentou de novo: confira no Perfil e, se o post não estiver lá, faça um post novo.';
const PERFIL_FORA_DO_AMBIENTE = `O post no Perfil no Google não está disponível neste ambiente. ${NAO_SAIU.google}`;
const PERFIL_DESLIGADO = `A função do Perfil no Google está desligada para esta empresa. ${NAO_SAIU.google} Com ela ligada de novo, use "Tentar de novo".`;
const PERFIL_DESLIGADO_AO_APAGAR = `A função do Perfil no Google está desligada para esta empresa: o Liame não mexe no Perfil. Ligue a função de novo, ou apague direto no Perfil. O post continua no Perfil no Google.`;
// O carrossel (PC7, parte 1): o que não sai, e onde.
const FOTO_DO_CARROSSEL_RECUSADA = (c: CanalDoPost) => `${A_REDE[c]} não aceitou uma das fotos deste carrossel. ${NAO_SAIU[c]} Faça um post novo com outras fotos.`;
const SEM_ARQUIVO_DO_CARROSSEL = (c: CanalDoPost) => `O arquivo de uma das fotos deste carrossel não está mais guardado no Liame. ${NAO_SAIU[c]} Faça um post novo.`;
const FOTO_GRANDE_NO_CARROSSEL = `Uma das fotos deste carrossel passa de 4 MB, o limite da Página do Facebook. ${NAO_SAIU.facebook}`;
const PAGINA_FORA = `A autorização da Meta não alcança mais esta Página. Conecte a Meta de novo em Contas conectadas. ${NAO_SAIU.facebook}`;
const FOTO_GRANDE = `A foto deste post passa de 4 MB, o limite da Página do Facebook. ${NAO_SAIU.facebook}`;
const SEM_CONFERIR =
  'Uma tentativa anterior pode ter publicado este post na Página do Facebook, e a Meta não deixou o Liame conferir. Para não publicar duas vezes, o Liame não tentou de novo: confira na Página e, se o post não estiver lá, faça um post novo.';
const SUMIU = 'Este post não está mais no Liame.';
const FORA_DO_AMBIENTE = 'A publicação nas redes não está disponível neste ambiente.';

// Apagar das redes (Z5d, parte 6; D-A6-57): o que não sai do ar, e onde o post continua.
const CONTINUA: Record<CanalDoPost, string> = {
  instagram: 'O post continua no Instagram.',
  facebook: 'O post continua na Página do Facebook.',
  google: 'O post continua no Perfil no Google.',
};
const DO_CANAL: Record<CanalDoPost, string> = { instagram: 'do Instagram', facebook: 'da Página do Facebook', google: 'do Perfil no Google' };
const SEM_ACESSO_AO_APAGAR = (c: CanalDoPost) =>
  c === 'google'
    ? `O Google recusou a autorização desta loja (ela foi revogada ou venceu). Conecte o Google de novo em Contas conectadas, ou apague direto no Perfil. ${CONTINUA.google}`
    : `A Meta recusou o acesso desta conta (a autorização foi revogada ou venceu). Conecte a Meta de novo em Contas conectadas, ou apague direto na rede. ${CONTINUA[c]}`;
const SEM_PERMISSAO_DE_APAGAR: Record<CanalDoPost, string> = {
  instagram: `A Meta não deixou o Liame apagar neste Instagram: a autorização não tem a permissão de apagar posts. Conecte a Meta de novo em Contas conectadas e confirme a permissão de apagar, ou apague direto no Instagram. ${CONTINUA.instagram}`,
  facebook: `A Meta não deixou o Liame apagar nesta Página: a permissão não está concedida, ou quem autorizou não pode apagar posts nela. Conecte a Meta de novo em Contas conectadas com uma pessoa que administra a Página, ou apague direto na Página. ${CONTINUA.facebook}`,
  google: `O Google não deixou o Liame apagar por esta loja: a conta do Google que autorizou não cuida mais do perfil. Autorize de novo em Contas conectadas, com a conta que cuida do perfil, ou apague direto no Perfil. ${CONTINUA.google}`,
};
const NAO_DEIXOU = (c: CanalDoPost) => `${A_REDE[c]} não deixou apagar o post. ${CONTINUA[c]}`;
const NAO_ACHOU = (c: CanalDoPost) => `${A_REDE[c]} não achou este post para apagar: ele pode já ter sido apagado direto na rede. Confira ${NO_CANAL[c]}.`;
const SEM_O_POST = (c: CanalDoPost) => `O Liame não achou este post ${NO_CANAL[c]} para apagar. Confira ${NO_CANAL[c]} e apague por lá, se ele ainda estiver no ar.`;
// O Story publicado sem o id guardado (a resposta da publicação não chegou): ele não aparece na lista dos posts e não tem
// legenda para achar, então o Liame não procura (achar pela legenda vazia podia tirar outro post do ar).
const STORY_SEM_O_ID = 'O Liame não guardou o endereço deste Story no Instagram para tirar do ar. Tire direto no Instagram, ou espere, que ele some sozinho depois de 24 horas.';
const PAGINA_FORA_AO_APAGAR = `A autorização da Meta não alcança mais esta Página. Conecte a Meta de novo em Contas conectadas, ou apague direto na Página. ${CONTINUA.facebook}`;

// O vídeo (A6, Z10, parte 3a; D-A6-69): o que não sai, e onde.
const VIDEO_RECUSADO = (c: CanalDoPost) => `${A_REDE[c]} não aceitou o vídeo deste post. ${NAO_SAIU[c]} Faça um post novo com outro vídeo.`;
/** O Story (A6, Z13; D-A6-128): a mídia fora dos limites da Meta para o Story. */
const STORY_GRANDE: Record<CanalDaMeta, string> = {
  instagram: `O Story do Instagram aceita a foto até 8 MB e o vídeo de até 60 segundos e 100 MB. ${NAO_SAIU.instagram} Faça um Story novo com outra mídia.`,
  facebook: `O Story da Página aceita a foto até 10 MB e o vídeo de até 90 segundos. ${NAO_SAIU.facebook} Faça um Story novo com outra mídia.`,
};
/** O texto na imagem do Story (PC19) que não coube na hora de sair: o Story aprovado tinha o texto, e sem ele seria outro. */
const TEXTO_DO_STORY_FORA: Record<CanalDaMeta, string> = {
  instagram: `O texto na imagem deste Story não coube na foto. ${NAO_SAIU.instagram} Faça um Story novo com um texto mais curto.`,
  facebook: `O texto na imagem deste Story não coube na foto. ${NAO_SAIU.facebook} Faça um Story novo com um texto mais curto.`,
};
const VIDEO_SUMIU = (c: CanalDoPost) => `O arquivo do vídeo deste post não está mais guardado no Liame. ${NAO_SAIU[c]} Faça um post novo.`;
/** O vídeo maior que o Instagram aceita sem a cópia reduzida pronta (A6, Z10, parte 3b; D-A6-149). */
const SEM_COPIA_DO_INSTAGRAM = `Este vídeo passa do que o Instagram aceita (até 1.920 px de largura e 25 Mbps), e a versão reduzida dele não está pronta. ${NAO_SAIU.instagram} Faça um post novo quando ela estiver pronta, ou publique só na Página.`;
/**
 * A Meta não terminou o vídeo em 5 minutos (D-A6-69). No Instagram, nada saiu (o Liame só publica o contêiner pronto); na
 * Página, a Meta já recebeu o vídeo e pode publicá-lo sozinha depois: "Tentar de novo" confere antes de mandar de novo.
 */
const SEM_PREPARO: Record<CanalDaMeta, string> = {
  instagram: `A Meta não terminou de preparar o vídeo em 5 minutos. ${NAO_SAIU.instagram} Use "Tentar de novo".`,
  facebook:
    'A Meta não terminou de publicar o vídeo na Página do Facebook em 5 minutos: ele pode aparecer lá daqui a pouco. Use "Tentar de novo": o Liame confere na Página antes de mandar de novo.',
};

/**
 * O motivo de o canal não ter saído pede um post novo, e "Tentar de novo" não adianta (A6, Z5d; D-A6-54): a foto (ou o
 * vídeo) que a rede recusou, o arquivo que não está mais guardado, a foto grande demais para a Página e a tentativa que não
 * deu para conferir (tentar de novo poderia publicar duas vezes). Os outros (a autorização, a permissão, a Página fora da
 * autorização, a trava, a rede que não aceitou, a Meta que não terminou o vídeo a tempo) podem passar.
 */
export function pedeUmPostNovo(erro: string | null): boolean {
  if (!erro) return false;
  return (
    erro === FOTO_GRANDE ||
    erro === FOTO_GRANDE_NO_CARROSSEL ||
    erro === SEM_CONFERIR ||
    erro === SEM_CONFERIR_NO_PERFIL ||
    erro === RECUSADO_PELO_GOOGLE ||
    CANAIS_DO_POST.some(
      (c) =>
        erro === FOTO_RECUSADA(c) ||
        erro === SEM_ARQUIVO(c) ||
        erro === VIDEO_RECUSADO(c) ||
        erro === VIDEO_SUMIU(c) ||
        erro === FOTO_DO_CARROSSEL_RECUSADA(c) ||
        erro === SEM_ARQUIVO_DO_CARROSSEL(c),
    )
  );
}

/** O canal não saiu porque a Meta não terminou o vídeo a tempo (A6, Z10; D-A6-69): "Tentar de novo" vale mesmo sem nenhum canal no ar. */
export function naoTerminouDePreparar(erro: string | null): boolean {
  return erro !== null && CANAIS_DA_META.some((c) => erro === SEM_PREPARO[c]);
}

type LinhaDoPost = {
  id: string;
  brand_id: string;
  photo_id: string | null;
  photo_sha256: string | null;
  foto_pronta: boolean | null;
  foto_chave: string | null;
  foto_largura: number | null;
  foto_altura: number | null;
  foto_bytes: number | null;
  crop_pos: number | null;
  instagram_object_key: string | null;
  publish_at: Date;
  created_at: Date;
  version: number;
  fuso: string | null;
  // O post com vídeo (A6, Z10, parte 3a).
  media: string;
  video_pronto: boolean | null;
  video_duracao: number | null;
  video_tem_capa: boolean | null;
  video_capa_versao: number | null;
  cover_photo_id: string | null;
  cover_sha256: string | null;
  cover_version: number | null;
  cover_offset_ms: number | null;
  capa_foto_pronta: boolean | null;
  capa_foto_chave: string | null;
  // O Story (A6, Z13): `post` ou `story`.
  format: string;
  // O texto na imagem do Story (PC19): o texto e as cores dele, ou nulos (a regra da 0206 deixa os dois juntos).
  story_text: string | null;
  story_colors: { fundo: string; faixa: string; faixa_tinta: string } | null;
  // A cópia do vídeo para o Instagram (A6, Z10, parte 3b).
  instagram_status: string | null;
  instagram_bytes: number | string | null;
  instagram_width: number | null;
  instagram_height: number | null;
  // O carrossel (PC7, parte 1): a proporção de todas as fotos no Instagram.
  carousel_aspect: string | null;
  // A mídia que a IA mexeu (PC15, parte 1): `postComMidiaDeIa`.
  midia_de_ia: boolean | null;
  // O símbolo de IA da mídia criada do zero (A7, W15g): o do post e a cópia com ele na mídia.
  simbolo: boolean | null;
  simbolo_chave: string | null;
  simbolo_bytes: number | string | null;
  // O link do post (D-A6-16 e D-A6-46): o botão "Pedir online" do Perfil no Google (A6, Z5).
  link_destino: string | null;
  link_origem: string | null;
  link_meio: string | null;
  link_campanha: string | null;
  link_codigo: string | null;
};
type LinhaDoCanal = { channel: string; conta: string | null; body: string; status: string };
/** Uma foto do carrossel como a execução a lê (PC7, parte 1). */
type LinhaDoItem = {
  position: number;
  photo_id: string | null;
  photo_sha256: string;
  crop_pos: number | null;
  instagram_object_key: string | null;
  pronta: boolean | null;
  chave: string | null;
  largura: number | null;
  altura: number | null;
  bytes: number | string | null;
};

/**
 * Uma foto do carrossel como a execução a usa (PC7, parte 1): a posição, o arquivo (nulo quando a foto foi apagada, ou
 * mudou, depois do pedido), a posição do recorte do Instagram e o recorte guardado da tentativa (o arquivo de passagem).
 */
export type ItemLido = {
  posicao: number;
  foto: { chave: string; largura: number; altura: number; bytes: number } | null;
  recorte: number | null;
  recorteGuardado: string | null;
};

/**
 * O vídeo do post como a execução o usa (A6, Z10): o arquivo, as medidas, a duração e a capa (o arquivo da capa presa no
 * pedido, ou o tempo do quadro, em milissegundos, para o Instagram tirar do vídeo: o escolhido no novo post ou o do meio).
 */
export type VideoLido = {
  chave: string;
  largura: number;
  altura: number;
  bytes: number;
  duracaoMs: number;
  capa: { chave: string } | { quadroMs: number };
  /**
   * O arquivo que vai ao Instagram (A6, Z10, parte 3b; D-A6-149): o próprio vídeo, se cabe como está, ou a cópia reduzida
   * pronta; nulo enquanto ela não fica pronta (ou se não deu). A Página e o pacote seguem com o vídeo como a loja gravou.
   */
  instagram: ArquivoDoInstagram | null;
};

/** O post como o trilho o vê, com o que só a execução usa (o arquivo da foto, ou do vídeo, e quando o post nasceu). */
export type PostLido = {
  estado: EstadoDoPost;
  versao: number;
  marca: string;
  foto: { chave: string; largura: number; altura: number; bytes: number } | null;
  video: VideoLido | null;
  criadoEm: Date;
  recorteGuardado: string | null;
  /** O Story (A6, Z13): sem legenda, a mídia inteira, 24 horas no ar. */
  story: boolean;
  /** O carrossel (PC7, parte 1): as fotos na ordem e a proporção delas no Instagram; nulos fora do carrossel. */
  itens: ItemLido[] | null;
  proporcao: ProporcaoDoCarrossel | null;
  /**
   * A mídia que a IA mexeu (PC15, parte 1; L3, D-PC-77): o contêiner do Instagram leva `is_ai_generated=true` (no carrossel,
   * só o contêiner dele). Só da execução, fora do `estado`: derivada da mídia que o pedido já prende, o hash não muda.
   */
  ia: boolean;
};

/**
 * O corpo do contêiner principal do Instagram com a marca de IA (PC15, parte 1; L3 e D-PC-77; a referência de
 * `/{ig-user-id}/media` v27.0 e o changelog de 22/06/2026, base §20.6): `is_ai_generated=true` quando a IA mexeu na mídia
 * do post. No carrossel, só no contêiner do carrossel: nos itens de dentro a Meta recusa ("Setting this parameter on
 * carousel children will result in an error"), e o `carrosselDoInstagram` nunca o põe neles. No Story, a referência não diz
 * se vale [confirmar]: vai também (o parâmetro é do endpoint; a recomendada da L3). A nova tentativa refaz o corpo pelo
 * mesmo caminho e manda o mesmo campo. A Página do Facebook não leva nada: o campo equivalente está [confirmar].
 */
export function comAMarcaDeIa(corpo: Record<string, string>, ia: boolean): Record<string, string> {
  return ia ? { ...corpo, is_ai_generated: 'true' } : corpo;
}

/**
 * O botão "Pedir online" do Perfil no Google (D-A6-16): o link só deste post, montado como na criação e na Agenda, com o
 * mesmo código (`lk`) do link gravado e a origem do Perfil (`google`), também no post que leva a Página; nulo sem link.
 */
function botaoDoPost(post: Pick<LinhaDoPost, 'link_destino' | 'link_origem' | 'link_meio' | 'link_campanha' | 'link_codigo'>): string | null {
  if (!post.link_destino || !post.link_origem || !post.link_meio || !post.link_codigo) return null;
  return linkComRastreio(post.link_destino, { utmSource: ORIGEM_DO_LINK_NO_PERFIL, utmMedium: post.link_meio, utmCampaign: post.link_campanha, codigo: post.link_codigo });
}

/** O estado do post como o trilho o vê; nulo quando o post não é desta empresa (ou o recurso não é um post). */
export async function lerEstadoDoPost(tx: Tx, tenantId: string, resourceId: string): Promise<PostLido | null> {
  const id = postDoRecurso(resourceId);
  if (!id) return null;
  const p = await tx.execute<LinhaDoPost>(sql`
    select p.id, p.brand_id, p.photo_id, p.photo_sha256, (f.status = 'pronta' and f.removed_at is null and f.sha256 = p.photo_sha256) as foto_pronta,
           f.object_key as foto_chave, f.width as foto_largura, f.height as foto_altura, f.bytes as foto_bytes,
           p.crop_pos, p.instagram_object_key, p.publish_at, p.created_at, p.version, o.timezone as fuso,
           p.media, (f.kind = 'video' and f.status = 'pronta' and f.removed_at is null) as video_pronto, f.duration_ms as video_duracao,
           f.has_cover as video_tem_capa, f.cover_version as video_capa_versao, p.cover_photo_id, p.cover_sha256, p.cover_version, p.cover_offset_ms,
           (cf.status = 'pronta' and cf.removed_at is null and cf.sha256 = p.cover_sha256) as capa_foto_pronta, cf.object_key as capa_foto_chave,
           p.format, p.story_text, p.story_colors, f.instagram_status, f.instagram_bytes, f.instagram_width, f.instagram_height, p.carousel_aspect,
           ${postComMidiaDeIa(sql`p`)} as midia_de_ia, p.ai_mark as simbolo,
           case when f.ai_created_at is not null and f.ai_mark_key is not null then f.ai_mark_key end as simbolo_chave, f.ai_mark_bytes as simbolo_bytes,
           tl.destination_url as link_destino, tl.utm_source as link_origem, tl.utm_medium as link_meio, tl.utm_campaign as link_campanha, tl.code as link_codigo
      from liame.social_post p
      join liame.organization o on o.id = p.tenant_id
      left join liame.brand_photo f on f.id = p.photo_id
      left join liame.brand_photo cf on cf.id = p.cover_photo_id and cf.kind = 'foto_produto'
      left join liame.tracking_link tl on tl.post_id = p.id and tl.tenant_id = p.tenant_id and tl.kind = 'post'
     where p.id = ${id} and p.tenant_id = ${tenantId}`);
  const lida = p.rows[0];
  if (!lida) return null;
  // O símbolo de IA (A7, W15g; D-A7-137): o post que nasceu com ele sai com a cópia com o chip "IA" no Instagram, na
  // Página e no Perfil no Google (o pacote do TikTok e do YouTube leva o original); a capa e a miniatura seguem as do
  // original. A chave `simbolo` do estado só existe com ele: o post sem o símbolo segue com o estado de antes.
  const comSimbolo = lida.simbolo === true && lida.simbolo_chave !== null;
  const post: LinhaDoPost & { arquivo_chave: string | null } = comSimbolo
    ? { ...lida, arquivo_chave: lida.simbolo_chave, foto_bytes: Number(lida.simbolo_bytes ?? lida.foto_bytes ?? 0), instagram_status: null }
    : { ...lida, arquivo_chave: lida.foto_chave };
  // A conta só vale se ainda está conectada (ligada e sem a recusa da plataforma: é o que vale para agir) à marca do
  // post, com o provedor do canal (a Página, o Instagram, a loja do Perfil no Google). Os canais na ordem do post.
  const c = await tx.execute<LinhaDoCanal>(sql`
    select ch.channel, a.id as conta, ch.body, ch.status
      from liame.social_post_channel ch
      left join liame.connected_account a
        on a.id = ch.connected_account_id and ${contaConectada('a')} and a.brand_id = ${post.brand_id}
       and a.provider = case ch.channel when 'instagram' then ${PROVEDOR_DO_CANAL.instagram} when 'facebook' then ${PROVEDOR_DO_CANAL.facebook}
                                        when 'google' then ${PROVEDOR_DO_CANAL.google} end
     where ch.post_id = ${id} and ch.tenant_id = ${tenantId}
     order by array_position(array['instagram', 'facebook', 'google']::text[], ch.channel), ch.channel`);
  const fuso = post.fuso ?? 'America/Sao_Paulo';
  const hora = new Date(post.publish_at);
  const pronta = Boolean(post.photo_id && post.foto_pronta);
  const estado: EstadoDoPost = {
    post: post.id,
    foto: pronta && post.photo_id && post.photo_sha256 ? { id: post.photo_id, sha256: post.photo_sha256 } : null,
    recorte: post.crop_pos,
    hora: hora.toISOString(),
    hora_local: horaLocal(hora, fuso),
    canais: c.rows
      .filter((l): l is LinhaDoCanal & { channel: CanalDoPost } => ehCanalDoPost(l.channel))
      .map((l) => ({
        canal: l.channel,
        conta: l.conta,
        texto: l.body,
        situacao: l.status as SituacaoDoCanal,
        // O botão "Pedir online" só no canal do Perfil no Google (D-A6-16); os canais da Meta seguem sem a chave.
        ...(l.channel === 'google' ? { botao: botaoDoPost(post) } : {}),
      })),
  };
  // O post com vídeo (A6, Z10, parte 3a): a chave `video` só existe nele, e o de foto segue com o estado de antes.
  const video = post.media === 'video' ? videoDoPost(post) : null;
  if (post.media === 'video') estado.video = video ? { id: post.photo_id!, capa: video.capaNoEstado } : null;
  // O Story (A6, Z13): a chave `formato` só existe nele; o post segue com o estado de antes.
  if (post.format === 'story') estado.formato = 'story';
  // O texto na imagem do Story (PC19): a chave só existe com ele; o Story sem texto segue com o estado de antes.
  if (post.format === 'story' && post.story_text && post.story_colors) estado.texto_na_imagem = { texto: post.story_text, cores: post.story_colors };
  if (comSimbolo) estado.simbolo = true;
  // O carrossel (PC7, parte 1): as chaves `itens` e `proporcao` só existem nele; o post segue com o estado de antes.
  const itens = post.media === 'carrossel' ? await itensDoCarrossel(tx, tenantId, post.id) : null;
  const proporcao = post.media === 'carrossel' && (post.carousel_aspect === '1:1' || post.carousel_aspect === '4:5') ? post.carousel_aspect : null;
  if (itens) {
    estado.itens = itens.map((i) => ({ posicao: i.position, foto: i.pronta && i.photo_id ? { id: i.photo_id, sha256: i.photo_sha256 } : null, recorte: i.crop_pos }));
    if (proporcao) estado.proporcao = proporcao;
  }
  return {
    estado,
    versao: post.version,
    marca: post.brand_id,
    foto:
      pronta && post.arquivo_chave && post.foto_largura && post.foto_altura
        ? { chave: post.arquivo_chave, largura: post.foto_largura, altura: post.foto_altura, bytes: Number(post.foto_bytes ?? 0) }
        : null,
    video: video?.lido ?? null,
    criadoEm: new Date(post.created_at),
    recorteGuardado: post.instagram_object_key,
    story: post.format === 'story',
    itens: itens
      ? itens.map((i) => ({
          posicao: i.position,
          foto: i.pronta && i.photo_id && i.chave && i.largura && i.altura ? { chave: i.chave, largura: i.largura, altura: i.altura, bytes: Number(i.bytes ?? 0) } : null,
          recorte: i.crop_pos,
          recorteGuardado: i.instagram_object_key,
        }))
      : null,
    proporcao,
    ia: post.midia_de_ia === true,
  };
}

/**
 * As fotos do carrossel, na ordem (PC7, parte 1): cada uma vale só se ainda é a mesma (pelo resumo do arquivo guardado
 * no pedido), pronta e não apagada; a que mudou, ou saiu das Fotos, fica sem arquivo, e o post não sai.
 */
async function itensDoCarrossel(tx: Tx, tenantId: string, postId: string): Promise<LinhaDoItem[]> {
  const r = await tx.execute<LinhaDoItem>(sql`
    select i.position, i.photo_id, i.photo_sha256, i.crop_pos, i.instagram_object_key,
           (f.status = 'pronta' and f.removed_at is null and f.kind = 'foto_produto' and f.sha256 = i.photo_sha256) as pronta,
           f.object_key as chave, f.width as largura, f.height as altura, f.bytes
      from liame.social_post_item i
      left join liame.brand_photo f on f.id = i.photo_id and f.tenant_id = i.tenant_id
     where i.post_id = ${postId} and i.tenant_id = ${tenantId}
     order by i.position`);
  return r.rows;
}

/**
 * O vídeo do post e a capa presa no pedido (D-A6-70): a foto da capa, se ainda é a mesma (pelo resumo do arquivo); a capa
 * do próprio vídeo, se a versão é a mesma; sem capa presa, o quadro do meio. A capa que mudou (ou a foto dela que foi
 * apagada) fica nula no estado: o post não sai. Nulo quando o vídeo não está pronto (apagado).
 */
function videoDoPost(post: LinhaDoPost & { arquivo_chave: string | null }): { capaNoEstado: string | null; lido: VideoLido | null } | null {
  if (!post.photo_id || !post.video_pronto || !post.foto_chave || !post.arquivo_chave || !post.foto_largura || !post.foto_altura || !post.video_duracao) return null;
  // O arquivo que sai: o original, ou a cópia com o símbolo de IA (A7, W15g). A capa é sempre a do original.
  const instagram = arquivoDoInstagram({
    object_key: post.arquivo_chave,
    width: post.foto_largura,
    height: post.foto_altura,
    bytes: Number(post.foto_bytes ?? 0),
    duration_ms: post.video_duracao,
    instagram_status: post.instagram_status,
    instagram_bytes: post.instagram_bytes,
    instagram_width: post.instagram_width,
    instagram_height: post.instagram_height,
  });
  const base = { chave: post.arquivo_chave, largura: post.foto_largura, altura: post.foto_altura, bytes: Number(post.foto_bytes ?? 0), duracaoMs: post.video_duracao, instagram };
  if (post.cover_sha256) {
    // A foto da capa (a coluna do id fica nula quando a foto é apagada; o resumo fica, e a capa conta como mudada).
    if (!post.cover_photo_id || !post.capa_foto_pronta || !post.capa_foto_chave) return { capaNoEstado: null, lido: null };
    return { capaNoEstado: `foto:${post.cover_photo_id}`, lido: { ...base, capa: { chave: post.capa_foto_chave } } };
  }
  if (post.cover_version !== null) {
    if (!post.video_tem_capa || post.video_capa_versao !== post.cover_version) return { capaNoEstado: null, lido: null };
    return { capaNoEstado: `capa:${post.cover_version}`, lido: { ...base, capa: { chave: chaveDaMiniatura(post.foto_chave) } } };
  }
  // Um quadro do próprio vídeo, escolhido no novo post (A6, Z10, parte 4a): o arquivo não muda, então o tempo é o quadro.
  if (post.cover_offset_ms !== null) return { capaNoEstado: `quadro:${post.cover_offset_ms}`, lido: { ...base, capa: { quadroMs: post.cover_offset_ms } } };
  return { capaNoEstado: 'meio', lido: { ...base, capa: { quadroMs: Math.round(post.video_duracao / 2) } } };
}

/** O canal não sai: a frase vai para a pessoa (o pedido termina como "falhou", com ela). */
class CanalNaoSaiu extends Error {}
/** O canal não sai do ar (apagar das redes): a frase vai para a pessoa, e o canal continua publicado. */
class CanalNaoApagou extends Error {}

/** O que cada chamada à Graph API leva: as dependências, a conta na rede (a chave da cota), o token e as versões. */
type Graph = { deps: DependenciasDoPost; conta: string; token: string; versoes: Partial<Record<CapacidadeDoPost, string>> };

/**
 * A linha do canal e a conta dele, como a execução as lê (travada até o fim da transação). `external_id` é o da conta na
 * rede (o Instagram, a Página); `postagem`, o do post publicado nela; `tentado`, se este canal já teve uma tentativa (a
 * hora dela fica guardada, também depois do "Tentar de novo"): sem ela, nada deste post pode estar na rede (ERR-206).
 */
type CanalLido = {
  id: string;
  status: string;
  container_id: string | null;
  body: string;
  external_id: string;
  credential_secret_id: string | null;
  conta: string;
  postagem: string | null;
  tentado: boolean;
  /** Só na loja do Perfil no Google: a conta do Google dela (`accounts/N`), que vai no caminho do endereço. */
  perfil: string | null;
};

/** As situações em que o canal ainda pode sair (o que já saiu, não saiu ou foi cancelado fica como está). */
const AINDA_SAI = new Set<SituacaoDoCanal>(['aguardando', 'publicando']);

export class PostPublicacaoConnector implements Connector {
  // O mesmo conector responde pelos dois provedores do post (o da conta do primeiro canal); ver o registro.
  constructor(readonly provider: string) {}
  readonly writeFlag = FLAG_DOS_POSTS;
  // Publicar um post não gasta verba de mídia.
  readonly requiresSpendLimits = false;
  private readonly logger = new Logger('post-nas-redes');
  private deps: DependenciasDoPost | null = null;

  ligar(deps: DependenciasDoPost): void {
    this.deps = deps;
  }

  async read(tx: Tx, ref: ResourceRef): Promise<ReadResult | null> {
    const lido = await lerEstadoDoPost(tx, ref.tenantId, ref.resourceId);
    if (!lido) return null;
    // A conta do pedido tem de ser a de um canal do post: o pedido de outra conta não é deste post.
    if (!lido.estado.canais.some((c) => c.conta === ref.accountId)) return null;
    return { state: lido.estado as unknown as ResourceState, version: lido.versao };
  }

  async apply(tx: Tx, ref: ResourceRef, desired: ResourceState, expectedVersion: number, options: ApplyOptions = {}): Promise<ApplyResult> {
    const lido = await lerEstadoDoPost(tx, ref.tenantId, ref.resourceId);
    if (!lido) return recusado(SUMIU);
    const estado = lido.estado as unknown as ResourceState;
    // O post mudou desde o pedido (a hora, a foto, o texto, uma conta): o que sai tem de ser o aprovado (A6-10).
    if (lido.versao !== expectedVersion) return { ok: false, reason: 'estado-mudou', current: { state: estado, version: lido.versao } };
    // Apagar das redes (Z5d, parte 6; D-A6-57): o estado desejado com um canal apagado. Publicar nunca deseja isso.
    if (querApagar(desired)) return this.apagarDasRedes(tx, ref, lido, options);
    // Já saiu em todos os canais (a tentativa anterior publicou): nada a mandar de novo.
    if (lido.estado.canais.every((c) => c.situacao === 'publicado')) return { ok: true, state: estado, version: lido.versao };
    // O post do plano agendado pela aprovação única (PC13, §18.7): antes de sair, o produto à venda, a mídia em Fotos, a
    // conta conectada e a versão das regras de texto. Falhou: não sai (o aviso de hoje do post que não sai), e o motivo em
    // código fica na peça. Os outros posts seguem só com a conferência de baixo.
    const doPlano = await this.conferenciaDoPlano(tx, ref, lido);
    if (doPlano) return recusado(doPlano);
    // Na hora de sair, de novo: a foto apagada ou a conta que deixou de estar conectada não sai.
    const motivo = recusaNaHoraDeSair(lido.estado);
    if (motivo) return recusado(motivo);
    if (options.validateOnly) return { ok: true, state: estado, version: lido.versao };
    const deps = this.deps;
    if (!deps) return recusado(FORA_DO_AMBIENTE);

    // Cada canal por conta própria: o que não sai fica anotado no canal e na frase; o passageiro faz o pedido esperar.
    const falhas: string[] = [];
    for (const canal of lido.estado.canais) {
      if (!AINDA_SAI.has(canal.situacao)) continue;
      try {
        if (canal.canal === 'instagram') await this.noInstagram(tx, ref, lido, deps);
        else if (canal.canal === 'facebook') await this.naPagina(tx, ref, lido, deps);
        else await this.noPerfil(tx, ref, lido, deps);
      } catch (err) {
        if (!(err instanceof CanalNaoSaiu)) throw err;
        falhas.push(err.message);
      }
    }
    const depois = (await lerEstadoDoPost(tx, ref.tenantId, ref.resourceId)) ?? lido;
    if (falhas.length) {
      const sairam = depois.estado.canais.filter((c) => c.situacao === 'publicado').map((c) => NO_CANAL[c.canal]);
      return recusado(`${sairam.length ? `O post saiu ${sairam.join(' e ')}. ` : ''}${falhas.join(' ')}`);
    }
    return { ok: true, state: depois.estado as unknown as ResourceState, version: lido.versao };
  }

  /**
   * A conferência antes de publicar a peça agendada pela aprovação única (PC13; `conteudo/criacao-ia.ts`): a frase do post
   * que não sai, ou nula (o post não é dessa aprovação, ou pode sair). A peça guarda a hora e o que falhou, em código
   * (`piece_checked_at` e `piece_check_failed`, vazio quando passou; o primeiro também em `piece_reason`), para a tela
   * mostrar cada item da conferência. A lista dos produtos à venda é a da R7 (`produtosAVenda`; sem ela, a R7 não barra).
   */
  private async conferenciaDoPlano(tx: Tx, ref: ResourceRef, lido: PostLido): Promise<string | null> {
    const peca = await pecaAgendadaDoPost(tx, ref.tenantId, lido.estado.post);
    if (!peca) return null;
    const produtos = peca.produto !== null && this.deps?.produtosAVenda ? await this.deps.produtosAVenda(tx, { tenantId: ref.tenantId, brandId: peca.marca }) : null;
    const conferida = conferirAntesDePublicar(lido.estado, peca, produtos);
    await tx.execute(sql`
      update liame.content_plan_item
         set piece_reason = ${conferida.falhas[0] ?? null}, piece_checked_at = now(), piece_check_failed = ${`{${conferida.falhas.join(',')}}`}::text[], updated_at = now()
       where id = ${peca.id} and tenant_id = ${ref.tenantId}`);
    if (!conferida.frase) return null;
    this.logger.warn(`post ${lido.estado.post}: a conferência antes de publicar parou a peça ${peca.id} (${conferida.falhas.join(', ')})`);
    return conferida.frase;
  }

  // ---- O que os dois canais dividem -------------------------------------------------------------------------------

  /** O canal e a conta dele, travados até o fim da transação; nulo quando o canal (ou a conta) sumiu. */
  private async lerCanal(tx: Tx, ref: ResourceRef, post: PostLido, canal: CanalDoPost): Promise<CanalLido | null> {
    const c = await tx.execute<CanalLido>(sql`
      select ch.id, ch.status, ch.container_id, ch.body, a.external_id, a.credential_secret_id, a.id as conta, ch.external_id as postagem,
             (ch.attempted_at is not null) as tentado, a.provider_attributes->>'conta' as perfil
        from liame.social_post_channel ch
        join liame.connected_account a on a.id = ch.connected_account_id and a.tenant_id = ch.tenant_id
       where ch.post_id = ${post.estado.post} and ch.tenant_id = ${ref.tenantId} and ch.channel = ${canal}
       for update of ch`);
    return c.rows[0] ?? null;
  }

  /**
   * Os posts (e os vídeos) que outros canais do Liame já guardaram como seus, nesta conta da rede: a conferência "já
   * saiu?" pela legenda não os toma por este (ERR-206: o post de outro dia com a mesma legenda não é este).
   */
  private async daOutroPost(tx: Tx, tenantId: string, canal: CanalDoPost, contaNaRede: string, esteCanal: string): Promise<Set<string>> {
    const r = await tx.execute<{ external_id: string }>(sql`
      select ch.external_id
        from liame.social_post_channel ch
        join liame.connected_account a on a.id = ch.connected_account_id and a.tenant_id = ch.tenant_id
       where ch.tenant_id = ${tenantId} and ch.channel = ${canal} and a.external_id = ${contaNaRede} and ch.id <> ${esteCanal}
         and ch.external_id is not null and ch.updated_at > now() - interval '30 days'`);
    return new Set(r.rows.map((l) => l.external_id));
  }

  /**
   * A trava da conta do canal, na ferramenta do pedido, quando a conta não é a do pedido (a do pedido o executor já
   * conferiu; a do outro canal, aqui: a trava por conta vale para os dois). O motivo, ou nulo.
   */
  private async travaDoOutroCanal(tx: Tx, ref: ResourceRef, post: PostLido, canal: CanalDoPost, linha: CanalLido, tool: string, deps: DependenciasDoPost): Promise<string | null> {
    if (linha.conta === ref.accountId || !deps.trava) return null;
    return deps.trava(tx, { tenantId: ref.tenantId, brandId: post.marca, provider: PROVEDOR_DO_CANAL[canal], accountId: linha.conta, tool });
  }

  /** O canal que vai sair, travado até o fim da transação; e a trava da conta, se não é a do pedido. */
  private async canal(tx: Tx, ref: ResourceRef, post: PostLido, canal: CanalDoPost, deps: DependenciasDoPost): Promise<CanalLido> {
    const linha = await this.lerCanal(tx, ref, post, canal);
    if (!linha) throw new CanalNaoSaiu(SUMIU);
    const travado = await this.travaDoOutroCanal(tx, ref, post, canal, linha, 'post_publicar', deps);
    if (travado) {
      const frase = `Uma trava está ligada (${travado}). ${NAO_SAIU[canal]}`;
      await this.naoSaiu(tx, ref, post, linha.id, frase, deps);
      throw new CanalNaoSaiu(frase);
    }
    return linha;
  }

  private async token(tx: Tx, secretId: string | null, deps: DependenciasDoPost): Promise<string> {
    const guardada = secretId ? await deps.lerSegredo(tx, secretId) : null;
    const credencial = guardada ? (JSON.parse(guardada) as CredencialGuardada) : null;
    if (!credencial || credencial.tipo !== 'meta') throw new ErroConector('autenticacao', META, 'autorização revogada ou ausente');
    return credencial.access_token;
  }

  /** A função do Perfil (`perfil_google`) ligada para a loja do canal; sem quem confira (os testes que não ligam), ligada. */
  private async perfilLigado(ref: ResourceRef, post: PostLido, canal: CanalLido, deps: DependenciasDoPost): Promise<boolean> {
    if (!deps.funcaoLigada) return true;
    return deps.funcaoLigada({ tenantId: ref.tenantId, brandId: post.marca, accountId: canal.conta, flag: FLAG_PERFIL_GOOGLE });
  }

  /** O acesso do Google da loja do Perfil, a partir da autorização guardada dela (a mesma das avaliações). */
  private async acessoDoPerfil(tx: Tx, secretId: string | null, deps: DependenciasDoPost, perfil: DependenciasDoPerfil): Promise<string> {
    const guardada = secretId ? await deps.lerSegredo(tx, secretId) : null;
    const credencial = guardada ? (JSON.parse(guardada) as CredencialGuardada) : null;
    if (!credencial || credencial.tipo !== 'google') throw new ErroConector('autenticacao', PROVEDOR_DO_CANAL.google, 'autorização revogada ou ausente');
    return perfil.acesso(credencial.refresh_token);
  }

  /** As versões registradas das capacidades que o canal usa. */
  private async versoes(deps: DependenciasDoPost, capacidades: readonly CapacidadeDoPost[]): Promise<Partial<Record<CapacidadeDoPost, string>>> {
    const v: Partial<Record<CapacidadeDoPost, string>> = {};
    for (const c of capacidades) v[c] = await deps.versao(c);
    return v;
  }

  /** Uma chamada à Graph API: o token no cabeçalho e a prova do segredo do app no endereço (nunca o token, V161). */
  private async chamar<T>(
    g: Graph,
    metodo: 'GET' | 'POST' | 'DELETE',
    caminho: string,
    capacidade: CapacidadeDoPost,
    // O corpo vai em JSON; a lista de `attached_media` do carrossel na Página (PC7) vai como lista de objetos.
    o: { params?: Record<string, string>; corpo?: Record<string, string | ReadonlyArray<Record<string, string>>>; custo?: number } = {},
  ): Promise<T | null> {
    const versao = g.versoes[capacidade];
    if (!versao) throw new Error(`post nas redes: a versão de ${capacidade} não foi lida`);
    const q = new URLSearchParams(o.params ?? {});
    if (g.deps.appSecret) q.set('appsecret_proof', createHmac('sha256', g.deps.appSecret).update(g.token).digest('hex'));
    const consulta = q.toString();
    const r = await g.deps.cliente().requisitar<T | null>({
      provider: META,
      conta: g.conta,
      url: `${g.deps.graphUrl}/${versao}/${caminho}${consulta ? `?${consulta}` : ''}`,
      metodo,
      endpoint: capacidade,
      apiVersion: versao,
      cabecalhos: { authorization: `Bearer ${g.token}` },
      ...(o.corpo ? { corpo: o.corpo } : {}),
      ...(o.custo ? { custo: o.custo } : {}),
    });
    return r.corpo;
  }

  /** O canal que não sai: a frase da recusa da Meta (ou a nossa), anotada no canal. O passageiro sobe para o trilho. */
  private async recusaDoCanal(tx: Tx, ref: ResourceRef, post: PostLido, canal: CanalDoPost, linha: string, err: unknown, deps: DependenciasDoPost): Promise<never> {
    if (err instanceof CanalNaoSaiu) {
      await this.naoSaiu(tx, ref, post, linha, err.message, deps);
      throw err;
    }
    const motivo = recusaDaRede(err, canal);
    if (!motivo) throw err;
    if (err instanceof ErroConector) {
      // O que a Meta disse fica no registro, para quem cuida do produto; a pessoa lê a frase em português.
      this.logger.warn(
        `post ${post.estado.post}: ${canal === 'google' ? 'o Google' : 'a Meta'} recusou ${NO_CANAL[canal]} (${err.tipo}, HTTP ${err.status ?? '?'}, código ${err.codigoProvider ?? '?'}): ${err.message}`,
      );
    }
    await this.naoSaiu(tx, ref, post, linha, motivo, deps);
    throw new CanalNaoSaiu(motivo);
  }

  private async publicado(
    tx: Tx,
    ref: ResourceRef,
    post: PostLido,
    canal: string,
    externo: string | null,
    permalink: string | null,
    deps: DependenciasDoPost,
    o: { semNumeros?: boolean } = {},
  ): Promise<void> {
    await tx.execute(sql`
      update liame.social_post_channel
         set status = 'publicado', external_id = ${externo}, permalink = ${permalink}, error = null, preparing_since = null,
             published_at = coalesce(published_at, now()), attempted_at = coalesce(attempted_at, now()), updated_at = now(),
             -- A primeira leitura dos números, uma hora depois de sair (A6, Z7, parte c; D-A6-51). O Story não entra na
             -- fila (D-A6-130: ele sai do ar em 24 horas): o do plano de conteúdo no Instagram é lido quando a medida do
             -- plano pede, antes de ele sumir (PC8; ERR-321). O post no Perfil no Google também não (os números dele são
             -- da Z7, fora desta entrega).
             metrics_next_at = ${post.story || o.semNumeros ? sql`null` : sql`coalesce(metrics_next_at, now() + make_interval(mins => ${PRIMEIRA_LEITURA_MIN}))`}
       where id = ${canal}`);
    await this.limparRecorte(tx, ref, post, deps);
  }

  private async naoSaiu(tx: Tx, ref: ResourceRef, post: PostLido, canal: string, motivo: string, deps: DependenciasDoPost): Promise<void> {
    await tx.execute(sql`
      update liame.social_post_channel
         set status = 'falhou', error = ${motivo.slice(0, 500)}, attempted_at = coalesce(attempted_at, now()), preparing_since = null, updated_at = now()
       where id = ${canal}`);
    await this.limparRecorte(tx, ref, post, deps);
  }

  // ---- O Instagram -------------------------------------------------------------------------------------------------

  private async noInstagram(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<void> {
    const canal = await this.canal(tx, ref, post, 'instagram', deps);
    if (canal.status === 'publicado') return;
    try {
      const g: Graph = { deps, conta: canal.external_id, token: await this.token(tx, canal.credential_secret_id, deps), versoes: await this.versoes(deps, ['instagram_publish', 'instagram_media']) };
      const ig = canal.external_id;

      // 1. A tentativa anterior pode ter publicado sem a resposta chegar: o post já está lá? Só com o contêiner de uma
      // tentativa deste post (o Liame só publica o contêiner que criou): sem ele, nada deste post está no Instagram, e o
      // post de outro dia com a mesma legenda não conta como este; com ele, sem os que outros canais já guardaram (ERR-206).
      // O Story não tem legenda nem aparece nessa lista: a situação do contêiner (o passo 2) diz se ele saiu.
      if (canal.container_id && !post.story) {
        const recentes = await this.chamar<unknown>(g, 'GET', `${ig}/media`, 'instagram_media', { params: { fields: 'id,caption,timestamp,permalink', limit: String(RECENTES) } });
        const jaSaiu = postJaPublicado(recentes, canal.body, post.criadoEm, await this.daOutroPost(tx, ref.tenantId, 'instagram', ig, canal.id));
        if (jaSaiu) return await this.publicado(tx, ref, post, canal.id, jaSaiu.id, jaSaiu.permalink, deps);
      }

      // 2. O contêiner da tentativa anterior, antes de criar outro (no carrossel, o do carrossel).
      const recusada = post.video ? VIDEO_RECUSADO('instagram') : post.itens ? FOTO_DO_CARROSSEL_RECUSADA('instagram') : FOTO_RECUSADA('instagram');
      if (canal.container_id) {
        const situacao = await this.situacao(g, canal.container_id);
        if (situacao === 'publicado') return await this.publicado(tx, ref, post, canal.id, null, null, deps);
        if (situacao === 'pronto') return await this.publicarNoInstagram(tx, ref, post, canal.id, canal.container_id, g);
        if (situacao === 'processando') throw post.video ? await this.preparoDoVideo(tx, canal.id, 'instagram') : emPreparo();
        if (situacao === 'erro') throw new CanalNaoSaiu(recusada);
        // Vencido (passou de 24 horas) ou sem situação conhecida: um contêiner novo.
      }

      // 3. O limite de posts pela API, antes de criar o contêiner (A6-11). O carrossel conta como UMA publicação.
      const limite = limiteDePosts(await this.chamar<unknown>(g, 'GET', `${ig}/content_publishing_limit`, 'instagram_media', { params: { fields: 'quota_usage,config' } }));
      if (limite && limite.usados >= limite.total) {
        throw new ErroConector('limite', META, `o Instagram chegou a ${limite.usados} de ${limite.total} posts pela API nas últimas 24 horas`, null, ESPERA_DA_COTA_MS, COTA_DE_POSTS);
      }

      // 4. O contêiner: a foto (recortada, se não cabe no Instagram) e a legenda; ou o vídeo como Reels (A6, Z10), com a
      // capa; ou o carrossel (PC7), com os contêineres das fotos criados antes. A Meta busca a imagem na hora; o vídeo,
      // ela prepara antes de deixar publicar. A mídia que a IA mexeu leva a marca de IA (PC15, parte 1), só aqui.
      const corpo = comAMarcaDeIa(
        post.story
          ? await this.storyDoInstagram(tx, ref, post, deps)
          : post.video
            ? await this.reelsDoInstagram(post.video, canal.body, deps)
            : post.itens
              ? await this.carrosselDoInstagram(tx, ref, post, canal.body, g)
              : { image_url: await this.imagemDoInstagram(tx, ref, post, deps), caption: canal.body },
        post.ia,
      );
      const conteiner = idDaResposta(await this.chamar<unknown>(g, 'POST', `${ig}/media`, 'instagram_publish', { corpo, custo: 3 }));
      if (!conteiner) throw new CanalNaoSaiu(NAO_ACEITOU('instagram'));
      // O preparo do vídeo começa a contar aqui (D-A6-69: até 5 minutos); a foto não tem esse prazo.
      await tx.execute(sql`
        update liame.social_post_channel
           set container_id = ${conteiner}, status = 'publicando', attempted_at = now(), error = null, updated_at = now(),
               preparing_since = ${post.video ? sql`now()` : sql`null`}
         where id = ${canal.id}`);
      await esperar(deps.esperaDoConteinerMs ?? PRIMEIRA_CONFERENCIA_MS);
      const situacao = await this.situacao(g, conteiner);
      if (situacao === 'pronto') return await this.publicarNoInstagram(tx, ref, post, canal.id, conteiner, g);
      if (situacao === 'publicado') return await this.publicado(tx, ref, post, canal.id, null, null, deps);
      if (situacao === 'erro') throw new CanalNaoSaiu(recusada);
      // Ainda preparando a foto ou o vídeo (ou sem situação conhecida logo depois de criar): o pedido espera um minuto.
      throw post.video ? await this.preparoDoVideo(tx, canal.id, 'instagram') : emPreparo();
    } catch (err) {
      return await this.recusaDoCanal(tx, ref, post, 'instagram', canal.id, err, deps);
    }
  }

  private async situacao(g: Graph, conteiner: string): Promise<SituacaoDoConteiner> {
    const r = await this.chamar<{ status_code?: unknown }>(g, 'GET', conteiner, 'instagram_media', { params: { fields: 'status_code' } });
    return situacaoDoConteiner(r?.status_code);
  }

  /** Publica o contêiner pronto e guarda o post publicado (o id e o endereço). */
  private async publicarNoInstagram(tx: Tx, ref: ResourceRef, post: PostLido, canal: string, conteiner: string, g: Graph): Promise<void> {
    let publicado: unknown;
    try {
      publicado = await this.chamar<unknown>(g, 'POST', `${g.conta}/media_publish`, 'instagram_publish', { corpo: { creation_id: conteiner }, custo: 3 });
    } catch (err) {
      // "A mídia ainda não está pronta" (código 9007): espera, como o contêiner que prepara a foto (base §2.2, [NC]).
      if (err instanceof ErroConector && err.tipo === 'definitivo' && err.codigoProvider === '9007') {
        throw post.video ? await this.preparoDoVideo(tx, canal, 'instagram') : emPreparo();
      }
      throw err;
    }
    const id = idDaResposta(publicado);
    let permalink: string | null = null;
    if (id) {
      // O endereço do post é só para a Agenda: se a leitura falhar, o post saiu do mesmo jeito.
      try {
        permalink = enderecoDoPost((await this.chamar<{ permalink?: unknown }>(g, 'GET', id, 'instagram_media', { params: { fields: 'permalink' } }))?.permalink);
      } catch (err) {
        if (!(err instanceof ErroConector)) throw err;
      }
    }
    await this.publicado(tx, ref, post, canal, id, permalink, g.deps);
  }

  /**
   * O endereço assinado da foto que vai ao Instagram (5 minutos, como a tela das Fotos): a própria foto, quando cabe; o
   * recorte na posição aprovada, quando não cabe (D-A6-21), gravado ao lado das fotos da marca.
   */
  private async imagemDoInstagram(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<string> {
    const foto = post.foto;
    if (!foto) throw new CanalNaoSaiu(SEM_ARQUIVO('instagram'));
    try {
      if (recorteDoInstagram(foto.largura, foto.altura) === 'nenhum') return await deps.armazem.enderecoDeLeitura(foto.chave, VALIDADE_DO_ENDERECO_S);
      const recorte = await (deps.recortar ?? recortarParaOInstagram)(await deps.armazem.ler(foto.chave), post.estado.recorte ?? 50);
      if (!recorte) return await deps.armazem.enderecoDeLeitura(foto.chave, VALIDADE_DO_ENDERECO_S);
      const chave = chaveDoRecorteDoPost(ref.tenantId, post.marca, post.estado.post);
      await deps.armazem.gravar(chave, recorte);
      // Guardar a chave não muda a versão do post: é o arquivo de passagem, não o que o post é.
      await tx.execute(sql`update liame.social_post set instagram_object_key = ${chave}, updated_at = now() where id = ${post.estado.post} and tenant_id = ${ref.tenantId}`);
      post.recorteGuardado = chave;
      return await deps.armazem.enderecoDeLeitura(chave, VALIDADE_DO_ENDERECO_S);
    } catch (err) {
      if (err instanceof FalhaDoArmazem && err.semArquivo) throw new CanalNaoSaiu(SEM_ARQUIVO('instagram'));
      throw err;
    }
  }

  /**
   * O carrossel no Instagram (PC7, parte 1; base §2.2, reconferida em 28/11/2026: `…/content-publishing` e a referência
   * de `/{ig-user-id}/media`): um contêiner para cada foto, na ordem (`image_url`, já recortada na proporção do carrossel
   * quando não está nela, e `is_carousel_item=true`, sem legenda: ela não vale nos itens), e o corpo do contêiner do
   * carrossel (`media_type=CAROUSEL`, os `children` na ordem e a legenda). A Meta busca cada imagem na hora de criar o
   * contêiner da foto; quem é conferido e publicado é o do carrossel (o da foto sozinho não se publica).
   */
  private async carrosselDoInstagram(tx: Tx, ref: ResourceRef, post: PostLido, legenda: string, g: Graph): Promise<Record<string, string>> {
    const filhos: string[] = [];
    for (const item of post.itens ?? []) {
      const imagem = await this.imagemDoItem(tx, ref, post, item, g.deps);
      const id = idDaResposta(await this.chamar<unknown>(g, 'POST', `${g.conta}/media`, 'instagram_publish', { corpo: { image_url: imagem, is_carousel_item: 'true' }, custo: 3 }));
      if (!id) throw new CanalNaoSaiu(NAO_ACEITOU('instagram'));
      filhos.push(id);
    }
    return { media_type: 'CAROUSEL', children: filhos.join(','), caption: legenda };
  }

  /**
   * O endereço assinado de uma foto do carrossel (5 minutos): a própria foto, quando já está na proporção do carrossel;
   * o recorte na posição aprovada, quando não está, gravado ao lado das fotos da marca (sai quando o canal termina).
   */
  private async imagemDoItem(tx: Tx, ref: ResourceRef, post: PostLido, item: ItemLido, deps: DependenciasDoPost): Promise<string> {
    const foto = item.foto;
    if (!foto || !post.proporcao) throw new CanalNaoSaiu(SEM_ARQUIVO_DO_CARROSSEL('instagram'));
    try {
      if (cabeNaProporcao(foto.largura, foto.altura, post.proporcao)) return await deps.armazem.enderecoDeLeitura(foto.chave, VALIDADE_DO_ENDERECO_S);
      const recorte = await recortarNaProporcao(await deps.armazem.ler(foto.chave), post.proporcao, item.recorte ?? 50);
      if (!recorte) return await deps.armazem.enderecoDeLeitura(foto.chave, VALIDADE_DO_ENDERECO_S);
      const chave = chaveDoRecorteDoItem(ref.tenantId, post.marca, post.estado.post, item.posicao);
      await deps.armazem.gravar(chave, recorte);
      // Guardar a chave não muda a versão do post: é o arquivo de passagem, não o que o post é.
      await tx.execute(sql`
        update liame.social_post_item set instagram_object_key = ${chave}, updated_at = now()
         where post_id = ${post.estado.post} and tenant_id = ${ref.tenantId} and position = ${item.posicao}`);
      item.recorteGuardado = chave;
      return await deps.armazem.enderecoDeLeitura(chave, VALIDADE_DO_ENDERECO_S);
    } catch (err) {
      if (err instanceof FalhaDoArmazem && err.semArquivo) throw new CanalNaoSaiu(SEM_ARQUIVO_DO_CARROSSEL('instagram'));
      throw err;
    }
  }

  /**
   * O contêiner do Reels (A6, Z10, parte 3a; a referência de `/{ig-user-id}/media`, conferida em 06/11/2026): o vídeo
   * como a loja gravou ou, o maior que o Instagram aceita, a cópia reduzida (parte 3b; `video_url`, o endereço assinado
   * que a Meta busca; sem a cópia pronta, o canal não sai), a legenda, no Feed e na aba Reels
   * (`share_to_feed`), e a capa presa no pedido: a imagem (`cover_url`, JPEG) ou o quadro escolhido, ou o do meio (`thumb_offset`, em
   * milissegundos).
   */
  private async reelsDoInstagram(video: VideoLido, legenda: string, deps: DependenciasDoPost): Promise<Record<string, string>> {
    if (!video.instagram) throw new CanalNaoSaiu(SEM_COPIA_DO_INSTAGRAM);
    try {
      const corpo: Record<string, string> = {
        media_type: 'REELS',
        video_url: await deps.armazem.enderecoDeLeitura(video.instagram.chave, VALIDADE_DO_VIDEO_S),
        caption: legenda,
        share_to_feed: 'true',
      };
      if ('chave' in video.capa) corpo.cover_url = await deps.armazem.enderecoDeLeitura(video.capa.chave, VALIDADE_DO_VIDEO_S);
      else corpo.thumb_offset = String(video.capa.quadroMs);
      return corpo;
    } catch (err) {
      if (err instanceof FalhaDoArmazem && err.semArquivo) throw new CanalNaoSaiu(VIDEO_SUMIU('instagram'));
      throw err;
    }
  }

  /**
   * O contêiner do Story no Instagram (A6, Z13; a referência de `/{ig-user-id}/media` com `media_type=STORIES`, lida em
   * 11/11/2026): a foto inteira (`image_url`, sem recorte: o Story mostra a foto como ela é) ou o vídeo (`video_url`),
   * sem legenda (a Meta não leva texto no Story). Fora dos limites (a foto até 8 MB; o vídeo até 60 s e 100 MB), o canal
   * não sai.
   */
  private async storyDoInstagram(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<Record<string, string>> {
    if (post.video) {
      // No Instagram, o vídeo que não cabe como está vai pela cópia reduzida (A6, Z10, parte 3b), e os limites valem para ela.
      const noInstagram = post.video.instagram;
      if (!noInstagram) throw new CanalNaoSaiu(SEM_COPIA_DO_INSTAGRAM);
      if (post.video.duracaoMs > STORY_DO_INSTAGRAM.videoMs || noInstagram.bytes > STORY_DO_INSTAGRAM.videoBytes) throw new CanalNaoSaiu(STORY_GRANDE.instagram);
      try {
        return { media_type: 'STORIES', video_url: await deps.armazem.enderecoDeLeitura(noInstagram.chave, VALIDADE_DO_VIDEO_S) };
      } catch (err) {
        if (err instanceof FalhaDoArmazem && err.semArquivo) throw new CanalNaoSaiu(VIDEO_SUMIU('instagram'));
        throw err;
      }
    }
    return { media_type: 'STORIES', image_url: await this.imagemDoStory(tx, ref, post, deps, 'instagram') };
  }

  /**
   * O endereço assinado da foto do Story (A6, Z13): a foto inteira, como ela é; com o texto na imagem (PC19; §19.8 e
   * D-PC-95), a foto com a pergunta ou a chamada desenhada nas cores da marca (`storyComTexto`, 1080×1920, fora das faixas
   * que o Instagram cobre), gravada ao lado das fotos da marca como o recorte do post (o arquivo de passagem: sai com o
   * `limparRecorte`, depois que a Meta buscou). O Instagram e a Página levam a mesma imagem; a do canal anterior é
   * reaproveitada enquanto está guardada. O texto foi medido quando o Story nasceu: se não couber agora, o canal não sai
   * (sair sem ele seria outro Story que não o aprovado).
   */
  private async imagemDoStory(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost, qual: CanalDaMeta): Promise<string> {
    const foto = post.foto;
    if (!foto) throw new CanalNaoSaiu(SEM_ARQUIVO(qual));
    const limite = qual === 'instagram' ? STORY_DO_INSTAGRAM.fotoBytes : STORY_DA_PAGINA.fotoBytes;
    const texto = post.estado.texto_na_imagem;
    try {
      if (!texto) {
        if (foto.bytes > limite) throw new CanalNaoSaiu(STORY_GRANDE[qual]);
        return await deps.armazem.enderecoDeLeitura(foto.chave, VALIDADE_DO_ENDERECO_S);
      }
      if (post.recorteGuardado) return await deps.armazem.enderecoDeLeitura(post.recorteGuardado, VALIDADE_DO_ENDERECO_S);
      const paleta = { fundo: texto.cores.fundo, faixa: texto.cores.faixa, faixaTinta: texto.cores.faixa_tinta };
      let desenhada: Buffer;
      try {
        // Com o símbolo de IA (a cópia com o chip "IA"), a faixa fica abaixo dele (ERR-325).
        desenhada = (await storyComTexto(await deps.armazem.ler(foto.chave), texto.texto, paleta, { comSimbolo: post.estado.simbolo === true })).bytes;
      } catch (err) {
        if (err instanceof TextoForaDaImagem) throw new CanalNaoSaiu(TEXTO_DO_STORY_FORA[qual]);
        throw err;
      }
      if (desenhada.length > limite) throw new CanalNaoSaiu(STORY_GRANDE[qual]);
      const chave = chaveDoRecorteDoPost(ref.tenantId, post.marca, post.estado.post);
      await deps.armazem.gravar(chave, desenhada);
      // Guardar a chave não muda a versão do post: é o arquivo de passagem, não o que o post é.
      await tx.execute(sql`update liame.social_post set instagram_object_key = ${chave}, updated_at = now() where id = ${post.estado.post} and tenant_id = ${ref.tenantId}`);
      post.recorteGuardado = chave;
      return await deps.armazem.enderecoDeLeitura(chave, VALIDADE_DO_ENDERECO_S);
    } catch (err) {
      if (err instanceof FalhaDoArmazem && err.semArquivo) throw new CanalNaoSaiu(SEM_ARQUIVO(qual));
      throw err;
    }
  }

  /**
   * A Meta ainda prepara o vídeo (D-A6-69): conta desde quando, no relógio do banco. Até 5 minutos, o pedido espera um
   * minuto (o adiamento do vídeo, que o executor não dobra nem conta); depois disso, o canal não sai nesta tentativa, com
   * a frase do "Tentar de novo". Devolve o erro para quem chama lançar.
   */
  private async preparoDoVideo(tx: Tx, canal: string, qual: CanalDaMeta): Promise<Error> {
    const r = await tx.execute<{ passou: boolean | null }>(sql`
      update liame.social_post_channel set preparing_since = coalesce(preparing_since, now()), updated_at = now()
       where id = ${canal}
      returning (now() - preparing_since) >= make_interval(secs => ${PREPARO_DO_VIDEO_MS / 1000}) as passou`);
    if (r.rows[0]?.passou) return new CanalNaoSaiu(SEM_PREPARO[qual]);
    return emPreparoDoVideo();
  }

  /** O recorte sai assim que o Instagram buscou a imagem (o post publicado, ou o canal que não sai). */
  private async limparRecorte(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<void> {
    await this.limparRecortesDoCarrossel(tx, ref, post, deps);
    const chave = post.recorteGuardado;
    if (!chave) return;
    try {
      await deps.armazem.apagar([chave]);
    } catch (err) {
      // Fica para o apagamento da marca ou da empresa (o prefixo leva o recorte junto); o post não depende dele.
      this.logger.warn(`post ${post.estado.post}: o recorte do Instagram não foi apagado (${err instanceof Error ? err.message : String(err)})`);
      return;
    }
    await tx.execute(sql`update liame.social_post set instagram_object_key = null, updated_at = now() where id = ${post.estado.post} and tenant_id = ${ref.tenantId}`);
    post.recorteGuardado = null;
  }

  /** Os recortes das fotos do carrossel (PC7, parte 1) saem como o do post: o arquivo e a chave, juntos. */
  private async limparRecortesDoCarrossel(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<void> {
    const comRecorte = (post.itens ?? []).filter((i) => i.recorteGuardado);
    if (comRecorte.length === 0) return;
    try {
      await deps.armazem.apagar(comRecorte.map((i) => i.recorteGuardado!));
    } catch (err) {
      // Fica para o apagamento da marca ou da empresa (o prefixo leva os recortes junto); o post não depende deles.
      this.logger.warn(`post ${post.estado.post}: os recortes do carrossel não foram apagados (${err instanceof Error ? err.message : String(err)})`);
      return;
    }
    await tx.execute(sql`
      update liame.social_post_item set instagram_object_key = null, updated_at = now()
       where post_id = ${post.estado.post} and tenant_id = ${ref.tenantId} and instagram_object_key is not null`);
    for (const i of comRecorte) i.recorteGuardado = null;
  }

  // ---- A Página do Facebook ----------------------------------------------------------------------------------------

  private async naPagina(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<void> {
    const canal = await this.canal(tx, ref, post, 'facebook', deps);
    if (canal.status === 'publicado') return;
    try {
      const pagina = canal.external_id;
      const versoes = await this.versoes(
        deps,
        post.story
          ? ['pages', 'pagina_publish', 'pagina_story', 'pagina_story_media', 'pagina_video_media']
          : post.video
            ? ['pages', 'pagina_reels', 'pagina_video', 'pagina_video_media']
            : post.itens
              ? ['pages', 'pagina_publish', 'pagina_feed', 'pagina_posts', 'pagina_media']
              : ['pages', 'pagina_publish', 'pagina_media'],
      );
      // O token da Página, pela lista das Páginas da autorização (com as tarefas de quem autorizou).
      const daAutorizacao: Graph = { deps, conta: pagina, token: await this.token(tx, canal.credential_secret_id, deps), versoes };
      const contas = await this.chamar<unknown>(daAutorizacao, 'GET', 'me/accounts', 'pages', { params: { fields: 'id,access_token,tasks', limit: '100' } });
      const daPagina = tokenDaPagina(contas, pagina);
      if (!daPagina) throw new CanalNaoSaiu(PAGINA_FORA);
      if (!daPagina.podePublicar) throw new CanalNaoSaiu(SEM_PERMISSAO.facebook);
      const g: Graph = { deps, conta: pagina, token: daPagina.token, versoes };
      // O Story (A6, Z13), o vídeo (A6, Z10, parte 3a) e o carrossel (PC7, parte 1) têm o caminho deles.
      if (post.story) return await this.storyNaPagina(tx, ref, post, canal, g);
      if (post.video) return await this.videoNaPagina(tx, ref, post, post.video, canal, g);
      if (post.itens) return await this.carrosselNaPagina(tx, ref, post, post.itens, canal, g);

      // 1. A tentativa anterior pode ter publicado sem a resposta chegar: a foto já está na Página? Só depois de uma
      // tentativa deste canal (a hora dela fica guardada): sem ela, nada deste post está na Página, e o post de outro dia
      // com a mesma legenda não conta como este; com ela, sem as fotos que outros canais já guardaram (ERR-206).
      if (canal.tentado) {
        let fotos: unknown = null;
        try {
          fotos = await this.chamar<unknown>(g, 'GET', `${pagina}/photos`, 'pagina_media', { params: { type: 'uploaded', fields: 'id,name,created_time,link,page_story_id', limit: String(RECENTES) } });
        } catch (err) {
          // Sem a lista (ler as fotos pede outra tarefa na Página): depois de uma tentativa sem resposta, não arrisca
          // publicar de novo; a tentativa que terminou antes de mandar a foto, publica.
          if (!(err instanceof ErroConector) || (err.tipo !== 'permissao' && err.tipo !== 'definitivo')) throw err;
          if (canal.status === 'publicando') throw new CanalNaoSaiu(SEM_CONFERIR);
        }
        const jaSaiu = fotoJaNaPagina(fotos, canal.body, post.criadoEm, await this.daOutroPost(tx, ref.tenantId, 'facebook', pagina, canal.id));
        if (jaSaiu) return await this.publicado(tx, ref, post, canal.id, jaSaiu.post ?? jaSaiu.id, jaSaiu.link, deps);
      }

      // 2. A foto inteira (a Página aceita qualquer proporção), até 4 MB, e a legenda. A tentativa fica anotada antes.
      const foto = post.foto;
      if (!foto) throw new CanalNaoSaiu(SEM_ARQUIVO('facebook'));
      if (foto.bytes > MAIOR_FOTO_DA_PAGINA_BYTES) throw new CanalNaoSaiu(FOTO_GRANDE);
      let imagem: string;
      try {
        imagem = await deps.armazem.enderecoDeLeitura(foto.chave, VALIDADE_DO_ENDERECO_S);
      } catch (err) {
        if (err instanceof FalhaDoArmazem && err.semArquivo) throw new CanalNaoSaiu(SEM_ARQUIVO('facebook'));
        throw err;
      }
      await tx.execute(sql`update liame.social_post_channel set status = 'publicando', attempted_at = now(), error = null, updated_at = now() where id = ${canal.id}`);
      const r = await this.chamar<{ id?: unknown; post_id?: unknown }>(g, 'POST', `${pagina}/photos`, 'pagina_publish', { corpo: { url: imagem, caption: canal.body }, custo: 3 });
      const foi = idDoPostDaPagina(r?.post_id) ?? idDaResposta(r);
      if (!foi) throw new CanalNaoSaiu(NAO_ACEITOU('facebook'));
      // O endereço do post é só para a Agenda: se a leitura falhar, o post saiu do mesmo jeito.
      let permalink: string | null = null;
      const postDaPagina = idDoPostDaPagina(r?.post_id);
      if (postDaPagina) {
        try {
          permalink = enderecoNaPagina((await this.chamar<{ permalink_url?: unknown }>(g, 'GET', postDaPagina, 'pagina_media', { params: { fields: 'permalink_url' } }))?.permalink_url);
        } catch (err) {
          if (!(err instanceof ErroConector)) throw err;
        }
      }
      await this.publicado(tx, ref, post, canal.id, foi, permalink, deps);
    } catch (err) {
      // A Página recusa a imagem com o código 324 ("Missing or invalid image file").
      if (err instanceof ErroConector && err.tipo === 'definitivo' && err.codigoProvider === '324') {
        const frase = post.itens ? FOTO_DO_CARROSSEL_RECUSADA('facebook') : FOTO_RECUSADA('facebook');
        return await this.recusaDoCanal(tx, ref, post, 'facebook', canal.id, new CanalNaoSaiu(frase), deps);
      }
      return await this.recusaDoCanal(tx, ref, post, 'facebook', canal.id, err, deps);
    }
  }

  // ---- O Perfil da Empresa no Google (A6, Z5) ---------------------------------------------------------------------------

  /**
   * O post na loja do Perfil no Google (base §2.2, reconferida em 07/12/2026; `post-no-perfil.ts`): a foto inteira pelo
   * endereço assinado, o texto e, com o link do post, o botão "Pedir online" (`ORDER`, D-A6-16), com o acesso do Google
   * da autorização da loja. Uma vez só, como na Página: a tentativa fica anotada antes do pedido (só o canal que ainda
   * sai, travado), e a seguinte procura o post pelo texto entre os posts da loja (desde a criação do post no Liame, sem os
   * que outros canais já guardaram, ERR-206); sem essa lista, depois de uma tentativa sem resposta, não arrisca publicar
   * de novo. O que o Google recusa pela política dele (`REJECTED`) fica como não saiu, com o motivo; o que ele aceitou
   * (`LIVE`, ou `PROCESSING` enquanto confere) fica publicado, com o endereço na busca do Google. Os números não são lidos
   * (Z7).
   */
  private async noPerfil(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<void> {
    const canal = await this.canal(tx, ref, post, 'google', deps);
    if (!AINDA_SAI.has(canal.status as SituacaoDoCanal)) return;
    try {
      const perfil = deps.perfil;
      if (!perfil) throw new CanalNaoSaiu(PERFIL_FORA_DO_AMBIENTE);
      // O plano já recusa o Story, o vídeo e o carrossel no Perfil (`formatoForaDoPerfil`): aqui, a mesma régua.
      if (post.story || post.video || post.itens) throw new CanalNaoSaiu(PERFIL_SO_COM_UMA_FOTO);
      // A função do Perfil, na conta da loja (o trilho conferiu as da conta do pedido, que pode ser a de outro canal).
      if (!(await this.perfilLigado(ref, post, canal, deps))) throw new CanalNaoSaiu(PERFIL_DESLIGADO);
      const loja = lojaNoCaminho(canal.perfil, canal.external_id);
      const token = await this.acessoDoPerfil(tx, canal.credential_secret_id, deps, perfil);

      // 1. A tentativa anterior pode ter publicado sem a resposta chegar: o post já está na loja? Só depois de uma
      // tentativa deste canal (a hora dela fica guardada): sem ela, nada deste post está no Perfil.
      if (canal.tentado) {
        let recentes: unknown = null;
        try {
          recentes = await postsRecentesDoPerfil(perfil, token, loja);
        } catch (err) {
          // Sem a lista: depois de uma tentativa sem resposta, não arrisca publicar de novo; a tentativa que terminou com
          // um motivo conhecido (a que voltou para a espera pelo "Tentar de novo"), publica.
          if (!(err instanceof ErroConector) || (err.tipo !== 'permissao' && err.tipo !== 'definitivo')) throw err;
          if (canal.status === 'publicando') throw new CanalNaoSaiu(SEM_CONFERIR_NO_PERFIL);
        }
        const jaSaiu = postJaNoPerfil(recentes, loja, canal.body, post.criadoEm, await this.daOutroPost(tx, ref.tenantId, 'google', canal.external_id, canal.id));
        if (jaSaiu) {
          if (jaSaiu.situacao === 'REJECTED') throw new CanalNaoSaiu(RECUSADO_PELO_GOOGLE);
          return await this.publicado(tx, ref, post, canal.id, jaSaiu.nome, jaSaiu.endereco, deps, { semNumeros: true });
        }
      }

      // 2. A foto inteira, pelo endereço assinado (o Google busca na hora). O que vai é a cópia do Liame que a loja aprovou.
      const foto = post.foto;
      if (!foto) throw new CanalNaoSaiu(SEM_ARQUIVO('google'));
      let imagem: string;
      try {
        imagem = await deps.armazem.enderecoDeLeitura(foto.chave, VALIDADE_DO_ENDERECO_S);
      } catch (err) {
        if (err instanceof FalhaDoArmazem && err.semArquivo) throw new CanalNaoSaiu(SEM_ARQUIVO('google'));
        throw err;
      }

      // 3. A tentativa fica anotada antes do pedido, só no canal que ainda sai (gravação condicional, com a linha travada).
      const pegou = await tx.execute<{ id: string }>(sql`
        update liame.social_post_channel set status = 'publicando', attempted_at = now(), error = null, updated_at = now()
         where id = ${canal.id} and status in ('aguardando', 'publicando')
        returning id`);
      if (!pegou.rows[0]) return;
      const botao = post.estado.canais.find((c) => c.canal === 'google')?.botao ?? null;
      const feito = await publicarNoPerfil(perfil, token, loja, corpoDoPostNoPerfil(canal.body, imagem, botao));
      if (!feito) throw new CanalNaoSaiu(NAO_ACEITOU('google'));
      if (feito.situacao === 'REJECTED') throw new CanalNaoSaiu(RECUSADO_PELO_GOOGLE);
      await this.publicado(tx, ref, post, canal.id, feito.nome, feito.endereco, deps, { semNumeros: true });
    } catch (err) {
      return await this.recusaDoCanal(tx, ref, post, 'google', canal.id, err, deps);
    }
  }

  // ---- O carrossel na Página (PC7, parte 1) ---------------------------------------------------------------------------

  /**
   * O carrossel na Página do Facebook (base §2.2, reconferida em 28/11/2026: as referências de `/{page-id}/photos` e de
   * `/{page-id}/feed`), com o token da Página de quem tem a tarefa de publicar. Cada foto inteira (a Página aceita qualquer
   * proporção), até 4 MB, enviada sem post (`published=false`; a Meta guarda a foto sem post por cerca de 24 horas), e o
   * post com o texto e as fotos na ordem (`POST /{page-id}/feed` com `message` e `attached_media`). Uma vez só: a
   * tentativa fica anotada antes do post, e a seguinte procura o post pelo texto entre os posts da Página (desde a criação
   * do post no Liame, sem os que outros canais já guardaram, ERR-206); sem essa lista, depois de uma tentativa sem
   * resposta, não arrisca publicar de novo. A foto enviada sem post numa tentativa que não chegou ao post não aparece
   * para ninguém, e a Meta a apaga sozinha.
   */
  private async carrosselNaPagina(tx: Tx, ref: ResourceRef, post: PostLido, itens: ItemLido[], canal: CanalLido, g: Graph): Promise<void> {
    const pagina = canal.external_id;
    // 1. A tentativa anterior pode ter publicado sem a resposta chegar: o post já está na Página?
    if (canal.tentado) {
      let posts: unknown = null;
      try {
        posts = await this.chamar<unknown>(g, 'GET', `${pagina}/posts`, 'pagina_posts', { params: { fields: 'id,message,created_time,permalink_url', limit: String(RECENTES) } });
      } catch (err) {
        if (!(err instanceof ErroConector) || (err.tipo !== 'permissao' && err.tipo !== 'definitivo')) throw err;
        if (canal.status === 'publicando') throw new CanalNaoSaiu(SEM_CONFERIR);
      }
      const jaSaiu = postJaNaPagina(posts, canal.body, post.criadoEm, await this.daOutroPost(tx, ref.tenantId, 'facebook', pagina, canal.id));
      if (jaSaiu) return await this.publicado(tx, ref, post, canal.id, jaSaiu.id, jaSaiu.link, g.deps);
    }

    // 2. As fotos, inteiras e sem post, na ordem. Todas conferidas antes de mandar a primeira.
    const fotos = itens.map((i) => i.foto);
    if (fotos.some((f) => !f)) throw new CanalNaoSaiu(SEM_ARQUIVO_DO_CARROSSEL('facebook'));
    if (fotos.some((f) => f!.bytes > MAIOR_FOTO_DA_PAGINA_BYTES)) throw new CanalNaoSaiu(FOTO_GRANDE_NO_CARROSSEL);
    const anexos: Array<{ media_fbid: string }> = [];
    for (const f of fotos) {
      let imagem: string;
      try {
        imagem = await g.deps.armazem.enderecoDeLeitura(f!.chave, VALIDADE_DO_ENDERECO_S);
      } catch (err) {
        if (err instanceof FalhaDoArmazem && err.semArquivo) throw new CanalNaoSaiu(SEM_ARQUIVO_DO_CARROSSEL('facebook'));
        throw err;
      }
      const id = idDaResposta(await this.chamar<unknown>(g, 'POST', `${pagina}/photos`, 'pagina_publish', { corpo: { url: imagem, published: 'false' }, custo: 3 }));
      if (!id) throw new CanalNaoSaiu(NAO_ACEITOU('facebook'));
      anexos.push({ media_fbid: id });
    }

    // 3. O post com o texto e as fotos. A tentativa fica anotada antes: a seguinte confere nos posts da Página.
    await tx.execute(sql`update liame.social_post_channel set status = 'publicando', attempted_at = now(), error = null, updated_at = now() where id = ${canal.id}`);
    const r = await this.chamar<{ id?: unknown }>(g, 'POST', `${pagina}/feed`, 'pagina_feed', { corpo: { message: canal.body, attached_media: anexos }, custo: 3 });
    const foi = idDoPostDaPagina(r?.id);
    if (!foi) throw new CanalNaoSaiu(NAO_ACEITOU('facebook'));
    // O endereço do post é só para a Agenda: se a leitura falhar, o post saiu do mesmo jeito.
    let permalink: string | null = null;
    try {
      permalink = enderecoNaPagina((await this.chamar<{ permalink_url?: unknown }>(g, 'GET', foi, 'pagina_media', { params: { fields: 'permalink_url' } }))?.permalink_url);
    } catch (err) {
      if (!(err instanceof ErroConector)) throw err;
    }
    await this.publicado(tx, ref, post, canal.id, foi, permalink, g.deps);
  }

  // ---- O Story na Página (A6, Z13; P41; D-A6-126 a D-A6-129) ----------------------------------------------------------

  /**
   * O Story da Página (o Page Stories API, lido em 11/11/2026), com o token da Página de quem tem a tarefa de publicar. A
   * foto: enviada sem post (`POST /{page-id}/photos` com `published=false`; o id dela fica no canal assim que a Meta o
   * devolve) e publicada como Story (`POST /{page-id}/photo_stories` com `photo_id`). O vídeo: `POST /{page-id}/
   * video_stories` com `upload_phase=start` (o id do vídeo fica no canal), o envio pelo `rupload` com o endereço assinado
   * em `file_url` (a Meta busca o arquivo) e `upload_phase=finish`; a Meta prepara e publica, e o Liame confere uma vez
   * por minuto, por até 5 minutos, como no Reels. Uma vez só: com a mídia de uma tentativa anterior, a seguinte procura
   * o Story dela na lista de Stories da Página antes de publicar de novo. Sem texto e sem link (D-A6-127).
   */
  private async storyNaPagina(tx: Tx, ref: ResourceRef, post: PostLido, canal: CanalLido, g: Graph): Promise<void> {
    const pagina = canal.external_id;
    // 1. A tentativa anterior: o Story com a mídia dela já saiu?
    if (canal.container_id) {
      const stories = await this.chamar<unknown>(g, 'GET', `${pagina}/stories`, 'pagina_story_media', { params: { limit: String(RECENTES) } });
      const jaSaiu = storyJaNaPagina(stories, canal.container_id);
      if (jaSaiu) return await this.publicado(tx, ref, post, canal.id, jaSaiu.post, jaSaiu.link, g.deps);
    }
    if (post.video) return await this.videoStoryNaPagina(tx, ref, post, post.video, canal, g);

    // 2. A foto: a da tentativa anterior (enviada sem post e ainda sem Story) ou uma nova, até 10 MB.
    let fotoId = canal.container_id;
    if (!fotoId) {
      const imagem = await this.imagemDoStory(tx, ref, post, g.deps, 'facebook');
      await tx.execute(sql`update liame.social_post_channel set status = 'publicando', attempted_at = now(), error = null, updated_at = now() where id = ${canal.id}`);
      fotoId = idDaResposta(await this.chamar<unknown>(g, 'POST', `${pagina}/photos`, 'pagina_publish', { corpo: { url: imagem, published: 'false' }, custo: 3 }));
      if (!fotoId) throw new CanalNaoSaiu(NAO_ACEITOU('facebook'));
      await tx.execute(sql`update liame.social_post_channel set container_id = ${fotoId}, updated_at = now() where id = ${canal.id}`);
    }
    // 3. O Story com a foto.
    const r = await this.chamar<unknown>(g, 'POST', `${pagina}/photo_stories`, 'pagina_story', { corpo: { photo_id: fotoId }, custo: 3 });
    const postDoStory = postDoStoryNaPagina(r);
    if (!postDoStory) throw new CanalNaoSaiu(NAO_ACEITOU('facebook'));
    await this.publicado(tx, ref, post, canal.id, postDoStory, null, g.deps);
  }

  /** O vídeo como Story da Página: o começo, o envio pelo `rupload`, o fim e a conferência do preparo (D-A6-69). */
  private async videoStoryNaPagina(tx: Tx, ref: ResourceRef, post: PostLido, video: VideoLido, canal: CanalLido, g: Graph): Promise<void> {
    const pagina = canal.external_id;
    if (video.duracaoMs > STORY_DA_PAGINA.videoMs) throw new CanalNaoSaiu(STORY_GRANDE.facebook);
    try {
      // A tentativa anterior: o vídeo dela ainda prepara, foi recusado, ou ficou no meio (sem saber, não manda de novo).
      if (canal.container_id) {
        const situacao = situacaoDoVideoNaPagina(await this.chamar<unknown>(g, 'GET', canal.container_id, 'pagina_video_media', { params: { fields: 'status' } }));
        if (situacao === 'publicado') return await this.publicado(tx, ref, post, canal.id, null, null, g.deps);
        if (situacao === 'processando') throw await this.preparoDoVideo(tx, canal.id, 'facebook');
        if (situacao === 'erro') throw new CanalNaoSaiu(VIDEO_RECUSADO('facebook'));
        if (situacao === 'desconhecida') throw new CanalNaoSaiu(SEM_CONFERIR);
        // Vencido: a sessão de envio passou do prazo sem publicar; uma nova.
      }
      const arquivo = await this.enderecoDoVideo(video.chave, g.deps);
      await tx.execute(sql`
        update liame.social_post_channel
           set status = 'publicando', attempted_at = now(), error = null, updated_at = now(), preparing_since = coalesce(preparing_since, now())
         where id = ${canal.id}`);
      const inicio = await this.chamar<{ upload_url?: unknown }>(g, 'POST', `${pagina}/video_stories`, 'pagina_story', { corpo: { upload_phase: 'start' }, custo: 3 });
      const videoId = idDoVideoNaPagina(inicio);
      if (!videoId) throw new CanalNaoSaiu(NAO_ACEITOU('facebook'));
      await this.guardarOVideo(tx, canal.id, videoId);
      await this.enviarAoRupload(g, enderecoDoEnvioNaPagina(inicio?.upload_url, g.deps.ruploadUrl ?? RUPLOAD_OFICIAL, videoId), arquivo, 'pagina_story');
      const fim = await this.chamar<unknown>(g, 'POST', `${pagina}/video_stories`, 'pagina_story', { corpo: { upload_phase: 'finish', video_id: videoId }, custo: 3 });
      const postDoStory = postDoStoryNaPagina(fim);
      // A Meta prepara e publica sozinha: uma conferência logo depois; ainda não saiu, o pedido espera um minuto.
      await esperar(g.deps.esperaDoConteinerMs ?? PRIMEIRA_CONFERENCIA_MS);
      const situacao = situacaoDoVideoNaPagina(await this.chamar<unknown>(g, 'GET', videoId, 'pagina_video_media', { params: { fields: 'status' } }));
      if (situacao === 'publicado') return await this.publicado(tx, ref, post, canal.id, postDoStory, null, g.deps);
      if (situacao === 'erro') throw new CanalNaoSaiu(VIDEO_RECUSADO('facebook'));
      throw await this.preparoDoVideo(tx, canal.id, 'facebook');
    } catch (err) {
      if (err instanceof ErroConector && err.tipo === 'definitivo' && CODIGOS_DO_VIDEO_RECUSADO.has(err.codigoProvider ?? '')) {
        this.logger.warn(`post ${post.estado.post}: a Página recusou o vídeo do Story (código ${err.codigoProvider}): ${err.message}`);
        throw new CanalNaoSaiu(VIDEO_RECUSADO('facebook'));
      }
      throw err;
    }
  }

  // ---- O vídeo na Página (A6, Z10, parte 3a; D-A6-69) ----------------------------------------------------------------

  /**
   * O vídeo na Página do Facebook (o "Reels Publishing" da Video API e a referência de `/{page-id}/videos`, conferidos em
   * 06/11/2026). Em pé, a partir de 540 × 960, Reels: o começo (`POST /{page-id}/video_reels` com `upload_phase=start`,
   * que devolve o id do vídeo), o envio pelo `rupload` com o endereço assinado no cabeçalho `file_url` (a Meta busca o
   * arquivo) e o fim (`upload_phase=finish`, `video_state=PUBLISHED` e a legenda em `description`). Deitado, ou menor,
   * vídeo comum: `POST /{page-id}/videos` com `file_url` e `description`. Uma vez só: o id do vídeo fica no canal assim
   * que a Meta o devolve, e a tentativa seguinte confere a situação dele (`GET /{video-id}?fields=status`) antes de mandar
   * de novo; o vídeo comum que saiu sem a resposta chegar (a tentativa anotada, sem o id) é achado entre os vídeos da
   * Página, pela legenda. A Meta publica
   * sozinha depois de preparar: o Liame confere uma vez por minuto, por até 5 minutos. O Reels conta no limite de 30 por
   * Página em 24 horas, que o Liame também conta (a Meta pede).
   */
  private async videoNaPagina(tx: Tx, ref: ResourceRef, post: PostLido, video: VideoLido, canal: CanalLido, g: Graph): Promise<void> {
    const pagina = canal.external_id;
    try {
      // 1. A tentativa anterior: o vídeo dela já saiu, ainda prepara, ou a Meta recusou?
      if (canal.container_id) {
        const situacao = situacaoDoVideoNaPagina(await this.chamar<unknown>(g, 'GET', canal.container_id, 'pagina_video_media', { params: { fields: 'status' } }));
        if (situacao === 'publicado') return await this.videoPublicadoNaPagina(tx, ref, post, canal.id, canal.container_id, g);
        if (situacao === 'processando') throw await this.preparoDoVideo(tx, canal.id, 'facebook');
        if (situacao === 'erro') throw new CanalNaoSaiu(VIDEO_RECUSADO('facebook'));
        // Sem saber o que houve com ele, mandar de novo pode publicar duas vezes.
        if (situacao === 'desconhecida') throw new CanalNaoSaiu(SEM_CONFERIR);
        // Vencido: a sessão de envio passou do prazo sem publicar; uma nova.
      }
      const como = comoSaiNaPagina(video.largura, video.altura);
      let videoId: string | null = null;
      if (como === 'video') {
        // 2. O vídeo comum de uma tentativa anterior cuja resposta não chegou (a hora dela fica guardada, também depois do
        // "Tentar de novo"; o id do vídeo, não): achado pela legenda, desde a criação do post, sem os vídeos que outros
        // canais já guardaram. Sem tentativa anterior, nada a procurar (ERR-206).
        if (canal.tentado) {
          const recentes = await this.chamar<unknown>(g, 'GET', `${pagina}/videos`, 'pagina_video_media', { params: { fields: 'id,description,created_time', limit: String(RECENTES) } });
          videoId = videoJaNaPagina(recentes, canal.body, post.criadoEm, await this.daOutroPost(tx, ref.tenantId, 'facebook', pagina, canal.id));
          if (videoId) await this.guardarOVideo(tx, canal.id, videoId);
        }
        if (!videoId) {
          // A tentativa fica anotada antes de mandar: a seguinte confere nos vídeos da Página.
          await tx.execute(sql`
            update liame.social_post_channel
               set status = 'publicando', attempted_at = now(), error = null, updated_at = now(), preparing_since = coalesce(preparing_since, now())
             where id = ${canal.id}`);
          const r = await this.chamar<unknown>(g, 'POST', `${pagina}/videos`, 'pagina_video', { corpo: { file_url: await this.enderecoDoVideo(video.chave, g.deps), description: canal.body }, custo: 3 });
          videoId = idDoVideoNaPagina(r);
          if (!videoId) throw new CanalNaoSaiu(NAO_ACEITOU('facebook'));
          await this.guardarOVideo(tx, canal.id, videoId);
        }
      } else {
        // 3. O limite do Reels: 30 por Página em 24 horas (os do Liame nesta Página; a Meta também recusa).
        const n = await this.videosNaPaginaEm24h(tx, ref.tenantId, pagina);
        if (n >= REELS_DA_PAGINA.porDia) {
          throw new ErroConector('limite', META, `a Página chegou a ${n} vídeos pelo Liame nas últimas 24 horas`, null, ESPERA_DA_COTA_MS, COTA_DE_POSTS);
        }
        const arquivo = await this.enderecoDoVideo(video.chave, g.deps);
        const inicio = await this.chamar<{ upload_url?: unknown }>(g, 'POST', `${pagina}/video_reels`, 'pagina_reels', { corpo: { upload_phase: 'start' }, custo: 3 });
        videoId = idDoVideoNaPagina(inicio);
        if (!videoId) throw new CanalNaoSaiu(NAO_ACEITOU('facebook'));
        await this.guardarOVideo(tx, canal.id, videoId);
        await this.enviarAoRupload(g, enderecoDoEnvioNaPagina(inicio?.upload_url, g.deps.ruploadUrl ?? RUPLOAD_OFICIAL, videoId), arquivo);
        await this.chamar<unknown>(g, 'POST', `${pagina}/video_reels`, 'pagina_reels', {
          corpo: { upload_phase: 'finish', video_id: videoId, video_state: 'PUBLISHED', description: canal.body },
          custo: 3,
        });
      }
      // 4. A Meta prepara e publica sozinha: uma conferência logo depois; ainda não saiu, o pedido espera um minuto.
      await esperar(g.deps.esperaDoConteinerMs ?? PRIMEIRA_CONFERENCIA_MS);
      const situacao = situacaoDoVideoNaPagina(await this.chamar<unknown>(g, 'GET', videoId, 'pagina_video_media', { params: { fields: 'status' } }));
      if (situacao === 'publicado') return await this.videoPublicadoNaPagina(tx, ref, post, canal.id, videoId, g);
      if (situacao === 'erro') throw new CanalNaoSaiu(VIDEO_RECUSADO('facebook'));
      throw await this.preparoDoVideo(tx, canal.id, 'facebook');
    } catch (err) {
      // A Página recusa o vídeo fora do que o Reels aceita (a proporção, a resolução, a duração, os quadros por segundo).
      if (err instanceof ErroConector && err.tipo === 'definitivo' && CODIGOS_DO_VIDEO_RECUSADO.has(err.codigoProvider ?? '')) {
        this.logger.warn(`post ${post.estado.post}: a Página recusou o vídeo (código ${err.codigoProvider}): ${err.message}`);
        throw new CanalNaoSaiu(VIDEO_RECUSADO('facebook'));
      }
      throw err;
    }
  }

  /** O endereço assinado do vídeo que a Meta busca (10 minutos, com folga), ou o canal que não sai sem o arquivo. */
  private async enderecoDoVideo(chave: string, deps: DependenciasDoPost): Promise<string> {
    try {
      return await deps.armazem.enderecoDeLeitura(chave, VALIDADE_DO_VIDEO_S);
    } catch (err) {
      if (err instanceof FalhaDoArmazem && err.semArquivo) throw new CanalNaoSaiu(VIDEO_SUMIU('facebook'));
      throw err;
    }
  }

  /** O id do vídeo na Página fica no canal assim que a Meta o devolve: é por ele que a tentativa seguinte confere. */
  private async guardarOVideo(tx: Tx, canal: string, videoId: string): Promise<void> {
    await tx.execute(sql`
      update liame.social_post_channel
         set container_id = ${videoId}, status = 'publicando', attempted_at = now(), error = null, updated_at = now(),
             preparing_since = coalesce(preparing_since, now())
       where id = ${canal}`);
  }

  /**
   * O arquivo vai à Meta pelo `rupload`, com o token da Página (`Authorization: OAuth`) e o endereço assinado em
   * `file_url`: ela busca o vídeo (a opção do arquivo hospedado). Sem corpo; a resposta é `{"success": true}`. A
   * capacidade é a de quem começou o envio: o Reels (A6, Z10) ou o Story (A6, Z13).
   */
  private async enviarAoRupload(g: Graph, endereco: string, arquivo: string, capacidade: 'pagina_reels' | 'pagina_story' = 'pagina_reels'): Promise<void> {
    const versao = g.versoes[capacidade];
    if (!versao) throw new Error(`post nas redes: a versão de ${capacidade} não foi lida`);
    const r = await g.deps.cliente().requisitar<{ success?: unknown } | null>({
      provider: META,
      conta: g.conta,
      url: endereco,
      metodo: 'POST',
      endpoint: capacidade,
      apiVersion: versao,
      cabecalhos: { authorization: `OAuth ${g.token}`, file_url: arquivo },
      custo: 3,
    });
    if (r.corpo?.success !== true) throw new CanalNaoSaiu(NAO_ACEITOU('facebook'));
  }

  /** Quantos vídeos o Liame publicou nesta Página nas últimas 24 horas (o limite do Reels é por Página; os do Liame contam). */
  private async videosNaPaginaEm24h(tx: Tx, tenantId: string, pagina: string): Promise<number> {
    const r = await tx.execute<{ n: number }>(sql`
      select count(*)::int as n
        from liame.social_post_channel ch
        join liame.social_post p on p.id = ch.post_id and p.tenant_id = ch.tenant_id
        join liame.connected_account a on a.id = ch.connected_account_id and a.tenant_id = ch.tenant_id
       where ch.tenant_id = ${tenantId} and ch.channel = 'facebook' and p.media = 'video' and a.external_id = ${pagina}
         and ch.published_at > now() - interval '24 hours'`);
    return r.rows[0]?.n ?? 0;
  }

  /** O vídeo saiu na Página: o id dele e o endereço (só para a Agenda: se a leitura falhar, ele saiu do mesmo jeito). */
  private async videoPublicadoNaPagina(tx: Tx, ref: ResourceRef, post: PostLido, canal: string, videoId: string, g: Graph): Promise<void> {
    let permalink: string | null = null;
    try {
      const r = await this.chamar<{ permalink_url?: unknown }>(g, 'GET', videoId, 'pagina_video_media', { params: { fields: 'permalink_url' } });
      // O endereço do vídeo pode vir sem o domínio (`/{página}/videos/{id}/`).
      const v = r?.permalink_url;
      permalink = enderecoNaPagina(typeof v === 'string' && v.startsWith('/') ? `https://www.facebook.com${v}` : v);
    } catch (err) {
      if (!(err instanceof ErroConector)) throw err;
    }
    await this.publicado(tx, ref, post, canal, videoId, permalink, g.deps);
  }

  // ---- Apagar das redes (A6, Z5d, parte 6; D-A6-57) -----------------------------------------------------------------

  /**
   * Tira o post de cada canal em que ele está no ar, cada um por conta própria (como publicar): o canal que não sai do ar
   * fica publicado, com o porquê na frase do pedido; o que é passageiro (o limite, a rede fora do ar) faz o pedido esperar
   * (a transação grava o que já saiu do ar, e a volta seguinte pula o canal já apagado). O canal que sai do ar fica
   * `apagado`, com a hora, e deixa a fila dos números.
   */
  private async apagarDasRedes(tx: Tx, ref: ResourceRef, lido: PostLido, options: ApplyOptions): Promise<ApplyResult> {
    const estado = lido.estado as unknown as ResourceState;
    // No Story (A6, Z13, parte 2; D-A6-132), só o canal do Instagram sai do ar: o da Página some sozinho em 24 horas.
    const noAr = canaisParaTirar(lido.estado);
    // Já saiu de todos (a tentativa anterior apagou): nada a fazer.
    if (noAr.length === 0) return { ok: true, state: estado, version: lido.versao };
    const motivo = recusaNaHoraDeApagar(lido.estado);
    if (motivo) return recusado(motivo);
    if (options.validateOnly) return { ok: true, state: estado, version: lido.versao };
    const deps = this.deps;
    if (!deps) return recusado(FORA_DO_AMBIENTE);

    const falhas: string[] = [];
    for (const canal of noAr) {
      try {
        if (canal.canal === 'instagram') await this.apagarDoInstagram(tx, ref, lido, deps);
        else if (canal.canal === 'facebook') await this.apagarDaPagina(tx, ref, lido, deps);
        else await this.apagarDoPerfil(tx, ref, lido, deps);
      } catch (err) {
        if (!(err instanceof CanalNaoApagou)) throw err;
        falhas.push(err.message);
      }
    }
    const depois = (await lerEstadoDoPost(tx, ref.tenantId, ref.resourceId)) ?? lido;
    if (falhas.length) {
      const sairam = depois.estado.canais.filter((c) => c.situacao === 'apagado' && noAr.some((n) => n.canal === c.canal)).map((c) => DO_CANAL[c.canal]);
      return recusado(`${sairam.length ? `O post saiu ${sairam.join(' e ')}. ` : ''}${falhas.join(' ')}`);
    }
    return { ok: true, state: depois.estado as unknown as ResourceState, version: lido.versao };
  }

  /** O canal que vai sair do ar, travado até o fim da transação; e a trava da conta (na ferramenta de apagar), se não é a do pedido. */
  private async canalParaApagar(tx: Tx, ref: ResourceRef, post: PostLido, canal: CanalDoPost, deps: DependenciasDoPost): Promise<CanalLido> {
    const linha = await this.lerCanal(tx, ref, post, canal);
    if (!linha) throw new CanalNaoApagou(SUMIU);
    const travado = await this.travaDoOutroCanal(tx, ref, post, canal, linha, 'post_apagar', deps);
    if (travado) throw new CanalNaoApagou(`Uma trava está ligada (${travado}). ${CONTINUA[canal]}`);
    return linha;
  }

  /** O canal saiu do ar: apagado, com a hora, e fora da fila dos números (os já lidos ficam). */
  private async apagado(tx: Tx, canal: string, postagem: string): Promise<void> {
    await tx.execute(sql`
      update liame.social_post_channel
         set status = 'apagado', external_id = coalesce(external_id, ${postagem}), removed_at = coalesce(removed_at, now()), metrics_next_at = null, updated_at = now()
       where id = ${canal}`);
  }

  /**
   * A recusa da Meta ao apagar, em palavras, para o canal; o passageiro (o limite, a rede fora do ar) sobe para o trilho
   * adiar. "Não existe" (o código 100 com o subcódigo 33) a Meta usa também para o objeto que o token não alcança: o Liame
   * não afirma que o post saiu, e pede para conferir na rede [NC: a referência não separa os dois casos].
   */
  private recusaAoApagar(post: PostLido, canal: CanalDoPost, err: unknown): never {
    if (err instanceof CanalNaoApagou || !(err instanceof ErroConector)) throw err;
    const motivo =
      err.tipo === 'autenticacao'
        ? SEM_ACESSO_AO_APAGAR(canal)
        : err.tipo === 'permissao'
          ? SEM_PERMISSAO_DE_APAGAR[canal]
          : err.tipo === 'definitivo'
            ? err.codigoProvider === '100' && err.subcodigo === '33'
              ? NAO_ACHOU(canal)
              : NAO_DEIXOU(canal)
            : null;
    if (!motivo) throw err;
    this.logger.warn(
      `post ${post.estado.post}: ${canal === 'google' ? 'o Google' : 'a Meta'} não deixou apagar ${NO_CANAL[canal]} (${err.tipo}, HTTP ${err.status ?? '?'}, código ${err.codigoProvider ?? '?'}): ${err.message}`,
    );
    throw new CanalNaoApagou(motivo);
  }

  /**
   * O Instagram (base §2.2, reconferida em 30/10/2026: `DELETE /<IG_MEDIA_ID>`, v26.0, com `instagram_basic` e
   * `instagram_manage_contents` pelo Facebook Login; volta `success` e `deleted_id`). O post publicado sem o id guardado
   * (o contêiner que apareceu já publicado) é achado entre os recentes, pela legenda, como na publicação.
   */
  private async apagarDoInstagram(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<void> {
    const canal = await this.canalParaApagar(tx, ref, post, 'instagram', deps);
    if (canal.status !== 'publicado') return;
    try {
      const g: Graph = { deps, conta: canal.external_id, token: await this.token(tx, canal.credential_secret_id, deps), versoes: await this.versoes(deps, ['instagram_publish', 'instagram_media']) };
      let midia = canal.postagem;
      if (!midia && post.story) throw new CanalNaoApagou(STORY_SEM_O_ID);
      if (!midia) {
        const recentes = await this.chamar<unknown>(g, 'GET', `${canal.external_id}/media`, 'instagram_media', { params: { fields: 'id,caption,timestamp,permalink', limit: String(RECENTES) } });
        // Sem os posts que outros canais já guardaram: apagar o post de outro dia com a mesma legenda não pode (ERR-206).
        midia = postJaPublicado(recentes, canal.body, post.criadoEm, await this.daOutroPost(tx, ref.tenantId, 'instagram', canal.external_id, canal.id))?.id ?? null;
        if (!midia) throw new CanalNaoApagou(SEM_O_POST('instagram'));
      }
      // Apagar usa a mesma API da publicação (a versão registrada para publicar no Instagram).
      const r = await this.chamar<{ success?: unknown }>(g, 'DELETE', midia, 'instagram_publish');
      if (r?.success !== true) throw new CanalNaoApagou(NAO_DEIXOU('instagram'));
      await this.apagado(tx, canal.id, midia);
    } catch (err) {
      this.recusaAoApagar(post, 'instagram', err);
    }
  }

  /**
   * A Página do Facebook (base §2.2, reconferida em 30/10/2026: `DELETE /{page_post_id}`, v26.0, com o token da Página;
   * volta `{"success": true}`), com o token da Página pela lista das Páginas da autorização, como na publicação.
   */
  private async apagarDaPagina(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<void> {
    const canal = await this.canalParaApagar(tx, ref, post, 'facebook', deps);
    if (canal.status !== 'publicado') return;
    try {
      const pagina = canal.external_id;
      const versoes = await this.versoes(deps, ['pages', 'pagina_publish']);
      const daAutorizacao: Graph = { deps, conta: pagina, token: await this.token(tx, canal.credential_secret_id, deps), versoes };
      const contas = await this.chamar<unknown>(daAutorizacao, 'GET', 'me/accounts', 'pages', { params: { fields: 'id,access_token,tasks', limit: '100' } });
      const daPagina = tokenDaPagina(contas, pagina);
      if (!daPagina) throw new CanalNaoApagou(PAGINA_FORA_AO_APAGAR);
      const postagem = canal.postagem;
      if (!postagem) throw new CanalNaoApagou(SEM_O_POST('facebook'));
      const r = await this.chamar<{ success?: unknown }>({ deps, conta: pagina, token: daPagina.token, versoes }, 'DELETE', postagem, 'pagina_publish');
      if (r?.success !== true) throw new CanalNaoApagou(NAO_DEIXOU('facebook'));
      await this.apagado(tx, canal.id, postagem);
    } catch (err) {
      this.recusaAoApagar(post, 'facebook', err);
    }
  }

  /**
   * O Perfil no Google (base §2.2, reconferida em 07/12/2026: `DELETE …/localPosts/{p}`, corpo vazio na volta), com o
   * acesso do Google da loja. O post que já não está lá ("Returns NOT_FOUND if the local post does not exist") conta como
   * apagado, como a resposta à avaliação que já não existe (Z2): o resultado é o mesmo, o post fora do Perfil.
   */
  private async apagarDoPerfil(tx: Tx, ref: ResourceRef, post: PostLido, deps: DependenciasDoPost): Promise<void> {
    const canal = await this.canalParaApagar(tx, ref, post, 'google', deps);
    if (canal.status !== 'publicado') return;
    try {
      const perfil = deps.perfil;
      if (!perfil) throw new CanalNaoApagou(`O post no Perfil no Google não está disponível neste ambiente. ${CONTINUA.google}`);
      if (!(await this.perfilLigado(ref, post, canal, deps))) throw new CanalNaoApagou(PERFIL_DESLIGADO_AO_APAGAR);
      // Só o post desta loja: o nome guardado tem de estar debaixo dela.
      const loja = lojaNoCaminho(canal.perfil, canal.external_id);
      const postagem = canal.postagem;
      if (!postagem || !postagem.startsWith(`${loja}/localPosts/`)) throw new CanalNaoApagou(SEM_O_POST('google'));
      const token = await this.acessoDoPerfil(tx, canal.credential_secret_id, deps, perfil);
      await apagarNoPerfil(perfil, token, postagem);
      await this.apagado(tx, canal.id, postagem);
    } catch (err) {
      this.recusaAoApagar(post, 'google', err);
    }
  }
}

const recusado = (mensagem: string): ApplyResult => ({ ok: false, reason: 'recusado', mensagem });

/** O contêiner ainda prepara a foto: o pedido espera um minuto (a Meta recomenda conferir uma vez por minuto). */
function emPreparo(): ErroConector {
  return new ErroConector('limite', META, 'o Instagram ainda prepara a foto do post', null, ESPERA_DO_CONTEINER_MS, CONTEINER_EM_PREPARO);
}

/** A Meta ainda prepara (ou publica) o vídeo: o pedido espera um minuto, sem dobrar e sem contar (A6, Z10; D-A6-69). */
function emPreparoDoVideo(): ErroConector {
  return new ErroConector('limite', META, 'a Meta ainda prepara o vídeo do post', null, ESPERA_DO_CONTEINER_MS, VIDEO_EM_PREPARO);
}

/**
 * A recusa definitiva da Meta em palavras, para o canal; nulo para o que é passageiro (limite, fora do ar, o contêiner
 * em preparo): isso sobe para o trilho adiar. O texto da Meta não vai para a pessoa (vem em inglês e é de quem programa).
 */
export function recusaDaRede(err: unknown, canal: CanalDoPost): string | null {
  if (!(err instanceof ErroConector)) return null;
  if (err.tipo === 'autenticacao') return SEM_ACESSO(canal);
  if (err.tipo === 'permissao') return SEM_PERMISSAO[canal];
  if (err.tipo !== 'definitivo') return null;
  return NAO_ACEITOU(canal);
}

/**
 * Um para cada provedor do pedido do post: o do Instagram, o da Página e o da loja do Perfil no Google (a conta do
 * primeiro canal). O do Perfil divide o provedor `google_business` com a resposta às avaliações: o registro manda o
 * recurso `post:` para ele (`ConectorDoPerfilGoogle`, em `connectors.ts`).
 */
export const postNoInstagramConnector = new PostPublicacaoConnector(PROVEDOR_DO_CANAL.instagram);
export const postNaPaginaConnector = new PostPublicacaoConnector(PROVEDOR_DO_CANAL.facebook);
export const postNoPerfilConnector = new PostPublicacaoConnector(PROVEDOR_DO_CANAL.google);
