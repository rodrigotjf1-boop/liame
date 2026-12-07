'use client';

import type { BrandPhoto } from '@liame/contracts';
import { Icone } from '@/components/ui/icone';
import type { FotoNoCarrossel, ProporcaoDoCarrossel } from './carrossel-do-post';
import { CarrosselNaPrevia } from './carrossel-na-previa';
import { CANAL_DO_PERFIL, formatoDaPrevia, NOME_DO_CANAL, posicaoDoRecorte } from './textos';

// Como o post sai num canal (P19): o cabeçalho da conta, a foto (no Instagram, o recorte que ele pede, no ponto
// escolhido; na Página, inteira) e o texto. Na gaveta do post e no novo post. O carrossel (PC7, parte 2): no lugar da
// foto, as fotos dele (no Instagram, uma por vez na proporção da primeira, com os pontos; na Página, inteiras). O Perfil
// no Google (A6, Z5; P19): a foto, o texto e, com o link do post, o botão "Pedir online".

type Props = {
  /** O carrossel (PC7, parte 2): as fotos na ordem e a proporção no Instagram; no lugar de `foto`. */
  carrossel?: { fotos: FotoNoCarrossel[]; proporcao: ProporcaoDoCarrossel } | null;
  canal: string;
  /** O nome da conta do canal ("@misterburgers", o nome da Página); nulo quando ela foi desligada da marca. */
  conta: string | null;
  texto: string;
  foto: BrandPhoto | null;
  recorte: number | null;
  /** O que dizer no lugar da foto, quando não há foto para mostrar. */
  semFoto?: string;
  aoFalharImagem?: () => void;
  /** O link do post (A6, Z7): no fim do texto da Página, ele aparece destacado, como no P19. */
  link?: string | null;
  /** O Perfil no Google (A6, Z5): o post leva o botão "Pedir online" (com o link do post). */
  botao?: boolean;
};

/** O que vem embaixo do nome da conta, no cabeçalho da prévia. */
const ONDE_NA_REDE: Record<string, string> = { instagram: 'no feed', facebook: 'na Página', google: 'no Perfil da Empresa' };

export function PreviaDoCanal({ canal, conta, texto, foto, recorte, semFoto, aoFalharImagem, link, carrossel = null, botao = false }: Props) {
  const formato = foto ? formatoDaPrevia(canal, foto.width, foto.height) : 'inteira';
  const comLink = canal === 'facebook' && link && texto.endsWith(link);
  const nome = NOME_DO_CANAL[canal] ?? canal;
  const quantas = carrossel?.fotos.length ?? 0;
  // O texto vem antes da foto na Página; no Instagram e no Perfil no Google, depois.
  const textoEmCima = canal !== 'instagram' && canal !== CANAL_DO_PERFIL;
  return (
    <div className="po-previa" role="group" aria-label={carrossel ? `Como sai: ${nome}, carrossel de ${quantas} ${quantas === 1 ? 'foto' : 'fotos'}` : `Como sai: ${nome}`}>
      <div className="po-previa-cab">
        <span className="po-avatar" aria-hidden="true">
          {(conta ?? '?').replace('@', '').slice(0, 2).toUpperCase()}
        </span>
        <span>
          <b>{conta ?? 'Conta desligada da marca'}</b>
          <br />
          <span>{ONDE_NA_REDE[canal] ?? 'na Página'}</span>
        </span>
      </div>
      {textoEmCima &&
        (comLink ? (
          <p className="po-texto">
            {texto.slice(0, texto.length - link.length).trimEnd()}
            {'\n\n'}
            <span className="po-link">{link}</span>
          </p>
        ) : (
          <p className="po-texto">{texto}</p>
        ))}
      {carrossel ? (
        <CarrosselNaPrevia canal={canal} fotos={carrossel.fotos} proporcao={carrossel.proporcao} aoFalharImagem={aoFalharImagem} />
      ) : foto ? (
        <div className={`po-foto po-foto--${formato}`}>
          <img
            src={foto.url}
            alt={foto.description || `Foto do produto: ${foto.product ?? 'sem produto'}`}
            referrerPolicy="no-referrer"
            onError={aoFalharImagem}
            style={formato === 'inteira' ? undefined : { objectPosition: posicaoDoRecorte(formato, recorte) }}
          />
        </div>
      ) : (
        semFoto && (
          <p className="po-nota">
            <Icone nome="image" pequeno />
            <span>{semFoto}</span>
          </p>
        )
      )}
      {canal === 'instagram' && (
        <p className="po-texto">
          <b>{conta ?? ''}</b> {texto}
        </p>
      )}
      {canal === CANAL_DO_PERFIL && <p className="po-texto">{texto}</p>}
      {canal === CANAL_DO_PERFIL && botao && <span className="po-botao-google">Pedir online</span>}
    </div>
  );
}
