import { describe, expect, it, jest } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerStorageService } from '@nestjs/throttler';
import { SESION_AUTENTICADA } from '../common/tenant-context.js';
import { UsuarioThrottlerGuard } from './usuario-throttler.guard.js';

class RutaPrueba {
  obtener() {
    return undefined;
  }
}
const identidad = {
  usuario_id: '0199ab00-0000-7000-8000-000000000001',
  empresa_id: '0199ab00-0000-7000-8000-000000000002',
  membresia_id: '0199ab00-0000-7000-8000-000000000003',
  rol: 'vendedor' as const,
};

function contexto(peticion: object) {
  const header = jest.fn();
  return {
    header,
    contexto: {
      getType: () => 'http',
      getClass: () => RutaPrueba,
      getHandler: () => RutaPrueba.prototype.obtener,
      switchToHttp: () => ({ getRequest: () => peticion, getResponse: () => ({ header }) }),
    } as unknown as ExecutionContext,
  };
}

describe('límite por identidad verificada', () => {
  it('comparte el cupo del usuario entre IP y empresas sin bloquear el de otra cuenta', async () => {
    const storage = new ThrottlerStorageService();
    const guardia = new UsuarioThrottlerGuard(
      [{ ttl: 60_000, limit: 2 }],
      storage,
      new Reflector(),
    );
    await guardia.onModuleInit();
    try {
      for (const ip of ['192.0.2.1', '192.0.2.2']) {
        expect(
          await guardia.canActivate(
            contexto({ ip, headers: {}, [SESION_AUTENTICADA]: identidad }).contexto,
          ),
        ).toBe(true);
      }
      const bloqueado = contexto({
        ip: '192.0.2.3',
        headers: { 'x-user-id': 'otra-cuenta' },
        [SESION_AUTENTICADA]: { ...identidad, empresa_id: '0199ab00-0000-7000-8000-000000000009' },
      });
      await expect(guardia.canActivate(bloqueado.contexto)).rejects.toThrow(ThrottlerException);
      expect(bloqueado.header).toHaveBeenCalledWith('Retry-After', expect.any(Number));
      const otra = contexto({
        ip: '192.0.2.1',
        headers: {},
        [SESION_AUTENTICADA]: { ...identidad, usuario_id: '0199ab00-0000-7000-8000-000000000008' },
      });
      expect(await guardia.canActivate(otra.contexto)).toBe(true);
      expect(otra.header).toHaveBeenCalledWith('X-RateLimit-Usuario-Limit', 2);
    } finally {
      storage.onApplicationShutdown();
    }
  });

  it('no toma una identidad de cabeceras ni cuenta rutas públicas', async () => {
    const storage = new ThrottlerStorageService();
    const guardia = new UsuarioThrottlerGuard(
      [{ ttl: 60_000, limit: 1 }],
      storage,
      new Reflector(),
    );
    await guardia.onModuleInit();
    try {
      for (let i = 0; i < 3; i++)
        expect(
          await guardia.canActivate(
            contexto({
              ip: '192.0.2.1',
              headers: { authorization: 'Bearer no-verificado', 'x-user-id': identidad.usuario_id },
            }).contexto,
          ),
        ).toBe(true);
      expect(storage.storage.size).toBe(0);
    } finally {
      storage.onApplicationShutdown();
    }
  });
});
