import type { DatosEntidad, ENTIDADES_SYNC, OperacionPush } from 'shared';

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

export interface OperacionLocal extends OperacionPush {
  orden?: number;
  empresa_id: string;
  revision_local: number;
  depende_de: string | null;
  intentos: number;
  estado: 'pendiente' | 'sincronizando' | 'error';
}

/** Solo metadatos de sync/contexto; nunca JWT, refresh ni contraseñas. */
export interface MetaLocal {
  clave: string;
  valor: string | null;
}
