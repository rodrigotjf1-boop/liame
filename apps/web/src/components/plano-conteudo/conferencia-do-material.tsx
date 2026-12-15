'use client';

import type { ContentPlanMaterialCheck } from '@liame/contracts';
import { Icone } from '@/components/ui/icone';
import { mensagemDe, type Problema } from '@/lib/api';
import {
  fraseDoMaterial,
  LEGENDA_DAS_PARTES,
  linhaDoInstagram,
  marcaSemMaterial,
  mixAjustadoEmPalavras,
  motivoDaFalta,
  nomeDoFormato,
  partesDoFormato,
  ROTULO_DA_SAIDA,
  SAIDAS_DO_MATERIAL,
  type SaidaDoMaterial,
  saidaRecomendada,
  textoDaRecomendada,
  textoDaSaida,
} from './material-textos';

// A conferência do material no pedido do plano (mockups/prototipo-plano-cria-com-ia.html, P51 aprovado em 04/12/2026;
// PC12, parte 2; §18.3; D-PC-70): a linha "O material dá para…", a divisão por formato com a barra e o motivo do que falta,
// os posts do Instagram que ainda podem vir para Fotos, à parte, e "Como seguir" com as três saídas. A leitura e a escolha
// ficam com a gaveta "Planejar conteúdo" (quem chama); o erro desta leitura não impede pedir o plano.

export type CargaDaConferencia = { tipo: 'parado' } | { tipo: 'lendo' } | { tipo: 'ok'; c: ContentPlanMaterialCheck } | { tipo: 'erro'; problema: Problema };

type Props = {
  /** O prefixo dos ids (o `useId` da gaveta). */
  ids: string;
  carga: CargaDaConferencia;
  saida: SaidaDoMaterial;
  enviando: boolean;
  aoEscolher: (s: SaidaDoMaterial) => void;
  aoTentar: () => void;
  /** "A IA cria N: …" pela forma escolhida (PC20, parte 3; `fraseDaCriacao`), depois da frase do material; nula sem criar. */
  criacao?: string | null;
};

export function ConferenciaDoMaterial({ ids, carga, saida, enviando, aoEscolher, aoTentar, criacao = null }: Props) {
  let corpo;
  if (carga.tipo === 'parado') {
    corpo = <p className="campo-dica">Escolha o período e o mix acima: a conferência do material aparece aqui.</p>;
  } else if (carga.tipo === 'lendo') {
    corpo = (
      <p className="lite-frase" role="status">
        O Liame está conferindo o material, por código, sem IA e sem custo…
      </p>
    );
  } else if (carga.tipo === 'erro') {
    corpo = (
      <>
        <p className="p47-nota" role="status">
          <Icone nome="alert-circle" pequeno />
          <span>
            Não deu para conferir o material agora. {mensagemDe(carga.problema)} O plano pode ser pedido assim mesmo: os itens sem material ficam esperando a foto ou o vídeo.
          </span>
        </p>
        <div>
          <button className="btn btn--sm" type="button" onClick={aoTentar} disabled={enviando}>
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        </div>
      </>
    );
  } else {
    const c = carga.c;
    const formatos = c.formats.filter((f) => f.requested > 0);
    const instagram = linhaDoInstagram(c.instagram);
    const recomendada = saidaRecomendada(c);
    const dica = textoDaRecomendada(c);
    corpo = (
      <>
        <p className="p51-conf-frase" aria-live="polite">
          {fraseDoMaterial(c)}
          {criacao && ` ${criacao}`}
        </p>
        {marcaSemMaterial(c) && (
          <p className="p47-nota">
            <Icone nome="camera" pequeno />
            <span>A marca ainda não tem fotos nem vídeos em Fotos que sirvam a este período. Mande o material, ou monte e peça: os itens ficam esperando a foto ou o vídeo.</span>
          </p>
        )}
        {formatos.length > 0 && (
          <>
            <ul className="p51-chave-or" aria-label="Como ler as barras">
              {LEGENDA_DAS_PARTES.map((l) => (
                <li key={l.tipo}>
                  <i className={`p51-b--${l.tipo}`} aria-hidden="true" />
                  {l.rotulo}
                </li>
              ))}
            </ul>
            <ul className="p51-fmts" aria-label="A divisão por formato">
              {formatos.map((f) => {
                const partes = partesDoFormato(f);
                const texto = partes.map((p) => p.rotulo).join(' · ');
                const motivo = f.missing ? motivoDaFalta(f.reason) : null;
                return (
                  <li key={f.format} className="p51-fmt">
                    <span className="p51-fmt-nome">
                      <b>{nomeDoFormato(f.format)}</b>
                      <span>
                        {f.requested} {f.requested === 1 ? 'peça' : 'peças'}
                      </span>
                    </span>
                    <span className="p51-barra" role="img" aria-label={`${nomeDoFormato(f.format)}: ${texto}`}>
                      {partes.map((p) => (
                        <i key={`${f.format}-${p.tipo}`} className={`p51-b--${p.tipo}`} style={{ width: `${(p.n / f.requested) * 100}%` }} />
                      ))}
                    </span>
                    <span className="p51-fmt-txt">
                      {texto}
                      {motivo ? `. ${motivo}` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {instagram && (
          <p className="p47-nota">
            <Icone nome="instagram" pequeno />
            <span>{instagram}</span>
          </p>
        )}
        {c.totals.missing > 0 && (
          <fieldset className="p47-g-bloco" data-campo="saida" tabIndex={-1}>
            <legend>Como seguir</legend>
            {dica && <p className="campo-dica">{dica}</p>}
            <div className="p47-opcoes">
              {SAIDAS_DO_MATERIAL.map((s) => (
                <label key={s} className="p47-opcao" htmlFor={`${ids}-saida-${s}`}>
                  <input type="radio" name={`${ids}-saida`} id={`${ids}-saida-${s}`} value={s} checked={saida === s} onChange={() => aoEscolher(s)} disabled={enviando} />
                  <span className="p47-opcao-txt">
                    <b>
                      {ROTULO_DA_SAIDA[s]}
                      {recomendada === s && (
                        <>
                          {' '}
                          <span className="p51-rec">Recomendada</span>
                        </>
                      )}
                    </b>
                    <span>{textoDaSaida(s, c)}</span>
                  </span>
                </label>
              ))}
            </div>
            {saida === 'montar_com_o_que_tem' && (
              <p className="p47-porque" aria-live="polite">
                <Icone nome="swap" pequeno />
                <span>
                  <b>Com o que tem, o plano fica com:</b> {mixAjustadoEmPalavras(c)}. Ao pedir, o servidor ajusta de novo pelo material de então.
                </span>
              </p>
            )}
          </fieldset>
        )}
      </>
    );
  }
  return (
    <fieldset className="p47-g-bloco" data-campo="material" tabIndex={-1}>
      <legend>A conferência do material</legend>
      <p className="campo-dica">Antes do calendário, o código conta o que a marca tem, sem IA e sem custo: as fotos e os vídeos de Fotos e os trechos deles.</p>
      {corpo}
    </fieldset>
  );
}
