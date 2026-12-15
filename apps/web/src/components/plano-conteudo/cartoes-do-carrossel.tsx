import { DICA_DOS_CARTOES, TITULO_DOS_CARTOES } from './criar-com-ia-textos';

// Os cartões do carrossel criado (PC20, parte 3; §19.3 e D-PC-87; o P51, "Os cartões"), na gaveta do item: o texto de cada
// cartão, na ordem, com a posição ("2/5"), como a Social media escreveu e o código pôs no fundo criado pela IA. Só leitura:
// mudar um cartão é pedir alteração da postagem (PC21). Só aparece na peça pronta com os cartões (`cards` da peça).

type Props = {
  cartoes: readonly string[];
  idTitulo: string;
};

export function CartoesDoCarrossel({ cartoes, idTitulo }: Props) {
  return (
    <section className="p47-g-bloco" aria-labelledby={idTitulo} data-p51-cartoes>
      <h3 id={idTitulo}>{TITULO_DOS_CARTOES}</h3>
      <ol className="p51-cartoes" aria-labelledby={idTitulo}>
        {cartoes.map((texto, i) => (
          <li className="p51-cartao" key={`${i}-${texto}`}>
            <small aria-hidden="true">
              {i + 1}/{cartoes.length}
            </small>
            <span>{texto}</span>
          </li>
        ))}
      </ol>
      <p className="campo-dica">{DICA_DOS_CARTOES}</p>
    </section>
  );
}
