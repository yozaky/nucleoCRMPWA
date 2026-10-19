import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { isIP } from 'node:net';
import { z } from 'zod';
import { ALCANCES, ESTADOS_MEMBRESIA, ROLES, bitacoraListaRespuestaSchema } from 'shared';
import type { BitacoraAuditoria, BitacoraConsulta } from 'shared';
import type { Prisma } from '../generated/prisma/client.js';
import { TenantContext, type IdentidadSesion } from './tenant-context.js';

const estadoMembresiaSchema = z.strictObject({
  rol: z.enum(ROLES),
  estado: z.enum(ESTADOS_MEMBRESIA),
  alcance_datos: z.enum(ALCANCES),
  puede_cobrar: z.boolean(),
  version: z.int().positive(),
});
export type EstadoMembresiaAuditoria = z.infer<typeof estadoMembresiaSchema>;
const cambiosMembresiaSchema = z.strictObject({
  antes: estadoMembresiaSchema.nullable(),
  despues: estadoMembresiaSchema.nullable(),
});
export interface EventoAuditoria {
  accion: BitacoraAuditoria['accion'];
  entidad_tipo: string;
  entidad_id?: string | undefined;
  cambios?: z.infer<typeof cambiosMembresiaSchema> | undefined;
}
export interface DatosAuditoria {
  ip_truncada: string | null;
  request_id: string | null;
}
type ActorAuditoria = Pick<IdentidadSesion, 'empresa_id' | 'usuario_id'> & {
  membresia_id: string | null;
  dispositivo_id?: string | null | undefined;
};

/** Reduce IPv4 a /24 e IPv6 a /48; nunca conserva el identificador completo del dispositivo. */
export function truncarIp(ip: string | undefined): string | null {
  if (!ip) return null;
  const direccion = ip.split('%')[0] ?? '';
  const tipo = isIP(direccion);
  if (ip.includes('%') && tipo !== 6) return null;
  if (tipo === 4) return `${direccion.split('.').slice(0, 3).join('.')}.0/24`;
  if (tipo !== 6) return null;
  let ipv6 = direccion;
  if (ipv6.includes('.')) {
    const ultimo = ipv6.lastIndexOf(':');
    const bytes = ipv6
      .slice(ultimo + 1)
      .split('.')
      .map(Number);
    const [a = 0, b = 0, c = 0, d = 0] = bytes;
    ipv6 = `${ipv6.slice(0, ultimo)}:${(a * 256 + b).toString(16)}:${(c * 256 + d).toString(16)}`;
  }
  const [izquierda = '', derecha] = ipv6.split('::');
  const antes = izquierda ? izquierda.split(':') : [];
  const despues = derecha ? derecha.split(':') : [];
  const partes =
    derecha === undefined
      ? antes
      : [...antes, ...Array<string>(8 - antes.length - despues.length).fill('0'), ...despues];
  const valores = partes.map((valor) => Number.parseInt(valor, 16));
  if (valores.slice(0, 5).every((valor) => valor === 0) && valores[5] === 65535) {
    const alto = valores[6] ?? 0;
    const bajo = valores[7] ?? 0;
    return `${alto >> 8}.${alto & 255}.${bajo >> 8}.0/24`;
  }
  return `${valores
    .slice(0, 3)
    .map((valor) => valor.toString(16))
    .join(':')}::/48`;
}

export function datosAuditoria(peticion: Request): DatosAuditoria {
  return {
    // No confía en X-Forwarded-For: el proxy de producción se configurará explícitamente en T9.4.
    ip_truncada: truncarIp(peticion.socket.remoteAddress),
    request_id:
      typeof peticion.id === 'string' && /^[a-f\d-]{36}$/i.test(peticion.id) ? peticion.id : null,
  };
}

@Injectable()
export class BitacoraService {
  constructor(private readonly tenant: TenantContext) {}

  /** Altas masivas del servidor: lista cerrada, solo identificadores y campos técnicos. */
  async registrarCreaciones(
    entidad: 'cliente' | 'producto',
    ids: readonly string[],
    datos: DatosAuditoria,
  ): Promise<void> {
    const { empresa_id, usuario_id, membresia_id } = this.tenant.sesion;
    for (let i = 0; i < ids.length; i += 200)
      await this.tenant.db.bitacoraAuditoria.createMany({
        data: ids.slice(i, i + 200).map((id) => ({
          empresa_id,
          usuario_id,
          creado_por: membresia_id,
          accion: 'crear',
          entidad_tipo: entidad,
          entidad_id: id,
          ip_truncada: datos.ip_truncada,
          request_id: datos.request_id,
        })),
      });
  }

  registrar(evento: EventoAuditoria, datos: DatosAuditoria, dispositivoId?: string | null) {
    return this.registrarEnTransaccion(
      this.tenant.db,
      { ...this.tenant.sesion, dispositivo_id: dispositivoId },
      evento,
      datos,
    );
  }

  registrarEnTransaccion(
    db: Prisma.TransactionClient,
    actor: ActorAuditoria,
    evento: EventoAuditoria,
    datos: DatosAuditoria = { ip_truncada: null, request_id: null },
  ) {
    // La lista explícita impide copiar cuerpo, query, correo, nombre o tokens accidentalmente.
    const cambios = evento.cambios ? cambiosMembresiaSchema.parse(evento.cambios) : undefined;
    return db.bitacoraAuditoria.create({
      data: {
        empresa_id: actor.empresa_id,
        usuario_id: actor.usuario_id,
        creado_por: actor.membresia_id,
        dispositivo_id: actor.dispositivo_id ?? null,
        accion: evento.accion,
        entidad_tipo: evento.entidad_tipo,
        entidad_id: evento.entidad_id ?? null,
        ...(cambios ? { cambios } : {}),
        ip_truncada: datos.ip_truncada,
        request_id: datos.request_id,
      },
      select: { id: true },
    });
  }

  /** Solo para autenticación pública: usuario comprobado por token, nunca tomado del cuerpo. */
  async registrarParaUsuarioEnTransaccion(
    db: Prisma.TransactionClient,
    usuarioId: string,
    evento: EventoAuditoria,
    datos?: DatosAuditoria,
  ) {
    const accesos = await db.accesoMembresia.findMany({
      where: { usuario_id: usuarioId },
      orderBy: { membresia_id: 'asc' },
    });
    for (const acceso of accesos) {
      await db.$queryRaw`SELECT set_config('app.empresa_id',${acceso.empresa_id},true)`;
      const miembro = await db.membresia.findFirst({
        where: { empresa_id: acceso.empresa_id, id: acceso.membresia_id, usuario_id: usuarioId },
        select: { id: true },
      });
      if (miembro)
        await this.registrarEnTransaccion(
          db,
          {
            empresa_id: acceso.empresa_id,
            usuario_id: usuarioId,
            membresia_id: miembro.id,
          },
          evento,
          datos,
        );
    }
  }

  async estadoMembresia(db: Prisma.TransactionClient, empresaId: string, id: string) {
    const fila = await db.membresia.findFirst({
      where: { empresa_id: empresaId, id },
      select: {
        rol: { select: { clave: true } },
        estado: true,
        alcance_datos: true,
        puede_cobrar: true,
        version: true,
      },
    });
    if (!fila) return null;
    return estadoMembresiaSchema.parse({ ...fila, rol: fila.rol.clave });
  }

  async listar(consulta: BitacoraConsulta) {
    const filas = await this.tenant.db.bitacoraAuditoria.findMany({
      where: {
        empresa_id: this.tenant.sesion.empresa_id,
        ...(consulta.cursor ? { id: { lt: BigInt(consulta.cursor) } } : {}),
        ...(consulta.accion ? { accion: consulta.accion } : {}),
        ...(consulta.entidad_tipo ? { entidad_tipo: consulta.entidad_tipo } : {}),
        ...(consulta.entidad_id ? { entidad_id: consulta.entidad_id } : {}),
        ...(consulta.usuario_id ? { usuario_id: consulta.usuario_id } : {}),
        ...(consulta.desde || consulta.hasta
          ? {
              ocurrio_en: {
                ...(consulta.desde ? { gte: new Date(consulta.desde) } : {}),
                ...(consulta.hasta ? { lte: new Date(consulta.hasta) } : {}),
              },
            }
          : {}),
      },
      orderBy: { id: 'desc' },
      take: consulta.limit + 1,
    });
    const pagina = filas.slice(0, consulta.limit);
    return bitacoraListaRespuestaSchema.parse({
      datos: pagina.map((fila) => ({
        ...fila,
        id: fila.id.toString(),
        creado_en: fila.creado_en.toISOString(),
        actualizado_en: fila.actualizado_en.toISOString(),
        ocurrio_en: fila.ocurrio_en.toISOString(),
      })),
      siguiente_cursor:
        filas.length > consulta.limit ? (pagina.at(-1)?.id.toString() ?? null) : null,
    });
  }
}
