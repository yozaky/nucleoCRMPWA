import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../common/tenant-context.js';
import {
  crearId,
  actividadPosicionSchema,
  lineaTiempoRespuestaSchema,
  idSchema,
  textoSchema,
  type ActividadCrear,
  type LineaTiempoConsulta,
} from 'shared';
import { z } from 'zod';
import type { Actividad } from '../generated/prisma/client.js';
import { ClienteRelacionesService } from '../clientes/cliente-relaciones.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { datosActividad } from './actividad-respuesta.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { ClienteReglasService } from '../clientes/cliente-reglas.service.js';
@Injectable()
export class ActividadesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly relaciones: ClienteRelacionesService,
    private readonly bitacora: BitacoraService,
    private readonly autorizacion: AutorizacionService,
    private readonly derechos: DerechosService,
    private readonly clientes: ClienteReglasService,
  ) {}
  async crear(
    cliente_id: string,
    e: ActividadCrear,
    auditoria: DatosAuditoria,
    id = crearId(),
    dispositivo_id: string | null = null,
  ) {
    await this.relaciones.autorizarEscritura(cliente_id);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const creada = await this.tenant.db.actividad.createMany({
      data: {
        id,
        empresa_id,
        cliente_id,
        autor_id: membresia_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
        tipo: e.tipo,
        resumen: e.resumen,
        ocurrio_en: new Date(),
      },
      skipDuplicates: true,
    });
    if (creada.count !== 1)
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'La actividad ya está registrada.');
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'actividad', entidad_id: id },
      auditoria,
      dispositivo_id,
    );
    return datosActividad(
      await this.tenant.db.actividad.findUniqueOrThrow({
        where: { empresa_id_id: { empresa_id, id } },
      }),
    );
  }
  async localizarManual(id: string) {
    await this.clientes.autorizarEscritura();
    const fila = await this.tenant.db.actividad.findFirst({
      where: {
        empresa_id: this.tenant.sesion.empresa_id,
        id,
        tipo: { in: ['llamada', 'whatsapp', 'correo', 'visita'] },
      },
      select: { cliente_id: true },
    });
    if (!fila) throw new NotFoundException();
    await this.relaciones.autorizarEscritura(fila.cliente_id);
    return fila.cliente_id;
  }
  async listar(cliente_id: string, consulta: LineaTiempoConsulta) {
    await this.relaciones.autorizarConsulta(cliente_id);
    let posicion: { fecha: string; id: string } | null = null;
    if (consulta.cursor) {
      try {
        posicion = actividadPosicionSchema.parse(
          JSON.parse(Buffer.from(consulta.cursor, 'base64url').toString('utf8')),
        );
      } catch {
        throw new ProblemException(
          400,
          'VALIDACION',
          'Actualiza la línea de tiempo para volver a consultar.',
        );
      }
    }
    const { empresa_id } = this.tenant.sesion;
    const perfil = await this.autorizacion.perfil();
    const derechos = await this.derechos.vigentes();
    const op = perfil.permisos.find((p) => p.clave === 'crm.oportunidades');
    const ventas = perfil.permisos.find((p) => p.clave === 'ventas.ver');
    const oportunidadDisponible = !!op && derechos.capacidades.includes('crm_avanzado');
    const documentoDisponible = !!ventas && derechos.capacidades.includes('ventas');
    const { membresia_id } = this.tenant.sesion;
    const fecha = posicion?.fecha ?? null;
    const id = posicion?.id ?? null;
    const filas = await this.tenant.db.$queryRaw<
      Array<Actividad & { marca: string }>
    >`SELECT a.*,to_char(a.ocurrio_en AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca FROM actividad a
      WHERE a.empresa_id=${empresa_id}::uuid AND a.cliente_id=${cliente_id}::uuid
      AND (a.tipo IN ('llamada','whatsapp','correo','visita')
        OR (a.tipo='cambio_etapa' AND ${oportunidadDisponible}::boolean AND EXISTS(SELECT 1 FROM oportunidad o WHERE o.empresa_id=a.empresa_id AND o.id=a.ref_id AND o.cliente_id=a.cliente_id AND o.eliminado_en IS NULL AND (NOT ${op?.alcance === 'propios'}::boolean OR o.responsable_id=${membresia_id}::uuid)))
        OR (a.tipo='documento' AND ${documentoDisponible}::boolean AND (NOT ${ventas?.alcance === 'propios'}::boolean OR a.autor_id=${membresia_id}::uuid OR (a.autor_id IS NULL AND ((a.ref_tipo='cotizacion' AND EXISTS(SELECT 1 FROM cotizacion cv WHERE cv.empresa_id=a.empresa_id AND cv.id=a.ref_id AND cv.cliente_id=a.cliente_id AND cv.eliminado_en IS NULL AND cv.vendedor_id=${membresia_id}::uuid)) OR (a.ref_tipo='pedido' AND EXISTS(SELECT 1 FROM pedido pv WHERE pv.empresa_id=a.empresa_id AND pv.id=a.ref_id AND pv.cliente_id=a.cliente_id AND pv.eliminado_en IS NULL AND pv.vendedor_id=${membresia_id}::uuid)) OR (a.ref_tipo='nota_venta' AND EXISTS(SELECT 1 FROM nota_venta nv WHERE nv.empresa_id=a.empresa_id AND nv.id=a.ref_id AND nv.cliente_id=a.cliente_id AND nv.eliminado_en IS NULL AND nv.vendedor_id=${membresia_id}::uuid)))))))
      AND (${fecha}::timestamptz IS NULL OR (a.ocurrio_en,a.id)>(${fecha}::timestamptz,${id}::uuid))
      ORDER BY a.ocurrio_en,a.id LIMIT ${consulta.limit + 1}`;
    const pagina = filas.slice(0, consulta.limit);
    const ultima = pagina.at(-1);
    return lineaTiempoRespuestaSchema.parse({
      datos: pagina.map(datosActividad),
      siguiente_cursor:
        filas.length > consulta.limit && ultima
          ? Buffer.from(JSON.stringify({ fecha: ultima.marca, id: ultima.id })).toString(
              'base64url',
            )
          : null,
    });
  }
  /** Solo lo invocan comandos de documentos autorizados, dentro de su misma transacción. */
  documento(
    cliente_id: string,
    ref_tipo: 'cotizacion' | 'pedido' | 'nota_venta',
    ref_id: string,
    resumen: string,
  ) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    return this.tenant.db.actividad.create({
      data: {
        empresa_id,
        cliente_id: idSchema.parse(cliente_id),
        autor_id: membresia_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
        tipo: 'documento',
        resumen: textoSchema.trim().min(1).parse(resumen),
        ref_tipo: z.enum(['cotizacion', 'pedido', 'nota_venta']).parse(ref_tipo),
        ref_id: idSchema.parse(ref_id),
        ocurrio_en: new Date(),
      },
    });
  }
  cambioEtapa(cliente_id: string, oportunidad_id: string, anterior: string, nueva: string) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    return this.tenant.db.actividad.create({
      data: {
        empresa_id,
        cliente_id,
        autor_id: membresia_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
        tipo: 'cambio_etapa',
        resumen: `Cambió de ${anterior} a ${nueva}.`,
        ref_tipo: 'oportunidad',
        ref_id: oportunidad_id,
        ocurrio_en: new Date(),
      },
    });
  }
}
