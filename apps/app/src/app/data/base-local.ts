import { Dexie, type DexieOptions, type Table } from 'dexie';
import { crearId, idSchema } from 'shared';
import { ApiError } from '../core/api-error.js';
import { leerSesionGuardada } from './lectura-sesion.js';
import type {
  ContextoLocal,
  EntidadLocal,
  IdentidadLocal,
  MetaLocal,
  OperacionLocal,
  RegistroLectura,
  RemotoLocal,
} from './modelos-locales.js';
import type { FilaCobranzaGuardada } from './cobranza-descargada.js';

export const NOMBRE_BASE_LOCAL = 'nu-datos';
export interface OpcionesLimpiezaLocal {
  sinPendientes?: boolean;
  conservarIdentidad?: IdentidadLocal;
}
const ENTIDADES_V1 = [
  'cliente',
  'contacto',
  'direccion',
  'etiqueta',
  'cliente_etiqueta',
  'nota',
  'tarea',
  'actividad',
  'oportunidad',
  'pipeline_etapa',
  'plantilla_mensaje',
  'cotizacion',
  'cotizacion_partida',
  'pedido',
  'pedido_partida',
  'nota_venta',
  'nota_venta_partida',
  'pago',
  'pago_aplicacion',
  'producto',
  'categoria_producto',
  'unidad_medida',
  'impuesto',
  'almacen',
  'existencia',
] as const satisfies readonly EntidadLocal[];
/** Primera migración: de una base vacía a v1. No modificar al añadir versiones. */
export const ESQUEMA_LOCAL_V1 = Object.freeze({
  ...Object.fromEntries(
    ENTIDADES_V1.map((entidad) => [
      entidad,
      '[empresa_id+id], empresa_id, [empresa_id+estado_sync]',
    ]),
  ),
  outbox: '++orden, &op_id, empresa_id, [empresa_id+entidad+entidad_id], [empresa_id+estado+orden]',
  meta: 'clave',
});
/** V2 añade copias oficiales sin transformar ni borrar registros o cola de v1. */
export const ESQUEMA_LOCAL_V2 = Object.freeze({
  remotos: '[empresa_id+entidad+id], empresa_id',
});
/** V3 conserva el último corte de Cobros mientras llega el siguiente. */
export const ESQUEMA_LOCAL_V3 = Object.freeze({
  cobranza: '[empresa_id+fase+entidad+id], [empresa_id+fase], [empresa_id+fase+cliente_id]',
});

export class ErrorContextoLocal extends Error {
  constructor() {
    super('La base local pertenece a otra sesión. Vuelve a iniciar sesión.');
    this.name = 'ErrorContextoLocal';
  }
}

function serializarIdentidad(identidad: IdentidadLocal): string {
  return [identidad.usuario_id, identidad.empresa_id, identidad.membresia_id]
    .map((id) => idSchema.parse(id))
    .join(':');
}

export class BaseLocal extends Dexie {
  readonly outbox: Table<OperacionLocal, number>;
  readonly meta: Table<MetaLocal, string>;
  readonly remotos: Table<RemotoLocal, [string, EntidadLocal, string]>;
  readonly cobranza: Table<FilaCobranzaGuardada, [string, string, string, string]>;

  constructor(nombre = NOMBRE_BASE_LOCAL, opciones?: DexieOptions) {
    super(nombre, opciones);
    this.version(1).stores(ESQUEMA_LOCAL_V1);
    this.version(2).stores(ESQUEMA_LOCAL_V2);
    this.version(3).stores(ESQUEMA_LOCAL_V3);
    this.outbox = this.table('outbox');
    this.meta = this.table('meta');
    this.remotos = this.table('remotos');
    this.cobranza = this.table('cobranza');
  }

  entidad<T extends EntidadLocal>(entidad: T): Table<RegistroLectura<T>, [string, string]> {
    return this.table(entidad);
  }

  /** Solo se abre con identidad ya comprobada; no adopta ni borra otra cuenta. */
  async iniciar(identidad: IdentidadLocal): Promise<ContextoLocal> {
    const validada: IdentidadLocal = {
      usuario_id: idSchema.parse(identidad.usuario_id),
      empresa_id: idSchema.parse(identidad.empresa_id),
      membresia_id: idSchema.parse(identidad.membresia_id),
    };
    const ambito = serializarIdentidad(validada);
    return this.transaction('rw', this.meta, async () => {
      const actual = await this.meta.get('contexto');
      let epoca = crearId();
      if (actual) {
        const partes = actual.valor?.split(':');
        if (partes?.length !== 4 || partes.slice(0, 3).join(':') !== ambito)
          throw new ErrorContextoLocal();
        epoca = idSchema.parse(partes[3]);
      } else {
        await this.meta.add({ clave: 'contexto', valor: `${ambito}:${epoca}` });
      }
      return Object.freeze({ ...validada, epoca });
    });
  }

  /** Incluir meta en la misma transacción de cada lectura/escritura del repositorio. */
  async comprobarContexto(contexto: ContextoLocal): Promise<void> {
    const esperado = `${serializarIdentidad(contexto)}:${idSchema.parse(contexto.epoca)}`;
    if ((await this.meta.get('contexto'))?.valor !== esperado) throw new ErrorContextoLocal();
  }

  /** Se llama en la transacción que guarda el registro y su intención de envío. */
  async agregarOperacion(operacion: OperacionLocal): Promise<number> {
    const copia = await this.meta.get('sesion:lectura');
    if (copia && leerSesionGuardada(copia.valor)?.lectura.modo !== 'escritura')
      throw new ApiError(
        409,
        'ESTADO_INVALIDO',
        'Conéctate para comprobar el acceso antes de guardar cambios nuevos.',
      );
    return this.outbox.add(operacion);
  }

  /** T3.3 conectará esta limpieza al cierre/revocación antes de habilitar sync. */
  async limpiar(contexto: ContextoLocal): Promise<void> {
    await this.transaction('rw', this.tables, async () => {
      await this.comprobarContexto(contexto);
      for (const tabla of this.tables) await tabla.clear();
    });
  }

  /** Comprueba la outbox y retira el contexto anterior en la misma transacción. */
  async cerrarSesion(opciones: OpcionesLimpiezaLocal = {}): Promise<boolean> {
    return this.transaction('rw', this.tables, async () => {
      if (opciones.conservarIdentidad) {
        const actual = await this.meta.get('contexto');
        if (actual?.valor?.startsWith(`${serializarIdentidad(opciones.conservarIdentidad)}:`))
          return true;
      }
      if (opciones.sinPendientes && (await this.outbox.count()) > 0) return false;
      for (const tabla of this.tables) await tabla.clear();
      return true;
    });
  }
}

/** Solicitar desde el flujo autenticado de T3.3; una negativa no impide usar la app. */
export async function solicitarPersistencia(
  almacenamiento: Pick<StorageManager, 'persist'> | undefined = globalThis.navigator?.storage,
): Promise<boolean> {
  try {
    return (await almacenamiento?.persist()) === true;
  } catch {
    return false;
  }
}
