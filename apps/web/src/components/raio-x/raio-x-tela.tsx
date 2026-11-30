'use client';

import type { BrandResponse, ContentInstagramXrayImagesResponse, ContentInstagramXrayResponse, ContentStyleResponse, VisualIdentityResponse } from '@liame/contracts';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useAvisar } from '@/components/ui/avisos';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { useAgora } from '@/lib/agora';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { useSessao } from '@/lib/sessao';
import { type CargaDoEstilo, estiloLendo } from './estilo-textos';
import type { CargaDaIdentidade } from './identidade-visual';
import type { CargaDasImagens } from './imagens-do-raio-x';
import { leituraAndando } from './imagens-textos';
import type { CargaDosProdutos } from './produtos-para-o-conteudo';
import { RaioXConteudo } from './raio-x-conteudo';

// Minha marca › Raio-x do Instagram (mockups/prototipo-raio-x-biblioteca.html, P48 aprovado em 28/11/2026; plano de
// conteúdo, PC1, parte 3, e PC2, partes 3 e 4; D-PC-30 a D-PC-33): o que a marca já publicou e o que deu resultado, por
// código, sem IA (`GET /v1/content/instagram-xray`), as imagens (`GET /v1/content/instagram-xray/images`), o estilo das
// fotos com IA (`GET /v1/content/instagram-xray/style`), a identidade visual (`GET /v1/brand-dossier/visual-identity`) e o
// ranking dos produtos do Regem (`GET /v1/content/products`), cada leitura com o seu erro. Veem quem vê Minha marca
// (`dossie.ver`); a função `plano_conteudo` é liberada pela Liame por empresa. O Liame lê o Instagram uma vez por dia,
// então os números não são relidos sozinhos; as imagens, sim, enquanto a leitura delas anda no worker (de minuto em
// minuto, até 20 minutos sem mudar), e a identidade quando a leitura termina. O estilo com IA é relido enquanto a leitura
// dele anda (o worker olha a fila a cada minuto; de 20 em 20 segundos, até 10 minutos sem mudar), e a identidade é relida
// quando ele muda (a descrição entra nas observações da proposta; desligar as tira).

type Carga = { tipo: 'carregando' } | { tipo: 'ok'; marca: string; r: ContentInstagramXrayResponse } | { tipo: 'erro'; marca: string; problema: Problema };
type CargaProdutos = CargaDosProdutos & { marca?: string };
type DaMarca<T> = { marca: string; carga: T } | null;

/** A releitura das imagens enquanto a leitura anda: o worker olha a fila a cada minuto e abre a vez a cada 10. */
const INTERVALO_DAS_IMAGENS_MS = 60_000;
const ESPERA_DAS_IMAGENS_MS = 20 * 60_000;
/** O que muda na leitura das imagens (para saber se ela andou). */
const assinaturaDasImagens = (r: ContentInstagramXrayImagesResponse): string => `${r.reading?.situation ?? ''}:${r.reading?.read ?? 0}:${r.reading?.failed ?? 0}`;
/** A releitura do estilo com IA enquanto a leitura anda (o worker olha a fila a cada minuto e lê em segundos). */
const INTERVALO_DO_ESTILO_MS = 20_000;
const ESPERA_DO_ESTILO_MS = 10 * 60_000;
/** O que muda no estilo (para saber se a leitura andou e se a identidade precisa ser relida). */
const assinaturaDoEstilo = (r: ContentStyleResponse): string => `${r.enabled}:${r.situation}:${r.described_at ?? ''}`;

export function RaioXTela() {
  const { pode } = useSessao();
  const avisar = useAvisar();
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
  const [imagens, setImagens] = useState<DaMarca<CargaDasImagens>>(null);
  const [identidade, setIdentidade] = useState<DaMarca<CargaDaIdentidade>>(null);
  const [tentativaImagens, setTentativaImagens] = useState(0);
  const [tentativaIdentidade, setTentativaIdentidade] = useState(0);
  const seqImagens = useRef(0);
  const seqIdentidade = useRef(0);
  const ultimaDasImagens = useRef<{ marca: string; assinatura: string; andando: boolean } | null>(null);
  const imagensMudaramEm = useRef(0);
  const [estilo, setEstilo] = useState<DaMarca<CargaDoEstilo>>(null);
  const [tentativaEstilo, setTentativaEstilo] = useState(0);
  const seqEstilo = useRef(0);
  const ultimoEstilo = useRef<{ marca: string; assinatura: string } | null>(null);
  const estiloMudouEm = useRef(0);
  const agora = useAgora(60_000, carga);
  const marcaPedida = params.get('marca');
  const partePedida = params.get('parte');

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

  // A identidade visual (PC2, parte 3): a leitura que aparece na tela e a de fundo, que só troca quando dá certo.
  const lerIdentidade = useCallback(async (brandId: string, deFundo: boolean) => {
    const id = ++seqIdentidade.current;
    if (!deFundo) setIdentidade({ marca: brandId, carga: { tipo: 'carregando' } });
    const r = await chamar(() => api.GET('/v1/brand-dossier/visual-identity', { params: { query: { brand_id: brandId } } }));
    if (id !== seqIdentidade.current) return;
    if (r.ok) setIdentidade({ marca: brandId, carga: { tipo: 'ok', r: r.data } });
    else if (!deFundo) setIdentidade({ marca: brandId, carga: { tipo: 'erro', texto: mensagemDe(r.problema) } });
  }, []);

  useEffect(() => {
    if (marca) disparar(lerIdentidade(marca, false));
  }, [marca, tentativaIdentidade, lerIdentidade]);

  // As imagens: a leitura da tela e a de fundo (enquanto a leitura anda no worker). Quando ela termina, a identidade é lida
  // de novo: a proposta sai com a leitura pronta.
  const lerImagens = useCallback(
    async (brandId: string, deFundo: boolean) => {
      const id = ++seqImagens.current;
      if (!deFundo) setImagens({ marca: brandId, carga: { tipo: 'carregando' } });
      const r = await chamar(() => api.GET('/v1/content/instagram-xray/images', { params: { query: { brand_id: brandId } } }));
      if (id !== seqImagens.current) return;
      if (!r.ok) {
        // Na releitura de fundo, a falha deixa a tela como estava; a próxima volta tenta de novo.
        if (!deFundo) setImagens({ marca: brandId, carga: { tipo: 'erro', texto: mensagemDe(r.problema) } });
        return;
      }
      const antes = ultimaDasImagens.current?.marca === brandId ? ultimaDasImagens.current : null;
      const assinatura = assinaturaDasImagens(r.data);
      const andando = leituraAndando(r.data);
      if (!antes || antes.assinatura !== assinatura) imagensMudaramEm.current = Date.now();
      ultimaDasImagens.current = { marca: brandId, assinatura, andando };
      setImagens({ marca: brandId, carga: { tipo: 'ok', r: r.data } });
      if (antes?.andando && !andando) disparar(lerIdentidade(brandId, true));
    },
    [lerIdentidade],
  );

  useEffect(() => {
    if (!marca) return;
    ultimaDasImagens.current = null;
    imagensMudaramEm.current = Date.now();
    disparar(lerImagens(marca, false));
  }, [marca, tentativaImagens, lerImagens]);

  const imagensDaMarca: CargaDasImagens = imagens && imagens.marca === marca ? imagens.carga : { tipo: 'carregando' };
  const imagensAndando = imagensDaMarca.tipo === 'ok' && leituraAndando(imagensDaMarca.r);
  useEffect(() => {
    if (!imagensAndando || !marca) return;
    const t = setInterval(() => {
      if (Date.now() - imagensMudaramEm.current > ESPERA_DAS_IMAGENS_MS) {
        clearInterval(t);
        return;
      }
      disparar(lerImagens(marca, true));
    }, INTERVALO_DAS_IMAGENS_MS);
    return () => clearInterval(t);
  }, [imagensAndando, marca, lerImagens]);

  // O estilo com IA (PC2, parte 4): a leitura da tela e a de fundo, enquanto a leitura anda no worker. Quando a descrição
  // muda (ficou pronta, foi desligada), a identidade é lida de novo: as observações da proposta vêm dela.
  const lerEstilo = useCallback(
    async (brandId: string, deFundo: boolean) => {
      const id = ++seqEstilo.current;
      if (!deFundo) setEstilo({ marca: brandId, carga: { tipo: 'carregando' } });
      const r = await chamar(() => api.GET('/v1/content/instagram-xray/style', { params: { query: { brand_id: brandId } } }));
      if (id !== seqEstilo.current) return;
      if (!r.ok) {
        // Na releitura de fundo, a falha deixa a tela como estava; a próxima volta tenta de novo.
        if (!deFundo) setEstilo({ marca: brandId, carga: { tipo: 'erro', texto: mensagemDe(r.problema) } });
        return;
      }
      const antes = ultimoEstilo.current?.marca === brandId ? ultimoEstilo.current : null;
      const assinatura = assinaturaDoEstilo(r.data);
      if (!antes || antes.assinatura !== assinatura) estiloMudouEm.current = Date.now();
      ultimoEstilo.current = { marca: brandId, assinatura };
      setEstilo({ marca: brandId, carga: { tipo: 'ok', r: r.data } });
      if (antes && antes.assinatura !== assinatura) disparar(lerIdentidade(brandId, true));
    },
    [lerIdentidade],
  );

  useEffect(() => {
    if (!marca) return;
    ultimoEstilo.current = null;
    estiloMudouEm.current = Date.now();
    disparar(lerEstilo(marca, false));
  }, [marca, tentativaEstilo, lerEstilo]);

  const estiloDaMarca: CargaDoEstilo = estilo && estilo.marca === marca ? estilo.carga : { tipo: 'carregando' };
  const estiloAndando = estiloDaMarca.tipo === 'ok' && estiloLendo(estiloDaMarca.r);
  useEffect(() => {
    if (!estiloAndando || !marca) return;
    const t = setInterval(() => {
      if (Date.now() - estiloMudouEm.current > ESPERA_DO_ESTILO_MS) {
        clearInterval(t);
        return;
      }
      disparar(lerEstilo(marca, true));
    }, INTERVALO_DO_ESTILO_MS);
    return () => clearInterval(t);
  }, [estiloAndando, marca, lerEstilo]);

  const mudarEstilo = useCallback(
    (r: ContentStyleResponse) => {
      // A resposta de ligar, desligar ou "Ler de novo" vale mais que qualquer leitura em andamento; a identidade é relida.
      seqEstilo.current += 1;
      if (!marca) return;
      ultimoEstilo.current = { marca, assinatura: assinaturaDoEstilo(r) };
      estiloMudouEm.current = Date.now();
      setEstilo({ marca, carga: { tipo: 'ok', r } });
      disparar(lerIdentidade(marca, true));
    },
    [marca, lerIdentidade],
  );

  const identidadeDaMarca: CargaDaIdentidade = identidade && identidade.marca === marca ? identidade.carga : { tipo: 'carregando' };

  // O link "Abrir no raio-x" da parte Identidade visual (Minha marca) leva ao cartão dela: o foco vai para o título dele a
  // cada chegada pelo link, quando a identidade estiver na tela (V148: o efeito volta a cada vez que a tela reaparece).
  const identidadeNaTela = identidadeDaMarca.tipo !== 'carregando' && carga.tipo === 'ok' && carga.marca === marca;
  useEffect(() => {
    if (partePedida !== 'identidade' || !identidadeNaTela) return;
    const t = document.getElementById('rx-identidade-t');
    if (!t) return;
    t.scrollIntoView({ block: 'start' });
    t.focus({ preventScroll: true });
  }, [partePedida, identidadeNaTela, marca]);

  const mudarIdentidade = useCallback(
    (r: VisualIdentityResponse) => {
      // A resposta da confirmação vale mais que qualquer leitura em andamento.
      seqIdentidade.current += 1;
      if (marca) setIdentidade({ marca, carga: { tipo: 'ok', r } });
    },
    [marca],
  );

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
    corpo = (
      <RaioXConteudo
        r={dados}
        produtos={produtosDaMarca}
        podeConectar={podeConectar}
        agora={agora}
        aoTentarProdutos={() => setTentativaProdutos((t) => t + 1)}
        parte={
          marca
            ? {
                brandId: marca,
                imagens: imagensDaMarca,
                identidade: identidadeDaMarca,
                aoTentarImagens: () => setTentativaImagens((t) => t + 1),
                aoTentarIdentidade: () => setTentativaIdentidade((t) => t + 1),
                aoMudarIdentidade: mudarIdentidade,
                aoRelerIdentidade: () => disparar(lerIdentidade(marca, true)),
                aoAvisar: (texto, tipo = 'ok') => avisar(texto, { tipo }),
                estilo: { carga: estiloDaMarca, nomeDaMarca, aoMudar: mudarEstilo, aoTentarDeNovo: () => setTentativaEstilo((t) => t + 1) },
              }
            : undefined
        }
      />
    );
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
