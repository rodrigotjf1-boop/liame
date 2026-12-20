import type { AutonomyItem, AutonomyThresholds, TeamActivityItem, TeamMember, TeamResponse, TeamShadowDecision, TeamShadowResponse } from '@liame/contracts';
import { DIAS_LONGOS, diaDaSemana } from '@/components/agenda/textos';
import type { NomeIcone } from '@/components/ui/icone';
import { inteiro, paraSeletor, quandoComHora, reaisDeMicros } from '@/lib/formato';

// Textos e contas da tela "Sua equipe" (mockups/prototipo-equipe.html, P7 aprovado em 03/10/2026). Funções puras:
// o que a API manda (`/v1/team`, `/v1/team/members/:key/activity`, `/v1/team/shadow`, `/v1/autonomy`) vira a frase
// que a pessoa lê. Quem conta é o servidor; aqui só se escreve. O Criativo entrou com o protótipo P12, aprovado em
// 09/10/2026 (mockups/prototipo-equipe-criativo.html): ele só trabalha a pedido, e a ficha diz por que não escreve.

const ESPACO = String.fromCharCode(160);

// ------------------------------------------------------------------ dinheiro e datas

const MICROS_POR_CENTAVO = 10_000n;

/** Micros de dólar em "US$ 4,34", sem ponto flutuante (metade para cima). */
export function usdDeMicros(micros: string | bigint): string {
  const valor = typeof micros === 'bigint' ? micros : BigInt(micros);
  const centavos = (valor + MICROS_POR_CENTAVO / 2n) / MICROS_POR_CENTAVO;
  return `US$${ESPACO}${inteiro(centavos / 100n)},${(centavos % 100n).toString().padStart(2, '0')}`;
}

/** Micros de dólar em micros de real, pela cotação em texto ("5.2238"), só com inteiros (a mesma conta do servidor). */
export function emReais(usdMicros: bigint, taxa: string): bigint {
  const [inteira = '0', fracao = ''] = taxa.split('.');
  const taxaE6 = BigInt(inteira) * 1_000_000n + BigInt(`${fracao}000000`.slice(0, 6));
  return (usdMicros * taxaE6 + 500_000n) / 1_000_000n;
}

type Cotacao = TeamResponse['usd_brl'];

/** O custo de IA como a tela mostra: em reais pela cotação de referência (aproximado) ou, sem cotação, em dólar. */
export function custoNaTela(usdMicros: string, cotacao: Cotacao): string {
  return cotacao ? reaisDeMicros(emReais(BigInt(usdMicros), cotacao.rate)) : usdDeMicros(usdMicros);
}

/** "02/10/2026" de "2026-10-02" (dia do calendário, sem fuso). */
export function dataDe(dia: string): string {
  const [a, m, d] = dia.split('-');
  return `${d}/${m}/${a}`;
}

/** "02/10" de "2026-10-02". */
export function diaMesDe(dia: string): string {
  const [, m, d] = dia.split('-');
  return `${d}/${m}`;
}

/** O dia da loja como a tabela mostra: "hoje" ou "02/10". */
export function diaDaLoja(dia: string, agora: Date): string {
  return dia === paraSeletor(agora.toISOString()) ? 'hoje' : diaMesDe(dia);
}

/** De onde vem o valor em reais (D-A3-14): a tela diz a fonte e o dia da cotação. Nula sem cotação. */
export function notaDaCotacao(cotacao: Cotacao): string | null {
  if (!cotacao) return null;
  const [inteira = '0', fracao = ''] = cotacao.rate.split('.');
  const taxa = `${inteira},${`${fracao}0000`.slice(0, 4)}`;
  return `Valor aproximado em reais, pela PTAX de venda do Banco Central de ${dataDe(cotacao.date)} (US$${ESPACO}1 = R$${ESPACO}${taxa}). O custo e o teto de IA são medidos em dólar.`;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "outubro" de "2026-10-01". */
export function mesDe(dia: string): string {
  return MESES[Number(dia.split('-')[1]) - 1] ?? 'este mês';
}

const vezes = (n: bigint | number, um: string, varios: string) => `${inteiro(n)} ${BigInt(n) === 1n ? um : varios}`;

/** O instante dentro de uma frase: "hoje, 21:02", "ontem, 18:20" ou "em 30/09, 18:20". */
export function quandoNaFrase(iso: string, agora: Date): string {
  const q = quandoComHora(iso, agora);
  return q.startsWith('hoje') || q.startsWith('ontem') ? q : `em ${q}`;
}
const numero = (m: TeamMember, chave: string): bigint => BigInt(m.stats.find((s) => s.key === chave)?.value ?? '0');

// ------------------------------------------------------------------ quem é quem

export type ChaveDoMembro = 'lia' | 'analista' | 'relatorios' | 'compliance' | 'estrategista' | 'pesquisador' | 'criativo' | 'crm' | 'social' | 'trafego';

export interface Ficha {
  nome: string;
  cargo: string;
  /** `lia`: o ícone da LIA (kit da marca); os outros, um ícone de traço. */
  icone: NomeIcone | 'lia';
  /** Como ele trabalha, no selo "Modo". */
  modo: string;
  resumo: string;
  faz: string[];
  nunca: string[];
}

/** A descrição de cada funcionário é da tela (o protótipo aprovado); a situação e os números vêm da API. */
export const FICHAS: Record<ChaveDoMembro, Ficha> = {
  lia: {
    nome: 'LIA',
    cargo: 'Atendimento',
    icone: 'lia',
    modo: 'Conversa',
    resumo:
      'A única da equipe que conversa com as pessoas: responde com os números do sistema, conta o que a equipe fez, registra pedidos como demanda e leva propostas de cupom para Aprovações. Não mexe em campanha.',
    faz: ['Responde com os números do sistema', 'Conta o que a equipe fez, como esta tela mostra', 'Abre demanda para a equipe', 'Propõe cupom (vai para Aprovações)'],
    nunca: ['Mexer em campanha', 'Aprovar gasto', 'Ligar ou desligar funcionário'],
  },
  analista: {
    nome: 'Analista de dados',
    cargo: 'Explica os números',
    icone: 'chart',
    modo: 'Explica',
    resumo:
      'Explica, em Resultados e na Atenção, o que aconteceu e por quê, citando só números que o sistema calculou, cada um com a fonte. Os números são sempre do código; ele interpreta.',
    faz: ['Lê resultados, avisos, cupons, links e o frescor das fontes', 'Explica com a fonte de cada número'],
    nunca: ['Mudar qualquer coisa', 'Citar número que o sistema não calculou'],
  },
  relatorios: {
    nome: 'Relatórios',
    cargo: 'Revisão da semana',
    icone: 'file',
    modo: 'Auto · relatório',
    resumo:
      'Monta a revisão da semana toda segunda-feira de manhã, com os números calculados pelo código e a leitura da LIA. Sem a LIA, a revisão sai com o resumo do sistema.',
    faz: ['Gera a revisão na segunda-feira', 'Manda o e-mail para quem recebe'],
    nunca: ['Mudar qualquer coisa'],
  },
  compliance: {
    nome: 'Compliance',
    cargo: 'Marca, lei e políticas',
    icone: 'shield',
    modo: 'Política',
    resumo:
      'Confere todo texto feito por IA antes de aparecer: conteúdo político, promessa de resultado, categoria proibida, dado pessoal e as regras da sua marca. Quem decide é o código; ele nunca aprova sozinho.',
    faz: ['Barra texto que fere uma regra', 'Com o revisor de IA ligado para a empresa, confere também o tom, a clareza e as alegações'],
    nunca: ['Aprovar sozinho o que é sensível', 'Ser desligado: sem ele, nenhum texto de IA aparece'],
  },
  estrategista: {
    nome: 'Estrategista',
    cargo: 'Plano e pauta',
    icone: 'compass',
    modo: 'Sugerir',
    resumo: 'Monta planos (promoção, pauta da semana, calendário) com os números da loja. Todo plano vai para você aprovar, editar ou recusar; nada vai ao ar sem isso.',
    faz: ['Monta plano e pauta'],
    nunca: ['Colocar verba', 'Publicar'],
  },
  pesquisador: {
    nome: 'Pesquisador',
    cargo: 'Mercado e concorrência',
    icone: 'search',
    modo: 'Leitura',
    resumo:
      'Lê só as páginas que você informar (site, cardápio, concorrentes), por um leitor isolado que não pode escrever nada, e traz sugestões para Minha marca. Nada entra sem você confirmar.',
    faz: ['Lê as páginas informadas'],
    nunca: ['Buscar na internet por conta própria', 'Escrever em qualquer lugar'],
  },
  criativo: {
    nome: 'Criativo',
    cargo: 'Textos de anúncio',
    icone: 'image',
    modo: 'A pedido',
    resumo:
      'Escreve o texto dos anúncios (título, texto principal e botão) quando alguém pede, a partir de uma oferta de Minha marca e do que já vendeu. O Compliance confere cada peça antes de ela aparecer, e quem aprova é você. Aprovada, a peça fica na biblioteca: nada vai para a Meta por ele. Imagem e vídeo chegam depois.',
    faz: ['Escreve título, texto principal e botão para uma oferta de Minha marca', 'Refaz a peça quando você pede outra versão'],
    nunca: ['Inventar oferta ou preço', 'Aprovar a própria peça', 'Publicar ou mandar algo para a Meta', 'Trabalhar sem alguém pedir'],
  },
  crm: {
    nome: 'CRM e mensageria',
    cargo: 'Mensagens de WhatsApp',
    icone: 'send',
    modo: 'Aprovação',
    resumo:
      'Propõe mensagens de WhatsApp para os clientes da loja: escolhe um público que já existe no RegemCast, escreve o texto a partir de uma oferta de Minha marca e monta o pedido com quantas pessoas recebem e quanto pode custar. O Compliance confere o texto antes de você ver, quem aprova é você, com o código do app, e quem envia é o RegemCast. Ele só vê números: nunca o nome ou o telefone de alguém.',
    faz: ['Propõe mensagem para um público que já existe no RegemCast', 'Escreve o rascunho do texto, a partir de uma oferta de Minha marca', 'Monta o pedido com quantas pessoas recebem e quanto pode custar'],
    nunca: [
      'Enviar sem a sua aprovação com o código do app',
      'Ver nome ou telefone de cliente',
      'Escrever para quem pediu para sair ou recebeu marketing há pouco',
      'Enviar fora do horário das 9h às 20h',
      'Passar do teto de gasto de mensagens do RegemCast',
      'Enviar o modelo para a análise da Meta no lugar de uma pessoa',
    ],
  },
  // O Social media (P21, aprovado em 21/10/2026) só com as respostas às avaliações. Com os posts ligados, a ficha é a de
  // `fichaDo` (o P21 inteiro).
  social: {
    nome: 'Social media',
    cargo: 'Posts e avaliações',
    icone: 'share',
    modo: 'Aprovação',
    resumo:
      'Sugere a resposta às avaliações do Perfil no Google: para cada avaliação nova sem resposta, escreve uma ou duas sugestões com enfoques diferentes. O Compliance confere o texto antes de alguém ver, e quem aprova é uma pessoa, com o código do app; a de 1 ou 2 estrelas, só o dono. Os posts chegam depois.',
    faz: ['Sugere a resposta às avaliações novas do Perfil no Google', 'Escreve outras sugestões quando alguém pede'],
    nunca: ['Publicar sem a aprovação de uma pessoa, com o código do app', 'Prometer desconto, brinde ou reembolso numa resposta', 'Citar o nome de quem avaliou', 'Aprovar a resposta a 1 ou 2 estrelas: só o dono aprova'],
  },
  trafego: {
    nome: 'Gestor de tráfego',
    cargo: 'Campanhas da Meta e do Google',
    icone: 'megaphone',
    modo: 'Sombra',
    resumo:
      'Em sombra: todo dia, depois da leitura da manhã, registra o que faria em cada campanha (pausar, reduzir ou aumentar a verba), sem mexer em nada. Depois olha o que você fez e compara o resultado. É assim que ele junta prova para um dia poder fazer mais.',
    faz: ['Registra o que faria e compara com o que você fez'],
    nunca: ['Pausar, mudar verba ou criar campanha'],
  },
};

/**
 * Os trabalhos do Social media que a Liame ligou para a empresa (`works_on`, A6 · Z6, os posts, parte 3): os posts, as
 * respostas, os dois ou nenhum (ainda não ligado, quando a ficha mostra o P21 inteiro). Sem a lista (a API de antes),
 * só as respostas.
 */
export function trabalhosDoSocial(m: Pick<TeamMember, 'works_on'>): { posts: boolean; respostas: boolean } {
  const w = m.works_on;
  if (!w) return { posts: false, respostas: true };
  if (w.length === 0) return { posts: true, respostas: true };
  return { posts: w.includes('posts'), respostas: w.includes('respostas') };
}

/**
 * A ficha de um funcionário. O Social media com os posts ligados é a do P21 (o post de cada dia da pauta), com a
 * resposta às avaliações só quando ela também está ligada. O canal e a hora são os de agora: o Instagram e a Página do
 * Facebook, às 19h do dia (D-A6-60).
 */
export function fichaDo(chave: ChaveDoMembro, m: Pick<TeamMember, 'works_on'> | undefined): Ficha {
  const f = FICHAS[chave];
  if (chave !== 'social' || !m) return f;
  const { posts, respostas } = trabalhosDoSocial(m);
  if (!posts) return f;
  return {
    ...f,
    resumo: `Transforma o item da pauta da semana em post: escreve o texto de cada canal (o Instagram e a Página do Facebook, os que estiverem conectados) e escolhe a foto entre as Fotos da empresa, para as 19h do dia.${respostas ? ' Também propõe a resposta às avaliações do Google.' : ''} O Compliance confere o texto antes de você ver, quem aprova é você, com o código do app, e o Liame publica na hora marcada.`,
    faz: [
      'Transforma o item da pauta da semana em post, com o texto de cada canal',
      'Escolhe a foto entre as Fotos da empresa e marca o post para as 19h do dia',
      ...(respostas ? ['Propõe a resposta às avaliações do Google'] : []),
    ],
    nunca: [
      'Publicar sem a sua aprovação com o código do app',
      'Criar imagem com IA ou usar foto que não seja das Fotos da empresa',
      ...(respostas ? ['Prometer desconto, brinde ou reembolso numa resposta', 'Citar o nome de quem avaliou', 'Aprovar a resposta a 1 ou 2 estrelas: só o dono aprova'] : []),
      'Publicar fora das 8h às 22h',
    ],
  };
}

/** O dia de um post na frase: "sexta, 31/10". */
export function diaDoPost(dia: string): string {
  return `${DIAS_LONGOS[diaDaSemana(dia)]}, ${diaMesDe(dia)}`;
}

export const ORDEM: ChaveDoMembro[] = ['lia', 'analista', 'relatorios', 'compliance', 'estrategista', 'pesquisador', 'criativo', 'crm', 'social', 'trafego'];

/** "do Analista de dados", "de Relatórios": o funcionário na frase. */
const DO_MEMBRO: Record<ChaveDoMembro, string> = {
  lia: 'da LIA',
  analista: 'do Analista de dados',
  relatorios: 'de Relatórios',
  compliance: 'do Compliance',
  estrategista: 'do Estrategista',
  pesquisador: 'do Pesquisador',
  criativo: 'do Criativo',
  crm: 'do CRM e mensageria',
  social: 'do Social media',
  trafego: 'do Gestor de tráfego',
};

/**
 * "Conversar sobre ele" (protótipo P7): a pergunta que abre a conversa com a LIA, já sobre o trabalho do funcionário.
 * A LIA responde lendo Sua equipe (a leitura `equipe_trabalho`), com os mesmos números desta tela.
 */
export function perguntaSobre(chave: ChaveDoMembro): string {
  return `Quero falar sobre o trabalho ${DO_MEMBRO[chave]}: o que ele fez este mês?`;
}

/**
 * O botão "Conversar sobre ele" aparece para quem conversa com a LIA, quando ela está trabalhando nesta marca. Sobre
 * a própria LIA não há o que perguntar por aqui: a conversa com ela é o botão do topo. No Criativo, o botão é o
 * atalho "Abrir Criativos" (P12), no CRM e mensageria, "Abrir Mensagens" (P16), e no Social media, "Abrir Avaliações"
 * (no P21 é "Abrir a Agenda", que chega com os posts): o trabalho de cada um está lá.
 */
export function podeConversarSobre(chave: ChaveDoMembro, t: TeamResponse, conversaDisponivel: boolean): boolean {
  return (
    chave !== 'lia' && chave !== 'criativo' && chave !== 'crm' && chave !== 'social' && conversaDisponivel && t.ai.enabled && t.members.some((m) => m.key === 'lia' && m.status === 'ativo')
  );
}

export const ehMembro = (chave: string): chave is ChaveDoMembro => (ORDEM as string[]).includes(chave);

/** Os funcionários das fases seguintes do roadmap: aparecem na lista, sem trabalhar ainda. */
export const PROXIMAS_FASES: Array<{ chave: string; nome: string; cargo: string; icone: NomeIcone; fase: string; resumo: string }> = [
  { chave: 'cro', nome: 'CRO e páginas', cargo: 'Páginas e funil', icone: 'target', fase: 'A8', resumo: 'Páginas e formulários que levam ao pedido.' },
];

// ------------------------------------------------------------------ situação, modo e grupos

export interface Selo {
  rotulo: string;
  classe: string;
  /** O selo leva a bolinha da situação. */
  ponto: boolean;
}

/** Atendem na hora, quando alguém pede: ficam "Online" enquanto estão ligados. */
const SEMPRE_A_POSTOS: string[] = ['lia', 'analista', 'compliance'];

export function situacaoDo(m: TeamMember): Selo {
  switch (m.status) {
    case 'desligado_pela_liame':
      return { rotulo: 'Desligado pela Liame', classe: 'st st--off', ponto: false };
    case 'parado':
      return { rotulo: 'Parado', classe: 'st st--pausado', ponto: true };
    case 'desligado':
      return { rotulo: 'Desligado', classe: 'st st--off', ponto: true };
    case 'sombra':
      return { rotulo: 'Em sombra', classe: 'st st--sombra', ponto: true };
    default:
      if (m.working_now) return { rotulo: 'Trabalhando', classe: 'st st--trabalhando', ponto: true };
      if (SEMPRE_A_POSTOS.includes(m.key)) return { rotulo: 'Online', classe: 'st st--online', ponto: true };
      return { rotulo: 'Em espera', classe: 'st st--espera', ponto: true };
  }
}

const desligado = (m: TeamMember) => m.status === 'desligado' || m.status === 'desligado_pela_liame';

/**
 * O Criativo que a Liame ainda não ligou para a empresa (P12): a IA está ligada e a chave dele, não. Fica com os
 * desligados, sem botão de ligar. Com a IA inteira desligada, ele segue como os outros funcionários de IA.
 */
export const criativoNaoLigado = (m: TeamMember, t: Pick<TeamResponse, 'ai'>): boolean => m.key === 'criativo' && m.status === 'desligado_pela_liame' && t.ai.enabled;

/** O CRM e mensageria que a Liame ainda não ligou para a empresa (P16): o mesmo caso, com a chave dele e as do envio de mensagens. */
export const crmNaoLigado = (m: TeamMember, t: Pick<TeamResponse, 'ai'>): boolean => m.key === 'crm' && m.status === 'desligado_pela_liame' && t.ai.enabled;

/** O Social media que a Liame ainda não ligou para a empresa (P21): o mesmo caso, com a função das sugestões e a resposta pelo Liame. */
export const socialNaoLigado = (m: TeamMember, t: Pick<TeamResponse, 'ai'>): boolean => m.key === 'social' && m.status === 'desligado_pela_liame' && t.ai.enabled;

/** O funcionário que tem chave própria e ainda não foi ligado pela Liame: fica com os desligados, sem botão de ligar. */
export const aindaNaoLigado = (m: TeamMember, t: Pick<TeamResponse, 'ai'>): boolean => criativoNaoLigado(m, t) || crmNaoLigado(m, t) || socialNaoLigado(m, t);

/** O selo "Modo": como ele trabalha. O Gestor de tráfego mostra "Sombra e Sugerir" quando alguma ação já foi promovida. */
export function modoDo(m: TeamMember, autonomia: AutonomyItem[] | null): { rotulo: string; classe: string } {
  if (desligado(m)) return { rotulo: 'Desligado', classe: 'modo-chip modo-chip--off' };
  const ficha = ehMembro(m.key) ? FICHAS[m.key] : null;
  if (m.key === 'trafego') {
    // Com o modo Aprovação (P11), o modo é de cada conta e de cada ação: a lista está na ficha dele.
    if ((autonomia ?? []).some((a) => a.approval !== undefined)) return { rotulo: 'por conta e ação', classe: 'modo-chip' };
    const sugere = (autonomia ?? []).some((a) => a.mode === 'SUGGEST');
    return sugere ? { rotulo: 'Sombra e Sugerir', classe: 'modo-chip modo-chip--sugerir' } : { rotulo: 'Sombra', classe: 'modo-chip modo-chip--sombra' };
  }
  const classe = m.key === 'estrategista' ? 'modo-chip modo-chip--sugerir' : m.key === 'relatorios' ? 'modo-chip modo-chip--auto' : 'modo-chip';
  return { rotulo: ficha?.modo ?? 'Ativo', classe };
}

export interface Grupos {
  ativos: TeamMember[];
  sombra: TeamMember[];
  desligados: TeamMember[];
}

/** Os grupos da lista, na ordem do protótipo. O que a tela não conhece (funcionário novo no servidor) fica de fora. */
export function gruposDa(t: TeamResponse, comAprovacao = false): Grupos {
  const conhecidos = ORDEM.map((k) => t.members.find((m) => m.key === k)).filter((m): m is TeamMember => m !== undefined);
  // Com o modo Aprovação (P11), o Gestor de tráfego já faz mais do que registrar: fica com os que trabalham para a pessoa.
  const emSombra = (m: TeamMember) => m.key === 'trafego' && !comAprovacao;
  return {
    ativos: conhecidos.filter((m) => !emSombra(m) && m.status !== 'desligado' && !aindaNaoLigado(m, t)),
    sombra: conhecidos.filter((m) => emSombra(m) && m.status !== 'desligado'),
    desligados: conhecidos.filter((m) => m.status === 'desligado' || aindaNaoLigado(m, t)),
  };
}

/** A linha de baixo de cada funcionário na lista: o que ele fez no mês, ou o que faz. */
export function atividadeDo(m: TeamMember, mes: string, agora: Date): string {
  if (m.status === 'desligado') return m.paused ? `Desligado ${m.paused.by ? `por ${m.paused.by.name} ` : ''}${quandoNaFrase(m.paused.at, agora)}` : 'Desligado nesta marca';
  if (m.status === 'desligado_pela_liame') return m.key === 'criativo' || m.key === 'crm' || m.key === 'social' ? 'Ainda não ligado para esta empresa' : ehMembro(m.key) ? FICHAS[m.key].cargo : m.key;
  if (m.status === 'parado') return 'Parado com a equipe';
  switch (m.key) {
    case 'lia':
      return numero(m, 'respostas') > 0n ? `Respondeu ${vezes(numero(m, 'respostas'), 'pergunta', 'perguntas')} em ${mes}` : 'Conversa com quem tem acesso';
    case 'analista':
      return numero(m, 'explicacoes') > 0n ? `Explicou ${vezes(numero(m, 'explicacoes'), 'número', 'números')} em ${mes}` : 'Explica os números quando você pede';
    case 'relatorios':
      return numero(m, 'revisoes') > 0n ? `${vezes(numero(m, 'revisoes'), 'revisão', 'revisões')} em ${mes}; a próxima sai na segunda-feira` : 'Próxima revisão: segunda-feira de manhã';
    case 'compliance': {
      const conferidos = numero(m, 'textos_conferidos');
      return conferidos > 0n ? `Conferiu ${vezes(conferidos, 'texto', 'textos')} em ${mes} e barrou ${inteiro(numero(m, 'textos_barrados'))}` : 'Confere todo texto feito por IA';
    }
    case 'estrategista':
      if (m.working_now) return 'Montando um plano';
      if (numero(m, 'planos_esperando') > 0n) return `${vezes(numero(m, 'planos_esperando'), 'plano espera', 'planos esperam')} você`;
      return 'Monta planos quando você pede';
    case 'pesquisador':
      if (m.working_now) return 'Lendo uma página';
      return numero(m, 'paginas_lidas') > 0n ? `Leu ${vezes(numero(m, 'paginas_lidas'), 'página', 'páginas')} em ${mes}` : 'Lê as páginas que você informar';
    case 'criativo': {
      const esperam = numero(m, 'pecas_esperando');
      const eEsperam = esperam > 0n ? `; ${vezes(esperam, 'espera', 'esperam')} você` : '';
      if (m.working_now) return m.in_progress?.count ? `Escrevendo ${vezes(m.in_progress.count, 'peça', 'peças')}` : 'Escrevendo outra versão de uma peça';
      if (m.blocked_by === 'sem_oferta') return 'Espera a primeira oferta em Minha marca';
      if (m.blocked_by === 'limite_de_ia_do_dia') return `O limite de IA de hoje acabou${eEsperam}`;
      if (m.blocked_by === 'limite_de_ia_do_mes') return `O limite de IA do mês acabou${eEsperam}`;
      if (numero(m, 'pecas_hoje') > 0n) return `Escreveu ${vezes(numero(m, 'pecas_hoje'), 'peça', 'peças')} hoje${eEsperam}`;
      if (esperam > 0n) return `${vezes(esperam, 'peça espera', 'peças esperam')} você`;
      return numero(m, 'pecas_escritas') > 0n ? `Escreveu ${vezes(numero(m, 'pecas_escritas'), 'peça', 'peças')} em ${mes}` : `Sem pedido de peça em ${mes}`;
    }
    case 'crm': {
      const esperam = numero(m, 'mensagens_esperando');
      const eEsperam = esperam > 0n ? `; ${vezes(esperam, 'mensagem espera', 'mensagens esperam')} você` : '';
      if (m.blocked_by === 'sem_regemcast') return 'Espera a conexão com o RegemCast';
      if (m.working_now && m.in_progress) return `Preparando uma proposta de ${motivoDaProposta(m.in_progress.kind)}${eEsperam}`;
      if (esperam > 0n) return `${vezes(esperam, 'mensagem espera', 'mensagens esperam')} a sua decisão`;
      if (m.blocked_by === 'modelo_sem_envio') return 'O rascunho do modelo espera o envio para a Meta';
      if (m.blocked_by === 'modelo_em_analise') return 'O modelo da mensagem está em análise na Meta';
      if (m.blocked_by === 'sem_desconto') return 'Espera o desconto do cupom em Mensagens';
      if (m.blocked_by === 'sem_oferta') return 'Espera a primeira oferta em Minha marca';
      return numero(m, 'mensagens_propostas') > 0n ? `Propôs ${vezes(numero(m, 'mensagens_propostas'), 'mensagem', 'mensagens')} em ${mes}` : `Sem proposta de mensagem em ${mes}`;
    }
    case 'social': {
      // "Uma decisão", e não "a sua": a resposta a 1 ou 2 estrelas só o dono aprova, e quem vê a lista nem sempre é ele (V128).
      const esperam = numero(m, 'respostas_esperando');
      const eEsperam = esperam > 0n ? `; ${vezes(esperam, 'resposta espera', 'respostas esperam')} uma decisão` : '';
      // Com os posts ligados (o P21 inteiro), o post é o trabalho principal: o que o segura e o que espera vêm antes.
      if (trabalhosDoSocial(m).posts) {
        const posts = numero(m, 'posts_esperando');
        const ePosts = posts > 0n ? `; ${vezes(posts, 'post espera', 'posts esperam')} a sua decisão` : '';
        if (m.blocked_by === 'sem_rede') return 'Espera uma rede conectada para publicar';
        if (m.blocked_by === 'sem_fotos') return 'Espera as primeiras Fotos da empresa';
        if (m.blocked_by === 'limite_de_ia_do_dia') return `O limite de IA de hoje acabou${ePosts}`;
        if (m.blocked_by === 'limite_de_ia_do_mes') return `O limite de IA do mês acabou${ePosts}`;
        if (m.working_now && m.in_progress?.kind === 'posts' && m.in_progress.count) {
          return `${m.in_progress.count === 1 ? 'Escrevendo o post da pauta' : `Escrevendo os posts de ${vezes(m.in_progress.count, 'dia', 'dias')} da pauta`}${ePosts}`;
        }
        if (m.working_now && m.in_progress?.count) return `Escrevendo as sugestões de ${vezes(m.in_progress.count, 'avaliação', 'avaliações')}${ePosts || eEsperam}`;
        if (posts > 0n) return `${vezes(posts, 'post espera', 'posts esperam')} a sua decisão`;
        if (esperam > 0n) return `${vezes(esperam, 'resposta espera', 'respostas esperam')} uma decisão`;
        if (m.blocked_by === 'sem_pauta') return 'Sem pauta aprovada nesta semana';
        return numero(m, 'posts_propostos') > 0n ? `Propôs ${vezes(numero(m, 'posts_propostos'), 'post', 'posts')} em ${mes}` : `Nenhum post proposto em ${mes}`;
      }
      if (m.blocked_by === 'sem_perfil') return 'Espera uma loja do Perfil no Google conectada';
      if (m.blocked_by === 'limite_de_ia_do_dia') return `O limite de IA de hoje acabou${eEsperam}`;
      if (m.blocked_by === 'limite_de_ia_do_mes') return `O limite de IA do mês acabou${eEsperam}`;
      if (m.working_now && m.in_progress?.count) return `Escrevendo as sugestões de ${vezes(m.in_progress.count, 'avaliação', 'avaliações')}${eEsperam}`;
      if (esperam > 0n) return `${vezes(esperam, 'resposta espera', 'respostas esperam')} uma decisão`;
      return numero(m, 'respostas_propostas') > 0n ? `Sugeriu ${vezes(numero(m, 'respostas_propostas'), 'resposta', 'respostas')} em ${mes}` : `Nenhuma resposta sugerida em ${mes}`;
    }
    case 'trafego':
      return numero(m, 'recomendacoes') > 0n ? `Recomendou ${vezes(numero(m, 'recomendacoes'), 'ação', 'ações')} em ${mes}, sem mexer em nada` : 'Registra o que faria, sem mexer em nada';
    default:
      return '';
  }
}

// ------------------------------------------------------------------ acerto e custo

export interface Numero {
  valor: string;
  rotulo: string;
}

/** O bloco "Acerto": o que foi contado no mês (o Gestor de tráfego usa os blocos da sombra). */
export function acertoDo(m: TeamMember, mes: string): Numero[] {
  const n = (k: string) => inteiro(numero(m, k));
  switch (m.key) {
    case 'lia': {
      const respostas = numero(m, 'respostas');
      return [
        { valor: n('fez_sentido'), rotulo: `de ${vezes(respostas, 'resposta marcada', 'respostas marcadas')} "Fez sentido"` },
        { valor: n('demandas'), rotulo: numero(m, 'demandas') === 1n ? 'demanda aberta' : 'demandas abertas' },
        { valor: n('retiradas_na_conferencia'), rotulo: 'respostas retiradas na conferência' },
      ];
    }
    case 'analista': {
      const total = numero(m, 'explicacoes');
      const bom = numero(m, 'fez_sentido');
      const parte = total > 0n ? ` (${(bom * 100n) / total}%)` : '';
      return [
        { valor: n('fez_sentido'), rotulo: `de ${vezes(total, 'explicação marcada', 'explicações marcadas')} "Fez sentido"${parte}` },
        { valor: n('discordo'), rotulo: '"Discordo", com o motivo' },
        { valor: n('retiradas_na_conferencia'), rotulo: 'respostas retiradas na conferência dos números' },
      ];
    }
    case 'relatorios':
      return [
        { valor: n('revisoes'), rotulo: numero(m, 'revisoes') === 1n ? 'revisão entregue' : 'revisões entregues' },
        { valor: n('com_leitura_da_ia'), rotulo: 'com a leitura da LIA' },
        { valor: n('so_do_sistema'), rotulo: 'saídas sem a leitura da LIA' },
      ];
    case 'compliance':
      return [
        { valor: n('textos_barrados'), rotulo: `${numero(m, 'textos_barrados') === 1n ? 'texto barrado' : 'textos barrados'} em ${mes}` },
        { valor: n('textos_conferidos'), rotulo: numero(m, 'textos_conferidos') === 1n ? 'texto conferido' : 'textos conferidos' },
      ];
    case 'estrategista':
      return [
        { valor: n('planos_aprovados'), rotulo: numero(m, 'planos_aprovados') === 1n ? 'plano aprovado' : 'planos aprovados' },
        { valor: n('planos_recusados'), rotulo: numero(m, 'planos_recusados') === 1n ? 'recusado, com o motivo' : 'recusados, com o motivo' },
        { valor: n('planos_esperando'), rotulo: 'esperando você' },
        { valor: n('em_preparo'), rotulo: 'em preparo' },
      ];
    case 'pesquisador':
      return [
        { valor: n('paginas_lidas'), rotulo: numero(m, 'paginas_lidas') === 1n ? 'página lida' : 'páginas lidas' },
        { valor: n('sugestoes'), rotulo: numero(m, 'sugestoes') === 1n ? 'sugestão para Minha marca' : 'sugestões para Minha marca' },
        { valor: n('recusadas'), rotulo: 'páginas que ele não pôde ler' },
      ];
    case 'criativo': {
      // As peças do mês e, delas, o que a pessoa decidiu; o que espera a decisão e o que a conferência barrou são de agora.
      const [escritas, pedidos, barradas, recusadas] = [numero(m, 'pecas_escritas'), numero(m, 'pedidos'), numero(m, 'pecas_barradas'), numero(m, 'pecas_recusadas')];
      return [
        { valor: n('pecas_escritas'), rotulo: `${escritas === 1n ? 'peça escrita' : 'peças escritas'}${pedidos > 0n ? `, em ${vezes(pedidos, 'pedido', 'pedidos')}` : ''}` },
        { valor: n('pecas_aprovadas'), rotulo: numero(m, 'pecas_aprovadas') === 1n ? 'aprovada por você' : 'aprovadas por você' },
        { valor: n('pecas_esperando'), rotulo: 'esperando a sua decisão' },
        ...(barradas > 0n ? [{ valor: n('pecas_barradas'), rotulo: barradas === 1n ? 'barrada na conferência' : 'barradas na conferência' }] : []),
        ...(recusadas > 0n ? [{ valor: n('pecas_recusadas'), rotulo: recusadas === 1n ? 'recusada por você' : 'recusadas por você' }] : []),
      ];
    }
    case 'crm': {
      // As mensagens que ele propôs no mês e o que as pessoas decidiram delas; o que espera a decisão é de agora.
      const [propostas, enviadas, recusadas, barradas] = [numero(m, 'mensagens_propostas'), numero(m, 'mensagens_enviadas'), numero(m, 'mensagens_recusadas'), numero(m, 'retiradas_na_conferencia')];
      // O rascunho que espera o modelo só aparece quando há: é uma espera de agora, fora do Liame.
      const rascunhos = numero(m, 'rascunhos_esperando_o_modelo');
      return [
        { valor: n('mensagens_propostas'), rotulo: propostas === 1n ? 'mensagem proposta' : 'mensagens propostas' },
        { valor: n('mensagens_enviadas'), rotulo: enviadas === 1n ? 'aprovada e enviada' : 'aprovadas e enviadas' },
        { valor: n('mensagens_esperando'), rotulo: 'esperando a sua decisão' },
        ...(rascunhos > 0n ? [{ valor: n('rascunhos_esperando_o_modelo'), rotulo: rascunhos === 1n ? 'rascunho esperando o modelo' : 'rascunhos esperando o modelo' }] : []),
        { valor: n('retiradas_na_conferencia'), rotulo: barradas === 1n ? 'barrada na conferência' : 'barradas na conferência' },
        ...(recusadas > 0n ? [{ valor: n('mensagens_recusadas'), rotulo: recusadas === 1n ? 'recusada por você' : 'recusadas por você' }] : []),
      ];
    }
    case 'social': {
      // Com os posts ligados (P21): os posts do mês e o que as pessoas decidiram deles, o que espera agora e, com as
      // respostas também ligadas, quantas ele propôs.
      const { posts, respostas } = trabalhosDoSocial(m);
      if (posts) {
        const [propostos, publicados, recusados, barrados, sugeridas] = [
          numero(m, 'posts_propostos'),
          numero(m, 'posts_publicados'),
          numero(m, 'posts_recusados'),
          numero(m, 'posts_barrados'),
          numero(m, 'respostas_propostas'),
        ];
        return [
          { valor: n('posts_propostos'), rotulo: propostos === 1n ? 'post proposto' : 'posts propostos' },
          { valor: n('posts_publicados'), rotulo: publicados === 1n ? 'aprovado e publicado' : 'aprovados e publicados' },
          { valor: n('posts_esperando'), rotulo: 'esperando a sua decisão' },
          ...(barrados > 0n ? [{ valor: n('posts_barrados'), rotulo: barrados === 1n ? 'dia barrado na conferência' : 'dias barrados na conferência' }] : []),
          ...(recusados > 0n ? [{ valor: n('posts_recusados'), rotulo: recusados === 1n ? 'recusado por você' : 'recusados por você' }] : []),
          ...(respostas ? [{ valor: n('respostas_propostas'), rotulo: sugeridas === 1n ? 'resposta a avaliação proposta' : 'respostas a avaliações propostas' }] : []),
        ];
      }
      // As respostas que ele sugeriu no mês e o que as pessoas decidiram delas; o que espera a decisão é de agora. Sem
      // "você": a de 1 ou 2 estrelas só o dono decide (V128).
      const [propostas, aprovadas, recusadas, barradas] = [numero(m, 'respostas_propostas'), numero(m, 'respostas_aprovadas'), numero(m, 'respostas_recusadas'), numero(m, 'sugestoes_barradas')];
      return [
        { valor: n('respostas_propostas'), rotulo: propostas === 1n ? 'resposta sugerida' : 'respostas sugeridas' },
        { valor: n('respostas_aprovadas'), rotulo: aprovadas === 1n ? 'aprovada e enviada ao Google' : 'aprovadas e enviadas ao Google' },
        { valor: n('respostas_esperando'), rotulo: 'esperando uma decisão' },
        ...(barradas > 0n ? [{ valor: n('sugestoes_barradas'), rotulo: barradas === 1n ? 'avaliação com as sugestões barradas' : 'avaliações com as sugestões barradas' }] : []),
        ...(recusadas > 0n ? [{ valor: n('respostas_recusadas'), rotulo: recusadas === 1n ? 'recusada' : 'recusadas' }] : []),
      ];
    }
    default:
      return [];
  }
}

/** O que foi contado junto do custo: "52 explicações", "3 planos". */
function feitosDo(m: TeamMember): string {
  switch (m.key) {
    case 'lia':
      return vezes(numero(m, 'respostas'), 'resposta', 'respostas');
    case 'analista':
      return vezes(numero(m, 'explicacoes'), 'explicação', 'explicações');
    case 'relatorios':
      return vezes(numero(m, 'revisoes'), 'revisão', 'revisões');
    case 'estrategista':
      return vezes(numero(m, 'planos_aprovados') + numero(m, 'planos_recusados') + numero(m, 'planos_esperando'), 'plano', 'planos');
    case 'pesquisador':
      return vezes(numero(m, 'paginas_lidas'), 'página lida', 'páginas lidas');
    case 'criativo': {
      const [pedidos, refeitas] = [numero(m, 'pedidos'), numero(m, 'versoes_refeitas')];
      if (pedidos === 0n && refeitas === 0n) return 'ele só custa quando alguém pede';
      return [pedidos > 0n ? vezes(pedidos, 'pedido', 'pedidos') : null, refeitas > 0n ? vezes(refeitas, 'versão refeita', 'versões refeitas') : null].filter((x) => x !== null).join(' e ');
    }
    case 'crm': {
      const propostas = numero(m, 'mensagens_propostas');
      return propostas === 0n ? 'ele só custa quando escreve' : `custo de IA para escrever ${vezes(propostas, 'mensagem', 'mensagens')}`;
    }
    case 'social': {
      const propostas = numero(m, 'respostas_propostas');
      if (trabalhosDoSocial(m).posts) {
        const posts = numero(m, 'posts_propostos');
        if (posts === 0n && propostas === 0n) return 'ele só custa quando escreve';
        return `custo de IA para escrever ${[posts > 0n ? vezes(posts, 'post', 'posts') : null, propostas > 0n ? vezes(propostas, 'resposta', 'respostas') : null].filter((x) => x !== null).join(' e ')}`;
      }
      return propostas === 0n ? 'ele só custa quando escreve' : `custo de IA para sugerir ${vezes(propostas, 'resposta', 'respostas')}`;
    }
    default:
      return 'custo de IA';
  }
}

/** O bloco "Custo em <mês>": o valor (em reais pela cotação, ou em dólar) e o que foi feito com ele. */
export function custoDo(m: TeamMember, t: TeamResponse): Numero {
  if (m.key === 'compliance') {
    // As regras de texto rodam no código, sem custo. Com o revisor de IA ligado para a empresa, o custo é o dele.
    return m.cost.calls > 0
      ? { valor: custoNaTela(m.cost.usd_micros, t.usd_brl), rotulo: `${vezes(m.cost.calls, 'chamada', 'chamadas')} ao revisor de IA; as regras rodam no código` }
      : { valor: custoNaTela('0', t.usd_brl), rotulo: 'as regras rodam no código' };
  }
  if (m.key === 'trafego') return { valor: custoNaTela('0', t.usd_brl), rotulo: 'nesta fase, as recomendações são por regra' };
  return { valor: custoNaTela(m.cost.usd_micros, t.usd_brl), rotulo: feitosDo(m) };
}

/** O selo do topo: "IA em outubro: R$ 22,67 de R$ 104,48". */
export function seloDaIa(t: TeamResponse): string {
  return `IA em ${mesDe(t.month.from)}: ${custoNaTela(t.ai.spent_usd_micros, t.usd_brl)} de ${custoNaTela(t.ai.ceiling_usd_micros, t.usd_brl)}`;
}

// ------------------------------------------------------------------ o Criativo: o que acontece agora

export interface AgoraDoCriativo {
  /** A faixa de cima: por que ele não pode escrever agora. */
  faixa: { tipo: 'acao' | 'atencao'; icone: NomeIcone; titulo: string; texto: string; marca: boolean } | null;
  /** O bloco: o que ele está escrevendo, o que espera a pessoa, ou que ele só trabalha a pedido. */
  bloco: { titulo: string; frase: Array<{ texto: string; forte?: boolean }> } | null;
}

/**
 * O que a ficha do Criativo diz de agora (P12). Ele só trabalha quando alguém pede: a ficha diz o que está escrevendo,
 * o que espera a decisão da pessoa e, quando ele não pode escrever, por quê. Não ligado pela Liame, não há o que dizer.
 */
export function agoraDoCriativo(m: TeamMember, t: TeamResponse, agora: Date): AgoraDoCriativo {
  if (m.status === 'desligado_pela_liame') return { faixa: null, bloco: null };
  const mes = mesDe(t.month.from);
  if (m.blocked_by === 'sem_oferta') {
    return {
      faixa: { tipo: 'acao', icone: 'info', titulo: 'Minha marca ainda não tem oferta', texto: 'O Criativo parte de uma oferta de lá: o nome, o que é e o preço que uma pessoa conferiu. Ele não inventa oferta nem preço.', marca: true },
      bloco: null,
    };
  }
  const doMes = m.blocked_by === 'limite_de_ia_do_mes';
  const faixa: AgoraDoCriativo['faixa'] =
    m.blocked_by === 'limite_de_ia_do_dia' || doMes
      ? {
          tipo: 'atencao',
          icone: 'alert',
          titulo: doMes ? `O limite de uso de IA de ${mes} foi atingido` : 'O limite de uso de IA de hoje foi atingido',
          texto: `Pedir peça nova ou outra versão volta ${doMes ? 'quando o mês virar' : 'amanhã'}. As peças que já existem seguem em Criativos, para decidir.`,
          marca: false,
        }
      : null;
  const [esperam, barradas, escritas] = [numero(m, 'pecas_esperando'), numero(m, 'pecas_barradas'), numero(m, 'pecas_escritas')];
  if (m.working_now && m.in_progress) {
    const p = m.in_progress;
    const quem = p.by ? ` por ${p.by.name}` : '';
    const quando = quandoNaFrase(p.since, agora);
    const frase = p.count
      ? [
          { texto: 'Está escrevendo ' },
          { texto: vezes(p.count, 'peça', 'peças'), forte: true },
          { texto: `${p.subject ? ` para a oferta “${p.subject}”` : ''}, ${p.count === 1 ? 'pedida' : 'pedidas'}${quem} ${quando}. ${p.count === 1 ? 'Ela aparece em Criativos já conferida' : 'Elas aparecem em Criativos já conferidas'}.` },
        ]
      : [{ texto: 'Está escrevendo ' }, { texto: 'outra versão de uma peça', forte: true }, { texto: `, pedida${quem} ${quando}. Ela aparece em Criativos já conferida.` }];
    return { faixa, bloco: { titulo: 'Agora', frase } };
  }
  if (esperam > 0n || barradas > 0n) {
    const oQueFazer = 'dá para editar o texto, pedir outra ou recusar.';
    const frase =
      esperam > 0n
        ? [
            { texto: `${vezes(esperam, 'peça passou', 'peças passaram')} na conferência`, forte: true },
            { texto: ` e ${esperam === 1n ? 'espera' : 'esperam'} a sua decisão.${barradas > 0n ? ` ${vezes(barradas, 'foi barrada', 'foram barradas')}: ${oQueFazer}` : ''}` },
          ]
        : [{ texto: `${vezes(barradas, 'peça foi barrada', 'peças foram barradas')} na conferência`, forte: true }, { texto: `: ${oQueFazer}` }];
    return { faixa, bloco: { titulo: 'Esperando você', frase } };
  }
  if (escritas > 0n) return { faixa, bloco: { titulo: 'Nada esperando você', frase: [{ texto: `As peças de ${mes} já foram decididas. Para pedir outra, abra Criativos.` }] } };
  return {
    faixa,
    bloco: { titulo: 'Ele só trabalha quando alguém pede', frase: [{ texto: `Nenhum pedido de peça em ${mes}. Quem opera campanhas pede uma peça em Criativos, para uma oferta de Minha marca.` }] },
  };
}

// ------------------------------------------------------------------ o CRM e mensageria: o que acontece agora

export interface AgoraDoCrm {
  /**
   * A faixa de cima: por que ele não tem como seguir agora. `acao`: falta algo que a pessoa resolve no Liame, com o
   * caminho (`destino`); `atencao`: a espera é fora do Liame (o modelo, no RegemCast e na Meta), sem caminho aqui.
   */
  faixa: { tipo: 'acao' | 'atencao'; icone: NomeIcone; titulo: string; texto: string; destino: { href: string; rotulo: string } | null } | null;
  /** O bloco: o que ele faz agora, o que espera a pessoa, ou que nada espera. `aprovacoes`: leva o atalho para Aprovações. */
  bloco: { titulo: string; frase: Array<{ texto: string; forte?: boolean }>; aprovacoes: boolean } | null;
}

/** Por que a mensagem existe (`in_progress.kind`), como a ficha escreve. O que a tela não conhece vira "mensagem". */
const MOTIVO_DA_PROPOSTA: Record<string, string> = { promocao: 'promoção', volte_a_pedir: 'volte a pedir' };
const motivoDaProposta = (kind: string | null | undefined): string => MOTIVO_DA_PROPOSTA[kind ?? ''] ?? 'mensagem';

/**
 * O que a ficha do CRM e mensageria diz de agora (P16). Toda mensagem dele é um pedido em Aprovações: a ficha diz o
 * que ele prepara, o rascunho que espera o modelo ser aprovado pela Meta, quantos pedidos esperam a decisão e, quando
 * ele não tem como propor (sem o RegemCast, sem o desconto do cupom, sem oferta), por quê, com o caminho que resolve.
 * Não ligado pela Liame, não há o que dizer.
 */
export function agoraDoCrm(m: TeamMember, t: TeamResponse): AgoraDoCrm {
  if (m.status === 'desligado_pela_liame') return { faixa: null, bloco: null };
  const mes = mesDe(t.month.from);
  const esperam = numero(m, 'mensagens_esperando');
  // O pedido que espera a decisão nunca some da ficha: quando o bloco fala de outra coisa, ele entra como frase a mais.
  const eEsperam = esperam > 0n ? [{ texto: ` ${vezes(esperam, 'mensagem espera', 'mensagens esperam')} a sua decisão em Aprovações.` }] : [];
  const esperandoVoce: AgoraDoCrm['bloco'] =
    esperam > 0n
      ? {
          titulo: 'Esperando você',
          frase: [{ texto: `${vezes(esperam, 'mensagem espera', 'mensagens esperam')} a sua decisão`, forte: true }, { texto: ' em Aprovações. Lá você vê o texto, quem recebe, quando sai e quanto pode custar.' }],
          aprovacoes: true,
        }
      : null;
  const andamento = m.in_progress ?? null;
  const pessoas = andamento?.count ? `, para ${vezes(andamento.count, 'pessoa', 'pessoas')}` : '';
  if (m.working_now && andamento) {
    return {
      faixa: null,
      bloco: {
        titulo: 'Agora',
        frase: [
          { texto: 'Está preparando uma proposta de ' },
          { texto: motivoDaProposta(andamento.kind), forte: true },
          {
            texto: `${andamento.subject ? ` da oferta “${andamento.subject}”` : ''}${pessoas}: escreve o texto, que passa pela conferência, e deixa o rascunho do modelo no RegemCast. Com o modelo aprovado pela Meta, o pedido chega em Aprovações.`,
          },
          ...eEsperam,
        ],
        aprovacoes: esperam > 0n,
      },
    };
  }
  if (m.blocked_by === 'modelo_sem_envio' || m.blocked_by === 'modelo_em_analise') {
    const enviado = m.blocked_by === 'modelo_em_analise';
    const doModelo = andamento?.subject ? `O modelo de “${andamento.subject}”` : 'O modelo da mensagem';
    const oRascunho = andamento?.subject ? [{ texto: 'O rascunho de ' }, { texto: `“${andamento.subject}”`, forte: true }] : [{ texto: 'O rascunho da mensagem' }];
    return {
      faixa: {
        tipo: 'atencao',
        icone: 'clock',
        titulo: enviado ? `${doModelo} está em análise na Meta` : `${doModelo} ainda não foi enviado para a análise da Meta`,
        texto: enviado
          ? 'Uma pessoa já enviou o modelo para a Meta, que ainda analisa. Só com o modelo aprovado ele consegue montar o pedido de envio.'
          : 'Ele escreveu o rascunho, e o Compliance conferiu. Quem envia o modelo para a Meta é uma pessoa, no RegemCast. Só com o modelo aprovado ele consegue montar o pedido de envio.',
        destino: null,
      },
      // O que espera a decisão da pessoa vem antes: é o que ela resolve no Liame. A faixa de cima já fala do modelo.
      bloco: esperandoVoce ?? {
        titulo: 'Esperando o modelo',
        frase: [...oRascunho, { texto: `${enviado ? ' foi enviado para a Meta' : ' está pronto no RegemCast'}. Depois que a Meta aprovar o modelo, ele monta o pedido de envio, que chega em Aprovações.` }],
        aprovacoes: false,
      },
    };
  }
  if (m.blocked_by === 'sem_regemcast') {
    return {
      faixa: {
        tipo: 'acao',
        icone: 'plug',
        titulo: 'O RegemCast não está conectado',
        texto: 'É o RegemCast que envia as mensagens e guarda os contatos. Sem ele, o CRM e mensageria não tem para quem propor.',
        destino: { href: '/contas', rotulo: 'Abrir Contas conectadas' },
      },
      bloco: null,
    };
  }
  if (m.blocked_by === 'sem_desconto') {
    return {
      // Pelo desenho da faixa da oferta (protótipo P15, parte D), com o título da faixa de Mensagens. Quem define o
      // desconto é o Dono ou o Administrador, e quem vê esta ficha nem sempre é um deles: a frase vale para todos.
      faixa: {
        tipo: 'acao',
        icone: 'ticket',
        titulo: 'Falta definir o desconto do cupom das mensagens',
        texto: 'Cada mensagem leva um cupom só dela, e o desconto dele é definido uma vez pelo Dono ou pelo Administrador, em Mensagens. Sem isso, o CRM e mensageria não propõe mensagem.',
        destino: { href: '/mensagens', rotulo: 'Abrir Mensagens' },
      },
      // O pedido que já espera a decisão segue à vista, como na falta da oferta.
      bloco: esperandoVoce,
    };
  }
  if (m.blocked_by === 'sem_oferta') {
    return {
      faixa: {
        tipo: 'acao',
        icone: 'info',
        titulo: 'Minha marca ainda não tem oferta',
        texto: 'Para uma promoção, ele parte de uma oferta de lá: o nome, o que é e o preço que uma pessoa conferiu. Ele não inventa oferta nem preço.',
        destino: { href: '/marca', rotulo: 'Abrir Minha marca' },
      },
      // O pedido que já espera a decisão (um "volte a pedir", que não precisa de oferta) segue à vista.
      bloco: esperandoVoce,
    };
  }
  if (esperandoVoce) return { faixa: null, bloco: esperandoVoce };
  if (numero(m, 'mensagens_propostas') > 0n) {
    return { faixa: null, bloco: { titulo: 'Nada esperando você', frase: [{ texto: `As mensagens de ${mes} já foram decididas. O que foi enviado e o que trouxe está em Mensagens.` }], aprovacoes: false } };
  }
  return { faixa: null, bloco: { titulo: 'Nenhuma proposta ainda', frase: [{ texto: `Nenhuma proposta de mensagem em ${mes}. Quando ele propuser uma, ela chega em Aprovações.` }], aprovacoes: false } };
}

/**
 * "O que as mensagens trouxeram" (P16): os pedidos confirmados no caixa com o cupom das mensagens do mês e o valor
 * deles. Nulo enquanto nenhuma mensagem do mês foi enviada. O custo de cada envio é cobrado pela Meta e fica no
 * RegemCast: a tela Mensagens o mostra, mensagem por mensagem.
 */
export function trouxeDoCrm(m: TeamMember): Numero[] | null {
  if (numero(m, 'mensagens_enviadas') === 0n) return null;
  const pedidos = numero(m, 'pedidos_com_cupom');
  return [
    { valor: inteiro(pedidos), rotulo: pedidos === 1n ? 'pedido com o cupom das mensagens' : 'pedidos com o cupom das mensagens' },
    { valor: reaisDeMicros(numero(m, 'caixa_com_cupom')), rotulo: 'confirmados no caixa' },
  ];
}

// ------------------------------------------------------------------ o Social media: o que acontece agora

/** O mesmo desenho do CRM e mensageria: a faixa de cima, com o caminho quando a pessoa resolve no Liame, e o bloco. */
export type AgoraDoSocial = AgoraDoCrm;

/**
 * O que a ficha do Social media diz de agora (P21, sem os posts). Toda resposta dele é um pedido em Aprovações: a ficha
 * diz as avaliações na fila dele, quantos pedidos esperam uma decisão e, quando ele não tem como sugerir (sem a loja do
 * Perfil, no limite de IA), por quê, com o caminho que resolve. "Uma decisão", e não "a sua": a de 1 ou 2 estrelas só o
 * dono aprova, e quem vê a ficha nem sempre é ele (V128). Não ligado pela Liame, não há o que dizer.
 */
export function agoraDoSocial(m: TeamMember, t: TeamResponse, agora: Date): AgoraDoSocial {
  if (m.status === 'desligado_pela_liame') return { faixa: null, bloco: null };
  if (trabalhosDoSocial(m).posts) return agoraDosPosts(m, t, agora);
  const mes = mesDe(t.month.from);
  const esperam = numero(m, 'respostas_esperando');
  // O pedido que espera a decisão nunca some da ficha: quando o bloco fala de outra coisa, ele entra como frase a mais.
  const eEsperam = esperam > 0n ? [{ texto: ` ${vezes(esperam, 'resposta espera', 'respostas esperam')} uma decisão em Aprovações.` }] : [];
  const esperandoDecisao: AgoraDoSocial['bloco'] =
    esperam > 0n
      ? {
          titulo: 'Esperando uma decisão',
          frase: [
            { texto: `${vezes(esperam, 'resposta espera', 'respostas esperam')} uma decisão`, forte: true },
            { texto: ' em Aprovações. Lá, quem decide vê a avaliação e as sugestões, escolhe uma, ajusta se quiser e aprova com o código do app; a de 1 ou 2 estrelas, só o dono.' },
          ],
          aprovacoes: true,
        }
      : null;
  const fila = m.in_progress ?? null;
  if (m.blocked_by === 'sem_perfil') {
    return {
      faixa: {
        tipo: 'acao',
        icone: 'plug',
        titulo: 'Nenhuma loja do Perfil no Google conectada',
        texto: 'O Social media sugere a resposta às avaliações do Perfil no Google desta marca. Sem uma loja conectada, não há avaliação para ele responder.',
        destino: { href: '/contas', rotulo: 'Abrir Contas conectadas' },
      },
      bloco: esperandoDecisao,
    };
  }
  if (m.blocked_by === 'limite_de_ia_do_dia' || m.blocked_by === 'limite_de_ia_do_mes') {
    const doMes = m.blocked_by === 'limite_de_ia_do_mes';
    const naFila = fila?.count ? `${vezes(fila.count, 'avaliação espera', 'avaliações esperam')} as sugestões dele, que ficam para ` : 'As sugestões ficam para ';
    return {
      faixa: {
        tipo: 'atencao',
        icone: 'alert',
        titulo: doMes ? `O limite de uso de IA de ${mes} foi atingido` : 'O limite de uso de IA de hoje foi atingido',
        texto: `${naFila}${doMes ? 'quando o mês virar' : 'amanhã'}. Dá para responder escrevendo, em Avaliações.`,
        destino: null,
      },
      bloco: esperandoDecisao,
    };
  }
  if (m.working_now && fila?.count) {
    return {
      faixa: null,
      bloco: {
        titulo: 'Agora',
        frase: [
          { texto: 'Está escrevendo as sugestões de ' },
          { texto: vezes(fila.count, 'avaliação', 'avaliações'), forte: true },
          { texto: `, ${fila.count === 1 ? 'na fila' : 'a mais antiga na fila'} ${quandoNaFrase(fila.since, agora)}. O Compliance confere cada sugestão antes de o pedido chegar em Aprovações.` },
          ...eEsperam,
        ],
        aprovacoes: esperam > 0n,
      },
    };
  }
  if (esperandoDecisao) return { faixa: null, bloco: esperandoDecisao };
  if (numero(m, 'respostas_propostas') > 0n) {
    return { faixa: null, bloco: { titulo: 'Nada esperando uma decisão', frase: [{ texto: `As respostas de ${mes} já foram decididas. As avaliações e as respostas estão em Avaliações.` }], aprovacoes: false } };
  }
  return {
    faixa: null,
    bloco: {
      titulo: 'Ele sugere quando chega avaliação nova',
      frase: [{ texto: `Nenhuma resposta sugerida em ${mes}. Quando o Liame lê uma avaliação nova sem resposta do Perfil no Google, ele escreve as sugestões, que chegam em Aprovações.` }],
      aprovacoes: false,
    },
  };
}

/**
 * O "agora" do Social media com os posts ligados (P21; A6 · Z6, os posts, parte 3). O post é o trabalho principal: sem
 * rede conectada ou sem Fotos, a faixa diz o que falta, com o caminho; no limite de IA, quantos dias da pauta esperam; com
 * os dias na fila, ele está escrevendo; o que espera a decisão nunca some (posts e, com as respostas ligadas, respostas).
 * Sem pauta aprovada, ele espera a pauta. O item da pauta e o texto do post ficam na Agenda: aqui, só as contagens.
 */
function agoraDosPosts(m: TeamMember, t: TeamResponse, agora: Date): AgoraDoSocial {
  const mes = mesDe(t.month.from);
  const { respostas } = trabalhosDoSocial(m);
  const posts = numero(m, 'posts_esperando');
  const avaliacoes = respostas ? numero(m, 'respostas_esperando') : 0n;
  // O que espera a decisão, em uma frase: os posts primeiro.
  const esperando: Array<{ texto: string; forte?: boolean }> = [
    ...(posts > 0n ? [{ texto: `${vezes(posts, 'post espera', 'posts esperam')} a sua decisão`, forte: true }] : []),
    ...(posts > 0n && avaliacoes > 0n ? [{ texto: ' e ' }] : []),
    ...(avaliacoes > 0n ? [{ texto: `${vezes(avaliacoes, 'resposta espera', 'respostas esperam')} uma decisão`, forte: true }] : []),
  ];
  const emAprovacoes = { texto: ' em Aprovações: você vê o texto de cada canal, a foto e a hora, e aprova com o código do app.' };
  const esperandoVoce: AgoraDoSocial['bloco'] = esperando.length ? { titulo: 'Esperando você', frase: [...esperando, emAprovacoes], aprovacoes: true } : null;
  const eEsperam = esperando.length ? [{ texto: ' ' }, ...esperando, { texto: ' em Aprovações.' }] : [];
  const fila = m.in_progress ?? null;
  const dias = fila?.kind === 'posts' && fila.count ? fila : null;
  if (m.blocked_by === 'sem_rede') {
    return {
      faixa: {
        tipo: 'acao',
        icone: 'plug',
        titulo: 'Nenhuma rede conectada para publicar',
        texto: 'O post sai no Instagram e na Página do Facebook. Conecte um deles com a permissão de publicar; até lá, ele não tem onde propor.',
        destino: { href: '/contas', rotulo: 'Abrir Contas conectadas' },
      },
      bloco: esperandoVoce,
    };
  }
  if (m.blocked_by === 'sem_fotos') {
    return {
      faixa: {
        tipo: 'acao',
        icone: 'camera',
        titulo: 'Nenhuma foto da empresa ainda',
        texto: 'O post usa só as fotos de verdade dos produtos, enviadas pela empresa em Fotos. Ele não cria imagem nem usa foto de fora.',
        destino: { href: '/fotos', rotulo: 'Abrir Fotos' },
      },
      bloco: esperandoVoce,
    };
  }
  if (m.blocked_by === 'limite_de_ia_do_dia' || m.blocked_by === 'limite_de_ia_do_mes') {
    const doMes = m.blocked_by === 'limite_de_ia_do_mes';
    const naFila = dias
      ? `${vezes(dias.count!, 'dia da pauta espera', 'dias da pauta esperam')} o post dele, que fica para `
      : fila?.count
        ? `${vezes(fila.count, 'avaliação espera', 'avaliações esperam')} as sugestões dele, que ficam para `
        : 'O que ele escreve fica para ';
    return {
      faixa: {
        tipo: 'atencao',
        icone: 'alert',
        titulo: doMes ? `O limite de uso de IA de ${mes} foi atingido` : 'O limite de uso de IA de hoje foi atingido',
        texto: `${naFila}${doMes ? 'quando o mês virar' : 'amanhã'}. Dá para fazer o post à mão, na Agenda.`,
        destino: null,
      },
      bloco: esperandoVoce,
    };
  }
  if (m.working_now && dias) {
    return {
      faixa: null,
      bloco: {
        titulo: 'Agora',
        frase: [
          { texto: 'Está escrevendo o post de ' },
          { texto: vezes(dias.count!, 'dia da pauta', 'dias da pauta'), forte: true },
          { texto: `, ${dias.count === 1 ? 'na fila' : 'o mais antigo na fila'} ${quandoNaFrase(dias.since, agora)}: o texto de cada canal e a foto, escolhida entre as Fotos da empresa. O Compliance confere antes de o pedido chegar em Aprovações.` },
          ...eEsperam,
        ],
        aprovacoes: esperando.length > 0,
      },
    };
  }
  if (m.working_now && fila?.count) {
    return {
      faixa: null,
      bloco: {
        titulo: 'Agora',
        frase: [
          { texto: 'Está escrevendo as sugestões de ' },
          { texto: vezes(fila.count, 'avaliação', 'avaliações'), forte: true },
          { texto: `, ${fila.count === 1 ? 'na fila' : 'a mais antiga na fila'} ${quandoNaFrase(fila.since, agora)}. O Compliance confere cada sugestão antes de o pedido chegar em Aprovações.` },
          ...eEsperam,
        ],
        aprovacoes: esperando.length > 0,
      },
    };
  }
  if (esperandoVoce) return { faixa: null, bloco: esperandoVoce };
  const comAsRespostas = respostas ? '; as respostas às avaliações ele propõe quando chega avaliação nova' : '';
  if (m.blocked_by === 'sem_pauta') {
    return {
      faixa: null,
      bloco: {
        titulo: 'Ele propõe a partir da pauta',
        frase: [{ texto: `Nenhuma pauta aprovada nesta semana. Ele propõe um post para cada item da pauta da semana que o Estrategista monta e você aprova${comAsRespostas}.` }],
        aprovacoes: false,
      },
    };
  }
  if (numero(m, 'posts_propostos') > 0n) {
    return { faixa: null, bloco: { titulo: 'Nada esperando você', frase: [{ texto: `Os posts de ${mes} já foram decididos. Eles estão na Agenda.` }], aprovacoes: false } };
  }
  return {
    faixa: null,
    bloco: {
      titulo: 'Ele propõe a partir da pauta',
      frase: [{ texto: `Nenhum post proposto em ${mes}. Ele propõe o post de amanhã e o de depois de amanhã a partir da pauta da semana aprovada, e o pedido chega em Aprovações${comAsRespostas}.` }],
      aprovacoes: false,
    },
  };
}

// ------------------------------------------------------------------ avisos do topo

export interface AvisoDoTopo {
  chave: 'ia' | 'parada' | 'teto';
  tipo?: 'atencao' | 'perigo';
  icone: NomeIcone;
  titulo: string;
  texto: string;
}

export function avisosDa(t: TeamResponse, agora: Date): AvisoDoTopo[] {
  const avisos: AvisoDoTopo[] = [];
  if (!t.ai.enabled) {
    avisos.push({
      chave: 'ia',
      icone: 'info',
      titulo: 'A IA está desligada nesta empresa',
      texto:
        'Nenhum funcionário de IA trabalha. As telas, os avisos, a revisão da semana e as aprovações seguem funcionando, com os textos montados pelo sistema. Quem liga é a Liame, a pedido do dono.',
    });
  }
  if (t.stop) {
    const desde = quandoComHora(t.stop.since, agora);
    avisos.push(
      t.stop.by_company
        ? {
            chave: 'parada',
            tipo: 'perigo',
            icone: 'pause',
            titulo: `A equipe está parada desde ${desde}${t.stop.by ? `, por ${t.stop.by.name}` : ''}`,
            texto: `Nenhum funcionário de IA trabalha até ${t.can_stop ? 'você retomar' : 'alguém retomar'}. As telas, os números e as aprovações seguem funcionando.`,
          }
        : {
            chave: 'parada',
            tipo: 'perigo',
            icone: 'pause',
            titulo: `A equipe está parada pela Liame desde ${desde}`,
            texto: 'Nenhum funcionário de IA trabalha até a Liame retomar. As telas, os números e as aprovações seguem funcionando.',
          },
    );
  }
  if (t.ai.enabled && t.ai.band !== 'livre') {
    const gasto = BigInt(t.ai.spent_usd_micros);
    const teto = BigInt(t.ai.ceiling_usd_micros);
    const mes = mesDe(t.month.from);
    // A faixa é a pior entre o dia e o mês: se o mês não explica a faixa, quem passou foi o teto do dia.
    const peloMes = teto > 0n && gasto * 100n >= teto * (t.ai.band === 'bloqueado' ? 100n : t.ai.band === 'economico' ? 80n : 70n);
    const valores = `${custoNaTela(t.ai.spent_usd_micros, t.usd_brl)} de ${custoNaTela(t.ai.ceiling_usd_micros, t.usd_brl)} em ${mes}.`;
    if (t.ai.band === 'bloqueado') {
      avisos.push({
        chave: 'teto',
        tipo: 'perigo',
        icone: 'alert',
        titulo: peloMes ? `O uso de IA de ${mes} chegou ao teto da empresa` : 'O uso de IA de hoje chegou ao teto do dia',
        texto: `${valores} Os funcionários de IA param até ${peloMes ? 'o mês' : 'o dia'} virar; as telas seguem funcionando, com os textos do sistema.`,
      });
    } else {
      const parte = t.ai.band === 'economico' ? '80%' : '70%';
      avisos.push({
        chave: 'teto',
        tipo: 'atencao',
        icone: 'alert',
        titulo: peloMes ? `O uso de IA de ${mes} passou de ${parte} do teto da empresa` : `O uso de IA de hoje passou de ${parte} do teto do dia`,
        texto: `${valores} Perto do teto, as respostas ficam mais curtas; no teto, os funcionários param até ${peloMes ? 'o mês' : 'o dia'} virar, e as telas seguem funcionando.`,
      });
    }
  }
  return avisos;
}

// ------------------------------------------------------------------ o que fez

const TIPO_DE_DEMANDA: Record<string, string> = { promocao: 'promoção', plano: 'plano', pauta: 'pauta', analise: 'análise', outro: 'outro assunto' };
const TIPO_DE_PLANO: Record<string, string> = { noventa_dias: 'Plano de 90 dias', pauta: 'Pauta da semana', oferta: 'Oferta' };
/** De quem era o texto barrado, na frase; o que a tela não conhece vira "da equipe". */
const deQuem = (chave: string | null): string => (chave && ehMembro(chave) ? DO_MEMBRO[chave] : 'da equipe');
/** As regras de texto do servidor (`policy/texto.ts`), como a pessoa lê; nome novo aparece sem os traços. */
const REGRAS: Record<string, string> = {
  politico_eleitoral: 'conteúdo político ou eleitoral',
  promessa_de_resultado: 'promessa de resultado',
  categoria_proibida: 'categoria proibida',
  sorteio_sem_autorizacao: 'sorteio sem o número da autorização',
  gratis_se_atrasar: 'pedido grátis se a entrega atrasar',
  brinde_por_avaliacao: 'brinde em troca de avaliação',
  dado_pessoal: 'dado pessoal',
  texto_longo: 'texto longo demais para conferir',
  regra_da_marca: 'regra da marca',
};
const PAGINA_RECUSADA: Record<string, string> = {
  robots: 'O site pede para não ser lido por robôs.',
  instrucao_na_pagina: 'A página tinha texto tentando dar ordens a quem lê.',
  sem_texto: 'A página não tinha texto para ler.',
  nao_e_pagina: 'O endereço não é uma página.',
  grande_demais: 'A página é grande demais.',
  rede_interna: 'O endereço não é público.',
};
const PAGINA_FALHOU: Record<string, string> = {
  fora_do_ar: 'O site estava fora do ar.',
  sem_ia: 'A IA não estava disponível.',
  formato: 'A resposta veio fora do formato.',
};
/** As categorias do revisor de IA do Compliance (`ai/revisor/parecer.ts`), como a pessoa lê; vêm no mesmo campo das regras. */
const DO_REVISOR: Record<string, string> = {
  tom: 'o tom',
  clareza: 'a clareza',
  alegacao: 'uma alegação que ninguém pode provar',
};
const RETIRADA: Record<string, string> = {
  revisor: 'Barrado pelo revisor de IA.',
  revisor_sem_resposta: 'O revisor de IA não respondeu, e sem a revisão dele o texto não aparece.',
  numero_fora: 'Citava um número que o sistema não calculou.',
  dado_velho: 'Os dados não estavam em dia.',
  formato: 'A resposta veio fora do formato.',
};
/** Por que o Criativo não atendeu um pedido (`ad_piece_request.reason`), como a pessoa lê. */
const PEDIDO_DE_PECA: Record<string, string> = {
  politica: 'O pedido fere uma regra de anúncio.',
  bebida_alcoolica: 'A oferta ou a instrução cita bebida alcoólica, e o anúncio de bebida não estava ligado em Minha marca.',
  bebida_desligada: 'O anúncio de bebida foi desligado em Minha marca antes de ele escrever.',
  categoria_proibida: 'A oferta é de uma categoria que ele não anuncia.',
  sem_peca: 'Nenhuma peça passou na conferência.',
  formato: 'A resposta veio fora do formato.',
  ia_fora_do_ar: 'A IA não respondeu.',
  ia_desligada: 'A IA estava desligada.',
  teto: 'O limite de uso de IA tinha acabado.',
};
/** O que a conferência da mensagem apontou quando barrou (os itens de `conferirMensagem`, no servidor), como a pessoa lê. */
const ITEM_DA_MENSAGEM: Record<string, string> = {
  oferta: 'preço, número ou benefício que não está na oferta nem no cupom',
  regras_da_liame: 'regra de texto da Liame',
  regras_da_marca: 'o que a marca nunca diz, ou o nome de um concorrente',
  formato: 'formato que a Meta não aceita num modelo',
};
/** Por que uma proposta de mensagem não virou pedido (`message_proposal.reason`), como a pessoa lê. */
const PROPOSTA_ENCERRADA: Record<string, string> = {
  politica: 'Ele não escreve mensagem de conteúdo político.',
  bebida_alcoolica: 'Ele não escreve mensagem de bebida alcoólica.',
  categoria_proibida: 'A oferta é de uma categoria que ele não divulga.',
  modelo_recusado: 'A Meta recusou o modelo.',
  prazo: 'O modelo não foi aprovado no prazo.',
  ia_fora_do_ar: 'A IA não respondeu.',
  regemcast_fora_do_ar: 'O RegemCast não respondeu.',
};
/** O que a conferência das sugestões apontou quando barrou (os itens de `conferirSugestao`, no servidor), como a pessoa lê. */
const ITEM_DA_SUGESTAO: Record<string, string> = {
  regras_da_resposta: 'compensação prometida, o nome de alguém ou uma resolução que a loja não confirmou',
  regras_da_liame: 'uma regra da Liame para todo texto',
  regras_da_marca: 'o que Minha marca pede para nunca dizer',
  numeros: 'um número que não está na avaliação nem em Minha marca',
  politica_da_empresa: 'a política da empresa não deixa ele pedir esta resposta',
  tamanho: 'texto longo demais para o Google',
};
/** Por que ele tirou um pedido de resposta de Aprovações (o código da retirada), como a pessoa lê. */
const RESPOSTA_RETIRADA: Record<string, string> = {
  avaliacao_mudou: 'A pessoa editou a avaliação; as sugestões novas, para o texto de agora, chegam num pedido novo.',
  respondida_no_google: 'A avaliação foi respondida direto no Google.',
};
/** " de 5 estrelas", " de 1 estrela": a nota da avaliação no título; vazio sem a nota. */
const daNota = (n: number) => (n > 0 ? ` de ${n} ${n === 1 ? 'estrela' : 'estrelas'}` : '');
/** O que a conferência do post apontou quando barrou (os itens de `conferirTextoDoPost`), como a pessoa lê. */
const ITEM_DO_POST: Record<string, string> = {
  regras_do_post: 'o link escrito, a chamada do canal errado, hashtags demais, ou "grátis", desconto ou preço que não estão no item nem em Minha marca',
  regras_da_liame: 'uma regra da Liame ou das plataformas',
  regras_da_marca: 'o que Minha marca pede para nunca dizer',
  numeros: 'um número que não está no item, no dia nem em Minha marca',
  politica_da_empresa: 'a política da empresa não deixa ele pedir este post',
};
const REDE_DO_POST: Record<string, string> = { instagram: 'no Instagram', facebook: 'na Página do Facebook' };
/** " de sexta, 31/10": o dia do post no título (vem em `period`); vazio sem o dia. */
const doDia = (i: TeamActivityItem) => (i.period ? ` de ${diaDoPost(i.period.from)}` : '');
/** "Do item da pauta "…": " quando a pessoa vê os planos (o servidor manda o item só para ela). */
const doItem = (i: TeamActivityItem) => (i.subject ? `Do item da pauta “${i.subject}”: ` : '');
const nasRedes = (rules: string[]) => {
  const redes = rules.map((r) => REDE_DO_POST[r]).filter((r): r is string => r !== undefined);
  return emLista(redes);
};
const CONFERENCIA_DA_PECA: Record<string, string> = {
  passou: 'passou na conferência',
  aviso: 'passou na conferência, com um aviso',
  barrou: 'foi barrada na conferência',
};
const COMPARACAO: Record<string, string> = {
  teria_melhorado: 'A recomendação teria rendido mais do que o que foi feito.',
  teria_piorado: 'A recomendação teria rendido menos do que o que foi feito.',
  igual: 'Daria no mesmo.',
  sem_dado: 'Sem dado para comparar.',
};

const nomeDaRegra = (r: string) => REGRAS[r] ?? r.replaceAll('_', ' ');
const emLista = (itens: string[]) => (itens.length < 2 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`);
/** Por que o Compliance barrou: a regra de texto que bateu ou, quando foi o revisor de IA, o que ele apontou. */
function regrasDe(rules: string[]): string {
  if (!rules.length) return '';
  if (rules.every((r) => Object.hasOwn(DO_REVISOR, r))) return `O revisor de IA apontou ${emLista(rules.map((r) => DO_REVISOR[r]!))}. `;
  return `Regra: ${rules.map(nomeDaRegra).join(', ')}. `;
}

/** "reduzir a verba em 10%", "pausar a campanha", "aumentar a verba em 10%". */
export function acaoDa(tool: string | null, percent: number | null): string {
  const quanto = percent ? ` em ${percent}%` : '';
  if (tool === 'orcamento_reduzir') return `reduzir a verba${quanto}`;
  if (tool === 'orcamento_aumentar') return `aumentar a verba${quanto}`;
  if (tool === 'campanha_pausar') return 'pausar a campanha';
  return 'mexer na campanha';
}

const maiuscula = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);

/** Quem fez, na frase: "Você aprovou", "Juliana aprovou" ou só o verbo no particípio. */
function quemFez(i: TeamActivityItem, verbo: string, semNome: string): string {
  if (i.mine) return `Você ${verbo}`;
  return i.by ? `${i.by.name} ${verbo}` : semNome;
}

function retornoDe(i: TeamActivityItem): string {
  if (i.feedback === 'fez_sentido') return i.mine ? ' Você marcou "Fez sentido".' : ' Marcada "Fez sentido".';
  if (i.feedback === 'discordo') return i.mine ? ' Você discordou; o motivo ficou guardado.' : ' Marcada "Discordo"; o motivo ficou guardado.';
  return i.mine ? ' Sem retorno ainda.' : '';
}

export interface LinhaDoHistorico {
  quando: string;
  titulo: string;
  texto: string;
}

/** Um acontecimento de `/v1/team/members/:key/activity` como a tela escreve. O que a tela não conhece vira uma linha genérica. */
export function historicoDo(i: TeamActivityItem, agora: Date): LinhaDoHistorico {
  const quando = quandoComHora(i.at, agora);
  const semana = i.period ? `de ${diaMesDe(i.period.from)} a ${diaMesDe(i.period.to)}` : 'da semana';
  const n = i.count ?? 0;
  switch (i.kind) {
    case 'respondeu':
      return {
        quando,
        titulo: i.subject ? `Respondeu na conversa "${i.subject}"` : i.mine ? 'Respondeu a uma pergunta sua' : 'Respondeu a uma pergunta',
        texto: `Com a fonte de cada número.${retornoDe(i)}`,
      };
    case 'abriu_demanda':
      return {
        quando,
        titulo: i.subject ? `Abriu a demanda "${i.subject}"` : 'Abriu uma demanda',
        texto: `Pedido de ${TIPO_DE_DEMANDA[i.detail ?? ''] ?? 'trabalho'}, entregue ao Estrategista.${i.mine ? ' Foi você quem pediu.' : i.by ? ` Quem pediu: ${i.by.name}.` : ''}`,
      };
    case 'explicou_resultados':
      return { quando, titulo: 'Explicou os resultados', texto: `Com a fonte de cada número.${retornoDe(i)}` };
    case 'explicou_aviso':
      return { quando, titulo: 'Explicou um aviso da Atenção', texto: `Com a fonte de cada número.${retornoDe(i)}` };
    case 'gerou_revisao':
      return {
        quando,
        titulo: `Gerou a revisão ${semana}`,
        texto: `${i.detail === 'lia' ? 'Com a leitura da LIA.' : 'Com o resumo do sistema, sem a leitura da LIA.'}${i.feedback ? retornoDe(i) : ''}`,
      };
    case 'enviou_revisao':
      return { quando, titulo: `Enviou a revisão ${semana} por e-mail`, texto: n === 1 ? 'Para 1 pessoa.' : `Para ${inteiro(n)} pessoas.` };
    case 'barrou_texto':
      return {
        quando,
        titulo: `${n > 1 ? `Barrou ${inteiro(n)} textos` : 'Barrou um texto'} ${deQuem(i.detail)}`,
        texto: `${regrasDe(i.rules)}${n > 1 ? 'Eles não apareceram' : 'Ele não apareceu'}: ficou o que o sistema escreve.`,
      };
    case 'retirada_na_conferencia': {
      // O Compliance barra por regra de texto (`compliance`) ou pelo revisor de IA (`revisor`): a regra, ou o que ele apontou.
      const doCompliance = i.detail === 'compliance' || (i.detail === 'revisor' && i.rules.length > 0);
      const motivo = doCompliance ? `Barrado pelo Compliance. ${regrasDe(i.rules)}`.trim() : (RETIRADA[i.detail ?? ''] ?? 'Não passou na conferência do código.');
      return { quando, titulo: n > 1 ? `${inteiro(n)} textos não passaram na conferência` : 'Um texto não passou na conferência', texto: `${motivo} Ficou o que o sistema escreve.` };
    }
    case 'recebeu_demanda':
      return {
        quando,
        titulo: i.subject ? `Recebeu a demanda "${i.subject}"` : 'Recebeu uma demanda',
        texto: `Pedido de ${TIPO_DE_DEMANDA[i.detail ?? ''] ?? 'trabalho'}. O plano chega para uma pessoa decidir.`,
      };
    case 'montou_plano':
      return {
        quando,
        titulo: i.subject ? `Montou o plano "${i.subject}"` : 'Montou um plano',
        texto: `${TIPO_DE_PLANO[i.detail ?? ''] ?? 'Plano'}${n > 1 ? `, versão ${n}` : ''}. Nada vai ao ar sem a decisão de uma pessoa.`,
      };
    case 'plano_aprovado':
      return { quando, titulo: i.subject ? `Plano "${i.subject}" aprovado` : 'Plano aprovado', texto: `${quemFez(i, 'aprovou', 'Aprovado')}.` };
    case 'plano_recusado':
      return { quando, titulo: i.subject ? `Plano "${i.subject}" recusado` : 'Plano recusado', texto: `${quemFez(i, 'recusou', 'Recusado')}. Ele guardou o motivo.` };
    case 'plano_nova_analise':
      return { quando, titulo: i.subject ? `Nova análise pedida para "${i.subject}"` : 'Nova análise pedida', texto: `${quemFez(i, 'pediu outra versão', 'Outra versão foi pedida')}.` };
    case 'leu_pagina':
      return {
        quando,
        titulo: i.subject ? `Leu a página de ${i.subject}` : 'Leu uma página',
        texto: n > 0 ? `Trouxe ${n === 1 ? 'sugestão para 1 parte' : `sugestões para ${n} partes`} de Minha marca. Nada entra sem alguém confirmar.` : 'Não achou o que sugerir.',
      };
    case 'pagina_recusada':
      return { quando, titulo: i.subject ? `Não leu a página de ${i.subject}` : 'Não leu uma página', texto: PAGINA_RECUSADA[i.detail ?? ''] ?? 'A leitura foi recusada.' };
    case 'pagina_falhou':
      return { quando, titulo: i.subject ? `Não conseguiu ler a página de ${i.subject}` : 'Não conseguiu ler uma página', texto: PAGINA_FALHOU[i.detail ?? ''] ?? 'A leitura falhou.' };
    case 'recomendou':
      return { quando, titulo: `Recomendou ${acaoDa(i.detail, i.count)}${i.subject ? `: ${i.subject}` : ''}`, texto: 'Em sombra: nada mudou na plataforma.' };
    case 'comparou':
      return { quando, titulo: `Comparou o resultado${i.subject ? `: ${i.subject}` : ''}`, texto: COMPARACAO[i.detail ?? ''] ?? 'Comparação registrada.' };
    case 'promocao_proposta':
      return {
        quando,
        titulo: `O sistema propôs mostrar as recomendações de ${acaoDa(i.detail, null)}`,
        texto: `${i.subject ? `${i.subject}: ` : ''}os cinco portões passaram${n ? `, com ${inteiro(n)} decisões comparáveis` : ''}. Quem decide é uma pessoa.`,
      };
    case 'promocao_aprovada':
      return { quando, titulo: `Promoção aprovada: ${acaoDa(i.detail, null)}`, texto: `${quemFez(i, 'aprovou', 'Aprovada')}. As recomendações dessa ação aparecem na Atenção.` };
    case 'promocao_recusada':
      return { quando, titulo: `Promoção recusada: ${acaoDa(i.detail, null)}`, texto: `${quemFez(i, 'recusou', 'Recusada')}. Ele segue em sombra nessa ação.` };
    case 'promocao_retirada':
      return { quando, titulo: `Proposta retirada: ${acaoDa(i.detail, null)}`, texto: 'Os portões deixaram de passar antes de alguém decidir.' };
    case 'voltou_para_sombra':
      return { quando, titulo: `De volta para sombra: ${acaoDa(i.detail, null)}`, texto: `${quemFez(i, 'voltou a ação para sombra', 'A ação voltou para sombra')}. Nada mais aparece na Atenção por ele.` };
    case 'escreveu_pecas': {
      const barradas = i.barred ?? 0;
      const conferencia = barradas === 0 ? (n === 1 ? 'Ela passou na conferência.' : 'Todas passaram na conferência.') : `A conferência barrou ${barradas === n && n > 1 ? 'todas' : inteiro(barradas)}.`;
      return {
        quando,
        titulo: `Escreveu ${vezes(n, 'peça', 'peças')}${i.subject ? ` para a oferta “${i.subject}”` : ''}`,
        texto: `${i.mine ? 'A seu pedido. ' : i.by ? `A pedido de ${i.by.name}. ` : ''}${conferencia} Quem decide cada uma é uma pessoa, em Criativos.`,
      };
    }
    case 'refez_peca':
      return {
        quando,
        titulo: i.subject ? `Refez a peça “${i.subject}”` : 'Refez uma peça',
        texto: `${i.mine ? 'A seu pedido. ' : i.by ? `A pedido de ${i.by.name}. ` : ''}A versão ${n > 0 ? n : 'nova'} ${CONFERENCIA_DA_PECA[i.detail ?? ''] ?? 'foi conferida'}.`,
      };
    case 'pedido_recusado':
      return { quando, titulo: i.subject ? `Não escreveu para a oferta “${i.subject}”` : 'Não atendeu um pedido de peça', texto: PEDIDO_DE_PECA[i.detail ?? ''] ?? 'O pedido foi recusado.' };
    case 'pedido_falhou':
      return { quando, titulo: i.subject ? `Não conseguiu escrever para a oferta “${i.subject}”` : 'Não conseguiu atender um pedido de peça', texto: `${PEDIDO_DE_PECA[i.detail ?? ''] ?? 'O pedido falhou.'} Dá para pedir de novo em Criativos.` };
    case 'peca_aprovada':
      return { quando, titulo: i.subject ? `Peça “${i.subject}” aprovada` : 'Peça aprovada', texto: `${quemFez(i, 'aprovou', 'Aprovada')}. Ela está na biblioteca.` };
    case 'peca_recusada':
      return { quando, titulo: i.subject ? `Peça “${i.subject}” recusada` : 'Peça recusada', texto: `${quemFez(i, 'recusou', 'Recusada')}. O motivo ficou guardado.` };
    case 'peca_contestada':
      return { quando, titulo: i.subject ? `Conferência da peça “${i.subject}” contestada` : 'Conferência de uma peça contestada', texto: `${quemFez(i, 'achou que a conferência errou', 'A conferência foi contestada')}. A peça segue barrada, e o motivo ficou guardado.` };
    case 'propos_mensagem':
      return {
        quando,
        titulo: i.subject ? `Propôs “${i.subject}”${n > 0 ? ` para ${vezes(n, 'pessoa', 'pessoas')}` : ''}` : 'Propôs uma mensagem',
        texto: 'O pedido foi para Aprovações: nenhuma mensagem sai sem a aprovação de uma pessoa, com o código do app.',
      };
    case 'mensagem_enviada':
      return {
        quando,
        titulo: i.subject ? `“${i.subject}” aprovada: o envio foi para o RegemCast` : 'Mensagem aprovada: o envio foi para o RegemCast',
        texto: `${quemFez(i, 'aprovou', 'Aprovada')}. O que foi entregue e o que trouxe está em Mensagens.`,
      };
    case 'mensagem_recusada':
      return { quando, titulo: i.subject ? `“${i.subject}” recusada` : 'Mensagem recusada', texto: 'Uma pessoa recusou o pedido. Nada foi enviado.' };
    case 'mensagem_cancelada':
      return { quando, titulo: i.subject ? `“${i.subject}” cancelada` : 'Pedido de mensagem cancelado', texto: 'O pedido saiu da fila antes da decisão. Nada foi enviado.' };
    case 'mensagem_expirou':
      return { quando, titulo: i.subject ? `“${i.subject}” expirou sem decisão` : 'Pedido de mensagem expirou', texto: 'Ninguém decidiu no prazo. Nada foi enviado.' };
    case 'mensagem_falhou':
      return { quando, titulo: i.subject ? `“${i.subject}” aprovada, mas não enviada` : 'Mensagem aprovada, mas não enviada', texto: 'O envio falhou. O motivo está no pedido, em Aprovações.' };
    case 'escreveu_rascunho':
      return {
        quando,
        titulo: i.subject ? `Escreveu o rascunho do modelo de “${i.subject}”` : 'Escreveu o rascunho do modelo de uma mensagem',
        texto: 'O Compliance conferiu e o texto passou. Falta uma pessoa enviar o modelo para a análise da Meta, no RegemCast.',
      };
    case 'mensagem_barrada': {
      const oQueBarrou = i.rules.map((r) => ITEM_DA_MENSAGEM[r] ?? nomeDaRegra(r));
      return {
        quando,
        titulo: i.detail && MOTIVO_DA_PROPOSTA[i.detail] ? `A conferência barrou uma mensagem de ${MOTIVO_DA_PROPOSTA[i.detail]}` : 'A conferência barrou uma mensagem dele',
        texto: `${oQueBarrou.length ? `Motivo: ${emLista(oQueBarrou)}. ` : ''}Nada foi para o RegemCast, e o texto não foi guardado.`,
      };
    }
    case 'proposta_descartada':
      return { quando, titulo: i.subject ? `A proposta “${i.subject}” não virou pedido` : 'Uma proposta de mensagem não virou pedido', texto: `${PROPOSTA_ENCERRADA[i.detail ?? ''] ?? 'A proposta foi descartada.'} Nada foi enviado.` };
    case 'proposta_falhou':
      return { quando, titulo: i.subject ? `Não conseguiu concluir a proposta “${i.subject}”` : 'Não conseguiu concluir uma proposta de mensagem', texto: `${PROPOSTA_ENCERRADA[i.detail ?? ''] ?? 'A proposta falhou.'} Nada foi enviado.` };
    case 'propos_resposta':
      return { quando, titulo: `Sugeriu a resposta a uma avaliação${daNota(n)}`, texto: 'O pedido foi para Aprovações: nenhuma resposta sai sem a aprovação de uma pessoa, com o código do app.' };
    case 'propos_outras':
      return {
        quando,
        titulo: `Escreveu outras sugestões para a avaliação${daNota(n)}`,
        texto: `${i.mine ? 'A seu pedido. ' : i.by ? `A pedido de ${i.by.name}. ` : ''}Elas entraram no mesmo pedido, em Aprovações.`,
      };
    case 'sugestoes_barradas': {
      const oQueBarrou = i.rules.map((r) => ITEM_DA_SUGESTAO[r] ?? nomeDaRegra(r));
      return {
        quando,
        titulo: `A conferência barrou as sugestões para a avaliação${daNota(n)}`,
        texto: `${oQueBarrou.length ? `Motivo: ${emLista(oQueBarrou)}. ` : ''}Nada foi para Aprovações, e o texto não foi guardado. Dá para responder escrevendo, em Avaliações.`,
      };
    }
    case 'resposta_aprovada':
      return { quando, titulo: `Resposta${daNota(n) ? ` à avaliação${daNota(n)}` : ''} aprovada: foi para o Google`, texto: `${quemFez(i, 'aprovou', 'Aprovada')}. O Google confere antes de publicar; a situação está em Avaliações.` };
    case 'resposta_recusada':
      return { quando, titulo: `Resposta${daNota(n) ? ` à avaliação${daNota(n)}` : ''} recusada`, texto: 'Uma pessoa recusou o pedido. Nada foi publicado.' };
    case 'resposta_retirada':
      return { quando, titulo: 'Tirou um pedido de resposta de Aprovações', texto: `${RESPOSTA_RETIRADA[i.detail ?? ''] ?? 'A avaliação mudou.'} Nada foi publicado.` };
    case 'resposta_cancelada':
      return { quando, titulo: 'Pedido de resposta cancelado', texto: 'O pedido saiu da fila antes da decisão. Nada foi publicado.' };
    case 'resposta_expirou':
      return { quando, titulo: 'Pedido de resposta expirou sem decisão', texto: 'Ninguém decidiu no prazo. Nada foi publicado.' };
    case 'resposta_falhou':
      return { quando, titulo: 'Resposta aprovada, mas não publicada', texto: 'O envio ao Google falhou. O motivo está no pedido, em Aprovações.' };
    // Os posts do Social media (A6 · Z6, os posts): o dia do post, as redes e o item da pauta; nunca o texto do post.
    case 'propos_post': {
      const redes = nasRedes(i.rules);
      // Depois do item (e dos dois-pontos), em minúscula; sozinho, a frase começa com maiúscula.
      const onde = redes ? `${redes}, às 19:00` : 'às 19:00';
      return { quando, titulo: `Propôs o post${doDia(i)}`, texto: `${i.subject ? `${doItem(i)}${onde}` : `${onde.charAt(0).toUpperCase()}${onde.slice(1)}`}. Espera a decisão em Aprovações.` };
    }
    case 'post_barrado': {
      const oQueBarrou = i.rules.map((r) => ITEM_DO_POST[r] ?? nomeDaRegra(r));
      return {
        quando,
        titulo: `A conferência barrou o post${doDia(i)}`,
        texto: `${doItem(i)}${oQueBarrou.length ? `Motivo: ${emLista(oQueBarrou)}. ` : ''}Nada foi para Aprovações, e o texto não foi guardado. Dá para fazer o post à mão, na Agenda.`,
      };
    }
    case 'post_sem_foto':
      return { quando, titulo: `Não propôs o post${doDia(i)}`, texto: `${doItem(i)}Nenhuma das Fotos da empresa combinava com o item. Dá para enviar a foto em Fotos ou fazer o post à mão, na Agenda.` };
    case 'post_publicado': {
      const redes = nasRedes(i.rules);
      return { quando, titulo: `O post${doDia(i)} saiu`, texto: `${quemFez(i, 'aprovou', 'Aprovado')}. Saiu ${redes || 'nas redes'}.` };
    }
    case 'post_nao_saiu':
      return { quando, titulo: `O post${doDia(i)} não saiu`, texto: 'Ele não saiu em nenhuma rede. O motivo está no post, na Agenda.' };
    case 'post_recusado':
      return { quando, titulo: `Post${doDia(i)} recusado`, texto: 'Uma pessoa recusou o pedido. Nada foi publicado.' };
    case 'post_cancelado':
      return { quando, titulo: `Post${doDia(i)} cancelado`, texto: 'O post saiu da Agenda antes da hora. Nada foi publicado.' };
    case 'post_expirou':
      return { quando, titulo: `Pedido do post${doDia(i)} expirou sem decisão`, texto: 'Ninguém decidiu no prazo. Nada foi publicado.' };
    case 'desligado':
      return { quando, titulo: 'Desligado nesta marca', texto: `${quemFez(i, 'desligou', 'Desligado pela empresa')}. O histórico ficou guardado.` };
    case 'ligado':
      return { quando, titulo: 'Ligado de novo', texto: `${quemFez(i, 'ligou', 'Ligado pela empresa')}.` };
    default:
      return { quando, titulo: 'Registrou um trabalho', texto: i.subject ?? '' };
  }
}

// ------------------------------------------------------------------ a sombra do Gestor de tráfego

const moedaAbs = (micros: string) => reaisDeMicros(BigInt(micros) < 0n ? -BigInt(micros) : BigInt(micros));
const mesmaDirecao = (a: string | null) => a === 'igual' || a === 'mesma_direcao';

export interface LinhaDaSombra {
  dia: string;
  campanha: string;
  eleFaria: string;
  voceFez: string;
  resultado: string;
}

const FEZ: Record<string, string> = { pausou: 'Pausou', reduziu_verba: 'Reduziu a verba', aumentou_verba: 'Aumentou a verba', nenhuma: 'Nada' };

/** Uma recomendação em sombra como a tabela do Pro mostra. */
export function linhaDaSombra(d: TeamShadowDecision, agora: Date): LinhaDaSombra {
  const fez = d.human_action ? (FEZ[d.human_action] ?? 'Mexeu na campanha') : d.status === 'aberta' ? 'Nada ainda' : 'Nada';
  const quandoFez = d.human_action && d.human_action !== 'nenhuma' && d.human_action_on ? (d.human_action_on === d.decided_on ? ' no mesmo dia' : ` em ${diaMesDe(d.human_action_on)}`) : '';
  let resultado: string;
  if (d.status === 'aberta') resultado = `${mesmaDirecao(d.agreement) ? 'mesma direção · ' : ''}compara em ${diaMesDe(d.evaluate_on)}`;
  else if (d.status === 'descartada') resultado = 'sem como comparar';
  else if (d.regret_label === 'teria_melhorado' && d.regret_micros) resultado = `teria rendido ${moedaAbs(d.regret_micros)} a mais`;
  else if (d.regret_label === 'teria_piorado' && d.regret_micros) resultado = `teria rendido ${moedaAbs(d.regret_micros)} a menos`;
  else if (d.regret_label === 'igual') resultado = 'daria no mesmo';
  else resultado = `${mesmaDirecao(d.agreement) ? 'mesma direção · ' : ''}sem como comparar`;
  return { dia: diaDaLoja(d.decided_on, agora), campanha: d.campaign.name, eleFaria: maiuscula(acaoDa(d.tool, d.percent)), voceFez: `${fez}${quandoFez}`, resultado };
}

export interface FraseDaSombra {
  /** Trechos da frase; os marcados vão em negrito. */
  partes: Array<{ texto: string; forte?: boolean }>;
}

/** A frase do Lite: quantas recomendações no mês, em quantas a pessoa foi na mesma direção e o resultado na soma. */
export function fraseDaSombra(m: TeamMember, mes: string): FraseDaSombra {
  const recomendacoes = numero(m, 'recomendacoes');
  const comparaveis = numero(m, 'comparaveis');
  const iguais = numero(m, 'mesma_direcao');
  const soma = numero(m, 'arrependimento');
  if (recomendacoes === 0n) return { partes: [{ texto: `Em ${mes}, ele ainda não recomendou nada. As recomendações saem todo dia, depois da leitura da manhã, quando alguma campanha pede.` }] };
  const partes: FraseDaSombra['partes'] = [{ texto: `Em ${mes}, ele recomendou ` }, { texto: inteiro(recomendacoes), forte: true }, { texto: recomendacoes === 1n ? ' ação. ' : ' ações. ' }];
  if (comparaveis === 0n) {
    partes.push({ texto: 'Ainda não dá para comparar nenhuma: a comparação sai 7 dias depois de cada recomendação.' });
    return { partes };
  }
  partes.push(
    { texto: `Das ${inteiro(comparaveis)} que já dá para comparar, em ` },
    { texto: inteiro(iguais), forte: true },
    { texto: ' você fez o mesmo ou foi na mesma direção. ' },
  );
  if (soma === 0n) partes.push({ texto: 'Na soma, as recomendações dele dariam no mesmo que o que foi feito.' });
  else {
    partes.push(
      { texto: 'Na soma, as recomendações dele teriam rendido ' },
      { texto: `${moedaAbs(soma.toString())} ${soma < 0n ? 'a mais' : 'a menos'}`, forte: true },
      { texto: ' do que o que foi feito.' },
    );
  }
  return { partes };
}

export interface Rodada {
  /** "hoje" ou "02/10": o último dia em que a rotina terminou. */
  dia: string;
  nota: string;
  passos: Array<{ texto: string; ferramentas: string[] }>;
  /** A última tentativa não rodou (os dados não estavam em dia). */
  aviso: string | null;
}

/** O bloco "Última rodada" (Pro): o que a rotina fez no último dia em que terminou. Nulo antes da primeira. */
export function rodadaDa(s: TeamShadowResponse, agora: Date): Rodada | null {
  if (!s.last_run?.on) return null;
  const dia = s.last_run.on;
  const registradas = s.items.filter((d) => d.decided_on === dia).length;
  return {
    dia: diaDaLoja(dia, agora),
    nota: `regras da sombra, versão ${s.rule_version}`,
    passos: [
      { texto: 'Leu os resultados de 7 dias das campanhas', ferramentas: ['Resultados · leitura'] },
      { texto: 'Comparou cada campanha com as regras da sombra', ferramentas: ['Cálculo por código'] },
      { texto: registradas === 0 ? 'Não registrou recomendação nova: nenhuma campanha pediu' : `Registrou ${vezes(registradas, 'recomendação', 'recomendações')}, sem mexer em nada`, ferramentas: ['Sombra · registro'] },
      { texto: 'Conferiu o que você fez desde a rodada anterior', ferramentas: ['Meta Ads e Google Ads · leitura'] },
    ],
    aviso:
      s.last_run.status === 'dado_velho'
        ? `A última tentativa${s.last_run.at ? ` (${quandoComHora(s.last_run.at, agora)})` : ''} não rodou: os dados das contas não estavam em dia.`
        : null,
  };
}

// ------------------------------------------------------------------ prontidão e promoção

const PLATAFORMA: Record<string, string> = { meta_ads: 'Meta Ads', google_ads: 'Google Ads' };
const MODO: Record<string, string> = { SHADOW: 'Sombra', SUGGEST: 'Sugerir', APPROVAL: 'Aprovação', LIMITED_AUTO: 'Auto limitado', AUTO: 'Automático', ESCALATE: 'Escalar' };

export const plataformaDe = (provider: string) => PLATAFORMA[provider] ?? provider;
export const modoEscrito = (mode: string) => MODO[mode] ?? mode;

/** "Meta Ads · Reduzir a verba". */
export function alvoDe(a: AutonomyItem): string {
  return `${plataformaDe(a.provider)} · ${maiuscula(acaoDa(a.tool, null))}`;
}

/** "83.4" → "83,4%"; "86.0" → "86%"; nula → "—". */
export function porcento(p: string | null): string {
  if (p === null) return '—';
  return `${p.endsWith('.0') ? p.slice(0, -2) : p.replace('.', ',')}%`;
}

export interface Portao {
  chave: string;
  rotulo: string;
  valor: string;
  passou: boolean;
  /** Como aparece em "Falta: …". */
  curto: string;
}

/** Os cinco portões da prontidão de uma conta e ação, com o valor de agora. Sem retrato, nenhum passou. */
export function portoesDe(a: AutonomyItem, limites: AutonomyThresholds): Portao[] {
  const r = a.readiness;
  const passou = (chave: string) => r !== null && !r.missing.includes(chave);
  const soma = r ? BigInt(r.regret_sum_micros) : 0n;
  return [
    { chave: 'amostra', rotulo: 'Decisões comparáveis', valor: `${r ? r.sample_size : 0} de ${limites.sample_size}`, passou: passou('amostra'), curto: 'decisões comparáveis' },
    {
      chave: 'concordancia',
      rotulo: 'Você fez o mesmo ou foi na mesma direção',
      valor: `${porcento(r?.agreement_pct ?? null)} (mín. ${limites.agreement_min_pct}%)`,
      passou: passou('concordancia'),
      curto: 'concordância',
    },
    { chave: 'piora', rotulo: 'Vezes em que ele teria piorado', valor: `${porcento(r?.worse_pct ?? null)} (máx. ${limites.worse_max_pct}%)`, passou: passou('piora'), curto: 'vezes em que teria piorado' },
    {
      chave: 'arrependimento',
      rotulo: 'Na soma, ele teria feito',
      valor: !r ? '—' : soma === 0n ? 'igual a você' : `${moedaAbs(r.regret_sum_micros)} ${soma < 0n ? 'melhor' : 'pior'} que você`,
      passou: passou('arrependimento'),
      curto: 'resultado na soma',
    },
    {
      chave: 'confianca',
      rotulo: 'Confiança média das recomendações',
      valor: `${porcento(r?.confidence_avg_pct ?? null)} (mín. ${limites.confidence_min_pct}%)`,
      passou: passou('confianca'),
      curto: 'confiança',
    },
  ];
}

/** Quantas decisões comparáveis faltam para o portão da amostra. */
export function faltamNaAmostra(a: AutonomyItem, limites: AutonomyThresholds): number {
  return Math.max(0, limites.sample_size - (a.readiness?.sample_size ?? 0));
}
