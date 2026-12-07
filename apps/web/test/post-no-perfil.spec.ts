import type { ActionResponse, PostChannelResponse, PostResponse } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PreviaDoCanal } from '@/components/agenda/previa-do-canal';
import { oQueOPostTrouxe } from '@/components/agenda/post-trouxe';
import {
  avisoDeTentarDeNovo,
  campoDaRecusa,
  canaisDoLiame,
  dicaDoBotaoDoPerfil,
  dicaDoTexto,
  fotoPequenaParaOPerfil,
  LIMITE_DO_TEXTO,
  linhaDoCanal,
  ondeVaiInteira,
  perfilForaDoNovo,
} from '@/components/agenda/textos';
import { type AcaoDePost, canaisDaLista, postApresentado, resultadoDoPost } from '@/components/aprovacoes/post-textos';
import { ondeEstavaOLink, redeDoPost } from '@/components/resultados/posts';

// O post no Perfil da Empresa no Google, o terceiro canal do post (A6, Z5; P19), nas telas: o novo post (o canal só
// quando o servidor o manda, fora do Story, do vídeo e do carrossel, a foto pequena, o texto até 1.500 e o botão "Pedir
// online"), a prévia, a gaveta e a Agenda (o que o post trouxe, "Tentar de novo" nos canais que faltaram), Aprovações e
// Resultados. Datas fixas no fuso de São Paulo (LIC-006).

const SP = 'America/Sao_Paulo';
const sp = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`).toISOString();
const AGORA = new Date(sp('2026-12-07', '14:00'));
const id = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;
const LINK = 'https://cardapio.exemplo.com.br/loja?utm_source=google&utm_medium=social&utm_campaign=post&lk=LKPOSTGO01';
const semMarcas = (html: string) => html.replace(/<[^>]+>/g, '');

function canal(c: string, parcial: Partial<PostChannelResponse> = {}): PostChannelResponse {
  return {
    channel: c,
    account_id: id(60),
    account_name: c === 'google' ? 'Casa Brasa Centro' : '@casabrasa',
    text: 'Sexta é dia de combo.',
    status: 'publicado',
    permalink: null,
    error: null,
    published_at: sp('2026-12-07', '12:00'),
    removed_at: null,
    metrics: null,
    metrics_status: null,
    metrics_read_at: null,
    retry_until: null,
    ...parcial,
  };
}

function post(parcial: Partial<PostResponse> = {}, canais: PostChannelResponse[] = [canal('instagram'), canal('google')]): PostResponse {
  return {
    id: id(1),
    brand_id: id(50),
    kind: 'post',
    photo_id: id(80),
    crop_pos: null,
    publish_at: sp('2026-12-07', '12:00'),
    action_id: id(500),
    status: 'publicado',
    created_at: sp('2026-12-06', '10:15'),
    channels: canais,
    removal: null,
    link: LINK,
    link_orders: { orders: 0, revenue_micros: '0', with_ad_orders: 0 },
    ...parcial,
  };
}

describe('o novo post com o Perfil no Google', () => {
  it('o canal só aparece quando o servidor o manda (a loja do Perfil e a função ligadas); o Instagram e a Página, sempre', () => {
    expect(canaisDoLiame([{ channel: 'instagram' }, { channel: 'facebook' }])).toEqual(['instagram', 'facebook']);
    expect(canaisDoLiame([{ channel: 'instagram' }, { channel: 'facebook' }, { channel: 'google' }])).toEqual(['instagram', 'facebook', 'google']);
    expect(canaisDoLiame([])).toEqual(['instagram', 'facebook']);
  });

  it('o Perfil leva o post com uma foto: o Story, o vídeo e o carrossel o deixam de fora, com o porquê; a recusa do servidor vai para os canais', () => {
    expect(perfilForaDoNovo({ story: false, midia: 'foto' })).toBeNull();
    expect(perfilForaDoNovo({ story: true, midia: 'foto' })).toBe('O Story não sai no Perfil no Google: só no Instagram e na Página do Facebook.');
    expect(perfilForaDoNovo({ story: false, midia: 'video' })).toBe('O vídeo não sai no Perfil no Google pelo Liame: lá, o post leva uma foto.');
    expect(perfilForaDoNovo({ story: false, midia: 'carrossel' })).toBe('O carrossel não sai no Perfil no Google: lá, o post leva uma foto.');
    expect(campoDaRecusa('perfil-so-com-uma-foto')).toBe('canais');
    expect(campoDaRecusa('foto-pequena-para-o-google')).toBe('foto');
  });

  it('a foto pequena para o Perfil: menos de 250 px no lado menor ou menos de 10 KB; o limite do texto, 1.500', () => {
    expect(fotoPequenaParaOPerfil({ width: 1200, height: 250, bytes: 10_240 })).toBeNull();
    const aviso = 'O Perfil no Google aceita a foto com pelo menos 250 px no lado menor e 10 KB. Escolha outra foto, ou tire o Perfil no Google deste post.';
    expect(fotoPequenaParaOPerfil({ width: 1200, height: 249, bytes: 500_000 })).toBe(aviso);
    expect(fotoPequenaParaOPerfil({ width: 249, height: 1200, bytes: 500_000 })).toBe(aviso);
    expect(fotoPequenaParaOPerfil({ width: 1200, height: 900, bytes: 10_239 })).toBe(aviso);
    expect(LIMITE_DO_TEXTO.google).toBe(1500);
  });

  it('a dica do texto: o link vai no botão "Pedir online"; sem o cardápio, o post sai sem o botão, e o porquê', () => {
    expect(dicaDoTexto('google', { ok: true, reason: null })).toBe('O texto que sai no Perfil no Google, com a foto. O link do post vai no botão “Pedir online”, com o código só deste post.');
    expect(dicaDoBotaoDoPerfil({ ok: false, reason: 'sem_cardapio' })).toBe('Sem o cardápio do Regem ligado a uma loja desta marca, o post sai sem o botão “Pedir online”.');
    expect(dicaDoBotaoDoPerfil({ ok: false, reason: 'varias_lojas' })).toContain('mais de uma loja');
    expect(dicaDoBotaoDoPerfil({ ok: false, reason: 'outra_plataforma' })).toContain('outra plataforma');
  });

  it('onde a foto vai inteira, na dica do recorte: na Página, no Perfil e no pacote', () => {
    expect(ondeVaiInteira(['instagram'])).toBe('');
    expect(ondeVaiInteira(['instagram', 'facebook'])).toBe(' Na Página, a foto vai inteira.');
    expect(ondeVaiInteira(['instagram', 'google'])).toBe(' No Perfil no Google, a foto vai inteira.');
    expect(ondeVaiInteira(['instagram', 'facebook', 'google', 'tiktok'], 'ela')).toBe(' Na Página, no Perfil no Google e no pacote, ela vai inteira.');
  });

  it('a prévia do Perfil: o texto depois da foto e, com o link, o botão "Pedir online"', () => {
    const foto = { id: id(80), url: 'https://fotos.exemplo/f80.jpg', width: 1200, height: 900, product: 'Combo', description: 'O combo de sexta' } as never;
    const com = renderToStaticMarkup(createElement(PreviaDoCanal, { canal: 'google', conta: 'Casa Brasa Centro', texto: 'Sexta é dia de combo.', foto, recorte: null, botao: true }));
    expect(com).toContain('aria-label="Como sai: Perfil no Google"');
    expect(semMarcas(com)).toContain('no Perfil da Empresa');
    expect(com.indexOf('<img')).toBeLessThan(com.indexOf('Sexta é dia de combo.'));
    expect(com).toContain('<span class="po-botao-google">Pedir online</span>');
    const sem = renderToStaticMarkup(createElement(PreviaDoCanal, { canal: 'google', conta: 'Casa Brasa Centro', texto: 'Sexta é dia de combo.', foto, recorte: null }));
    expect(sem).not.toContain('Pedir online');
  });
});

describe('a gaveta, a Agenda e o que o post trouxe', () => {
  it('em cada canal: o Perfil publicado abre no Google', () => {
    const l = linhaDoCanal(canal('google', { permalink: 'https://local.google.com/place?id=1' }), post(), SP, '2026-12-07');
    expect(l).toMatchObject({ nome: 'Perfil no Google', rotuloDoEndereco: 'Ver no Google' });
  });

  it('"Tentar de novo" com dois canais faltando: os dois, juntos; com um, o de sempre', () => {
    const ate = sp('2026-12-08', '12:00');
    const dois = post({ status: 'em_parte' }, [
      canal('instagram'),
      canal('facebook', { status: 'falhou', published_at: null, retry_until: ate }),
      canal('google', { status: 'falhou', published_at: null, retry_until: ate }),
    ]);
    expect(avisoDeTentarDeNovo(dois, 'facebook', AGORA)).toBe('Tentando de novo na Página do Facebook e no Perfil no Google: o mesmo post aprovado, só nos canais que faltaram.');
    const um = post({ status: 'em_parte' }, [canal('instagram'), canal('google', { status: 'falhou', published_at: null, retry_until: ate })]);
    expect(avisoDeTentarDeNovo(um, 'google', AGORA)).toBe('Tentando de novo no Perfil no Google: o mesmo post aprovado, só no canal que faltou.');
  });

  it('os pedidos pelo link do post: o botão "Pedir online" do Perfil; com a Página, os dois lugares', () => {
    const zero = oQueOPostTrouxe(post(), AGORA, SP)!;
    expect(zero.pedidos).toEqual({
      tipo: 'zero',
      sub: 'O post saiu hoje, às 12:00. O link está no botão “Pedir online” do Perfil no Google. O pedido que chegar por ele aparece aqui e em Resultados.',
    });
    const com = oQueOPostTrouxe(post({ link_orders: { orders: 2, revenue_micros: '93800000', with_ad_orders: 0 } }), AGORA, SP)!;
    expect(com.pedidos.tipo === 'com' && com.pedidos.sub).toContain('Vieram pelo botão “Pedir online” do Perfil no Google e foram confirmados no caixa');
    const nosDois = oQueOPostTrouxe(post({}, [canal('instagram'), canal('facebook'), canal('google')]), AGORA, SP)!;
    expect(nosDois.pedidos.tipo === 'zero' && nosDois.pedidos.sub).toContain('O link está no fim do texto da Página e no botão “Pedir online” do Perfil no Google.');
    // O Perfil que não saiu: o link não foi ao ar.
    const naoSaiu = oQueOPostTrouxe(post({ status: 'em_parte' }, [canal('instagram'), canal('google', { status: 'falhou', published_at: null })]), AGORA, SP)!;
    expect(naoSaiu.pedidos).toEqual({
      tipo: 'sem-link',
      texto: 'O link do post ia no botão “Pedir online” do Perfil no Google, que não saiu: nenhum pedido pelo link. Se ele sair em “Tentar de novo”, o link vai junto.',
    });
  });

  it('os números do Perfil o Liame ainda não lê: sem quadro, e a frase diz por quê', () => {
    const t = oQueOPostTrouxe(post(), AGORA, SP)!;
    expect(t.redes.map((r) => r.canal)).toEqual(['instagram']);
    expect(t.foraDaLeitura).toBe('Os números do Perfil no Google o Liame ainda não lê.');
    expect(oQueOPostTrouxe(post({}, [canal('instagram'), canal('facebook')]), AGORA, SP)!.foraDaLeitura).toBeNull();
  });
});

describe('Aprovações e Resultados', () => {
  const pedido = (o: Partial<ActionResponse>, p: PostResponse): AcaoDePost =>
    ({
      id: id(9),
      tool: 'post_tentar_de_novo',
      action: 'post.tentar_de_novo',
      brand_id: id(50),
      provider: 'facebook_page',
      account_id: id(61),
      resource_id: `post:${id(1)}`,
      params: {},
      status: 'aprovada',
      mode: 'AUTO',
      approvals: [],
      created_at: sp('2026-12-07', '13:00'),
      updated_at: sp('2026-12-07', '13:00'),
      requested_by: { id: id(2), name: 'Rodrigo' },
      post: { ...p, timezone: SP },
      ...o,
    }) as unknown as AcaoDePost;

  it('a linha da lista e a nova tentativa com dois canais faltando', () => {
    const p = post({ status: 'publicando' }, [canal('instagram'), canal('facebook', { status: 'aguardando', published_at: null }), canal('google', { status: 'aguardando', published_at: null })]);
    expect(canaisDaLista(p)).toBe('Instagram · Página do Facebook · Perfil no Google');
    const a = pedido({}, p);
    expect(postApresentado(a, AGORA).titulo).toMatch(/^De novo na Página do Facebook e no Perfil no Google: post de /);
    // Só o Perfil faltando: o canal da conta do pedido.
    const so = pedido({ provider: 'google_business' }, post({ status: 'publicando' }, [canal('instagram'), canal('google', { status: 'aguardando', published_at: null })]));
    expect(postApresentado(so, AGORA).titulo).toMatch(/^De novo no Perfil no Google: post de /);
  });

  it('o resultado nos três canais e o "em parte" com três canais', () => {
    const tres = [canal('instagram'), canal('facebook'), canal('google')];
    const aprovado = { approvals: [{ approved_by: id(2), approver_name: 'Rodrigo', approver_role: 'dono', sufficient: true, current_plan: true, created_at: sp('2026-12-07', '11:00') }] };
    // Aprovado e esperando a hora: "Sai …, nos três canais" (antes, o número em algarismo: "nos 3 canais").
    const agendado = resultadoDoPost(pedido({ tool: 'post_publicar', action: 'post.publicar', status: 'aprovada', ...aprovado } as Partial<ActionResponse>, post({ status: 'agendado' }, tres)), AGORA);
    expect(agendado.titulo).toMatch(/^Aprovado por Rodrigo às \d{2}:\d{2}\. Sai .+, nos três canais\.$/);
    const emParte = resultadoDoPost(
      pedido({ tool: 'post_publicar', action: 'post.publicar', status: 'falhou', ...aprovado } as Partial<ActionResponse>, post({ status: 'em_parte' }, [canal('instagram'), canal('facebook'), canal('google', { status: 'falhou' })])),
      AGORA,
    );
    expect(emParte).toMatchObject({ titulo: 'Saiu em parte.', texto: 'Em algum canal o post não saiu; em outro, está no ar. Veja abaixo o motivo de cada um.' });
  });

  it('Resultados: o pedido que veio pelo botão do Perfil', () => {
    expect(redeDoPost('google')).toBe('Perfil no Google');
    expect(ondeEstavaOLink({ kind: 'post', channel: 'google' })).toBe('no botão “Pedir online” do Perfil no Google');
    expect(ondeEstavaOLink({ kind: 'post', channel: 'facebook' })).toBe('no fim do texto da Página');
  });
});
