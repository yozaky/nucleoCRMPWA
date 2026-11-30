import {
  crearId,
  idSchema,
  jsonObjetoSchema,
  pagoRegistrarEntradaSchema,
  pagoCopiaSyncSchema,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, RegistroLectura, OperacionLocal } from './modelos-locales.js';
import type { OpcionesRepositorio } from './repositorio-local.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';
import { AccesoPagosLocal } from './acceso-pagos-local.js';
import { proyectarPagoLocal } from './pago-proyeccion.js';

export class RepositorioPagos {
  private readonly generarId: () => string;
  private readonly reloj: () => Date;
  constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
    opciones: OpcionesRepositorio = {},
  ) {
    this.generarId = opciones.generarId ?? crearId;
    this.reloj = opciones.reloj ?? (() => new Date());
  }
  async registrar(entrada: unknown, id = idSchema.parse(this.generarId())) {
    const e = pagoRegistrarEntradaSchema.parse(entrada);
    id = idSchema.parse(id);
    return this.base.transaction('rw', this.base.tables, async () => {
      const acceso = new AccesoPagosLocal(this.base, this.contexto),
        { cliente } = await acceso.cliente(e.cliente_id);
      if (await this.base.meta.get('pago:intencion'))
        throw new Error(
          'Hay un intento de cobro por comprobar. Recupera ese cobro antes de capturar otro.',
        );
      const existente = await this.base.entidad('pago').get([this.contexto.empresa_id, id]);
      if (existente) {
        const op = await this.base.outbox
          .where('[empresa_id+entidad+entidad_id]')
          .equals([this.contexto.empresa_id, 'pago', id])
          .first();
        if (
          !op ||
          op.tipo !== 'pago.registrar' ||
          JSON.stringify(op.datos['captura']) !== JSON.stringify(e)
        )
          throw new ErrorEscrituraLocal();
        pagoCopiaSyncSchema.parse(existente.datos);
        return existente;
      }
      const notas = [];
      for (const a of e.aplicaciones) notas.push(await acceso.nota(a.nota_venta_id, e.cliente_id));
      const fecha = this.reloj().toISOString(),
        datos = proyectarPagoLocal(e, {
          contexto: this.contexto,
          id,
          fecha,
          cliente_nombre: cliente.nombre,
          notas,
          generarId: this.generarId,
        });
      const fila: RegistroLectura<'pago'> = {
        empresa_id: this.contexto.empresa_id,
        id,
        datos,
        version_servidor: null,
        revision_local: 1,
        estado_sync: 'pendiente',
        eliminado_en: null,
      };
      const op: OperacionLocal = {
        empresa_id: this.contexto.empresa_id,
        op_id: idSchema.parse(this.generarId()),
        entidad: 'pago',
        entidad_id: id,
        tipo: 'pago.registrar',
        base_version: null,
        datos: jsonObjetoSchema.parse({ captura: e }),
        creada_en: fecha,
        revision_local: 1,
        estado: 'pendiente',
        intentos: 0,
        depende_de: null,
        referencias: [
          { entidad: 'cliente', id: e.cliente_id },
          ...e.aplicaciones.map((a) => ({ entidad: 'nota_venta' as const, id: a.nota_venta_id })),
        ],
      };
      await this.base.entidad('pago').add(fila);
      await this.base.agregarOperacion(op);
      return fila;
    });
  }
}
