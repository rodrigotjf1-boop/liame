import { describe, expect, it } from 'vitest';
import { conferirPedido } from '../src/ai/criativo/contexto.js';
import { conferirPeca } from '../src/ai/criativo/peca.js';
import { conferirPedidoDoCrm } from '../src/ai/crm/contexto.js';
import { conferirMensagem } from '../src/ai/crm/mensagem.js';
import { conferirTextoDoPost } from '../src/ai/social/post.js';
import { problemasDaResposta } from '../src/actions/avaliacao-plano.js';
import { problemasDaRespostaAoComentario } from '../src/actions/comentario-plano.js';
import { mensagemDoAchado, mensagemDoProblema } from '../src/criativo/base.js';
import { frasePromocaoRestrita, promocaoRestrita, recusaDaPromocao, REGRA_DA_PROMOCAO, type RegraDaPromocao } from '../src/policy/promocao.js';
import { conferirTexto } from '../src/policy/texto.js';

// A trava da promoção que a lei ou a plataforma não deixa divulgar (AG3), sem banco. Cada regra tem o que barra e, tão
// importante quanto, a frase normal de restaurante que não pode ser barrada: a pessoa não tem como forçar a passagem.

const regras = (texto: string): RegraDaPromocao[] => promocaoRestrita(texto).map((a) => a.regra);
const barra = (regra: RegraDaPromocao, textos: string[]) => {
  for (const t of textos) expect(regras(t), t).toContain(regra);
};
const passa = (textos: string[]) => {
  for (const t of textos) expect(regras(t), t).toEqual([]);
};

describe('sorteio, rifa e vale-brinde (Lei 5.768/1971)', () => {
  it('barra o sorteio com a palavra e sem ela', () => {
    barra('sorteio_sem_autorizacao', [
      'SORTEIO! Curta, comente e marque dois amigos.',
      'Vamos sortear um combo na sexta.',
      'Participe do nosso sorteio de Natal.',
      'Rifa solidária: R$ 5,00 o número.',
      'Cada pedido leva um vale-brinde.',
      'Cada pedido leva um vale brinde.',
      'Peça hoje e receba o seu cupom da sorte.',
      'Marque três amigos e concorra a um jantar para dois.',
      'Quem comentar está concorrendo ao combo da casa.',
    ]);
    expect(promocaoRestrita('Participe do nosso SORTEIO e do outro sorteio')).toEqual([{ regra: 'sorteio_sem_autorizacao', trecho: 'sorteio' }]);
  });

  it('passa com o número do certificado de autorização no texto', () => {
    passa(['Sorteio de Natal. Certificado de Autorização SPA/MF nº 04.012345/2026.', 'Concorra a um ano de pizza! Certificado de autorização n. 04.012345/2026']);
    // A palavra sem o número não serve.
    expect(regras('Sorteio de Natal com certificado de autorização.')).toEqual(['sorteio_sem_autorizacao']);
  });

  it('não barra o prêmio sem sorte, o concurso cultural, o sorteio dos outros nem palavra parecida', () => {
    passa([
      'Sem sorteio: todo mundo ganha uma sobremesa hoje.',
      'Aqui não tem sorteio, todo pedido leva batata.',
      'Concurso cultural: a melhor frase leva um jantar. Concorra a um lugar na parede!',
      'O sorteio da Copa é hoje às 14h, com telão e chope gelado.',
      'Hoje tem sorteio dos grupos no telão.',
      'Tábua de frios sortidos e doces sortidos.',
      'Boa sorte na prova! Passa aqui depois.',
      'Nosso smash não tem concorrente.',
      'Brinde em todo pedido de sexta.',
    ]);
  });
});

describe('"se atrasar, é grátis" (Lei 12.436/2011, art. 1º, II)', () => {
  it('barra a dispensa do pagamento pela entrega fora do prazo, nas duas ordens', () => {
    barra('gratis_se_atrasar', [
      'Atrasou? É grátis!',
      'Se a entrega atrasar, o lanche sai de graça.',
      'Passou de 40 minutos, você não paga.',
      'Entrega em 30 minutos ou é grátis.',
      '30 min ou de graça!',
      'Se demorar, é por nossa conta.',
      'Seu pedido é grátis se atrasar.',
      'Você não paga nada caso o motoboy demore.',
      'Não chegou em 45 minutos? Devolvemos o seu dinheiro.',
    ]);
  });

  it('não barra entrega grátis, prazo, atraso explicado nem o atendimento na mesa', () => {
    passa([
      'Entrega grátis acima de R$ 60,00.',
      'Entrega grátis e sem atraso.',
      'Com a chuva, o pedido pode demorar um pouco. Frete grátis continua valendo.',
      'Chega em até 40 minutos.',
      'Frete grátis hoje! Se demorar, avise a gente pelo WhatsApp.',
      'Almoço executivo na mesa em 20 minutos ou é por conta da casa.',
      'Não demore: a promoção acaba às 22h.',
    ]);
    // Na mesa e na entrega ao mesmo tempo, a regra da entrega vale.
    expect(regras('Na mesa ou no delivery: atrasou, é grátis.')).toEqual(['gratis_se_atrasar']);
  });
});

describe('brinde em troca de avaliação (política do Google)', () => {
  it('barra a troca, nas duas ordens', () => {
    barra('brinde_por_avaliacao', [
      'Avalie a gente no Google e ganhe um refrigerante.',
      'Avalie no Google! Ganhe 10% na próxima.',
      'Ganhe um brinde ao avaliar a loja no Google.',
      'Sua avaliação vale um desconto.',
      'Deixe sua avaliação e leve uma cortesia.',
      'Deixe 5 estrelas e ganhe uma sobremesa.',
    ]);
  });

  it('não barra o pedido de avaliação sem troca, a nota da casa nem dois assuntos no mesmo post', () => {
    passa([
      'Gostou? Avalie a gente no Google, sua opinião ajuda muito.',
      'Nota 4,9 nas avaliações do Google. Cupom NATAL10 com 10% hoje.',
      'Avalie a gente no Google! Cupom NATAL10 no cardápio.',
      'Obrigado por avaliar. Até a próxima!',
      'Leve 2 e ganhe uma batata.',
    ]);
  });
});

describe('a frase para a pessoa', () => {
  it('diz o que é, por que não pode e o que fazer no lugar; a recusa é a do primeiro texto com problema', () => {
    const frase = frasePromocaoRestrita({ regra: 'sorteio_sem_autorizacao', trecho: 'sorteio' });
    expect(frase).toContain('"sorteio"');
    expect(frase).toContain('Ministério da Fazenda');
    expect(frase).toContain('todo cliente ganha');
    expect(recusaDaPromocao(['Smash novo na casa.', null, undefined, ''])).toBeNull();
    expect(recusaDaPromocao(['Smash novo.', 'Atrasou? É grátis!'])).toContain('Lei 12.436/2011');
    for (const r of Object.values(REGRA_DA_PROMOCAO)) for (const t of [r.nome, r.porque]) expect(t.endsWith('.'), t).toBe(false);
  });

  it('a conversa e a explicação seguem podendo falar de sorteio: a regra não está nas de todo texto', () => {
    expect(conferirTexto('Sorteio pede autorização do Ministério da Fazenda antes de divulgar.')).toEqual([]);
  });
});

describe('a trava está em todo texto que vai a público', () => {
  const SORTEIO = 'Participe do nosso sorteio de sexta.';

  it('no post, no Story e nos cartões (a conferência do post)', () => {
    const base = { item: SORTEIO, dia: 'sexta-feira, 18/12/2026', fatos: SORTEIO, proibidas: [], concorrentes: [], canais: ['instagram' as const], link: false, fotos: ['F1'] };
    const c = conferirTextoDoPost(SORTEIO, 'instagram', base);
    expect(c.situacao).toBe('barrou');
    expect(c.itens.find((i) => i.item === 'regras_da_liame')!.achados).toEqual([{ tipo: 'sorteio_sem_autorizacao', trecho: 'sorteio' }]);
  });

  it('na peça de anúncio da IA e na que a pessoa escreveu, com a frase inteira para a tela', () => {
    const base = { oferta: SORTEIO, fatos: '', proibidas: [], concorrentes: [], instrucao: null };
    for (const autor of ['ia', 'pessoa'] as const) {
      const c = conferirPeca({ titulo: 'Sexta', texto: SORTEIO }, base, autor);
      expect(c.situacao).toBe('barrou');
      const achado = c.itens.flatMap((i) => i.achados).find((a) => a.tipo === 'sorteio_sem_autorizacao')!;
      expect(mensagemDoAchado(achado)).toContain('Ministério da Fazenda');
    }
  });

  it('no pedido ao Criativo e ao CRM, antes de gastar IA', () => {
    const doCriativo = conferirPedido({ oferta: SORTEIO, instrucao: 'Diga que é grátis se atrasar', variacoes: 1 }, { proibidas: [], concorrentes: [] });
    expect(doCriativo.map((p) => [p.campo, p.motivo])).toEqual([
      ['oferta', 'sorteio_sem_autorizacao'],
      ['instrucao', 'gratis_se_atrasar'],
    ]);
    for (const p of doCriativo) expect(mensagemDoProblema(p)).toMatch(/Lei (5\.768\/1971|12\.436\/2011)/);
    const doCrm = conferirPedidoDoCrm({
      motivo: 'promocao',
      oferta: SORTEIO,
      publico: { nome: 'Quem pediu', regra: 'Pediu nos últimos 30 dias', pessoas: 10 },
      cupom: { beneficio: '10% de desconto', validade: 'até 31/12/2026' },
    });
    expect(doCrm).toEqual([{ campo: 'oferta', motivo: 'sorteio_sem_autorizacao', trecho: 'sorteio' }]);
  });

  it('na mensagem de promoção e na resposta pública a avaliação e a comentário', () => {
    const mensagem = conferirMensagem(
      { nome: 'Sexta', corpo: `Oi, {{1}}! ${SORTEIO} Use {{2}} no pedido.` },
      { oferta: SORTEIO, cupom: { beneficio: '10% de desconto', validade: 'até 31/12/2026' }, fatos: '', proibidas: [], concorrentes: [] },
    );
    expect(mensagem.itens.flatMap((i) => i.achados.map((a) => a.tipo))).toContain('sorteio_sem_autorizacao');
    for (const problemas of [problemasDaResposta(SORTEIO), problemasDaRespostaAoComentario(SORTEIO)]) {
      expect(problemas).toHaveLength(1);
      expect(problemas[0]).toContain('sorteio');
    }
  });
});
