'use client';

import type { CampaignSuggestion } from '@liame/contracts';
import { type RefObject, useId, useRef } from 'react';
import { nomeDaCampanhaDoPost } from '@/components/criativos/campanha-nova-textos';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { useDetalhes } from '@/lib/modo';
import { conferidasDoDestaque, cupomNaCampanhaNova } from './campanhas-do-plano-textos';
import { conferidasDoPost, diaEHora, formatoDoPost, nomeDoDestaque, PASSOS_DO_CARDAPIO, porMil, quandoDaSugestao, tipoDaSugestao, tituloDaSugestao, vaiNaCampanha } from './sugestoes-textos';

// O porquê de uma sugestão de campanha na gaveta (PC9, parte 2; P50, estados "O porquê da sugestão" e "O produto sem
// post"): no post, o que o sistema conferiu (a janela, a régua, a Meta na criação, a campanha que ainda não existe e a
// verba) e o que vai na campanha nova, com os números da conta no Pro; no cardápio, o que acontece até a campanha e o
// ranking. "Usar a sugestão" e "Agora não" para quem opera as campanhas.

type Props = {
  s: CampaignSuggestion;
  fuso: string;
  agora: Date;
  hoje: string;
  podeUsar: boolean;
  ocupado: string | null;
  reserva?: RefObject<HTMLElement | null>;
  aoFechar: () => void;
  aoUsar: () => void;
  aoDispensar: () => void;
  /** A campanha do destaque (PC9, parte 3): abre "Como o melhor post foi escolhido" (só no Calendário de conteúdo). */
  aoComo?: () => void;
};

export function GavetaDaSugestao({ s, fuso, agora, hoje, podeUsar, ocupado, reserva, aoFechar, aoUsar, aoDispensar, aoComo }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const { pro } = useDetalhes();
  const destaque = s.kind === 'destaque' ? (s.highlight ?? null) : null;
  const tipo = tipoDaSugestao(s);
  const doPost = (s.kind === 'post' || s.kind === 'destaque') && s.post ? s.post : null;
  const conferidas = destaque ? conferidasDoDestaque(s, agora) : conferidasDoPost(s, agora);
  const vale = s.expires_at ? ` · vale até ${diaEHora(s.expires_at, fuso)}` : '';

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado p47-gaveta"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
      onClick={(e) => {
        if (e.target === ref.current) fechar();
      }}
    >
      <div className="dialogo-form">
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              {tipo.rotulo}
            </h2>
            <p>
              {tituloDaSugestao(s, fuso)}
              {vale}
            </p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar">
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          <div className="p47-g-mini">
            <MiniaturaDaSugestao s={s} grande />
          </div>
          {doPost && <p className="p50-quando">{quandoDaSugestao(s, fuso, agora)}</p>}
          <p className="p47-porque">
            <Icone nome="chart" pequeno />
            <span>
              <b>Por quê:</b> {s.why.text}
            </span>
          </p>
          {s.why.source && <p className="eixo-nota">{s.why.source}</p>}
          {s.counting && (
            <p className="p47-nota">
              <Icone nome="clock" pequeno />
              <span>O número ainda está contando: o Instagram atrasa até 48 horas. O Liame confere de novo antes de abrir a campanha nova.</span>
            </p>
          )}
          {doPost ? (
            <>
              <div className="p47-g-bloco">
                <h3>O que o sistema conferiu</h3>
                <ul className="p47-regras">
                  {conferidas.map((c) => (
                    <li key={c.titulo} className={`p47-regra${c.tom === 'ajuste' ? ' p47-regra--ajuste' : ''}`}>
                      <Icone nome={c.tom === 'ajuste' ? 'alert' : c.tom === 'depois' ? 'clock' : 'check-circle'} />
                      <span>
                        <b>{c.titulo}</b>
                        <small>{c.texto}</small>
                      </span>
                      <span className={`st ${c.tom === 'ok' ? 'st--concluido' : c.tom === 'depois' ? 'st--espera' : 'st--aguardando'}`}>
                        {c.tom === 'ok' ? 'Confere' : c.tom === 'depois' ? 'Na criação' : 'Ajustado'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="p47-g-bloco">
                <h3>O que vai na campanha nova</h3>
                <dl className="p47-item-linhas">
                  {[
                    ...vaiNaCampanha(s, nomeDaCampanhaDoPost(doPost.kind, doPost.published_at, hoje), fuso),
                    ...(destaque?.kind === 'oferta' ? [['Cupom', cupomNaCampanhaNova(destaque.coupon)] as [string, string]] : []),
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="campo-dica">Você muda tudo na gaveta da campanha nova antes de pedir.</p>
              </div>
              <div className="p47-g-bloco p50-det">
                {destaque ? (
                  aoComo ? (
                    <button className="btn btn--sm" type="button" data-p50-dest-como aria-haspopup="dialog" onClick={aoComo}>
                      Como o melhor post foi escolhido
                    </button>
                  ) : null
                ) : pro ? (
                  <NumerosDoPost s={s} fuso={fuso} />
                ) : (
                  <p className="campo-dica">No Pro, os números da conta por trás: os 5 melhores e a média de cada formato.</p>
                )}
              </div>
              <p className="p47-nota">
                <Icone nome="shield" pequeno />
                <span>Nada vira campanha sozinho: "Usar a sugestão" abre a campanha nova, pausada; o pedido vai a Aprovações com o código do app, e vale o teto de verba.</span>
              </p>
            </>
          ) : (
            <>
              <div className="p47-g-bloco">
                <h3>O que acontece</h3>
                <ol className="p47-passos">
                  {PASSOS_DO_CARDAPIO.map(([t, d], i) => (
                    <li key={t}>
                      <Icone nome={i === 0 ? 'camera' : 'clock'} />
                      <span>
                        <b>{t}</b> · {d}
                      </span>
                      <span className="st st--espera">{i + 1}º</span>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="p47-g-bloco p50-det">
                <NumerosDoCardapio s={s} />
              </div>
            </>
          )}
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar}>
            Fechar
          </button>
          {podeUsar && (
            <button className="btn btn--ghost" type="button" onClick={aoDispensar} disabled={ocupado !== null}>
              Agora não
            </button>
          )}
          {podeUsar && doPost && (
            <button className="btn btn--primary" type="button" onClick={aoUsar} aria-haspopup="dialog" disabled={ocupado !== null}>
              <Icone nome="megaphone" pequeno />
              Usar a sugestão
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}

/** A miniatura: a do post (o endereço da Meta, que vence em dias) ou o lugar do produto que ainda pede o post. */
export function MiniaturaDaSugestao({ s, grande = false }: { s: CampaignSuggestion; grande?: boolean }) {
  // A campanha do destaque (PC9, parte 3) é de um post, como "Impulsionar o que foi bem".
  const doPost = s.kind === 'post' || s.kind === 'destaque';
  if (doPost && s.post?.thumbnail_url) {
    return <img className={`p50-mini-img${grande ? ' p50-mini-img--grande' : ''}`} src={s.post.thumbnail_url} alt="" referrerPolicy="no-referrer" />;
  }
  const f = doPost && s.post ? formatoDoPost(s.post.kind) : null;
  return (
    <span className={`p47-mini${s.kind === 'cardapio' ? ' p47-mini--produzir' : ''}${grande ? ' p47-mini--grande' : ''}`} aria-hidden="true">
      <Icone nome={f ? f.icone : 'camera'} />
      <span>{f ? f.nome : 'O post antes'}</span>
    </span>
  );
}

/** Os números da conta por trás do post (o Pro; no Lite, em "Ver detalhes"): os 5 melhores, a linha dos 20% e a média de cada formato. */
export function NumerosDoPost({ s, fuso }: { s: CampaignSuggestion; fuso: string }) {
  const w = s.why;
  const meu = s.post?.id;
  return (
    <>
      <h4>Os 5 melhores da conta, por envios e salvos por mil alcançados</h4>
      <ol className="p50-linhas" aria-label="Os 5 melhores posts">
        {w.best.map((b, i) => (
          <li key={b.id} className={`p50-linha${b.id === meu ? ' p50-linha--foco' : ''}`}>
            <span>
              {i + 1}º · {formatoDoPost(b.kind).nome} de {diaEHora(b.published_at, fuso)}
              <small>
                {b.reach.toLocaleString('pt-BR')} alcançados{b.id === meu ? ' · esta sugestão' : ''}
              </small>
            </span>
            <b className="num">{porMil(b.value)} por mil</b>
          </li>
        ))}
      </ol>
      {w.line_rank !== null && w.line_value !== null && (
        <p className="p47-nota">
          <Icone nome="info" pequeno />
          <span>
            <b>A linha dos 20% melhores</b> é o {w.line_rank}º dos {w.pool ?? 0} posts lidos: {porMil(w.line_value)} por mil.
            {w.rank !== null ? ` Este post está em ${w.rank}º.` : ''}
          </span>
        </p>
      )}
      <h4>A média de cada formato</h4>
      <ul className="p50-linhas" aria-label="A média de cada formato">
        {w.formats.map((f) => (
          <li key={f.kind} className="p50-linha">
            <span>
              {formatoDoPost(f.kind).nome} · {f.posts} {f.posts === 1 ? 'post' : 'posts'}
            </span>
            <b className="num">{f.value === null ? '—' : `${porMil(f.value)} por mil`}</b>
          </li>
        ))}
      </ul>
      <p className="eixo-nota">
        Os {w.pool ?? 0} posts lidos mais novos{w.read_at ? `, leitura de ${diaEHora(w.read_at, fuso)}` : ''}. Os números do Instagram atrasam até 48 horas.
      </p>
    </>
  );
}

/** O ranking por trás da sugestão pelo cardápio (D-PC-62): os produtos com destaque, na ordem da sugestão. */
export function NumerosDoCardapio({ s }: { s: CampaignSuggestion }) {
  const { pro } = useDetalhes();
  const semMargem = !s.why.products.some((p) => p.highlight === 'margem_boa_pouca_venda');
  return (
    <>
      <h4>Os produtos com destaque no ranking (4 semanas, contra as 4 de antes)</h4>
      <ul className="p50-linhas" aria-label="Os produtos com destaque">
        {s.why.products.map((p) => (
          <li key={p.code} className={`p50-linha${p.code === s.product?.code ? ' p50-linha--foco' : ''}`}>
            <span>
              {p.rank}º · {p.name}
              <small>
                {nomeDoDestaque(p.highlight)} · no Instagram: {p.instagram_posts === 0 ? 'nenhum post' : p.instagram_posts === 1 ? '1 post' : `${p.instagram_posts} posts`}
                {pro ? ` · produto do Regem ${p.code}` : ''}
              </small>
            </span>
            <b className="num">
              {Number(p.quantity).toLocaleString('pt-BR')} <small>antes {Number(p.previous_quantity).toLocaleString('pt-BR')}</small>
            </b>
          </li>
        ))}
      </ul>
      {semMargem && (
        <p className="p47-nota">
          <Icone nome="wallet" pequeno />
          <span>
            <b>"Margem boa, pouca venda"</b> só aparece com o custo do Regem: o custo zero conta como sem custo (D-PC-34).
          </span>
        </p>
      )}
      <p className="eixo-nota">A ordem: "vende bem e nunca apareceu", depois "margem boa, pouca venda", depois "subindo"; no mesmo porquê, a posição no ranking.</p>
    </>
  );
}
