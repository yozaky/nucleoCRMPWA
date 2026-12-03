import { Injectable, NotFoundException } from '@nestjs/common';
import { recordatorioCobroRespuestaSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { LimitesService } from '../planes/limites.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { PagosAccesoService } from '../pagos/pagos-acceso.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { datosRecordatorio } from './recordatorio-respuesta.js';
import { mensajeRecordatorio } from './mensaje-recordatorio.js';
@Injectable()
export class RecordatoriosAtencionService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly limites: LimitesService,
    private readonly derechos: DerechosService,
    private readonly acceso: PagosAccesoService,
    private readonly bitacora: BitacoraService,
  ) {}
  private async recuperar(id: string, version: number) {
    const { empresa_id, usuario_id } = this.tenant.sesion,
      db = this.tenant.db;
    await db.$queryRaw`SELECT id FROM usuario WHERE id=${usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    await this.membresias.canActivate();
    await this.autorizacion.exigir('cobranza.cobrar');
    await this.acceso.consultar();
    if ((await this.derechos.vigentes()).modo !== 'escritura')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La suscripción no permite atender recordatorios.',
      );
    const where = {
      empresa_id,
      id,
      eliminado_en: null,
      cliente: { is: { ...(await this.acceso.filtroClientes()), acepta_contacto: true } },
      nota_venta: { is: { ...(await this.acceso.filtroNotas()), saldo: { gt: 0 } } },
    };
    const buscar = () =>
      db.recordatorioCobro.findFirst({
        where,
        include: {
          cliente: {
            select: {
              nombre: true,
              acepta_contacto: true,
              bloqueado_en: true,
              anonimizado_en: true,
              eliminado_en: true,
              telefono: true,
              whatsapp: true,
            },
          },
          nota_venta: {
            select: {
              estado: true,
              folio: true,
              saldo: true,
              moneda: true,
              fecha_vencimiento: true,
              vendedor_id: true,
            },
          },
        },
      });
    const referencia = await buscar();
    if (!referencia) throw new NotFoundException();
    await this.autorizacion.verificarPropiedad(
      'cobranza.cobrar',
      referencia.nota_venta.vendedor_id,
    );
    await this.acceso.cliente(referencia.cliente_id);
    await db.$queryRaw`SELECT id FROM recordatorio_cobro WHERE empresa_id=${empresa_id}::uuid AND id=${id}::uuid FOR UPDATE`;
    const actual = await buscar();
    if (!actual) throw new NotFoundException();
    if (actual.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El recordatorio cambió. Actualiza antes de continuar.',
      );
    return actual;
  }
  private async prepararMensaje(
    actual: Awaited<ReturnType<RecordatoriosAtencionService['recuperar']>>,
  ) {
    const { empresa_id } = this.tenant.sesion,
      db = this.tenant.db;
    const { cliente, nota_venta, ...registro } = actual;
    if (!['pendiente', 'notificado'].includes(actual.estado) || !nota_venta.fecha_vencimiento)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El recordatorio no está pendiente de atención.',
      );
    const empresa = await db.empresa.findUniqueOrThrow({
        where: { id: empresa_id },
        select: { nombre_comercial: true },
      }),
      plantilla = await db.plantillaMensaje.findFirst({
        where: { empresa_id, clave: 'cobro', canal: 'whatsapp', activa: true, eliminado_en: null },
        select: { activa: true, texto: true, eliminado_en: true },
      });
    const mensaje = mensajeRecordatorio(
      cliente,
      {
        ...nota_venta,
        saldo: nota_venta.saldo.toFixed(2),
        fecha_vencimiento: nota_venta.fecha_vencimiento.toISOString().slice(0, 10),
      },
      empresa.nombre_comercial,
      plantilla,
    );
    if (!mensaje?.enlace_whatsapp)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Revisa el teléfono y la plantilla de cobro antes de confirmar el envío.',
      );
    return recordatorioCobroRespuestaSchema.parse({
      ...datosRecordatorio(registro),
      cliente_nombre: cliente.nombre,
      nota_folio: nota_venta.folio,
      saldo: nota_venta.saldo.toFixed(2),
      moneda: nota_venta.moneda,
      fecha_vencimiento: nota_venta.fecha_vencimiento.toISOString().slice(0, 10),
      mensaje_sugerido: mensaje.texto,
      enlace_whatsapp: mensaje.enlace_whatsapp,
    });
  }
  /** La preparación no registra envío, no altera saldos y no navega a un servicio externo. */
  async whatsapp(id: string, version: number) {
    return this.prepararMensaje(await this.recuperar(id, version));
  }
  async marcar(id: string, e: { version: number }, auditoria: DatosAuditoria) {
    const actual = await this.recuperar(id, e.version);
    if (actual.estado === 'enviado') return datosRecordatorio(actual);
    await this.prepararMensaje(actual);
    const { empresa_id, membresia_id } = this.tenant.sesion,
      db = this.tenant.db;
    const f = await db.recordatorioCobro.update({
      where: { empresa_id_id: { empresa_id, id }, version: e.version },
      data: { estado: 'enviado', atendido_en: new Date(), actualizado_por: membresia_id },
    });
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'recordatorio_cobro', entidad_id: id },
      auditoria,
    );
    return datosRecordatorio(f);
  }
}
