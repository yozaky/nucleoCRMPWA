import { describe, expect, it, jest } from '@jest/globals';
import { CatalogoSyncService } from './catalogo-sync.service.js';
import type { ConsultaLector } from './lectores-sync.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { Prisma } from '../generated/prisma/client.js';

const consulta: ConsultaLector = {
  desde: null,
  hasta: '2026-10-18T12:00:00.123456Z',
  marca: null,
  id: null,
  limit: 50,
  bootstrap: true,
};

describe('proyección SQL de catálogo para sync', () => {
  it.each([false, true])(
    'solo selecciona costo si el permiso vigente lo concede: %s',
    async (costos) => {
      const query = jest.fn<(...args: unknown[]) => Promise<unknown[]>>().mockResolvedValue([]);
      const tenant = {
        sesion: { empresa_id: '0199b4f8-0000-7000-8000-000000000001' },
        db: { $queryRaw: query },
      } as unknown as TenantContext;
      await new CatalogoSyncService(tenant).productos(consulta, costos);
      const columnas = query.mock.calls[0]?.[1] as Prisma.Sql;
      expect(/\bcosto\b/.test(columnas.sql)).toBe(costos);
      expect(columnas.sql).not.toMatch(/SELECT \*/);
      expect(query.mock.calls[0]).toContain(tenant.sesion.empresa_id);
      expect(query.mock.calls[0]).toContain(consulta.hasta);
    },
  );
});
