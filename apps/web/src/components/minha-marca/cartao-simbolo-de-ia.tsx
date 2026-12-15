'use client';

import type { BrandAiMarkResponse } from '@liame/contracts';
import { useCallback, useEffect, useId, useState } from 'react';
import { CONTINUA_MARCADA } from '@/components/plano-conteudo/criar-com-ia-textos';
import { AmostraDoSimbolo } from '@/components/plano-conteudo/simbolo-de-ia';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';

// A mídia criada com IA em Minha marca (A7, W15g; D-A7-137; o P54, aprovado pelo dono em 11/12/2026 com o símbolo em forma
// de chip): "Pôr o símbolo de IA na mídia criada do zero", ligado de fábrica, para quem edita a marca (`dossie.editar`).
// Vale para a próxima imagem e o próximo vídeo criados; enquanto a mídia criada espera "Usar esta imagem" (na foto do feed,
// no Story e no Reels), a pessoa tira ou põe sem criar de novo. A que já entrou no post, inclusive a que o plano põe
// sozinho, e o fundo do carrossel ficam com o símbolo de quando nasceram (Termos 6.7; ERR-330). Só aparece com a criação
// com IA ligada na empresa (`offered`). A mudança vale na hora (não espera "Salvar"): é um ajuste só.

type Estado = { tipo: 'lendo' } | { tipo: 'ok'; dados: BrandAiMarkResponse } | { tipo: 'erro'; texto: string };

/** `inicial`: o ajuste já lido (o teste desenha sem a rede); a tela lê de novo ao montar. */
export function CartaoSimboloDeIa({
  brandId,
  aoAvisar,
  inicial = null,
}: {
  brandId: string;
  aoAvisar: (texto: string, tipo?: 'ok' | 'perigo') => void;
  inicial?: BrandAiMarkResponse | null;
}) {
  const ids = useId();
  const [estado, setEstado] = useState<Estado>(inicial ? { tipo: 'ok', dados: inicial } : { tipo: 'lendo' });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const ler = useCallback(async () => {
    const r = await chamar(() => api.GET('/v1/brands/ai-mark', { params: { query: { brand_id: brandId } } }));
    setEstado(r.ok ? { tipo: 'ok', dados: r.data } : { tipo: 'erro', texto: mensagemDe(r.problema) });
  }, [brandId]);

  useEffect(() => {
    setEstado({ tipo: 'lendo' });
    setErro(null);
    disparar(ler());
  }, [ler]);

  async function mudar(enabled: boolean) {
    setErro(null);
    setSalvando(true);
    const r = await chamar(() => api.PUT('/v1/brands/ai-mark', { body: { brand_id: brandId, enabled } }));
    setSalvando(false);
    if (!r.ok) {
      setErro(mensagemDe(r.problema));
      return;
    }
    setEstado({ tipo: 'ok', dados: r.data });
    aoAvisar(enabled ? 'A próxima mídia criada do zero sai com o símbolo de IA.' : 'A próxima mídia criada do zero sai sem o símbolo de IA.', 'ok');
  }

  if (estado.tipo === 'lendo') return null;
  if (estado.tipo === 'erro') {
    return (
      <article className="card mk-simbolo" aria-labelledby={`${ids}-t`}>
        <p className="rotulo-marca">Mídia criada com IA</p>
        <h2 className="mk-geral-tit" id={`${ids}-t`}>
          O símbolo de IA
        </h2>
        <p className="nota" role="alert">
          <Icone nome="alert-circle" pequeno />
          <span>Não foi possível ler o ajuste do símbolo. {estado.texto}</span>
        </p>
        <div>
          <button className="btn btn--sm" type="button" onClick={() => disparar(ler())}>
            Tentar de novo
          </button>
        </div>
      </article>
    );
  }
  const d = estado.dados;
  // Sem a criação com IA ligada na empresa, o ajuste não vale para nada: a tela fica como sempre foi.
  if (!d.offered) return null;

  return (
    <article className="card mk-simbolo" aria-labelledby={`${ids}-t`} aria-busy={salvando || undefined} data-p54-marca>
      <p className="rotulo-marca">Mídia criada com IA</p>
      <h2 className="mk-geral-tit" id={`${ids}-t`}>
        O símbolo de IA
      </h2>
      <p className="lite-frase">A imagem e o vídeo criados do zero, pela chave da empresa ou pelo DMS Graph. A foto real ajustada com IA não leva o símbolo.</p>
      <label className="check" htmlFor={`${ids}-padrao`}>
        <input type="checkbox" id={`${ids}-padrao`} checked={d.enabled} disabled={!d.can_edit || salvando} onChange={(e) => disparar(mudar(e.target.checked))} aria-describedby={`${ids}-dica`} />
        <span>
          <b>Pôr o símbolo de IA na mídia criada do zero</b>
          <span id={`${ids}-dica`}>
            Vale para a próxima imagem e o próximo vídeo criados. Enquanto a mídia criada espera “Usar esta imagem”, dá para tirar ou pôr de volta no item, sem criar de
            novo. A que já entrou no post fica como nasceu.
          </span>
        </span>
      </label>
      {!d.can_edit && <p className="campo-dica">Quem muda é quem edita a marca (o Dono ou o Administrador).</p>}
      {erro && (
        <p className="campo-erro" role="alert">
          {erro}
        </p>
      )}
      <h3 className="p54-sec">O símbolo</h3>
      <AmostraDoSimbolo />
      <p className="campo-dica">
        No canto inferior direito da área segura: no Reels e no Story (9:16), a 6% da direita e acima da legenda e dos botões do Instagram; no feed (1:1), a 4% da direita e
        da base. A altura é de 5,9% da largura (64 px em 1080).
      </p>
      <h3 className="p54-sec">Mesmo sem o símbolo, continua marcado</h3>
      <ul className="p54-lista">
        {CONTINUA_MARCADA.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <p className="campo-dica">No pacote do TikTok vai sempre o original, sem o símbolo: as regras do TikTok não deixam a integração pôr marca d'água.</p>
    </article>
  );
}
