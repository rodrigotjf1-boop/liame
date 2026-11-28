'use client';

import type { BrandResponse, ContentInstagramXrayResponse } from '@liame/contracts';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { useAgora } from '@/lib/agora';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { useSessao } from '@/lib/sessao';
import type { CargaDosProdutos } from './produtos-para-o-conteudo';
import { RaioXConteudo } from './raio-x-conteudo';

// Minha marca › Raio-x do Instagram (mockups/prototipo-raio-x-biblioteca.html, P48 aprovado em 28/11/2026; plano de
// conteúdo, PC1, parte 3; D-PC-30): o que a marca já publicou e o que deu resultado, por código, sem IA
// (`GET /v1/content/instagram-xray`), e o ranking dos produtos do Regem (`GET /v1/content/products`). Veem quem vê Minha
// marca (`dossie.ver`); a função `plano_conteudo` é liberada pela Liame por empresa. A página só lê: o Liame lê o
// Instagram uma vez por dia (e de hora em hora na primeira leitura), então ela não fica relendo sozinha.

type Carga = { tipo: 'carregando' } | { tipo: 'ok'; marca: string; r: ContentInstagramXrayResponse } | { tipo: 'erro'; marca: string; problema: Problema };
type CargaProdutos = CargaDosProdutos & { marca?: string };

export function RaioXTela() {
  const { pode } = useSessao();
  const params = useSearchParams();
  const podeVer = pode('dossie.ver');
  const podeConectar = pode('contas.conectar');
  const titulo = useRef<HTMLHeadingElement>(null);
  const [marcas, setMarcas] = useState<BrandResponse[] | null>(null);
  const [erroMarcas, setErroMarcas] = useState<Problema | null>(null);
  const [marca, setMarca] = useState<string | null>(null);
  const [carga, setCarga] = useState<Carga>({ tipo: 'carregando' });
  const [produtos, setProdutos] = useState<CargaProdutos>({ tipo: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [tentativaProdutos, setTentativaProdutos] = useState(0);
  const seq = useRef(0);
  const seqProdutos = useRef(0);
  const agora = useAgora(60_000, carga);
  const marcaPedida = params.get('marca');

  const carregarMarcas = useCallback(async () => {
    setErroMarcas(null);
    const r = await chamar(() => api.GET('/v1/brands'));
    if (!r.ok) return setErroMarcas(r.problema);
    const ativas = r.data.items.filter((b) => !b.archived_at);
    setMarcas(ativas);
    // A marca do link vale cada vez que a pessoa chega por ele (ERR-159; V148); sem link, a que já estava aberta; senão,
    // a primeira (como a Região e a Revisão da semana).
    setMarca((m) => ativas.find((b) => b.id === marcaPedida)?.id ?? (m && ativas.some((b) => b.id === m) ? m : (ativas[0]?.id ?? null)));
  }, [marcaPedida]);
  // O link de outra marca se aplica ainda no desenho, sem mostrar o raio-x da marca de antes enquanto as marcas são lidas.
  const [marcaDoEndereco, setMarcaDoEndereco] = useState(marcaPedida);
  if (marcaPedida !== marcaDoEndereco) {
    setMarcaDoEndereco(marcaPedida);
    if (marcaPedida && marcas?.some((b) => b.id === marcaPedida)) setMarca(marcaPedida);
  }

  useEffect(() => {
    if (podeVer) disparar(carregarMarcas());
  }, [podeVer, carregarMarcas]);

  // O raio-x vale só para a marca de que veio (V64 do Regem; a resposta mais nova).
  useEffect(() => {
    if (!marca) return;
    const id = ++seq.current;
    setCarga({ tipo: 'carregando' });
    disparar(
      chamar(() => api.GET('/v1/content/instagram-xray', { params: { query: { brand_id: marca } } })).then((r) => {
        if (id !== seq.current) return;
        setCarga(r.ok ? { tipo: 'ok', marca, r: r.data } : { tipo: 'erro', marca, problema: r.problema });
      }),
    );
  }, [marca, tentativa]);

  // Os produtos têm a leitura e o erro próprios: o ranking que falha não derruba o raio-x.
  useEffect(() => {
    if (!marca) return;
    const id = ++seqProdutos.current;
    setProdutos({ tipo: 'carregando' });
    disparar(
      chamar(() => api.GET('/v1/content/products', { params: { query: { brand_id: marca } } })).then((r) => {
        if (id !== seqProdutos.current) return;
        setProdutos(r.ok ? { tipo: 'ok', r: r.data, marca } : { tipo: 'erro', texto: mensagemDe(r.problema), marca });
      }),
    );
  }, [marca, tentativaProdutos]);

  const nomeDaMarca = marcas?.find((m) => m.id === marca)?.name ?? 'sua marca';
  const dados = carga.tipo === 'ok' && carga.marca === marca ? carga.r : null;
  const produtosDaMarca: CargaDosProdutos = produtos.marca === marca ? produtos : { tipo: 'carregando' };

  let corpo: ReactNode;
  if (!podeVer) {
    corpo = (
      <div className="card">
        <Estado icone="lock" titulo="Sem acesso a Minha marca">
          Quem vê o raio-x é quem vê Minha marca. Peça ao Dono ou a um Administrador.
        </Estado>
      </div>
    );
  } else if (erroMarcas || (carga.tipo === 'erro' && carga.marca === marca)) {
    const problema = erroMarcas ?? (carga.tipo === 'erro' ? carga.problema : null);
    corpo = (
      <div className="card">
        <Estado
          icone="alert-circle"
          titulo="Não deu para abrir o raio-x"
          perigo
          acao={
            <div className="vazio-acoes">
              <button className="btn" type="button" onClick={() => (erroMarcas ? disparar(carregarMarcas()) : setTentativa((t) => t + 1))}>
                <Icone nome="refresh" />
                Tentar de novo
              </button>
            </div>
          }
        >
          {problema ? mensagemDe(problema) : 'Tente de novo em instantes.'} Nada foi perdido.
        </Estado>
      </div>
    );
  } else if (marcas && !marcas.length) {
    corpo = (
      <div className="card">
        <Estado icone="info" titulo="Nenhuma marca ativa nesta empresa">
          O raio-x é por marca: quando a empresa tiver uma marca ativa, ela aparece aqui.
        </Estado>
      </div>
    );
  } else if (!dados) {
    corpo = (
      <p className="lite-frase" role="status">
        Abrindo o raio-x…
      </p>
    );
  } else {
    corpo = <RaioXConteudo r={dados} produtos={produtosDaMarca} podeConectar={podeConectar} agora={agora} aoTentarProdutos={() => setTentativaProdutos((t) => t + 1)} />;
  }

  return (
    <section aria-labelledby="h-raio-x">
      <Link className="btn btn--sm btn--ghost rx-volta" href="/marca">
        <Icone nome="chevron-left" pequeno />
        Minha marca
      </Link>
      <div className="view-cab anima" style={{ ['--i' as string]: 0 }}>
        <div>
          <h1 id="h-raio-x" ref={titulo} tabIndex={-1}>
            Raio-x do Instagram
          </h1>
          <p>O que a {nomeDaMarca} já publicou e o que deu resultado, calculado pelo sistema, sem IA. É o ponto de partida do plano de conteúdo.</p>
        </div>
        {marcas && marcas.length > 1 && (
          <div className="cab-acoes">
            <label className="res-campo">
              <span>Marca</span>
              <select className="input" value={marca ?? ''} onChange={(e) => setMarca(e.target.value)}>
                {marcas.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>
      {corpo}
    </section>
  );
}
