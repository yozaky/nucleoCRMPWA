import { describe, expect, it, jest } from '@jest/globals';
import { ProblemException } from '../common/problem-details.filter.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { DerechosService } from '../planes/derechos.service.js';
import type { LimitesService } from '../planes/limites.service.js';
import type { CupoUsuariosGratisService } from '../planes/cupo-usuarios-gratis.service.js';
import type { OperadorPlanesGuard } from './admin.guard.js';
import { AdminService } from './admin.service.js';

describe('AdminService.cambiarPlan', () => {
  const sesionOperador = {
    usuario_id: '0199ab00-0000-7000-8000-000000000001',
    empresa_id: '0199ab00-0000-7000-8000-000000000002',
    membresia_id: '0199ab00-0000-7000-8000-000000000003',
    rol: 'dueno' as const,
  };

  const empresaDestinoId = '0199ab00-0000-7000-8000-000000000010';
  const suscripcionId = '0199ab00-0000-7000-8000-000000000020';
  const planAnteriorId = '0199ab00-0000-7000-8000-000000000030';
  const planNuevoId = '0199ab00-0000-7000-8000-000000000031';

  function preparar(
    opciones: {
      planExiste?: boolean;
      empresaExiste?: boolean;
      suscripcionExiste?: boolean;
      planAnteriorClave?: 'gratis' | 'inicio' | 'negocio' | 'crece';
    } = {},
  ) {
    const {
      planExiste = true,
      empresaExiste = true,
      suscripcionExiste = true,
      planAnteriorClave = 'gratis',
    } = opciones;

    const queryRawMock = jest.fn<() => Promise<unknown>>().mockResolvedValue([]);
    const planFindUniqueMock = jest.fn<() => Promise<unknown>>().mockResolvedValue(
      planExiste
        ? {
            id: planNuevoId,
            clave: 'negocio',
          }
        : null,
    );

    const empresaFindFirstMock = jest.fn<() => Promise<unknown>>().mockResolvedValue(
      empresaExiste
        ? {
            id: empresaDestinoId,
            estado: 'activa',
          }
        : null,
    );

    const suscripcionFindFirstMock = jest.fn<() => Promise<unknown>>().mockResolvedValue(
      suscripcionExiste
        ? {
            id: suscripcionId,
            empresa_id: empresaDestinoId,
            plan_id: planAnteriorId,
            plan: { clave: planAnteriorClave },
            estado: 'activa',
            periodo_actual_fin: null,
          }
        : null,
    );

    const suscripcionUpdateMock = jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({
      id: suscripcionId,
      actualizado_en: new Date('2026-10-29T12:00:00.000Z'),
    });

    const bitacoraCreateMock = jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({
      id: 1n,
    });

    const db = {
      $queryRaw: queryRawMock,
      plan: { findUnique: planFindUniqueMock },
      empresa: { findFirst: empresaFindFirstMock },
      intentoPagoStripe: { findFirst: jest.fn<() => Promise<null>>().mockResolvedValue(null) },
      suscripcion: {
        findFirst: suscripcionFindFirstMock,
        update: suscripcionUpdateMock,
      },
      bitacoraAuditoria: { create: bitacoraCreateMock },
    };

    const tenant = {
      sesion: sesionOperador,
      db,
    } as unknown as TenantContext;

    const derechos = {
      enTransaccion: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        capacidades: [
          'crm',
          'ventas',
          'inventario',
          'crm_avanzado',
          'cotizacion_pdf',
          'importar_excel',
          'panel',
          'contador',
        ],
        limites: {
          usuarios: 8,
          clientes: 2000,
          productos: 2000,
          archivos_mb: 1000,
        },
      }),
    } as unknown as DerechosService;

    const guard = {
      exigir: jest.fn<(usuarioId: string) => void>(),
    };

    const limites = { bloquearEnTransaccion: jest.fn<() => Promise<void>>() };
    const cupoGratis = { conciliar: jest.fn<() => Promise<boolean>>().mockResolvedValue(false) };
    const servicio = new AdminService(
      tenant,
      derechos,
      guard as unknown as OperadorPlanesGuard,
      limites as unknown as LimitesService,
      cupoGratis as unknown as CupoUsuariosGratisService,
    );

    return {
      servicio,
      guard,
      derechos,
      db,
      queryRawMock,
      suscripcionUpdateMock,
      bitacoraCreateMock,
    };
  }

  it('exige autorización del usuario de la sesión', async () => {
    const { servicio, guard } = preparar();
    await servicio.cambiarPlan({
      empresa_id: empresaDestinoId,
      plan_clave: 'negocio',
      motivo: 'Ampliación solicitada por el cliente',
    });
    expect(guard.exigir).toHaveBeenCalledTimes(1);
    expect(guard.exigir).toHaveBeenCalledWith(sesionOperador.usuario_id);
  });

  it('deniega antes de consultar el plan o cambiar de empresa', async () => {
    const { servicio, guard, db } = preparar();
    guard.exigir.mockImplementation(() => {
      throw new ProblemException(403, 'SIN_PERMISO', 'Operación sin autorización.');
    });
    await expect(
      servicio.cambiarPlan({
        empresa_id: empresaDestinoId,
        plan_clave: 'negocio',
        motivo: 'Prueba de autorización',
      }),
    ).rejects.toThrow(ProblemException);
    expect(db.plan.findUnique).not.toHaveBeenCalled();
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });

  it('cambia el plan exitosamente y retorna capacidades y límites actualizados', async () => {
    const { servicio, queryRawMock, suscripcionUpdateMock, bitacoraCreateMock, derechos } =
      preparar();

    const resultado = await servicio.cambiarPlan({
      empresa_id: empresaDestinoId,
      plan_clave: 'negocio',
      motivo: 'Ampliación comercial',
    });

    expect(queryRawMock).toHaveBeenCalled();
    expect(suscripcionUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: suscripcionId, empresa_id: empresaDestinoId },
        data: expect.objectContaining({
          plan_id: planNuevoId,
          estado: 'activa',
          gracia_hasta: null,
          cancelar_al_final: false,
        }),
      }),
    );

    expect(bitacoraCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          empresa_id: empresaDestinoId,
          accion: 'cambio_plan',
          entidad_tipo: 'suscripcion',
          entidad_id: suscripcionId,
          cambios: expect.objectContaining({
            plan_anterior: 'gratis',
            plan_nuevo: 'negocio',
            motivo: 'Ampliación comercial',
            operador_usuario_id: sesionOperador.usuario_id,
          }),
        }),
      }),
    );

    expect(derechos.enTransaccion).toHaveBeenCalled();
    expect(resultado).toEqual({
      empresa_id: empresaDestinoId,
      suscripcion_id: suscripcionId,
      plan_anterior: 'gratis',
      plan_nuevo: 'negocio',
      capacidades: [
        'crm',
        'ventas',
        'inventario',
        'crm_avanzado',
        'cotizacion_pdf',
        'importar_excel',
        'panel',
        'contador',
      ],
      limites: {
        usuarios: 8,
        clientes: 2000,
        productos: 2000,
        archivos_mb: 1000,
      },
      cambiado_en: '2026-10-29T12:00:00.000Z',
    });
  });

  it('falla con 404 si el plan no existe', async () => {
    const { servicio } = preparar({ planExiste: false });
    await expect(
      servicio.cambiarPlan({
        empresa_id: empresaDestinoId,
        plan_clave: 'negocio',
        motivo: 'Motivo válido',
      }),
    ).rejects.toThrow(ProblemException);
    await servicio
      .cambiarPlan({
        empresa_id: empresaDestinoId,
        plan_clave: 'negocio',
        motivo: 'Motivo válido',
      })
      .catch((err: ProblemException) => {
        expect(err.getStatus()).toBe(404);
        expect(err.getResponse()).toMatchObject({ code: 'NO_ENCONTRADO' });
      });
  });

  it('falla con 404 si la empresa no existe', async () => {
    const { servicio } = preparar({ empresaExiste: false });
    await expect(
      servicio.cambiarPlan({
        empresa_id: empresaDestinoId,
        plan_clave: 'negocio',
        motivo: 'Motivo válido',
      }),
    ).rejects.toThrow(ProblemException);
    await servicio
      .cambiarPlan({
        empresa_id: empresaDestinoId,
        plan_clave: 'negocio',
        motivo: 'Motivo válido',
      })
      .catch((err: ProblemException) => {
        expect(err.getStatus()).toBe(404);
        expect(err.getResponse()).toMatchObject({ code: 'NO_ENCONTRADO' });
      });
  });

  it('falla con 404 si la empresa no cuenta con suscripción activa', async () => {
    const { servicio } = preparar({ suscripcionExiste: false });
    await expect(
      servicio.cambiarPlan({
        empresa_id: empresaDestinoId,
        plan_clave: 'negocio',
        motivo: 'Motivo válido',
      }),
    ).rejects.toThrow(ProblemException);
    await servicio
      .cambiarPlan({
        empresa_id: empresaDestinoId,
        plan_clave: 'negocio',
        motivo: 'Motivo válido',
      })
      .catch((err: ProblemException) => {
        expect(err.getStatus()).toBe(404);
        expect(err.getResponse()).toMatchObject({ code: 'NO_ENCONTRADO' });
      });
  });
});
