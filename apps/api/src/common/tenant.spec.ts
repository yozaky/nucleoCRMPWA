import 'reflect-metadata';
import { describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { ClsService } from 'nestjs-cls';
import { Reflector } from '@nestjs/core';
import { EMPTY, lastValueFrom, of, throwError } from 'rxjs';
import type { Prisma } from '../generated/prisma/client.js';
import type { CupoUsuariosGratisService } from '../planes/cupo-usuarios-gratis.service.js';
import type { PrismaService } from './prisma.js';
import { SESION_AUTENTICADA, TenantContext } from './tenant-context.js';
import { TenantInterceptor } from './tenant.interceptor.js';
import { TransaccionLenta } from './transaccion-lenta.decorator.js';

const sesion = {
  usuario_id: '0192b2b3-0000-7000-8000-000000000001',
  empresa_id: '0192b2b3-0000-7000-8000-000000000002',
  membresia_id: '0192b2b3-0000-7000-8000-000000000003',
  rol: 'dueno' as const,
};

function preparar() {
  const consulta = jest.fn<(...argumentos: unknown[]) => Promise<unknown>>().mockResolvedValue([]);
  const db = { $queryRaw: consulta } as unknown as Prisma.TransactionClient;
  const transaction = jest
    .fn<
      (
        accion: (db: Prisma.TransactionClient) => Promise<unknown>,
        opciones?: unknown,
      ) => Promise<unknown>
    >()
    .mockImplementation((accion) => accion(db));
  const prisma = { cliente: { $transaction: transaction } } as unknown as PrismaService;
  const cls = new ClsService(new AsyncLocalStorage());
  const tenant = new TenantContext(cls, prisma);
  const conciliar = jest.fn<() => Promise<boolean>>().mockResolvedValue(false);
  return {
    tenant,
    db,
    consulta,
    transaction,
    interceptor: new TenantInterceptor(tenant, new Reflector(), {
      conciliar,
    } as unknown as CupoUsuariosGratisService),
    conciliar,
  };
}

/** Simula solo la parte del contexto HTTP usada por el interceptor. */
function contexto(peticion: object, tipo = 'http'): ExecutionContext {
  return {
    getType: () => tipo,
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => peticion }),
  } as unknown as ExecutionContext;
}

describe('contexto transaccional de empresa', () => {
  it('confirma la conciliación antes de procesar un rechazo de sesión', async () => {
    const { interceptor, transaction, conciliar } = preparar();
    conciliar.mockResolvedValueOnce(true);
    const handle = jest.fn(() => throwError(() => new UnauthorizedException()));
    await expect(
      lastValueFrom(interceptor.intercept(contexto({ [SESION_AUTENTICADA]: sesion }), { handle })),
    ).rejects.toThrow(UnauthorizedException);
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(conciliar).toHaveBeenCalledTimes(1);
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('rechaza acceso fuera de una transacción sin recurrir al cliente base', () => {
    const { tenant, transaction } = preparar();
    expect(() => tenant.db).toThrow(UnauthorizedException);
    expect(() => tenant.sesion).toThrow(UnauthorizedException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    null,
    {},
    { ...sesion, empresa_id: 'invalida' },
    { ...sesion, rol: 'administrador' },
    { ...sesion, token: 'secreto' },
  ])('rechaza una sesión malformada sin abrir transacción', async (identidad) => {
    const { tenant, transaction } = preparar();
    await expect(tenant.ejecutar(identidad, async () => undefined)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(transaction).not.toHaveBeenCalled();
  });

  it('parametriza la empresa con alcance local antes de exponer el cliente', async () => {
    const { tenant, db, consulta, transaction } = preparar();
    await tenant.ejecutar(sesion, async () => {
      // set_config de empresa y después SET LOCAL timezone='UTC'.
      expect(consulta).toHaveBeenCalledTimes(2);
      expect(consulta.mock.calls[0]?.[0]).toEqual([
        "SELECT set_config('app.empresa_id', ",
        ', true)',
      ]);
      expect(consulta.mock.calls[0]?.[1]).toBe(sesion.empresa_id);
      expect(consulta.mock.calls[1]?.[0]).toEqual(["SET LOCAL timezone = 'UTC'"]);
      expect(tenant.db).toBe(db);
      expect(tenant.sesion).toEqual(sesion);
      expect(Object.isFrozen(tenant.sesion)).toBe(true);
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(() => tenant.db).toThrow(UnauthorizedException);
  });

  it('usa el techo base de 15 segundos sin marca y extiende con la marca de ruta lenta', async () => {
    const { tenant, interceptor, transaction } = preparar();
    await tenant.ejecutar(sesion, async () => undefined);
    // Sin marca: la transacción conservó el techo base.
    expect(transaction.mock.calls[0]?.[1]).toEqual({
      maxWait: 5000,
      timeout: 15000,
      isolationLevel: 'ReadCommitted',
    });
    const sinMarca = contexto({ [SESION_AUTENTICADA]: sesion });
    await lastValueFrom(interceptor.intercept(sinMarca, { handle: () => of(undefined) }));
    expect(transaction.mock.calls[1]?.[1]).toEqual({
      maxWait: 5000,
      timeout: 15000,
      isolationLevel: 'ReadCommitted',
    });
    // Con la marca del decorador en un manejador estable: el techo se extiende.
    class RutaLenta {
      @TransaccionLenta(60000)
      accion(): void {}
    }
    const manejadorMarcado = RutaLenta.prototype.accion;
    const conMarca = {
      getType: () => 'http',
      getHandler: () => manejadorMarcado,
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => ({ [SESION_AUTENTICADA]: sesion }) }),
    } as unknown as ExecutionContext;
    await lastValueFrom(interceptor.intercept(conMarca, { handle: () => of(undefined) }));
    expect(transaction.mock.calls[2]?.[1]).toEqual({
      maxWait: 5000,
      timeout: 60000,
      isolationLevel: 'ReadCommitted',
    });
  });

  it('reutiliza la transacción en llamadas anidadas con la misma sesión', async () => {
    const { tenant, transaction } = preparar();
    await tenant.ejecutar(sesion, async () =>
      tenant.ejecutar(sesion, async () => {
        expect(tenant.sesion.empresa_id).toBe(sesion.empresa_id);
      }),
    );
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('impide sustituir empresa, usuario, membresía o rol en una operación anidada', async () => {
    const { tenant, transaction } = preparar();
    await tenant.ejecutar(sesion, async () => {
      for (const clave of ['empresa_id', 'usuario_id', 'membresia_id'] as const) {
        await expect(
          tenant.ejecutar(
            { ...sesion, [clave]: '0192b2b3-0000-7000-8000-000000000099' },
            async () => undefined,
          ),
        ).rejects.toThrow(ForbiddenException);
      }
      await expect(
        tenant.ejecutar({ ...sesion, rol: 'contador' }, async () => undefined),
      ).rejects.toThrow(ForbiddenException);
    });
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('propaga el error para revertir y elimina el contexto heredado', async () => {
    const { tenant } = preparar();
    const error = new Error('Error sintético.');
    let liberar: () => void = () => {
      throw new Error('La barrera de prueba no está preparada.');
    };
    const barrera = new Promise<void>((resolver) => {
      liberar = resolver;
    });
    let lecturaDiferida: Promise<Prisma.TransactionClient> | undefined;
    await expect(
      tenant.ejecutar(sesion, async () => {
        // El callback hereda el mismo almacén asíncrono y no puede conservar el cliente.
        lecturaDiferida = (async () => {
          await barrera;
          return tenant.db;
        })();
        throw error;
      }),
    ).rejects.toBe(error);
    expect(lecturaDiferida).toBeDefined();
    const comprobacion = expect(lecturaDiferida).rejects.toThrow(UnauthorizedException);
    liberar();
    await comprobacion;
    expect(() => tenant.db).toThrow(UnauthorizedException);
  });
});

describe('interceptor de empresa', () => {
  it('ignora empresas recibidas por JSON, ruta o cabecera cuando no hay sesión', async () => {
    const { interceptor, transaction } = preparar();
    const peticion = {
      body: { empresa_id: sesion.empresa_id },
      params: { empresa_id: sesion.empresa_id },
      headers: { 'x-empresa-id': sesion.empresa_id },
    };
    expect(
      await lastValueFrom(
        interceptor.intercept(contexto(peticion), { handle: () => of('público') }),
      ),
    ).toBe('público');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('se suscribe al controlador dentro de la transacción y espera su salida', async () => {
    const { interceptor, tenant, transaction } = preparar();
    const handle = jest.fn(() => {
      expect(tenant.sesion).toEqual(sesion);
      return of('resultado');
    });
    const salida = interceptor.intercept(contexto({ [SESION_AUTENTICADA]: sesion }), { handle });
    expect(transaction).not.toHaveBeenCalled();
    expect(await lastValueFrom(salida)).toBe('resultado');
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('no confirma si el controlador o un interceptor interno falla', async () => {
    const { interceptor } = preparar();
    const error = new Error('Fallo de prueba.');
    await expect(
      lastValueFrom(
        interceptor.intercept(contexto({ [SESION_AUTENTICADA]: sesion }), {
          handle: () => throwError(() => error),
        }),
      ),
    ).rejects.toBe(error);
  });

  it('tolera una respuesta sin contenido y no envuelve otros transportes', async () => {
    const { interceptor, transaction } = preparar();
    expect(
      await lastValueFrom(
        interceptor.intercept(contexto({ [SESION_AUTENTICADA]: sesion }), { handle: () => EMPTY }),
      ),
    ).toBeUndefined();
    expect(
      await lastValueFrom(
        interceptor.intercept(contexto({}, 'rpc'), { handle: () => of('trabajo') }),
      ),
    ).toBe('trabajo');
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
