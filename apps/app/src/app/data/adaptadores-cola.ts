import { adaptadorPedidos } from './adaptador-pedidos.js';
import { adaptadorNotasVenta } from './adaptador-notas-venta.js';
import { adaptadorPagos } from './adaptador-pagos.js';
import { clienteActualizarSchema, clienteCrearSchema, clienteSchema } from 'shared';
import type { CambioSync, OperacionPush, ResultadoSync } from 'shared';
import type {
  ContextoLocal,
  EntidadLocal,
  OperacionLocal,
  RegistroLectura,
  RemotoLocal,
} from './modelos-locales.js';
import { adaptadoresRelaciones } from './adaptadores-relaciones.js';
import { adaptadoresEtiquetas } from './adaptadores-etiquetas.js';
import { adaptadoresCrm } from './adaptadores-crm.js';
import { adaptadorOportunidades } from './adaptador-oportunidades.js';
import { adaptadorCotizaciones } from './adaptador-cotizaciones.js';

export class ErrorColaSync extends Error {
  constructor() {
    super('No se pudo confirmar el envío. Vuelve a sincronizar.');
    this.name = 'ErrorColaSync';
  }
}
type ResultadoConDatos = Exclude<ResultadoSync, { estado: 'rechazada' }>;
export interface AdaptadorCola {
  entidad: EntidadLocal;
  validar(resultado: ResultadoConDatos, contexto: ContextoLocal, op: OperacionLocal): CambioSync;
  reconstruir(
    copia: RemotoLocal,
    pendientes: OperacionLocal[],
    contexto: ContextoLocal,
    actual?: RegistroLectura,
  ): Pick<RegistroLectura, 'datos' | 'eliminado_en'> | null;
}

const edicion = clienteActualizarSchema.omit({ version: true });
const cliente: AdaptadorCola = {
  entidad: 'cliente',
  validar(resultado, contexto) {
    const fila = clienteSchema.parse(resultado.datos);
    if (
      fila.id !== resultado.entidad_id ||
      fila.empresa_id !== contexto.empresa_id ||
      fila.version !== resultado.version
    )
      throw new ErrorColaSync();
    const referencia = { entidad: 'cliente' as const, id: fila.id, version: fila.version };
    return fila.eliminado_en || fila.bloqueado_en || fila.anonimizado_en
      ? { ...referencia, accion: 'delete', datos: null }
      : { ...referencia, accion: 'upsert', datos: fila };
  },
  reconstruir(copia, pendientes, contexto) {
    if (copia.accion === 'delete') return null;
    let datos = clienteSchema.parse(copia.datos);
    let eliminado_en: string | null = null;
    const bloqueadas = new Set<string>();
    for (const op of pendientes) {
      if (
        op.incidencia?.tipo === 'conflicto' ||
        op.incidencia?.tipo === 'rechazo' ||
        (op.depende_de !== null && bloqueadas.has(op.depende_de))
      ) {
        bloqueadas.add(op.op_id);
        continue;
      }
      if (op.tipo === 'cliente.eliminar') {
        if (Object.keys(op.datos).length !== 0) throw new ErrorColaSync();
        eliminado_en = op.creada_en;
        datos = {
          ...datos,
          eliminado_en,
          actualizado_en: op.creada_en,
          actualizado_por: contexto.membresia_id,
        };
      } else {
        const campos =
          op.tipo === 'cliente.actualizar'
            ? edicion.parse(op.datos)
            : op.tipo === 'cliente.crear'
              ? clienteCrearSchema.parse(op.datos)
              : null;
        if (!campos || eliminado_en) throw new ErrorColaSync();
        datos = clienteSchema.parse({
          ...datos,
          ...campos,
          actualizado_en: op.creada_en,
          actualizado_por: contexto.membresia_id,
        });
      }
    }
    return { datos, eliminado_en };
  },
};

/** Las siguientes fases registran sus adaptadores; no se aplica un CRUD genérico a documentos. */
export class AdaptadoresCola {
  private readonly adaptadores = new Map<EntidadLocal, AdaptadorCola>([['cliente', cliente]]);
  constructor() {
    for (const adaptador of [
      ...adaptadoresRelaciones,
      ...adaptadoresEtiquetas,
      ...adaptadoresCrm,
      adaptadorOportunidades,
      adaptadorCotizaciones,
      adaptadorPedidos,
      adaptadorNotasVenta,
      adaptadorPagos,
    ])
      this.registrar(adaptador);
  }
  registrar(adaptador: AdaptadorCola): void {
    if (this.adaptadores.has(adaptador.entidad)) throw new ErrorColaSync();
    this.adaptadores.set(adaptador.entidad, adaptador);
  }
  obtener(entidad: OperacionPush['entidad']): AdaptadorCola {
    const adaptador = this.adaptadores.get(entidad);
    if (!adaptador) throw new ErrorColaSync();
    return adaptador;
  }
}
