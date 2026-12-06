import type { INestApplication } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum.js';
import { ModulesContainer, NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { buildOpenApiDocument } from '../src/openapi.js';
import { configureApp } from '../src/setup.js';

type Schema = { $ref?: string; type?: string; properties?: Record<string, Schema>; required?: string[] };

describe('OpenAPI 3.1 gerado dos schemas Zod', () => {
  let app: INestApplication;
  let doc: ReturnType<typeof buildOpenApiDocument>;

  const resolve = (s: Schema | undefined): Schema | undefined =>
    s?.$ref ? (doc.components?.schemas?.[s.$ref.split('/').pop() ?? ''] as Schema) : s;

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    doc = buildOpenApiDocument(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('declara a versão 3.1.0', () => {
    expect(doc.openapi).toBe('3.1.0');
  });

  it('usa o prefixo /v1 e deixa /health de fora', () => {
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(['/health', '/v1/brands']));
    expect(Object.keys(doc.paths).some((p) => p.includes('spike'))).toBe(false);
  });

  it('reflete o corpo da rota a partir do Zod', () => {
    const body = doc.paths['/v1/brands']?.post?.requestBody;
    const schema = resolve(body && 'content' in body ? (body.content['application/json']?.schema as Schema) : undefined);
    expect(schema?.properties?.name?.type).toBe('string');
    expect(schema?.required).toContain('name');
  });

  it('reflete a resposta a partir do Zod', () => {
    const created = doc.paths['/v1/brands']?.post?.responses?.['201'];
    const schema = resolve(created && 'content' in created ? (created.content?.['application/json']?.schema as Schema) : undefined);
    expect(Object.keys(schema?.properties ?? {})).toEqual(expect.arrayContaining(['id', 'name', 'archived_at']));
  });

  // ERR-279: o `.optional()` do esquema do `@Body` não chega ao contrato (o gerador marca todo corpo `required: true`), e o
  // SDK gerado dele cobra o corpo de quem chama sem corpo. Toda rota cujo esquema do corpo aceita "sem corpo" precisa do
  // `@ApiBody({ required: false })`. A regra vale para todas: o teste pergunta ao próprio esquema se aceita `undefined`.
  it('o corpo que o esquema deixa opcional sai opcional no contrato', async () => {
    type Validar = (valor: unknown) => { issues?: unknown } | Promise<{ issues?: unknown }>;
    type ArgDaRota = { schema?: { '~standard'?: { validate: Validar } } };
    const classes = new Map<string, object>();
    for (const modulo of app.get(ModulesContainer).values()) {
      for (const embrulho of modulo.controllers.values()) {
        if (embrulho.metatype) classes.set(embrulho.metatype.name, embrulho.metatype);
      }
    }
    const opcionais: string[] = [];
    const obrigatoriosNoContrato: string[] = [];
    for (const [caminho, item] of Object.entries(doc.paths)) {
      for (const [verbo, operacao] of Object.entries(item ?? {})) {
        const op = operacao as { operationId?: string; requestBody?: { required?: boolean } };
        const id = op.operationId ?? '';
        const corte = id.indexOf('_');
        const classe = corte > 0 ? classes.get(id.slice(0, corte)) : undefined;
        if (!classe) continue;
        const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, classe, id.slice(corte + 1)) ?? {}) as Record<string, ArgDaRota>;
        for (const [chave, arg] of Object.entries(args)) {
          const validar = arg.schema?.['~standard']?.validate;
          if (Number(chave.split(':')[0]) !== RouteParamtypes.BODY || !validar) continue;
          const resultado = await validar(undefined);
          if (resultado.issues) continue;
          opcionais.push(`${verbo} ${caminho}`);
          if (op.requestBody?.required !== false) obrigatoriosNoContrato.push(`${verbo} ${caminho}`);
        }
      }
    }
    expect(opcionais).toContain('post /v1/content/plans/{id}/items/{itemId}/remove');
    expect(obrigatoriosNoContrato).toEqual([]);
  });
});
