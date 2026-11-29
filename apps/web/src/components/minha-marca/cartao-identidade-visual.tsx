'use client';

import type { VisualIdentityResponse } from '@liame/contracts';
import Link from 'next/link';
import { type CSSProperties, useEffect, useState } from 'react';
import { quemConfirmou, PAPEIS, PAPEL } from '@/components/raio-x/imagens-textos';
import { Icone } from '@/components/ui/icone';
import { api, chamar } from '@/lib/api';
import { useAgora } from '@/lib/agora';
import { disparar } from '@/lib/disparar';

// A parte "Identidade visual" em Minha marca (P48, a nota do pé sobre Minha marca; plano de conteúdo, PC2, parte 3;
// D-PC-31), junto das outras partes do dossiê: as cores por papel (a confirmada ou a proposta do raio-x), quem confirmou
// e em que versão, e o caminho para o raio-x, onde se confirma e se corrige. A identidade não é uma das nove partes do
// texto dos funcionários de IA (eles não a leem). Só aparece com algo confirmado ou proposto: sem isso (a função desligada,
// as imagens ainda não lidas), Minha marca fica como era, como o cartão do raio-x.

type Props = {
  brandId: string;
  /** A versão de Minha marca na tela: muda quando alguém salva ou volta a uma versão, e a parte é lida de novo. */
  versao: number;
  /** Abre as versões de Minha marca (a identidade é guardada em cada uma). */
  aoVerVersoes?: () => void;
};

export function CartaoIdentidadeVisual({ brandId, versao, aoVerVersoes }: Props) {
  const [dados, setDados] = useState<{ marca: string; versao: number; r: VisualIdentityResponse } | null>(null);
  const agora = useAgora();

  useEffect(() => {
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/brand-dossier/visual-identity', { params: { query: { brand_id: brandId } } })).then((r) => {
        if (vale && r.ok) setDados({ marca: brandId, versao, r: r.data });
      }),
    );
    return () => {
      vale = false;
    };
  }, [brandId, versao]);

  if (!dados || dados.marca !== brandId) return null;
  return <CartaoIdentidadeVisualVista r={dados.r} brandId={brandId} agora={agora} aoVerVersoes={aoVerVersoes} />;
}

/**
 * O que os vídeos montados pelo Liame fazem com a identidade agora, pelo que o servidor diz (`used_by_models`: a
 * identidade confirmada e a função `plano_conteudo` ligada, a mesma regra do serviço de montagem).
 */
export function notaDosVideos(r: Pick<VisualIdentityResponse, 'confirmed' | 'used_by_models'>): string {
  if (r.used_by_models) return 'Os vídeos montados pelo Liame já saem com estas cores.';
  if (r.confirmed) return 'Os vídeos montados pelo Liame saem com as cores de hoje do Liame enquanto o plano de conteúdo estiver desligado para esta empresa.';
  return 'Os vídeos montados pelo Liame seguem com as cores de hoje do Liame até a confirmação.';
}

/** O cartão já com a resposta (também para os testes). */
export function CartaoIdentidadeVisualVista({ r, brandId, agora, aoVerVersoes }: { r: VisualIdentityResponse; brandId: string; agora: Date; aoVerVersoes?: () => void }) {
  const vista = r.confirmed ?? r.proposal?.identity ?? null;
  if (!vista) return null;
  const proposta = r.proposal !== null;
  const caminho = `/marca/raio-x?marca=${brandId}&parte=identidade`;
  return (
    <article className={`card mk-secao rx-mk-identidade${proposta ? ' mk-secao--sugestao' : ''}`} aria-labelledby="mk-t-identidade-visual">
      <div className="mk-secao-cab">
        <span className="mk-ic" aria-hidden="true">
          <Icone nome="palette" />
        </span>
        <h2 id="mk-t-identidade-visual" tabIndex={-1}>
          Identidade visual
        </h2>
        {proposta ? (
          <span className="st st--aguardando">{r.confirmed ? 'Proposta nova do raio-x' : 'Proposta pelo raio-x'}</span>
        ) : (
          <span className="st st--concluido">
            <Icone nome="check" pequeno />
            Confirmada
          </span>
        )}
      </div>
      <div className="mk-resumo">
        <ul className="rx-papeis rx-papeis--curto" aria-label={r.confirmed ? 'As cores confirmadas por papel' : 'As cores propostas por papel'}>
          {PAPEIS.map((p) => (
            <li key={p} className="rx-papel">
              {/* A cor da marca é dado (o quadrado); o código fica fora dele. */}
              <i style={{ '--c': vista.colors[p].hex } as CSSProperties} aria-hidden="true" />
              <span>
                {PAPEL[p].nome}
                <small className="rx-cod">{`${vista.colors[p].name} · ${vista.colors[p].hex}`}</small>
              </span>
            </li>
          ))}
        </ul>
        <p>
          {r.confirmed && r.confirmed_in
            ? `Confirmada por ${quemConfirmou(r.confirmed_in, agora)}, na versão ${r.confirmed_in.version}.${vista.templates.length ? ` ${vista.templates.length === 1 ? '1 modelo' : `${vista.templates.length} modelos`} da marca.` : ''}`
            : 'O raio-x das imagens propôs estas cores. Elas só valem depois que o Dono ou o Administrador confirmam no raio-x.'}
          {r.confirmed && proposta ? ' O raio-x propõe outras cores: confira no raio-x.' : ''}
        </p>
        <p className="explica-nota">{`Os funcionários de IA não leem esta parte. ${notaDosVideos(r)}`}</p>
      </div>
      <div className="mk-secao-acoes">
        <Link className={`btn btn--sm${proposta && r.can_edit ? ' btn--primary' : ''}`} href={caminho}>
          <Icone nome={proposta && r.can_edit ? 'check' : 'chart'} pequeno />
          {proposta && r.can_edit ? 'Conferir no raio-x' : 'Abrir no raio-x'}
        </Link>
        {aoVerVersoes && r.version && (
          <button className="btn btn--sm btn--ghost" type="button" onClick={aoVerVersoes} aria-haspopup="dialog">
            <Icone nome="history" pequeno />
            Versões<span className="sr-only"> de Minha marca, com a identidade visual</span>
          </button>
        )}
      </div>
    </article>
  );
}
