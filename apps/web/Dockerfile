# syntax=docker/dockerfile:1.7
# Imagem do webapp (Next 16, saída standalone). Contexto: raiz do repositório.
#   docker build -f apps/web/Dockerfile -t liame-web --build-arg NEXT_PUBLIC_API_URL=https://api.exemplo .

# Base fixada por digest (a mesma do servidor: Node 24.24.0, bookworm-slim, de 09/12/2026; a versão é a do `.nvmrc`,
# e o job `imagem` do CI confere).
FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
ENV CI=true TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
# pnpm 12 é nativo: o script de instalação DELE troca o marcador pelo binário da plataforma (ERR-017).
# Os scripts das dependências do projeto continuam desligados (V9, LIC-079).
RUN npm install --global pnpm@12.30.1
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --ignore-scripts
# Endereço público da API, fixado no build (o navegador fala direto com ela; docs/configuracao.md).
ARG NEXT_PUBLIC_API_URL=
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
RUN pnpm turbo run build --filter=@liame/web...

FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS runtime
# A base de 21/10/2026 já traz o perl-base 5.36.0-7+deb12u4 (o passo que o subia à mão saiu; security-model.md §9).
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
# O standalone traz o servidor e só as dependências rastreadas; estáticos e public vão ao lado.
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
# public/ não vai no standalone: a LIA 3D (public/lia, montado no build) é servida daqui.
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
# O npm que vem na base só serve para montar: na imagem que vai para o ar ele é peça a mais, sem uso.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
