import { defineConfig } from 'prisma/config';

// La herramienta local inyecta solo la conexión del migrador después de validarla.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env['DATABASE_MIGRATION_URL'] ?? '' },
});
