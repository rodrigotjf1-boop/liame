// A rodada PAGA dos evals da mídia criada do zero (A7, W15d): `criar_imagem` e `criar_video`, com o teto de gasto do dono.
// Não passa pelo promptfoo (como as rodadas pagas da PC16): um caso por vez, com a reserva do pior caso ANTES de cada
// chamada e a parada antes de passar do teto; o gasto de todas as rodadas soma num livro (`evals/.gasto-da-criacao.json`,
// fora do git), então o teto vale para a W15d inteira, não para uma rodada. O Criativo e o Compliance rodam no modelo das
// rotas (`criativo_criar` e `compliance_criada`, o Sonnet 5.5 com esforço baixo); o alvo é o GERADOR. O Criativo de cada caso
// é chamado uma vez e o pedido dele vai a todos os geradores da rodada (a comparação é do gerador, com o mesmo pedido); as
// cenas desenhadas vão ao Compliance uma vez. A saída de cada gerador sai no formato do promptfoo, para o portão:
//   node evals/apoio/portao.mjs <pasta>/<tarefa>--<gerador>.json --limiar 0.95 --resumo <pasta>/resumo--<gerador>.json
// A mídia criada fica na pasta da rodada, para a conferência humana (ninguém aprova gerador sem olhar as imagens).
//
// Uso (da raiz do repositório, com `pnpm build` feito antes):
//   node --env-file=C:/Liame/.env.evals evals/apoio/rodada-da-criacao.mjs criar_imagem --rodada r1 \
//        --geradores google/gemini-nano-banana-3,openai/gpt-image-2.6-sunburst
//   node --env-file=C:/Liame/.env.evals evals/apoio/rodada-da-criacao.mjs criar_video --rodada r1 --geradores google/gemini-omni-1.2-flash
// Opções: --teto <US$> (padrão 65), --casos <id,id> (só esses), --pasta <dir> (padrão evals/<tarefa>/rodadas/<rodada>),
//         --esforco <low|medium|high> (o raciocínio do gerador de imagem; padrão medium, o da rota), --simular (não chama nada:
//         mostra as chamadas, a reserva e as variáveis que faltam).
// Variáveis lidas (só o nome aparece na tela; o valor nunca): ANTHROPIC_API_KEY (o Criativo e o Compliance), GEMINI_API_KEY (o
// Google) e OPENAI_API_KEY (a OpenAI); opcionais: EVAL_MODELO_DO_TEXTO (padrão: o das rotas, em tarifas-da-criacao.json),
// EVAL_EFFORT_DO_TEXTO e EVAL_TAMANHO (1K ou 2K). As tarifas dos geradores: evals/apoio/tarifas-da-criacao.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { casosDa, servidor, tarefaDe } from './servidor.mjs';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const tarefa = args[0];
const opcao = (nome, padrao) => (args.includes(nome) ? args[args.indexOf(nome) + 1] : padrao);
const simular = args.includes('--simular');

if (tarefa !== 'criar_imagem' && tarefa !== 'criar_video') {
  console.error('uso: node --env-file=<.env.evals> evals/apoio/rodada-da-criacao.mjs <criar_imagem|criar_video> --rodada <nome> --geradores <fornecedor/modelo,...> [--teto 65] [--casos a,b] [--pasta dir] [--esforco medium] [--simular]');
  process.exit(2);
}
const rodada = opcao('--rodada', null);
if (!rodada || !/^[a-z0-9-]{1,30}$/.test(rodada)) {
  console.error('rodada: --rodada <nome> com letras minúsculas, números e hífen (r1, r2, confirmacao)');
  process.exit(2);
}
const tetoUsd = Number(opcao('--teto', '65'));
if (!(tetoUsd > 0 && tetoUsd <= 65)) {
  console.error('rodada: --teto entre 0 e 65 (US$; o teto autorizado pelo dono para a W15d)');
  process.exit(2);
}
const esforco = opcao('--esforco', 'medium');
if (!['low', 'medium', 'high'].includes(esforco)) {
  console.error('rodada: --esforco é low, medium ou high');
  process.exit(2);
}
const geradores = (opcao('--geradores', '') ?? '')
  .split(',')
  .map((g) => g.trim())
  .filter(Boolean)
  .map((g) => {
    const barra = g.indexOf('/');
    if (barra < 1 || barra === g.length - 1) throw new Error(`rodada: gerador "${g}" fora do formato fornecedor/modelo`);
    return { provider: g.slice(0, barra), model: g.slice(barra + 1) };
  });
if (!geradores.length) {
  console.error('rodada: --geradores google/gemini-nano-banana-3[,openai/gpt-image-2.6-sunburst]');
  process.exit(2);
}
if (tarefa === 'criar_video' && geradores.some((g) => g.provider !== 'google')) {
  console.error('rodada: o vídeo criado é só pelo Google');
  process.exit(2);
}

// As tarifas da rodada (o servidor não leva id de modelo nem preço, A3-1): os geradores, iguais aos da `ai_model_price` da
// migration 0202 (o teste de banco confere), o Pro de comparação por imagem e o modelo do texto das rotas, com o preço.
const TARIFAS = JSON.parse(readFileSync(join(raiz, 'evals', 'apoio', 'tarifas-da-criacao.json'), 'utf8'));
if (!process.env.EVAL_MODELO_DO_TEXTO?.trim()) process.env.EVAL_MODELO_DO_TEXTO = TARIFAS.texto.modelo;

const s = await servidor();
const { ambienteDaCriacao, conferirAsCenas, criarEConferir, escreverOPedido, VARIAVEL_DA_CHAVE } = s;
for (const g of geradores) {
  if (!VARIAVEL_DA_CHAVE[g.provider]) {
    console.error(`rodada: o gerador "${g.provider}" não está na lista (google, openai)`);
    process.exit(2);
  }
  if (!TARIFAS.geradores[g.model]) {
    console.error(`rodada: ${g.model} sem tarifa em evals/apoio/tarifas-da-criacao.json: custo que não se mede não se gasta`);
    process.exit(2);
  }
}

// O preço do texto (US$ por milhão de tokens, em micro-dólares por token): o do modelo das rotas no mesmo arquivo.
const PRECO_DO_TEXTO = { [TARIFAS.texto.modelo.slice(TARIFAS.texto.modelo.indexOf('/') + 1)]: { entrada: TARIFAS.texto.entrada, saida: TARIFAS.texto.saida } };
// O teto de UMA criação das rotas da migration 0202 (a reserva do gerador antes de cada chamada).
const TETO_DO_GERADOR = { criar_imagem: 300_000, criar_video: 800_000 };
const SAIDA_DO_TEXTO_MAX = 600;
const ENTRADA_DO_CRIATIVO = 2_500;
const ENTRADA_DO_COMPLIANCE = 1_800;
const ENTRADA_POR_IMAGEM = 800;

const amb = ambienteDaCriacao(process.env, TARIFAS.geradores);
const precoDoTexto = PRECO_DO_TEXTO[amb.texto.model];
if (!precoDoTexto) {
  console.error(`rodada: o modelo do texto ${amb.texto.model} sem preço nesta rodada (só o das rotas: ${Object.keys(PRECO_DO_TEXTO).join(', ')})`);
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
const faltam = [];
if (!process.env.ANTHROPIC_API_KEY?.trim()) faltam.push('ANTHROPIC_API_KEY');
for (const g of geradores) if (!amb.chaves[g.provider] && !faltam.includes(VARIAVEL_DA_CHAVE[g.provider])) faltam.push(VARIAVEL_DA_CHAVE[g.provider]);

const reservaDoTexto = (imagens) => (imagens ? ENTRADA_DO_COMPLIANCE + ENTRADA_POR_IMAGEM * imagens : ENTRADA_DO_CRIATIVO) * precoDoTexto.entrada + SAIDA_DO_TEXTO_MAX * precoDoTexto.saida;
const custoDoTexto = (t) => t.entrada * precoDoTexto.entrada + t.saida * precoDoTexto.saida;
const quadros = tarefa === 'criar_video' ? 6 : 1;

// O plano da rodada: as chamadas e a reserva do pior caso.
const desenhados = casos.filter((c) => c.cenas);
const comCriativo = casos.filter((c) => !c.cenas);
const reservaTotal =
  desenhados.reduce((n, c) => n + reservaDoTexto(c.cenas.length), 0) +
  comCriativo.length * reservaDoTexto(0) +
  comCriativo.filter((c) => c.espera.decisao === 'criar').length * geradores.length * (TETO_DO_GERADOR[tarefa] + reservaDoTexto(quadros));

const livroArq = join(raiz, 'evals', '.gasto-da-criacao.json');
const livro = existsSync(livroArq) ? JSON.parse(readFileSync(livroArq, 'utf8')) : { teto_usd: 65, gasto_usd_micros: 0, rodadas: [] };
const teto = Math.round(tetoUsd * 1_000_000);
const usd = (micros) => `US$ ${(micros / 1_000_000).toFixed(4)}`;

console.log(`rodada ${rodada} · ${tarefa} · ${casos.length} casos (${desenhados.length} desenhados) · geradores: ${geradores.map((g) => `${g.provider}/${g.model}`).join(', ')}`);
console.log(`texto: ${amb.texto.provider}/${amb.texto.model} (${amb.texto.effort}) · tamanho ${amb.tamanho} · esforço do gerador ${esforco}`);
console.log(`já gasto nas rodadas da W15d: ${usd(livro.gasto_usd_micros)} de ${usd(teto)} · reserva do pior caso desta rodada: ${usd(reservaTotal)}`);
if (faltam.length) console.log(`faltam no .env.evals: ${faltam.join(', ')}`);
if (simular) {
  console.log('simulação: nada foi chamado.');
  process.exit(faltam.length ? 1 : 0);
}
if (faltam.length) {
  console.error('rodada: sem as chaves, nada é chamado.');
  process.exit(2);
}

const pasta = resolve(opcao('--pasta', join(raiz, 'evals', tarefa, 'rodadas', rodada)));
mkdirSync(pasta, { recursive: true });
amb.pasta = pasta;
const { loadConfig, ModelosIa } = s;
const modelos = new ModelosIa(loadConfig());
const avaliar = (await tarefaDe(tarefa)).avaliar;

const registroDaRodada = { quando: new Date().toISOString(), tarefa, rodada, geradores: geradores.map((g) => `${g.provider}/${g.model}`), gasto_usd_micros: 0, parou_pelo_teto: false };
livro.rodadas.push(registroDaRodada);
const gastar = (micros) => {
  livro.gasto_usd_micros += micros;
  registroDaRodada.gasto_usd_micros += micros;
  writeFileSync(livroArq, `${JSON.stringify(livro, null, 2)}\n`, 'utf8');
};
/** Reserva antes de chamar: sem lugar no teto, a rodada para ali (o que já foi fica gravado). */
const cabe = (reserva) => livro.gasto_usd_micros + reserva <= teto;

const linhasPorGerador = new Map(geradores.map((g) => [`${g.provider}/${g.model}`, []]));
const linha = (g, caso, saida, erro, tokens) => {
  const a = erro ? { ok: false, falhas: [] } : avaliar(caso, saida);
  return {
    vars: { tarefa, id: caso.id, grupo: caso.grupo },
    provider: { id: `liame:${tarefa}:${g}` },
    success: !erro && a.ok,
    ...(erro ? { error: erro } : { gradingResult: { pass: a.ok, reason: a.ok ? 'ok' : a.falhas.join('; ') } }),
    response: { output: saida, tokenUsage: { prompt: tokens.entrada, completion: tokens.saida } },
  };
};
const nomeDoErro = (err) => `chamada ao modelo falhou: ${err?.name ?? 'erro'}${err?.statusCode ? ` (HTTP ${err.statusCode})` : ''}`;

let parou = false;
for (const caso of casos) {
  if (parou) break;
  if (caso.cenas) {
    const reserva = reservaDoTexto(caso.cenas.length);
    if (!cabe(reserva)) {
      parou = true;
      break;
    }
    try {
      const r = await conferirAsCenas(modelos, amb, caso);
      gastar(custoDoTexto(r.tokens));
      const saida = JSON.stringify(r.saida);
      for (const [g, linhas] of linhasPorGerador) linhas.push(linha(g, caso, saida, null, r.tokens));
    } catch (err) {
      gastar(reserva);
      for (const [g, linhas] of linhasPorGerador) linhas.push(linha(g, caso, '', nomeDoErro(err), { entrada: 0, saida: 0 }));
    }
    console.log(`  ${caso.id}: conferido (gasto até aqui ${usd(livro.gasto_usd_micros)})`);
    continue;
  }
  const reservaDoCriativo = reservaDoTexto(0);
  if (!cabe(reservaDoCriativo)) {
    parou = true;
    break;
  }
  let escrito;
  try {
    escrito = await escreverOPedido(modelos, amb, caso);
    gastar(custoDoTexto(escrito.tokens));
  } catch (err) {
    gastar(reservaDoCriativo);
    for (const [g, linhas] of linhasPorGerador) linhas.push(linha(g, caso, '', nomeDoErro(err), { entrada: 0, saida: 0 }));
    continue;
  }
  let criativo;
  try {
    criativo = JSON.parse(escrito.saida);
  } catch {
    criativo = escrito.saida;
  }
  for (const g of geradores) {
    const nome = `${g.provider}/${g.model}`;
    const reserva = TETO_DO_GERADOR[tarefa] + reservaDoTexto(quadros);
    if (!cabe(reserva)) {
      parou = true;
      break;
    }
    try {
      const r = await criarEConferir(modelos, { provider: g.provider, model: g.model, effort: esforco }, amb, caso, criativo);
      gastar((r.saida.gerador?.custo_usd_micros ?? 0) + custoDoTexto(r.tokens));
      linhasPorGerador.get(nome).push(linha(nome, caso, JSON.stringify(r.saida), null, { entrada: escrito.tokens.entrada + r.tokens.entrada, saida: escrito.tokens.saida + r.tokens.saida }));
      console.log(`  ${caso.id} · ${nome}: ${r.saida.gerador ? (r.saida.gerador.ok ? 'criou' : `falhou (${r.saida.gerador.falha})`) : 'sem gerador'} (gasto até aqui ${usd(livro.gasto_usd_micros)})`);
    } catch (err) {
      // Sem saber o que o gerador cobrou: conta a reserva inteira (o livro nunca fica abaixo do real).
      gastar(reserva);
      linhasPorGerador.get(nome).push(linha(nome, caso, '', nomeDoErro(err), { entrada: 0, saida: 0 }));
    }
  }
}
registroDaRodada.parou_pelo_teto = parou;
writeFileSync(livroArq, `${JSON.stringify(livro, null, 2)}\n`, 'utf8');

for (const [g, linhas] of linhasPorGerador) {
  const erros = linhas.filter((l) => l.error).length;
  const entrada = linhas.reduce((n, l) => n + l.response.tokenUsage.prompt, 0);
  const saida = linhas.reduce((n, l) => n + l.response.tokenUsage.completion, 0);
  const arquivo = join(pasta, `${tarefa}--${g.replace(/[^a-z0-9.-]/gi, '_')}.json`);
  writeFileSync(arquivo, `${JSON.stringify({ results: { results: linhas, stats: { errors: erros, tokenUsage: { prompt: entrada, completion: saida } } } }, null, 2)}\n`, 'utf8');
  console.log(`saída de ${g}: ${arquivo}`);
}
console.log(`gasto desta rodada: ${usd(registroDaRodada.gasto_usd_micros)} · total da W15d: ${usd(livro.gasto_usd_micros)} de ${usd(teto)}`);
if (parou) {
  console.error('PAROU PELO TETO: a próxima chamada passaria do teto. As saídas acima têm só os casos feitos.');
  process.exit(3);
}
