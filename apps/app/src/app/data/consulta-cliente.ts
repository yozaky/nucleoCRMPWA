import { Dexie, liveQuery } from 'dexie';
import {
  ENTIDADES_SYNC,
  cotizacionSchema,
  cotizacionCopiaSyncSchema,
  notaSchema,
  notaVentaSchema,
  notaVentaCopiaSyncSchema,
  pedidoSchema,
  pedidoCopiaSyncSchema,
  zonaHorariaSchema,
  type Cotizacion,
  type MonedaNegocio,
  type NotaVenta,
  type Pedido,
} from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { AmbitoDatosSesion, DatosSesion } from './datos-sesion.js';
import { FichaClientes } from './ficha-cliente.js';
import { monedaRegistro } from './moneda-registro.js';

export type DocumentoCliente = 'cotizacion' | 'pedido' | 'nota_venta';
export type EntidadConsultaCliente = 'nota' | DocumentoCliente;
export interface NotaConsulta {
  readonly id: string;
  readonly contenido: string;
  readonly fijada: boolean;
  readonly fecha: string;
  readonly pendiente: boolean;
}
export interface DocumentoConsulta {
  readonly id: string;
  readonly folio: string;
  readonly fecha: string;
  readonly total: string;
  readonly moneda: MonedaNegocio;
  readonly estado: Cotizacion['estado'] | Pedido['estado'] | NotaVenta['estado'];
  readonly pendiente: boolean;
  /** Solo notas de venta: valores guardados por el servidor, nunca calculados aquí. */
  readonly saldo: string | null;
  readonly vence: string | null;
}
export interface PaginaConsultaCliente {
  readonly zona_horaria: string;
  readonly estado: 'disponible' | 'sin_descarga' | 'sin_capacidad' | 'sin_permiso';
  readonly notas: readonly NotaConsulta[];
  readonly documentos: readonly DocumentoConsulta[];
  readonly siguiente: string | null;
}

/** Proyecciones de consulta: nunca calcula saldos ni abre escrituras de otros módulos. */
export class ConsultaCliente {
  private readonly ambito: AmbitoDatosSesion;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
    private readonly cliente_id: string,
  ) {
    const ambito = datos.actual();
    if (!ambito) throw new Error('No hay acceso local vigente.');
    this.ambito = ambito;
  }
  private async autorizar() {
    if (!this.datos.vigente(this.ambito)) throw new Error('El acceso local cambió.');
    const ficha = await new FichaClientes(this.datos, this.acceso).cargar(this.cliente_id);
    if (!ficha || !('ciclo' in ficha.datos)) throw new Error('No hay acceso a esta consulta.');
    const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
    if (!perfil) throw new Error('El acceso local cambió.');
    return perfil;
  }
  async listar(
    entidad: EntidadConsultaCliente,
    desde: string | null = null,
  ): Promise<PaginaConsultaCliente> {
    return this.datos.base.transaction('r', this.datos.base.tables, async () => {
      const perfil = await this.autorizar();
      const zona_horaria = zonaHorariaSchema.parse(
        (await this.datos.base.meta.get('empresa:zona_horaria'))?.valor ?? 'UTC',
      );
      const vacia = (estado: PaginaConsultaCliente['estado']): PaginaConsultaCliente => ({
        zona_horaria,
        estado,
        notas: [],
        documentos: [],
        siguiente: null,
      });
      const permiso = 'ventas.ver';
      if (entidad !== 'nota') {
        if (!this.acceso.permite({ capacidad: 'ventas', consulta: true }))
          return vacia('sin_capacidad');
        if (!this.acceso.permite({ permiso, consulta: true })) return vacia('sin_permiso');
      }
      const meta = (await this.datos.base.meta.get('sync:entidades'))?.valor;
      const habilitadas: unknown = meta ? JSON.parse(meta) : [];
      if (
        !Array.isArray(habilitadas) ||
        !habilitadas.every(
          (e: unknown) =>
            typeof e === 'string' && ENTIDADES_SYNC.some((conocida) => conocida === e),
        )
      )
        throw new Error('No se pudo comprobar la descarga local.');
      if (!habilitadas.includes(entidad)) return vacia('sin_descarga');
      const empresa = this.ambito.contexto.empresa_id;
      const propios =
        entidad !== 'nota' &&
        perfil.permisos.find((p) => p.clave === permiso)?.alcance === 'propios';
      const filas = await this.datos.base
        .entidad(entidad)
        .where('[empresa_id+id]')
        .between([empresa, desde ?? Dexie.minKey], [empresa, Dexie.maxKey], !desde, true)
        .filter(
          (f) =>
            !f.eliminado_en &&
            f.datos.cliente_id === this.cliente_id &&
            (!propios || ('vendedor_id' in f.datos && f.datos.vendedor_id === perfil.membresia.id)),
        )
        .limit(51)
        .toArray();
      const notas: NotaConsulta[] = [];
      const documentos: DocumentoConsulta[] = [];
      for (const fila of filas.slice(0, 50)) {
        const d =
          entidad === 'nota'
            ? notaSchema.parse(fila.datos)
            : entidad === 'cotizacion'
              ? cotizacionCopiaSyncSchema.safeParse(fila.datos).success
                ? cotizacionCopiaSyncSchema.parse(fila.datos)
                : cotizacionSchema.parse(fila.datos)
              : entidad === 'pedido'
                ? pedidoCopiaSyncSchema.safeParse(fila.datos).success
                  ? pedidoCopiaSyncSchema.parse(fila.datos)
                  : pedidoSchema.parse(fila.datos)
                : notaVentaCopiaSyncSchema.safeParse(fila.datos).success
                  ? notaVentaCopiaSyncSchema.parse(fila.datos)
                  : notaVentaSchema.parse(fila.datos);
        if (
          d.empresa_id !== empresa ||
          d.id !== fila.id ||
          d.cliente_id !== this.cliente_id ||
          d.eliminado_en
        )
          throw new Error('No se pudo comprobar el registro local.');
        const pendiente = fila.estado_sync === 'pendiente';
        if ('contenido' in d)
          notas.push({
            id: d.id,
            contenido: d.contenido,
            fijada: d.fijada,
            fecha: d.actualizado_en,
            pendiente,
          });
        else
          documentos.push({
            id: d.id,
            folio: pendiente && d.folio_local ? 'Borrador local' : d.folio,
            fecha: 'fecha_pedido' in d ? d.fecha_pedido : d.fecha_emision,
            total: d.total,
            moneda: monedaRegistro(fila.datos),
            estado: d.estado,
            pendiente,
            saldo: 'saldo' in d ? d.saldo : null,
            vence: 'fecha_vencimiento' in d ? d.fecha_vencimiento : null,
          });
      }
      const actual = await this.autorizar();
      if (
        JSON.stringify([perfil.membresia, perfil.permisos]) !==
          JSON.stringify([actual.membresia, actual.permisos]) ||
        (entidad !== 'nota' &&
          !this.acceso.permite({ capacidad: 'ventas', permiso, consulta: true }))
      )
        throw new Error('El acceso local cambió.');
      return {
        zona_horaria,
        estado: 'disponible',
        notas,
        documentos,
        siguiente: filas.length > 50 ? (filas[49]?.id ?? null) : null,
      };
    });
  }
  observar(
    entidad: EntidadConsultaCliente,
    desde: string | null,
    siguiente: (p: PaginaConsultaCliente) => void,
    error: () => void,
  ) {
    const sub = liveQuery(() => this.listar(entidad, desde)).subscribe({ next: siguiente, error });
    return () => sub.unsubscribe();
  }
}
