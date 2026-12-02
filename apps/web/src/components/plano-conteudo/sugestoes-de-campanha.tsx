'use client';

import type { CampaignSuggestion, CampaignSuggestionsResponse, NewCampaignOptionsResponse, NewCampaignResponse } from '@liame/contracts';
import Link from 'next/link';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { GavetaCampanhaNova } from '@/components/criativos/gaveta-campanha-nova';
import { useAvisar } from '@/components/ui/avisos';
import { Estado } from '@/components/ui/estado';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { useAgora } from '@/lib/agora';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { useDetalhes } from '@/lib/modo';
import { avisoSemCupom, cupomNaCampanhaNova, doDestaque, linhaDoCupom } from './campanhas-do-plano-textos';
import { GavetaDaSugestao, MiniaturaDaSugestao, NumerosDoCardapio, NumerosDoPost } from './gaveta-da-sugestao';
import {
  avisoDaVerba,
  diaCurto,
  formatoDoPost,
  linhasDaProposta,
  midiaDaSugestao,
  nomeCurtoDaSugestao,
  notaDaMeta,
  quandoDaSugestao,
  rodapeDasVagas,
  tipoDaSugestao,
  tituloDaSugestao,
  voltaDaDispensada,
} from './sugestoes-textos';

// O cartão "Sugestões de campanha" (PC9, parte 2; mockups/prototipo-campanhas-do-plano.html, P50 aprovado em 30/11/2026;
// D-PC-52 a D-PC-58, D-PC-62 e D-PC-63), em Agenda › Calendário de conteúdo e, sem plano em andamento, na própria Agenda.
// Lê `GET /v1/content/campaign-suggestions` (quem vê as campanhas); "Usar a sugestão" abre a gaveta da campanha nova (P42),
// pré-preenchida, e o pedido vai com a sugestão (`suggestion_id`): nada é criado sem a pessoa pedir, e tudo vai a
// Aprovações; "Agora não" e "Desfazer" (quem opera as campanhas) mudam a sugestão, e a vaga chama a próxima. A sugestão
// que a pessoa dispensou ou usou fica na linha enquanto ela está na página, com o "Desfazer" (D-PC-54).

type Carga = { tipo: 'carregando' } | { tipo: 'ok'; r: CampaignSuggestionsResponse } | { tipo: 'erro'; problema: Problema };
/** O que a pessoa fez nesta visita: a sugestão dispensada (com o "Desfazer") ou usada (com o pedido em Aprovações). */
type Feita = { tipo: 'dispensada'; s: CampaignSuggestion } | { tipo: 'usada'; s: CampaignSuggestion; nome: string; pedido: string | null };

const SUB =
  'Calculadas pelo código, sem IA, com os números do seu Instagram e do caixa do Regem. Nada vira campanha sozinho: "Usar a sugestão" abre a campanha nova, pausada; o pedido vai a Aprovações, e vale o teto de verba.';

type Props = {
  brandId: string;
  /** Hoje no fuso da empresa (`AAAA-MM-DD`), para a gaveta da campanha nova. */
  hoje: string;
  /** Para onde o foco volta quando quem abriu a gaveta sumiu. */
  reserva: RefObject<HTMLElement | null>;
  /** O número de sugestões abertas, para a linha do cartão do plano na Agenda. */
  aoContar?: (abertas: number) => void;
  /** No Calendário de conteúdo: abre a gaveta "Como o melhor post do destaque foi escolhido" (PC9, parte 3). */
  aoComoFoiEscolhido?: () => void;
};

export function CartaoSugestoes({ brandId, hoje, reserva, aoContar, aoComoFoiEscolhido }: Props) {
  const avisar = useAvisar();
  const [carga, setCarga] = useState<Carga>({ tipo: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [feitas, setFeitas] = useState<Map<string, Feita>>(new Map());
  /** A ordem em que as sugestões apareceram nesta visita: a dispensada e a usada ficam no lugar delas. */
  const [ordem, setOrdem] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [gaveta, setGaveta] = useState<string | null>(null);
  const [usando, setUsando] = useState<{ s: CampaignSuggestion; opcoes: NewCampaignOptionsResponse } | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const focarEm = useRef<string | null>(null);
  const seq = useRef(0);
  const agora = useAgora(60_000, carga);

  const aplicar = useCallback((r: CampaignSuggestionsResponse) => {
    seq.current += 1;
    setCarga({ tipo: 'ok', r });
    setOrdem((o) => [...o, ...r.items.map((i) => i.id).filter((id) => !o.includes(id))]);
  }, []);

  const ler = useCallback(
    async (silencioso: boolean) => {
      const vez = ++seq.current;
      if (!silencioso) setCarga({ tipo: 'carregando' });
      const r = await chamar(() => api.GET('/v1/content/campaign-suggestions', { params: { query: { brand_id: brandId } } }));
      // Só a leitura mais nova vale (V64): a resposta de uma ação também conta como a mais nova.
      if (vez !== seq.current) return;
      if (r.ok) aplicar(r.data);
      else setCarga({ tipo: 'erro', problema: r.problema });
    },
    [brandId, aplicar],
  );

  useEffect(() => {
    disparar(ler(false));
  }, [ler, tentativa]);

  const dados = carga.tipo === 'ok' ? carga.r : null;
  useEffect(() => {
    if (dados && aoContar) aoContar(dados.availability.status === 'disponivel' ? dados.items.length : 0);
  }, [dados, aoContar]);

  // O foco depois do desenho (V82): o botão que some ao ser clicado dá lugar ao que ficou no lugar dele.
  useEffect(() => {
    const alvo = focarEm.current;
    if (!alvo) return;
    focarEm.current = null;
    const el = document.querySelector<HTMLElement>(alvo) ?? titulo.current;
    el?.focus();
  });

  // Quem chega pela linha do cartão do plano na Agenda (`#sugestoes`) vai ao cartão quando ele termina de ler: o
  // navegador procura a âncora antes de o cartão existir.
  const rolou = useRef(false);
  const leu = carga.tipo !== 'carregando';
  useEffect(() => {
    if (!leu || rolou.current || typeof window === 'undefined' || window.location.hash !== '#sugestoes') return;
    rolou.current = true;
    titulo.current?.scrollIntoView({ block: 'start' });
    titulo.current?.focus({ preventScroll: true });
  }, [leu]);

  const entrouAgora = (antes: CampaignSuggestionsResponse | null, depois: CampaignSuggestionsResponse, tz: string): string | null => {
    const nova = depois.items.find((i) => !antes?.items.some((x) => x.id === i.id) && !feitas.has(i.id));
    return nova ? nomeCurtoDaSugestao(nova, tz) : null;
  };

  async function dispensar(s: CampaignSuggestion) {
    if (ocupado) return;
    setOcupado(`dispensar:${s.id}`);
    setGaveta(null);
    const r = await chamar(() => api.POST('/v1/content/campaign-suggestions/{id}/dismiss', { params: { path: { id: s.id } } }));
    setOcupado(null);
    if (!r.ok) {
      avisar(mensagemDe(r.problema), { tipo: 'perigo' });
      disparar(ler(true));
      return;
    }
    const entrou = entrouAgora(dados, r.data, r.data.timezone);
    setFeitas((m) => new Map(m).set(s.id, { tipo: 'dispensada', s }));
    aplicar(r.data);
    focarEm.current = `[data-p50-desfazer="${s.id}"]`;
    avisar(`Sugestão dispensada.${entrou ? ` Entrou outra: ${entrou}.` : ''} Dá para desfazer.`);
  }

  async function desfazer(s: CampaignSuggestion) {
    if (ocupado) return;
    setOcupado(`desfazer:${s.id}`);
    const r = await chamar(() => api.POST('/v1/content/campaign-suggestions/{id}/restore', { params: { path: { id: s.id } } }));
    setOcupado(null);
    if (!r.ok) {
      avisar(mensagemDe(r.problema), { tipo: 'perigo' });
      disparar(ler(true));
      return;
    }
    setFeitas((m) => {
      const n = new Map(m);
      n.delete(s.id);
      return n;
    });
    aplicar(r.data);
    focarEm.current = `[data-p50-dispensar="${s.id}"]`;
    avisar('A sugestão voltou.');
  }

  async function usar(s: CampaignSuggestion) {
    if (ocupado) return;
    setGaveta(null);
    setOcupado(`usar:${s.id}`);
    const r = await chamar(() => api.GET('/v1/new-campaigns/options', { params: { query: { brand_id: brandId } } }));
    setOcupado(null);
    if (!r.ok) {
      avisar(mensagemDe(r.problema), { tipo: 'perigo' });
      return;
    }
    setUsando({ s, opcoes: r.data });
  }

  function criou(s: CampaignSuggestion, c: NewCampaignResponse) {
    setFeitas((m) => new Map(m).set(s.id, { tipo: 'usada', s, nome: c.name, pedido: c.action_id }));
    avisar(`Pedido criado em Aprovações: criar a campanha “${c.name}”, pausada. Nada é criado na Meta antes da aprovação com o código do app.`);
    disparar(ler(true));
  }

  const r = carga.tipo === 'ok' ? carga.r : null;
  const aberta = gaveta && r ? (r.items.find((i) => i.id === gaveta) ?? null) : null;
  return (
    <>
      <CartaoSugestoesVista
        carga={carga}
        feitas={feitas}
        ordem={ordem}
        ocupado={ocupado}
        agora={agora}
        titulo={titulo}
        aoTentar={() => setTentativa((t) => t + 1)}
        aoVer={(s) => setGaveta(s.id)}
        aoUsar={(s) => disparar(usar(s))}
        aoDispensar={(s) => disparar(dispensar(s))}
        aoDesfazer={(s) => disparar(desfazer(s))}
        {...(aoComoFoiEscolhido ? { aoComo: aoComoFoiEscolhido } : {})}
      />
      {aberta && r && (
        <GavetaDaSugestao
          key={`gaveta-${aberta.id}`}
          s={aberta}
          fuso={r.timezone}
          agora={agora}
          hoje={hoje}
          podeUsar={r.can_use}
          ocupado={ocupado}
          reserva={titulo}
          aoFechar={() => setGaveta(null)}
          aoUsar={() => disparar(usar(aberta))}
          aoDispensar={() => disparar(dispensar(aberta))}
          {...(aoComoFoiEscolhido
            ? {
                aoComo: () => {
                  setGaveta(null);
                  aoComoFoiEscolhido();
                },
              }
            : {})}
        />
      )}
      {usando && usando.s.post && usando.s.proposal && (
        <GavetaCampanhaNova
          key={`cn-${usando.s.id}`}
          brandId={brandId}
          origem={{ tipo: 'instagram', post: usando.s.post }}
          sugestao={{
            id: usando.s.id,
            rotulo: tipoDaSugestao(usando.s).rotulo,
            objetivo: usando.s.proposal.objective,
            lojaId: usando.s.proposal.unit_id,
            raio: usando.s.proposal.radius_km ?? 5,
            verbaMicros: usando.s.proposal.daily_budget_micros,
            fim: usando.s.proposal.end_date,
            ...(usando.s.kind === 'destaque' && usando.s.highlight?.kind === 'oferta' ? { cupom: cupomNaCampanhaNova(usando.s.highlight.coupon) } : {}),
          }}
          opcoes={usando.opcoes}
          hoje={hoje}
          reserva={reserva}
          aoFechar={() => {
            focarEm.current = feitas.has(usando.s.id) ? `[data-p50-ir-aprovacoes="${usando.s.id}"]` : `[data-p50-usar="${usando.s.id}"]`;
            setUsando(null);
          }}
          aoCriado={(c) => criou(usando.s, c)}
        />
      )}
    </>
  );
}

type PropsDaVista = {
  carga: Carga;
  feitas: ReadonlyMap<string, Feita>;
  /** A ordem em que as sugestões apareceram (a dispensada e a usada ficam no lugar delas). */
  ordem: readonly string[];
  ocupado: string | null;
  agora: Date;
  titulo?: RefObject<HTMLHeadingElement | null>;
  aoTentar: () => void;
  aoVer: (s: CampaignSuggestion) => void;
  aoUsar: (s: CampaignSuggestion) => void;
  aoDispensar: (s: CampaignSuggestion) => void;
  aoDesfazer: (s: CampaignSuggestion) => void;
  /** A gaveta "Como o melhor post do destaque foi escolhido" (só no Calendário de conteúdo). */
  aoComo?: () => void;
};

/** O cartão já com o que foi lido (também para os testes): os estados do P50 (desligada, sem a conta, carregando, erro, vazio, a lista). */
export function CartaoSugestoesVista({ carga, feitas, ordem, ocupado, agora, titulo, aoTentar, aoVer, aoUsar, aoDispensar, aoDesfazer, aoComo }: PropsDaVista) {
  const cab = (
    <div className="p47-card-cab">
      <div>
        <h2 id="p50-sug-t" ref={titulo} tabIndex={-1}>
          <Icone nome="megaphone" />
          Sugestões de campanha <span className="p50-novo">Novo</span>
        </h2>
        <p className="card-sub">{SUB}</p>
      </div>
    </div>
  );

  let corpo: ReactNode;
  if (carga.tipo === 'carregando') {
    const esq = (
      <li className="p50-sug" aria-hidden="true">
        <span className="esqueleto esqueleto--bloco" />
        <span className="p50-sug-corpo">
          <span className="esqueleto esqueleto--curto" />
          <span className="esqueleto esqueleto--medio" />
          <span className="esqueleto" />
        </span>
      </li>
    );
    return (
      <section className="card p47-card" aria-labelledby="p50-sug-t" aria-busy="true" id="sugestoes">
        {cab}
        <p className="sr-only" role="status">
          Lendo as sugestões de campanha…
        </p>
        <ul className="p50-sugs">
          {esq}
          {esq}
        </ul>
      </section>
    );
  }
  if (carga.tipo === 'erro') {
    return (
      <section className="card p47-card" aria-labelledby="p50-sug-t" id="sugestoes">
        {cab}
        <Estado
          icone="alert-circle"
          titulo="Não deu para ler as sugestões"
          perigo
          compacto
          acao={
            <div className="vazio-acoes">
              <button className="btn btn--primary" type="button" onClick={aoTentar}>
                <Icone nome="refresh" />
                Tentar de novo
              </button>
            </div>
          }
        >
          O plano e o calendário seguem como estão; nenhuma campanha foi pedida. {mensagemDe(carga.problema)}
        </Estado>
      </section>
    );
  }
  const r = carga.r;
  const fuso = r.timezone;
  if (r.availability.status === 'desligado_pela_liame') {
    return (
      <section className="card p47-card" aria-labelledby="p50-desl-t" id="sugestoes">
        <div className="vazio vazio--compacto">
          <span className="vazio-ic" aria-hidden="true">
            <Icone nome="lock" />
          </span>
          <h3 id="p50-desl-t" tabIndex={-1}>
            As sugestões de campanha ainda não estão liberadas para a sua empresa
          </h3>
          <p>O plano e as campanhas de hoje seguem como estão. Quando a distribuição do Liame liberar, este cartão mostra o post que foi bem e o produto do cardápio para anunciar.</p>
        </div>
      </section>
    );
  }
  if (r.availability.status === 'sem_conta_de_anuncios') {
    return (
      <section className="card p47-card" aria-labelledby="p50-sug-t" id="sugestoes">
        {cab}
        <Faixa
          tipo="perigo"
          icone={<Icone nome="plug" />}
          titulo="Conecte a conta de anúncios da Meta"
          texto="A sugestão vira campanha na conta de anúncios da Meta, com a verba dela. O plano segue sem as sugestões."
          acao={
            <Link className="btn btn--sm" href="/contas">
              Contas conectadas
            </Link>
          }
        />
      </section>
    );
  }

  const abertas = new Map(r.items.map((i) => [i.id, i]));
  const linhas = ordem.flatMap((id) => {
    const aberta = abertas.get(id);
    if (aberta)
      return [
        <ItemDaSugestao
          key={`sug-${id}`}
          s={aberta}
          fuso={fuso}
          agora={agora}
          podeUsar={r.can_use}
          ocupado={ocupado}
          aoVer={() => aoVer(aberta)}
          aoUsar={() => aoUsar(aberta)}
          aoDispensar={() => aoDispensar(aberta)}
          {...(aoComo ? { aoComo } : {})}
        />,
      ];
    const f = feitas.get(id);
    if (!f) return [];
    return [<LinhaFeita key={`feita-${id}`} f={f} fuso={fuso} podeUsar={r.can_use} ocupado={ocupado} aoDesfazer={() => aoDesfazer(f.s)} />];
  });
  const recusado = r.meta_refused ? <MetaNaoDeixa key="meta-nao" m={r.meta_refused} fuso={fuso} /> : null;
  if (!linhas.length && !recusado) {
    corpo = (
      <Estado icone="chart" titulo="Nenhuma sugestão agora" compacto>
        Nenhum post dos últimos 7 dias ficou entre os 20% melhores da conta nem trouxe 3 pedidos ou mais pelo link, e nenhum produto do cardápio espera um post. O Liame confere de novo a cada 3 horas, com a leitura do Instagram e do caixa do Regem.
      </Estado>
    );
  } else {
    corpo = (
      <>
        <ul className="p50-sugs" aria-label="As sugestões">
          {linhas}
          {recusado}
        </ul>
        <p className="p50-rodape" id="p50-rodape">
          {rodapeDasVagas(
            r.slots,
            r.items.some((i) => i.kind === 'destaque'),
          ).map((t) => (
            <span key={t}>{t}</span>
          ))}
        </p>
      </>
    );
  }

  return (
    <section className="card p47-card" aria-labelledby="p50-sug-t" id="sugestoes">
      {cab}
      {!r.can_use && (
        <Faixa
          tipo="acao"
          icone={<Icone nome="eye" />}
          titulo="Você vê as sugestões, mas não as usa"
          texto="Usar e dispensar é de quem opera campanhas (campanhas.operar). Você vê o porquê e os números."
        />
      )}
      {r.highlight_waiting && (
        <Faixa
          tipo="acao"
          icone={<Icone nome="ticket" />}
          titulo={`A campanha ${r.highlight_waiting.label ? `de “${r.highlight_waiting.label}”` : 'do destaque'} não foi proposta nesta semana`}
          texto={`Nenhum post do destaque da semana de ${diaCurto(r.highlight_waiting.posts_from)} ficou acima da conta na medida de 48 horas. ${
            r.highlight_waiting.next_choice ? `A escolha passa para ${diaCurto(r.highlight_waiting.next_choice)}, com os posts da semana seguinte.` : 'Era a última escolha: o plano termina sem a campanha do destaque.'
          }`}
          acao={
            <button className="btn btn--sm" type="button" data-p50-ir-cal onClick={() => document.getElementById('p47-cal-t')?.scrollIntoView({ block: 'start' })}>
              Ver no calendário
            </button>
          }
        />
      )}
      {corpo}
    </section>
  );
}

/** Uma sugestão aberta no cartão (P50, `sugItem`). */
function ItemDaSugestao({
  s,
  fuso,
  agora,
  podeUsar,
  ocupado,
  aoVer,
  aoUsar,
  aoDispensar,
  aoComo,
}: {
  s: CampaignSuggestion;
  fuso: string;
  agora: Date;
  podeUsar: boolean;
  ocupado: string | null;
  aoVer: () => void;
  aoUsar: () => void;
  aoDispensar: () => void;
  aoComo?: () => void;
}) {
  const { pro, aberto, mostraPro, alternar } = useDetalhes();
  const tipo = tipoDaSugestao(s);
  const det = `p50-det-${s.id}`;
  const aviso = avisoDaVerba(s.proposal);
  // A campanha do destaque (PC9, parte 3) é de um post, como "Impulsionar o que foi bem".
  const destaque = s.kind === 'destaque' ? (s.highlight ?? null) : null;
  const doPost = (s.kind === 'post' || s.kind === 'destaque') && s.post;
  const semCupom = destaque && destaque.kind === 'oferta' ? avisoSemCupom(destaque.coupon) : null;
  return (
    <li className={`p50-sug${destaque ? ' p50-sug--destaque' : ''}`} id={`p50-s-${s.id}`}>
      <div className="p50-sug-midia">
        <MiniaturaDaSugestao s={s} />
        <small>{midiaDaSugestao(s, fuso)}</small>
      </div>
      <div className="p50-sug-corpo">
        <div className="p50-sug-cab">
          <span className="p50-tipo">
            <Icone nome={tipo.icone} pequeno />
            {tipo.rotulo}
          </span>
          {doPost && (
            <span className="p47-fmt">
              <Icone nome={formatoDoPost(s.post!.kind).icone} pequeno />
              {formatoDoPost(s.post!.kind).nome}
            </span>
          )}
        </div>
        <h3>{tituloDaSugestao(s, fuso)}</h3>
        <p className="p50-quando">{quandoDaSugestao(s, fuso, agora)}</p>
        <p className="p47-porque">
          <Icone nome="chart" pequeno />
          <span>
            <b>Por quê:</b> {s.why.text}
          </span>
        </p>
        {s.counting && (
          <p className="p47-nota">
            <Icone nome="clock" pequeno />
            <span>O número ainda está contando: o Instagram atrasa até 48 horas. O Liame confere de novo antes de abrir a campanha nova.</span>
          </p>
        )}
        {aviso && (
          <p className="p47-item-aviso">
            <Icone nome="wallet" pequeno />
            <span>
              <b>{aviso.titulo}:</b> {aviso.texto}
            </span>
          </p>
        )}
        {semCupom && (
          <p className="p47-item-aviso">
            <Icone nome="ticket" pequeno />
            <span>
              <b>Sem o cupom exclusivo:</b> {semCupom.frase}
            </span>{' '}
            {semCupom.ligacao && (
              <Link className="btn btn--sm" href="/contas">
                Ver a ligação
              </Link>
            )}
          </p>
        )}
        <dl className="p50-prop">
          {linhasDaProposta(s, fuso, destaque?.kind === 'oferta' ? linhaDoCupom(destaque.coupon) : null).map(([k, v, sub]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                {v}
                <small>{sub}</small>
              </dd>
            </div>
          ))}
        </dl>
        {doPost && (
          <p className="p47-nota">
            <Icone nome="check-circle" pequeno />
            <span>{notaDaMeta(s)}</span>
          </p>
        )}
        <div id={det} hidden={!mostraPro}>
          <div className="p50-det">
            {s.kind === 'cardapio' ? (
              <NumerosDoCardapio s={s} />
            ) : destaque ? (
              <>
                <p className="p47-nota">
                  <Icone nome="shield" pequeno />
                  <span>
                    A escolha seguiu a régua do plano: só os posts {doDestaque(destaque)} da semana de {diaCurto(destaque.posts_from)} que a Meta deixa impulsionar, os "Acima da conta" em 48
                    horas, e o desempate por pedidos.
                  </span>
                </p>
                {aoComo && (
                  <button className="btn btn--sm" type="button" data-p50-dest-como aria-haspopup="dialog" onClick={aoComo}>
                    Como foi escolhido
                  </button>
                )}
              </>
            ) : (
              <NumerosDoPost s={s} fuso={fuso} />
            )}
          </div>
        </div>
        <div className="p50-acoes">
          {podeUsar && doPost && (
            <button className="btn btn--sm btn--primary" type="button" data-p50-usar={s.id} aria-haspopup="dialog" onClick={aoUsar} disabled={ocupado !== null}>
              <Icone nome="megaphone" pequeno />
              {ocupado === `usar:${s.id}` ? 'Abrindo…' : 'Usar a sugestão'}
            </button>
          )}
          <button className="btn btn--sm" type="button" data-p50-sug={s.id} aria-haspopup="dialog" onClick={aoVer}>
            Ver o porquê
          </button>
          {podeUsar && (
            <button className="btn btn--sm btn--ghost" type="button" data-p50-dispensar={s.id} onClick={aoDispensar} disabled={ocupado !== null}>
              {ocupado === `dispensar:${s.id}` ? 'Dispensando…' : 'Agora não'}
            </button>
          )}
          {!pro && (
            <button className="detalhes-bt" type="button" onClick={alternar} aria-expanded={aberto} aria-controls={det}>
              <Icone nome="chevron-down" pequeno />
              <span className="rot">{aberto ? 'Ocultar detalhes' : 'Ver detalhes'}</span>
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/** A sugestão que a pessoa dispensou ou usou nesta visita (P50: a linha com "Desfazer" ou "Ver em Aprovações"). */
function LinhaFeita({ f, fuso, podeUsar, ocupado, aoDesfazer }: { f: Feita; fuso: string; podeUsar: boolean; ocupado: string | null; aoDesfazer: () => void }) {
  if (f.tipo === 'usada') {
    return (
      <li className="p50-dispensada" id={`p50-s-${f.s.id}`}>
        <span>
          <Icone nome="check-circle" pequeno /> <b>Virou pedido em Aprovações:</b> criar a campanha “{f.nome}”, pausada. Ela espera a aprovação com o código do app; nada é criado na Meta antes.
        </span>
        <Link className="btn btn--sm" href={f.pedido ? `/aprovacoes?pedido=${f.pedido}` : '/aprovacoes'} data-p50-ir-aprovacoes={f.s.id}>
          Ver em Aprovações
        </Link>
      </li>
    );
  }
  return (
    <li className="p50-dispensada" id={`p50-s-${f.s.id}`}>
      <span>
        <Icone nome="eye-off" pequeno /> Você dispensou {nomeCurtoDaSugestao(f.s, fuso)}. {voltaDaDispensada(f.s)}
      </span>
      {podeUsar && (
        <button className="btn btn--sm" type="button" data-p50-desfazer={f.s.id} onClick={aoDesfazer} disabled={ocupado !== null}>
          <Icone nome="undo" pequeno />
          {ocupado === `desfazer:${f.s.id}` ? 'Desfazendo…' : 'Desfazer'}
        </button>
      )}
    </li>
  );
}

/** O post cuja campanha a Meta não deixou criar (P50, estado "A Meta não deixa"). */
function MetaNaoDeixa({ m, fuso }: { m: NonNullable<CampaignSuggestionsResponse['meta_refused']>; fuso: string }) {
  const s: CampaignSuggestion = { id: m.suggestion_id, kind: 'post', reason: 'engajamento', opened_at: m.refused_at, expires_at: null, counting: false, post: m.post, product: null, why: m.why, proposal: null };
  const f = m.post ? formatoDoPost(m.post.kind) : null;
  return (
    <li className="p50-sug" id="p50-s-meta-nao">
      <div className="p50-sug-midia">
        <MiniaturaDaSugestao s={s} />
        <small>{midiaDaSugestao(s, fuso)}</small>
      </div>
      <div className="p50-sug-corpo">
        <div className="p50-sug-cab">
          <span className="p50-tipo">
            <Icone nome="trend-up" pequeno />
            Impulsionar o que foi bem
          </span>
          {f && (
            <span className="p47-fmt">
              <Icone nome={f.icone} pequeno />
              {f.nome}
            </span>
          )}
          <span className="st st--perigo">
            <span className="dot" />A Meta não deixa
          </span>
        </div>
        <h3>{tituloDaSugestao(s, fuso)} não pode virar anúncio</h3>
        <p className="p47-item-aviso">
          <Icone nome="alert" pequeno />
          <span>
            <b>A Meta respondeu que este post não pode ser impulsionado</b>, quando o Liame foi criar a campanha da sugestão. Ela não diz o motivo; o guia dela cita a música do Instagram e os filtros interativos. Nada foi criado na Meta, e a sugestão deste post não volta.
          </span>
        </p>
        <p className="p47-porque">
          <Icone nome="chart" pequeno />
          <span>
            <b>O porquê da sugestão:</b> {m.why.text}
          </span>
        </p>
        {m.post?.permalink && (
          <div className="p50-acoes">
            <a className="btn btn--sm" href={m.post.permalink} target="_blank" rel="noopener noreferrer">
              <Icone nome="external" pequeno />
              Ver o post no Instagram
            </a>
          </div>
        )}
      </div>
    </li>
  );
}
