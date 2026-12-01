import { Injectable, inject } from '@angular/core';
import {
  impuestoSchema,
  productoRespuestaSchema,
  unidadMedidaSchema,
  type CotizacionCrearEntrada,
  cotizacionDatosOperacionSchema,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiError } from '../../core/api-error.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { SyncService } from '../../core/sync.service.js';
import { AccesoCotizacionesLocal } from '../../data/acceso-cotizaciones-local.js';
import { CotizacionesLocales } from '../../data/cotizaciones-locales.js';
import { RepositorioCotizaciones } from '../../data/repositorio-cotizaciones.js';
import { ErrorEscrituraLocal } from '../../data/repositorio-local.js';
import type { DatosSesion } from '../../data/datos-sesion.js';
import type { ContextoLocal } from '../../data/modelos-locales.js';
import { permiteCotizarLocal } from './acceso-cotizaciones.js';
import type { ProductoParaCotizar } from './producto-cotizacion.js';
function identidad(acceso: AccesoService) {
  const p = acceso.sesion()?.perfil ?? acceso.local();
  return p ? [p.usuario.id, p.empresa.id, p.membresia.id].join(':') : '';
}
const normalizar = (v: string) =>
  v.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');

/** Confirma en IndexedDB antes de solicitar sync; no depende de transporte HTTP. */
@Injectable()
export class CotizacionesComandos {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  private readonly identidad = identidad(this.acceso);
  mismaIdentidad() {
    return !!this.identidad && this.identidad === identidad(this.acceso);
  }
  vigente() {
    return this.mismaIdentidad() && permiteCotizarLocal(this.acceso);
  }
  private async local<T>(
    escritura: boolean,
    accion: (datos: DatosSesion, contexto: ContextoLocal) => Promise<T>,
  ): Promise<T> {
    const datos = await this.dispositivo.abrir(),
      ambito = datos.actual();
    const comprobar = () => {
      const p = this.acceso.sesion()?.perfil ?? this.acceso.local();
      if (
        !this.vigente() ||
        !ambito ||
        !datos.vigente(ambito) ||
        p?.usuario.id !== ambito.contexto.usuario_id ||
        p.empresa.id !== ambito.contexto.empresa_id ||
        p.membresia.id !== ambito.contexto.membresia_id
      )
        throw new ErrorEscrituraLocal();
    };
    comprobar();
    const r = await datos.base.transaction(escritura ? 'rw' : 'r', datos.base.tables, async () => {
      comprobar();
      await new AccesoCotizacionesLocal(datos.base, ambito!.contexto).autorizar();
      const r = await accion(datos, ambito!.contexto);
      comprobar();
      return r;
    });
    comprobar();
    if (escritura) this.sync.sincronizarAhora();
    return r;
  }
  cargar(id: string) {
    return this.local(false, (d) => new CotizacionesLocales(d, this.acceso).cargar(id));
  }
  empresaPdf() {
    return this.local(false, (d) => new CotizacionesLocales(d, this.acceso).empresaPdf());
  }
  origenOportunidad(oportunidadId: string, clienteId: string) {
    return this.local(false, async (d, c) => {
      const acceso = new AccesoCotizacionesLocal(d.base, c);
      const oportunidad = await acceso.oportunidad(oportunidadId, clienteId);
      const { cliente } = await acceso.cliente(clienteId);
      return { oportunidad, cliente: { id: cliente.id, nombre: cliente.nombre } };
    });
  }
  guardar(entrada: CotizacionCrearEntrada, anterior: { id: string; revision: number } | null) {
    if (!cotizacionDatosOperacionSchema.safeParse({ captura: entrada }).success)
      throw new ApiError(
        400,
        'VALIDACION',
        'La cotización ocupa demasiado espacio. Reduce el texto o los productos antes de guardar.',
      );
    return this.local(true, (d, c) => {
      const repo = new RepositorioCotizaciones(d.base, c);
      return anterior ? repo.editar(anterior.id, entrada, anterior.revision) : repo.crear(entrada);
    });
  }
  clientes(q: string) {
    return this.local(false, async (d, c) => {
      const filas = await d.base
        .entidad('cliente')
        .where('empresa_id')
        .equals(c.empresa_id)
        .filter(
          (f) =>
            !f.eliminado_en &&
            normalizar(f.datos.nombre + ' ' + (f.datos.telefono ?? '')).includes(
              normalizar(q.trim()),
            ),
        )
        .toArray();
      const opciones: { id: string; nombre: string }[] = [];
      for (const f of filas) {
        try {
          const { cliente } = await new AccesoCotizacionesLocal(d.base, c).cliente(f.id);
          opciones.push({ id: cliente.id, nombre: cliente.nombre });
        } catch (e) {
          if (!(e instanceof ErrorEscrituraLocal)) throw e;
        }
      }
      return opciones.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')).slice(0, 50);
    });
  }
  productos(q: string, cursor: string | null) {
    return this.local(false, async (d, c) => {
      if (!this.acceso.permite({ permiso: 'inventario.ver', consulta: true }))
        throw new ErrorEscrituraLocal();
      const filas = await d.base
        .entidad('producto')
        .where('empresa_id')
        .equals(c.empresa_id)
        .filter(
          (f) =>
            !f.eliminado_en &&
            (!cursor || f.id > cursor) &&
            normalizar(f.datos.nombre + ' ' + (f.datos.sku ?? '')).includes(normalizar(q.trim())),
        )
        .sortBy('id');
      const productos: ProductoParaCotizar[] = [];
      for (const fila of filas) {
        const p = productoRespuestaSchema.safeParse(fila.datos);
        if (!p.success || !p.data.activo || p.data.eliminado_en) continue;
        const v = p.data;
        const u = unidadMedidaSchema.safeParse(
          (await d.base.entidad('unidad_medida').get([c.empresa_id, v.unidad_id]))?.datos,
        );
        const i = impuestoSchema.safeParse(
          v.impuesto_id
            ? (await d.base.entidad('impuesto').get([c.empresa_id, v.impuesto_id]))?.datos
            : null,
        );
        if (!u.success || !i.success || i.data.tipo !== 'IVA')
          throw new Error(
            'Sincroniza el catálogo de unidades e impuestos antes de elegir este producto.',
          );
        productos.push({
          id: v.id,
          nombre: v.nombre,
          sku: v.sku,
          imagen_archivo_id: v.imagen_archivo_id,
          activo: true,
          unidad: u.data.abreviatura,
          precio: v.precio_venta,
          precio_incluye_iva: v.precio_incluye_iva,
          impuesto_id: i.data.id,
          tasa_impuesto: i.data.tasa ?? '0.0000',
          exento: i.data.clave === 'exento',
        });
        if (productos.length > 50) break;
      }
      return {
        datos: productos.slice(0, 50),
        siguiente_cursor: productos.length > 50 ? productos[49]!.id : null,
      };
    });
  }
}
