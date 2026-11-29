'use client';

import { Icone } from '@/components/ui/icone';
import { type FotoNoCarrossel, fotoQueFalta, nomeDaFoto, PROPORCAO_NO_CSS, type ProporcaoDoCarrossel, posicaoNoCarrossel, sobraNoCarrossel } from './carrossel-do-post';

// As fotos de um carrossel feito, na ordem (PC7, parte 2): cada uma na proporção do carrossel e no recorte que vai ao
// Instagram (sem o Instagram no post, inteira), com o número do lugar no canto (a contagem do P47) e o nome. A foto
// apagada nas Fotos depois do pedido aparece no lugar dela, dizendo que o carrossel não sai. Na gaveta do post da Agenda
// e no pedido em Aprovações: quem aprova vê o que aprova, foto por foto.

type Props = {
  fotos: FotoNoCarrossel[];
  proporcao: ProporcaoDoCarrossel;
  /** O post vai ao Instagram: as fotos aparecem no recorte de lá; sem ele, inteiras (a Página não recorta). */
  comInstagram: boolean;
  /** O nome da lista para o leitor de tela. */
  rotulo: string;
  aoFalharImagem?: () => void;
};

export function FotosDoCarrossel({ fotos, proporcao, comInstagram, rotulo, aoFalharImagem }: Props) {
  return (
    <ol className={`po-car-lista${comInstagram ? '' : ' po-car-lista--inteiras'}`} aria-label={rotulo}>
      {fotos.map((f) => {
        const sobra = f.foto ? sobraNoCarrossel(f.foto.width, f.foto.height, proporcao) : null;
        return (
          <li key={f.chave} className="po-car-item">
            <span className="po-car-mini-caixa">
              <span className="po-car-mini" style={comInstagram ? { aspectRatio: PROPORCAO_NO_CSS[proporcao] } : undefined}>
                {f.foto ? (
                  <img
                    src={f.foto.thumbnail_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={aoFalharImagem}
                    style={comInstagram ? { objectPosition: posicaoNoCarrossel(sobra, f.recorte) } : undefined}
                  />
                ) : (
                  <Icone nome="image" pequeno />
                )}
                <span className="po-car-n" aria-hidden="true">
                  {f.posicao}
                </span>
              </span>
            </span>
            <span className="po-car-legenda">
              <b>{nomeDaFoto({ posicao: f.posicao, foto: null })}</b>
              <span>{f.foto ? (f.foto.product ?? 'Sem produto') : fotoQueFalta(f)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
