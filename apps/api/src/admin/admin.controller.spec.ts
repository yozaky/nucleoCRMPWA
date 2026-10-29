import { describe, expect, it, jest } from '@jest/globals';
import type { Request } from 'express';
import type { AdminCambiarPlan, AdminCambiarPlanRespuesta } from 'shared';
import type { DatosAuditoria } from '../common/bitacora.service.js';
import { AdminController } from './admin.controller.js';
import type { AdminService } from './admin.service.js';

describe('AdminController', () => {
  it('delega cambiarPlan al AdminService con los datos de auditoría', async () => {
    const respuestaEsperada: AdminCambiarPlanRespuesta = {
      empresa_id: '0199ab00-0000-7000-8000-000000000010',
      suscripcion_id: '0199ab00-0000-7000-8000-000000000020',
      plan_anterior: 'gratis',
      plan_nuevo: 'negocio',
      capacidades: ['crm', 'ventas', 'inventario'],
      limites: {
        usuarios: 8,
        clientes: 2000,
        productos: 2000,
        archivos_mb: 1000,
      },
      cambiado_en: '2026-10-29T12:00:00.000Z',
    };

    const cambiarPlanMock = jest
      .fn<
        (entrada: AdminCambiarPlan, datos?: DatosAuditoria) => Promise<AdminCambiarPlanRespuesta>
      >()
      .mockResolvedValue(respuestaEsperada);

    const adminService = {
      cambiarPlan: cambiarPlanMock,
    } as unknown as AdminService;

    const controlador = new AdminController(adminService);

    const body: AdminCambiarPlan = {
      empresa_id: '0199ab00-0000-7000-8000-000000000010',
      plan_clave: 'negocio',
      motivo: 'Ampliación autorizada',
    };

    const peticion = {
      socket: { remoteAddress: '127.0.0.1' },
      id: '0199ab00-0000-7000-8000-000000000099',
    } as unknown as Request;

    const res = await controlador.cambiarPlan(body, peticion);

    expect(cambiarPlanMock).toHaveBeenCalledWith(
      body,
      expect.objectContaining({
        ip_truncada: '127.0.0.0/24',
        request_id: '0199ab00-0000-7000-8000-000000000099',
      }),
    );
    expect(res).toEqual(respuestaEsperada);
  });
});
