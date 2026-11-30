import type { BrandPhoto, BrandPhotoQuality, BrandPhotoRequest, BrandPhotoUsage } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  aceitaDoPedido,
  erroDaLigacao,
  formatoDoPedido,
  fotosParaOPedido,
  oItemDoPedido,
  porqueDoPedido,
  prazoDoPedido,
  rotuloDaAba,
  textoDaLigacao,
} from '@/components/fotos/a-produzir-textos';
import { AbaAProduzir, type CargaDosPedidos } from '@/components/fotos/aba-a-produzir';
import { BibliotecaDaFoto } from '@/components/fotos/biblioteca-da-foto';
import { PLANO_NAO_ESCOLHE, textoDeLado, textoDoDescanso } from '@/components/fotos/biblioteca-textos';
import { FilaDoEnvio, type ItemDoEnvio } from '@/components/fotos/fila-do-envio';
import { GavetaEscolherParaOPedido } from '@/components/fotos/gaveta-escolher-para-o-pedido';

// "A produzir" em Fotos e a escolha do plano na gaveta (plano de conteúdo, PC3, parte 2; mockups/prototipo-raio-x-biblioteca.html,
// P48, estado `fotos-produzir` e os textos de `fotos-gaveta`; D-PC-37 e D-PC-39): o que `GET /v1/brand-photos/to-produce`
// manda vira a aba (cada pedido com o que mostrar, o formato, o prazo, o porquê e o caminho para o calendário; "Enviar a
// foto" e "Escolher de Fotos" para quem liga; o vazio, a leitura e o erro); a lista do envio diz o pedido; a gaveta
// "Escolher de Fotos" mostra só o que serve; e a gaveta da foto diz "O plano não escolhe esta foto sozinho; você pode
// escolher." quando o servidor deixa a foto de lado (`usage.left_out`). Os instantes saem do relógio local (V113).

const uuid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AGORA = new Date(2026, 10, 30, 15, 0);
const HOJE = '2026-11-30';
const local = (a: number, m: number, d: number, h: number, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
const conta = (html: string, trecho: string) => html.split(trecho).length - 1;
const nada = () => undefined;

function alvosQueFaltam(html: string): string[] {
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!));
  const alvos = [...html.matchAll(/ (?:for|aria-describedby|aria-labelledby|aria-controls)="([^"]+)"/g)].flatMap((m) => m[1]!.split(' '));
  return alvos.filter((a) => !ids.has(a));
}

function pedido(n: number, over: Partial<BrandPhotoRequest> = {}, item: Partial<BrandPhotoRequest['item']> = {}): BrandPhotoRequest {
  return {
    id: uuid(n),
    plan_id: uuid(70),
    what: 'Trio Kids na bandeja, de cima',
    media: 'foto',
    due_at: local(2026, 12, 1, 0, 0),
    item: { day: '2026-12-04', time: '18:00', format: 'carrossel', idea: 'O trio das crianças', why: 'É o 2º mais vendido (429 nas 4 semanas) e nunca apareceu no Instagram', ...item },
    piece_status: 'no_plano',
    ...over,
  };
}

const QUALIDADE: BrandPhotoQuality = { status: 'pronta', light_mean: 54.2, light_high: 82.4, sharpness: 0.81, warnings: [], marked_ok: null, similar: [], analyzed_at: local(2026, 11, 29, 10) };
const USO: BrandPhotoUsage = { items: [], total: 0, verdict: null, rests_until: null, rests_because_of: null, left_out: [] };
function foto(n: number, over: Partial<BrandPhoto> = {}, q: Partial<BrandPhotoQuality> = {}, u: Partial<BrandPhotoUsage> = {}): BrandPhoto {
  return {
    id: uuid(n),
    brand_id: uuid(9),
    product: `Produto ${n}`,
    description: '',
    width: 1600,
    height: 1600,
    bytes: 412_000,
    orientation: 'quadrada',
    narrow_for_instagram: false,
    instagram_crop: 'nenhum',
    uploaded_at: local(2026, 11, 18, 14, 52),
    uploaded_by: null,
    url: 'https://imagens.exemplo/foto.jpg?assinado',
    thumbnail_url: 'https://imagens.exemplo/foto-mini.jpg?assinado',
    urls_expire_at: new Date(AGORA.getTime() + 300_000).toISOString(),
    kind: 'foto_produto',
    quality: { ...QUALIDADE, ...q },
    usage: { ...USO, ...u },
    ...over,
  };
}

describe('"A produzir": os textos de cada pedido (P48, estado 25)', () => {
  it('o formato: a foto do feed e o carrossel em 4:5, o Story em 9:16, o Reels em vídeo com os limites de Fotos', () => {
    expect(formatoDoPedido(pedido(1))).toBe('Foto em pé (4:5)');
    expect(formatoDoPedido(pedido(1, {}, { format: 'foto' }))).toBe('Foto em pé (4:5)');
    expect(formatoDoPedido(pedido(1, {}, { format: 'story' }))).toBe('Foto em pé (9:16)');
    expect(formatoDoPedido(pedido(1, { media: 'video' }, { format: 'reels' }))).toBe('Vídeo em pé (9:16), de 3 a 90 segundos');
  });

  it('o porquê: o do item, com o ponto, e o item do plano que espera a mídia (o formato no masculino, V121)', () => {
    expect(porqueDoPedido(pedido(1))).toBe('É o 2º mais vendido (429 nas 4 semanas) e nunca apareceu no Instagram. O carrossel de sex 04/12, às 18:00 do plano espera esta foto.');
    expect(porqueDoPedido(pedido(1, { media: 'video' }, { format: 'reels', why: 'Os Reels puxam alcance!' }))).toBe('Os Reels puxam alcance! O Reels de sex 04/12, às 18:00 do plano espera este vídeo.');
    expect(oItemDoPedido(pedido(1, {}, { format: 'foto', day: '2026-12-31', time: '12:30' }))).toBe('O post de foto de qui 31/12, às 12:30');
    expect(oItemDoPedido(pedido(1, {}, { format: 'story', day: '2027-01-01' }))).toBe('O Story de sex 01/01, às 18:00');
  });

  it('o prazo: o fim da véspera do lote (a virada do mês e a do ano), a véspera do item às 14h, e o que já passou', () => {
    // O começo do dia do lote (00:00 de terça, 01/12) é o fim da véspera: segunda, 30/11, até 23:59.
    expect(prazoDoPedido(pedido(1), AGORA)).toEqual({ texto: 'seg 30/11, até 23:59', passou: false });
    expect(prazoDoPedido(pedido(1, { due_at: local(2027, 1, 1, 0, 0) }), AGORA).texto).toBe('qui 31/12, até 23:59');
    expect(prazoDoPedido(pedido(1, { due_at: local(2026, 12, 3, 14, 0) }), AGORA).texto).toBe('qui 03/12, até 14:00');
    // Um prazo de cada dia da semana (V194): o texto é sempre o do dia antes do lote.
    const dias = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
    for (let d = 6; d <= 12; d++) {
      const t = prazoDoPedido(pedido(1, { due_at: local(2026, 12, d, 0, 0) }), AGORA).texto;
      expect(t).toBe(`${dias[new Date(2026, 11, d - 1).getDay()]} ${String(d - 1).padStart(2, '0')}/12, até 23:59`);
    }
    expect(prazoDoPedido(pedido(1, { due_at: local(2026, 11, 30, 14, 0) }), AGORA)).toEqual({ texto: 'seg 30/11, até 14:00', passou: true });
  });

  it('a aba com a contagem; o que o seletor aceita; as mídias que servem (a regra do servidor)', () => {
    expect(rotuloDaAba(3)).toBe('A produzir (3)');
    expect(rotuloDaAba(0)).toBe('A produzir');
    expect(rotuloDaAba(null)).toBe('A produzir');
    expect(aceitaDoPedido(pedido(1), true)).toBe('image/jpeg,image/png,image/webp');
    expect(aceitaDoPedido(pedido(1, { media: 'video' }, { format: 'reels' }), true)).toBe('video/mp4,video/quicktime');
    expect(aceitaDoPedido(pedido(1, {}, { format: 'story' }), true)).toBe('image/jpeg,image/png,image/webp,video/mp4,video/quicktime');
    expect(aceitaDoPedido(pedido(1, {}, { format: 'story' }), false)).toBe('image/jpeg,image/png,image/webp');
    const fotos = [foto(1), foto(2, { kind: 'video' }), foto(3)];
    expect(fotosParaOPedido(fotos, pedido(1)).map((f) => f.id)).toEqual([uuid(1), uuid(3)]);
    expect(fotosParaOPedido(fotos, pedido(1, { media: 'video' }, { format: 'reels' })).map((f) => f.id)).toEqual([uuid(2)]);
    expect(fotosParaOPedido(fotos, pedido(1, {}, { format: 'story' })).map((f) => f.id)).toEqual([uuid(1), uuid(2), uuid(3)]);
  });

  it('a recusa da ligação: o motivo do servidor, o código de rastreio no 5xx, sem conexão; as que pedem ler de novo', () => {
    const p = (status: number, code: string, detail: string, extra = {}) => ({ status, code, title: 'Título', detail, ...extra });
    expect(erroDaLigacao(p(409, 'foto-descansando', 'Esta foto saiu em 26/11, e o item é de 04/12.'))).toEqual({ texto: 'Esta foto saiu em 26/11, e o item é de 04/12.', reler: false });
    expect(erroDaLigacao(p(409, 'foto-conferindo', 'A foto acabou de entrar.')).reler).toBe(false);
    for (const code of ['peca-ja-feita', 'pedido-vencido', 'pedido-atendido', 'pedido-nao-encontrado', 'item-fora', 'plano-nao-aprovado', 'funcao-desligada']) {
      expect(erroDaLigacao(p(409, code, 'x')).reler).toBe(true);
    }
    expect(erroDaLigacao(p(500, 'erro', 'Não conseguimos agora.', { trace_id: 'abc123' })).texto).toBe('Não conseguimos agora. Código de rastreio: abc123');
    expect(erroDaLigacao(p(0, 'rede', 'x')).texto).toBe('Sem conexão agora. Confira a internet e tente de novo.');
  });
});

describe('"A produzir": a aba (P48, estado 25)', () => {
  const ok = (items: BrandPhotoRequest[], can_link = true): CargaDosPedidos => ({ tipo: 'ok', dados: { brand_id: uuid(9), enabled: true, can_link, items, generated_at: AGORA.toISOString() } });
  const aba = (carga: CargaDosPedidos, extra: Partial<Parameters<typeof AbaAProduzir>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(AbaAProduzir, { carga, agora: AGORA, destacado: null, escolhendo: null, tituloRef: createRef<HTMLHeadingElement>(), aoTentar: nada, aoEnviar: nada, aoEscolher: nada, ...extra }),
    );
  const p1 = pedido(1);
  const p2 = pedido(2, { what: 'Trio 01 de perto, com o queijo escorrendo', media: 'video', due_at: local(2026, 12, 2, 0, 0) }, { format: 'reels', day: '2026-12-03', time: '19:00' });
  const p3 = pedido(3, { what: 'A loja à noite, com o letreiro aceso', due_at: local(2026, 11, 30, 14, 0), piece_status: 'esperando_foto' }, { format: 'story', day: '2026-12-01', time: '12:00' });

  it('cada pedido: o que mostrar, o formato, o prazo, o porquê e o caminho para o item no calendário; "Enviar" e "Escolher de Fotos"', () => {
    const html = aba(ok([p3, p1, p2]));
    expect(html).toContain('<h2 id="ft-prod-t" tabindex="-1">A produzir</h2>');
    expect(html).toContain('As fotos e os vídeos que o plano de conteúdo precisa e a biblioteca não tem.');
    expect(html).toContain('<b>Trio Kids na bandeja, de cima</b>');
    expect(html).toContain('Foto em pé (4:5) · <b>prazo seg 30/11, até 23:59</b> · Do plano de conteúdo');
    expect(html).toContain('O carrossel de sex 04/12, às 18:00 do plano espera esta foto.');
    expect(html).toContain(`href="/agenda/plano?plano=${uuid(70)}"`);
    expect(html).toContain('Vídeo em pé (9:16), de 3 a 90 segundos');
    expect(html).toContain('Enviar o vídeo<span class="sr-only"> para o pedido &quot;Trio 01 de perto, com o queijo escorrendo&quot;</span>');
    expect(conta(html, 'Enviar a foto<span')).toBe(2);
    expect(conta(html, 'data-ft-pedido-escolher=')).toBe(3);
    expect(conta(html, 'aria-expanded="false"')).toBe(3);
    // O prazo que já passou (a peça ainda não foi feita): em destaque, com o que fazer.
    expect(html).toContain('<b class="ft-pedido-passou">prazo seg 30/11, até 14:00</b> (já passou: ligue antes de a peça ser feita com outra de Fotos)');
    // Sem pedir à mão nem tirar o pedido (a busca é da parte 5; o pedido nasce e sai pelo plano).
    expect(html).not.toContain('Pedir esta foto');
    expect(html).not.toContain('Tirar o pedido');
    expect(alvosQueFaltam(html)).toEqual([]);
    expect(conta(html, 'id="pedido-')).toBe(3);
  });

  it('quem só vê: os pedidos sem os botões, com quem liga; o pedido do calendário marcado, e o que saiu avisado', () => {
    const ve = aba(ok([p1], false));
    expect(ve).toContain('Trio Kids na bandeja, de cima');
    expect(ve).not.toContain('data-ft-pedido-enviar');
    expect(ve).not.toContain('data-ft-pedido-escolher');
    expect(ve).toContain('Você vê os pedidos. Quem envia a foto e liga ao pedido é o Dono, o Administrador ou o Gestor.');
    const marcado = aba(ok([p1, p2]), { destacado: uuid(2), escolhendo: uuid(2) });
    expect(conta(marcado, 'aria-current="true"')).toBe(1);
    expect(marcado).toContain(`id="pedido-${uuid(2)}" class="ft-pedido" data-ft-pedido="${uuid(2)}" aria-current="true"`);
    expect(marcado).toContain(`data-ft-pedido-escolher="${uuid(2)}" aria-haspopup="dialog" aria-expanded="true"`);
    expect(marcado).not.toContain('data-ft-pedido-saiu');
    const saiu = aba(ok([p1]), { destacado: uuid(5) });
    expect(saiu).toContain('O pedido que você abriu no calendário não está mais aqui');
    expect(aba(ok([]), { destacado: uuid(5) })).toContain('data-ft-pedido-saiu');
  });

  it('o vazio, a leitura e o erro com "Tentar de novo"', () => {
    const vazio = aba(ok([]));
    expect(vazio).toContain('Nada a produzir');
    expect(vazio).toContain('Todos os itens do plano têm foto ou vídeo da biblioteca.');
    expect(vazio).toContain('vazio-ic--ok');
    expect(aba({ tipo: 'carregando' })).toContain('aria-busy="true"');
    const erro = aba({ tipo: 'erro', problema: { status: 500, code: 'erro', title: 'Erro', detail: 'Não conseguimos agora.', trace_id: 'abc' } });
    expect(erro).toContain('Os pedidos não abriram agora');
    expect(erro).toContain('Tentar de novo');
  });
});

describe('"A produzir": o envio que já sabe o pedido e a gaveta "Escolher de Fotos"', () => {
  const linha = (over: Partial<ItemDoEnvio>) =>
    renderToStaticMarkup(createElement(FilaDoEnvio, { itens: [{ id: 'e1', nome: 'trio-kids.jpg', fase: 'ok', pct: 100, previa: null, ...over }], tituloRef: createRef<HTMLHeadingElement>(), aoTentarDeNovo: nada, aoFechar: nada }));
  const doPedido = (ligacao: 'esperando' | 'ligando' | 'ligada' | 'nao_ligou', motivo?: string) => ({ id: uuid(1), oQue: 'Trio Kids', ligacao, ...(motivo ? { motivo } : {}) });

  it('a lista do envio diz o pedido: esperando a conferência, ligando, ligada, não ligou (com o motivo) e o envio que não foi', () => {
    expect(linha({ conferindo: true, pedido: doPedido('esperando') })).toContain('Para o pedido &quot;Trio Kids&quot;: liga quando a conferência terminar.');
    expect(linha({ pedido: doPedido('ligando') })).toContain('Ligando ao pedido &quot;Trio Kids&quot;…');
    expect(linha({ pedido: doPedido('ligada') })).toContain('Ligada ao pedido &quot;Trio Kids&quot;: o item do plano voltou a ter mídia.');
    const nao = linha({ pedido: doPedido('nao_ligou', 'Esta foto saiu em 26/11, e o item é de 04/12: a mesma foto não volta em menos de 21 dias (R4).') });
    expect(nao).toContain('ft-fila-st--perigo');
    expect(nao).toContain('Não ligou ao pedido &quot;Trio Kids&quot;: Esta foto saiu em 26/11');
    expect(nao).toContain('A foto continua em Fotos.');
    expect(linha({ fase: 'falhou', pedido: doPedido('esperando') })).toContain('O pedido &quot;Trio Kids&quot; continua em A produzir.');
    expect(linha({})).not.toContain('pedido');
    expect(textoDaLigacao('nao_ligou', 'X')).toBe('Não ligou ao pedido "X": tente de novo em A produzir. A foto continua em Fotos.');
  });

  it('a gaveta: só o que serve ao pedido, o nome de cada uma, e o que fazer quando nenhuma serve', () => {
    const fotos = [foto(1, { description: 'Trio de cima' }), foto(2, { kind: 'video' }), foto(3)];
    const gaveta = (p: BrandPhotoRequest) =>
      renderToStaticMarkup(createElement(GavetaEscolherParaOPedido, { pedido: p, fotos, aoLigou: nada, aoReler: nada, aoFechar: () => false }));
    const html = gaveta(pedido(1));
    expect(html).toContain('Escolher de Fotos');
    expect(html).toContain('O carrossel de sex 04/12, às 18:00: Trio Kids na bandeja, de cima');
    expect(conta(html, 'data-ft-pedido-foto=')).toBe(2);
    expect(html).toContain('aria-label="Produto 1: Trio de cima"');
    expect(html).toContain('Usar esta foto');
    expect(alvosQueFaltam(html)).toEqual([]);
    const reels = gaveta(pedido(4, { media: 'video' }, { format: 'reels' }));
    expect(conta(reels, 'data-ft-pedido-foto=')).toBe(1);
    expect(reels).toContain('Usar este vídeo');
    const nenhuma = renderToStaticMarkup(createElement(GavetaEscolherParaOPedido, { pedido: pedido(4, { media: 'video' }, { format: 'reels' }), fotos: [foto(1)], aoLigou: nada, aoReler: nada, aoFechar: () => false }));
    expect(nenhuma).toContain('Nenhum vídeo pronto em Fotos serve a este Reels. Use &quot;Enviar o vídeo&quot; no pedido para mandar um novo.');
    expect(nenhuma).not.toContain('Usar este vídeo');
  });
});

describe('A escolha do plano na gaveta da foto (D-PC-37, segunda metade; P48, `fotos-gaveta`)', () => {
  const gaveta = (parte: 'avisos' | 'uso', f: BrandPhoto, podeCorrigir = true) =>
    renderToStaticMarkup(
      createElement(BibliotecaDaFoto, {
        parte,
        foto: f,
        hoje: HOJE,
        agora: AGORA,
        focoDepois: createRef<HTMLElement>(),
        nomeDa: () => 'outra foto de Fotos',
        podeCorrigir,
        ocupada: false,
        aoVerOutra: nada,
        aoCorrigido: nada,
        aoMudarLa: nada,
      }),
    );

  it('a escura e a tremida com aviso em aberto: "O plano não escolhe esta foto sozinho; você pode escolher.", e "A foto está boa" a traz de volta', () => {
    const escura = foto(1, {}, { warnings: ['escura', 'tremida'], light_high: 31, sharpness: 0.4 }, { left_out: ['aviso'] });
    const html = gaveta('avisos', escura);
    expect(PLANO_NAO_ESCOLHE).toBe('O plano não escolhe esta foto sozinho; você pode escolher.');
    expect(conta(html, PLANO_NAO_ESCOLHE)).toBe(1);
    expect(html).toContain('data-ft-plano-de-lado="aviso"');
    expect(html).toContain('Tira os avisos de luz, nitidez e tamanho desta foto; eles não voltam sozinhos. O plano volta a poder escolhê-la.');
    // Quem só vê lê o mesmo, sem a correção.
    expect(gaveta('avisos', escura, false)).toContain(PLANO_NAO_ESCOLHE);
    // A pequena sem análise mostra o aviso, mas o plano pode escolhê-la (o servidor não a deixa de lado).
    const semAnalise = foto(2, { width: 800, narrow_for_instagram: true }, { status: 'analisando', warnings: ['pequena'], light_mean: null, light_high: null, sharpness: null });
    const pequena = gaveta('avisos', semAnalise);
    expect(pequena).toContain('A foto é pequena para o Instagram');
    expect(pequena).not.toContain(PLANO_NAO_ESCOLHE);
    // A quase igual sozinha não fica de lado.
    expect(gaveta('avisos', foto(3, {}, { warnings: ['quase_igual'], similar: [{ id: uuid(4), phash_distance: 2 }] }))).not.toContain(PLANO_NAO_ESCOLHE);
  });

  it('a que foi mal: a frase junto do "Foi mal", e o descanso diz que depois o plano também não a escolhe sozinho', () => {
    const POST = { kind: 'post', channels: ['instagram'], status: 'saiu', at: local(2026, 11, 20, 19), result: 'abaixo', result_reason: null, post_id: uuid(30), montage_id: null };
    const mal = foto(1, {}, {}, { total: 1, items: [POST], verdict: 'mal', rests_until: '2026-12-11', left_out: ['foi_mal'] });
    const html = gaveta('uso', mal);
    expect(html).toContain(`Foi mal: a última vez que saiu num post do plano de conteúdo, ficou abaixo da conta. ${PLANO_NAO_ESCOLHE}`);
    expect(html).toContain('data-ft-plano-de-lado="foi_mal"');
    expect(textoDoDescanso(mal, HOJE, () => '')).toBe(
      'Descansa até 11/12 (faltam 11 dias): 21 dias depois do último uso. O plano de conteúdo não usa antes. Depois, como foi mal, o plano também não a escolhe sozinho; você pode escolher.',
    );
    // A escura que foi mal: "A foto está boa" não a traz de volta (é o resultado, não a qualidade).
    const as2 = gaveta('avisos', foto(2, {}, { warnings: ['escura'], light_high: 31 }, { verdict: 'mal', left_out: ['aviso', 'foi_mal'] }));
    expect(as2).not.toContain('O plano volta a poder escolhê-la.');
    // Sem a resposta nova (antes de 30/11), nada muda.
    const antiga = foto(3, {}, { warnings: ['escura'], light_high: 31 }, { verdict: 'mal' });
    delete antiga.usage!.left_out;
    expect(gaveta('avisos', antiga)).not.toContain(PLANO_NAO_ESCOLHE);
    expect(gaveta('uso', antiga)).not.toContain(PLANO_NAO_ESCOLHE);
  });

  it('a frase da gaveta "Escolher de Fotos": por que o plano não escolhe sozinho, a foto e o vídeo', () => {
    expect(textoDeLado(foto(1, {}, { warnings: ['escura', 'pequena'] }, { left_out: ['aviso'] }))).toBe('O plano não escolhe esta foto sozinho (está escura e é pequena para o Instagram); você pode escolher.');
    expect(textoDeLado(foto(2, {}, { warnings: ['tremida'] }, { left_out: ['aviso', 'foi_mal'] }))).toBe('O plano não escolhe esta foto sozinho (está tremida e foi mal na última vez); você pode escolher.');
    expect(textoDeLado(foto(3, { kind: 'video' }, {}, { left_out: ['foi_mal'] }))).toBe('O plano não escolhe este vídeo sozinho (foi mal na última vez); você pode escolher.');
    expect(textoDeLado(foto(4))).toBeNull();
  });
});
