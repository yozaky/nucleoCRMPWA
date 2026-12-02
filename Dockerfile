# syntax=docker/dockerfile:1

# Compila y arranca solo la API (NestJS) del monorepo.
# No ejecuta migraciones ni pruebas: las migraciones se corren aparte con
# DATABASE_MIGRATION_URL y los scripts del repositorio (docs/README de infra).
# Requiere BuildKit (--mount=type=cache), que ya es el builder por omision en
# Docker moderno.

# Version de Node de ambas etapas, en un solo lugar. "22.23" recibe los parches
# de esa version al reconstruir; para fijar uno exacto usa p. ej. 22.23.1. Debe
# respetar el rango de engines del package.json. Se puede cambiar con
# --build-arg NODE_VERSION=...
ARG NODE_VERSION=22.23
# Revisión del build: Dokploy la puede pasar como argumento de construcción
# (--build-arg NU_REVISION=$(git rev-parse HEAD)) o por REVISION.txt del
# comando pre-despliegue. La salud de la API y su arranque muestran esta revisión
# para saber qué corre el contenedor. ARG global aquí; ENV dentro de la etapa
# (un ENV antes del primer FROM invalida el Dockerfile completo).
ARG NU_REVISION

FROM node:${NODE_VERSION}-bookworm-slim AS compilacion
ARG NU_REVISION
ENV NU_REVISION=${NU_REVISION}
# openssl lo usa el CLI de Prisma al generar el cliente; ca-certificates ya
# viene en la imagen base y lo necesita corepack para las descargas.
RUN echo '[Núcleo Docker] 5 % estimado. Preparando herramientas de compilación.' \
 && apt-get update -y \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV CI=true \
    SIMPLE_GIT_HOOKS=0 \
    SKIP_INSTALL_SIMPLE_GIT_HOOKS=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# La version de pnpm sale de "packageManager" en package.json: corepack la
# descarga en el primer uso, asi no hay que repetirla aqui.
RUN corepack enable
WORKDIR /workspace

# Solo manifiestos primero: si no cambia el lockfile, la capa de instalacion
# queda en cache. El lockfile conoce los tres workspaces: hacen falta todos,
# aunque solo se compile la API.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/app/package.json apps/app/
COPY packages/shared/package.json packages/shared/
# El almacen de pnpm (su ruta por omision para root) va en una cache de
# BuildKit: si cambia el lockfile solo se descargan los paquetes nuevos.
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    echo '[Núcleo Docker] 20 % estimado. Instalando dependencias.' \
 && pnpm install --frozen-lockfile

# Genera el cliente Prisma (TypeScript en src/generated/prisma), compila
# shared y api (el filtro api... incluye sus dependencias) y empaca en /salida
# solo las dependencias de produccion de la API con shared ya inyectado.
# "pnpm deploy" toma los paquetes del almacen y la cache no queda en las capas,
# por eso se monta de nuevo aqui.
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    echo '[Núcleo Docker] 45 % estimado. Generando el cliente de Prisma.' \
 && pnpm db:generate \
 && echo '[Núcleo Docker] 60 % estimado. Compilando el código compartido y la API.' \
 && pnpm --filter api... --fail-if-no-match build \
 && echo '[Núcleo Docker] 80 % estimado. Empacando la API y sus dependencias de producción.' \
 && pnpm --filter api deploy --legacy --prod /salida

FROM node:${NODE_VERSION}-bookworm-slim AS ejecucion
# tini hace de PID 1: reenvia SIGTERM/SIGINT a node aunque la app no los
# maneje y recoge procesos huerfanos. openssl no hace falta: en runtime el
# cliente Prisma usa el driver pg (sin motor Rust).
RUN apt-get update -y \
 && apt-get install -y --no-install-recommends tini \
 && rm -rf /var/lib/apt/lists/*
# HOST 0.0.0.0 es tambien el valor por omision del entorno en produccion; se
# deja explicito para que el contenedor nunca escuche solo en localhost.
# STORAGE_DIR apunta a un directorio writable fuera de /app.
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    STORAGE_DIR=/datos/archivos
WORKDIR /app
RUN mkdir -p /datos/archivos && chown -R node:node /app /datos
COPY --from=compilacion --chown=node:node /salida/ ./
RUN echo '[Núcleo Docker] 95 % estimado. Imagen ensamblada. Pendiente de exportar.'
USER node
EXPOSE 3000
# Ruta de salud publica (prefijo global api/v1, ver common/configurar-http.ts).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||'3000')+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
ENTRYPOINT ["tini", "--"]
CMD ["node", "dist/main.js"]
