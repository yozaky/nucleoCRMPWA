import { describe, expect, it, jest } from '@jest/globals';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import {
  SESION_AUTENTICADA,
  SESION_TOKEN_ID,
  type TenantContext,
} from '../common/tenant-context.js';
import type { Prisma } from '../generated/prisma/client.js';
import { Autenticado, Publico } from './jwt-auth.guard.js';
import { TenantGuard } from './tenant.guard.js';
import { SesionVigenteInterceptor } from './sesion-vigente.interceptor.js';

const identidad = {
  usuario_id: '0199ab00-0000-7000-8000-000000000001',
  empresa_id: '0199ab00-0000-7000-8000-000000000002',
  membresia_id: '0199ab00-0000-7000-8000-000000000003',
  rol: 'dueno' as const,
};
const sesionId = '0199ab00-0000-7000-8000-000000000004';
class Protegido {}
Autenticado()(Protegido);
class RutaPublica {}
Publico()(RutaPublica);

function preparar(peticion: object, protegido = true, tipo = 'http') {
  const buscarSesion = jest
    .fn<(consulta: unknown) => Promise<unknown>>()
    .mockResolvedValue({ id: sesionId });
  const buscarMembresia = jest
    .fn<(consulta: unknown) => Promise<unknown>>()
    .mockResolvedValue({ id: identidad.membresia_id });
  const db = {
    sesion: { findFirst: buscarSesion },
    membresia: { findFirst: buscarMembresia },
  } as unknown as Prisma.TransactionClient;
  const tenant = { sesion: identidad, db } as unknown as TenantContext;
  const interceptor = new SesionVigenteInterceptor(
    tenant,
    new Reflector(),
    new TenantGuard(tenant),
  );
  const contexto = {
    getType: () => tipo,
    getHandler: () => () => undefined,
    getClass: () => (protegido ? Protegido : RutaPublica),
    switchToHttp: () => ({ getRequest: () => peticion }),
  } as unknown as ExecutionContext;
  const siguiente = { handle: jest.fn(() => of('resultado')) };
  return { interceptor, contexto, siguiente, buscarSesion, buscarMembresia };
}

describe('vigencia de sesión dentro de la transacción', () => {
  it('permite rutas públicas sin consultar la base', async () => {
    const p = preparar({}, false);
    expect(await lastValueFrom(p.interceptor.intercept(p.contexto, p.siguiente))).toBe('resultado');
    expect(p.buscarSesion).not.toHaveBeenCalled();
  });

  it('omite transportes distintos de HTTP', async () => {
    const p = preparar({}, true, 'ws');
    expect(await lastValueFrom(p.interceptor.intercept(p.contexto, p.siguiente))).toBe('resultado');
    expect(p.buscarSesion).not.toHaveBeenCalled();
  });

  it.each([{}, { [SESION_AUTENTICADA]: identidad }, { [SESION_TOKEN_ID]: sesionId }])(
    'una ruta protegida exige identidad e id de token: %j',
    (peticion) => {
      const p = preparar(peticion);
      expect(() => p.interceptor.intercept(p.contexto, p.siguiente)).toThrow(UnauthorizedException);
      expect(p.siguiente.handle).not.toHaveBeenCalled();
    },
  );

  it('espera ambas comprobaciones antes de ejecutar el controlador', async () => {
    const p = preparar({ [SESION_AUTENTICADA]: identidad, [SESION_TOKEN_ID]: sesionId });
    const salida = p.interceptor.intercept(p.contexto, p.siguiente);
    expect(p.siguiente.handle).not.toHaveBeenCalled();
    expect(await lastValueFrom(salida)).toBe('resultado');
    expect(p.buscarSesion).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: sesionId,
          usuario_id: identidad.usuario_id,
          empresa_id: identidad.empresa_id,
          usada_en: null,
          revocada_en: null,
        }),
      }),
    );
    expect(p.buscarMembresia).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: identidad.membresia_id,
          usuario_id: identidad.usuario_id,
          empresa_id: identidad.empresa_id,
          estado: 'activa',
        }),
      }),
    );
  });

  it.each(['sesion', 'membresia'])(
    'un fallo de %s impide ejecutar el controlador',
    async (tipo) => {
      const p = preparar({ [SESION_AUTENTICADA]: identidad, [SESION_TOKEN_ID]: sesionId });
      (tipo === 'sesion' ? p.buscarSesion : p.buscarMembresia).mockResolvedValue(null);
      await expect(lastValueFrom(p.interceptor.intercept(p.contexto, p.siguiente))).rejects.toThrow(
        UnauthorizedException,
      );
      expect(p.siguiente.handle).not.toHaveBeenCalled();
    },
  );
});
