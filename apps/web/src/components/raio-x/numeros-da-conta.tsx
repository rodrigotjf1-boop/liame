'use client';

import type { ContentInstagramXray, ContentInstagramXrayResponse, ContentProduct } from '@liame/contracts';
import type { CSSProperties, ReactNode } from 'react';
import { Estado } from '@/components/ui/estado';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { inteiro } from '@/lib/formato';
import { useDetalhes } from '@/lib/modo';
import { Frase } from './frase';
import {
  alcance,
  ateUmaCasa,
  celula,
  coberturaEmPalavras,
  comparacaoDosFormatos,
  DIAS_DA_GRADE,
  diaCurto,
  diaDoInstante,
  diaEMes,
  deQuantos,
  faixasDaGrade,
  formato,
  formatosPelaQuantidade,
  fraseDoQuando,
  fraseDosFormatos,
  fraseDosMelhores,
  fraseDosPiores,
  fraseDosProdutosCitados,
  LIMITE_DE_HASHTAGS,
  lidoEm,
  melhorCelula,
  melhorFaixaEmPalavras,
  nomeDoPost,
  pedidosPorFaixa,
  porMil,
  posts,
  POSTS_PARA_COMPARAR,
  proximaLeitura,
  quandoFoiLido,
  variacaoInteira,
} from './textos';

// "Os números da conta" (P48, o cartão A do raio-x; PC1, parte 3): o que o código calcula das publicações lidas, sem
// IA. No Lite, as frases, os formatos, o "quando" e os melhores; no Pro (ou em "Ver detalhes"), a tabela dos formatos,
// os piores, a tendência das 4 semanas e as legendas. Nada aqui grava: a página só lê.

const ID = 'rx-numeros';

type Props = {
  r: ContentInstagramXrayResponse;
  agora: Date;
  /** Os produtos do ranking, quando vieram (a lista "Produtos citados" das legendas). */
  produtos: readonly ContentProduct[] | null;
};

export function NumerosDaConta({ r, agora, produtos }: Props) {
  const { pro, aberto, mostraPro, alternar } = useDetalhes();
  const leitura = r.reading;
  const x = r.xray;
  const temPosts = x !== null && x.coverage.posts > 0;
  const lendo = leitura?.situation === 'primeira_leitura' || (temPosts && !x.coverage.first_read_done);
  /** "hoje às 07:22": quando foi a última leitura que deu certo. */
  const lida = leitura?.read_at ? quandoFoiLido(leitura.read_at, agora) : null;
  const falhou = leitura?.situation === 'falhou' || leitura?.situation === 'sem_permissao';
  const frescor = lendo && !lida ? (
    <>
      <span className="ponto ponto--off" aria-hidden="true" />
      Lendo agora
    </>
  ) : falhou && lida ? (
    <>
      <span className="ponto ponto--atraso" aria-hidden="true" />
      {`Números lidos ${lida} · a última leitura falhou`}
    </>
  ) : leitura?.read_at ? (
    <>
      <span className="ponto" aria-hidden="true" />
      {lidoEm(leitura.read_at, agora)}
    </>
  ) : (
    <>
      <span className="ponto ponto--off" aria-hidden="true" />
      Ainda sem leitura
    </>
  );

  let corpo: ReactNode;
  if (!temPosts) {
    corpo = lendo ? null : leitura?.situation === 'falhou' ? (
      <Estado icone="instagram" titulo="Os números aparecem depois da primeira leitura" compacto>
        O Liame lê o Instagram da marca uma vez por dia. A primeira leitura vai até 12 meses ou 300 posts, o que vier primeiro.
      </Estado>
    ) : leitura?.situation === 'sem_permissao' ? (
      <Estado icone="lock" titulo="Os números aparecem quando a Meta deixar ler o Instagram" compacto>
        Conecte a Meta de novo em Contas conectadas, com a permissão de ler o Instagram.
      </Estado>
    ) : (
      <Estado icone="instagram" titulo="Nenhum post no Instagram ainda" compacto>
        O raio-x aparece quando a marca publicar no Instagram. O Liame lê a conta uma vez por dia.
      </Estado>
    );
  } else {
    corpo = (
      <>
        <p className="rx-nota">
          <Icone nome="info" pequeno />
          <span>
            <b>{coberturaEmPalavras(x.coverage, agora)}.</b>{' '}
            {x.coverage.first_read_done
              ? 'A leitura vai até 12 meses ou 300 posts, o que vier primeiro; depois, só os novos e os números dos últimos 30 dias.'
              : 'A primeira leitura vai até 12 meses ou 300 posts, o que vier primeiro.'}
            {leitura?.next_at ? ` A próxima leitura é ${proximaLeitura(leitura.next_at, agora)}.` : ''}
          </span>
        </p>
        <Formatos x={x} lida={lida} mostraPro={mostraPro} />
        <Quando x={x} vendas={r.sales_by_hour} lida={lida} mostraPro={mostraPro} />
        <OQueFuncionou x={x} agora={agora} mostraPro={mostraPro} />
        {mostraPro && <Tendencia x={x} lida={lida} />}
        {mostraPro && <Legendas x={x} produtos={produtos} />}
      </>
    );
  }

  return (
    <section className="card rx-card" id={ID} aria-labelledby={`${ID}-t`}>
      <div className="rx-card-cab">
        <div>
          <h2 id={`${ID}-t`} tabIndex={-1}>
            Os números da conta <span className="st st--espera">Sem IA</span>
          </h2>
          <p className="card-sub">Calculados pelo sistema com o que o Instagram devolve de cada post. Cada número diz de onde veio e de quando é.</p>
        </div>
        <div className="rx-cab-acoes">
          <span className="rx-frescor">{frescor}</span>
        </div>
      </div>
      {lendo && <Lendo r={r} agora={agora} />}
      {corpo}
      {temPosts && !pro && (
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

/** A primeira leitura longa em andamento (D-PC-6): a lista até 12 meses ou 300 posts, e os números de cada post. */
function Lendo({ r, agora }: { r: ContentInstagramXrayResponse; agora: Date }) {
  const x = r.xray;
  const c = x?.coverage ?? null;
  const listaLida = r.reading?.situation !== 'primeira_leitura' && c !== null && c.posts > 0;
  const proxima = r.reading?.next_at ? ` A próxima leitura é ${proximaLeitura(r.reading.next_at, agora)}.` : '';
  return (
    <div className="rx-lendo" aria-busy="true">
      <div className="rx-lendo-cab">
        <span className="girando" aria-hidden="true" />
        <h3 tabIndex={-1} id={`${ID}-lendo`}>
          Lendo o Instagram até 12 meses atrás…
        </h3>
      </div>
      {listaLida && (
        <div
          className="rx-progresso"
          role="progressbar"
          aria-labelledby={`${ID}-lendo`}
          aria-valuemin={0}
          aria-valuemax={c.posts}
          aria-valuenow={c.with_metrics}
          aria-valuetext={`${inteiro(c.with_metrics)} de ${posts(c.posts)} com os números`}
        >
          <i style={{ '--v': `${Math.round((c.with_metrics / c.posts) * 100)}%` } as CSSProperties} />
        </div>
      )}
      <p className="lite-frase">
        {listaLida
          ? `${inteiro(c.with_metrics)} de ${posts(c.posts)} com os números, desde ${c.oldest ? diaDoInstante(c.oldest, agora) : 'o mais antigo'}. É a primeira leitura longa: os números vêm 60 por vez, uma vez por hora, e numa conta grande leva algumas horas. Depois, o Liame só lê os novos e os números dos últimos 30 dias.${proxima} Você pode sair daqui; enquanto isso, os números abaixo valem para o que já foi lido.`
          : `É a primeira leitura: até 12 meses ou 300 posts, o que vier primeiro. Os números de cada post vêm em seguida, 60 por vez, uma vez por hora; numa conta grande, leva algumas horas. Depois, o Liame só lê os novos e os números dos últimos 30 dias.${proxima} Você pode sair daqui.`}
      </p>
      <ul className="rx-passos">
        <li className={listaLida ? 'rx-ok' : undefined}>
          {listaLida ? <Icone nome="check-circle" /> : <span className="girando" aria-hidden="true" />}
          <span>{listaLida && c ? `Os posts, até 12 meses ou 300: ${posts(c.posts)}${c.oldest && c.newest ? ` (${diaDoInstante(c.oldest, agora)} a ${diaDoInstante(c.newest, agora)})` : ''}` : 'Os posts, até 12 meses ou 300'}</span>
          <span className={`st ${listaLida ? 'st--concluido' : 'st--info'}`}>{listaLida ? 'Pronto' : 'Lendo'}</span>
        </li>
        <li>
          {listaLida ? <span className="girando" aria-hidden="true" /> : <Icone nome="clock" />}
          <span>Os números de cada post (alcance, envios, salvos)</span>
          <span className={`st ${listaLida ? 'st--info' : 'st--espera'}`}>{listaLida ? 'Lendo' : 'Na fila'}</span>
        </li>
      </ul>
    </div>
  );
}

function Bloco({ id, titulo, sub, children }: { id: string; titulo: string; sub: string; children: ReactNode }) {
  return (
    <div className="rx-bloco" role="group" aria-labelledby={`${ID}-${id}`}>
      <div className="rx-bloco-cab">
        <h3 id={`${ID}-${id}`}>{titulo}</h3>
        <p>{sub}</p>
      </div>
      {children}
    </div>
  );
}

function Num({ valor, obs, fonte, classe, children }: { valor: ReactNode; obs: ReactNode; fonte?: ReactNode; classe?: string; children?: ReactNode }) {
  return (
    <li className={`rx-num${classe ? ` ${classe}` : ''}`}>
      <span className="rx-num-v">{valor}</span>
      <span className="rx-num-o">{obs}</span>
      {fonte && <span className="rx-num-f">{fonte}</span>}
      {children}
    </li>
  );
}

const ouTraco = (n: number | null, f: (v: number) => string) => (n === null ? '—' : f(n));

function Formatos({ x, lida, mostraPro }: { x: ContentInstagramXray; lida: string | null; mostraPro: boolean }) {
  const fs = formatosPelaQuantidade(x.formats);
  const frase = fraseDosFormatos(x);
  const comp = comparacaoDosFormatos(x.formats);
  const max = Math.max(1, ...fs.map((f) => f.reach_median ?? 0));
  const carrossel = fs.find((f) => f.kind === 'carrossel');
  return (
    <Bloco id="formatos" titulo="Formatos" sub="Média e mediana: um post que estoura não decide sozinho">
      {frase ? (
        <p className="lite-frase rx-frase-grande">
          <Frase trechos={frase} />
        </p>
      ) : (
        <p className="lite-frase">Os formatos aparecem com o alcance de cada post, quando a Meta mandar os números.</p>
      )}
      <ul className="rx-nums">
        {fs.map((f) => (
          <Num
            key={f.kind}
            classe={f.test ? 'rx-num--teste' : undefined}
            valor={
              f.reach_median === null ? (
                'Sem número'
              ) : (
                <>
                  {alcance(f.reach_median)} <small>de alcance mediano</small>
                </>
              )
            }
            obs={
              <>
                <b>{formato(f.kind).nome}</b> · {posts(f.posts)}
                {f.reach_mean !== null ? ` · média ${alcance(f.reach_mean)}` : ''}
              </>
            }
            fonte={
              f.shares_per_1000 !== null && f.saves_per_1000 !== null ? `${porMil(f.shares_per_1000)} envios e ${porMil(f.saves_per_1000)} salvos por mil alcançados` : 'Sem os envios e os salvos'
            }
          >
            {f.test && <span className="st st--aguardando rx-num-selo">{f.posts === 1 ? 'Só 1 post' : `Só ${inteiro(f.posts)} posts`}: entra como teste</span>}
          </Num>
        ))}
      </ul>
      {fs.some((f) => f.reach_median !== null) && (
        <ul className="rx-barras" aria-label="Alcance mediano por formato">
          {fs.map((f) => (
            <li key={f.kind} className={`rx-barra${comp && f === comp.melhor ? ' rx-barra--foco' : ''}`}>
              <span>{formato(f.kind).nome}</span>
              <span className="rx-barra-trilho" aria-hidden="true">
                <i style={{ '--v': `${(((f.reach_median ?? 0) / max) * 100).toFixed(1)}%` } as CSSProperties} />
              </span>
              <span className="rx-n">{ouTraco(f.reach_median, alcance)}</span>
            </li>
          ))}
        </ul>
      )}
      {mostraPro && (
        <div className="rx-tab-moldura">
          <table className="rx-tab rx-tab--formatos">
            <caption className="sr-only">Os formatos dos posts lidos: posts, alcance, visualizações, envios, salvos e comentários por mil alcançados</caption>
            <thead>
              <tr>
                <th scope="col">Formato</th>
                <th scope="col" className="rx-n">
                  Posts
                </th>
                <th scope="col" className="rx-n">
                  Alcance médio
                </th>
                <th scope="col" className="rx-n">
                  Alcance mediano
                </th>
                <th scope="col" className="rx-n">
                  Visualizações médias
                </th>
                <th scope="col" className="rx-n">
                  Envios por mil
                </th>
                <th scope="col" className="rx-n">
                  Salvos por mil
                </th>
                <th scope="col" className="rx-n">
                  Comentários por mil
                </th>
              </tr>
            </thead>
            <tbody>
              {fs.map((f) => (
                <tr key={f.kind}>
                  <th scope="row">
                    {formato(f.kind).nome}
                    {f.test && <span className="rx-sub">poucos posts: teste</span>}
                  </th>
                  <td className="rx-n" data-rot="Posts">
                    {inteiro(f.posts)}
                  </td>
                  <td className="rx-n" data-rot="Alcance médio">
                    {ouTraco(f.reach_mean, alcance)}
                  </td>
                  <td className="rx-n" data-rot="Alcance mediano">
                    {ouTraco(f.reach_median, alcance)}
                  </td>
                  <td className="rx-n" data-rot="Visualizações médias">
                    {ouTraco(f.views_mean, alcance)}
                  </td>
                  <td className="rx-n" data-rot="Envios por mil">
                    {ouTraco(f.shares_per_1000, porMil)}
                  </td>
                  <td className="rx-n" data-rot="Salvos por mil">
                    {ouTraco(f.saves_per_1000, porMil)}
                  </td>
                  <td className="rx-n" data-rot="Comentários por mil">
                    {ouTraco(f.comments_per_1000, porMil)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="rx-fonte">
        {`Instagram, os ${posts(x.coverage.posts)}${lida ? `, lidos ${lida}` : ''}. Envios e salvos por mil alcançados: a medida que o próprio Instagram recomenda.${carrossel ? ` O carrossel tem ${posts(carrossel.posts)}.` : ''}`}
      </p>
    </Bloco>
  );
}

function Quando({ x, vendas, lida, mostraPro }: { x: ContentInstagramXray; vendas: readonly number[] | null; lida: string | null; mostraPro: boolean }) {
  const grade = x.when.grid;
  const faixas = faixasDaGrade(grade);
  const pedidos = pedidosPorFaixa(vendas);
  const maxPosts = Math.max(1, ...grade.map((c) => c.posts));
  const maxParte = Math.max(1, ...(pedidos ?? []).map((p) => p.parte));
  const melhor = melhorCelula(grade);
  return (
    <Bloco id="quando" titulo="Quando" sub="No fuso da loja">
      <p className="lite-frase">
        <Frase trechos={fraseDoQuando(x, vendas)} />
      </p>
      <table className="rx-mapa">
        <caption className="sr-only">Posts por dia da semana e faixa de hora, com o alcance mediano{pedidos ? ', e a parte dos pedidos da loja em cada faixa' : ''}</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Dia da semana</span>
            </th>
            {faixas.map((f) => (
              <th scope="col" key={f.id}>
                {f.rotulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pedidos && (
            <tr className="rx-pedidos">
              <th scope="row">Pedidos</th>
              {faixas.map((f) => {
                const p = pedidos.find((q) => q.id === f.id);
                return (
                  <td key={f.id} style={{ '--m': `${Math.round(((p?.parte ?? 0) / maxParte) * 45)}%` } as CSSProperties}>
                    {p ? `${p.parte}%` : '—'}
                  </td>
                );
              })}
            </tr>
          )}
          {DIAS_DA_GRADE.map((d) => (
            <tr key={d}>
              <th scope="row">{diaCurto(d)}</th>
              {faixas.map((f) => {
                const c = celula(grade, d, f.id);
                if (!c) {
                  return (
                    <td key={f.id} className="rx-cel rx-cel--vazia">
                      <b aria-hidden="true">0</b>
                      <span className="sr-only">nenhum post</span>
                    </td>
                  );
                }
                const poucos = c.posts < POSTS_PARA_COMPARAR;
                const med = c.reach_median === null ? 'sem número' : `med. ${alcance(c.reach_median)}`;
                return (
                  <td key={f.id} className={`rx-cel${poucos ? ' rx-cel--poucos' : ''}`} style={{ '--m': `${Math.round((c.posts / maxPosts) * 45)}%` } as CSSProperties}>
                    <b aria-hidden="true">{c.posts}</b>
                    <span aria-hidden="true">{poucos ? 'poucos' : med}</span>
                    <span className="sr-only">
                      {posts(c.posts)}
                      {c.reach_median !== null ? `, alcance mediano de ${alcance(c.reach_median)}` : ''}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="rx-mapa-chave">
        <span>
          <i className="rx-ch-posts" />
          Posts: o número no quadro e o alcance mediano (com menos de {POSTS_PARA_COMPARAR} posts, “poucos”)
        </span>
        {pedidos && (
          <span>
            <i className="rx-ch-pedidos" />
            Pedidos: a parte dos pedidos da loja em cada faixa
          </span>
        )}
      </p>
      {melhor && (
        <p className="rx-pico">
          <Icone nome="clock" pequeno />
          <span>
            <b>O melhor alcance mediano é na {melhorFaixaEmPalavras(melhor)}:</b> {alcance(melhor.reach_median!)} em {posts(melhor.posts)}.
          </span>
        </p>
      )}
      {!pedidos && (
        <p className="rx-nota">
          <Icone nome="lock" pequeno />
          <span>Os pedidos da loja por faixa aparecem com o Regem ligado, para quem vê Resultados.</span>
        </p>
      )}
      {mostraPro && (
        <p className="rx-nota">
          <Icone nome="info" pequeno />
          <span>
            <b>As horas em que os seguidores estão no Instagram</b> ainda não vêm: a Meta cita a métrica, mas não a confirma na tabela de hoje. O raio-x usa quando vier; até lá, usa o
            resultado dos posts em cada hora.
          </span>
        </p>
      )}
      <p className="rx-fonte">{`Posts: Instagram${lida ? `, lidos ${lida}` : ''}.${pedidos ? ' Pedidos: Regem, os pedidos confirmados das 4 semanas até ontem.' : ''} A hora é a do fuso da loja.`}</p>
    </Bloco>
  );
}

function Post({ p, agora }: { p: ContentInstagramXray['best'][number]; agora: Date }) {
  const icone = p.kind === 'reels' || p.kind === 'video' ? 'video' : p.kind === 'carrossel' ? 'copy' : 'image';
  return (
    <li className="rx-post">
      <span className={`rx-mini${p.kind === 'reels' ? ' rx-mini--reels' : ''}`} aria-hidden="true">
        <Icone nome={icone} />
      </span>
      <div className="rx-post-txt">
        <b>{nomeDoPost(p, agora)}</b>
        <span>Alcance {alcance(p.reach)}</span>
        <span className={`st ${p.engagement_per_1000 > 0 ? 'st--concluido' : 'st--espera'}`}>{porMil(p.engagement_per_1000)} envios e salvos por mil</span>
        {p.permalink?.startsWith('https://') && (
          <a className="rx-post-link" href={p.permalink} target="_blank" rel="noopener noreferrer">
            Ver no Instagram
            <span className="sr-only"> (abre em outra aba)</span>
            <Icone nome="external" pequeno />
          </a>
        )}
      </div>
    </li>
  );
}

function OQueFuncionou({ x, agora, mostraPro }: { x: ContentInstagramXray; agora: Date; mostraPro: boolean }) {
  const frase = fraseDosMelhores(x.best);
  const piores = fraseDosPiores(x.worst);
  return (
    <Bloco id="posts" titulo="O que funcionou" sub="Por envios e salvos por mil alcançados">
      {frase ? (
        <p className="lite-frase">
          <Frase trechos={frase} />
          {mostraPro && piores ? ` ${piores}` : ''}
        </p>
      ) : (
        <p className="lite-frase">Ainda não há post com 100 alcançados ou mais fora das últimas 48 horas para comparar.</p>
      )}
      {x.best.length > 0 && (
        <div className="rx-duas">
          <div>
            <h4>{x.best.length === 1 ? 'O que mais trouxe' : `Os ${x.best.length} que mais trouxeram`}</h4>
            <ol className="rx-posts">
              {x.best.map((p) => (
                <Post key={p.id} p={p} agora={agora} />
              ))}
            </ol>
          </div>
          {mostraPro && x.worst.length > 0 && (
            <div>
              <h4>{x.worst.length === 1 ? 'O que menos trouxe' : `Os ${x.worst.length} que menos trouxeram`}</h4>
              <ol className="rx-posts">
                {x.worst.map((p) => (
                  <Post key={p.id} p={p} agora={agora} />
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
      <p className="rx-fonte">Só os posts com 100 alcançados ou mais e fora das últimas 48 horas, quando os números já fecharam.</p>
    </Bloco>
  );
}

function Tendencia({ x, lida }: { x: ContentInstagramXray; lida: string | null }) {
  const { last, previous, still_counting: contando } = x.trend;
  const v = variacaoInteira(last.reach_mean, previous.reach_mean);
  const max = Math.max(1, last.reach_mean ?? 0, previous.reach_mean ?? 0);
  const barras = [
    { id: 'antes', rot: `${diaEMes(previous.from)} a ${diaEMes(previous.to)}`, valor: previous.reach_mean, foco: false },
    { id: 'ultimas', rot: `${diaEMes(last.from)} a ${diaEMes(last.to)}`, valor: last.reach_mean, foco: true },
  ];
  return (
    <Bloco id="tendencia" titulo="Tendência" sub="As últimas 4 semanas contra as 4 de antes">
      {contando > 0 && (
        <Faixa
          tipo="atencao"
          icone={<Icone nome="clock" />}
          titulo={contando === 1 ? 'Os números de 1 post ainda estão contando' : `Os números de ${inteiro(contando)} posts ainda estão contando`}
          texto={`O Instagram leva até 48 horas para fechar os números de um post: ${contando === 1 ? 'o das últimas 48 horas ainda pode subir' : `os ${inteiro(contando)} das últimas 48 horas ainda podem subir`}, e a comparação é refeita na próxima leitura.`}
        />
      )}
      <ul className="rx-nums">
        <Num
          valor={
            <>
              {inteiro(last.posts)} <small>× {inteiro(previous.posts)}</small>
            </>
          }
          obs="Posts"
          fonte={`de ${diaEMes(last.from)} a ${diaEMes(last.to)} × de ${diaEMes(previous.from)} a ${diaEMes(previous.to)}`}
        />
        <Num
          valor={
            <>
              {ouTraco(last.reach_mean, alcance)} <small>× {ouTraco(previous.reach_mean, alcance)}</small>
            </>
          }
          obs="Alcance médio por post"
          fonte={v ? `${v} contra as 4 semanas de antes` : 'Sem o alcance de uma das janelas'}
        />
      </ul>
      {(last.reach_mean !== null || previous.reach_mean !== null) && (
        <ul className="rx-barras" aria-label="Alcance médio por post: as 4 semanas de antes e as últimas 4">
          {barras.map((b) => (
            <li key={b.id} className={`rx-barra${b.foco ? ' rx-barra--foco' : ''}${b.foco && contando > 0 ? ' rx-barra--contando' : ''}`}>
              <span>{b.rot}</span>
              <span className="rx-barra-trilho" aria-hidden="true">
                <i style={{ '--v': `${(((b.valor ?? 0) / max) * 100).toFixed(1)}%` } as CSSProperties} />
              </span>
              <span className="rx-n">{ouTraco(b.valor, alcance)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="rx-mapa-chave">
        <span>
          <i className="rx-ch-foco" />
          As últimas 4 semanas
        </span>
        <span>
          <i className="rx-ch-cinza" />
          As de antes
        </span>
        {contando > 0 && <span>Listrada: ainda contando (48 h)</span>}
      </p>
      <p className="rx-fonte">{`Instagram${lida ? `, lido ${lida}` : ''}. As 4 semanas completas até ontem, no fuso da loja.`}</p>
    </Bloco>
  );
}

function Legendas({ x, produtos }: { x: ContentInstagramXray; produtos: readonly ContentProduct[] | null }) {
  const c = x.captions;
  const total = x.coverage.posts;
  const citados = produtos ? fraseDosProdutosCitados(produtos) : null;
  return (
    <Bloco id="legenda" titulo="Legenda" sub={`O texto dos ${posts(total)}`}>
      <ul className="rx-nums">
        <Num
          valor={
            c.length_mean === null ? (
              '—'
            ) : (
              <>
                {alcance(c.length_mean)} <small>caracteres</small>
              </>
            )
          }
          obs="Tamanho médio"
          fonte="O Instagram aceita até 2.200"
        />
        <Num valor={c.with_question_pct === null ? '—' : `${ateUmaCasa(c.with_question_pct)}%`} obs="Com pergunta" fonte={deQuantos(c.with_question_pct, total) ?? undefined} />
        <Num
          valor={c.hashtags_mean === null ? '—' : ateUmaCasa(c.hashtags_mean)}
          obs="Hashtags por post"
          fonte={c.hashtags_mean === null ? undefined : `${c.hashtags_mean <= LIMITE_DE_HASHTAGS ? 'Dentro' : 'Acima'} do limite de ${LIMITE_DE_HASHTAGS} do Instagram (desde dez/2025)`}
        />
        <Num valor={c.with_call_pct === null ? '—' : `${ateUmaCasa(c.with_call_pct)}%`} obs="Chamam para pedir" fonte={`${deQuantos(c.with_call_pct, total) ?? ''}${c.with_call_pct === null ? '' : ' · link, pedido ou delivery no texto'}`} />
      </ul>
      {(c.top_hashtags.length > 0 || citados) && (
        <ul className="rx-lista">
          {c.top_hashtags.length > 0 && (
            <li>
              <span>
                <b>As hashtags mais usadas:</b> {c.top_hashtags.map((h, i) => `${h.tag} em ${i === 0 ? posts(h.posts) : inteiro(h.posts)}`).join(', ')}.
              </span>
            </li>
          )}
          {citados && (
            <li>
              <span>
                <Frase trechos={citados} />
              </span>
              <small>Pelo nome do produto do Regem e pelos nomes dos canais, nas legendas lidas.</small>
            </li>
          )}
        </ul>
      )}
    </Bloco>
  );
}
