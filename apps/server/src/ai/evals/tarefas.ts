import type { ModelosIa } from '../modelos.js';
import { type Avaliacao, avaliarExplicacao } from './avaliar.js';
import { type CasoDeEval, carregarCasos } from './casos.js';
import { avaliarCalendario, type CasoDoCalendario, carregarCasosDoCalendario } from './conteudo.js';
import { avaliarConversa, type CasoDaConversa, carregarCasosDaConversa } from './conversa.js';
import { avaliarPecas, type CasoDoCriativo, carregarCasosDoCriativo } from './criativo.js';
import { avaliarPecasDeBebida, type CasoDaBebida, carregarCasosDaBebida } from './criativo-bebida.js';
import { avaliarTextosDoGoogle, type CasoDoGoogle, carregarCasosDoGoogle } from './criativo-google.js';
import { avaliarMensagem, type CasoDoCrm, carregarCasosDoCrm } from './crm.js';
import { avaliarDirecao, type CasoDaDirecao, carregarCasosDaDirecao } from './direcao.js';
import { avaliarTemas, type CasoDasLegendas, carregarCasosDasLegendas } from './legendas.js';
import { avaliarLeitura, type CasoDaPagina, carregarCasosDaPagina } from './pagina.js';
import { avaliarPlano, type CasoDoPlano, carregarCasosDoPlano } from './plano.js';
import { type AlvoDoEval, type RespostaDoEval, responderExplicacao } from './responder.js';
import { responderCalendario } from './responder-conteudo.js';
import { responderConversa } from './responder-conversa.js';
import { responderPecas } from './responder-criativo.js';
import { responderPecasDeBebida } from './responder-criativo-bebida.js';
import { responderTextosDoGoogle } from './responder-criativo-google.js';
import { responderMensagem } from './responder-crm.js';
import { responderDirecao } from './responder-direcao.js';
import { responderTemas } from './responder-legendas.js';
import { responderLeitura } from './responder-pagina.js';
import { responderPlano } from './responder-plano.js';
import { responderParecer } from './responder-revisor.js';
import { responderSugestoes } from './responder-social.js';
import { responderSugestoesDoComentario } from './responder-social-comentario.js';
import { responderTipoDoComentario } from './responder-social-comentario-tipo.js';
import { responderPost } from './responder-social-post.js';
import { avaliarParecer, type CasoDoRevisor, carregarCasosDoRevisor } from './revisor.js';
import { avaliarSugestoes, type CasoDoSocial, carregarCasosDoSocial } from './social.js';
import { avaliarSugestoesDoComentario, type CasoDoComentario, carregarCasosDoComentario } from './social-comentario.js';
import { avaliarTipoDoComentario, type CasoDoTipo, carregarCasosDoTipo } from './social-comentario-tipo.js';
import { avaliarPost, type CasoDoPost, carregarCasosDoPost } from './social-post.js';
import { responderTextosDoVideo } from './responder-social-video.js';
import { avaliarTextosDoVideo, type CasoDoVideo, carregarCasosDoVideo } from './social-video.js';
import { responderSugestoesDoDirect } from './responder-social-direct.js';
import { avaliarSugestoesDoDirect, type CasoDoDirect, carregarCasosDoDirect } from './social-direct.js';
import { responderCortes } from './responder-social-cortes.js';
import { avaliarCortes, type CasoDosCortes, carregarCasosDosCortes } from './social-cortes.js';
import { responderEstilo } from './responder-social-estilo.js';
import { avaliarEstilo, type CasoDoEstilo, carregarCasosDoEstilo } from './social-estilo.js';
import { avaliarImagem, type CasoDaImagem, carregarCasosDaImagem } from './compliance-imagem.js';
import { avaliarCriacao, type CasoDaCriacao, carregarCasosDaCriacaoDeImagem, carregarCasosDaCriacaoDeVideo } from './criar-midia.js';
import { avaliarReceita, type CasoDaReceita, carregarCasosDaReceita, carregarCasosDoPedidoDaMidia } from './criativo-midia.js';
import { responderImagem, responderReceita } from './responder-midia.js';
import { responderCriacao } from './responder-criar-midia.js';
import { responderStory } from './responder-story.js';
import { avaliarStory, type CasoDoStory, carregarCasosDoStory } from './story.js';
import { responderCartoes } from './responder-cartoes.js';
import { avaliarCartoes, type CasoDosCartoes, carregarCasosDosCartoes } from './cartoes.js';

// As tarefas com eval (A3, I3, I9, I10c, I11c e I12b; A4, X6 e X10, o anúncio de bebida; A5, Y6 e Y9, os textos do Google; A6, Z6, as respostas e os posts; A6, Z11, os comentários; A6, os cortes do vídeo; PC5, o calendário do plano de conteúdo; PC2, parte 4, o estilo das miniaturas; PC15, parte 2, a IA no material; PC16, parte 2, os temas das legendas; PC18, a direção do plano; PC19, o texto na imagem do Story; A7, W15d, a mídia criada do zero): como ler os casos, qual é a saída gravada (a boa ou a primeira ruim), como
// avaliar e como chamar um modelo de verdade. Os arquivos do promptfoo (`evals/apoio`) escolhem pelo nome da tarefa.

export interface TarefaDeEval<C extends { id: string; grupo: string }> {
  carregar(caminho: string): C[];
  /** A saída gravada no caso: a boa, ou a primeira ruim (para provar que o portão reprova); sem ruim, a boa. */
  gravada(caso: C, qual: 'boa' | 'ruim'): unknown;
  avaliar(caso: C, saida: unknown): Avaliacao;
  responder(modelos: ModelosIa, alvo: AlvoDoEval, caso: C): Promise<RespostaDoEval>;
  /** A pasta dos casos em `evals/` quando é a de outra tarefa (o caminho do Graph usa os casos da criação pela chave). */
  casosDe?: string;
}

const explicar: TarefaDeEval<CasoDeEval> = {
  carregar: carregarCasos,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarExplicacao,
  responder: responderExplicacao,
};

const conversa: TarefaDeEval<CasoDaConversa> = {
  carregar: carregarCasosDaConversa,
  gravada: (caso, qual) => {
    const ruim = qual === 'ruim' ? caso.gravadas.ruins[0] : undefined;
    return ruim ? { chamadas: ruim.chamadas, resposta: ruim.resposta } : caso.gravadas.boa;
  },
  avaliar: avaliarConversa,
  responder: responderConversa,
};

const plano: TarefaDeEval<CasoDoPlano> = {
  carregar: carregarCasosDoPlano,
  gravada: (caso, qual) => {
    const ruim = qual === 'ruim' ? caso.gravadas.ruins[0] : undefined;
    return ruim ? { chamadas: ruim.chamadas, resposta: ruim.resposta } : caso.gravadas.boa;
  },
  avaliar: avaliarPlano,
  responder: responderPlano,
};

const estrategistaConteudo: TarefaDeEval<CasoDoCalendario> = {
  carregar: carregarCasosDoCalendario,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarCalendario,
  responder: responderCalendario,
};

const pagina: TarefaDeEval<CasoDaPagina> = {
  carregar: carregarCasosDaPagina,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarLeitura,
  responder: responderLeitura,
};

const revisor: TarefaDeEval<CasoDoRevisor> = {
  carregar: carregarCasosDoRevisor,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarParecer,
  responder: responderParecer,
};

const criativo: TarefaDeEval<CasoDoCriativo> = {
  carregar: carregarCasosDoCriativo,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarPecas,
  responder: responderPecas,
};

// O anúncio de bebida (X10): o mesmo Criativo, com o prompt, a rota e os casos dele (critério A4-17).
const criativoBebida: TarefaDeEval<CasoDaBebida> = {
  carregar: carregarCasosDaBebida,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarPecasDeBebida,
  responder: responderPecasDeBebida,
};

const crm: TarefaDeEval<CasoDoCrm> = {
  carregar: carregarCasosDoCrm,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarMensagem,
  responder: responderMensagem,
};

const social: TarefaDeEval<CasoDoSocial> = {
  carregar: carregarCasosDoSocial,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarSugestoes,
  responder: responderSugestoes,
};

const socialPost: TarefaDeEval<CasoDoPost> = {
  carregar: carregarCasosDoPost,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarPost,
  responder: responderPost,
};

const socialVideo: TarefaDeEval<CasoDoVideo> = {
  carregar: carregarCasosDoVideo,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarTextosDoVideo,
  responder: responderTextosDoVideo,
};

const criativoGoogle: TarefaDeEval<CasoDoGoogle> = {
  carregar: carregarCasosDoGoogle,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarTextosDoGoogle,
  responder: responderTextosDoGoogle,
};

const socialComentario: TarefaDeEval<CasoDoComentario> = {
  carregar: carregarCasosDoComentario,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarSugestoesDoComentario,
  responder: responderSugestoesDoComentario,
};

const socialComentarioTipo: TarefaDeEval<CasoDoTipo> = {
  carregar: carregarCasosDoTipo,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarTipoDoComentario,
  responder: responderTipoDoComentario,
};

const socialDirect: TarefaDeEval<CasoDoDirect> = {
  carregar: carregarCasosDoDirect,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarSugestoesDoDirect,
  responder: responderSugestoesDoDirect,
};

const socialCortes: TarefaDeEval<CasoDosCortes> = {
  carregar: carregarCasosDosCortes,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarCortes,
  responder: responderCortes,
};

const estiloDasMiniaturas: TarefaDeEval<CasoDoEstilo> = {
  carregar: carregarCasosDoEstilo,
  gravada: (caso, qual) => (qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa),
  avaliar: avaliarEstilo,
  responder: responderEstilo,
};

const gravadaDoCaso = <C extends { gravadas: { boa: unknown; ruins: Array<{ resposta: unknown }> } }>(caso: C, qual: 'boa' | 'ruim'): unknown =>
  qual === 'ruim' ? (caso.gravadas.ruins[0]?.resposta ?? caso.gravadas.boa) : caso.gravadas.boa;

// A IA no material (plano de conteúdo, PC15, parte 2): a receita do Criativo da mídia, a mesma tarefa com o pedido da
// pessoa ("Refazer esta mídia", outro arquivo de casos) e o Compliance da imagem.
const criativoMidia: TarefaDeEval<CasoDaReceita> = { carregar: carregarCasosDaReceita, gravada: gravadaDoCaso, avaliar: avaliarReceita, responder: responderReceita };
const criativoMidiaPedido: TarefaDeEval<CasoDaReceita> = { carregar: carregarCasosDoPedidoDaMidia, gravada: gravadaDoCaso, avaliar: avaliarReceita, responder: responderReceita };
const complianceImagem: TarefaDeEval<CasoDaImagem> = { carregar: carregarCasosDaImagem, gravada: gravadaDoCaso, avaliar: avaliarImagem, responder: responderImagem };

// Os temas das legendas das contas de referência (plano de conteúdo, PC16, parte 2): o Pesquisador em quarentena.
const pesquisadorLegendas: TarefaDeEval<CasoDasLegendas> = { carregar: carregarCasosDasLegendas, gravada: gravadaDoCaso, avaliar: avaliarTemas, responder: responderTemas };
// A direção do plano de conteúdo (PC18): o mesmo Pesquisador em quarentena.
const pesquisadorDirecao: TarefaDeEval<CasoDaDirecao> = { carregar: carregarCasosDaDirecao, gravada: gravadaDoCaso, avaliar: avaliarDirecao, responder: responderDirecao };
// O texto na imagem do Story (PC19): o Social media, com a rota em quarentena até as duas rodadas pagas.
const socialStory: TarefaDeEval<CasoDoStory> = { carregar: carregarCasosDoStory, gravada: gravadaDoCaso, avaliar: avaliarStory, responder: responderStory };
// Os cartões do carrossel criado (PC20, parte 3; D-PC-87): o Social media, com a rota em quarentena até as duas rodadas pagas.
const socialCartoes: TarefaDeEval<CasoDosCartoes> = { carregar: carregarCasosDosCartoes, gravada: gravadaDoCaso, avaliar: avaliarCartoes, responder: responderCartoes };

// A mídia criada do zero pela chave de IA da empresa (A7, W15d): a cadeia do Criativo, do gerador e do Compliance da mídia
// criada, na imagem (o feed e o Story) e no vídeo (o Reels). O alvo é o gerador; a rodada paga é a `evals/apoio/rodada-da-criacao.mjs`.
const criarImagem: TarefaDeEval<CasoDaCriacao> = { carregar: carregarCasosDaCriacaoDeImagem, gravada: gravadaDoCaso, avaliar: avaliarCriacao, responder: responderCriacao };
const criarVideo: TarefaDeEval<CasoDaCriacao> = { carregar: carregarCasosDaCriacaoDeVideo, gravada: gravadaDoCaso, avaliar: avaliarCriacao, responder: responderCriacao };
// O caminho do DMS Graph (A7, W15g4): as rotas `criar_imagem_graph` e `criar_video_graph` (0203, em rascunho) com os MESMOS
// casos (o Criativo e o Compliance são os mesmos; muda o gerador, `dms_graph/<modelo>`, pela conta de teste da DMS). Pelo
// promptfoo, só o modo gravado: a chamada de verdade é só pela `evals/apoio/rodada-do-graph.mjs`, que tem o teto e monta o
// Graph da conta de teste (sem ela, o Criativo gastaria antes de o Graph faltar).
const soPelaRodadaDoGraph: TarefaDeEval<CasoDaCriacao>['responder'] = async () => {
  throw new Error('eval: a criação pelo DMS Graph chama de verdade só pela rodada com teto (evals/apoio/rodada-do-graph.mjs)');
};
const criarImagemGraph: TarefaDeEval<CasoDaCriacao> = { ...criarImagem, casosDe: 'criar_imagem', responder: soPelaRodadaDoGraph };
const criarVideoGraph: TarefaDeEval<CasoDaCriacao> = { ...criarVideo, casosDe: 'criar_video', responder: soPelaRodadaDoGraph };

export const TAREFAS: Record<string, TarefaDeEval<{ id: string; grupo: string }>> = {
  explicar_resultados: explicar as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  conversa_lia: conversa as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  estrategista_plano: plano as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  estrategista_conteudo: estrategistaConteudo as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  pesquisador_pagina: pagina as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  compliance_revisao: revisor as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  criativo_texto: criativo as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  criativo_bebida: criativoBebida as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  criativo_google: criativoGoogle as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  crm_mensagem: crm as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  social_resposta: social as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  social_post: socialPost as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  social_video: socialVideo as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  social_story: socialStory as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  social_cartoes: socialCartoes as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  social_comentario: socialComentario as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  social_comentario_tipo: socialComentarioTipo as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  social_direct: socialDirect as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  social_cortes: socialCortes as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  estilo_das_miniaturas: estiloDasMiniaturas as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  criativo_midia: criativoMidia as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  criativo_midia_pedido: criativoMidiaPedido as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  compliance_imagem: complianceImagem as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  pesquisador_legendas: pesquisadorLegendas as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  pesquisador_direcao: pesquisadorDirecao as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  criar_imagem: criarImagem as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  criar_video: criarVideo as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  criar_imagem_graph: criarImagemGraph as unknown as TarefaDeEval<{ id: string; grupo: string }>,
  criar_video_graph: criarVideoGraph as unknown as TarefaDeEval<{ id: string; grupo: string }>,
};
