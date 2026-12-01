# Plantilla de compilación; no publica ni ejecuta migraciones.
FROM node:22.20.0-bookworm-slim AS compilacion
ARG NU_REVISION
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
ENV CI=true SIMPLE_GIT_HOOKS=0 SKIP_INSTALL_SIMPLE_GIT_HOOKS=1
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm db:generate && pnpm --filter api... --fail-if-no-match build
RUN pnpm --filter api deploy --legacy --prod /salida

FROM node:22.20.0-bookworm-slim AS ejecucion
ENV NODE_ENV=production PORT=3000 STORAGE_DIR=/datos/archivos
WORKDIR /app
RUN mkdir -p /datos/archivos && chown -R node:node /app /datos
COPY --from=compilacion --chown=node:node /salida/ ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
