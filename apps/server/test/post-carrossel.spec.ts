import { describe, expect, it } from 'vitest';
import { pedeUmPostNovo } from '../src/actions/post-publicacao.js';
import { postJaNaPagina } from '../src/connectors/meta/publicacao.js';
import { type EstadoDoPost, planoDeTentarDeNovo, planoDoPost, recusaNaHoraDeSair } from '../src/posts/post-plano.js';
import { areaNaProporcao, cabeNaProporcao, proporcaoDoCarrossel } from '../src/posts/recorte.js';

// PC7, parte 1, sem rede e sem banco: o carrossel no trilho. A proporção pela primeira foto e a área de cada foto na
// proporção do carrossel (V140: um caso de cada orientação, em pé, quadrada e deitada baixa); o post com várias fotos que
// já saiu na Página (a conferência da nova tentativa); o estado e o plano do pedido com as fotos (o post de foto segue com o
// estado de antes); e os motivos do carrossel que pedem um post novo.

const SHA = (c: string) => c.repeat(64);

/** O estado do carrossel como o conector o lê, nos dois canais, esperando. */
function estadoDoCarrossel(o: Partial<EstadoDoPost> = {}): EstadoDoPost {
  return {
    post: '0192f1d4-3c1a-7b2e-9a10-5f1e2d3c4b5a',
    foto: { id: 'f1', sha256: SHA('a') },
    recorte: null,
    hora: '2026-12-01T22:00:00.000Z',
    hora_local: '19:00',
    canais: [
      { canal: 'instagram', conta: 'c-ig', texto: 'Arraste para o lado.', situacao: 'aguardando' },
      { canal: 'facebook', conta: 'c-pg', texto: 'Três jeitos de pedir.', situacao: 'aguardando' },
    ],
    itens: [
      { posicao: 1, foto: { id: 'f1', sha256: SHA('a') }, recorte: 0 },
      { posicao: 2, foto: { id: 'f2', sha256: SHA('b') }, recorte: null },
    ],
    proporcao: '4:5',
    ...o,
  };
}

describe('o carrossel no trilho (PC7, parte 1)', () => {
  it('a proporção do carrossel é a da primeira foto: em pé, 4:5; quadrada ou deitada, 1:1', () => {
    expect(proporcaoDoCarrossel(1080, 1350)).toBe('4:5');
    expect(proporcaoDoCarrossel(1200, 1800)).toBe('4:5');
    expect(proporcaoDoCarrossel(1080, 1080)).toBe('1:1');
    expect(proporcaoDoCarrossel(1600, 1200)).toBe('1:1');
  });

  it('a área de cada foto na proporção do carrossel: a mais larga perde dos lados, a mais alta em cima e embaixo, na posição escolhida', () => {
    // Já na proporção (com a folga de 0,1%): vai inteira.
    expect(areaNaProporcao(1080, 1350, '4:5', 50)).toBeNull();
    expect(areaNaProporcao(1080, 1080, '1:1', 0)).toBeNull();
    expect(areaNaProporcao(1081, 1080, '1:1', 0)).toBeNull();
    expect(cabeNaProporcao(1080, 1350, '4:5')).toBe(true);
    expect(cabeNaProporcao(1080, 1080, '4:5')).toBe(false);
    // Deitada (4:3) no 4:5: a largura vira 960, da esquerda para a direita.
    expect(areaNaProporcao(1600, 1200, '4:5', 0)).toEqual({ left: 0, top: 0, width: 960, height: 1200 });
    expect(areaNaProporcao(1600, 1200, '4:5', 50)).toEqual({ left: 320, top: 0, width: 960, height: 1200 });
    expect(areaNaProporcao(1600, 1200, '4:5', 100)).toEqual({ left: 640, top: 0, width: 960, height: 1200 });
    // Em pé (2:3) no 4:5: a altura vira 1.500, do topo para baixo.
    expect(areaNaProporcao(1200, 1800, '4:5', 0)).toEqual({ left: 0, top: 0, width: 1200, height: 1500 });
    expect(areaNaProporcao(1200, 1800, '4:5', 100)).toEqual({ left: 0, top: 300, width: 1200, height: 1500 });
    // Quadrada no 4:5: perde dos lados.
    expect(areaNaProporcao(1080, 1080, '4:5', 50)).toEqual({ left: 108, top: 0, width: 864, height: 1080 });
    // No 1:1: a deitada (a cópia de 2.048 px), a deitada baixa e a em pé (9:16).
    expect(areaNaProporcao(2048, 1365, '1:1', 50)).toEqual({ left: 342, top: 0, width: 1365, height: 1365 });
    expect(areaNaProporcao(1920, 600, '1:1', 0)).toEqual({ left: 0, top: 0, width: 600, height: 600 });
    expect(areaNaProporcao(1080, 1920, '1:1', 100)).toEqual({ left: 0, top: 840, width: 1080, height: 1080 });
    // A posição fora da faixa vai para a ponta; sem medidas, nada.
    expect(areaNaProporcao(1600, 1200, '4:5', 250)).toEqual({ left: 640, top: 0, width: 960, height: 1200 });
    expect(areaNaProporcao(0, 1200, '4:5', 50)).toBeNull();
  });

  it('o post com várias fotos que já saiu na Página: pelo texto, desde a criação, sem os de outros canais', () => {
    const desde = new Date('2026-12-01T22:00:00.000Z');
    const resposta = {
      data: [
        { id: '111_901', message: 'Outro texto', created_time: '2026-12-01T22:05:00+0000', permalink_url: 'https://www.facebook.com/111/posts/901' },
        { id: '111_902', message: ' Três jeitos de pedir.\r\n', created_time: '2026-12-01T22:03:00+0000', permalink_url: 'https://www.facebook.com/111/posts/902' },
        { id: '111_903', message: 'Três jeitos de pedir.', created_time: '2026-12-01T21:00:00+0000', permalink_url: 'https://www.facebook.com/111/posts/903' },
      ],
    };
    expect(postJaNaPagina(resposta, 'Três jeitos de pedir.', desde)).toEqual({ id: '111_902', link: 'https://www.facebook.com/111/posts/902' });
    // O que outro canal do Liame já guardou não é este (ERR-206); o de antes da criação também não.
    expect(postJaNaPagina(resposta, 'Três jeitos de pedir.', desde, new Set(['111_902']))).toBeNull();
    // O id fora do formato da Página e o endereço de outro domínio não passam.
    expect(postJaNaPagina({ data: [{ id: '902', message: 'X', created_time: '2026-12-01T22:03:00+0000' }] }, 'X', desde)).toBeNull();
    expect(postJaNaPagina({ data: [{ id: '111_9', message: 'X', created_time: '2026-12-01T22:03:00+0000', permalink_url: 'https://exemplo.com/p' }] }, 'X', desde)).toEqual({
      id: '111_9',
      link: null,
    });
    expect(postJaNaPagina(null, 'X', desde)).toBeNull();
  });

  it('o estado e o plano do pedido levam as fotos; a foto apagada segura o post; o post de foto segue com o estado de antes', () => {
    const plano = planoDoPost(estadoDoCarrossel());
    expect(plano.ok).toBe(true);
    if (!plano.ok) return;
    expect(plano.desejado.itens).toEqual(estadoDoCarrossel().itens);
    expect(plano.desejado.proporcao).toBe('4:5');
    expect(plano.desejado.canais.map((c) => c.situacao)).toEqual(['publicado', 'publicado']);

    const semFoto = estadoDoCarrossel({
      itens: [
        { posicao: 1, foto: { id: 'f1', sha256: SHA('a') }, recorte: 0 },
        { posicao: 2, foto: null, recorte: null },
      ],
    });
    const frase = 'Uma das fotos deste carrossel foi apagada nas Fotos: o post não sai. Faça um post novo com as fotos de agora.';
    expect(planoDoPost(semFoto)).toEqual({ ok: false, motivo: frase });
    expect(recusaNaHoraDeSair(semFoto)).toBe(frase);
    expect(planoDoPost(estadoDoCarrossel({ foto: null }))).toEqual({ ok: false, motivo: frase });
    // A nova tentativa com um canal no ar: as fotos seguem no plano.
    const umNoAr = estadoDoCarrossel({
      canais: [
        { canal: 'instagram', conta: 'c-ig', texto: 'Arraste para o lado.', situacao: 'publicado' },
        { canal: 'facebook', conta: 'c-pg', texto: 'Três jeitos de pedir.', situacao: 'aguardando' },
      ],
    });
    const tentativa = planoDeTentarDeNovo(umNoAr);
    expect(tentativa.ok && tentativa.desejado.itens).toEqual(umNoAr.itens);
    // Uma foto só não é carrossel (o estado não passa).
    expect(planoDoPost(estadoDoCarrossel({ itens: [{ posicao: 1, foto: { id: 'f1', sha256: SHA('a') }, recorte: null }] })).ok).toBe(false);

    // O post de foto: sem as chaves do carrossel no plano (o pedido aprovado não muda de plano).
    const deFoto = estadoDoCarrossel();
    delete deFoto.itens;
    delete deFoto.proporcao;
    const doPost = planoDoPost(deFoto);
    expect(doPost.ok && Object.keys(doPost.desejado).sort()).toEqual(['canais', 'foto', 'hora', 'hora_local', 'post', 'recorte']);
  });

  it('os motivos do carrossel que pedem um post novo (a foto recusada, o arquivo que sumiu, a foto grande para a Página)', () => {
    expect(pedeUmPostNovo('O Instagram não aceitou uma das fotos deste carrossel. O post não saiu no Instagram. Faça um post novo com outras fotos.')).toBe(true);
    expect(pedeUmPostNovo('A Página do Facebook não aceitou uma das fotos deste carrossel. O post não saiu na Página do Facebook. Faça um post novo com outras fotos.')).toBe(true);
    expect(pedeUmPostNovo('O arquivo de uma das fotos deste carrossel não está mais guardado no Liame. O post não saiu no Instagram. Faça um post novo.')).toBe(true);
    expect(pedeUmPostNovo('Uma das fotos deste carrossel passa de 4 MB, o limite da Página do Facebook. O post não saiu na Página do Facebook.')).toBe(true);
    // O que pode passar (a rede que não aceitou o post) continua com "Tentar de novo".
    expect(pedeUmPostNovo('O Instagram não aceitou o post. O post não saiu no Instagram.')).toBe(false);
  });
});
