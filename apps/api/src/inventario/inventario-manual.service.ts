import { Injectable, NotFoundException } from '@nestjs/common';
import {
  movimientoRespuestaSchema,
  inventarioComprobacionSchema,
  type InventarioComando,
  type InventarioEntrada,
  type InventarioSalida,
  type InventarioAjuste,
  type InventarioReverso,
  type MovimientoInventario,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { Prisma, type MovimientoInventario as FilaMovimiento } from '../generated/prisma/client.js';
import { InventarioAccesoService } from './inventario-acceso.service.js';
import { InventarioService } from './inventario.service.js';
import { identidadMovimientoManual, type TipoManual } from './movimiento-manual-identidad.js';
const Decimal = Prisma.Decimal.clone({ precision: 40 });
interface MovimientoNuevo {
  almacen_id: string;
  producto_id: string;
  tipo: MovimientoInventario['tipo'];
  cantidad: string;
  motivo: string;
  costo_unitario?: string | null;
  revierte_a?: string | null;
}
function representar(f: FilaMovimiento, costos: boolean) {
  const { clave_idempotencia, solicitud_hash, costo_unitario, ...publicos } = f;
  void clave_idempotencia;
  void solicitud_hash;
  return movimientoRespuestaSchema.parse({
    ...publicos,
    cantidad: f.cantidad.toFixed(3),
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    ocurrio_en: f.ocurrio_en.toISOString(),
    ...(costos ? { costo_unitario: costo_unitario?.toFixed(2) ?? null } : {}),
  });
}
@Injectable()
export class InventarioManualService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: InventarioAccesoService,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
    private readonly inventario: InventarioService,
    private readonly bitacora: BitacoraService,
  ) {}
  async comprobar(comando: InventarioComando, clave: unknown) {
    await this.acceso.consultar();
    const { empresa_id, membresia_id } = this.tenant.sesion,
      identidad = identidadMovimientoManual(comando.tipo, comando.entrada, clave, membresia_id),
      bloqueo = `nucleo:inventario:${empresa_id}`;
    await this.tenant.db
      .$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${bloqueo}::text,0))::text`;
    const f = await this.tenant.db.movimientoInventario.findUnique({
      where: { empresa_id_clave_idempotencia: { empresa_id, clave_idempotencia: identidad.clave } },
    });
    if (!f) throw new NotFoundException();
    if (f.creado_por !== membresia_id || !f.solicitud_hash)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La clave no corresponde a una captura manual de esta membresía.',
      );
    const costos = (await this.autorizacion.perfil()).permisos.some(
      (p) => p.clave === 'costos.ver',
    );
    return inventarioComprobacionSchema.parse({
      movimiento: representar(f, costos),
      captura_coincide: f.solicitud_hash === identidad.huella,
    });
  }
  reverso(e: InventarioReverso, clave: unknown, auditoria: DatosAuditoria) {
    return this.ejecutar('reverso', e, clave, auditoria, async () => {
      const empresa_id = this.tenant.sesion.empresa_id,
        original = await this.tenant.db.movimientoInventario.findUnique({
          where: { empresa_id_id: { empresa_id, id: e.movimiento_id.toLowerCase() } },
        });
      if (!original) throw new NotFoundException();
      if (original.ref_tipo === 'nota_venta' || original.ref_partida_id !== null)
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'El movimiento pertenece a una venta. Cancela la nota de venta para corregir su inventario.',
        );
      return {
        almacen_id: original.almacen_id,
        producto_id: original.producto_id,
        tipo: 'ajuste',
        cantidad: original.cantidad.negated().toFixed(3),
        costo_unitario: original.costo_unitario?.toFixed(2) ?? null,
        motivo: e.motivo,
        revierte_a: original.id,
      };
    });
  }
  ajuste(e: InventarioAjuste, clave: unknown, auditoria: DatosAuditoria) {
    return this.ejecutar('ajuste', e, clave, auditoria, async () => {
      const empresa_id = this.tenant.sesion.empresa_id,
        almacen_id = e.almacen_id.toLowerCase(),
        producto_id = e.producto_id.toLowerCase();
      await this.acceso.almacen(almacen_id);
      await this.acceso.producto(producto_id);
      const actual = await this.tenant.db.existencia.findUnique({
        where: { empresa_id_almacen_id_producto_id: { empresa_id, almacen_id, producto_id } },
      });
      const diferencia = new Decimal(e.cantidad_final).minus(actual?.cantidad.toString() ?? '0');
      if (diferencia.isZero())
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'El conteo ya coincide con la existencia. No se registró otro movimiento.',
        );
      if (diferencia.abs().gt('99999999999.999'))
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'La diferencia excede la cantidad máxima de un movimiento. Divide el ajuste en movimientos dentro del rango permitido.',
        );
      return {
        almacen_id,
        producto_id,
        tipo: 'ajuste',
        cantidad: diferencia.toFixed(3),
        motivo: e.motivo,
      };
    });
  }
  salida(e: InventarioSalida, clave: unknown, auditoria: DatosAuditoria) {
    return this.retirar('salida', e, clave, auditoria);
  }
  merma(e: InventarioSalida, clave: unknown, auditoria: DatosAuditoria) {
    return this.retirar('merma', e, clave, auditoria);
  }
  private retirar(
    tipo: 'salida' | 'merma',
    e: InventarioSalida,
    clave: unknown,
    auditoria: DatosAuditoria,
  ) {
    return this.ejecutar(tipo, e, clave, auditoria, async () => ({
      almacen_id: e.almacen_id.toLowerCase(),
      producto_id: e.producto_id.toLowerCase(),
      tipo,
      cantidad: new Decimal(e.cantidad).negated().toFixed(3),
      motivo: e.motivo,
    }));
  }
  entrada(e: InventarioEntrada, clave: unknown, auditoria: DatosAuditoria) {
    return this.ejecutar('entrada', e, clave, auditoria, async (costos) => {
      if (e.costo_unitario !== null && !costos)
        throw new ProblemException(403, 'SIN_PERMISO', 'No tienes permiso para registrar costos.');
      return {
        almacen_id: e.almacen_id.toLowerCase(),
        producto_id: e.producto_id.toLowerCase(),
        tipo: 'entrada',
        cantidad: e.cantidad,
        costo_unitario: e.costo_unitario,
        motivo: e.motivo,
      };
    });
  }
  private async ejecutar(
    tipo: TipoManual,
    entrada: unknown,
    clave: unknown,
    auditoria: DatosAuditoria,
    crear: (costos: boolean) => Promise<MovimientoNuevo>,
  ) {
    const { empresa_id, membresia_id, usuario_id } = this.tenant.sesion,
      identidad = identidadMovimientoManual(tipo, entrada, clave, membresia_id),
      db = this.tenant.db;
    await db.$queryRaw`SELECT id FROM usuario WHERE id=${usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    await this.membresias.canActivate();
    await this.acceso.consultar();
    await this.autorizacion.exigir('inventario.mover');
    if ((await this.derechos.vigentes()).modo !== 'escritura')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción no permite mover inventario.');
    const bloqueo = `nucleo:inventario:${empresa_id}`;
    await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${bloqueo}::text,0))::text`;
    const costos = (await this.autorizacion.perfil()).permisos.some(
      (p) => p.clave === 'costos.ver',
    );
    const anterior = await db.movimientoInventario.findUnique({
      where: { empresa_id_clave_idempotencia: { empresa_id, clave_idempotencia: identidad.clave } },
    });
    if (anterior) {
      if (anterior.solicitud_hash !== identidad.huella)
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'La clave ya corresponde a otra captura de inventario. Conserva la captura original.',
        );
      return representar(anterior, costos);
    }
    const datos = await crear(costos),
      movimiento = await this.inventario.registrarMovimiento(
        { ...datos, clave_idempotencia: identidad.clave, ocurrio_en: new Date().toISOString() },
        identidad.huella,
      );
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'movimiento_inventario', entidad_id: movimiento.id },
      auditoria,
    );
    const f = await db.movimientoInventario.findUniqueOrThrow({
      where: { empresa_id_id: { empresa_id, id: movimiento.id } },
    });
    return representar(f, costos);
  }
}
