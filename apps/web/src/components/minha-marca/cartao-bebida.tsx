'use client';

import type { AlcoholWarningKey, BrandAlcoholAdsResponse } from '@liame/contracts';
import { Fragment, type RefObject, useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ADMINISTRADOR_DESLIGA,
  agenciaSoVe,
  AINDA_NAO_DISPONIVEL,
  campanhasNoArEmTexto,
  depoisDeLigar,
  depoisDePausar,
  faixaDasCampanhasNoAr,
  LIBERA_DEPOIS,
  ligadoPor,
  linhaDaDeclaracao,
  O_QUE_MUDA_AO_LIGAR,
  situacaoDaBebida,
  soODonoLiga,
  SUB_DO_AJUSTE,
  TITULO_DO_AJUSTE,
} from '@/components/criativos/bebida-textos';
import { ConfirmaNaLinha } from '@/components/ui/confirma-na-linha';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { type Modo, useModo } from '@/lib/modo';
import { type Empresa, useSessao } from '@/lib/sessao';
import { GavetaLigarBebida } from './gaveta-ligar-bebida';

// "Anúncios com bebida alcoólica" em Minha marca (A4, X10; protótipo P53, aprovado pelo dono em 07/12/2026; D-A4-48,
// D-A4-50 e D-A4-51): a situação (a função da DMS primeiro, depois o ajuste da marca), o que muda ao ligar, quem ligou,
// a declaração, a frase de padrão (trocada no Pro pelo Dono e pelo Administrador, sem código), "Desligar" com a
// confirmação na linha e, desligado com campanhas de bebida no ar, a faixa com "Pausar as N": o Liame não pausa sozinho,
// e cada pausa é a volta da ativação, que espera a aprovação com o código do app em Aprovações (o P53 pausava direto; o
// pedido de pausar segue o trilho de todo pedido na Meta). Quem decide é o servidor, de novo em cada pedido.

export type EstadoDaBebida = { tipo: 'lendo' } | { tipo: 'ok'; b: BrandAlcoholAdsResponse } | { tipo: 'erro'; texto: string };

/** Quem é quem no ajuste (D-A4-50): o Dono liga; o Dono e o Administrador desligam e trocam a frase; quem vem de uma agência só vê. */
export type PapelNaBebida = { souDono: boolean; souAdmin: boolean; deAgencia: boolean; podePausar: boolean };

export function papelNaBebida(empresa: Pick<Empresa, 'role' | 'via_agency'> | null, pode: (permissao: string) => boolean): PapelNaBebida {
  const deAgencia = Boolean(empresa?.via_agency);
  return {
    souDono: empresa?.role === 'dono' && !deAgencia,
    souAdmin: empresa?.role === 'administrador' && !deAgencia,
    deAgencia,
    // O pedido de pausar é a volta da ativação: pede quem opera as campanhas.
    podePausar: pode('campanhas.operar'),
  };
}

type Props = {
  brandId: string;
  nomeDaMarca: string;
  agora: Date;
  aoAvisar: (texto: string, tipo?: 'ok' | 'perigo') => void;
  /** O ajuste mudou (ligado, desligado, a frase): as marcas das ofertas são lidas de novo. */
  aoMudar: () => void;
};

export function CartaoBebida({ brandId, nomeDaMarca, agora, aoAvisar, aoMudar }: Props) {
  const { modo } = useModo();
  const { empresa, pode } = useSessao();
  const titulo = useRef<HTMLHeadingElement>(null);
  const botaoDesligar = useRef<HTMLButtonElement>(null);
  const [estado, setEstado] = useState<EstadoDaBebida>({ tipo: 'lendo' });
  const [ligando, setLigando] = useState(false);
  const [desligar, setDesligar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const [pausando, setPausando] = useState(false);
  const [depois, setDepois] = useState<{ titulo: string; texto: string } | null>(null);
  const vez = useRef(0);

  const ler = useCallback(async () => {
    const id = ++vez.current;
    const r = await chamar(() => api.GET('/v1/brand-alcohol-ads', { params: { query: { brand_id: brandId } } }));
    if (id !== vez.current) return;
    setEstado(r.ok ? { tipo: 'ok', b: r.data } : { tipo: 'erro', texto: mensagemDe(r.problema) });
  }, [brandId]);

  useEffect(() => {
    setEstado({ tipo: 'lendo' });
    setDesligar(false);
    setDepois(null);
    disparar(ler());
  }, [ler]);

  /** Uma resposta nova do servidor: a tela passa a mostrar o ajuste de agora. */
  function aplicar(b: BrandAlcoholAdsResponse) {
    vez.current += 1;
    setEstado({ tipo: 'ok', b });
  }

  async function confirmarDesligar() {
    setOcupado(true);
    const r = await chamar(() => api.POST('/v1/brand-alcohol-ads/disable', { body: { brand_id: brandId } }));
    setOcupado(false);
    setDesligar(false);
    if (!r.ok) {
      aoAvisar(mensagemDe(r.problema), 'perigo');
      return botaoDesligar.current?.focus();
    }
    aplicar(r.data);
    setDepois(null);
    aoMudar();
    aoAvisar(r.data.live_campaigns ? 'Desligado. As campanhas de bebida no ar seguem até você pausar.' : 'Desligado. O Criativo para de escrever anúncio de bebida.');
    // O botão de desligar sumiu: o foco vai para o título do cartão (a faixa, se houver, vem logo acima).
    titulo.current?.focus();
  }

  async function trocarFrase(b: BrandAlcoholAdsResponse, warning: AlcoholWarningKey) {
    if (warning === b.warning) return;
    setTrocando(true);
    const r = await chamar(() => api.PUT('/v1/brand-alcohol-ads/warning', { body: { brand_id: brandId, warning } }));
    setTrocando(false);
    if (!r.ok) {
      aoAvisar(mensagemDe(r.problema), 'perigo');
      // A tela volta ao que o servidor tem (a frase de antes, ou o ajuste desligado por outra pessoa).
      return disparar(ler());
    }
    aplicar(r.data);
    aoMudar();
    const texto = r.data.warnings.find((w) => w.key === r.data.warning)?.text ?? '';
    aoAvisar(`Frase trocada. As peças de bebida pedidas daqui em diante usam “${texto}”; as que já existem guardam a delas.`);
  }

  /**
   * "Pausar as N" (D-A4-48): pede a volta de cada ativação de bebida no ar, uma de cada vez. A volta que já tinha sido
   * pedida conta como pedida; o resto espera a aprovação com o código do app em Aprovações.
   */
  async function pausar(b: BrandAlcoholAdsResponse) {
    setPausando(true);
    let pedidos = 0;
    let falhas = 0;
    for (const id of b.live_campaign_activations) {
      const r = await chamar(() => api.POST('/v1/actions/{id}/undo', { params: { path: { id } } }));
      if (r.ok || r.problema.code === 'volta-ja-pedida' || r.problema.code === 'acao-duplicada') pedidos += 1;
      else falhas += 1;
    }
    setPausando(false);
    const d = depoisDePausar(pedidos, falhas);
    aoAvisar(d.texto, d.tipo);
    await ler();
    titulo.current?.focus();
  }

  return (
    <>
      <CartaoBebidaConteudo
        estado={estado}
        papel={papelNaBebida(empresa, pode)}
        modo={modo}
        agora={agora}
        nomeDaMarca={nomeDaMarca}
        acao={{ desligar, ocupado, trocando, pausando, depois }}
        titulo={titulo}
        botaoDesligar={botaoDesligar}
        aoTentarDeNovo={() => {
          setEstado({ tipo: 'lendo' });
          disparar(ler());
        }}
        aoLigar={() => setLigando(true)}
        aoPedirDesligar={() => setDesligar(true)}
        aoConfirmarDesligar={() => disparar(confirmarDesligar())}
        aoCancelarDesligar={() => {
          setDesligar(false);
          // O botão volta quando a confirmação sai: o foco vai para ele depois da pintura.
          requestAnimationFrame(() => botaoDesligar.current?.focus());
        }}
        aoTrocarFrase={(b, w) => disparar(trocarFrase(b, w))}
        aoPausar={(b) => disparar(pausar(b))}
      />
      {ligando && estado.tipo === 'ok' && (
        <GavetaLigarBebida
          ajuste={estado.b}
          nomeDaMarca={nomeDaMarca}
          reserva={titulo}
          aoLigar={(novo) => {
            aplicar(novo);
            aoMudar();
            const texto = novo.warnings.find((w) => w.key === novo.warning)?.text ?? '';
            setDepois(depoisDeLigar(texto));
            aoAvisar('Ligado. A declaração ficou registrada.');
          }}
          aoRecarregar={() => disparar(ler())}
          aoFechar={() => setLigando(false)}
        />
      )}
    </>
  );
}

type PropsDoConteudo = {
  estado: EstadoDaBebida;
  papel: PapelNaBebida;
  modo: Modo;
  agora: Date;
  nomeDaMarca: string;
  /** O que a pessoa está fazendo agora: a confirmação de desligar, o pedido no ar, a frase trocando, a pausa e a faixa de depois de ligar. */
  acao: { desligar: boolean; ocupado: boolean; trocando: boolean; pausando: boolean; depois: { titulo: string; texto: string } | null };
  titulo: RefObject<HTMLHeadingElement | null>;
  botaoDesligar: RefObject<HTMLButtonElement | null>;
  aoTentarDeNovo: () => void;
  aoLigar: () => void;
  aoPedirDesligar: () => void;
  aoConfirmarDesligar: () => void;
  aoCancelarDesligar: () => void;
  aoTrocarFrase: (b: BrandAlcoholAdsResponse, w: AlcoholWarningKey) => void;
  aoPausar: (b: BrandAlcoholAdsResponse) => void;
};

/** O cartão desenhado pelo que o servidor mandou e por quem a pessoa é (também nos testes de desenho). */
export function CartaoBebidaConteudo({
  estado,
  papel,
  modo,
  agora,
  nomeDaMarca,
  acao,
  titulo,
  botaoDesligar,
  aoTentarDeNovo,
  aoLigar,
  aoPedirDesligar,
  aoConfirmarDesligar,
  aoCancelarDesligar,
  aoTrocarFrase,
  aoPausar,
}: PropsDoConteudo) {
  const ids = useId();
  const { souDono, souAdmin, deAgencia, podePausar } = papel;
  const { desligar, ocupado, trocando, pausando, depois } = acao;

  if (estado.tipo === 'lendo') {
    return (
      <article className="card mk-bebida" aria-busy="true" aria-labelledby={`${ids}-t`}>
        <h2 className="mk-bebida-tit" id={`${ids}-t`}>
          {TITULO_DO_AJUSTE}
        </h2>
        <span className="esqueleto" aria-hidden="true" />
        <span className="esqueleto esqueleto--medio" aria-hidden="true" />
        <span className="sr-only">Carregando o ajuste…</span>
      </article>
    );
  }
  if (estado.tipo === 'erro') {
    return (
      <article className="card mk-bebida" aria-labelledby={`${ids}-t`}>
        <h2 className="mk-bebida-tit" id={`${ids}-t`} ref={titulo} tabIndex={-1}>
          {TITULO_DO_AJUSTE}
        </h2>
        <p className="nota" role="alert">
          <Icone nome="alert-circle" pequeno />
          <span>Não foi possível ler o ajuste. {estado.texto}</span>
        </p>
        <div className="mk-bebida-acoes">
          <button className="btn btn--sm" type="button" onClick={aoTentarDeNovo}>
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        </div>
      </article>
    );
  }

  const b = estado.b;
  const situacao = situacaoDaBebida(b);
  const faixa = faixaDasCampanhasNoAr(b);
  const frase = b.warnings.find((w) => w.key === b.warning) ?? null;
  const quem = souDono ? { rotulo: 'Só o Dono liga', tom: 'info', olho: false } : { rotulo: souAdmin ? 'Só desligar' : 'Só a situação', tom: 'espera', olho: true };
  const n = b.live_campaigns;
  const escolheAFrase = modo === 'pro' && b.can_change_warning;

  let corpo;
  let acoes = null;
  if (!b.available) {
    corpo = <p className="lite-frase">{AINDA_NAO_DISPONIVEL}</p>;
    if (souDono) {
      acoes = (
        <>
          <button className="btn" type="button" disabled aria-describedby={`${ids}-espera`}>
            Ligar
          </button>
          <span className="mk-bebida-mini" id={`${ids}-espera`}>
            {LIBERA_DEPOIS}
          </span>
        </>
      );
    }
  } else if (!b.enabled) {
    corpo = (
      <ul className="mk-bebida-lista">
        {O_QUE_MUDA_AO_LIGAR.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    );
    acoes = b.can_enable ? (
      <button className="btn btn--primary" type="button" aria-haspopup="dialog" onClick={aoLigar}>
        <Icone nome="shield" pequeno />
        Ligar
      </button>
    ) : (
      <p className="mk-bebida-mini">{deAgencia ? agenciaSoVe(nomeDaMarca) : soODonoLiga(b.owner_name)}</p>
    );
  } else {
    const ligado = ligadoPor(b, agora);
    corpo = (
      <>
        <dl className="pd-agora mk-bebida-fatos">
          {ligado && (
            <>
              <dt>Ligado por</dt>
              <dd>{ligado}</dd>
            </>
          )}
          <dt>A declaração</dt>
          <dd>{linhaDaDeclaracao(b.declared_version)}</dd>
          <dt>{escolheAFrase ? <label htmlFor={`${ids}-frase`}>A frase de padrão</label> : 'A frase de padrão'}</dt>
          <dd>
            {escolheAFrase ? (
              <select
                className="input"
                id={`${ids}-frase`}
                value={b.warning}
                onChange={(e) => aoTrocarFrase(b, e.target.value as AlcoholWarningKey)}
                disabled={trocando}
                aria-busy={trocando || undefined}
                aria-describedby={`${ids}-frase-d`}
              >
                {b.warnings.map((w) => (
                  <option key={w.key} value={w.key}>
                    {w.text}
                  </option>
                ))}
              </select>
            ) : (
              (frase?.text ?? '—')
            )}
            {escolheAFrase && <small id={`${ids}-frase-d`}>vale para as peças de bebida pedidas daqui em diante; a que já existe guarda a dela</small>}
          </dd>
          <dt>Vale para</dt>
          <dd>Todas as lojas da marca</dd>
          <dt>Campanhas de bebida no ar</dt>
          <dd>{campanhasNoArEmTexto(n)}</dd>
        </dl>
        {modo === 'pro' && (
          <p className="mk-bebida-mini">
            A função <code>anuncio_bebida</code> está ligada pela DMS para a empresa; a declaração fica na tabela da marca, com a versão do texto, e a auditoria guarda{' '}
            <code>marca.bebida_ligar</code>.
          </p>
        )}
      </>
    );
    if (deAgencia) acoes = <p className="mk-bebida-mini">{agenciaSoVe(nomeDaMarca)}</p>;
    else if (b.can_disable) {
      acoes = desligar ? (
        <ConfirmaNaLinha
          texto={
            n === 0
              ? 'O Criativo para de escrever anúncio de bebida. Desligar não pede código.'
              : n === 1
                ? '1 campanha de bebida está no ar: ela segue até você pausar.'
                : `${n} campanhas de bebida estão no ar: elas seguem até você pausar.`
          }
          rotulo="Desligar"
          rotuloOcupado="Desligando…"
          voltar="Manter ligado"
          ocupado={ocupado}
          aoConfirmar={aoConfirmarDesligar}
          aoCancelar={aoCancelarDesligar}
        />
      ) : (
        <>
          {b.can_enable && (
            // O texto da declaração mudou depois que o Dono ligou: ele confirma a versão nova pela mesma gaveta.
            <button className="btn btn--primary" type="button" aria-haspopup="dialog" onClick={aoLigar}>
              <Icone nome="shield" pequeno />
              Confirmar a declaração nova
            </button>
          )}
          <button ref={botaoDesligar} className="btn btn--perigo" type="button" onClick={aoPedirDesligar}>
            Desligar
          </button>
          {souAdmin && <span className="mk-bebida-mini">{ADMINISTRADOR_DESLIGA}</span>}
        </>
      );
    } else acoes = <p className="mk-bebida-mini">O Dono e o Administrador da empresa desligam.</p>;
  }

  return (
    <Fragment>
      {depois && <Faixa tipo="acao" icone={<Icone nome="check-circle" />} titulo={depois.titulo} texto={depois.texto} />}
      {faixa && (
        <Faixa
          tipo="atencao"
          icone={<Icone nome="alert" />}
          titulo={faixa.titulo}
          texto={podePausar || !faixa.rotulo ? faixa.texto : `${faixa.texto} Quem opera as campanhas pede a pausa em Aprovações.`}
          acao={
            podePausar && faixa.rotulo ? (
              <button className="btn btn--sm btn--primary" type="button" onClick={() => aoPausar(b)} disabled={pausando} aria-busy={pausando || undefined}>
                <Icone nome="pause" pequeno />
                {pausando ? 'Pedindo…' : faixa.rotulo}
              </button>
            ) : undefined
          }
        />
      )}
      <article className="card mk-bebida" aria-labelledby={`${ids}-t`}>
        <div className="mk-bebida-cab">
          <div>
            <h2 className="mk-bebida-tit" id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              {TITULO_DO_AJUSTE}
            </h2>
            <p className="mk-bebida-sub">{SUB_DO_AJUSTE}</p>
          </div>
          <div className="mk-bebida-chips">
            <span className={`st st--${situacao.tom}`}>
              <span className="dot" aria-hidden="true" />
              {situacao.rotulo}
            </span>
            <span className={`st st--${quem.tom}`}>
              {quem.olho && <Icone nome="eye-off" pequeno />}
              {quem.rotulo}
            </span>
          </div>
        </div>
        {corpo}
        {acoes && <div className="mk-bebida-acoes">{acoes}</div>}
      </article>
    </Fragment>
  );
}
