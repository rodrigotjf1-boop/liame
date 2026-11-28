'use client';

import type { ContentProduct, ContentProductsResponse } from '@liame/contracts';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { inteiro, reaisDeMicros } from '@/lib/formato';
import { useDetalhes } from '@/lib/modo';
import { Frase } from './frase';
import {
  ateUmaCasa,
  comSinal,
  diaEMes,
  fraseMargemBoa,
  fraseNuncaApareceu,
  fraseSemCodigo,
  fraseSubindo,
  noInstagram,
  type OrdemDosProdutos,
  PRODUTOS_NO_LITE,
  PRODUTOS_NO_PRO,
  periodoDosProdutos,
  posts,
  produtosNaOrdem,
  tendenciaEmPalavras,
} from './textos';

// "Os produtos para o conteúdo" (P48, o fim do raio-x; PC4, parte 1, e D-PC-35): o ranking do cardápio do Regem pelo
// produto (o código), nunca pelo nome escrito no pedido. O servidor decide quem vê (Resultados, `vendas.ver`) e manda os
// destaques prontos; a tela só escreve e ordena. O item sem o código do produto fica fora, só na contagem.

const ID = 'rx-produtos';

export type CargaDosProdutos = { tipo: 'carregando' } | { tipo: 'ok'; r: ContentProductsResponse } | { tipo: 'erro'; texto: string };

type Props = {
  carga: CargaDosProdutos;
  /** Quantos posts do Instagram foram lidos (o "nunca apareceu" conta só as legendas deles); nulo sem o raio-x. */
  postsLidos: number | null;
  podeConectar: boolean;
  agora: Date;
  aoTentarDeNovo: () => void;
};

export function ProdutosParaOConteudo({ carga, postsLidos, podeConectar, agora, aoTentarDeNovo }: Props) {
  const { pro, aberto, mostraPro, alternar } = useDetalhes();
  const [ordem, setOrdem] = useState<OrdemDosProdutos>('pedidos');
  if (carga.tipo === 'ok' && carga.r.availability.status === 'desligado_pela_liame') return null;

  const ranking = carga.tipo === 'ok' && carga.r.availability.status === 'disponivel' ? carga.r.ranking : null;
  const temLista = ranking !== null && ranking.status !== 'sem_pedidos' && ranking.products.length > 0;
  const cab = (
    <div className="rx-card-cab">
      <div>
        <h2 id={`${ID}-t`} tabIndex={-1}>
          Os produtos para o conteúdo <span className="st st--espera">Sem IA</span>
        </h2>
        <p className="card-sub">Do Regem, sempre pelo produto (o código), nunca pelo nome escrito no pedido. O plano de conteúdo e as campanhas vão usar este ranking.</p>
      </div>
      {ranking && (
        <div className="rx-cab-acoes">
          <span className="rx-frescor">
            <span className="ponto" aria-hidden="true" />
            {periodoDosProdutos(ranking)}
          </span>
        </div>
      )}
    </div>
  );

  let corpo: ReactNode;
  if (carga.tipo === 'carregando') {
    corpo = (
      <p className="lite-frase" role="status">
        Abrindo os produtos…
      </p>
    );
  } else if (carga.tipo === 'erro') {
    corpo = (
      <Estado
        icone="alert-circle"
        titulo="Não deu para abrir os produtos"
        perigo
        compacto
        acao={
          <div className="vazio-acoes">
            <button className="btn" type="button" onClick={aoTentarDeNovo}>
              <Icone nome="refresh" />
              Tentar de novo
            </button>
          </div>
        }
      >
        {carga.texto} Nada foi perdido; o raio-x acima vale.
      </Estado>
    );
  } else if (carga.r.availability.status === 'sem_regem') {
    corpo = (
      <Estado
        icone="utensils"
        titulo="Os produtos aparecem com o Regem ligado"
        compacto
        acao={
          podeConectar ? (
            <div className="vazio-acoes">
              <Link className="btn btn--sm" href="/contas">
                <Icone nome="plug" pequeno />
                Ir para Contas conectadas
              </Link>
            </div>
          ) : undefined
        }
      >
        Sem o Regem, o Liame não sabe o que a loja vende nem quanto: o ranking e o “vende bem e nunca apareceu” ficam de fora.
      </Estado>
    );
  } else if (carga.r.availability.status === 'sem_permissao') {
    corpo = (
      <Estado icone="lock" titulo="Os números de venda ficam para quem vê Resultados" compacto>
        O ranking usa os pedidos da loja. Peça ao dono a permissão, se precisar dele.
      </Estado>
    );
  } else if (!ranking || ranking.status === 'sem_pedidos' || !ranking.products.length) {
    corpo = (
      <Estado icone="utensils" titulo="Nenhum pedido confirmado nas 4 semanas" compacto>
        {ranking ? `De ${diaEMes(ranking.from)} a ${diaEMes(ranking.to)}, o Regem não mandou pedido confirmado com o código do produto.` : 'O Regem ainda não mandou pedido confirmado.'} O ranking aparece
        quando os pedidos chegarem.
      </Estado>
    );
  } else {
    corpo = <Ranking ranking={ranking} postsLidos={postsLidos} agora={agora} mostraPro={mostraPro} ordem={ordem} aoOrdenar={setOrdem} />;
  }

  return (
    <section className="card rx-card" id={ID} aria-labelledby={`${ID}-t`}>
      {cab}
      {corpo}
      {temLista && !pro && (
        <div className="rx-acoes">
          <button className="detalhes-bt" type="button" onClick={alternar} aria-expanded={aberto} aria-controls={ID}>
            <span>{aberto ? 'Ocultar detalhes' : 'Ver detalhes'}</span>
            <Icone nome="chevron-down" pequeno />
          </button>
        </div>
      )}
    </section>
  );
}

type Ranking = NonNullable<ContentProductsResponse['ranking']>;

function Ranking({
  ranking,
  postsLidos,
  agora,
  mostraPro,
  ordem,
  aoOrdenar,
}: {
  ranking: Ranking;
  postsLidos: number | null;
  agora: Date;
  mostraPro: boolean;
  ordem: OrdemDosProdutos;
  aoOrdenar: (o: OrdemDosProdutos) => void;
}) {
  const ps = ranking.products;
  const margem = fraseMargemBoa(ps);
  const linhas = produtosNaOrdem(ps, ordem).slice(0, mostraPro ? PRODUTOS_NO_PRO : PRODUTOS_NO_LITE);
  const primeiro = produtosNaOrdem(ps, 'pedidos')[0] ?? null;
  return (
    <>
      {ranking.status === 'poucos_pedidos' && (
        <p className="rx-nota">
          <Icone nome="info" pequeno />
          <span>
            <b>Ainda são poucos pedidos para um ranking firme:</b> {inteiro(ranking.orders)} nas 4 semanas, e o ranking firma a partir de {inteiro(ranking.minimum_orders)}. A lista abaixo já
            vale como pista.
          </span>
        </p>
      )}
      <ul className="rx-destaques">
        <li className="rx-destaque">
          <h3>
            <Icone nome="camera" pequeno />
            Vende bem e nunca apareceu
          </h3>
          <p>
            <Frase trechos={fraseNuncaApareceu(ps, postsLidos)} />
          </p>
        </li>
        <li className="rx-destaque">
          <h3>
            <Icone nome="trend-up" pequeno />
            Subindo
          </h3>
          <p>
            <Frase trechos={fraseSubindo(ps)} />
          </p>
        </li>
        <li className={`rx-destaque${margem.falta ? ' rx-destaque--falta' : ''}`}>
          <h3>
            <Icone nome="wallet" pequeno />
            Margem boa, pouca venda
          </h3>
          <p>
            <Frase trechos={margem.trechos} />
          </p>
        </li>
      </ul>
      <div className="rx-cab-acoes">
        <span className="eixo-nota" id={`${ID}-ordem`}>
          Ordenar
        </span>
        <div className="seg" role="group" aria-labelledby={`${ID}-ordem`}>
          <button type="button" aria-pressed={ordem === 'pedidos'} onClick={() => aoOrdenar('pedidos')}>
            Por pedidos
          </button>
          <button type="button" aria-pressed={ordem === 'receita'} onClick={() => aoOrdenar('receita')}>
            Por receita
          </button>
        </div>
      </div>
      <div className="rx-tab-moldura">
        <table className="rx-tab rx-tab--produtos">
          <caption className="sr-only">Os produtos que mais venderam nas 4 semanas, pelo produto do Regem, {ordem === 'receita' ? 'pela receita' : 'pelos pedidos'}</caption>
          <thead>
            <tr>
              <th scope="col">Produto</th>
              <th scope="col" className="rx-n">
                Pedidos
              </th>
              <th scope="col" className="rx-n">
                Receita
              </th>
              <th scope="col" className="rx-n">
                Tendência
              </th>
              <th scope="col">No Instagram</th>
              <th scope="col">Margem</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((p, i) => (
              <LinhaDoProduto key={p.code} p={p} posicao={i + 1} agora={agora} mostraPro={mostraPro} />
            ))}
          </tbody>
        </table>
      </div>
      {mostraPro && ranking.products_total > linhas.length && (
        <p className="eixo-nota">
          Os {inteiro(linhas.length)} primeiros, de {inteiro(ranking.products_total)} produtos com venda nas 4 semanas.
        </p>
      )}
      <p className="rx-nota">
        <Icone nome="info" pequeno />
        <span>
          <b>“Nunca apareceu”</b> conta, por enquanto, só a legenda {postsLidos ? `dos ${posts(postsLidos)} lidos` : 'dos posts lidos'}. Com as etiquetas da biblioteca, conta também a foto do produto
          que saiu em post.
        </span>
      </p>
      {mostraPro && (
        <div className="rx-bloco" role="group" aria-labelledby={`${ID}-porque`}>
          <div className="rx-bloco-cab">
            <h3 id={`${ID}-porque`}>Por que pelo produto do Regem</h3>
            <p>O mesmo produto chega com um nome em cada canal</p>
          </div>
          {primeiro && primeiro.other_names.length > 0 ? (
            <>
              <p className="lite-frase">
                O <b>{primeiro.name}</b> ({inteiro(primeiro.orders)} {primeiro.orders === 1 ? 'pedido' : 'pedidos'}) chegou com {inteiro(primeiro.other_names.length + 1)} nomes nas 4 semanas. Pelo
                nome, ele viraria {inteiro(primeiro.other_names.length + 1)} produtos:
              </p>
              <ul className="rx-nomes">
                {[primeiro.name, ...primeiro.other_names].map((n, i) => (
                  <li key={`${i}-${n}`}>
                    <span>{n}</span>
                    {i === 0 && <span className="st st--espera">No Regem</span>}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="lite-frase">Cada canal escreve o mesmo produto de um jeito; pelo código, o Liame soma tudo no produto certo.</p>
          )}
          <p className="rx-nota">
            <Icone nome="alert-circle" pequeno />
            <span>
              <Frase trechos={fraseSemCodigo(ranking.without_code)} />
            </span>
          </p>
        </div>
      )}
    </>
  );
}

function LinhaDoProduto({ p, posicao, agora, mostraPro }: { p: ContentProduct; posicao: number; agora: Date; mostraPro: boolean }) {
  const ig = noInstagram(p, agora);
  const quantidade = Number(p.quantity);
  return (
    <tr>
      <th scope="row">
        {posicao}. {p.name}
        {mostraPro && (
          <span className="rx-sub">
            produto do Regem <span className="rx-cod">{p.code}</span>
            {Number.isFinite(quantidade) ? ` · ${ateUmaCasa(quantidade)} vendidos` : ''}
          </span>
        )}
      </th>
      <td className="rx-n" data-rot="Pedidos">
        <span>
          {inteiro(p.orders)}
          <span className="rx-sub">antes {inteiro(p.previous.orders)}</span>
        </span>
      </td>
      <td className="rx-n" data-rot="Receita">
        <span>{reaisDeMicros(p.revenue_micros, 0)}</span>
      </td>
      <td className="rx-n" data-rot="Tendência">
        <span>
          {p.trend === 'novo' ? (
            <span className="st st--info">Novo</span>
          ) : p.trend_percent === null ? (
            '—'
          ) : (
            <>
              {p.trend_percent > 0 ? <Icone nome="trend-up" pequeno /> : p.trend_percent < 0 ? <Icone nome="trend-down" pequeno /> : null} {comSinal(p.trend_percent)}
              <span className="sr-only"> ({tendenciaEmPalavras(p.trend)})</span>
            </>
          )}
        </span>
      </td>
      <td data-rot="No Instagram">
        <span>{ig ?? <span className="st st--aguardando">Nunca apareceu</span>}</span>
      </td>
      <td data-rot="Margem">
        <span>
          {p.margin_percent === null ? (
            <span className="eixo-nota">sem custo no Regem</span>
          ) : (
            <>
              {ateUmaCasa(p.margin_percent)}%{mostraPro && p.margin_micros !== null && <span className="rx-sub">{reaisDeMicros(p.margin_micros, 0)}</span>}
            </>
          )}
        </span>
      </td>
    </tr>
  );
}
