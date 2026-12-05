import { describe, expect, it } from 'vitest';
import { conferirAntesDePublicar, MOTIVOS_DA_CONFERENCIA, PRODUTO_FORA_DE_VENDA, REGRAS_MUDARAM } from '../src/conteudo/criacao-ia.js';
import { REGRAS_DE_TEXTO_VERSAO } from '../src/policy/texto.js';
import { contaQueFalta, type EstadoDoPost, recusaNaHoraDeSair } from '../src/posts/post-plano.js';

// PC13, sem rede e sem banco: a conferência antes de publicar o post agendado pela aprovação única
// (`conteudo/criacao-ia.ts`, `docs/plano-conteudo.md` §18.7): os quatro itens, cada um conferido, na ordem do pedido, e a
// frase do primeiro que falhou. E a conta conectada sozinha (`contaQueFalta`), a mesma regra da hora de sair de todo post.

const ID = '01a1b2c3-0000-7000-8000-000000000001';
const base: EstadoDoPost = {
  post: ID,
  foto: { id: '01a1b2c3-0000-7000-8000-000000000002', sha256: 'a'.repeat(64) },
  recorte: null,
  hora: '2026-12-10T22:00:00.000Z',
  hora_local: '19:00',
  canais: [
    { canal: 'instagram', conta: '01a1b2c3-0000-7000-8000-000000000003', texto: 'Smash duplo hoje. Peça pelo link da bio.', situacao: 'aguardando' },
    { canal: 'facebook', conta: '01a1b2c3-0000-7000-8000-000000000004', texto: 'Smash duplo hoje: liame.link/abc', situacao: 'aguardando' },
  ],
};
const semFoto: EstadoDoPost = { ...base, foto: null };
const semConta: EstadoDoPost = { ...base, canais: [base.canais[0]!, { ...base.canais[1]!, conta: null }] };
const peca = { produto: 'SMASH2', versaoDasRegras: REGRAS_DE_TEXTO_VERSAO };
const AVENDA = new Set(['SMASH2', 'TRIO08']);

describe('a conferência antes de publicar (PC13, §18.7)', () => {
  it('o caminho feliz: o produto à venda, a foto nas Fotos, as contas conectadas e as regras de agora: nada falha', () => {
    expect(conferirAntesDePublicar(base, peca, AVENDA)).toEqual({ falhas: [], frase: null });
  });

  it('cada item sozinho: o código e a frase dele', () => {
    expect(conferirAntesDePublicar(base, { ...peca, produto: 'COMBO9' }, AVENDA)).toEqual({ falhas: ['produto_fora_de_venda'], frase: PRODUTO_FORA_DE_VENDA });
    expect(conferirAntesDePublicar(semFoto, peca, AVENDA)).toEqual({ falhas: ['midia_fora_de_fotos'], frase: recusaNaHoraDeSair(semFoto) });
    expect(conferirAntesDePublicar(semConta, peca, AVENDA)).toEqual({ falhas: ['conta_desconectada'], frase: recusaNaHoraDeSair(semConta) });
    expect(conferirAntesDePublicar(base, { ...peca, versaoDasRegras: REGRAS_DE_TEXTO_VERSAO + 1 }, AVENDA)).toEqual({ falhas: ['regras_mudaram'], frase: REGRAS_MUDARAM });
    // A versão de agora é a que a conferência recebe (o padrão é `REGRAS_DE_TEXTO_VERSAO`).
    expect(conferirAntesDePublicar(base, peca, AVENDA, REGRAS_DE_TEXTO_VERSAO + 1).falhas).toEqual(['regras_mudaram']);
  });

  it('várias falhas: todas, na ordem do pedido, e a frase do primeiro', () => {
    const tudo = conferirAntesDePublicar({ ...semFoto, canais: semConta.canais }, { produto: 'COMBO9', versaoDasRegras: 0 }, AVENDA);
    expect(tudo).toEqual({ falhas: [...MOTIVOS_DA_CONFERENCIA], frase: PRODUTO_FORA_DE_VENDA });
    const duas = conferirAntesDePublicar(semConta, { ...peca, versaoDasRegras: 0 }, AVENDA);
    expect(duas.falhas).toEqual(['conta_desconectada', 'regras_mudaram']);
    expect(duas.frase).toBe(recusaNaHoraDeSair(semConta));
  });

  it('o que não barra: sem a lista do cardápio (nula, como a R7 de hoje), a peça sem produto e o Story sem versão', () => {
    expect(conferirAntesDePublicar(base, { ...peca, produto: 'COMBO9' }, null).falhas).toEqual([]);
    expect(conferirAntesDePublicar(base, { ...peca, produto: null }, AVENDA).falhas).toEqual([]);
    expect(conferirAntesDePublicar(base, { ...peca, versaoDasRegras: null }, AVENDA).falhas).toEqual([]);
    // A lista vazia (o cardápio lido sem nada à venda) barra.
    expect(conferirAntesDePublicar(base, peca, new Set()).falhas).toEqual(['produto_fora_de_venda']);
  });
});

describe('a conta conectada sozinha (`contaQueFalta`), a mesma regra da hora de sair', () => {
  it('o canal que já saiu não conta; o que falta e está sem conta, sim; a frase é a da hora de sair', () => {
    expect(contaQueFalta(base)).toBeNull();
    expect(contaQueFalta(semConta)).toBe(recusaNaHoraDeSair(semConta));
    expect(contaQueFalta(semConta)).toMatch(/não está conectada à marca agora/);
    const jaSaiuNoFacebook: EstadoDoPost = { ...semConta, canais: [semConta.canais[0]!, { ...semConta.canais[1]!, situacao: 'publicado' }] };
    expect(contaQueFalta(jaSaiuNoFacebook)).toBeNull();
    const publicando: EstadoDoPost = { ...semConta, canais: [semConta.canais[0]!, { ...semConta.canais[1]!, situacao: 'publicando' }] };
    expect(contaQueFalta(publicando)).toBe(recusaNaHoraDeSair(semConta));
    // A hora de sair continua: sem canal para sair, "já saiu" vem antes da foto e da conta.
    expect(recusaNaHoraDeSair({ ...semFoto, canais: base.canais.map((c) => ({ ...c, situacao: 'publicado' as const })) })).toMatch(/já saiu/);
  });
});
