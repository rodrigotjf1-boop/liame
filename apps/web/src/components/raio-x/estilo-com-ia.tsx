'use client';

import type { ContentStyleDescription, ContentStylePost, ContentStyleResponse } from '@liame/contracts';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { DialogoEstilo } from './dialogo-estilo';
import {
  type CargaDoEstilo,
  estiloLendo,
  fonteDaDescricao,
  fraseDaEspera,
  fraseDaFalha,
  leituraEspera,
  NOME_DA_FREQUENCIA,
  NOME_DO_ASPECTO,
  NOME_DO_TEMA,
  nomeDoPostCitado,
  postsComLink,
  precoDaLeitura,
  quandoLibera,
  seloDoEstilo,
} from './estilo-textos';
import { proximaLeitura } from './textos';

// "O estilo das fotos, com IA" (P48, o cartão C do raio-x; estados 8, 9 e 10; plano de conteúdo, PC2, parte 4; D-PC-7 e
// D-PC-33), lido de `GET /v1/content/instagram-xray/style`: desligada, com o preço ao lado e "Ligar a descrição com IA" (o
// diálogo, estado 8); lendo as miniaturas (estado 9; quem relê é a tela, `raio-x-tela.tsx`); a descrição pronta (estado 10)
// com os posts que cada item cita, pelo endereço no Instagram (a imagem não é guardada), o custo da leitura, a próxima, "Ler
// de novo" (uma vez por semana) e "Desligar a descrição". Sem a rota de modelo da tarefa, a leitura fica "ainda não
// liberada", sem custo. Quem não é Dono nem Administrador vê tudo, sem os botões (o servidor diz: `can_edit`).

const ID = 'rx-estilo';

type Props = {
  carga: CargaDoEstilo;
  brandId: string;
  nomeDaMarca: string;
  agora: Date;
  /** A resposta nova (depois de ligar, desligar ou "Ler de novo"): a tela troca e relê a identidade proposta. */
  aoMudar: (r: ContentStyleResponse) => void;
  aoTentarDeNovo: () => void;
  aoAvisar: (texto: string, tipo?: 'ok' | 'perigo') => void;
};

export function EstiloComIa({ carga, brandId, nomeDaMarca, agora, aoMudar, aoTentarDeNovo, aoAvisar }: Props) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const [dialogo, setDialogo] = useState(0);
  const [ocupado, setOcupado] = useState<'desligar' | 'ler' | null>(null);
  const [focar, setFocar] = useState(0);
  // O foco volta ao título do cartão depois de cada ação (V82: num efeito, depois do desenho).
  useEffect(() => {
    if (focar) titulo.current?.focus({ preventScroll: true });
  }, [focar]);

  // Sem a conta (ou com duas) e com a função desligada, o cartão dos números já diz o motivo: este não aparece.
  if (carga.tipo === 'ok' && carga.r.availability.status !== 'disponivel') return null;
  const r = carga.tipo === 'ok' ? carga.r : null;

  async function acao(qual: 'desligar' | 'ler') {
    setOcupado(qual);
    const resposta = await chamar(() =>
      qual === 'desligar'
        ? api.POST('/v1/content/instagram-xray/style/disable', { body: { brand_id: brandId } })
        : api.POST('/v1/content/instagram-xray/style/read-again', { body: { brand_id: brandId } }),
    );
    setOcupado(null);
    if (!resposta.ok) {
      aoAvisar(mensagemDe(resposta.problema), 'perigo');
      return;
    }
    aoMudar(resposta.data);
    setFocar((n) => n + 1);
    aoAvisar(
      qual === 'desligar' ? 'Descrição com IA desligada. O que você já confirmou em Minha marca continua.' : 'As miniaturas vão ser lidas de novo. A descrição de agora fica até a nova chegar.',
    );
  }

  const selo = r ? seloDoEstilo(r, agora) : null;
  const preco = r ? precoDaLeitura(r) : null;
  const podeEditar = r?.can_edit ?? false;
  const lendo = r ? estiloLendo(r) && !leituraEspera(r, agora) : false;

  let corpo: ReactNode;
  if (carga.tipo === 'carregando') {
    corpo = (
      <p className="lite-frase" role="status">
        Abrindo a descrição do estilo…
      </p>
    );
  } else if (carga.tipo === 'erro' || !r) {
    corpo = (
      <Estado
        icone="alert-circle"
        titulo="Não deu para abrir a descrição do estilo"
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
        {`${carga.tipo === 'erro' ? carga.texto : 'Tente de novo em instantes.'} O resto do raio-x continua valendo.`}
      </Estado>
    );
  } else if (!r.enabled) {
    corpo = (
      <>
        <p className="lite-frase">
          Com a IA ligada, o Liame manda as miniaturas de até 30 posts (os 5 melhores, os 5 piores e um post de cada modelo que se repete) e os números do raio-x escritos. Ela descreve a
          luz, o enquadramento, os temas, o tom das legendas e o jeito da marca, e a descrição entra na identidade proposta. <b>Ela não dá número:</b> os números são os do código.
        </p>
        <p className="rx-nota">
          <Icone nome="wallet" pequeno />
          <span>
            {preco ? (
              <>
                <b>{preco.curto}</b> ({preco.explica}). Uma leitura ao ligar e outra a cada 30 dias.
              </>
            ) : (
              'O preço da leitura ainda não está na tabela do Liame.'
            )}
          </span>
        </p>
        {podeEditar ? (
          <div className="rx-acoes">
            <button className="btn" type="button" aria-haspopup="dialog" aria-expanded={dialogo > 0} onClick={() => setDialogo((n) => n + 1)}>
              <Icone nome="sparkles" pequeno />
              Ligar a descrição com IA
            </button>
          </div>
        ) : (
          <p className="rx-nota">
            <Icone nome="lock" pequeno />
            <span>Só o Dono e o Administrador ligam a descrição com IA.</span>
          </p>
        )}
      </>
    );
  } else {
    const espera = r.situation === 'na_fila' && leituraEspera(r, agora) && r.next_at ? `A leitura sai ${proximaLeitura(r.next_at, agora)}: ligar de novo e “Ler de novo” valem uma vez por semana.` : null;
    const libera = quandoLibera(r, agora);
    const podeLer = r.situation === 'pronta' || r.situation === 'falhou';
    corpo = (
      <>
        {lendo && (
          <div className="rx-lendo" aria-busy="true">
            <div className="rx-lendo-cab">
              <span className="girando" aria-hidden="true" />
              <h3 tabIndex={-1} id={`${ID}-lendo`}>
                {r.description ? 'Lendo as miniaturas de novo…' : 'Lendo as miniaturas…'}
              </h3>
            </div>
            <p className="lite-frase">Leva alguns minutos. A IA recebe as miniaturas e os números do raio-x escritos; ela descreve, não calcula.{r.description ? ' A descrição de agora fica até a nova chegar.' : ''}</p>
          </div>
        )}
        {espera && (
          <p className="rx-nota">
            <Icone nome="clock" pequeno />
            <span>{espera}</span>
          </p>
        )}
        {r.situation === 'nao_liberada' && (
          <p className="rx-nota">
            <Icone nome="lock" pequeno />
            <span>
              <b>Ainda não liberada.</b> {fraseDaEspera(r, agora)}
            </span>
          </p>
        )}
        {r.situation === 'esperando' && (
          <p className="rx-nota">
            <Icone nome="clock" pequeno />
            <span>{fraseDaEspera(r, agora)}</span>
          </p>
        )}
        {r.situation === 'falhou' && (
          <p className="rx-nota">
            <Icone nome="alert" pequeno />
            <span>{fraseDaFalha(r, agora)}</span>
          </p>
        )}
        {r.description ? (
          <Descricao d={r.description} marca={nomeDaMarca} agora={agora} />
        ) : (
          !lendo && !espera && <p className="lite-frase">A descrição aparece aqui quando a leitura terminar e passar na conferência do Liame.</p>
        )}
        {(r.description || r.last_reading) && <p className="rx-fonte">{fonteDaDescricao(r, agora)}</p>}
        {podeEditar ? (
          <div className="rx-acoes">
            {podeLer && (
              <>
                <button className="btn btn--sm" type="button" disabled={Boolean(libera) || ocupado !== null} aria-describedby={libera ? `${ID}-semana` : undefined} aria-busy={ocupado === 'ler'} onClick={() => disparar(acao('ler'))}>
                  <Icone nome="refresh" pequeno />
                  {ocupado === 'ler' ? 'Pedindo…' : 'Ler de novo'}
                </button>
                {libera && (
                  <span className="eixo-nota" id={`${ID}-semana`}>
                    “Ler de novo” vale uma vez por semana: de novo {libera}.
                  </span>
                )}
              </>
            )}
            <button className="btn btn--sm btn--ghost" type="button" disabled={ocupado !== null} aria-busy={ocupado === 'desligar'} onClick={() => disparar(acao('desligar'))}>
              <Icone nome="power" pequeno />
              {ocupado === 'desligar' ? 'Desligando…' : 'Desligar a descrição'}
            </button>
          </div>
        ) : (
          <p className="rx-nota">
            <Icone nome="lock" pequeno />
            <span>Só o Dono e o Administrador ligam, desligam e pedem “Ler de novo”.</span>
          </p>
        )}
      </>
    );
  }

  return (
    <section className="card rx-card" id={ID} aria-labelledby={`${ID}-t`}>
      <div className="rx-card-cab">
        <div>
          <h2 id={`${ID}-t`} ref={titulo} tabIndex={-1}>
            O estilo das fotos, com IA {selo && <span className={`st ${selo.classe}`}>{selo.texto}</span>}
          </h2>
          <p className="card-sub">Opcional. O que o código não vê: o estilo das fotos e o jeito da marca.</p>
        </div>
        {r && !r.enabled && preco && (
          <div className="rx-cab-acoes">
            <span className="st st--espera">{preco.curto}</span>
          </div>
        )}
      </div>
      {corpo}
      {r && dialogo > 0 && (
        <DialogoEstilo
          key={`estilo-${dialogo}`}
          r={r}
          brandId={brandId}
          agora={agora}
          reserva={titulo}
          aoFechar={() => setDialogo(0)}
          aoLigar={(novo) => {
            aoMudar(novo);
            setFocar((n) => n + 1);
            aoAvisar(leituraEspera(novo, agora) && novo.next_at ? `Descrição com IA ligada. A leitura sai ${proximaLeitura(novo.next_at, agora)}.` : 'Descrição com IA ligada. As miniaturas vão ser lidas em seguida.');
          }}
        />
      )}
    </section>
  );
}

/** Os posts que um item cita, pelo endereço no Instagram (a imagem não é guardada). */
function Posts({ posts, agora }: { posts: readonly ContentStylePost[]; agora: Date }) {
  const comLink = postsComLink(posts);
  if (!comLink.length) return null;
  return (
    <span className="rx-estilo-posts">
      {' '}
      (
      {comLink.map((p, i) => (
        <Fragment key={p.id}>
          {i > 0 && ', '}
          <a href={p.permalink} target="_blank" rel="noopener noreferrer">
            {nomeDoPostCitado(p, agora)}
            <span className="sr-only"> (abre o Instagram)</span>
          </a>
        </Fragment>
      ))}
      )
    </span>
  );
}

/** A descrição pronta (P48, estado 10): o estilo das fotos, os temas, o tom das legendas e o jeito da marca, sem números. */
function Descricao({ d, marca, agora }: { d: ContentStyleDescription; marca: string; agora: Date }) {
  return (
    <div className="rx-estilo" role="group" aria-labelledby={`${ID}-desc`}>
      <p className="rx-nota" id={`${ID}-desc`}>
        <Icone nome="sparkles" pequeno />
        <span>
          <b>O estilo da {marca}</b>, escrito pela IA a partir de {d.miniatures === 1 ? '1 miniatura' : `${d.miniatures} miniaturas`}, sem números:
        </span>
      </p>
      <ul className="rx-estilo-lista">
        {d.style.map((s) => (
          <li key={`aspecto-${s.aspect}`}>
            <b>{NOME_DO_ASPECTO[s.aspect] ?? s.aspect}:</b> {s.text}
            <Posts posts={s.media} agora={agora} />
          </li>
        ))}
        <li>
          <b>Temas:</b>
          <ul className="rx-estilo-temas">
            {d.themes.map((t) => (
              <li key={`tema-${t.theme}`}>
                {NOME_DO_TEMA[t.theme] ?? t.theme}, {NOME_DA_FREQUENCIA[t.frequency] ?? t.frequency}: {t.text}
                <Posts posts={t.media} agora={agora} />
              </li>
            ))}
          </ul>
        </li>
        <li>
          <b>Tom das legendas:</b> {d.captions_tone.text}
          <Posts posts={d.captions_tone.media} agora={agora} />
        </li>
        <li>
          <b>O jeito da marca:</b> {d.brand_way.text}
          <Posts posts={d.brand_way.media} agora={agora} />
        </li>
      </ul>
    </div>
  );
}
