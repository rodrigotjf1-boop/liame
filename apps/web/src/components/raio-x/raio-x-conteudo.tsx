'use client';

import type { ContentInstagramXrayResponse, ContentStyleResponse, VisualIdentityResponse } from '@liame/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Estado } from '@/components/ui/estado';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { EstiloComIa } from './estilo-com-ia';
import type { CargaDoEstilo } from './estilo-textos';
import { type CargaDaIdentidade, IdentidadeVisual } from './identidade-visual';
import { type CargaDasImagens, ImagensDoRaioX } from './imagens-do-raio-x';
import { NumerosDaConta } from './numeros-da-conta';
import { type CargaDosProdutos, ProdutosParaOConteudo } from './produtos-para-o-conteudo';
import { proximaLeitura, quandoFoiLido } from './textos';

// O corpo da página Minha marca › Raio-x do Instagram (P48; PC1, parte 3, e PC2, partes 3 e 4), já com as respostas: a
// situação da função e da conta (desligada, sem Instagram, duas contas), as faixas da leitura (falhou, sem a permissão de
// ler a lista, sem a dos números), "Os números da conta", "As imagens", o estilo das fotos com IA (PC2, parte 4) e a
// identidade visual (PC2) e, no fim, "Os produtos para o conteúdo" (D-PC-35). Quem não conecta contas vê tudo, sem os
// botões que levam a Contas conectadas; quem não muda Minha marca vê a identidade e o estilo sem os botões.

/** As imagens, o estilo com IA e a identidade visual (PC2, partes 3 e 4): as leituras e os retornos que a tela dá a elas. */
export type ParteDasImagens = {
  brandId: string;
  imagens: CargaDasImagens;
  identidade: CargaDaIdentidade;
  aoTentarImagens: () => void;
  aoTentarIdentidade: () => void;
  aoMudarIdentidade: (r: VisualIdentityResponse) => void;
  aoRelerIdentidade: () => void;
  aoAvisar: (texto: string, tipo?: 'ok' | 'perigo') => void;
  /** A descrição do estilo com IA (PC2, parte 4), quando a tela a leu, com o nome da marca para a frase. */
  estilo?: { carga: CargaDoEstilo; nomeDaMarca: string; aoMudar: (r: ContentStyleResponse) => void; aoTentarDeNovo: () => void };
};

type Props = {
  r: ContentInstagramXrayResponse;
  produtos: CargaDosProdutos;
  /** Pode conectar e trocar contas (`contas.conectar`): os botões que levam a Contas conectadas. */
  podeConectar: boolean;
  agora: Date;
  aoTentarProdutos: () => void;
  /** As imagens e a identidade visual, quando a tela as leu. */
  parte?: ParteDasImagens;
};

export function RaioXConteudo({ r, produtos, podeConectar, agora, aoTentarProdutos, parte }: Props) {
  const s = r.availability.status;
  if (s === 'desligado_pela_liame') {
    return (
      <div className="card">
        <Estado icone="lock" titulo="O raio-x ainda não está liberado para a sua empresa">
          Quando a distribuição do Liame liberar, esta página mostra o que a marca já publicou no Instagram e o que deu resultado, calculado pelo sistema, sem IA. As outras partes de Minha
          marca continuam valendo.
        </Estado>
      </div>
    );
  }

  const paraContas = (rotulo: string, primario = false) =>
    podeConectar ? (
      <Link className={`btn btn--sm${primario ? ' btn--primary' : ''}`} href="/contas">
        <Icone nome="plug" pequeno />
        {rotulo}
      </Link>
    ) : undefined;

  const faixas: ReactNode[] = [];
  // Quem muda a identidade visual é quem o servidor diz (`can_edit`: o Dono e o Administrador, P48 estado 14).
  const podeMudarIdentidade = parte?.identidade.tipo === 'ok' ? parte.identidade.r.can_edit : true;
  if (!podeConectar || !podeMudarIdentidade) {
    faixas.push(
      <Faixa
        key="so-ve"
        tipo="acao"
        icone={<Icone nome="eye" />}
        titulo="Você vê o raio-x, mas não muda"
        texto={
          !podeConectar && !podeMudarIdentidade
            ? 'Os números são calculados pelo sistema. Conectar ou trocar o Instagram da marca fica com quem conecta as contas da empresa; confirmar a identidade visual, com o Dono e o Administrador.'
            : !podeConectar
              ? 'Os números são calculados pelo sistema. Conectar ou trocar o Instagram da marca fica com quem conecta as contas da empresa, em Contas conectadas.'
              : 'Os números são calculados pelo sistema. Só o Dono e o Administrador confirmam e corrigem a identidade visual.'
        }
      />,
    );
  }
  const leitura = s === 'disponivel' ? r.reading : null;
  if (leitura?.situation === 'falhou') {
    faixas.push(
      <Faixa
        key="falhou"
        tipo="perigo"
        icone={<Icone nome="alert-circle" />}
        titulo="Não deu para ler o Instagram agora"
        texto={`O Liame tenta de novo sozinho ${leitura.next_at ? proximaLeitura(leitura.next_at, agora) : 'em até 1 hora'}. O resto do Liame continua.`}
      />,
    );
  }
  if (leitura?.situation === 'sem_permissao') {
    faixas.push(
      <Faixa
        key="sem-permissao"
        tipo="atencao"
        icone={<Icone nome="alert" />}
        titulo="A autorização da Meta não deixa ler o Instagram"
        texto={`Conecte a Meta de novo em Contas conectadas, com a permissão de ler o Instagram.${leitura.read_at ? ` Os números abaixo são os da leitura de ${quandoFoiLido(leitura.read_at, agora).replace(/^em /, '')}.` : ''}`}
        acao={paraContas('Conectar de novo')}
      />,
    );
  }
  if (leitura && !leitura.metrics_permission && leitura.situation !== 'sem_permissao') {
    faixas.push(
      <Faixa
        key="sem-numeros"
        tipo="atencao"
        icone={<Icone nome="alert" />}
        titulo="A Meta não deixa ler os números dos posts"
        texto="A autorização do Instagram não inclui os números (alcance, envios e salvos). O raio-x mostra o que dá sem eles: os formatos, as horas e as legendas. Conecte a Meta de novo em Contas conectadas, com essa permissão."
        acao={paraContas('Conectar de novo')}
      />,
    );
  }

  let numeros: ReactNode;
  if (s === 'sem_conta' || s === 'duas_contas') {
    numeros = (
      <section className="card rx-card" aria-labelledby="rx-numeros-t">
        <div className="rx-card-cab">
          <div>
            <h2 id="rx-numeros-t" tabIndex={-1}>
              Os números da conta <span className="st st--espera">Sem IA</span>
            </h2>
          </div>
        </div>
        {s === 'sem_conta' ? (
          <Estado icone="instagram" titulo="Conecte o Instagram para ver o raio-x" compacto acao={podeConectar ? <div className="vazio-acoes">{paraContas('Conectar o Instagram', true)}</div> : undefined}>
            O raio-x lê o que a marca já publicou: os formatos, as horas e o que funcionou, calculados pelo sistema, sem IA.
          </Estado>
        ) : (
          <Estado icone="instagram" titulo="Há duas contas do Instagram ligadas a esta marca" compacto acao={podeConectar ? <div className="vazio-acoes">{paraContas('Ir para Contas conectadas')}</div> : undefined}>
            O raio-x lê uma conta só. Deixe uma ligada em Contas conectadas para ver o que a marca já publicou.
          </Estado>
        )}
      </section>
    );
  } else if (s === 'disponivel') {
    numeros = <NumerosDaConta r={r} agora={agora} produtos={produtos.tipo === 'ok' && produtos.r.ranking ? produtos.r.ranking.products : null} />;
  } else {
    // Uma situação nova que o contrato venha a ter: a página diz que não deu, sem inventar o motivo.
    numeros = (
      <div className="card">
        <Estado icone="info" titulo="O raio-x não está disponível agora">
          Tente de novo mais tarde. As outras partes de Minha marca continuam valendo.
        </Estado>
      </div>
    );
  }

  // Sem a conta (ou com duas), as imagens não aparecem (o cartão dos números diz o que fazer), e a identidade só aparece se
  // já houver uma confirmada ou proposta.
  const disponivel = s === 'disponivel';
  const identidadeComAlgo = parte?.identidade.tipo === 'ok' && (parte.identidade.r.confirmed !== null || parte.identidade.r.proposal !== null);
  return (
    <div className="rx">
      {faixas}
      {numeros}
      {parte && disponivel && <ImagensDoRaioX carga={parte.imagens} agora={agora} aoTentarDeNovo={parte.aoTentarImagens} />}
      {parte?.estilo && disponivel && (
        <EstiloComIa
          carga={parte.estilo.carga}
          brandId={parte.brandId}
          nomeDaMarca={parte.estilo.nomeDaMarca}
          agora={agora}
          aoMudar={parte.estilo.aoMudar}
          aoTentarDeNovo={parte.estilo.aoTentarDeNovo}
          aoAvisar={parte.aoAvisar}
        />
      )}
      {parte && (disponivel || identidadeComAlgo) && (
        <IdentidadeVisual
          carga={parte.identidade}
          imagens={parte.imagens.tipo === 'ok' ? parte.imagens.r : null}
          brandId={parte.brandId}
          agora={agora}
          aoMudar={parte.aoMudarIdentidade}
          aoReler={parte.aoRelerIdentidade}
          aoTentarDeNovo={parte.aoTentarIdentidade}
          aoAvisar={parte.aoAvisar}
        />
      )}
      <ProdutosParaOConteudo carga={produtos} postsLidos={r.xray?.coverage.posts || null} podeConectar={podeConectar} agora={agora} aoTentarDeNovo={aoTentarProdutos} />
    </div>
  );
}
