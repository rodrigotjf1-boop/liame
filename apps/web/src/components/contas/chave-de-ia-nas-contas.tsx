'use client';

import type { AiCredentialsResponse, AiKeyProvider } from '@liame/contracts';
import { type RefObject, useState } from 'react';
import { useAvisar } from '@/components/ui/avisos';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe, novaChave } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { useModo } from '@/lib/modo';
import { CartaoChaveDeIa } from './cartao-chave-de-ia';
import { avisoDaConferencia, PROVEDORES } from './chave-de-ia-textos';
import { DialogoApagarChave } from './dialogo-apagar-chave';
import { DialogoTetoDaChave } from './dialogo-teto-da-chave';
import { GavetaChaveDeIa, type ModoDaGaveta } from './gaveta-chave-de-ia';
import type { EstadoDaChave } from './use-chave-de-ia';

// A chave de IA da empresa em Contas conectadas (A7, W15f; P52): o cartão, a gaveta "Informar a chave" e os diálogos de
// apagar e do teto. Só aparece com a função `chave_ia` ligada para a empresa; quem vem de uma agência não a vê (a API
// recusa com 403, e a tela fica como sempre foi).

type Dialogo = { tipo: ModoDaGaveta | 'apagar' | 'teto'; provedor: AiKeyProvider } | null;

/** Depois de trocar ou apagar: a chave continua viva no provedor (P52, "apague lá também"). */
type Depois = { titulo: string; provedor: AiKeyProvider; final: string | null };

export function ChaveDeIaNasContas({ estado, reserva, agora }: { estado: EstadoDaChave; reserva: RefObject<HTMLElement | null>; agora: Date }) {
  const { modo } = useModo();
  const avisar = useAvisar();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [depois, setDepois] = useState<Depois | null>(null);
  const [reservaPedida, setReservaPedida] = useState(false);
  const { carga } = estado;

  if (carga.tipo === 'fora' || carga.tipo === 'carregando') return null;
  if (carga.tipo === 'erro') {
    return (
      <div className="anima">
        <h2 className="sub-titulo">Chave de IA da empresa</h2>
        <div className="card autorizacao">
          <p className="aut-txt aut-txt--perigo" role="alert">
            <Icone nome="alert-circle" pequeno />
            <span>Não deu para ler a chave de IA da empresa. {mensagemDe(carga.problema)}</span>
          </p>
          <div>
            <button className="btn btn--sm" type="button" onClick={() => disparar(estado.carregar())}>
              Tentar de novo
            </button>
          </div>
        </div>
      </div>
    );
  }
  const dados = carga.dados;
  // Desligada para a empresa: a tela fica como sempre foi.
  if (!dados.enabled) return null;

  async function conferir(k: AiKeyProvider) {
    setAviso(null);
    setDepois(null);
    setOcupado(`conferir-${k}`);
    const r = await chamar(() => api.POST('/v1/ai/credentials/{provider}/verify', { params: { path: { provider: k } } }));
    setOcupado(null);
    if (r.ok) {
      estado.aplicar(r.data);
      setAviso(avisoDaConferencia(k, r.data));
      return;
    }
    setAviso({ tipo: 'erro', texto: mensagemDe(r.problema) });
  }

  async function mudarReserva(ligar: boolean) {
    setAviso(null);
    setOcupado('reserva');
    const r = await chamar(() =>
      api.PATCH('/v1/ai/credentials/{provider}', {
        params: { path: { provider: 'anthropic' } },
        headers: { 'Idempotency-Key': novaChave() },
        body: { liame_fallback: ligar },
      }),
    );
    setOcupado(null);
    setReservaPedida(false);
    if (!r.ok) {
      setAviso({ tipo: 'erro', texto: mensagemDe(r.problema) });
      return;
    }
    estado.aplicar(r.data);
    avisar(ligar ? 'Reserva ligada: só para o texto, dentro da franquia do plano.' : 'Reserva desligada: se a sua chave cair, a IA espera.');
  }

  function abrir(tipo: NonNullable<Dialogo>['tipo'], provedor: AiKeyProvider) {
    setAviso(null);
    setReservaPedida(false);
    setDialogo({ tipo, provedor });
  }

  const fecharDialogo = () => setDialogo(null);
  const pd = depois ? PROVEDORES[depois.provedor] : null;

  return (
    <div className="anima">
      <h2 className="sub-titulo">Chave de IA da empresa</h2>
      <p className="sub-desc">A conta da empresa num provedor de IA, para o que é desse provedor.</p>
      {depois && pd && (
        <Faixa
          tipo="acao"
          icone={<Icone nome="check-circle" />}
          titulo={depois.titulo}
          texto={
            <>
              {depois.final ? `Ela terminava em ${depois.final} e continua viva ${pd.na}` : `Ela continua viva ${pd.na}`}: apague lá também, para ninguém usá-la.{' '}
              <a href={pd.ajudaUrl} target="_blank" rel="noopener noreferrer">
                Como apagar (página {pd.da}) <Icone nome="external" pequeno />
              </a>
            </>
          }
        />
      )}
      <CartaoChaveDeIa
        dados={dados}
        modo={modo}
        agora={agora}
        aviso={aviso}
        acoes={{
          ocupado,
          reservaPedida,
          aoInformar: (k) => abrir('informar', k),
          aoTrocar: (k) => abrir('trocar', k),
          aoApagar: (k) => abrir('apagar', k),
          aoTeto: (k) => abrir('teto', k),
          aoConferir: (k) => disparar(conferir(k)),
          aoPedirReserva: (pedir) => {
            setAviso(null);
            setReservaPedida(pedir);
          },
          aoMudarReserva: (ligar) => disparar(mudarReserva(ligar)),
        }}
      />

      {(dialogo?.tipo === 'informar' || dialogo?.tipo === 'trocar') && (
        <GavetaChaveDeIa
          modo={dialogo.tipo}
          provedor={dialogo.provedor}
          lista={dados}
          reserva={reserva}
          aoFechar={fecharDialogo}
          aoSalvar={(r: AiCredentialsResponse, texto, trocadaDe) => {
            estado.aplicar(r);
            avisar(texto);
            setDepois(trocadaDe ? { titulo: `Chave trocada. A que terminava em ${trocadaDe} saiu do cofre do Liame`, provedor: dialogo.provedor, final: null } : null);
          }}
        />
      )}
      {dialogo?.tipo === 'apagar' && (
        <DialogoApagarChave
          provedor={dialogo.provedor}
          lista={dados}
          reserva={reserva}
          aoFechar={fecharDialogo}
          aoApagar={(r, final) => {
            estado.aplicar(r);
            avisar('Chave apagada do Liame. Apague também no provedor.');
            setDepois({ titulo: `A chave ${PROVEDORES[dialogo.provedor].da} saiu do cofre do Liame`, provedor: dialogo.provedor, final });
          }}
        />
      )}
      {dialogo?.tipo === 'teto' && (
        <DialogoTetoDaChave
          provedor={dialogo.provedor}
          lista={dados}
          reserva={reserva}
          aoFechar={fecharDialogo}
          aoSalvar={(r) => {
            estado.aplicar(r);
            avisar('Teto salvo. Vale na hora.');
          }}
        />
      )}
    </div>
  );
}
