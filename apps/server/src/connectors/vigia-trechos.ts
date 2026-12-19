import { createHash } from 'node:crypto';

// Vigia de integrações (A2, G8; ADR-015): a página oficial vira trechos por título, cada um com o hash
// do texto. Mudou o hash, mudou o trecho. Sem IA na A2: o registro guarda o texto novo do trecho.

export type Trecho = { titulo: string; hash: string; texto: string };
export type Mudanca = { titulo: string; mudanca: 'novo' | 'alterado' | 'removido'; hashAntes: string | null; hashDepois: string | null; texto: string | null };

/** Hosts oficiais que o Vigia lê (os mesmos da restrição da tabela `watch_source`). */
export const HOSTS_DO_VIGIA = new Set(['developers.facebook.com', 'developers.google.com', 'ads-developers.googleblog.com', 'platform.claude.com']);

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

function textoPuro(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTIDADES[e] ?? ' ')
    .replace(/&#(\d{1,6});/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

const hash = (texto: string) => createHash('sha256').update(texto, 'utf8').digest('hex');

/**
 * Divide o HTML em trechos pelos títulos h1–h4. Tira o que muda sem ser conteúdo (scripts, estilos,
 * menus, cabeçalho e rodapé do site). Título repetido ganha o número da vez ("Mudanças (2)").
 */
export function trechos(html: string): Trecho[] {
  const limpo = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|nav|header|footer|aside|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const partes = limpo.split(/<h[1-4]\b[^>]*>/i);
  const out: Trecho[] = [];
  const vistos = new Map<string, number>();
  const adicionar = (tituloBruto: string, corpo: string) => {
    const texto = textoPuro(corpo);
    if (!texto && !tituloBruto) return;
    let titulo = textoPuro(tituloBruto).slice(0, 300) || '(início)';
    const n = (vistos.get(titulo) ?? 0) + 1;
    vistos.set(titulo, n);
    if (n > 1) titulo = `${titulo} (${n})`;
    out.push({ titulo, hash: hash(`${titulo}\n${texto}`), texto });
  };
  adicionar('', partes[0] ?? '');
  for (const parte of partes.slice(1)) {
    const fim = parte.search(/<\/h[1-4]\s*>/i);
    adicionar(fim >= 0 ? parte.slice(0, fim) : '', fim >= 0 ? parte.slice(fim) : parte);
  }
  return out;
}

/** O que mudou entre a leitura anterior e a atual, trecho a trecho (pelo título). */
export function comparar(antes: Pick<Trecho, 'titulo' | 'hash'>[], depois: Trecho[]): Mudanca[] {
  const velhos = new Map(antes.map((t) => [t.titulo, t.hash]));
  const novos = new Set(depois.map((t) => t.titulo));
  const out: Mudanca[] = [];
  for (const t of depois) {
    const h = velhos.get(t.titulo);
    if (h === undefined) out.push({ titulo: t.titulo, mudanca: 'novo', hashAntes: null, hashDepois: t.hash, texto: t.texto });
    else if (h !== t.hash) out.push({ titulo: t.titulo, mudanca: 'alterado', hashAntes: h, hashDepois: t.hash, texto: t.texto });
  }
  for (const t of antes) if (!novos.has(t.titulo)) out.push({ titulo: t.titulo, mudanca: 'removido', hashAntes: t.hash, hashDepois: null, texto: null });
  return out;
}

export const hashDoConteudo = (ts: Trecho[]) => hash(ts.map((t) => t.hash).join('\n'));

const LIMITE_BYTES = 3 * 1024 * 1024;

/**
 * O endereço com o idioma que o Vigia pede (B3 do AG0; PS-87). Sem ele, o Google redireciona para a língua que o
 * pedido sugere (`?hl=zh-cn`) e a Meta responde na língua do lugar: a mesma página "mudava" inteira de uma leitura para
 * a outra (7.509 trechos numa página só, em produção, até 18/12/2026). Medido em 18/12/2026: com `hl=en` no Google e
 * `locale=en_US` na Meta, a página volta em inglês mesmo com o pedido em chinês. Vale também em cada redirecionamento:
 * o 301 da Meta tira a consulta.
 */
export function naLinguaDoVigia(url: string): string {
  const u = new URL(url);
  if (u.hostname === 'developers.google.com') u.searchParams.set('hl', 'en');
  else if (u.hostname === 'developers.facebook.com') u.searchParams.set('locale', 'en_US');
  return u.toString();
}

/** O idioma que a página declara no `<html lang>`; `null` quando ela não declara. */
export function idiomaDaPagina(html: string): string | null {
  const m = /<html\b[^>]*?\blang\s*=\s*["']?([A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{1,8})*)/i.exec(html.slice(0, 20_000));
  return m?.[1] ?? null;
}

/**
 * A página que declara outro idioma não conclui nada: vira falha de leitura (a base fica como estava, e três seguidas
 * viram o alerta da fonte). A que não declara segue.
 */
export function exigirIngles(html: string): void {
  const idioma = idiomaDaPagina(html);
  if (idioma && !/^en(?:$|[-_])/i.test(idioma)) throw new Error(`a página veio em outro idioma (${idioma})`);
}

/**
 * O que o Liame usa e aparece no texto (B3: avisar só do que usamos): a versão da API (`v25`, `v26.0`, `v1beta`) ou o id
 * do modelo de IA (também com a data no fim). O termo vale inteiro: `v1` não casa com `v19`, `v1.2` nem `v1beta`.
 * Busca por posição, sem montar expressão regular com o termo (o termo vem da configuração; nada de regex dinâmica).
 */
export function termosCitados(texto: string, termos: readonly string[]): string[] {
  const baixo = texto.toLowerCase();
  const achados: string[] = [];
  for (const termo of termos) {
    const t = termo.trim();
    if (!t) continue;
    const alvo = t.toLowerCase();
    for (let i = baixo.indexOf(alvo); i !== -1; i = baixo.indexOf(alvo, i + 1)) {
      // Antes: nem letra, nem número, nem ponto, nem hífen. Depois: nem letra, nem número, nem ".<número>".
      const antes = i > 0 ? baixo.charAt(i - 1) : '';
      const depois = baixo.slice(i + alvo.length, i + alvo.length + 2);
      if (/[a-z0-9.-]/.test(antes) || /^[a-z0-9]/.test(depois) || /^\.[0-9]/.test(depois)) continue;
      achados.push(t);
      break;
    }
  }
  return [...new Set(achados)];
}

/**
 * Baixa a página oficial: só https nos hosts do Vigia (também em cada redirecionamento, no máximo 3),
 * com tempo limite e teto de tamanho.
 */
export async function buscarPagina(url: string, tempoLimiteMs = 20_000): Promise<string> {
  let atual = url;
  for (let i = 0; i <= 3; i++) {
    const u = new URL(atual);
    if (u.protocol !== 'https:' || !HOSTS_DO_VIGIA.has(u.hostname) || u.username || u.password) throw new Error(`endereço fora do Vigia: ${u.hostname}`);
    const r = await fetch(naLinguaDoVigia(u.toString()), {
      redirect: 'manual',
      signal: AbortSignal.timeout(tempoLimiteMs),
      headers: { accept: 'text/html', 'accept-language': 'en-US,en;q=0.9', 'user-agent': 'LiameVigia/1.0' },
    });
    if (r.status >= 300 && r.status < 400) {
      const destino = r.headers.get('location');
      await r.body?.cancel();
      if (!destino) throw new Error(`redirecionamento sem destino (${r.status})`);
      atual = new URL(destino, u).toString();
      continue;
    }
    if (!r.ok) {
      await r.body?.cancel();
      throw new Error(`HTTP ${r.status}`);
    }
    const tamanho = Number(r.headers.get('content-length') ?? 0);
    if (tamanho > LIMITE_BYTES) {
      await r.body?.cancel();
      throw new Error('página grande demais');
    }
    const texto = await r.text();
    if (texto.length > LIMITE_BYTES) throw new Error('página grande demais');
    return texto;
  }
  throw new Error('redirecionamentos demais');
}
