import type { ContentPlanNiche } from '@liame/contracts';
import Link from 'next/link';
import { Icone } from '@/components/ui/icone';
import { ArrobaDaConta } from './arroba-da-conta';
import { fonteDoNicho, linhaDosTemas, linhasDoPadrao, numerosDaConta, situacaoDaConta, temasDaConta } from './contas-de-referencia-textos';

// "O padrão do nicho" no resumo do plano (PC16, partes 1 e 2; P51; D-PC-68): os números escritos (formatos, posts por
// semana, horários no fuso da loja, medianas e hashtags) e os temas das legendas das contas lidas juntas, a fonte com a data
// da leitura e o uso no calendário pela situação que o servidor dá (usado, sem o padrão, esperando), e cada conta com a
// situação, os temas dela (ou por que não há), "Usada no plano" e o que fazer: a que a Meta não devolve (não profissional),
// tirar ou trocar; sem permissão, conectar a Meta de novo em Contas conectadas.

const TIPO_DA_SITUACAO = { ok: 'st--concluido', espera: 'st--espera', problema: 'st--perigo' } as const;

export function PadraoDoNicho({ nicho, agora }: { nicho: ContentPlanNiche; agora: Date }) {
  const temas = linhaDosTemas(nicho.themes);
  const linhas = [...(nicho.pattern ? linhasDoPadrao(nicho.pattern) : []), ...(temas ? [temas] : [])];
  return (
    <section className="p51-nicho" aria-labelledby="p51-nicho-t" data-p51-nicho>
      <h3 className="p47-sub-t" id="p51-nicho-t">
        O padrão do nicho
      </h3>
      <p className="campo-dica">{fonteDoNicho(nicho, agora)}</p>
      {linhas.length > 0 ? (
        <dl className="p47-item-linhas">
          {linhas.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="p47-nota">
          <Icone nome="clock" pequeno />
          <span>Nenhuma conta lida ainda: o padrão aparece aqui quando a primeira for lida.</span>
        </p>
      )}
      <ul className="p51-nicho-contas" aria-label="As contas de referência">
        {nicho.accounts.map((c) => {
          const s = situacaoDaConta(c);
          const numeros = numerosDaConta(c);
          const temasDela = temasDaConta(c);
          return (
            <li key={c.username} className="p51-nicho-conta">
              <span className="p51-nicho-nome">
                <b>
                  <ArrobaDaConta conta={c.username} />
                </b>
                <span className={`st ${TIPO_DA_SITUACAO[s.tipo]}`}>{s.nome}</span>
                {c.used_by_strategist && <span className="st st--info">Usada no plano</span>}
              </span>
              {numeros && <span className="p51-nicho-txt">{numeros}</span>}
              {temasDela && <span className="p51-nicho-txt">{temasDela}</span>}
              {s.oQueFazer && (
                <span className="p51-nicho-txt">
                  {s.oQueFazer}
                  {c.status === 'sem_permissao' && (
                    <>
                      {' '}
                      <Link href="/contas">Abrir Contas conectadas</Link>
                    </>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
