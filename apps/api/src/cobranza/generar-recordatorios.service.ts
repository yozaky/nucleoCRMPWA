import { Injectable } from '@nestjs/common';
import { crearId, fechaCalendarioEmpresa, fechasVencimientoAviso, tipoAvisoCobro } from 'shared';
import { PrismaService } from '../common/prisma.js';
import { DerechosService } from '../planes/derechos.service.js';
import { mensajeRecordatorio } from './mensaje-recordatorio.js';
import {
  LOTE_RECORDATORIOS,
  trabajoRecordatoriosSchema,
  type ResultadoRecordatorios,
} from './recordatorios-contrato.js';
@Injectable()
export class GenerarRecordatoriosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly derechos: DerechosService,
  ) {}
  async procesar(entrada: unknown, instante = new Date()): Promise<ResultadoRecordatorios> {
    const trabajo = trabajoRecordatoriosSchema.safeParse(entrada),
      vacio: ResultadoRecordatorios = { revisadas: 0, creadas: 0, cursor: null };
    if (!trabajo.success) return vacio;
    if (!Number.isFinite(instante.getTime())) throw new Error('El reloj de cobranza no es válido.');
    const { empresa_id, fecha, cursor } = trabajo.data;
    return this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT set_config('app.empresa_id',${empresa_id},true)`;
        const bloqueo = await db.$queryRaw<
          Array<{ id: string }>
        >`SELECT id FROM empresa WHERE id=${empresa_id}::uuid AND estado='activa' FOR SHARE`;
        if (!bloqueo.length) return vacio;
        const empresa = await db.empresa.findUniqueOrThrow({
          where: { id: empresa_id },
          select: { zona_horaria: true, nombre_comercial: true },
        });
        // Un trabajo atrasado no crea mensajes para un día que ya terminó.
        if (fechaCalendarioEmpresa(instante, empresa.zona_horaria) !== fecha) return vacio;
        const d = await this.derechos.enTransaccion(db, empresa_id);
        if (d.modo !== 'escritura' || !d.capacidades.includes('ventas')) return vacio;
        const config = await db.configCobranza.findUniqueOrThrow({ where: { empresa_id } });
        // Un cambio de hora o zona también rige para trabajos que ya estaban en la cola.
        const hora = config.hora_aviso.toISOString().slice(11, 19);
        const relojes = await db.$queryRaw<Array<{ lista: boolean }>>`SELECT
          (${instante}::timestamptz AT TIME ZONE ${empresa.zona_horaria})::time >= ${hora}::time lista`;
        if (!relojes[0]?.lista) return vacio;
        const fechas = fechasVencimientoAviso(fecha, config.dias_recordatorio);
        if (!fechas.length) return vacio;
        const plantilla = await db.plantillaMensaje.findFirst({
          where: {
            empresa_id,
            clave: 'cobro',
            canal: 'whatsapp',
            activa: true,
            eliminado_en: null,
          },
          select: { texto: true, activa: true, eliminado_en: true },
        });
        if (!plantilla) return vacio;
        const notas = await db.notaVenta.findMany({
          where: {
            empresa_id,
            estado: 'emitida',
            eliminado_en: null,
            saldo: { gt: 0 },
            fecha_vencimiento: { in: fechas.map((f) => new Date(f + 'T00:00:00Z')) },
            ...(cursor ? { id: { gt: cursor } } : {}),
            cliente: {
              is: {
                eliminado_en: null,
                bloqueado_en: null,
                anonimizado_en: null,
                acepta_contacto: true,
              },
            },
          },
          orderBy: { id: 'asc' },
          take: LOTE_RECORDATORIOS,
          select: {
            id: true,
            cliente_id: true,
            vendedor_id: true,
            folio: true,
            estado: true,
            saldo: true,
            moneda: true,
            fecha_vencimiento: true,
          },
        });
        const ahora = new Date();
        const personas = await db.membresia.findMany({
          where: {
            empresa_id,
            estado: 'activa',
            eliminado_en: null,
            desde: { lte: ahora },
            OR: [{ hasta: null }, { hasta: { gt: ahora } }],
            usuario: { is: { estado: 'activo' } },
            rol: {
              is: {
                es_sistema: true,
                empresa_id: null,
                clave: { in: ['dueno', 'caja_almacen', 'vendedor'] },
              },
            },
          },
          orderBy: { id: 'asc' },
          select: {
            id: true,
            usuario_id: true,
            puede_cobrar: true,
            alcance_datos: true,
            rol: { select: { clave: true } },
          },
        });
        let creadas = 0;
        for (const nota of notas) {
          if (!nota.fecha_vencimiento) continue;
          await db.$queryRaw`SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid AND id=${nota.cliente_id}::uuid FOR SHARE`;
          const cliente = await db.cliente.findUniqueOrThrow({
            where: { empresa_id_id: { empresa_id, id: nota.cliente_id } },
            select: {
              nombre: true,
              acepta_contacto: true,
              bloqueado_en: true,
              anonimizado_en: true,
              eliminado_en: true,
              telefono: true,
              whatsapp: true,
              responsable_id: true,
            },
          });
          const mensaje = mensajeRecordatorio(
            cliente,
            {
              estado: nota.estado,
              folio: nota.folio,
              saldo: nota.saldo.toFixed(2),
              moneda: nota.moneda,
              fecha_vencimiento: nota.fecha_vencimiento.toISOString().slice(0, 10),
            },
            empresa.nombre_comercial,
            plantilla,
          );
          if (!mensaje) continue;
          const destinatario =
            personas.find(
              (p) =>
                p.id === nota.vendedor_id &&
                p.rol.clave === 'vendedor' &&
                p.puede_cobrar &&
                (p.alcance_datos === 'todos' || cliente.responsable_id === p.id),
            ) ??
            personas.find((p) => p.rol.clave === 'caja_almacen') ??
            personas.find((p) => p.rol.clave === 'dueno');
          if (!destinatario) continue;
          const tipo = tipoAvisoCobro(
            fecha,
            nota.fecha_vencimiento.toISOString().slice(0, 10),
            config.dias_recordatorio,
          );
          if (!tipo) continue;
          const id = crearId();
          const r = await db.recordatorioCobro.createMany({
            data: {
              empresa_id,
              id,
              nota_venta_id: nota.id,
              cliente_id: nota.cliente_id,
              destinatario_id: destinatario.id,
              programado_para: new Date(fecha + 'T00:00:00Z'),
              tipo,
              estado: 'notificado',
              mensaje_sugerido: mensaje.texto,
            },
            skipDuplicates: true,
          });
          if (!r.count) continue;
          await db.notificacion.create({
            data: {
              empresa_id,
              usuario_id: destinatario.usuario_id,
              tipo: 'cobro',
              titulo: 'Recordatorio de cobro',
              cuerpo: 'Hay una nota por revisar en Cobranza.',
              ref_tipo: 'recordatorio_cobro',
              ref_id: id,
            },
          });
          await db.bitacoraAuditoria.create({
            data: {
              empresa_id,
              accion: 'crear',
              entidad_tipo: 'recordatorio_cobro',
              entidad_id: id,
              usuario_id: null,
              creado_por: null,
            },
          });
          creadas++;
        }
        return {
          revisadas: notas.length,
          creadas,
          cursor: notas.length === LOTE_RECORDATORIOS ? (notas.at(-1)?.id ?? null) : null,
        };
      },
      { maxWait: 5000, timeout: 15000, isolationLevel: 'ReadCommitted' },
    );
  }
}
