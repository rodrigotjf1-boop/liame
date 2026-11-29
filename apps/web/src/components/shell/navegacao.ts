import type { NomeIcone } from '@/components/ui/icone';
import type { Modo } from '@/lib/modo';

// Itens do menu na ordem do protótipo aprovado. Só entram as telas que já existem: as outras chegam
// com as suas fases (roadmap). Cada item some para quem não tem a permissão da tela; os itens de
// "Sua conta" são da própria pessoa (valem para todas as empresas, inclusive sem empresa ativa).
// Os grupos de ferramenta ficam em "Mais ferramentas": recolhido no Lite, aberto no Pro
// (ux-modelo-interface §4.1).

export type ItemNav = {
  href: string;
  rotulo: string;
  /** Título da tela e da trilha, quando difere do rótulo curto do menu. */
  titulo?: string;
  icone: NomeIcone;
  /** Sem permissão = tela da própria pessoa (Segurança da conta). */
  permissao?: string;
  /**
   * Mostra ao lado um número: os avisos (crítico + atenção), os pedidos esperando aprovação ou, no Resumo, os
   * pontos que pedem a pessoa (os avisos e, havendo pedido esperando, mais um); em Comentários, os que pedem resposta;
   * no Direct, as conversas que esperam resposta.
   */
  contador?: 'atencao' | 'aprovacoes' | 'resumo' | 'criativos' | 'comentarios' | 'direct';
  /** A tela tem as duas visões (Lite e Pro): o seletor de modo aparece no topo. */
  modos?: boolean;
  /**
   * Item de um modo só: a página inicial muda com ele (Resumo no Lite, Atenção no Pro; protótipo P8). No outro
   * modo, o item aparece se o grupo não tem nenhum item daquele modo para a pessoa (sem ver as vendas, não há
   * Resumo, e a Atenção fica no Lite também).
   */
  soNo?: Modo;
};
export type GrupoNav = {
  id: string;
  rotulo: string;
  pessoal?: boolean;
  /** Grupo de ferramentas: no Lite, fica dentro de "Mais ferramentas" (recolhido); no Pro, aberto. */
  ferramenta?: boolean;
  itens: ItemNav[];
};

export const NAVEGACAO: GrupoNav[] = [
  {
    id: 'agencia',
    rotulo: 'Agência',
    itens: [
      { href: '/resumo', rotulo: 'Resumo', icone: 'home', permissao: 'vendas.ver', contador: 'resumo', modos: true, soNo: 'lite' },
      { href: '/atencao', rotulo: 'Atenção', titulo: 'Atenção de mídia', icone: 'atencao', permissao: 'campanhas.ver', contador: 'atencao', modos: true, soNo: 'pro' },
      { href: '/aprovacoes', rotulo: 'Aprovações', icone: 'check-circle', permissao: 'campanhas.ver', contador: 'aprovacoes', modos: true },
      { href: '/resultados', rotulo: 'Resultados', icone: 'chart', permissao: 'vendas.ver', modos: true },
      { href: '/verba', rotulo: 'Verba do mês', icone: 'wallet', permissao: 'campanhas.ver', modos: true },
      { href: '/mensagens', rotulo: 'Mensagens', icone: 'send', permissao: 'campanhas.ver', modos: true },
      // A tela Avaliações é uma só nos dois modos (protótipo P17): sem o seletor de modo.
      { href: '/avaliacoes', rotulo: 'Avaliações', icone: 'message', permissao: 'campanhas.ver' },
      // Os comentários dos posts (P38, D-A6-84): logo depois de Avaliações, uma tela só nos dois modos.
      { href: '/comentarios', rotulo: 'Comentários', icone: 'reply', permissao: 'campanhas.ver', contador: 'comentarios' },
      // O Direct do Instagram (P39, A6 · Z12): logo depois de Comentários, uma tela só nos dois modos.
      { href: '/direct', rotulo: 'Direct', icone: 'instagram', permissao: 'campanhas.ver', contador: 'direct' },
      // A Agenda dos posts (P19, D-A6-24): logo abaixo de Avaliações, uma tela só nos dois modos.
      { href: '/agenda', rotulo: 'Agenda', icone: 'calendar', permissao: 'campanhas.ver' },
      { href: '/criativos', rotulo: 'Criativos', icone: 'image', permissao: 'campanhas.ver', contador: 'criativos', modos: true },
      { href: '/equipe', rotulo: 'Sua equipe', icone: 'users', permissao: 'campanhas.ver', modos: true },
      { href: '/marca', rotulo: 'Minha marca', icone: 'palette', permissao: 'dossie.ver' },
      // Fotos (P20): logo abaixo de Minha marca, uma tela só nos dois modos (como Minha marca).
      { href: '/fotos', rotulo: 'Fotos', icone: 'camera', permissao: 'fotos.ver' },
      { href: '/contas', rotulo: 'Contas conectadas', icone: 'plug', permissao: 'contas.ver' },
      { href: '/pessoas', rotulo: 'Pessoas e acessos', icone: 'user-plus', permissao: 'pessoas.ver' },
      // Plano e cobrança (P26, W5): depois de Pessoas e acessos, só para o Dono e quem tem a cobrança liberada (D-A7-13).
      { href: '/cobranca', rotulo: 'Plano e cobrança', icone: 'wallet', permissao: 'cobranca.ver' },
    ],
  },
  {
    // A agência (P27; A7, W6, parte 5): só os papéis da agência têm `agencia.*`, então o grupo só aparece com a agência
    // ativa (e o da empresa some, sem as permissões das empresas). O menu mostra o nome da agência no lugar do rótulo.
    id: 'parceiro',
    rotulo: 'Agência',
    itens: [
      { href: '/agencia/clientes', rotulo: 'Clientes', icone: 'briefcase', permissao: 'agencia.ver' },
      // Os relatórios do mês dos clientes (P29; A7, W7, parte 5b).
      { href: '/agencia/relatorios', rotulo: 'Relatórios', icone: 'file', permissao: 'agencia.ver' },
      { href: '/agencia/time', rotulo: 'Time da agência', icone: 'users', permissao: 'agencia.ver' },
      // A marca da agência (P29; A7, W7, parte 5a): a dona e o administrador.
      { href: '/agencia/marca', rotulo: 'A marca da agência', icone: 'palette', permissao: 'agencia.clientes' },
    ],
  },
  {
    id: 'operacao',
    rotulo: 'Operação',
    ferramenta: true,
    itens: [{ href: '/links', rotulo: 'Links e cupons', icone: 'link', permissao: 'vendas.ver' }],
  },
  {
    id: 'conta',
    rotulo: 'Sua conta',
    pessoal: true,
    itens: [{ href: '/seguranca', rotulo: 'Segurança da conta', icone: 'shield' }],
  },
];

/** A tela do item está aberta (a própria rota ou uma rota abaixo dela). */
export function itemAtual(caminho: string, href: string): boolean {
  return caminho === href || caminho.startsWith(`${href}/`);
}

/**
 * Telas abaixo de um item do menu, com título próprio na trilha. `modos`: a subtela tem as visões Lite e
 * Pro? (A revisão da semana e o relatório do mês são um só; o seletor some neles.)
 */
const SUBTELAS: Record<string, { titulo: string; modos: boolean }> = {
  '/resultados/revisao': { titulo: 'Resultados · Revisão da semana', modos: false },
  '/resultados/relatorio': { titulo: 'Resultados · Relatório do mês', modos: false },
  // Revisar e mandar o relatório de um cliente (P29; A7, W7, parte 5b).
  '/agencia/relatorios/revisar': { titulo: 'Relatórios · Revisar e mandar', modos: false },
  // A loja no mapa e Sua região (P40, D-RG-11 e D-RG-19): abaixo de Minha marca, que é uma tela só, mas com Lite e Pro.
  '/marca/regiao': { titulo: 'Minha marca · Região', modos: true },
  // O raio-x do Instagram (P48, D-PC-30): abaixo de Minha marca, com Lite e Pro, como a Região.
  '/marca/raio-x': { titulo: 'Minha marca · Raio-x do Instagram', modos: true },
  // O calendário do plano de conteúdo (P47; PC5, parte 4): abaixo da Agenda, que é uma tela só, mas com Lite e Pro.
  '/agenda/plano': { titulo: 'Agenda · Calendário de conteúdo', modos: true },
  // As peças de uma semana do plano (P47; PC6, parte 2): sem Lite e Pro, como a Agenda (a prévia de cada peça é a mesma).
  '/agenda/pecas': { titulo: 'Agenda · Peças da semana', modos: false },
  // O ajuste da semana do plano (P47, estados 25 e 28; PC8, parte 2): com Lite e Pro, como o calendário (no Pro, as regras
  // com o código e os números que as decidiram, com o período).
  '/agenda/plano/ajuste': { titulo: 'Agenda · Ajuste do plano', modos: true },
};

export function tituloDa(caminho: string): string {
  const sub = SUBTELAS[caminho];
  if (sub) return sub.titulo;
  for (const g of NAVEGACAO) for (const i of g.itens) if (itemAtual(caminho, i.href)) return i.titulo ?? i.rotulo;
  return 'Liame';
}

/** Tela da própria pessoa: abre sem empresa ativa e mostra o nome dela na trilha. */
export function rotaPessoal(caminho: string): boolean {
  return NAVEGACAO.some((g) => g.pessoal && g.itens.some((i) => itemAtual(caminho, i.href)));
}

/**
 * Itens que a pessoa vê no grupo: some o que exige permissão que ela não tem (o servidor também barra) e, com o
 * modo dado, o item do outro modo (salvo quando o grupo não tem nenhum item deste modo para ela).
 */
export function itensVisiveis(grupo: GrupoNav, pode: (permissao: string) => boolean, modo?: Modo): ItemNav[] {
  const permitidos = grupo.itens.filter((i) => !i.permissao || pode(i.permissao));
  if (!modo) return permitidos;
  const temDoModo = permitidos.some((i) => i.soNo === modo);
  return permitidos.filter((i) => !i.soNo || i.soNo === modo || !temDoModo);
}

/** A tela aberta está num grupo de ferramentas ("Mais ferramentas" começa aberto nela). */
export function emFerramenta(caminho: string): boolean {
  return NAVEGACAO.some((g) => g.ferramenta && g.itens.some((i) => itemAtual(caminho, i.href)));
}

/** A tela aberta tem as visões Lite e Pro e a pessoa pode vê-la (sem permissão, a tela é só o aviso). */
export function temModos(caminho: string, pode: (permissao: string) => boolean): boolean {
  const sub = SUBTELAS[caminho];
  if (sub && !sub.modos) return false;
  // A subtela com modos os tem mesmo quando o item de cima é uma tela só (Minha marca › Região).
  return NAVEGACAO.some((g) => g.itens.some((i) => (i.modos || sub?.modos) && itemAtual(caminho, i.href) && (!i.permissao || pode(i.permissao))));
}
