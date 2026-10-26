import {
  calcularAplicacionPago,
  compararImportes,
  notaVentaCopiaSyncSchema,
  pagoRegistrarEntradaSchema,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import { AccesoNotasVentaLocal } from './acceso-notas-venta-local.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

/** Se usa dentro de una transacción que incluye todas las tablas del contexto. */
export class AccesoPagosLocal {
  constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
  ) {}
  async autorizar() {
    const perfil = await new AccesoNotasVentaLocal(this.base, this.contexto).autorizar(false);
    if (
      perfil.modo !== 'escritura' ||
      !['cobranza.ver', 'cobranza.cobrar'].every((k) => perfil.permisos.some((p) => p.clave === k))
    )
      throw new ErrorEscrituraLocal();
    return perfil;
  }
  async cliente(id: string) {
    await this.autorizar();
    const r = await new AccesoNotasVentaLocal(this.base, this.contexto).cliente(id, false);
    if (
      r.perfil.modo !== 'escritura' ||
      !['cobranza.ver', 'cobranza.cobrar'].every((k) =>
        r.perfil.permisos.some((p) => p.clave === k),
      )
    )
      throw new ErrorEscrituraLocal();
    return r;
  }
  async nota(id: string, cliente_id: string) {
    const { perfil } = await this.cliente(cliente_id),
      c = this.contexto;
    const f = await this.base.entidad('nota_venta').get([c.empresa_id, id]);
    const n = notaVentaCopiaSyncSchema.parse(f?.datos);
    const ops = await this.base.outbox
      .where('[empresa_id+entidad+entidad_id]')
      .equals([c.empresa_id, 'nota_venta', id])
      .toArray();
    const emision =
      n.estado === 'borrador' &&
      ops.some((o) => o.tipo === 'nota_venta.emitir') &&
      !ops.some((o) => o.estado === 'error');
    if (
      !f ||
      f.id !== id ||
      f.empresa_id !== c.empresa_id ||
      f.eliminado_en ||
      n.id !== id ||
      n.empresa_id !== c.empresa_id ||
      n.cliente_id !== cliente_id ||
      (!emision && n.estado !== 'emitida') ||
      (emision && n.creado_por !== c.membresia_id) ||
      (perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios' &&
        n.vendedor_id !== c.membresia_id) ||
      (await this.base.remotos.get([c.empresa_id, 'nota_venta', id]))?.accion === 'delete'
    )
      throw new ErrorEscrituraLocal();
    let saldo = emision ? n.total : n.saldo;
    const pagos = await this.base.outbox
      .where('empresa_id')
      .equals(c.empresa_id)
      .filter((o) => o.tipo === 'pago.registrar' && o.incidencia?.tipo !== 'rechazo')
      .toArray();
    for (const op of pagos) {
      const e = pagoRegistrarEntradaSchema.parse(op.datos['captura']);
      for (const a of e.aplicaciones.filter((a) => a.nota_venta_id === id))
        saldo =
          saldo === '0.00' || compararImportes(a.monto_aplicado, saldo) > 0
            ? '0.00'
            : calcularAplicacionPago(saldo, [a], [{ id, saldo }]).sin_aplicar;
    }
    return { ...n, saldo, emision_pendiente: emision };
  }
}
