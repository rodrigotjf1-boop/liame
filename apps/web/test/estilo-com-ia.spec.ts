import type { ContentInstagramXrayImagesResponse, ContentInstagramXrayResponse, ContentStyleResponse, VisualIdentityResponse } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DialogoEstilo } from '@/components/raio-x/dialogo-estilo';
import { EstiloComIa } from '@/components/raio-x/estilo-com-ia';
import {
  type CargaDoEstilo,
  dolar,
  dolarParaCima,
  estiloLendo,
  fonteDaDescricao,
  fraseDaEspera,
  fraseDaFalha,
  leituraEspera,
  nomeDoPostCitado,
  postsComLink,
  precoDaLeitura,
  quandoLibera,
  seloDoEstilo,
} from '@/components/raio-x/estilo-textos';
import { RaioXConteudo } from '@/components/raio-x/raio-x-conteudo';
import { ModoProvider } from '@/lib/modo';

// O estilo das fotos com IA na tela (mockups/prototipo-raio-x-biblioteca.html, P48 aprovado em 28/11/2026, estados 8, 9 e
// 10; plano de conteúdo, PC2, parte 4; D-PC-7 e D-PC-33), sem servidor: o preço (o estimado, "até", arredondado para cima,
// e o medido, "cerca de"), o selo de cada situação, as frases da espera ("ainda não liberada", sem custo) e da falha,
// quando "Ler de novo" libera, a linha da fonte, os posts citados por link (só o endereço do Instagram), e cada estado do
// cartão: desligada com o preço e "Ligar", o diálogo de ligar (estado 8), lendo (estado 9), a descrição pronta (estado 10),
// ainda não liberada, esperando, falhou, o erro, quem só vê e a ordem na página. As horas saem do relógio local (V113).

const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
const AGORA = new Date(2026, 10, 30, 10, 5);
const MARCA = '0190d2b0-0000-7000-8000-000000000050';
const PESSOA = '0190d2b0-0000-7000-8000-0000000000bb';
const NBSP = String.fromCharCode(160);
const usd = (v: string) => `US$${NBSP}${v}`;

const post = (id: string, dia: number, permalink: string | null = `https://www.instagram.com/p/${id}/`) => ({ id, permalink, published_at: local(2026, 11, dia, 18, 40) });
const DESCRICAO: NonNullable<ContentStyleResponse['description']> = {
  style: [
    { aspect: 'luz', text: 'Luz quente e baixa, com o fundo escuro.', media: [post('AAA', 18), post('AAB', 25)] },
    { aspect: 'enquadramento', text: 'O lanche de perto e de frente.', media: [post('AAB', 25)] },
    { aspect: 'close_do_produto', text: 'O queijo escorrendo em primeiro plano.', media: [post('AAA', 18)] },
    { aspect: 'pessoas', text: 'Só as mãos montando o lanche.', media: [post('AAC', 1)] },
    { aspect: 'ambiente', text: 'A chapa e o balcão escuro.', media: [post('AAD', 12, null)] },
  ],
  themes: [
    { theme: 'produto', frequency: 'quase_sempre', text: 'O lanche em quase todo post.', media: [post('AAA', 18)] },
    { theme: 'promocao', frequency: 'as_vezes', text: 'O preço na faixa vermelha.', media: [post('AAE', 10)] },
    { theme: 'bastidor', frequency: 'raramente', text: 'O preparo na chapa.', media: [post('AAC', 1)] },
    { theme: 'cliente', frequency: 'nunca', text: 'Clientes não aparecem.', media: [] },
    { theme: 'data', frequency: 'raramente', text: 'Feriados em cartaz de texto.', media: [post('AAF', 15)] },
  ],
  captions_tone: { text: 'Curto e brincalhão, com emoji e pergunta.', media: [post('AAA', 18)] },
  brand_way: { text: 'O exagero do lanche de perto se repete nos posts mais enviados.', media: [post('AAA', 18), post('AAB', 25)] },
  miniatures: 30,
};

function estilo(extra: Partial<ContentStyleResponse> = {}): ContentStyleResponse {
  return {
    brand_id: MARCA,
    availability: { status: 'disponivel' },
    enabled: false,
    situation: 'desligada',
    reason: null,
    next_at: null,
    read_again_from: null,
    can_edit: true,
    estimate: { usd_micros: '104171', basis: 'tabela' },
    measured: null,
    last_reading: null,
    description: null,
    described_at: null,
    enabled_at: null,
    enabled_by: null,
    generated_at: AGORA.toISOString(),
    ...extra,
  };
}
const pronta = (extra: Partial<ContentStyleResponse> = {}) =>
  estilo({
    enabled: true,
    situation: 'pronta',
    next_at: local(2026, 12, 30, 10, 12),
    read_again_from: local(2026, 12, 5, 10, 12),
    measured: { usd_micros: '61234', readings: 1 },
    last_reading: { cost_usd_micros: '61234', at: local(2026, 11, 30, 10, 12) },
    description: DESCRICAO,
    described_at: local(2026, 11, 30, 10, 12),
    enabled_at: local(2026, 11, 30, 10, 11),
    enabled_by: { id: PESSOA, name: 'Rodrigo' },
    ...extra,
  });

const html = (filho: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(ModoProvider, { inicial: 'lite', children: filho }));
const cartao = (carga: CargaDoEstilo) => html(createElement(EstiloComIa, { carga, brandId: MARCA, nomeDaMarca: 'Mister Burgers', agora: AGORA, aoMudar: () => {}, aoTentarDeNovo: () => {}, aoAvisar: () => {} }));
/** O texto que a pessoa lê (sem as marcas; o espaço fixo do "US$" fica, só os espaços comuns se juntam). */
const texto = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/[ \t\r\n]+/g, ' ');

describe('o estilo com IA: os textos', () => {
  it('o preço: "até" arredondado para cima nos centavos; o medido, arredondado, e "menos de" abaixo de meio centavo', () => {
    expect(dolarParaCima('104171')).toBe(usd('0,11'));
    expect(dolarParaCima('100000')).toBe(usd('0,10'));
    expect(dolarParaCima('100001')).toBe(usd('0,11'));
    expect(dolar('61234')).toBe(usd('0,06'));
    expect(dolar('65000')).toBe(usd('0,07'));
    expect(dolar('4999')).toBe(`menos de ${usd('0,01')}`);
    expect(dolar('1234567')).toBe(usd('1,23'));
  });

  it('o preço da leitura: o medido quando já houve; senão o estimado, pela rota ou pela tabela; sem preço, nada', () => {
    expect(precoDaLeitura(estilo())).toEqual({
      curto: `Até ${usd('0,11')} por leitura`,
      explica: 'o maior pedido possível, com as miniaturas e os números do raio-x, pela tabela de preço do Liame, no modelo mais caro dela, porque o modelo ainda não foi escolhido; o preço medido aparece depois da primeira leitura',
    });
    expect(precoDaLeitura(estilo({ estimate: { usd_micros: '80000', basis: 'rota' } }))?.explica).toContain('pela tabela de preço do Liame; o preço medido');
    expect(precoDaLeitura(estilo({ measured: { usd_micros: '61234', readings: 3 } }))).toEqual({
      curto: `Cerca de ${usd('0,06')} por leitura`,
      explica: `a média das 3 leituras desta empresa nos últimos 90 dias; no máximo ${usd('0,11')}, pelo tamanho do pedido`,
    });
    expect(precoDaLeitura(estilo({ measured: { usd_micros: '61234', readings: 1 } }))?.explica).toContain('a média da leitura desta empresa');
    expect(precoDaLeitura(estilo({ estimate: null }))).toBeNull();
  });

  it('o selo de cada situação (sempre com palavra) e quando a tela relê', () => {
    const casos: Array<[Partial<ContentStyleResponse>, string, string]> = [
      [{}, 'Desligada', 'st--espera'],
      [{ enabled: true, situation: 'na_fila', next_at: AGORA.toISOString() }, 'Lendo', 'st--ia'],
      [{ enabled: true, situation: 'na_fila', next_at: local(2026, 12, 5, 10, 12) }, 'Ligada · espera a semana', 'st--aguardando'],
      [{ enabled: true, situation: 'lendo' }, 'Lendo', 'st--ia'],
      [{ enabled: true, situation: 'pronta' }, 'Ligada', 'st--concluido'],
      [{ enabled: true, situation: 'nao_liberada', reason: 'sem_rota' }, 'Ligada · ainda não liberada', 'st--aguardando'],
      [{ enabled: true, situation: 'esperando', reason: 'ia_desligada' }, 'Ligada · esperando', 'st--aguardando'],
      [{ enabled: true, situation: 'falhou', reason: 'numero_fora' }, 'Ligada · a leitura não deu certo', 'st--perigo'],
    ];
    for (const [extra, palavra, classe] of casos) expect(seloDoEstilo(estilo(extra), AGORA)).toEqual({ texto: palavra, classe });
    expect(estiloLendo(estilo({ enabled: true, situation: 'lendo' }))).toBe(true);
    expect(estiloLendo(estilo({ enabled: true, situation: 'nao_liberada' }))).toBe(false);
    expect(leituraEspera(estilo({ enabled: true, situation: 'na_fila', next_at: local(2026, 12, 5, 10, 12) }), AGORA)).toBe(true);
  });

  it('as frases: ainda não liberada (sem custo), a espera com a volta, a falha da conferência, quando libera e a fonte', () => {
    expect(fraseDaEspera(estilo({ enabled: true, situation: 'nao_liberada', reason: 'sem_rota', next_at: local(2026, 11, 30, 16, 5) }), AGORA)).toBe(
      'A leitura ainda não foi liberada pelo Liame: ela sai sozinha quando for. Nada é cobrado até lá. O Liame olha de novo às 16:05.',
    );
    expect(fraseDaEspera(estilo({ enabled: true, situation: 'esperando', reason: 'funcionario_desligado', next_at: local(2026, 12, 1, 9, 0) }), AGORA)).toBe(
      'O Social media está desligado nesta marca, em Sua equipe: a leitura espera, sem custo, até ele voltar. O Liame olha de novo amanhã às 09:00.',
    );
    expect(fraseDaFalha(pronta({ situation: 'falhou', reason: 'numero_fora', next_at: local(2026, 12, 30, 10, 12) }), AGORA)).toBe(
      'A descrição não passou na conferência do Liame: trazia um número que não veio do raio-x. Nada foi mostrado. O custo da leitura ficou anotado. A próxima leitura sai em 30/12 às 10:12.',
    );
    expect(quandoLibera(pronta(), AGORA)).toBe('a partir de 05/12 às 10:12');
    expect(quandoLibera(pronta({ read_again_from: null }), AGORA)).toBeNull();
    expect(fonteDaDescricao(pronta(), AGORA)).toBe(`Lida hoje às 10:12 · a última leitura custou ${usd('0,06')} · a próxima leitura sai em 30/12 às 10:12 (a cada 30 dias). Os números do raio-x continuam sendo os do código.`);
    expect(nomeDoPostCitado(post('AAA', 18), AGORA)).toBe('o post de 18/11');
    expect(nomeDoPostCitado({ id: 'x', permalink: null, published_at: null }, AGORA)).toBe('um post');
    expect(postsComLink([post('a', 1), post('b', 2, null), post('c', 3, 'https://exemplo.com/p/c/')]).map((p) => p.id)).toEqual(['a']);
  });
});

describe('o estilo com IA: o cartão', () => {
  it('desligada (o estado de partida): a explicação, o preço ao lado e "Ligar a descrição com IA"; quem só vê, sem o botão', () => {
    const h = cartao({ tipo: 'ok', r: estilo() });
    const t = texto(h);
    expect(h).toContain('id="rx-estilo"');
    expect(t).toContain('O estilo das fotos, com IA Desligada');
    expect(t).toContain('Ela não dá número: os números são os do código.');
    expect(t).toContain(`Até ${usd('0,11')} por leitura`);
    expect(t).toContain('Uma leitura ao ligar e outra a cada 30 dias.');
    expect(h).toContain('aria-haspopup="dialog"');
    expect(t).toContain('Ligar a descrição com IA');
    const leitura = texto(cartao({ tipo: 'ok', r: estilo({ can_edit: false }) }));
    expect(leitura).not.toContain('Ligar a descrição com IA');
    expect(leitura).toContain('Só o Dono e o Administrador ligam a descrição com IA.');
  });

  it('o diálogo de ligar (estado 8): o preço antes, o que vai, o que não vai, para quem, o que volta e o que desligar faz', () => {
    const d = (r: ContentStyleResponse) => texto(html(createElement(DialogoEstilo, { r, brandId: MARCA, agora: AGORA, reserva: { current: null }, aoLigar: () => {}, aoFechar: () => {} })));
    const t = d(estilo());
    expect(t).toContain('Ligar a descrição com IA');
    expect(t).toContain(`Até ${usd('0,11')} por leitura`);
    expect(t).toContain('Uma leitura agora e outra a cada 30 dias; “Ler de novo” vale uma vez por semana.');
    for (const x of ['O que vai', 'O que não vai', 'Para quem', 'O que volta']) expect(t).toContain(x);
    expect(t).toContain('com 512 px no lado maior e sem os dados da foto');
    expect(t).toContain('Nenhum dado de cliente');
    expect(t).toContain('(Anthropic). O Liame não guarda as miniaturas que manda.');
    expect(t).toContain('A IA não dá número.');
    expect(t).toContain('Desligar apaga a descrição da tela e da identidade proposta; o que você já confirmou em Minha marca continua.');
    expect(t).toContain('Ligar e ler agora');
    // Ligou e desligou nesta semana: a leitura espera a semana, e o botão diz só "Ligar".
    const semana = d(estilo({ read_again_from: local(2026, 12, 5, 10, 12) }));
    expect(semana).toContain('A leitura sai a partir de 05/12 às 10:12: ligar e “Ler de novo” valem uma vez por semana.');
    expect(semana).not.toContain('Ligar e ler agora');
    // O medido, quando já houve leitura.
    expect(d(estilo({ measured: { usd_micros: '61234', readings: 2 } }))).toContain(`Cerca de ${usd('0,06')} por leitura`);
  });

  it('lendo (estado 9): ocupado, sem número, e a descrição de antes fica na releitura', () => {
    const h = cartao({ tipo: 'ok', r: estilo({ enabled: true, situation: 'lendo' }) });
    expect(h).toContain('aria-busy="true"');
    expect(texto(h)).toContain('Lendo as miniaturas… Leva alguns minutos. A IA recebe as miniaturas e os números do raio-x escritos; ela descreve, não calcula.');
    const de_novo = texto(cartao({ tipo: 'ok', r: pronta({ situation: 'lendo' }) }));
    expect(de_novo).toContain('Lendo as miniaturas de novo…');
    expect(de_novo).toContain('A descrição de agora fica até a nova chegar.');
    expect(de_novo).toContain('Luz: Luz quente e baixa');
  });

  it('a descrição pronta (estado 10): cada item com os posts por link, os temas com a frequência, o custo, a próxima e "Ler de novo" uma vez por semana', () => {
    const h = cartao({ tipo: 'ok', r: pronta() });
    const t = texto(h);
    expect(t).toContain('O estilo das fotos, com IA Ligada');
    expect(t).toContain('O estilo da Mister Burgers , escrito pela IA a partir de 30 miniaturas, sem números:');
    expect(t).toContain('Luz: Luz quente e baixa, com o fundo escuro. ( o post de 18/11 (abre o Instagram) , o post de 25/11 (abre o Instagram) )');
    expect(h).toContain('href="https://www.instagram.com/p/AAA/"');
    expect(h).toContain('target="_blank" rel="noopener noreferrer"');
    // O post sem o endereço do Instagram fica sem link.
    expect(t).toContain('Ambiente: A chapa e o balcão escuro.');
    expect(h).not.toContain('/p/AAD/');
    expect(t).toContain('Produto, quase sempre: O lanche em quase todo post.');
    expect(t).toContain('Cliente, nunca: Clientes não aparecem.');
    expect(t).toContain('Tom das legendas: Curto e brincalhão');
    expect(t).toContain('O jeito da marca: O exagero do lanche de perto');
    expect(t).toContain(`a última leitura custou ${usd('0,06')}`);
    expect(t).toContain('a próxima leitura sai em 30/12 às 10:12 (a cada 30 dias)');
    // "Ler de novo" desligado até a semana fechar, com o porquê ligado ao botão.
    expect(h).toMatch(/<button class="btn btn--sm" type="button" disabled="" aria-describedby="rx-estilo-semana"/);
    expect(t).toContain('“Ler de novo” vale uma vez por semana: de novo a partir de 05/12 às 10:12.');
    expect(t).toContain('Desligar a descrição');
    // Depois da semana, "Ler de novo" pode.
    const livre = cartao({ tipo: 'ok', r: pronta({ read_again_from: null }) });
    expect(livre).not.toContain('aria-describedby="rx-estilo-semana"');
    expect(livre).not.toMatch(/<button class="btn btn--sm" type="button" disabled=""/);
    // Quem só vê: a descrição, sem os botões.
    const leitura = texto(cartao({ tipo: 'ok', r: pronta({ can_edit: false }) }));
    expect(leitura).toContain('Luz: Luz quente e baixa');
    expect(leitura).not.toContain('Ler de novo ');
    expect(leitura).not.toContain('Desligar a descrição');
    expect(leitura).toContain('Só o Dono e o Administrador ligam, desligam e pedem “Ler de novo”.');
  });

  it('ainda não liberada (sem a rota do modelo), esperando, falhou, a semana que espera, o erro e fora do disponível', () => {
    const nl = texto(cartao({ tipo: 'ok', r: estilo({ enabled: true, situation: 'nao_liberada', reason: 'sem_rota', next_at: local(2026, 11, 30, 16, 5) }) }));
    expect(nl).toContain('Ligada · ainda não liberada');
    expect(nl).toContain('Ainda não liberada. A leitura ainda não foi liberada pelo Liame: ela sai sozinha quando for. Nada é cobrado até lá.');
    expect(nl).toContain('Desligar a descrição');
    expect(nl).not.toContain('Ler de novo');
    const esp = texto(cartao({ tipo: 'ok', r: estilo({ enabled: true, situation: 'esperando', reason: 'ia_desligada', next_at: local(2026, 11, 30, 16, 5) }) }));
    expect(esp).toContain('A inteligência artificial está desligada nesta empresa: a leitura espera, sem custo.');
    const falhou = texto(cartao({ tipo: 'ok', r: pronta({ situation: 'falhou', reason: 'pessoa_descrita', read_again_from: null }) }));
    expect(falhou).toContain('A descrição não passou na conferência do Liame: descrevia quem aparece nas fotos. Nada foi mostrado.');
    // A descrição de antes continua, e "Ler de novo" pode.
    expect(falhou).toContain('Luz: Luz quente e baixa');
    expect(falhou).toContain('Ler de novo');
    const semana = texto(cartao({ tipo: 'ok', r: estilo({ enabled: true, situation: 'na_fila', next_at: local(2026, 12, 5, 10, 12), read_again_from: local(2026, 12, 5, 10, 12) }) }));
    expect(semana).toContain('A leitura sai em 05/12 às 10:12: ligar de novo e “Ler de novo” valem uma vez por semana.');
    expect(semana).not.toContain('Lendo as miniaturas');
    const erro = texto(cartao({ tipo: 'erro', texto: 'O servidor não respondeu.' }));
    expect(erro).toContain('Não deu para abrir a descrição do estilo');
    expect(erro).toContain('Tentar de novo');
    expect(cartao({ tipo: 'ok', r: estilo({ availability: { status: 'desligado_pela_liame' } }) })).toBe('');
    expect(texto(cartao({ tipo: 'carregando' }))).toContain('Abrindo a descrição do estilo…');
  });
});

describe('o estilo com IA na página', () => {
  it('entre "As imagens" e a identidade visual; as observações da proposta dizem que vieram da IA', () => {
    const r = { brand_id: MARCA, availability: { status: 'disponivel' }, reading: { situation: 'lido', read_at: null, next_at: null, metrics_permission: true }, xray: null, sales_by_hour: null, generated_at: AGORA.toISOString() } as ContentInstagramXrayResponse;
    const imagens = { brand_id: MARCA, availability: { status: 'disponivel' }, reading: null, images: null, generated_at: AGORA.toISOString() } as ContentInstagramXrayImagesResponse;
    const cor = (hex: string, name: string) => ({ hex, name });
    const vista = {
      colors: { background: cor('#1c1a17', 'preto'), text: cor('#ffffff', 'branco'), highlight: cor('#f2b233', 'mostarda'), band: cor('#c8232c', 'vermelho') },
      templates: [],
      notes: 'O jeito da marca: O exagero do lanche de perto.',
      contrast: [],
    };
    const identidade: VisualIdentityResponse = {
      brand_id: MARCA,
      version: null,
      confirmed: null,
      confirmed_in: null,
      used_by_models: false,
      proposal: { suggestion_id: '0190d2b0-0000-7000-8000-000000000600', based_on_version: 0, created_at: AGORA.toISOString(), identity: vista, items: [] },
      can_edit: true,
      generated_at: AGORA.toISOString(),
    };
    const h = html(
      createElement(RaioXConteudo, {
        r,
        produtos: { tipo: 'carregando' },
        podeConectar: true,
        agora: AGORA,
        aoTentarProdutos: () => {},
        parte: {
          brandId: MARCA,
          imagens: { tipo: 'ok', r: imagens },
          identidade: { tipo: 'ok', r: identidade },
          aoTentarImagens: () => {},
          aoTentarIdentidade: () => {},
          aoMudarIdentidade: () => {},
          aoRelerIdentidade: () => {},
          aoAvisar: () => {},
          estilo: { carga: { tipo: 'ok', r: pronta() }, nomeDaMarca: 'Mister Burgers', aoMudar: () => {}, aoTentarDeNovo: () => {} },
        },
      }),
    );
    const ordem = ['id="rx-imagens"', 'id="rx-estilo"', 'id="rx-identidade"'].map((x) => h.indexOf(x));
    expect(ordem.every((p) => p >= 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(texto(h)).toContain('O jeito da marca: O exagero do lanche de perto. Com a descrição da IA, sem números; confirme ou corrija.');
  });
});
