'use client';

import type { ContentInstagramXrayResponse } from '@liame/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Estado } from '@/components/ui/estado';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { NumerosDaConta } from './numeros-da-conta';
import { type CargaDosProdutos, ProdutosParaOConteudo } from './produtos-para-o-conteudo';
import { proximaLeitura, quandoFoiLido } from './textos';

// O corpo da página Minha marca › Raio-x do Instagram (P48; PC1, parte 3), já com as respostas: a situação da função e
// da conta (desligada, sem Instagram, duas contas), as faixas da leitura (falhou, sem a permissão de ler a lista, sem a
// dos números), "Os números da conta" e, no fim, "Os produtos para o conteúdo" (D-PC-35). Quem não conecta contas vê
// tudo, sem os botões que levam a Contas conectadas. Fica de fora a parte das imagens, da IA e da identidade (PC2).

type Props = {
  r: ContentInstagramXrayResponse;
  produtos: CargaDosProdutos;
  /** Pode conectar e trocar contas (`contas.conectar`): os botões que levam a Contas conectadas. */
  podeConectar: boolean;
  agora: Date;
  aoTentarProdutos: () => void;
};

export function RaioXConteudo({ r, produtos, podeConectar, agora, aoTentarProdutos }: Props) {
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
  if (!podeConectar) {
    faixas.push(
      <Faixa
        key="so-ve"
        tipo="acao"
        icone={<Icone nome="eye" />}
        titulo="Você vê o raio-x, mas não muda"
        texto="Os números são calculados pelo sistema. Conectar ou trocar o Instagram da marca fica com quem conecta as contas da empresa, em Contas conectadas."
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

  return (
    <div className="rx">
      {faixas}
      {numeros}
      <ProdutosParaOConteudo carga={produtos} postsLidos={r.xray?.coverage.posts || null} podeConectar={podeConectar} agora={agora} aoTentarDeNovo={aoTentarProdutos} />
    </div>
  );
}
