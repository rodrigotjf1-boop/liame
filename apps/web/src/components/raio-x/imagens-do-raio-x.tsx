'use client';

import type { ContentImagesXray, ContentInstagramXrayImagesResponse } from '@liame/contracts';
import type { CSSProperties, ReactNode } from 'react';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { inteiro } from '@/lib/formato';
import { useDetalhes } from '@/lib/modo';
import { Frase } from './frase';
import { falhasEmPalavras, fraseDasCores, fraseDosModelos, lidasEm, linhaDoModelo, lugarDoTexto, segundos, situacaoDasImagens } from './imagens-textos';
import { alcance, posts, quandoFoiLido } from './textos';

// "As imagens" (P48, o cartão B do raio-x; estados 1, 2 e 7; plano de conteúdo, PC2, parte 3): o que o código leu das
// miniaturas dos posts, no servidor do Liame, sem IA e sem custo (`GET /v1/content/instagram-xray/images`, a parte 1). No
// Lite, a frase, a paleta e os modelos que se repetem; no Pro (ou em "Ver detalhes"), o texto na arte e as medidas da
// leitura (o tempo e a memória por imagem). A leitura anda sozinha no worker: enquanto ela anda, a página relê (quem relê
// é a tela, `raio-x-tela.tsx`), e a identidade proposta ainda não sai. Nada aqui grava.

const ID = 'rx-imagens';

/** A resposta das imagens, vinda da tela: lendo, pronta ou o erro da leitura da rota. */
export type CargaDasImagens = { tipo: 'carregando' } | { tipo: 'ok'; r: ContentInstagramXrayImagesResponse } | { tipo: 'erro'; texto: string };

type Props = { carga: CargaDasImagens; agora: Date; aoTentarDeNovo: () => void };

export function ImagensDoRaioX({ carga, agora, aoTentarDeNovo }: Props) {
  const { pro, aberto, mostraPro, alternar } = useDetalhes();
  // Sem a conta (ou com duas) e com a função desligada, o cartão dos números já diz o motivo: as imagens não aparecem.
  if (carga.tipo === 'ok' && carga.r.availability.status !== 'disponivel') return null;
  const r = carga.tipo === 'ok' ? carga.r : null;
  const leitura = r?.reading ?? null;
  const situacao = r ? situacaoDasImagens(r) : null;
  const x = r?.images ?? null;
  const pronta = situacao === 'pronta' && x !== null && x.posts > 0;

  const frescor =
    situacao === 'na_fila' || situacao === 'lendo' ? (
      <>
        <span className="ponto ponto--off" aria-hidden="true" />
        Lendo agora
      </>
    ) : leitura?.read_at ? (
      <>
        <span className={`ponto${situacao === 'falhou' ? ' ponto--atraso' : ''}`} aria-hidden="true" />
        {lidasEm(leitura.read_at, agora)}
      </>
    ) : null;

  let corpo: ReactNode;
  if (carga.tipo === 'carregando') {
    corpo = (
      <p className="lite-frase" role="status">
        Abrindo as imagens…
      </p>
    );
  } else if (carga.tipo === 'erro') {
    corpo = (
      <Estado
        icone="alert-circle"
        titulo="Não deu para abrir as imagens"
        perigo
        compacto
        acao={
          <div className="vazio-acoes">
            <button className="btn btn--sm" type="button" onClick={aoTentarDeNovo}>
              <Icone nome="refresh" pequeno />
              Tentar de novo
            </button>
          </div>
        }
      >
        {`${carga.texto} O resto do raio-x continua valendo.`}
      </Estado>
    );
  } else if (!leitura || situacao === null) {
    corpo = (
      <Estado icone="info" titulo="As imagens não estão disponíveis agora" compacto>
        Tente de novo mais tarde. O resto do raio-x continua valendo.
      </Estado>
    );
  } else if (situacao === 'na_fila' || situacao === 'lendo') {
    corpo = <Lendo leitura={leitura} />;
  } else if (situacao === 'sem_publicacoes') {
    corpo = (
      <Estado icone="image" titulo="Nenhum post para ler ainda" compacto>
        As imagens são lidas dos posts que a leitura do Instagram guarda. Quando a marca publicar, elas entram na fila sozinhas.
      </Estado>
    );
  } else if (situacao === 'falhou') {
    corpo = (
      <Estado icone="alert-circle" titulo="Não deu para ler nenhuma imagem" perigo compacto>
        {`${leitura.posts === 1 ? 'A imagem do único post' : `Das imagens dos ${inteiro(leitura.posts)} posts`}: ${falhasEmPalavras(leitura.failures) || 'sem motivo anotado'}. ${
          leitura.read_at ? `A última leitura boa foi ${quandoFoiLido(leitura.read_at, agora)}.` : 'Nenhuma imagem foi lida até agora.'
        } A imagem que falhou volta a ser lida quando o post muda de imagem; a que falhou por um motivo passageiro (a Meta não respondeu) já foi tentada 5 vezes.`}
      </Estado>
    );
  } else if (pronta) {
    corpo = <Pronta x={x} leitura={leitura} agora={agora} mostraPro={mostraPro} />;
  } else {
    corpo = (
      <Estado icone="info" titulo="A leitura das imagens está numa situação que esta tela ainda não conhece" compacto>
        Tente de novo mais tarde. O resto do raio-x continua valendo.
      </Estado>
    );
  }

  return (
    <section className="card rx-card" id={ID} aria-labelledby={`${ID}-t`}>
      <div className="rx-card-cab">
        <div>
          <h2 id={`${ID}-t`} tabIndex={-1}>
            As imagens <span className="st st--espera">Sem IA</span>
          </h2>
          <p className="card-sub">As cores, os modelos que se repetem e o texto na arte, lidos das miniaturas dos posts no servidor do Liame, sem IA e sem custo.</p>
        </div>
        {frescor && (
          <div className="rx-cab-acoes">
            <span className="rx-frescor">{frescor}</span>
          </div>
        )}
      </div>
      {corpo}
      {pronta && !pro && (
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

type Leitura = NonNullable<ContentInstagramXrayImagesResponse['reading']>;

/**
 * A leitura em andamento (P48, estado 7). O worker lê cada imagem inteira de uma vez (as cores, a impressão digital e o
 * texto na arte); a paleta, os modelos e o texto na arte juntam todas, e a identidade proposta sai quando nenhuma espera.
 */
function Lendo({ leitura }: { leitura: Leitura }) {
  const feitas = leitura.read + leitura.failed;
  const comecou = leitura.situation === 'lendo';
  return (
    <div className="rx-lendo" aria-busy="true">
      <div className="rx-lendo-cab">
        <span className="girando" aria-hidden="true" />
        <h3 tabIndex={-1} id={`${ID}-lendo`}>
          {comecou ? `Lendo as imagens: ${inteiro(feitas)} de ${inteiro(leitura.posts)}` : `As imagens de ${posts(leitura.posts)} estão na fila`}
        </h3>
      </div>
      <div
        className="rx-progresso"
        role="progressbar"
        aria-labelledby={`${ID}-lendo`}
        aria-valuemin={0}
        aria-valuemax={leitura.posts}
        aria-valuenow={feitas}
        aria-valuetext={`${inteiro(feitas)} de ${posts(leitura.posts)}`}
      >
        <i style={{ '--v': `${leitura.posts ? Math.round((feitas / leitura.posts) * 100) : 0}%` } as CSSProperties} />
      </div>
      <p className="lite-frase">
        No servidor do Liame, sem IA e sem custo. A leitura anda sozinha, e esta página confere de minuto em minuto: pode sair daqui. A identidade proposta sai quando terminar.
      </p>
      <ul className="rx-passos">
        <li>
          {comecou ? <span className="girando" aria-hidden="true" /> : <Icone nome="clock" />}
          <span>Cada imagem: as cores, a impressão digital (para achar os modelos que se repetem) e o texto escrito na arte</span>
          <span className={`st ${comecou ? 'st--info' : 'st--espera'}`}>{comecou ? 'Lendo' : 'Na fila'}</span>
        </li>
        <li>
          <Icone nome="clock" />
          <span>A paleta da marca, os modelos que se repetem e o texto na arte, com todas as imagens</span>
          <span className="st st--espera">Na fila</span>
        </li>
        <li>
          <Icone nome="clock" />
          <span>A identidade proposta: a identidade ainda não sai</span>
          <span className="st st--espera">Na fila</span>
        </li>
      </ul>
      {leitura.failed > 0 && (
        <p className="rx-nota">
          <Icone nome="info" pequeno />
          <span>{`Até agora, ${falhasEmPalavras(leitura.failures)}: o raio-x segue com as outras.`}</span>
        </p>
      )}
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

function Num({ valor, obs, fonte }: { valor: ReactNode; obs: ReactNode; fonte?: ReactNode }) {
  return (
    <li className="rx-num">
      <span className="rx-num-v">{valor}</span>
      <span className="rx-num-o">{obs}</span>
      {fonte && <span className="rx-num-f">{fonte}</span>}
    </li>
  );
}

const pct = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
/** "1 imagem", "50 imagens". */
const imagensEm = (n: number): string => (n === 1 ? '1 imagem' : `${inteiro(n)} imagens`);
const nomeCom = (n: string): string => n.charAt(0).toLocaleUpperCase('pt-BR') + n.slice(1);

function Pronta({ x, leitura, agora, mostraPro }: { x: ContentImagesXray; leitura: Leitura; agora: Date; mostraPro: boolean }) {
  const cores = fraseDasCores(x.palette);
  const t = x.text_in_art;
  const semTexto = x.posts - t.with_text;
  return (
    <>
      <p className="lite-frase">
        {cores && (
          <>
            <Frase trechos={cores} />{' '}
          </>
        )}
        <Frase trechos={fraseDosModelos(x.templates, x.posts)} />
      </p>
      {leitura.failed > 0 && (
        <p className="rx-nota">
          <Icone nome="info" pequeno />
          <span>{`${inteiro(leitura.read)} das ${imagensEm(leitura.posts)} lidas; ${falhasEmPalavras(leitura.failures)}. O raio-x usa as que foram lidas.`}</span>
        </p>
      )}
      <Bloco id="paleta" titulo="A paleta da marca" sub={`As cores que mais se repetem nos ${posts(x.posts)} lidos`}>
        {x.palette.length ? (
          <ul className="rx-paleta">
            {x.palette.map((c) => (
              <li key={c.hex} className="rx-cor">
                {/* O quadrado é a cor da marca (dado, nunca token); o código fica fora dele. */}
                <i style={{ '--c': c.hex } as CSSProperties} aria-hidden="true" />
                <span>
                  <b>{nomeCom(c.name)}</b>
                  <span className="rx-cod">{c.hex}</span>
                  <span>{`${pct.format(c.weight_pct)}% da área · em ${posts(c.posts)}`}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="lite-frase">Nenhuma cor se repete o bastante nos posts lidos.</p>
        )}
      </Bloco>
      <Bloco id="modelos" titulo="Os modelos que se repetem" sub="Posts muito parecidos entre si: a mesma moldura e o texto no mesmo lugar">
        {x.templates.length ? (
          <ul className="rx-modelos">
            {x.templates.map((m, i) => (
              <li key={`${m.kind}-${m.media_ids[0] ?? i}`} className="rx-modelo">
                <span className="rx-modelo-cores" aria-hidden="true">
                  {m.colors.map((c) => (
                    <i key={c} style={{ '--c': c } as CSSProperties} />
                  ))}
                </span>
                <span className="rx-modelo-txt">
                  <b>{m.description}</b>
                  <span>{`${linhaDoModelo(m)} · ${lugarDoTexto(m.text_place)}`}</span>
                  {m.kind === 'repetido' && <span className="st st--aguardando rx-num-selo">A mesma imagem de novo</span>}
                  {m.note && <span>{m.note}</span>}
                  {m.examples.some((e) => e.permalink?.startsWith('https://')) && (
                    <span className="rx-modelo-links">
                      {m.examples
                        .filter((e) => e.permalink?.startsWith('https://'))
                        .map((e, k) => (
                          <a key={e.id} className="rx-post-link" href={e.permalink!} target="_blank" rel="noopener noreferrer">
                            {`Exemplo ${k + 1}`}
                            <span className="sr-only"> no Instagram (abre em outra aba)</span>
                            <Icone nome="external" pequeno />
                          </a>
                        ))}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="lite-frase">Nenhum modelo se repete nos posts lidos: cada post tem um jeito.</p>
        )}
      </Bloco>
      {mostraPro && (
        <Bloco id="texto" titulo="Texto na arte" sub="Lido pela leitura de texto (OCR), no servidor">
          <ul className="rx-nums">
            <Num
              valor={
                <>
                  {inteiro(t.with_text)} <small>de {inteiro(x.posts)}</small>
                </>
              }
              obs="Têm texto na arte"
              fonte={`Em ${inteiro(t.over_third)}, o texto cobre mais de um terço da imagem`}
            />
            <Num
              valor={inteiro(t.with_price)}
              obs="Têm preço escrito"
              fonte={t.reach_median_with_price === null ? 'Sem os números de alcance' : `Alcance mediano de ${alcance(t.reach_median_with_price)}`}
            />
            <Num
              valor={
                t.reach_median_with_text === null || t.reach_median_without_text === null ? (
                  'Sem número'
                ) : (
                  <>
                    {alcance(t.reach_median_with_text)} <small>× {alcance(t.reach_median_without_text)}</small>
                  </>
                )
              }
              obs="Alcance mediano com texto × sem texto"
              fonte={`${t.reach_median_account === null ? 'Sem a mediana da conta' : `A mediana da conta: ${alcance(t.reach_median_account)}`}${
                Math.min(t.with_text, semTexto) < 10 && t.reach_median_with_text !== null && t.reach_median_without_text !== null ? '. Com menos de 10 posts num dos lados, é só um indício.' : '.'
              }`}
            />
          </ul>
        </Bloco>
      )}
      {mostraPro && (
        <Bloco id="medida" titulo="Como foi a leitura" sub="Medido no servidor do Liame, em cada imagem">
          <ul className="rx-nums">
            <Num
              valor={
                <>
                  {inteiro(leitura.read)} <small>de {inteiro(leitura.posts)}</small>
                </>
              }
              obs="Imagens lidas"
              fonte={leitura.failed ? `Não lidas: ${falhasEmPalavras(leitura.failures)}` : 'Nenhuma falhou'}
            />
            <Num
              valor={leitura.took_ms_median === null ? 'Sem medida' : segundos(leitura.took_ms_median)}
              obs="Tempo mediano por imagem"
              fonte={leitura.took_ms_max === null ? undefined : `A mais demorada: ${segundos(leitura.took_ms_max)}`}
            />
            <Num valor={leitura.memory_mb_max === null ? 'Sem medida' : `${inteiro(leitura.memory_mb_max)} MB`} obs="A maior memória do processo" fonte="Durante a leitura de uma imagem" />
          </ul>
        </Bloco>
      )}
      <p className="rx-fonte">
        {`Instagram, as miniaturas dos ${posts(x.posts)} lidos${leitura.read_at ? `, ${quandoFoiLido(leitura.read_at, agora)}` : ''}. Como o código acha: as cores e a impressão digital da imagem, calculadas sobre a miniatura reduzida, e o texto pela leitura de texto (OCR). A imagem e o texto lido não são guardados.`}
      </p>
    </>
  );
}
