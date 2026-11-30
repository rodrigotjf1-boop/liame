'use client';

import type { BrandPhoto } from '@liame/contracts';
import { type RefObject, useEffect, useId, useState } from 'react';
import { SeloDoResultadoNaTela } from '@/components/plano-conteudo/resultado-do-item';
import { seloPeloVeredito } from '@/components/plano-conteudo/resultado-textos';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe, type Problema, type Resultado } from '@/lib/api';
import { quandoComHora } from '@/lib/formato';
import { useDetalhes } from '@/lib/modo';
import { disparar } from '@/lib/disparar';
import {
  avisoDeixaDeLado,
  foiMalNoPlano,
  ondeSaiu,
  PLANO_NAO_ESCOLHE,
  situacaoDaAnalise,
  textoDaLuz,
  textoDaNitidez,
  textoDoAviso,
  textoDoDescanso,
  textoDoTamanho,
  textoDoVeredito,
  vereditoDaOrigem,
} from './biblioteca-textos';

// A biblioteca por código na gaveta da foto (P48, estado 20; PC3, parte 1; D-PC-36 e D-PC-37): os avisos (a quase igual,
// com "Ver a outra" e "Não é igual"; a escura, a tremida e a pequena, com "A foto está boa"), a qualidade (a luz, a nitidez
// e o tamanho, com os números no Pro), onde e quando ela saiu (o selo da medida do plano, "foi bem / foi mal") e até quando
// descansa pela regra dos 21 dias, junto com a quase igual. As correções são de quem muda Fotos; quem só vê, vê tudo.
// A escolha do plano (PC3, parte 2; D-PC-37, segunda metade): na foto que o plano deixa de lado (`usage.left_out`, o servidor
// decide), "O plano não escolhe esta foto sozinho; você pode escolher." nos avisos (o aviso da qualidade em aberto, com a
// análise feita) e em "Foi mal".

type Props = {
  /** Os avisos (logo depois da foto, como no P48) ou a qualidade e o uso (no fim da gaveta). */
  parte: 'avisos' | 'uso';
  foto: BrandPhoto;
  hoje: string;
  agora: Date;
  /** Para onde o foco vai depois de uma correção (o botão some com o aviso; V82): o título da gaveta. */
  focoDepois: RefObject<HTMLElement | null>;
  /** O nome da outra foto (o produto e o que aparece nela), para dizer qual é. */
  nomeDa: (id: string) => string;
  podeCorrigir: boolean;
  /** A gaveta está salvando: as correções esperam. */
  ocupada: boolean;
  aoVerOutra: (id: string) => void;
  /** A correção valeu: a foto como o servidor devolveu, o aviso e se as outras fotos também mudaram (a quase igual). */
  aoCorrigido: (foto: BrandPhoto, aviso: string, outrasMudaram: boolean) => void;
  /** A foto saiu ou a função foi desligada: a tela lê a lista de novo. */
  aoMudarLa: (problema: Problema) => void;
};

const AVISOS_DA_QUALIDADE = ['escura', 'tremida', 'pequena'] as const;

export function BibliotecaDaFoto({ parte, foto, hoje, agora, focoDepois, nomeDa, podeCorrigir, ocupada, aoVerOutra, aoCorrigido, aoMudarLa }: Props) {
  const ids = useId();
  const { mostraPro } = useDetalhes();
  const [fazendo, setFazendo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [focar, setFocar] = useState(0);
  const q = foto.quality;
  const u = foto.usage;

  // O botão da correção some com o aviso: o foco vai para o título da gaveta (V82), depois do desenho.
  useEffect(() => {
    if (focar) focoDepois.current?.focus();
  }, [focar, focoDepois]);

  if (!q || !u) return null;
  const avisos = AVISOS_DA_QUALIDADE.filter((a) => q.warnings.includes(a));
  const situacao = situacaoDaAnalise(foto);
  const descanso = textoDoDescanso(foto, hoje, nomeDa);
  const veredito = textoDoVeredito(u.verdict, vereditoDaOrigem(foto));
  const semMedida = u.items.some((x) => x.post_id && !x.result);
  const travado = ocupada || fazendo !== null;

  async function corrigir(chave: string, pedir: () => Promise<Resultado<BrandPhoto>>, aviso: string, outrasMudaram: boolean) {
    setErro(null);
    setFazendo(chave);
    const r = await pedir();
    setFazendo(null);
    if (r.ok) {
      setFocar((n) => n + 1);
      return aoCorrigido(r.data, aviso, outrasMudaram);
    }
    if (r.problema.code === 'funcao-desligada' || r.problema.code === 'foto-nao-encontrada') return aoMudarLa(r.problema);
    // O par que já não existe (a outra foto saiu): a lista é lida de novo.
    if (r.problema.code === 'par-nao-encontrado' || r.problema.code === 'sem-aviso') {
      setErro('Este aviso mudou enquanto a gaveta estava aberta. A lista foi lida de novo.');
      return aoCorrigido(foto, '', true);
    }
    setErro(mensagemDe(r.problema));
  }

  const naoEIgual = (outra: string) =>
    disparar(
      corrigir(
        `igual-${outra}`,
        () => chamar(() => api.POST('/v1/brand-photos/{id}/not-similar', { params: { path: { id: foto.id } }, body: { other_id: outra } })),
        `Pronto: "${nomeDa(outra)}" não é mais tratada como quase igual a esta, e as duas não descansam mais juntas.`,
        true,
      ),
    );
  const estaBoa = () =>
    disparar(
      corrigir(
        'boa',
        () => chamar(() => api.POST('/v1/brand-photos/{id}/looks-good', { params: { path: { id: foto.id } } })),
        'Pronto: os avisos de luz, nitidez e tamanho desta foto saíram.',
        false,
      ),
    );

  if (parte === 'uso') {
    return (
      <section className="ft-bib" aria-labelledby={`${ids}-q`}>
        <h3 className="rotulo-marca" id={`${ids}-q`}>
          Qualidade
        </h3>
        <dl className="ft-fatos">
          <div>
            <dt>Luz</dt>
            <dd>{textoDaLuz(foto, mostraPro)}</dd>
          </div>
          <div>
            <dt>Nitidez</dt>
            <dd>{textoDaNitidez(foto, mostraPro)}</dd>
          </div>
          <div>
            <dt>Tamanho</dt>
            <dd>{textoDoTamanho(foto)}</dd>
          </div>
        </dl>
        <h3 className="rotulo-marca" id={`${ids}-uso`}>
          Onde já saiu
        </h3>
        {u.items.length ? (
          <ul className="ft-bib-usos" aria-labelledby={`${ids}-uso`}>
            {u.items.map((x) => {
              const selo = x.result ? seloPeloVeredito(x.result, x.result_reason) : null;
              return (
                <li key={x.post_id ?? x.montage_id ?? x.at}>
                  <span>
                    <b>{ondeSaiu(x)}</b>
                    <small>
                      {x.status === 'agendado' ? 'Agendado para ' : ''}
                      {quandoComHora(x.at, agora)}
                      {selo?.motivo ? ` · ${selo.motivo}` : ''}
                    </small>
                  </span>
                  {selo && <SeloDoResultadoNaTela selo={selo} />}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="campo-dica">Nunca usada em post nem em Story.</p>
        )}
        {u.total > u.items.length && <p className="campo-dica">E mais {u.total - u.items.length === 1 ? '1 vez, mais antiga' : `${u.total - u.items.length} vezes, mais antigas`}.</p>}
        {semMedida && <p className="campo-dica">Só os posts do plano de conteúdo são medidos: os outros ficam sem número.</p>}
        {veredito && (
          <p className="ft-nota" data-ft-plano-de-lado={foiMalNoPlano(foto) ? 'foi_mal' : undefined}>
            <Icone nome={u.verdict === 'bem' ? 'trend-up' : 'trend-down'} pequeno />
            <span>
              {veredito}
              {foiMalNoPlano(foto) ? ` ${PLANO_NAO_ESCOLHE}` : ''}
            </span>
          </p>
        )}
        {descanso && (
          <p className="ft-nota">
            <Icone nome="clock" pequeno />
            <span>{descanso}</span>
          </p>
        )}
      </section>
    );
  }

  // Os avisos: sem nada a dizer, a parte não aparece.
  if (!erro && !situacao && !q.similar.length && !avisos.length && !q.marked_ok) return null;
  return (
    <div className="ft-bib">
      {erro && (
        <p className="dialogo-erro" role="alert">
          <Icone nome="alert" pequeno />
          <span>{erro}</span>
        </p>
      )}
      {situacao && (
        <p className="ft-nota">
          <Icone nome="clock" pequeno />
          <span>{situacao}</span>
        </p>
      )}
      {q.similar.map((s) => (
        <div className="ft-bib-faixa" key={`igual-${s.id}`}>
          <p>
            <Icone nome="copy" pequeno />
            <span>
              <b>Quase igual a &quot;{nomeDa(s.id)}&quot;</b>
              {`As duas descansam juntas pela regra dos 21 dias${u.rests_until && u.rests_until > hoje ? '' : ': quando uma sair num post, a outra espera'}.`}
              {mostraPro && ` Distância de ${s.phash_distance} de 64 na impressão digital da imagem.`}
            </span>
          </p>
          <div className="ft-bib-acoes">
            <button className="btn btn--sm" type="button" onClick={() => aoVerOutra(s.id)} disabled={travado}>
              <Icone nome="eye" pequeno />
              Ver a outra
            </button>
            {podeCorrigir && (
              <button className="btn btn--sm" type="button" onClick={() => naoEIgual(s.id)} disabled={travado}>
                {fazendo === `igual-${s.id}` ? 'Marcando…' : 'Não é igual'}
              </button>
            )}
          </div>
        </div>
      ))}
      {avisos.length > 0 && (
        <div className="ft-bib-faixa">
          {avisos.map((a) => {
            const t = textoDoAviso(a, foto);
            return (
              <p key={a}>
                <Icone nome="alert" pequeno />
                <span>
                  <b>{t.titulo}</b>
                  {t.texto}
                </span>
              </p>
            );
          })}
          {/* A escolha automática do plano (PC3, parte 2; D-PC-37): o servidor diz se o aviso deixa a foto de lado. */}
          {avisoDeixaDeLado(foto) && (
            <p className="ft-bib-plano" data-ft-plano-de-lado="aviso">
              <Icone nome="info" pequeno />
              <span>{PLANO_NAO_ESCOLHE}</span>
            </p>
          )}
          {podeCorrigir && (
            <div className="ft-bib-acoes">
              <button className="btn btn--sm" type="button" onClick={estaBoa} disabled={travado} aria-describedby={`${ids}-boa`}>
                {fazendo === 'boa' ? 'Marcando…' : 'A foto está boa'}
              </button>
              <span className="campo-dica" id={`${ids}-boa`}>
                Tira os avisos de luz, nitidez e tamanho desta foto; eles não voltam sozinhos.
                {avisoDeixaDeLado(foto) && !foiMalNoPlano(foto) ? ' O plano volta a poder escolhê-la.' : ''}
              </span>
            </div>
          )}
        </div>
      )}
      {q.marked_ok && (
        <p className="ft-nota">
          <Icone nome="check-circle" pequeno />
          <span>
            Marcada como boa{q.marked_ok.by ? ` por ${q.marked_ok.by}` : ''} {quandoComHora(q.marked_ok.at, agora)}: os avisos de luz, nitidez e tamanho não aparecem.
          </span>
        </p>
      )}
    </div>
  );
}
