import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// Um Google local para o post no Perfil da Empresa (A6, Z5): os `localPosts` da My Business API v4, como a referência
// oficial os descreve (lida em 07/12/2026; base de conhecimento §2.2): `POST …/v4/accounts/{a}/locations/{l}/localPosts`
// volta o `LocalPost` gravado (com `name`, `state`, `searchUrl` e `createTime`); `GET …/localPosts?pageSize=` volta a
// lista (`localPosts`), o mais novo primeiro; `DELETE …/localPosts/{p}` volta o objeto vazio e, para o que não existe,
// o 404 NOT_FOUND das APIs do Google. O teste escolhe como cada chamada responde. Nenhuma chamada sai da máquina.

/** Como uma chamada responde: bem, com a permissão recusada, fora do ar, ou (o criar) gravando e caindo antes de responder. */
export type RespostaDoPost = 'ok' | 'recusa' | 'fora' | 'cai-depois-de-gravar';

export type PostGravado = {
  name: string;
  summary: string;
  languageCode?: string;
  topicType?: string;
  media?: unknown;
  callToAction?: unknown;
  state: string;
  searchUrl: string;
  createTime: string;
};

type Visto = { metodo: string; caminho: string; busca: URLSearchParams; autorizacao?: string; corpo?: unknown };

const RECUSA = { status: 403, corpo: { error: { code: 403, status: 'PERMISSION_DENIED', message: 'The caller does not have permission' } } };
const FORA = { status: 503, corpo: { error: { code: 503, status: 'UNAVAILABLE', message: 'The service is currently unavailable' } } };
const NAO_ACHOU = { status: 404, corpo: { error: { code: 404, status: 'NOT_FOUND', message: 'Requested entity was not found.' } } };

export class PostsDoPerfilDeMentira {
  base = '';
  readonly vistos: Visto[] = [];
  /** Os posts de cada loja (`accounts/{a}/locations/{l}`), do mais antigo para o mais novo. */
  readonly posts = new Map<string, PostGravado[]>();
  criar: RespostaDoPost = 'ok';
  listar: RespostaDoPost = 'ok';
  apagar: RespostaDoPost = 'ok';
  /** A situação com que o Google devolve o post criado (`LIVE`, `PROCESSING` ou `REJECTED`). */
  estado = 'LIVE';
  /** O endereço na busca que o Google devolve (por padrão, um da busca local do Google). */
  endereco: (id: string) => string = (id) => `https://local.google.com/place?id=4242&use=posts&lpsid=${id}`;
  private servidor: Server | null = null;
  private sequencia = 0;

  async subir(): Promise<void> {
    this.servidor = createServer((req, res) => {
      let texto = '';
      req.on('data', (c: Buffer) => {
        texto += c.toString('utf8');
      });
      req.on('end', () => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const corpo = texto ? (JSON.parse(texto) as unknown) : undefined;
        this.vistos.push({ metodo: req.method ?? '', caminho: url.pathname, busca: url.searchParams, autorizacao: req.headers.authorization, ...(corpo === undefined ? {} : { corpo }) });
        const r = this.responder(req.method ?? '', url.pathname, corpo);
        res.writeHead(r.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(r.corpo));
      });
    });
    const servidor = this.servidor;
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    this.base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  }

  async fechar(): Promise<void> {
    const servidor = this.servidor;
    if (servidor) await new Promise((ok) => servidor.close(ok));
  }

  /** Volta ao padrão entre um teste e outro. */
  limpar(): void {
    this.vistos.length = 0;
    this.posts.clear();
    this.criar = 'ok';
    this.listar = 'ok';
    this.apagar = 'ok';
    this.estado = 'LIVE';
    this.endereco = (id) => `https://local.google.com/place?id=4242&use=posts&lpsid=${id}`;
  }

  /** Os pedidos de criar post que chegaram ao Google, com o corpo de cada um. */
  criados(): Visto[] {
    return this.vistos.filter((v) => v.metodo === 'POST' && v.caminho.endsWith('/localPosts'));
  }

  /** As leituras da lista de posts (a conferência de "já saiu"). */
  listas(): Visto[] {
    return this.vistos.filter((v) => v.metodo === 'GET' && v.caminho.endsWith('/localPosts'));
  }

  /** Os pedidos de apagar que chegaram ao Google. */
  apagados(): Visto[] {
    return this.vistos.filter((v) => v.metodo === 'DELETE');
  }

  private responder(metodo: string, caminho: string, corpo: unknown): { status: number; corpo: unknown } {
    const m = /^\/v4\/(accounts\/\d+\/locations\/\d+)\/localPosts(?:\/([A-Za-z0-9_-]+))?$/.exec(caminho);
    if (!m) return NAO_ACHOU;
    const loja = m[1]!;
    const id = m[2];
    const daLoja = this.posts.get(loja) ?? [];
    if (metodo === 'POST' && !id) {
      if (this.criar === 'recusa') return RECUSA;
      if (this.criar === 'fora') return FORA;
      const pedido = (corpo ?? {}) as Record<string, unknown>;
      if (typeof pedido.summary !== 'string' || pedido.topicType !== 'STANDARD') {
        return { status: 400, corpo: { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Request contains an invalid argument' } } };
      }
      this.sequencia += 1;
      const novoId = `${Date.now()}${this.sequencia}`;
      const gravado: PostGravado = {
        name: `${loja}/localPosts/${novoId}`,
        summary: pedido.summary,
        languageCode: pedido.languageCode as string | undefined,
        topicType: pedido.topicType,
        media: pedido.media,
        callToAction: pedido.callToAction,
        state: this.estado,
        searchUrl: this.endereco(novoId),
        createTime: new Date().toISOString(),
      };
      this.posts.set(loja, [...daLoja, gravado]);
      if (this.criar === 'cai-depois-de-gravar') return FORA;
      return { status: 200, corpo: gravado };
    }
    if (metodo === 'GET' && !id) {
      if (this.listar === 'recusa') return RECUSA;
      if (this.listar === 'fora') return FORA;
      return { status: 200, corpo: { localPosts: [...daLoja].reverse() } };
    }
    if (metodo === 'DELETE' && id) {
      if (this.apagar === 'recusa') return RECUSA;
      if (this.apagar === 'fora') return FORA;
      const nome = `${loja}/localPosts/${id}`;
      if (!daLoja.some((p) => p.name === nome)) return NAO_ACHOU;
      this.posts.set(
        loja,
        daLoja.filter((p) => p.name !== nome),
      );
      return { status: 200, corpo: {} };
    }
    return NAO_ACHOU;
  }
}
