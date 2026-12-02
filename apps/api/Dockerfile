# Plantilla de compilación; no publica ni ejecuta migraciones.
FROM node:22.20.0-bookworm-slim AS compilacion
ARG NU_REVISION
WORKDIR /workspace
RUN echo '[Núcleo Docker] 5 % estimado. Preparando herramientas de compilación.' \
 && corepack enable && corepack prepare pnpm@11.25.0 --activate
ENV CI=true SIMPLE_GIT_HOOKS=0 SKIP_INSTALL_SIMPLE_GIT_HOOKS=1
COPY . .
RUN echo '[Núcleo Docker] 20 % estimado. Instalando dependencias.' \
 && pnpm install --frozen-lockfile
RUN echo '[Núcleo Docker] 45 % estimado. Generando el cliente de Prisma.' \
 && pnpm db:generate \
 && echo '[Núcleo Docker] 60 % estimado. Compilando el código compartido y la API.' \
 && pnpm --filter api... --fail-if-no-match build
RUN echo '[Núcleo Docker] 80 % estimado. Empacando la API y sus dependencias de producción.' \
 && pnpm --filter api deploy --legacy --prod /salida

FROM node:22.20.0-bookworm-slim AS ejecucion
ENV NODE_ENV=production PORT=3000 STORAGE_DIR=/datos/archivos
WORKDIR /app
RUN mkdir -p /datos/archivos && chown -R node:node /app /datos
COPY --from=compilacion --chown=node:node /salida/ ./
RUN echo '[Núcleo Docker] 95 % estimado. Imagen ensamblada. Pendiente de exportar.'
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
