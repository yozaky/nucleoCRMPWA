import { createHash } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import {
  calcularAplicacionPago,
  crearId,
  idSchema,
  pagoRegistrarEntradaSchema,
  pagoCancelarComandoSchema,
  type PagoRegistrarEntrada,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { FoliosService } from '../folios/folios.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { PagosAccesoService } from './pagos-acceso.service.js';
import { PagosConsultaService } from './pagos-consulta.service.js';
import { SaldosClienteService } from './saldos-cliente.service.js';
import { clavePagoSchema } from './clave-pago.js';
import {
  comprobarMonedaDocumento,
  monedaDeDocumentoNuevo,
} from '../documentos-venta/moneda-negocio.js';
const Decimal = Prisma.Decimal.clone({ precision: 40 });
@Injectable()
export class PagosService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
    private readonly folios: FoliosService,
    private readonly bitacora: BitacoraService,
    private readonly acceso: PagosAccesoService,
    private readonly consulta: PagosConsultaService,
    private readonly saldos: SaldosClienteService,
  ) {}
  private async escritura() {
    await this.tenant.db
      .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    await this.membresias.canActivate();
    await this.acceso.consultar();
    if ((await this.derechos.vigentes()).modo !== 'escritura')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción no permite modificar pagos.');
  }
  async cancelar(
    id: string,
    entrada: { version: number; motivo_cancelacion: string },
    auditoria: DatosAuditoria,
  ) {
    const e = pagoCancelarComandoSchema.parse(entrada);
    await this.escritura();
    await this.autorizacion.exigir('cobranza.cancelar');
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const where = { ...(await this.acceso.filtro()), id };
    const referencia = await this.tenant.db.pago.findFirst({ where, select: { cliente_id: true } });
    if (!referencia) throw new NotFoundException();
    await this.acceso.cliente(referencia.cliente_id, true);
    await this.tenant.db
      .$queryRaw`SELECT id FROM pago WHERE empresa_id=${empresa_id}::uuid AND id=${id}::uuid FOR UPDATE`;
    const pago = await this.tenant.db.pago.findFirst({ where });
    if (!pago) throw new NotFoundException();
    if (pago.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El pago cambió. Actualiza antes de cancelarlo.',
      );
    if (pago.estado !== 'aplicado')
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'Solo puedes cancelar pagos aplicados.');
    const aplicaciones = await this.tenant.db.pagoAplicacion.findMany({
      where: { empresa_id, pago_id: id },
      orderBy: { nota_venta_id: 'asc' },
      select: { nota_venta_id: true },
    });
    for (const a of aplicaciones)
      await this.tenant.db
        .$queryRaw`SELECT id FROM nota_venta WHERE empresa_id=${empresa_id}::uuid AND id=${a.nota_venta_id}::uuid FOR UPDATE`;
    await this.tenant.db.pago.update({
      where: { empresa_id_id: { empresa_id, id }, version: e.version },
      data: {
        estado: 'cancelado',
        monto_aplicado: '0.00',
        cancelado_en: new Date(),
        motivo_cancelacion: e.motivo_cancelacion,
        actualizado_por: membresia_id,
      },
    });
    await this.saldos.notas(aplicaciones.map((a) => a.nota_venta_id));
    await this.saldos.cliente(pago.cliente_id);
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'pago', entidad_id: id },
      auditoria,
    );
    return this.consulta.consultar(id);
  }
  async paraCancelarSync(id: string) {
    await this.escritura();
    await this.autorizacion.exigir('cobranza.cancelar');
    return this.consulta.consultar(id);
  }
  /** Entrada interna: REST nunca recibe ni asigna un identificador desde el cuerpo. */
  registrarSync(id: string, entrada: PagoRegistrarEntrada, auditoria: DatosAuditoria) {
    const identidad = idSchema.parse(id).toLowerCase();
    return this.registrar(entrada, `sync:pago:${identidad}`, auditoria, identidad);
  }
  async registrar(
    entrada: PagoRegistrarEntrada,
    clave: unknown,
    auditoria: DatosAuditoria,
    identidad?: string,
  ) {
    const e = pagoRegistrarEntradaSchema.parse(entrada),
      validacion = clavePagoSchema.safeParse(clave);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Envía Idempotency-Key con una clave de pago válida de hasta 200 caracteres.',
      );
    await this.escritura();
    await this.autorizacion.exigir('cobranza.cobrar');
    const { empresa_id, membresia_id } = this.tenant.sesion;
    e.cliente_id = e.cliente_id.toLowerCase();
    const aplicaciones = e.aplicaciones
      .map((a) => ({
        nota_venta_id: a.nota_venta_id.toLowerCase(),
        monto_aplicado: new Decimal(a.monto_aplicado).toFixed(2),
      }))
      .sort((a, b) => a.nota_venta_id.localeCompare(b.nota_venta_id));
    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          ...e,
          monto: new Decimal(e.monto).toFixed(2),
          comprobante_archivo_id: e.comprobante_archivo_id?.toLowerCase() ?? null,
          aplicaciones,
        }),
      )
      .digest('hex');
    await this.acceso.cliente(e.cliente_id, true);
    const anterior = await this.tenant.db.pago.findUnique({
      where: { empresa_id_clave_idempotencia: { empresa_id, clave_idempotencia: validacion.data } },
    });
    if (anterior) {
      await this.consulta.consultar(anterior.id);
      if (
        anterior.solicitud_hash !== hash ||
        (identidad !== undefined && anterior.id !== identidad)
      )
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'La clave de pago ya se usó con otra captura.',
        );
      return this.consulta.consultar(anterior.id);
    }
    if (
      identidad &&
      (await this.tenant.db.pago.findUnique({
        where: { empresa_id_id: { empresa_id, id: identidad } },
        select: { id: true },
      }))
    )
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El identificador del recibo ya corresponde a otro pago.',
      );
    const notas = [];
    for (const a of aplicaciones) {
      await this.tenant.db
        .$queryRaw`SELECT id FROM nota_venta WHERE empresa_id=${empresa_id}::uuid AND id=${a.nota_venta_id}::uuid FOR UPDATE`;
      const n = await this.tenant.db.notaVenta.findFirst({
        where: {
          empresa_id,
          id: a.nota_venta_id,
          cliente_id: e.cliente_id,
          estado: 'emitida',
          eliminado_en: null,
          ...(await this.autorizacion.filtroPropiedad('cobranza.cobrar', 'vendedor_id')),
        },
      });
      if (!n) throw new NotFoundException();
      notas.push({ id: n.id, moneda: n.moneda, saldo: n.saldo.toFixed(2) });
    }
    const moneda = notas[0]?.moneda ?? (await monedaDeDocumentoNuevo(this.tenant, e.moneda));
    comprobarMonedaDocumento(moneda, e.moneda);
    for (const nota of notas) comprobarMonedaDocumento(moneda, nota.moneda);
    let calculo: ReturnType<typeof calcularAplicacionPago>;
    try {
      calculo = calcularAplicacionPago(e.monto, aplicaciones, notas);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new ProblemException(409, 'ESTADO_INVALIDO', error.message);
    }
    if (e.comprobante_archivo_id) {
      const filas = await this.tenant.db.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM archivo WHERE empresa_id=${empresa_id}::uuid AND id=${e.comprobante_archivo_id}::uuid AND categoria='comprobante' AND eliminado_en IS NULL AND subido_por=${membresia_id}::uuid FOR SHARE`;
      if (!filas.length) throw new NotFoundException();
    }
    const f = await this.tenant.db.pago.create({
      data: {
        id: identidad ?? crearId(),
        empresa_id,
        cliente_id: e.cliente_id,
        folio_recibo: await this.folios.siguiente('recibo'),
        metodo_clave: e.metodo_clave,
        fecha_pago: new Date(e.fecha_pago + 'T00:00:00Z'),
        moneda,
        monto: e.monto,
        monto_aplicado: calculo.monto_aplicado,
        referencia: e.referencia,
        comprobante_archivo_id: e.comprobante_archivo_id,
        clave_idempotencia: validacion.data,
        solicitud_hash: hash,
        registrado_por: membresia_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });
    if (aplicaciones.length)
      await this.tenant.db.pagoAplicacion.createMany({
        data: aplicaciones.map((a) => ({
          ...a,
          id: crearId(),
          empresa_id,
          pago_id: f.id,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
        })),
      });
    await this.saldos.notas(notas.map((n) => n.id));
    await this.saldos.cliente(e.cliente_id);
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'pago', entidad_id: f.id },
      auditoria,
    );
    return this.consulta.consultar(f.id);
  }
}
