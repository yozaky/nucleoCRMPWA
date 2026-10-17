import type { Request } from 'express';
import {
  BitacoraService,
  datosAuditoria,
  truncarIp,
  type EventoAuditoria,
} from './bitacora.service.js';
import type { TenantContext } from './tenant-context.js';
import type { Prisma } from '../generated/prisma/client.js';

describe('minimización de IP en auditoría', () => {
  it.each([
    ['192.0.2.187', '192.0.2.0/24'],
    ['127.0.0.1', '127.0.0.0/24'],
    ['::ffff:192.0.2.187', '192.0.2.0/24'],
    ['::ffff:c000:2bb', '192.0.2.0/24'],
    ['2001:db8:abcd:ffff:1234:5678:9abc:def0', '2001:db8:abcd::/48'],
    ['2001:DB8::1234', '2001:db8:0::/48'],
    ['::1', '0:0:0::/48'],
    ['fe80::1234%eth0', 'fe80:0:0::/48'],
  ])('trunca %s sin conservar la dirección de dispositivo', (entrada, esperado) => {
    expect(truncarIp(entrada)).toBe(esperado);
  });

  it.each([
    undefined,
    '',
    'correo@ejemplo.invalid',
    '192.0.2.2:1234',
    '[::1]',
    ' 127.0.0.1',
    '999.2.3.4',
  ])('descarta una dirección inválida: %s', (entrada) => {
    expect(truncarIp(entrada)).toBeNull();
  });

  it('usa el socket y el identificador del servidor, sin confiar en las cabeceras recibidas', () => {
    const id = '12345678-1234-4123-8123-123456789abc';
    const peticion = {
      socket: { remoteAddress: '192.0.2.123' },
      id,
      headers: { 'x-forwarded-for': '198.51.100.123', 'x-request-id': 'texto privado' },
    } as unknown as Request;
    expect(datosAuditoria(peticion)).toEqual({ ip_truncada: '192.0.2.0/24', request_id: id });
  });
});

describe('campos expresamente permitidos en cambios de auditoría', () => {
  it('rechaza datos personales y secretos en lugar de copiar objetos arbitrarios', () => {
    const crear = jest.fn();
    const db = { bitacoraAuditoria: { create: crear } } as unknown as Prisma.TransactionClient;
    const servicio = new BitacoraService({} as TenantContext);
    const actor = { empresa_id: 'empresa', usuario_id: 'usuario', membresia_id: 'membresia' };
    for (const clave of ['correo', 'nombre', 'password', 'token', 'refresh_token']) {
      const evento = {
        accion: 'actualizar',
        entidad_tipo: 'membresia',
        cambios: {
          antes: null,
          despues: {
            rol: 'vendedor',
            estado: 'activa',
            alcance_datos: 'propios',
            puede_cobrar: false,
            version: 1,
            [clave]: 'dato privado',
          },
        },
      } as unknown as EventoAuditoria;
      expect(() => servicio.registrarEnTransaccion(db, actor, evento)).toThrow();
    }
    expect(crear).not.toHaveBeenCalled();
  });
});
