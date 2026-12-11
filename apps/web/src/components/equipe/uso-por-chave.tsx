import type { AiCredentialsResponse, TeamResponse } from '@liame/contracts';
import Link from 'next/link';
import { useId } from 'react';
import { dolares, PROVEDORES } from '@/components/contas/chave-de-ia-textos';
import { custoNaTela, mesDe } from './textos';

// O uso de IA do mês pelas duas chaves em Sua equipe (A7, W15c e W15f; P52 "uso"): a franquia do plano (a chave do Liame)
// e o que foi pela chave da empresa, cada uma contra o seu teto. Só aparece com a função `chave_ia` ligada para a
// empresa. O que vai pela chave da empresa não conta na franquia (D-A7-115); o valor dela é estimado pela tabela de preços
// do Liame, e a fatura é do provedor.

/** "70%" da parte usada, para quem lê a tela (a barra é só desenho). */
function porcento(gasto: bigint, teto: bigint): number {
  if (teto <= 0n) return 0;
  const p = Number((gasto * 1000n) / teto) / 10;
  return Math.min(Math.max(p, 0), 100);
}

function Barra({ gasto, teto }: { gasto: string; teto: string }) {
  const p = porcento(BigInt(gasto), BigInt(teto));
  return (
    <span className={`ch-barra${p >= 100 ? ' ch-barra--perigo' : p >= 70 ? ' ch-barra--atencao' : ''}`} role="img" aria-label={`${Math.round(p)}% do teto`}>
      <i style={{ width: `${p}%` }} />
    </span>
  );
}

export function UsoPorChave({ t, chaves }: { t: TeamResponse; chaves: AiCredentialsResponse }) {
  const ids = useId();
  if (!chaves.enabled) return null;
  const mes = mesDe(t.month.from);
  const comChave = chaves.providers.filter((p) => p.credential !== null);
  return (
    <section className="card ch-uso" aria-labelledby={`${ids}-t`}>
      <div className="card-cab">
        <div>
          <h2 id={`${ids}-t`}>Uso de IA em {mes}</h2>
          <p className="card-sub">Cada chamada diz por qual chave foi.</p>
        </div>
      </div>
      <div className="ch-medidores">
        <div className="ch-medidor">
          <h3>Pela chave do Liame · a franquia do plano</h3>
          <p className="ch-valor">
            {custoNaTela(t.ai.spent_usd_micros, t.usd_brl)} <small>de {custoNaTela(t.ai.ceiling_usd_micros, t.usd_brl)}</small>
          </p>
          <Barra gasto={t.ai.spent_usd_micros} teto={t.ai.ceiling_usd_micros} />
          <p className="eixo-nota">Conta no teto da empresa. O que vai pela sua chave não conta aqui.</p>
        </div>
        {comChave.length === 0 ? (
          <div className="ch-medidor">
            <h3>Pela sua chave</h3>
            <p className="eixo-nota">A empresa não tem chave própria. Quem informa é o Dono, em Contas conectadas.</p>
          </div>
        ) : (
          comChave.map(({ provider, credential: c }) => {
            if (!c) return null;
            const p = PROVEDORES[provider];
            return (
              <div className="ch-medidor" key={provider}>
                <h3>
                  Pela sua chave {p.na}
                  {chaves.can_manage && c.key_last4 ? ` · termina em ${c.key_last4}` : ''}
                </h3>
                <p className="ch-valor">
                  {dolares(c.spent_usd_micros)} <small>de {dolares(c.monthly_limit_usd_micros)}, estimado</small>
                </p>
                <Barra gasto={c.spent_usd_micros} teto={c.monthly_limit_usd_micros} />
                <p className="eixo-nota">
                  Estimado pela tabela de preços do Liame; a fatura é {p.da}.{' '}
                  {chaves.can_manage && (
                    <Link className="link-bt" href="/contas#chave-de-ia">
                      Mudar o teto em Contas conectadas
                    </Link>
                  )}
                </p>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
