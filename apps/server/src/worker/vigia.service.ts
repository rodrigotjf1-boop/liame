import { type Database, type Tx, uuidv7, withSystem } from '@liame/database';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { HubDms } from '../connectors/dms/hub.js';
import { buscarPagina, comparar, exigirIngles, hashDoConteudo, termosCitados, type Trecho, trechos } from '../connectors/vigia-trechos.js';
import { DATABASE } from '../database/database.module.js';

// Vigia de integrações (A2, G8; ADR-015): rotina diária da distribuição. Lê as fontes oficiais e
// registra os trechos que mudaram; gera os alertas do calendário de versões (60/30/7 dias antes do fim,
// na data, D+1 e D+7) a partir do Capability Registry e dos avisos Deprecation/Sunset vistos nas
// respostas. Alertas são idempotentes (um por tipo, provider, versão e etapa).

//
// B3 do AG0 (PS-58, PS-73, PS-87): o Vigia falava sozinho e quase tudo era alarme falso. Agora (1) pede a página em
// inglês e recusa a que vem em outro idioma (`vigia-trechos.ts`); (2) a leitura de outro jeito (`LEITURA_DO_VIGIA`)
// refaz a base sem avisar, uma vez; (3) o trecho que mudou só vira alerta quando cita o que o Liame usa (a versão de
// uma capacidade do registro ou um modelo de uma rota ativa): o resto fica só no registro (`watch_change`); (4) cada
// alerta novo vai ao hub da DMS, na lista de erros (com "Em análise", "Resolver" e "Ignorar"), depois do commit.

/** Falhas seguidas de uma fonte até virar alerta. */
const FALHAS_PARA_ALERTA = 3;

/**
 * O jeito de ler gravado com a base (`watch_snapshot.leitura`, migration 0209). Base de outro jeito (ou de antes da
 * marca) não se compara: a leitura vira a base nova, sem alerta. Mudar a leitura (idioma, limpeza da página) = trocar
 * este valor.
 */
export const LEITURA_DO_VIGIA = 'en-1';

/** O tipo do aviso no hub: começa com "Aviso:" (não é erro do código; hub, regra do erro depois da versão). */
export const TIPO_NO_HUB = 'Aviso: vigia de integrações';

export type ResultadoVigia = { fontes: number; lidas: number; mudancas: number; alertas: number };

type Fonte = {
  id: string;
  provider: string;
  title: string;
  url: string;
  failures: number;
  sections: Pick<Trecho, 'titulo' | 'hash'>[] | null;
  leitura: string | null;
};

type AlertaNovo = { kind: string; provider: string; apiVersion: string; stage: string; dueDate?: string; message: string; sourceUrl: string | null };

/** Etapa do calendário para `dias` até o fim da versão (negativo = já passou). */
export function etapaDoCalendario(dias: number): { kind: 'versao_expirando' | 'versao_expirada'; stage: string } | null {
  if (dias > 60) return null;
  if (dias > 30) return { kind: 'versao_expirando', stage: '60d' };
  if (dias > 7) return { kind: 'versao_expirando', stage: '30d' };
  if (dias > 0) return { kind: 'versao_expirando', stage: '7d' };
  if (dias === 0) return { kind: 'versao_expirada', stage: 'd' };
  if (dias > -7) return { kind: 'versao_expirada', stage: 'd+1' };
  return { kind: 'versao_expirada', stage: 'd+7' };
}

const NOMES: Record<string, string> = { meta_ads: 'Meta', google_ads: 'Google Ads', ga4: 'GA4', anthropic: 'Anthropic' };
const nome = (p: string) => NOMES[p] ?? p;
const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const DIA_MS = 86_400_000;

@Injectable()
export class VigiaService {
  private readonly logger = new Logger('vigia');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Optional() private readonly hub?: HubDms,
  ) {}

  /** A rotina do dia. `buscar` troca a leitura das páginas nos testes. */
  async rodar(agora: Date = new Date(), buscar: (url: string) => Promise<string> = buscarPagina): Promise<ResultadoVigia> {
    if (!this.database) return { fontes: 0, lidas: 0, mudancas: 0, alertas: 0 };
    const db = this.database.db;
    const hoje = agora.toISOString().slice(0, 10);
    const { fontes, usados } = await withSystem(db, async (tx) => ({
      fontes: (
        await tx.execute<Fonte>(sql`
          select f.id, f.provider, f.title, f.url, f.failures, s.sections, s.leitura
            from liame.watch_source f left join liame.watch_snapshot s on s.source_id = f.id
           where f.active order by f.url`)
      ).rows,
      usados: await this.termosEmUso(tx),
    }));

    let lidas = 0;
    let mudancas = 0;
    let alertas = 0;
    for (const f of fontes) {
      let lidos: Trecho[];
      try {
        const html = await buscar(f.url);
        exigirIngles(html);
        lidos = trechos(html);
      } catch (err) {
        const motivo = (err instanceof Error ? err.message : String(err)).slice(0, 300);
        this.logger.warn(`fonte ${f.url}: ${motivo}`);
        alertas += await this.comEntrega(db, async (tx, novos) => {
          await tx.execute(sql`
            update liame.watch_source set last_checked_at = now(), last_error = ${motivo}, failures = failures + 1 where id = ${f.id}`);
          if (f.failures + 1 < FALHAS_PARA_ALERTA) return 0;
          return this.alertar(tx, novos, {
            kind: 'fonte_falhou',
            provider: f.provider,
            apiVersion: f.id,
            stage: hoje,
            message: `O Vigia não conseguiu ler "${f.title}" ${f.failures + 1} vezes seguidas (${motivo}).`,
            sourceUrl: f.url,
          });
        });
        continue;
      }
      lidas++;
      // A base de outro jeito de ler (o idioma de antes da B3) não se compara: esta leitura vira a base, sem alerta.
      const baseNova = f.sections !== null && f.leitura !== LEITURA_DO_VIGIA;
      if (baseNova) this.logger.log(`fonte ${f.url}: base nova (leitura ${LEITURA_DO_VIGIA}), sem comparar com a anterior`);
      const diferencas = f.sections && !baseNova ? comparar(f.sections, lidos) : [];
      mudancas += diferencas.length;
      // Só vira alerta o trecho que cita o que o Liame usa; os outros ficam no registro.
      const termos = usados.get(f.provider) ?? [];
      const doQueUsamos = diferencas
        .map((d) => ({ d, citados: termosCitados(`${d.titulo}\n${d.texto ?? ''}`, termos) }))
        .filter((x) => x.citados.length > 0);
      alertas += await this.comEntrega(db, async (tx, novos) => {
        await tx.execute(sql`
          insert into liame.watch_snapshot (source_id, fetched_at, content_hash, sections, leitura)
          values (${f.id}, now(), ${hashDoConteudo(lidos)}, ${JSON.stringify(lidos.map((t) => ({ titulo: t.titulo, hash: t.hash })))}::jsonb, ${LEITURA_DO_VIGIA})
          on conflict (source_id) do update
            set fetched_at = excluded.fetched_at, content_hash = excluded.content_hash, sections = excluded.sections, leitura = excluded.leitura`);
        await tx.execute(sql`
          update liame.watch_source set last_checked_at = now(), last_ok_at = now(), last_error = null, failures = 0 where id = ${f.id}`);
        if (!diferencas.length) return 0;
        const linhas = diferencas.map((d) => ({
          id: uuidv7(),
          section_title: d.titulo.slice(0, 300),
          change: d.mudanca,
          old_hash: d.hashAntes,
          new_hash: d.hashDepois,
          excerpt: d.texto ? d.texto.slice(0, 4000) : null,
        }));
        await tx.execute(sql`
          insert into liame.watch_change (id, source_id, section_title, change, old_hash, new_hash, excerpt)
          select x.id, ${f.id}, x.section_title, x.change, x.old_hash, x.new_hash, x.excerpt
            from jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb)
                 as x (id uuid, section_title text, change text, old_hash text, new_hash text, excerpt text)`);
        if (!doQueUsamos.length) return 0;
        const titulos = doQueUsamos.slice(0, 5).map((x) => `"${x.d.titulo}"`).join(', ');
        const citados = [...new Set(doQueUsamos.flatMap((x) => x.citados))].join(', ');
        return this.alertar(tx, novos, {
          kind: 'fonte_mudou',
          provider: f.provider,
          apiVersion: f.id,
          stage: hoje,
          message: `${doQueUsamos.length} trecho(s) que citam o que o Liame usa (${citados}) mudaram em "${f.title}": ${titulos}${doQueUsamos.length > 5 ? '…' : ''}. Revisar o impacto nos conectores.`.slice(0, 1000),
          sourceUrl: f.url,
        });
      });
    }

    alertas += await this.comEntrega(db, (tx, novos) => this.calendario(tx, novos, agora));
    alertas += await this.comEntrega(db, (tx, novos) => this.depreciacoes(tx, novos));
    return { fontes: fontes.length, lidas, mudancas, alertas };
  }

  /**
   * O que o Liame usa, por provider: a versão de cada capacidade do registro e, na Anthropic, o modelo de cada rota
   * ativa (o principal, o econômico e os de reserva).
   */
  private async termosEmUso(tx: Tx): Promise<Map<string, string[]>> {
    const r = await tx.execute<{ provider: string; termo: string }>(sql`
      select provider, api_version as termo from liame.connector_capability
      union
      select provider, model from liame.ai_model_route where status = 'ativa'
      union
      select economy_provider, economy_model from liame.ai_model_route where status = 'ativa' and economy_model is not null
      union
      select f->>'provider', f->>'model' from liame.ai_model_route r, jsonb_array_elements(r.fallback) f
       where r.status = 'ativa' and f->>'provider' is not null and f->>'model' is not null`);
    const usados = new Map<string, string[]>();
    for (const l of r.rows) usados.set(l.provider, [...(usados.get(l.provider) ?? []), l.termo]);
    return usados;
  }

  /**
   * A transação do sistema e, só DEPOIS do commit, a entrega dos alertas que ela criou ao hub (V167: o aviso de algo que
   * voltou atrás seria falso). O cliente do hub só anota na memória e manda em lote; desligado, não faz nada.
   */
  private async comEntrega(db: Database['db'], trabalho: (tx: Tx, novos: AlertaNovo[]) => Promise<number>): Promise<number> {
    const novos: AlertaNovo[] = [];
    const criados = await withSystem(db, (tx) => trabalho(tx, novos));
    for (const a of novos) {
      this.hub?.erro({
        origem: 'rotina',
        tipo: TIPO_NO_HUB,
        mensagem: a.message.slice(0, 300),
        lugar: `vigia ${a.kind} ${a.provider}`.slice(0, 200),
      });
    }
    return criados;
  }

  /** Versões do registro com data de fim (e as datas de Sunset vistas nas respostas) → alerta da etapa. */
  private async calendario(tx: Tx, novos: AlertaNovo[], agora: Date): Promise<number> {
    const r = await tx.execute<{ provider: string; api_version: string; fim: string; source_url: string | null }>(sql`
      select provider, api_version, min(fim)::text as fim, min(source_url) as source_url from (
        select provider, api_version, sunset_at as fim, source_url from liame.connector_capability where sunset_at is not null
        union all
        select n.provider, n.api_version, ((n.sunset::timestamptz) at time zone 'UTC')::date as fim, n.link
          from liame.api_deprecation_notice n
         where n.sunset is not null
           and exists (select 1 from liame.connector_capability c where c.provider = n.provider and c.api_version = n.api_version)
      ) v group by provider, api_version`);
    let criados = 0;
    const hoje = Date.parse(`${agora.toISOString().slice(0, 10)}T00:00:00Z`);
    for (const v of r.rows) {
      const dias = Math.round((Date.parse(`${v.fim}T00:00:00Z`) - hoje) / DIA_MS);
      const etapa = etapaDoCalendario(dias);
      if (!etapa) continue;
      const quando =
        dias > 0 ? `termina em ${dataBr(v.fim)} (faltam ${dias} dias). Migrar o conector antes.` : dias === 0 ? `termina hoje (${dataBr(v.fim)}). Confirmar que o conector já usa a versão nova.` : `terminou em ${dataBr(v.fim)}. Conferir se as leituras seguem sem erro.`;
      criados += await this.alertar(tx, novos, {
        kind: etapa.kind,
        provider: v.provider,
        apiVersion: v.api_version,
        stage: etapa.stage,
        dueDate: v.fim,
        message: `A versão ${v.api_version} da API ${nome(v.provider)} ${quando}`,
        sourceUrl: v.source_url,
      });
    }
    return criados;
  }

  /** Aviso Deprecation/Sunset visto numa resposta de uma versão que o registro ainda usa. */
  private async depreciacoes(tx: Tx, novos: AlertaNovo[]): Promise<number> {
    const r = await tx.execute<{ provider: string; endpoint: string; api_version: string; deprecation: string | null; sunset: string | null; link: string | null }>(sql`
      select n.provider, n.endpoint, n.api_version, n.deprecation, n.sunset, n.link
        from liame.api_deprecation_notice n
       where exists (select 1 from liame.connector_capability c where c.provider = n.provider and c.api_version = n.api_version)`);
    let criados = 0;
    for (const n of r.rows) {
      const partes = [n.deprecation ? `descontinuado desde ${n.deprecation.slice(0, 10)}` : null, n.sunset ? `sai do ar em ${n.sunset.slice(0, 10)}` : null].filter(Boolean);
      criados += await this.alertar(tx, novos, {
        kind: 'depreciacao_vista',
        provider: n.provider,
        apiVersion: n.api_version,
        stage: n.endpoint.toLowerCase().replace(/[^a-z0-9_+-]/g, '_').slice(0, 60),
        message: `A ${nome(n.provider)} avisou na resposta de "${n.endpoint}" (${n.api_version}): ${partes.join('; ') || 'recurso descontinuado'}.`,
        sourceUrl: n.link,
      });
    }
    return criados;
  }

  /** Grava o alerta (um por tipo, provider, versão e etapa); o que nasceu agora entra em `novos`, para ir ao hub. */
  private async alertar(tx: Tx, novos: AlertaNovo[], a: AlertaNovo): Promise<number> {
    const r = await tx.execute(sql`
      insert into liame.watch_alert (id, kind, provider, api_version, stage, due_date, message, source_url)
      values (${uuidv7()}, ${a.kind}, ${a.provider}, ${a.apiVersion}, ${a.stage}, ${a.dueDate ?? null}, ${a.message}, ${a.sourceUrl})
      on conflict (kind, provider, api_version, stage) do nothing`);
    const criados = r.rowCount ?? 0;
    if (criados > 0) novos.push(a);
    return criados;
  }
}
