'use client';

import type { ContentPlanItem } from '@liame/contracts';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import type { FotosDaGaveta } from './foto-que-chegou';
import { fraseDaVolta, fraseDoProdutoQueEspera, PRAZO_VENCIDO, prazoDaFoto, prazoPassou, VOLTA_FORA_DO_FORMATO } from './foto-do-celular-textos';
import { FORMATOS_COM_AJUSTE } from './ia-na-midia-textos';
import { fotosQueServem } from './pecas-textos';

// "A foto do produto (opcional)" na gaveta do item (D-PC-88; PC20, parte 2; protótipo P51 v3): o item criado no lugar do
// produto sem foto mostra o que fotografar e o prazo (a véspera do item, às 14h). Com a foto do celular em Fotos, a pessoa a
// escolhe aqui e toca em "Voltar ao produto": a tela chama a volta (`back-to-product`), e o servidor reconfere o item como
// no "Editar". As Fotos só são lidas quando a pessoa abre a escolha. Depois do prazo, a parte só informa.

type Props = {
  item: ContentPlanItem;
  marca: string | null;
  hoje: string;
  /** O nome do produto que o item espera (o do Regem, ou o código quando o nome não veio). */
  nomeDoProduto: string;
  /** O custo da foto ajustada pela IA, na frase dos ajustes (a franquia de agora). */
  custo: string;
  podeDecidir: boolean;
  podeVerFotos: boolean;
  algumIndo: boolean;
  idBase: string;
  /** A volta está indo. */
  voltando: boolean;
  erro: string | null;
  aoVoltar: (fotoId: string) => void;
};

export function FotoDoCelularDoItem({ item, marca, hoje, nomeDoProduto, custo, podeDecidir, podeVerFotos, algumIndo, idBase, voltando, erro, aoVoltar }: Props) {
  const [aberta, setAberta] = useState(false);
  const [fotos, setFotos] = useState<FotosDaGaveta>({ tipo: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [escolha, setEscolha] = useState<string | null>(null);
  const erroRef = useRef<HTMLParagraphElement>(null);
  const espera = item.product_waiting ?? null;

  useEffect(() => {
    if (!aberta || !marca) return;
    let vivo = true;
    disparar(
      (async () => {
        if (!podeVerFotos) return setFotos({ tipo: 'sem-permissao' });
        setFotos({ tipo: 'carregando' });
        const r = await chamar(() => api.GET('/v1/brand-photos', { params: { query: { brand_id: marca } } }));
        if (vivo) setFotos(r.ok ? { tipo: 'ok', fotos: r.data.items, ligadas: r.data.enabled } : { tipo: 'erro', problema: r.problema });
      })(),
    );
    return () => {
      vivo = false;
    };
  }, [aberta, marca, podeVerFotos, tentativa]);

  // A recusa da volta recebe o foco depois do desenho (V86).
  useEffect(() => {
    if (erro && !voltando) erroRef.current?.focus();
  }, [erro, voltando]);

  if (!espera) return null;
  const passou = prazoPassou(espera, hoje);
  // O "Editar" que mudou o formato deixa a vaga do produto no item, mas a volta vale só na foto do feed e no Story: a parte
  // só informa, como depois do prazo — o servidor recusa com `volta-fora-do-formato` (ERR-328).
  const foraDoFormato = !FORMATOS_COM_AJUSTE.includes(item.format);
  const servem = fotos.tipo === 'ok' ? fotosQueServem(fotos.fotos, item.format) : [];
  const escolhida = servem.find((x) => x.id === escolha) ?? null;

  let lista = null;
  if (aberta) {
    if (fotos.tipo === 'carregando') {
      lista = (
        <p className="lite-frase" role="status">
          Abrindo as Fotos…
        </p>
      );
    } else if (fotos.tipo === 'sem-permissao') {
      lista = (
        <p className="dialogo-erro">
          <Icone nome="lock" pequeno />
          <span>Escolher a foto pede ver as Fotos, e o seu nível nesta empresa não mostra. Peça ao dono da conta.</span>
        </p>
      );
    } else if (fotos.tipo === 'erro') {
      lista = (
        <div className="p47-g-bloco">
          <p className="dialogo-erro" role="alert">
            <Icone nome="alert-circle" pequeno />
            <span>As Fotos não abriram agora. {mensagemDe(fotos.problema)}</span>
          </p>
          <div>
            <button className="btn btn--sm" type="button" onClick={() => setTentativa((t) => t + 1)}>
              <Icone nome="refresh" pequeno />
              Tentar de novo
            </button>
          </div>
        </div>
      );
    } else if (!fotos.ligadas) {
      lista = (
        <p className="dialogo-erro">
          <Icone nome="camera" pequeno />
          <span>As Fotos não estão ligadas para esta empresa: a foto do celular precisa estar lá.</span>
        </p>
      );
    } else if (!servem.length) {
      lista = <p className="lite-frase">Nenhuma foto pronta em Fotos serve a este item. Mande a foto do celular em Fotos e volte aqui.</p>;
    } else {
      lista = (
        <div className="campo" role="group" aria-labelledby={`${idBase}-fotos-t`} aria-describedby={`${idBase}-fotos-d`}>
          <span className="rotulo" id={`${idBase}-fotos-t`}>
            As fotos prontas em Fotos
          </span>
          <span className="campo-dica" id={`${idBase}-fotos-d`}>
            Toque na foto do celular de {nomeDoProduto}. A mais nova vem primeiro.
          </span>
          <ul className="po-fotos" aria-label="Fotos da marca">
            {servem.map((x) => (
              <li key={x.id}>
                <button
                  className="po-foto-op"
                  type="button"
                  data-p51-foto-cel-op={x.id}
                  aria-pressed={escolha === x.id}
                  aria-label={`${x.product ?? 'Sem produto'}${x.description ? `: ${x.description}` : ''}`}
                  onClick={() => setEscolha(x.id)}
                  disabled={algumIndo}
                >
                  <img src={x.thumbnail_url} alt="" referrerPolicy="no-referrer" />
                </button>
              </li>
            ))}
          </ul>
          {escolhida && (
            <p className="p47-nota">
              <Icone nome="check" pequeno />
              <span>
                <b>Escolhida:</b> {escolhida.product ?? 'Sem produto'}
                {escolhida.description ? `, ${escolhida.description}` : ''}
              </span>
            </p>
          )}
        </div>
      );
    }
  }

  return (
    <section className="p47-g-bloco" aria-labelledby={`${idBase}-t`} data-p51-foto-cel={item.id}>
      <h3 id={`${idBase}-t`}>A foto do produto (opcional)</h3>
      <p className="campo-dica">{fraseDoProdutoQueEspera(nomeDoProduto, espera)}</p>
      <dl className="p47-item-linhas">
        <div>
          <dt>O que fotografar</dt>
          <dd>{espera.photo_request}</dd>
        </div>
        <div>
          <dt>Prazo</dt>
          <dd>{prazoDaFoto(espera)} (opcional)</dd>
        </div>
      </dl>
      {passou ? (
        <p className="p47-nota" data-p51-foto-cel-prazo>
          <Icone nome="info" pequeno />
          <span>{PRAZO_VENCIDO}</span>
        </p>
      ) : foraDoFormato ? (
        <p className="p47-nota" data-p51-foto-cel-formato>
          <Icone nome="info" pequeno />
          <span>{VOLTA_FORA_DO_FORMATO}</span>
        </p>
      ) : (
        podeDecidir && (
          <>
            <div className="p47-acoes">
              <Link className="btn btn--sm" href="/fotos">
                <Icone nome="camera" pequeno />
                Mandar a foto do celular
              </Link>
              <button className="btn btn--sm" type="button" aria-expanded={aberta} aria-controls={`${idBase}-escolha`} onClick={() => setAberta((a) => !a)} disabled={algumIndo}>
                <Icone nome="image" pequeno />
                Escolher a foto que chegou
              </button>
            </div>
            <div id={`${idBase}-escolha`} hidden={!aberta}>
              {lista}
              {escolhida && (
                <>
                  <p className="p47-ia">
                    <Icone nome="camera" pequeno />
                    <span>{fraseDaVolta(custo)}</span>
                  </p>
                  <div className="p47-acoes">
                    <button
                      className="btn btn--sm btn--primary"
                      type="button"
                      data-p51-voltar-produto={item.id}
                      onClick={() => aoVoltar(escolhida.id)}
                      disabled={algumIndo}
                      aria-busy={voltando || undefined}
                    >
                      <Icone nome="arrow-right" pequeno />
                      {voltando ? 'Voltando ao produto…' : 'Voltar ao produto'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </>
        )
      )}
      {erro && (
        <p className="campo-erro" role="alert" ref={erroRef} tabIndex={-1}>
          {erro}
        </p>
      )}
    </section>
  );
}
