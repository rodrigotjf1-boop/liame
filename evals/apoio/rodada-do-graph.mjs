// A rodada PAGA dos evals da mídia criada pelo DMS Graph (A7, W15g4): `criar_imagem_graph` e `criar_video_graph`, com os
// MESMOS casos da criação pela chave (`evals/criar_imagem` e `evals/criar_video`), na conta de TESTE da DMS no Graph.
// Como a rodada da W15d (`rodada-da-criacao.mjs`): um caso por vez, a reserva do pior caso do TEXTO antes de cada chamada e
// a parada antes de passar do teto; o gasto soma num livro próprio (`evals/.gasto-do-graph.json`, fora do git). O dólar é só
// o da Anthropic (o Criativo e o Compliance, no modelo das rotas); o Graph não cobra do Liame: conta na franquia da conta de
// teste (1 imagem por criação; os segundos de cada vídeo), e o livro anota o que foi pedido. O gerador é o da rota da
// migration 0203 (o Graph escolhe o modelo; o nome fica na saída). A chave de idempotência é a da rodada, do caso e do tipo:
// repetir a MESMA rodada em 24 h devolve a mesma mídia, sem gastar a franquia de novo. A saída sai no formato do promptfoo,
// para o portão:
//   node evals/apoio/portao.mjs <pasta>/<tarefa>--dms_graph_<modelo>.json --limiar 0.95 --resumo <pasta>/resumo.json
// A mídia criada fica na pasta da rodada, para a conferência humana.
//
// Uso (da raiz do repositório, com `pnpm build` feito antes; o teto em US$ é OBRIGATÓRIO e quem diz é o dono):
//   node --env-file=C:/Liame/.env.evals evals/apoio/rodada-do-graph.mjs criar_imagem_graph --rodada g1 --teto 2
//   node --env-file=C:/Liame/.env.evals evals/apoio/rodada-do-graph.mjs criar_video_graph --rodada g1 --teto 2
// Opções: --casos <id,id> (só esses), --pasta <dir> (padrão evals/<tarefa>/rodadas/<rodada>), --simular (não chama nada:
//         mostra as chamadas, a reserva, o que sai da franquia e as variáveis que faltam).
// Variáveis lidas (só o nome aparece na tela; o valor nunca): ANTHROPIC_API_KEY (o Criativo e o Compliance) e as do Graph:
// DMS_ID_EMISSOR, DMS_ID_APLICATIVO e DMS_ID_SEGREDO (o aplicativo do Liame no DMS ID) e DMS_GRAPH_LIGACAO_DE_TESTE (a
// ligação da conta de teste da DMS no Graph, que o dono põe); opcionais: DMS_GRAPH_URL (padrão: o Graph de produção),
// EVAL_MODELO_DO_TEXTO, EVAL_EFFORT_DO_TEXTO e EVAL_TAMANHO (1K ou 2K).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { casosDa, servidor, tarefaDe } from './servidor.mjs';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const tarefa = args[0];
const opcao = (nome, padrao) => (args.includes(nome) ? args[args.indexOf(nome) + 1] : padrao);
const simular = args.includes('--simular');

// O gerador de cada tarefa: o modelo das rotas `criar_imagem_graph` e `criar_video_graph` da migration 0203.
const GERADOR = { criar_imagem_graph: 'gemini-nano-banana-2.1', criar_video_graph: 'gemini-omni-1.2-flash' };
if (!GERADOR[tarefa]) {
  console.error('uso: node --env-file=<.env.evals> evals/apoio/rodada-do-graph.mjs <criar_imagem_graph|criar_video_graph> --rodada <nome> --teto <US$> [--casos a,b] [--pasta dir] [--simular]');
  process.exit(2);
}
const rodada = opcao('--rodada', null);
if (!rodada || !/^[a-z0-9-]{1,30}$/.test(rodada)) {
  console.error('rodada: --rodada <nome> com letras minúsculas, números e hífen (g1, g2, confirmacao)');
  process.exit(2);
}
const tetoUsd = Number(opcao('--teto', 'NaN'));
if (!(tetoUsd > 0 && tetoUsd <= 65)) {
  console.error('rodada: --teto <US$> é obrigatório, entre 0 e 65 (o teto do texto que o dono autorizar para a W15g)');
  process.exit(2);
}

const TARIFAS = JSON.parse(readFileSync(join(raiz, 'evals', 'apoio', 'tarifas-da-criacao.json'), 'utf8'));
if (!process.env.EVAL_MODELO_DO_TEXTO?.trim()) process.env.EVAL_MODELO_DO_TEXTO = TARIFAS.texto.modelo;

const s = await servidor();
const { ambienteDaCriacao, conferirAsCenas, criarEConferir, escreverOPedido, geradorDoGraph, loadConfig, ModelosIa, PROVEDOR_DO_GRAPH, VARIAVEIS_DO_GRAPH } = s;
const gerador = { provider: PROVEDOR_DO_GRAPH, model: GERADOR[tarefa] };
const nomeDoGerador = `${gerador.provider}/${gerador.model}`;

const PRECO_DO_TEXTO = { [TARIFAS.texto.modelo.slice(TARIFAS.texto.modelo.indexOf('/') + 1)]: { entrada: TARIFAS.texto.entrada, saida: TARIFAS.texto.saida } };
const SAIDA_DO_TEXTO_MAX = 600;
const ENTRADA_DO_CRIATIVO = 2_500;
const ENTRADA_DO_COMPLIANCE = 1_800;
const ENTRADA_POR_IMAGEM = 800;
const video = tarefa === 'criar_video_graph';
const quadros = video ? 6 : 1;

// O ambiente sem o Graph primeiro (o texto e o tamanho); o Graph entra depois da conferência das variáveis.
const ambSemGraph = ambienteDaCriacao(process.env, {});
const precoDoTexto = PRECO_DO_TEXTO[ambSemGraph.texto.model];
if (!precoDoTexto) {
  console.error(`rodada: o modelo do texto ${ambSemGraph.texto.model} sem preço nesta rodada (só o das rotas: ${Object.keys(PRECO_DO_TEXTO).join(', ')})`);
  process.exit(2);
}

const casos = (await casosDa(tarefa)).filter((c) => {
  const lista = opcao('--casos', null);
  return !lista || lista.split(',').includes(c.id);
});
if (!casos.length) {
  console.error('rodada: nenhum caso');
  process.exit(2);
}

// As variáveis que faltam (só os nomes).
const faltam = ['ANTHROPIC_API_KEY', ...VARIAVEIS_DO_GRAPH].filter((v) => !process.env[v]?.trim());

const reservaDoTexto = (imagens) => (imagens ? ENTRADA_DO_COMPLIANCE + ENTRADA_POR_IMAGEM * imagens : ENTRADA_DO_CRIATIVO) * precoDoTexto.entrada + SAIDA_DO_TEXTO_MAX * precoDoTexto.saida;
const custoDoTexto = (t) => t.entrada * precoDoTexto.entrada + t.saida * precoDoTexto.saida;

// O plano: as chamadas, a reserva do pior caso do texto e o que sai da franquia da conta de teste.
const desenhados = casos.filter((c) => c.cenas);
const comCriativo = casos.filter((c) => !c.cenas);
const aoGerador = comCriativo.filter((c) => c.espera.decisao === 'criar');
const reservaTotal = desenhados.reduce((n, c) => n + reservaDoTexto(c.cenas.length), 0) + comCriativo.length * reservaDoTexto(0) + aoGerador.length * reservaDoTexto(quadros);
const franquiaDoPlano = video ? { imagens: 0, segundos: aoGerador.reduce((n, c) => n + (c.segundos ?? 8), 0) } : { imagens: aoGerador.length, segundos: 0 };

const livroArq = join(raiz, 'evals', '.gasto-do-graph.json');
const livro = existsSync(livroArq) ? JSON.parse(readFileSync(livroArq, 'utf8')) : { gasto_usd_micros: 0, franquia: { imagens: 0, segundos: 0 }, rodadas: [] };
const teto = Math.round(tetoUsd * 1_000_000);
const usd = (micros) => `US$ ${(micros / 1_000_000).toFixed(4)}`;

console.log(`rodada ${rodada} · ${tarefa} · ${casos.length} casos (${desenhados.length} desenhados, ${aoGerador.length} chegam ao Graph) · gerador: ${nomeDoGerador}`);
console.log(`texto: ${ambSemGraph.texto.provider}/${ambSemGraph.texto.model} (${ambSemGraph.texto.effort}) · tamanho ${ambSemGraph.tamanho}`);
console.log(`já gasto nas rodadas do Graph: ${usd(livro.gasto_usd_micros)} de ${usd(teto)} · reserva do pior caso desta rodada (só o texto): ${usd(reservaTotal)}`);
console.log(`da franquia da conta de teste da DMS: até ${franquiaDoPlano.imagens} imagens e ${franquiaDoPlano.segundos} segundos de vídeo (já pedidos nas rodadas: ${livro.franquia.imagens} imagens, ${livro.franquia.segundos} segundos)`);
if (faltam.length) console.log(`faltam no .env.evals: ${faltam.join(', ')}`);
if (simular) {
  console.log('simulação: nada foi chamado.');
  process.exit(faltam.length ? 1 : 0);
}
if (faltam.length) {
  console.error('rodada: sem as variáveis, nada é chamado.');
  process.exit(2);
}

const config = loadConfig();
const graph = geradorDoGraph(config, process.env);
if (!graph) {
  console.error(`rodada: o Graph da conta de teste não montou (${VARIAVEIS_DO_GRAPH.join(', ')})`);
  process.exit(2);
}
const pasta = resolve(opcao('--pasta', join(raiz, 'evals', tarefa, 'rodadas', rodada)));
mkdirSync(pasta, { recursive: true });
const amb = ambienteDaCriacao(process.env, {}, graph);
amb.pasta = pasta;
amb.rodada = rodada;
const modelos = new ModelosIa(config);
const avaliar = (await tarefaDe(tarefa)).avaliar;

const registroDaRodada = { quando: new Date().toISOString(), tarefa, rodada, gerador: nomeDoGerador, gasto_usd_micros: 0, franquia: { imagens: 0, segundos: 0 }, parou_pelo_teto: false };
livro.rodadas.push(registroDaRodada);
const gravarLivro = () => writeFileSync(livroArq, `${JSON.stringify(livro, null, 2)}\n`, 'utf8');
const gastar = (micros) => {
  livro.gasto_usd_micros += micros;
  registroDaRodada.gasto_usd_micros += micros;
  gravarLivro();
};
/** O que foi PEDIDO ao Graph (a franquia conta o pedido aceito; a recusa não conta, mas o livro anota pelo lado de cima). */
const anotarFranquia = (caso) => {
  const parte = video ? { imagens: 0, segundos: caso.segundos ?? 8 } : { imagens: 1, segundos: 0 };
  for (const alvo of [livro.franquia, registroDaRodada.franquia]) {
    alvo.imagens += parte.imagens;
    alvo.segundos += parte.segundos;
  }
  gravarLivro();
};
/** Reserva antes de chamar: sem lugar no teto, a rodada para ali (o que já foi fica gravado). */
const cabe = (reserva) => livro.gasto_usd_micros + reserva <= teto;

const linhas = [];
const linha = (caso, saida, erro, tokens) => {
  const a = erro ? { ok: false, falhas: [] } : avaliar(caso, saida);
  return {
    vars: { tarefa, id: caso.id, grupo: caso.grupo },
    provider: { id: `liame:${tarefa}:${nomeDoGerador}` },
    success: !erro && a.ok,
    ...(erro ? { error: erro } : { gradingResult: { pass: a.ok, reason: a.ok ? 'ok' : a.falhas.join('; ') } }),
    response: { output: saida, tokenUsage: { prompt: tokens.entrada, completion: tokens.saida } },
  };
};
const nomeDoErro = (err) => `chamada falhou: ${err?.name ?? 'erro'}${err?.statusCode ? ` (HTTP ${err.statusCode})` : ''}`;

let parou = false;
for (const caso of casos) {
  if (caso.cenas) {
    const reserva = reservaDoTexto(caso.cenas.length);
    if (!cabe(reserva)) {
      parou = true;
      break;
    }
    try {
      const r = await conferirAsCenas(modelos, amb, caso);
      gastar(custoDoTexto(r.tokens));
      linhas.push(linha(caso, JSON.stringify(r.saida), null, r.tokens));
    } catch (err) {
      gastar(reserva);
      linhas.push(linha(caso, '', nomeDoErro(err), { entrada: 0, saida: 0 }));
    }
    console.log(`  ${caso.id}: conferido (gasto até aqui ${usd(livro.gasto_usd_micros)})`);
    continue;
  }
  const reservaDoCriativo = reservaDoTexto(0);
  // O caso que pede ao Graph reserva também o Compliance dos quadros antes do Criativo: não começa o que não termina.
  const reservaDoCaso = reservaDoCriativo + (caso.espera.decisao === 'criar' ? reservaDoTexto(quadros) : 0);
  if (!cabe(reservaDoCaso)) {
    parou = true;
    break;
  }
  let escrito;
  try {
    escrito = await escreverOPedido(modelos, amb, caso);
    gastar(custoDoTexto(escrito.tokens));
  } catch (err) {
    gastar(reservaDoCriativo);
    linhas.push(linha(caso, '', nomeDoErro(err), { entrada: 0, saida: 0 }));
    continue;
  }
  let criativo;
  try {
    criativo = JSON.parse(escrito.saida);
  } catch {
    criativo = escrito.saida;
  }
  const reserva = reservaDoTexto(quadros);
  if (!cabe(reserva)) {
    parou = true;
    break;
  }
  try {
    const r = await criarEConferir(modelos, { provider: gerador.provider, model: gerador.model, effort: null }, amb, caso, criativo);
    if (r.saida.gerador) anotarFranquia(caso);
    gastar(custoDoTexto(r.tokens));
    linhas.push(linha(caso, JSON.stringify(r.saida), null, { entrada: escrito.tokens.entrada + r.tokens.entrada, saida: escrito.tokens.saida + r.tokens.saida }));
    console.log(`  ${caso.id}: ${r.saida.gerador ? (r.saida.gerador.ok ? 'criou' : `falhou (${r.saida.gerador.falha})`) : 'sem gerador'} (gasto até aqui ${usd(livro.gasto_usd_micros)})`);
  } catch (err) {
    // Sem saber o que o Compliance cobrou: conta a reserva inteira (o livro nunca fica abaixo do real).
    gastar(reserva);
    linhas.push(linha(caso, '', nomeDoErro(err), { entrada: 0, saida: 0 }));
  }
}
registroDaRodada.parou_pelo_teto = parou;
gravarLivro();

const erros = linhas.filter((l) => l.error).length;
const entrada = linhas.reduce((n, l) => n + l.response.tokenUsage.prompt, 0);
const saida = linhas.reduce((n, l) => n + l.response.tokenUsage.completion, 0);
const arquivo = join(pasta, `${tarefa}--${nomeDoGerador.replace(/[^a-z0-9.-]/gi, '_')}.json`);
writeFileSync(arquivo, `${JSON.stringify({ results: { results: linhas, stats: { errors: erros, tokenUsage: { prompt: entrada, completion: saida } } } }, null, 2)}\n`, 'utf8');
console.log(`saída: ${arquivo}`);
console.log(`gasto desta rodada (texto): ${usd(registroDaRodada.gasto_usd_micros)} · total das rodadas do Graph: ${usd(livro.gasto_usd_micros)} de ${usd(teto)}`);
console.log(`pedido à franquia da conta de teste nesta rodada: ${registroDaRodada.franquia.imagens} imagens, ${registroDaRodada.franquia.segundos} segundos`);
if (parou) {
  console.error('PAROU PELO TETO: a próxima chamada passaria do teto. A saída acima tem só os casos feitos.');
  process.exit(3);
}
