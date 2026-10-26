import type {
  CambioSync,
  ClienteConsulta,
  ProductoRespuesta,
  DatosEntidad,
  ENTIDADES_SYNC,
  OperacionPush,
  ResultadoSync,
  ClienteEtiqueta,
  CotizacionCopiaSync,
  PedidoCopiaSync,
  NotaVentaCopiaSync,
  PagoCopiaSync,
} from 'shared';

export type EntidadLocal = (typeof ENTIDADES_SYNC)[number];
export interface IdentidadLocal {
  readonly usuario_id: string;
  readonly empresa_id: string;
  readonly membresia_id: string;
}
export interface ContextoLocal extends IdentidadLocal {
  readonly epoca: string;
}

/** El sobre local no modifica los contratos ni las versiones del servidor. */
export interface RegistroLocal<T extends EntidadLocal = EntidadLocal> {
  empresa_id: string;
  id: string;
  datos: DatosEntidad<T>;
  version_servidor: number | null;
  revision_local: number;
  estado_sync: 'sincronizado' | 'pendiente';
  eliminado_en: string | null;
}

export type DatosLectura<T extends EntidadLocal> =
  | DatosEntidad<T>
  | (T extends 'cliente'
      ? ClienteConsulta
      : T extends 'producto'
        ? ProductoRespuesta
        : T extends 'cotizacion'
          ? CotizacionCopiaSync
          : T extends 'pedido'
            ? PedidoCopiaSync
            : T extends 'nota_venta'
              ? NotaVentaCopiaSync
              : T extends 'pago'
                ? PagoCopiaSync
                : never);
export type RegistroLectura<T extends EntidadLocal = EntidadLocal> = Omit<
  RegistroLocal<T>,
  'datos'
> & { datos: DatosLectura<T> };

/** Última copia oficial o marca de borrado; separada de la revisión optimista. */
export type RemotoLocal = CambioSync & { empresa_id: string; asociacion?: ClienteEtiqueta };

export interface OperacionLocal extends OperacionPush {
  orden?: number;
  empresa_id: string;
  revision_local: number;
  depende_de: string | null;
  intentos: number;
  estado: 'pendiente' | 'sincronizando' | 'error';
  incidencia?: IncidenciaSync;
  referencias?: Array<{
    entidad: 'cliente' | 'etiqueta' | 'oportunidad' | 'direccion' | 'nota_venta';
    id: string;
  }>;
  registro_id?: string;
  vista_cotizacion?: { cliente_nombre: string };
  vista_pedido?: { cliente_nombre: string };
  vista_nota_venta?: { cliente_nombre: string };
}

export type IncidenciaSync =
  | { tipo: 'conflicto'; code: 'VERSION_CONFLICT'; detail: string }
  | { tipo: 'transitorio'; code: 'SIN_CONEXION'; detail: string }
  | ({ tipo: 'rechazo' } & Omit<
      Extract<ResultadoSync, { estado: 'rechazada' }>,
      'estado' | 'op_id' | 'entidad' | 'entidad_id'
    >);

/** Solo metadatos de sync/contexto; nunca JWT, refresh ni contraseñas. */
export interface MetaLocal {
  clave: string;
  valor: string | null;
}
