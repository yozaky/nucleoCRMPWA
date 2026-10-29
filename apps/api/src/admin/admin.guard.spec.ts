import { describe, expect, it, jest } from '@jest/globals';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { of, lastValueFrom } from 'rxjs';
import { ProblemException } from '../common/problem-details.filter.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { AutorizacionService } from '../auth/autorizacion.service.js';
import { RolSistema, RolSistemaGuard, RolSistemaInterceptor } from './admin.guard.js';

class ControladorPrueba {
  @RolSistema()
  metodoProtegido() {}

  metodoSinAnotacion() {}
}

describe('RolSistemaGuard y RolSistemaInterceptor', () => {
  function crearContexto(
    metodo: () => void,
    rol: { es_sistema: boolean; empresa_id: string | null } | null = {
      es_sistema: true,
      empresa_id: null,
    },
    conPermiso = true,
  ) {
    const sesion = {
      usuario_id: '0199ab00-0000-7000-8000-000000000001',
      empresa_id: '0199ab00-0000-7000-8000-000000000002',
      membresia_id: '0199ab00-0000-7000-8000-000000000003',
      rol: 'dueno' as const,
    };

    const db = {
      membresia: {
        findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue(
          rol
            ? {
                id: sesion.membresia_id,
                rol: { es_sistema: rol.es_sistema, empresa_id: rol.empresa_id },
              }
            : null,
        ),
      },
    };

    const tenant = {
      sesion,
      db,
    } as unknown as TenantContext;

    const autorizacion = {
      exigir: jest.fn<() => Promise<void>>().mockImplementation(async () => {
        if (!conPermiso) {
          throw new ProblemException(
            403,
            'SIN_PERMISO',
            'No tienes permiso para realizar esta operación.',
          );
        }
      }),
    } as unknown as AutorizacionService;

    const reflector = new Reflector();
    const guard = new RolSistemaGuard(reflector, tenant, autorizacion);
    const interceptor = new RolSistemaInterceptor(guard);

    const execContext = {
      getType: () => 'http',
      getClass: () => ControladorPrueba,
      getHandler: () => metodo,
      switchToHttp: () => ({
        getRequest: () => ({}),
      }),
    } as unknown as ExecutionContext;

    return { guard, interceptor, execContext, db, autorizacion };
  }

  it('permite el acceso si el rol es de sistema y tiene plan.administrar', async () => {
    const { guard, execContext } = crearContexto(ControladorPrueba.prototype.metodoProtegido);
    await expect(guard.canActivate(execContext)).resolves.toBe(true);
  });

  it('rechaza con 403 si no tiene permiso plan.administrar', async () => {
    const { guard, execContext } = crearContexto(
      ControladorPrueba.prototype.metodoProtegido,
      { es_sistema: true, empresa_id: null },
      false,
    );
    await expect(guard.canActivate(execContext)).rejects.toThrow(ProblemException);
    await guard.canActivate(execContext).catch((err: ProblemException) => {
      expect(err.getStatus()).toBe(403);
      expect(err.getResponse()).toMatchObject({ code: 'SIN_PERMISO' });
    });
  });

  it('rechaza con 403 si el rol no es de sistema (es_sistema: false)', async () => {
    const { guard, execContext } = crearContexto(
      ControladorPrueba.prototype.metodoProtegido,
      { es_sistema: false, empresa_id: '0199ab00-0000-7000-8000-000000000002' },
      true,
    );
    await expect(guard.canActivate(execContext)).rejects.toThrow(ProblemException);
    await guard.canActivate(execContext).catch((err: ProblemException) => {
      expect(err.getStatus()).toBe(403);
      expect(err.getResponse()).toMatchObject({ code: 'SIN_PERMISO' });
    });
  });

  it('rechaza con 403 si el rol de sistema tiene empresa_id no nulo', async () => {
    const { guard, execContext } = crearContexto(
      ControladorPrueba.prototype.metodoProtegido,
      { es_sistema: true, empresa_id: '0199ab00-0000-7000-8000-000000000002' },
      true,
    );
    await expect(guard.canActivate(execContext)).rejects.toThrow(ProblemException);
    await guard.canActivate(execContext).catch((err: ProblemException) => {
      expect(err.getStatus()).toBe(403);
      expect(err.getResponse()).toMatchObject({ code: 'SIN_PERMISO' });
    });
  });

  it('rechaza con 403 si no se encuentra la membresía', async () => {
    const { guard, execContext } = crearContexto(
      ControladorPrueba.prototype.metodoProtegido,
      null,
      true,
    );
    await expect(guard.canActivate(execContext)).rejects.toThrow(ProblemException);
    await guard.canActivate(execContext).catch((err: ProblemException) => {
      expect(err.getStatus()).toBe(403);
      expect(err.getResponse()).toMatchObject({ code: 'SIN_PERMISO' });
    });
  });

  it('el interceptor ejecuta canActivate del guard', async () => {
    const { interceptor, execContext } = crearContexto(ControladorPrueba.prototype.metodoProtegido);
    const callHandler: CallHandler = {
      handle: () => of('resultado_controlador'),
    };
    const res = await lastValueFrom(interceptor.intercept(execContext, callHandler));
    expect(res).toBe('resultado_controlador');
  });
});
