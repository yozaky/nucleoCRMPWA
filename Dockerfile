# Compila y arranca solo la API (NestJS) del monorepo.
# No ejecuta migraciones ni pruebas: las migraciones se corren aparte con
# DATABASE_MIGRATION_URL y los scripts del repositorio (docs/README de infra).

FROM node:22.20.0-bookworm-slim AS compilacion
# openssl lo usa el CLI de Prisma al generar el cliente; ca-certificates ya
# viene en la imagen base y lo necesita corepack para las descargas.
RUN apt-get update -y \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV CI=true \
    SIMPLE_GIT_HOOKS=0 \
    SKIP_INSTALL_SIMPLE_GIT_HOOKS=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# La version de pnpm esta fijada en package.json (packageManager).
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
WORKDIR /workspace

# Solo manifiestos primero: si no cambia el lockfile, la capa de instalacion
# queda en cache. El lockfile conoce los tres workspaces: hacen falta todos,
# aunque solo se compile la API.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/app/package.json apps/app/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile

# Genera el cliente Prisma (TypeScript en src/generated/prisma), compila
# shared y api (el filtro api... incluye sus dependencias) y empaca en /salida
# solo las dependencias de produccion de la API con shared ya inyectado.
COPY . .
RUN pnpm db:generate \
 && pnpm --filter api... --fail-if-no-match build \
 && pnpm --filter api deploy --legacy --prod /salida

FROM node:22.20.0-bookworm-slim AS ejecucion
# En runtime el cliente Prisma usa el driver pg (sin motor Rust): no hace
# falta openssl. HOST 0.0.0.0 es tambien el valor por omision del entorno en
# produccion; se deja explicito para que el contenedor nunca escuche solo en
# localhost. STORAGE_DIR apunta a un directorio writable fuera de /app.
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    STORAGE_DIR=/datos/archivos
WORKDIR /app
RUN mkdir -p /datos/archivos && chown -R node:node /app /datos
COPY --from=compilacion --chown=node:node /salida/ ./
USER node
EXPOSE 3000
# Ruta de salud publica (prefijo global api/v1, ver common/configurar-http.ts).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e 'fetch("http://127.0.0.1:"+(process.env.PORT||"3000")+"/api/v1/health").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'
CMD ["node", "dist/main.js"]
