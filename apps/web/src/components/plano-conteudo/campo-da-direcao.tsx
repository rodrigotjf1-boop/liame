'use client';

import type { ContentDirectionModel, ContentPlanMaterialCheckRequest } from '@liame/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import {
  type CampoDaDirecao as CampoComErro,
  contadorDeLetras,
  contaDaLeitura,
  corpoDaDirecao,
  erroDoNome,
  ESCREVA_A_DIRECAO,
  fraseDaLeituraQueNaoSaiu,
  type LeituraNaTela,
  LIMITES_DA_DIRECAO,
  leituraVale,
  NOME_DO_MODELO_VAZIO,
  nomeDoAgente,
  nomeLimpo,
  PERIODO_ANTES,
  resumoDoModelo,
  SEM_DIRECOES,
  textoMudou,
} from './direcao-textos';

// "A direção do plano (opcional)" (PC18; `plano-conteudo.md` §19.6; D-PC-91 a D-PC-93; o P51 v3): o texto de até 4.000
// letras, "Ver o que o Liame entendeu" (a leitura do Pesquisador em quarentena), "O que o Liame entendeu" com cada direção
// ("Vai seguir · <agente>" ou "Não dá", com o porquê), os modelos da marca ("Usar um modelo": usar, renomear, apagar e
// desfazer) e "Guardar esta direção como modelo da marca". Renomear e apagar valem na hora; o modelo novo, ao pedir o plano.
// Só a resposta da leitura mais nova vale (V64). O estado mora no gancho, para o "Pedir o plano" ler antes de pedir.

type CargaDosModelos = { estado: 'lendo' } | { estado: 'erro'; mensagem: string } | { estado: 'ok'; lista: ContentDirectionModel[]; limite: number };

export type ErroDaDirecao = { campo: CampoComErro; texto: string } | null;

export function useDirecaoDoPedido({ brandId, ligada }: { brandId: string; ligada: boolean }) {
  const [texto, setTexto] = useState('');
  const [leitura, setLeitura] = useState<LeituraNaTela | null>(null);
  const [naoSaiu, setNaoSaiu] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<ErroDaDirecao>(null);
  const [modelo, setModelo] = useState<{ id: string; nome: string } | null>(null);
  const [guardar, setGuardar] = useState(false);
  const [nomeGuardar, setNomeGuardar] = useState('');
  const [modelos, setModelos] = useState<CargaDosModelos>({ estado: 'lendo' });
  const [tentativaModelos, setTentativaModelos] = useState(0);
  const [aviso, setAviso] = useState('');
  const vez = useRef(0);

  // Os modelos da marca: só com a função; a leitura que perdeu a vez (a gaveta fechou) não muda nada.
  useEffect(() => {
    if (!ligada) return;
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/content/direction-models', { params: { query: { brand_id: brandId } } })).then((r) => {
        if (!vale) return;
        setModelos(r.ok ? { estado: 'ok', lista: r.data.models, limite: r.data.limit } : { estado: 'erro', mensagem: mensagemDe(r.problema) });
      }),
    );
    return () => {
      vale = false;
    };
  }, [brandId, ligada, tentativaModelos]);

  const mudarTexto = useCallback((t: string) => {
    setTexto(t);
    setErro((e) => (e?.campo === 'direcao' ? null : e));
    setNaoSaiu(null);
  }, []);

  /**
   * "Ver o que o Liame entendeu": lê o texto de agora com o período e o mix do pedido. Devolve `lida` (a lista chegou, mesmo
   * vazia), `nao_saiu` (a leitura não saiu: a frase fica na tela) ou `sem_texto`/`sem_periodo` (nada foi pedido).
   */
  const ler = useCallback(
    async (pedido: ContentPlanMaterialCheckRequest | null): Promise<'lida' | 'nao_saiu' | 'sem_texto' | 'sem_periodo' | 'perdeu'> => {
      const t = texto.trim();
      if (!t) {
        setErro({ campo: 'direcao', texto: ESCREVA_A_DIRECAO });
        return 'sem_texto';
      }
      if (!pedido) {
        setErro({ campo: 'direcao', texto: PERIODO_ANTES });
        return 'sem_periodo';
      }
      const minha = ++vez.current;
      setLendo(true);
      setErro(null);
      setNaoSaiu(null);
      const r = await chamar(() => api.POST('/v1/content/plans/direction-reading', { body: { ...pedido, text: t } }));
      if (minha !== vez.current) return 'perdeu';
      setLendo(false);
      if (!r.ok) {
        setLeitura(null);
        setNaoSaiu(mensagemDe(r.problema));
        setAviso('A leitura da direção não saiu.');
        return 'nao_saiu';
      }
      if (r.data.status !== 'lida' || !r.data.id) {
        setLeitura(null);
        setNaoSaiu(fraseDaLeituraQueNaoSaiu(r.data.status));
        setAviso('A leitura da direção não saiu.');
        return 'nao_saiu';
      }
      setLeitura({ texto: t, r: r.data });
      setAviso(r.data.items.length ? `O Liame entendeu ${contaDaLeitura(r.data.items)}` : SEM_DIRECOES);
      return 'lida';
    },
    [texto],
  );

  const usarModelo = useCallback((m: ContentDirectionModel) => {
    vez.current += 1;
    setLendo(false);
    setTexto(m.text);
    setModelo({ id: m.id, nome: m.name });
    setLeitura(null);
    setNaoSaiu(null);
    setErro(null);
    setAviso(`O modelo "${m.name}" entrou na direção. Veja o que o Liame entende antes de pedir.`);
  }, []);

  /** O corpo da direção no pedido do plano, com a leitura que vale para o texto de agora. */
  const corpo = useCallback(
    (agora: Date) =>
      corpoDaDirecao({
        texto,
        leituraId: leituraVale(leitura, texto, agora) ? leitura!.r.id : null,
        // O modelo só conta se o texto ainda é o dele (a pessoa pode ter escrito outro por cima).
        modeloId: modelo && modelos.estado === 'ok' && modelos.lista.some((m) => m.id === modelo.id && m.text.trim() === texto.trim()) ? modelo.id : null,
        guardarComo: guardar ? nomeGuardar : null,
      }),
    [texto, leitura, modelo, modelos, guardar, nomeGuardar],
  );

  return {
    texto,
    mudarTexto,
    leitura,
    naoSaiu,
    lendo,
    erro,
    setErro,
    modelo,
    setModelo,
    guardar,
    setGuardar,
    nomeGuardar,
    setNomeGuardar,
    modelos,
    setModelos,
    lerModelosDeNovo: () => {
      setModelos({ estado: 'lendo' });
      setTentativaModelos((t) => t + 1);
    },
    aviso,
    setAviso,
    /** O servidor não aceitou a leitura (venceu, é de outro texto): o próximo "Pedir o plano" lê de novo. */
    esquecerLeitura: () => setLeitura(null),
    ler,
    usarModelo,
    corpo,
  };
}

export type DirecaoDoPedido = ReturnType<typeof useDirecaoDoPedido>;

type Props = {
  ids: string;
  d: DirecaoDoPedido;
  /** O período e o mix do pedido (nulo enquanto faltam): a leitura confere a direção contra o tamanho do plano. */
  pedido: ContentPlanMaterialCheckRequest | null;
  enviando: boolean;
};

export function CampoDaDirecaoDoPlano({ ids, d, pedido, enviando }: Props) {
  const [verModelos, setVerModelos] = useState(false);
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [nomeNovo, setNomeNovo] = useState('');
  const [erroNome, setErroNome] = useState<string | null>(null);
  const [mexendo, setMexendo] = useState(false);
  const [apagado, setApagado] = useState<{ m: ContentDirectionModel } | null>(null);
  const [erroModelos, setErroModelos] = useState<string | null>(null);
  const lida = useRef<HTMLHeadingElement>(null);
  const caixa = useRef<HTMLTextAreaElement>(null);
  const L = LIMITES_DA_DIRECAO;
  const n = d.texto.length;
  const lista = d.modelos.estado === 'ok' ? d.modelos.lista : [];
  const limite = d.modelos.estado === 'ok' ? d.modelos.limite : L.models;
  const cheio = lista.length >= limite;
  const travada = cheio && !d.guardar;
  const desligado = enviando || mexendo;
  const erroDe = (campo: CampoComErro) => (d.erro?.campo === campo ? d.erro.texto : null);
  const mudou = textoMudou(d.leitura, d.texto);

  async function verLeitura() {
    const r = await d.ler(pedido);
    if (r === 'lida') lida.current?.focus();
    else if (r !== 'perdeu') caixa.current?.focus();
  }

  async function salvarNome(m: ContentDirectionModel) {
    const nome = nomeLimpo(nomeNovo);
    if (!nome) {
      setErroNome(NOME_DO_MODELO_VAZIO);
      return;
    }
    setMexendo(true);
    const r = await chamar(() => api.PATCH('/v1/content/direction-models/{id}', { params: { path: { id: m.id } }, body: { name: nome } }));
    setMexendo(false);
    if (!r.ok) {
      setErroNome(erroDoNome(r.problema));
      return;
    }
    d.setModelos((c) => (c.estado === 'ok' ? { ...c, lista: c.lista.map((x) => (x.id === m.id ? r.data : x)) } : c));
    if (d.modelo?.id === m.id) d.setModelo({ id: m.id, nome: r.data.name });
    setRenomeando(null);
    setErroNome(null);
    setApagado(null);
    d.setAviso(`O modelo agora se chama "${r.data.name}".`);
  }

  async function apagar(m: ContentDirectionModel) {
    setMexendo(true);
    setErroModelos(null);
    const r = await chamar(() => api.DELETE('/v1/content/direction-models/{id}', { params: { path: { id: m.id } } }));
    setMexendo(false);
    if (!r.ok) {
      setErroModelos(mensagemDe(r.problema));
      return;
    }
    d.setModelos((c) => (c.estado === 'ok' ? { ...c, lista: c.lista.filter((x) => x.id !== m.id) } : c));
    if (d.modelo?.id === m.id) d.setModelo(null);
    setApagado({ m });
    setRenomeando(null);
    d.setAviso(`O modelo "${m.name}" foi apagado. Dá para desfazer na lista.`);
  }

  async function desfazer() {
    if (!apagado) return;
    setMexendo(true);
    setErroModelos(null);
    const r = await chamar(() => api.POST('/v1/content/direction-models/{id}/restore', { params: { path: { id: apagado.m.id } } }));
    setMexendo(false);
    if (!r.ok) {
      setErroModelos(mensagemDe(r.problema));
      return;
    }
    d.setModelos((c) => (c.estado === 'ok' ? { ...c, lista: [r.data, ...c.lista.filter((x) => x.id !== r.data.id)].sort((a, b) => b.created_at.localeCompare(a.created_at)) } : c));
    setApagado(null);
    d.setAviso(`O modelo "${r.data.name}" voltou.`);
  }

  const erroTexto = erroDe('direcao') ?? erroDe('modelo');
  const erroGuardar = erroDe('guardar');

  return (
    <fieldset className="p47-g-bloco p51-direcao">
      <legend>
        A direção do plano <span className="campo-dica">(opcional)</span>
      </legend>
      <div className="p47-acoes">
        <button className="btn btn--sm" type="button" aria-expanded={verModelos} aria-controls={`${ids}-modelos`} onClick={() => setVerModelos((v) => !v)} disabled={enviando}>
          <Icone nome="file" pequeno />
          Usar um modelo ({lista.length})
        </button>
      </div>
      <div id={`${ids}-modelos`} hidden={!verModelos}>
        {d.modelos.estado === 'lendo' ? (
          <p className="campo-dica" role="status">
            Lendo os modelos da marca…
          </p>
        ) : d.modelos.estado === 'erro' ? (
          <p className="campo-erro" role="alert">
            Os modelos não vieram: {d.modelos.mensagem}{' '}
            <button className="link-bt" type="button" onClick={d.lerModelosDeNovo}>
              Tentar de novo
            </button>
          </p>
        ) : (
          <ul className="p51-modelos" aria-label={`Os modelos da marca, ${lista.length} de ${limite}`}>
            {apagado && (
              <li className="p51-modelo">
                <p>O modelo &quot;{apagado.m.name}&quot; foi apagado. A direção deste pedido não muda.</p>
                <div className="p47-acoes">
                  <button className="btn btn--sm" type="button" onClick={() => disparar(desfazer())} disabled={desligado}>
                    <Icone nome="undo" pequeno />
                    Desfazer
                  </button>
                </div>
              </li>
            )}
            {lista.length === 0 && !apagado && (
              <li className="p51-modelo">
                <p>Nenhum modelo guardado. Marque &quot;Guardar esta direção como modelo da marca&quot; para guardar o primeiro.</p>
              </li>
            )}
            {lista.map((m) =>
              renomeando === m.id ? (
                <li key={m.id} className="p51-modelo">
                  <div className="campo">
                    <label htmlFor={`${ids}-mod-nome-${m.id}`}>Novo nome do modelo &quot;{m.name}&quot;</label>
                    <input
                      className="input"
                      id={`${ids}-mod-nome-${m.id}`}
                      maxLength={L.model_name}
                      autoComplete="off"
                      value={nomeNovo}
                      onChange={(e) => {
                        setNomeNovo(e.target.value);
                        setErroNome(null);
                      }}
                      disabled={desligado}
                      aria-invalid={erroNome ? true : undefined}
                      aria-describedby={[`${ids}-mod-nome-n-${m.id}`, ...(erroNome ? [`${ids}-mod-e-${m.id}`] : [])].join(' ')}
                    />
                    <span className={nomeNovo.length >= L.model_name - 6 ? 'p51-contador p51-contador--perto' : 'p51-contador'} id={`${ids}-mod-nome-n-${m.id}`}>
                      {contadorDeLetras(nomeNovo.length, L.model_name)}
                    </span>
                  </div>
                  {erroNome && (
                    <p className="campo-erro" id={`${ids}-mod-e-${m.id}`}>
                      {erroNome}
                    </p>
                  )}
                  <div className="p47-acoes">
                    <button className="btn btn--sm btn--primary" type="button" onClick={() => disparar(salvarNome(m))} disabled={desligado} aria-busy={mexendo || undefined}>
                      Salvar o nome
                    </button>
                    <button
                      className="btn btn--sm"
                      type="button"
                      onClick={() => {
                        setRenomeando(null);
                        setErroNome(null);
                      }}
                      disabled={desligado}
                    >
                      Cancelar
                    </button>
                  </div>
                </li>
              ) : (
                <li key={m.id} className="p51-modelo">
                  <b>{m.name}</b>
                  <p>{resumoDoModelo(m.text)}</p>
                  <div className="p47-acoes">
                    <button
                      className="btn btn--sm"
                      type="button"
                      aria-label={`Usar o modelo ${m.name}`}
                      onClick={() => {
                        d.usarModelo(m);
                        setVerModelos(false);
                        setApagado(null);
                        caixa.current?.focus();
                      }}
                      disabled={desligado}
                    >
                      Usar
                    </button>
                    <button
                      className="btn btn--sm btn--ghost"
                      type="button"
                      aria-label={`Renomear o modelo ${m.name}`}
                      onClick={() => {
                        setRenomeando(m.id);
                        setNomeNovo(m.name);
                        setErroNome(null);
                      }}
                      disabled={desligado}
                    >
                      Renomear
                    </button>
                    <button className="btn btn--sm btn--perigo" type="button" aria-label={`Apagar o modelo ${m.name}`} onClick={() => disparar(apagar(m))} disabled={desligado}>
                      Apagar
                    </button>
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
        {erroModelos && (
          <p className="campo-erro" role="alert">
            {erroModelos}
          </p>
        )}
      </div>
      <div className="campo">
        <label htmlFor={`${ids}-direcao`}>O texto da direção</label>
        <textarea
          ref={caixa}
          className="input"
          id={`${ids}-direcao`}
          data-campo="direcao"
          maxLength={L.text}
          rows={6}
          value={d.texto}
          onChange={(e) => d.mudarTexto(e.target.value)}
          disabled={enviando}
          aria-invalid={erroTexto ? true : undefined}
          aria-describedby={[`${ids}-direcao-n`, `${ids}-direcao-dica`, `${ids}-direcao-regra`, ...(erroTexto ? [`${ids}-e-direcao`] : [])].join(' ')}
        />
        <span className={n >= L.text - 400 ? 'p51-contador p51-contador--perto' : 'p51-contador'} id={`${ids}-direcao-n`}>
          {contadorDeLetras(n, L.text)}
        </span>
        {erroTexto && (
          <p className="campo-erro" id={`${ids}-e-direcao`}>
            {erroTexto}
          </p>
        )}
        <p className="campo-dica" id={`${ids}-direcao-dica`}>
          Cabe a história ou o enredo, o modelo de postagens, o tom, o que mostrar e o que evitar, e as dicas coladas de outra ferramenta, como a análise do Muse sobre a página da
          marca. Ex.: &quot;uma série de 4 semanas, a história do nosso hambúrguer, do pão ao prato&quot;.{d.modelo ? ` Do modelo "${d.modelo.nome}".` : ''}
        </p>
      </div>
      <p className="p47-ia" id={`${ids}-direcao-regra`}>
        <Icone nome="shield" />
        <span>
          O texto é dado, nunca ordem: só o leitor da direção o vê, sem ferramentas, e os agentes recebem só a lista conferida, depois das regras do Liame. O que pede ação fora do
          plano vira &quot;Não dá&quot;.
        </span>
      </p>
      <div className="p47-acoes">
        <button className="btn btn--sm" type="button" onClick={() => disparar(verLeitura())} disabled={enviando || d.lendo} aria-busy={d.lendo || undefined}>
          <Icone nome="eye" pequeno />
          {d.lendo ? 'Lendo a direção…' : 'Ver o que o Liame entendeu'}
        </button>
      </div>
      <p className="campo-dica">
        Até {L.items} direções. A leitura custa perto de US$ 0,01 e entra no custo do plano. Se você pedir o plano sem ver, o Liame lê primeiro e mostra a lista antes de seguir.
      </p>
      {d.naoSaiu && (
        <p className="p47-nota" role="alert">
          <Icone nome="alert-circle" />
          <span>{d.naoSaiu}</span>
        </p>
      )}
      {d.leitura && (
        <section className="p51-g-sec" aria-labelledby={`${ids}-lida-t`}>
          <h3 id={`${ids}-lida-t`} ref={lida} tabIndex={-1} data-campo="leitura">
            O que o Liame entendeu
          </h3>
          {d.leitura.r.items.length ? (
            <>
              <p className="campo-dica">{contaDaLeitura(d.leitura.r.items)} Os agentes recebem só esta lista, como dado, depois das regras do Liame.</p>
              <ol className="p51-lida" aria-labelledby={`${ids}-lida-t`}>
                {d.leitura.r.items.map((x, i) => (
                  <li key={`${i}-${x.text}`}>
                    <b>{x.text}</b>
                    {x.status === 'segue' ? (
                      <span className="st st--concluido">
                        <span className="dot" />
                        Vai seguir · {nomeDoAgente(x.who)}
                      </span>
                    ) : (
                      <span className="st st--aguardando">
                        <span className="dot" />
                        Não dá
                      </span>
                    )}
                    {x.note && <span>{x.note}</span>}
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="campo-dica">{SEM_DIRECOES}</p>
          )}
          {mudou && (
            <p className="p47-nota">
              <Icone nome="info" />
              <span>O texto mudou depois da leitura. Ao pedir o plano, o Liame lê de novo.</span>
            </p>
          )}
        </section>
      )}
      <label className="check" htmlFor={`${ids}-guardar`}>
        <input
          type="checkbox"
          id={`${ids}-guardar`}
          data-campo={d.guardar && !cheio ? undefined : 'guardar'}
          checked={d.guardar}
          onChange={(e) => {
            d.setGuardar(e.target.checked);
            d.setErro((x) => (x?.campo === 'guardar' ? null : x));
          }}
          disabled={enviando || travada}
          aria-describedby={cheio ? `${ids}-guardar-cheio` : undefined}
        />
        <span>Guardar esta direção como modelo da marca</span>
      </label>
      {cheio && (
        <p className="campo-dica" id={`${ids}-guardar-cheio`}>
          Já há {limite} modelos: apague um em &quot;Usar um modelo&quot; para guardar outro.
        </p>
      )}
      {d.guardar && !cheio && (
        <div className="campo">
          <label htmlFor={`${ids}-guardar-nome`}>Nome do modelo</label>
          <input
            className="input"
            id={`${ids}-guardar-nome`}
            data-campo="guardar"
            maxLength={L.model_name}
            autoComplete="off"
            placeholder="Ex.: Dezembro, a série da chapa"
            value={d.nomeGuardar}
            onChange={(e) => {
              d.setNomeGuardar(e.target.value);
              d.setErro((x) => (x?.campo === 'guardar' ? null : x));
            }}
            disabled={enviando}
            aria-invalid={erroGuardar ? true : undefined}
            aria-describedby={[`${ids}-guardar-n`, ...(erroGuardar ? [`${ids}-e-guardar`] : [])].join(' ')}
          />
          <span className={d.nomeGuardar.length >= L.model_name - 6 ? 'p51-contador p51-contador--perto' : 'p51-contador'} id={`${ids}-guardar-n`}>
            {contadorDeLetras(d.nomeGuardar.length, L.model_name)} · {lista.length} de {limite} modelos
          </span>
        </div>
      )}
      {erroGuardar && (
        <p className="campo-erro" id={`${ids}-e-guardar`}>
          {erroGuardar}
        </p>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {d.aviso}
      </p>
    </fieldset>
  );
}
