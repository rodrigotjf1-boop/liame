import type { BrandPhoto } from '@liame/contracts';
import { Icone } from '@/components/ui/icone';
import { dia } from '@/lib/formato';
import { linhaDoUso, mostraPequena, rotuloDaBiblioteca, type SeloDaFoto, selosDaFoto } from './biblioteca-textos';
import { deitado, duracaoCurta, ehVideo, nomeDoProduto, rotuloDoCartao, rotuloDoVideo } from './textos';

// Uma foto na grade (P20): a foto em quadrado (o recorte é só da vista; a foto guardada é inteira), o produto, a
// orientação, o dia e, quando for o caso, o aviso de que é pequena para o Instagram. Abre a gaveta da foto.
// O vídeo (A6 · Z10, parte 2; P37): a capa (um quadro do vídeo; antes dela, o primeiro quadro do próprio arquivo), o
// botão de tocar e a duração no canto, o selo "Vídeo", em pé ou deitado e, deitado, o aviso para o Reels.

type Props = {
  foto: BrandPhoto;
  agora: Date;
  aberta: boolean;
  aoAbrir: (botao: HTMLButtonElement) => void;
  /** O endereço assinado venceu (a imagem não carregou): a tela pede a lista de novo. */
  aoFalhar: () => void;
  /** Hoje, no fuso da loja (com a biblioteca por código ligada, PC3, parte 1): a linha do uso conta o descanso. */
  hoje?: string | null;
};

const CLASSE_DO_SELO: Record<SeloDaFoto['tipo'], string> = { aviso: 'st ft-st--aviso', ok: 'st st--concluido', info: 'st st--espera' };

/** Os selos e a linha do uso da biblioteca por código (P48, estado 15): só com a análise e o uso na foto. */
function DaBiblioteca({ foto, hoje, agora }: { foto: BrandPhoto; hoje: string; agora: Date }) {
  const selos = selosDaFoto(foto);
  const uso = linhaDoUso(foto, hoje, agora);
  return (
    <>
      {selos.length > 0 && (
        <span className="ft-selo-linha">
          {selos.map((s) => (
            <span key={s.texto} className={CLASSE_DO_SELO[s.tipo]}>
              <Icone nome={s.icone} pequeno />
              {s.texto}
            </span>
          ))}
        </span>
      )}
      {uso && <span className="ft-uso">{uso}</span>}
    </>
  );
}

function MidiaDoVideo({ foto, aoFalhar }: { foto: BrandPhoto; aoFalhar: () => void }) {
  return (
    <span className="ft-img ft-midia">
      {foto.video?.has_cover ? (
        <img src={foto.thumbnail_url} alt="" decoding="async" loading="lazy" referrerPolicy="no-referrer" onError={aoFalhar} />
      ) : (
        // Antes da capa: o primeiro quadro do próprio vídeo (o `#t` pede ao navegador o quadro, sem tocar).
        <video src={`${foto.url}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" onError={aoFalhar} />
      )}
      <span className="ft-play" aria-hidden="true">
        <Icone nome="play" />
      </span>
      {foto.video && (
        <span className="ft-dur" aria-hidden="true">
          {duracaoCurta(foto.video.duration_ms)}
        </span>
      )}
    </span>
  );
}

export function CartaoFoto({ foto, agora, aberta, aoAbrir, aoFalhar, hoje = null }: Props) {
  const video = ehVideo(foto);
  const ehDeitado = video && deitado(foto);
  const pequena = mostraPequena(foto);
  const rotulo = video ? rotuloDoVideo(foto, agora) : rotuloDoCartao({ ...foto, narrow_for_instagram: pequena }, agora);
  return (
    <li>
      <button
        className="ft-card"
        type="button"
        data-ft-foto={foto.id}
        data-ft-video={video ? 'sim' : undefined}
        aria-haspopup="dialog"
        aria-expanded={aberta}
        aria-label={`${rotulo}${hoje ? rotuloDaBiblioteca(foto, hoje, agora) : ''}`}
        onClick={(e) => aoAbrir(e.currentTarget)}
      >
        {video ? (
          <MidiaDoVideo foto={foto} aoFalhar={aoFalhar} />
        ) : (
          <span className="ft-img">
            <img src={foto.thumbnail_url} alt="" decoding="async" loading="lazy" referrerPolicy="no-referrer" onError={aoFalhar} />
          </span>
        )}
        <span className="ft-leg">
          <b>{nomeDoProduto(foto.product)}</b>
          {video ? (
            <>
              <span className="ft-selo-linha">
                <span className="st st--info">
                  <Icone nome="video" pequeno />
                  Vídeo
                </span>
                {/* O vídeo montado pelo Liame (A6 · Z15, parte 4; P43). */}
                {foto.montage_id && <span className="st st--espera">Montado pelo Liame</span>}
              </span>
              <span>
                {ehDeitado ? 'deitado' : 'em pé'} · {dia(foto.uploaded_at, agora)}
              </span>
              {ehDeitado && (
                <span className="ft-av">
                  <Icone nome="alert" pequeno />
                  deitado para o Reels
                </span>
              )}
              {hoje && <DaBiblioteca foto={foto} hoje={hoje} agora={agora} />}
            </>
          ) : (
            <>
              {foto.edited && (
                <span className="ft-selo-linha">
                  <span className="st st--espera">Editada com IA</span>
                </span>
              )}
              <span>
                {foto.orientation} · {dia(foto.uploaded_at, agora)}
              </span>
              {/* A foto marcada "está boa" (PC3, parte 1) fica sem o aviso: a correção da pessoa vence. */}
              {pequena && (
                <span className="ft-av">
                  <Icone nome="alert" pequeno />
                  pequena para o Instagram
                </span>
              )}
              {hoje && <DaBiblioteca foto={foto} hoje={hoje} agora={agora} />}
            </>
          )}
        </span>
      </button>
    </li>
  );
}
