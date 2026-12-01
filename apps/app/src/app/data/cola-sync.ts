import {
  crearId,
  idSchema,
  operacionPushSchema,
  syncPushRespuestaSchema,
  clienteEtiquetaSchema,
  type OperacionPush,
} from 'shared';
import { AdaptadoresCola, ErrorColaSync } from './adaptadores-cola.js';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, IncidenciaSync, OperacionLocal } from './modelos-locales.js';
import { adoptarAsociacion } from './identidad-asociaciones.js';
import { copiaAsociacion } from './copias-asociaciones.js';

interface ComprobanteEnvio {
  id: string;
  operaciones: string[];
}
export interface EnvioLocal {
  readonly id: string;
  readonly operaciones: OperacionPush[];
}
const CLAVE_ENVIO = 'sync:envio';
export const MAX_BYTES_LOTE_SYNC = 200 * 1024;

function sobre(op: OperacionLocal): OperacionPush {
  return operacionPushSchema.parse({
    op_id: op.op_id,
    ...(op.reemplaza_op_id ? { reemplaza_op_id: op.reemplaza_op_id } : {}),
    tipo: op.tipo,
    entidad: op.entidad,
    entidad_id: op.entidad_id,
    base_version: op.base_version,
    datos: op.datos,
    creada_en: op.creada_en,
  });
}
function leerComprobante(texto: string): ComprobanteEnvio {
  const entrada: unknown = JSON.parse(texto);
  if (
    typeof entrada !== 'object' ||
    entrada === null ||
    Object.keys(entrada).length !== 2 ||
    !('id' in entrada) ||
    !('operaciones' in entrada) ||
    !Array.isArray(entrada.operaciones) ||
    entrada.operaciones.length < 1 ||
    entrada.operaciones.length > 50
  )
    throw new ErrorColaSync();
  const id = idSchema.parse(entrada.id);
  const operaciones = entrada.operaciones.map((valor: unknown) => idSchema.parse(valor));
  if (new Set(operaciones).size !== operaciones.length) throw new ErrorColaSync();
  return { id, operaciones };
}

/** Selección, confirmación y liberación atómicas; el transporte y la espera pertenecen al motor. */
export class ColaSync {
  private readonly contexto: ContextoLocal;
  constructor(
    private readonly base: BaseLocal,
    contexto: ContextoLocal,
    private readonly adaptadores = new AdaptadoresCola(),
  ) {
    this.contexto = Object.freeze({ ...contexto });
  }

  async preparar(): Promise<EnvioLocal | null> {
    return this.base.transaction('rw', this.base.outbox, this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      let comprobante = await this.actual();
      let elegidas: OperacionLocal[];
      if (comprobante) elegidas = await this.recuperar(comprobante);
      else {
        const filas = await this.base.outbox
          .where('empresa_id')
          .equals(this.contexto.empresa_id)
          .sortBy('orden');
        const registros = new Set<string>();
        const referencias = new Set(filas.map((fila) => `${fila.entidad}:${fila.entidad_id}`));
        elegidas = [];
        for (const fila of filas) {
          const clave =
            fila.entidad === 'cliente_etiqueta' && fila.referencias
              ? `cliente_etiqueta:${fila.referencias.find((r) => r.entidad === 'cliente')?.id}:${fila.referencias.find((r) => r.entidad === 'etiqueta')?.id}`
              : `${fila.entidad}:${fila.registro_id ?? fila.entidad_id}`;
          // Incluso un error impide adelantar otra operación de ese registro.
          if (registros.has(clave)) continue;
          registros.add(clave);
          if (
            fila.estado !== 'pendiente' ||
            fila.depende_de !== null ||
            fila.referencias?.some((ref) => referencias.has(`${ref.entidad}:${ref.id}`))
          )
            continue;
          this.adaptadores.obtener(fila.entidad);
          elegidas.push(fila);
          if (elegidas.length === 50) break;
        }
        if (!elegidas.length) return null;
        comprobante = { id: crearId(), operaciones: elegidas.map((op) => op.op_id) };
      }
      const acotadas: OperacionLocal[] = [];
      for (const [indice, op] of elegidas.entries()) {
        const bytes = new TextEncoder().encode(
          JSON.stringify({ operaciones: [...acotadas.map(sobre), sobre(op)] }),
        ).byteLength;
        if (bytes > MAX_BYTES_LOTE_SYNC) {
          if (!acotadas.length) {
            await this.base.outbox.put({
              ...op,
              estado: 'error',
              incidencia: {
                tipo: 'rechazo',
                code: 'VALIDACION',
                detail:
                  'El cambio excede el tamaño permitido. Reduce su contenido antes de volver a capturar.',
              },
            });
            continue;
          }
          for (const restante of elegidas.slice(indice))
            if (restante.estado === 'sincronizando')
              await this.base.outbox.put({ ...restante, estado: 'pendiente' });
          break;
        }
        acotadas.push(op);
      }
      if (!acotadas.length) {
        await this.base.meta.delete(CLAVE_ENVIO);
        return null;
      }
      if (acotadas.length !== elegidas.length)
        comprobante = { id: crearId(), operaciones: acotadas.map((op) => op.op_id) };
      elegidas = acotadas;
      const operaciones = elegidas.map(sobre);
      for (const op of elegidas) {
        if (
          !Number.isSafeInteger(op.intentos) ||
          op.intentos < 0 ||
          op.intentos >= Number.MAX_SAFE_INTEGER
        )
          throw new ErrorColaSync();
        await this.base.outbox.put({ ...op, intentos: op.intentos + 1, estado: 'sincronizando' });
      }
      await this.base.meta.put({ clave: CLAVE_ENVIO, valor: JSON.stringify(comprobante) });
      return Object.freeze({ id: comprobante.id, operaciones });
    });
  }

  async confirmar(envio: EnvioLocal, entrada: unknown): Promise<boolean> {
    idSchema.parse(envio.id);
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const comprobante = await this.actual();
      if (!comprobante || comprobante.id !== envio.id) return false;
      const operaciones = await this.recuperar(comprobante);
      const respuesta = syncPushRespuestaSchema.parse(entrada);
      if (respuesta.resultados.length !== operaciones.length) throw new ErrorColaSync();
      // Se comprueba todo el lote antes de borrar o liberar operaciones.
      const preparadas = operaciones.map((op, indice) => {
        const resultado = respuesta.resultados[indice];
        if (
          !resultado ||
          resultado.op_id !== op.op_id ||
          resultado.entidad !== op.entidad ||
          resultado.entidad_id !== op.entidad_id
        )
          throw new ErrorColaSync();
        const copia =
          resultado.estado === 'rechazada'
            ? null
            : this.adaptadores.obtener(op.entidad).validar(resultado, this.contexto, op);
        return { op, resultado, copia };
      });
      for (const preparada of preparadas) {
        const { resultado, copia } = preparada;
        const op =
          copia?.entidad === 'cliente_etiqueta' && 'datos' in resultado
            ? await adoptarAsociacion(
                this.base,
                this.contexto,
                preparada.op,
                clienteEtiquetaSchema.parse(resultado.datos),
              )
            : preparada.op;
        if (copia) {
          const anterior = await this.base.remotos.get([
            this.contexto.empresa_id,
            op.entidad,
            op.registro_id ?? op.entidad_id,
          ]);
          if (
            !anterior ||
            copia.version > anterior.version ||
            (copia.version === anterior.version && anterior.accion !== 'delete')
          )
            // Una respuesta push no trae vigencia del padre: pull confirma una restauración.
            if (!(anterior?.marca && anterior.accion === 'delete' && copia.accion === 'upsert'))
              await this.base.remotos.put({
                ...copia,
                empresa_id: this.contexto.empresa_id,
                ...(anterior?.marca ? { marca: anterior.marca } : {}),
                ...copiaAsociacion(
                  copia,
                  'datos' in resultado ? resultado.datos : anterior?.asociacion,
                ),
              });
        }
        if (resultado.estado === 'ok' || resultado.estado === 'duplicada') {
          if (op.orden === undefined) throw new ErrorColaSync();
          await this.base.outbox.delete(op.orden);
          const siguientes = await this.pendientes(op);
          for (const hija of siguientes.filter((fila) => fila.depende_de === op.op_id)) {
            // Solo se cambia la versión de una operación que nunca se ha enviado.
            if (hija.intentos !== 0 || hija.estado === 'sincronizando') throw new ErrorColaSync();
            await this.base.outbox.put({
              ...hija,
              depende_de: null,
              base_version: resultado.version,
            });
          }
        } else {
          let incidencia: IncidenciaSync;
          if (resultado.estado === 'conflicto')
            incidencia = {
              tipo: 'conflicto',
              code: 'VERSION_CONFLICT',
              detail:
                'El registro cambió en otro dispositivo. Revisa los cambios antes de enviarlos otra vez.',
            };
          else {
            incidencia = {
              tipo: 'rechazo',
              code: resultado.code,
              detail: resultado.detail,
              ...(resultado.limite === undefined ? {} : { limite: resultado.limite }),
              ...(resultado.usado === undefined ? {} : { usado: resultado.usado }),
              ...(resultado.maximo === undefined ? {} : { maximo: resultado.maximo }),
            };
          }
          await this.base.outbox.put({ ...op, estado: 'error', incidencia });
        }
        await this.reconciliar(op);
      }
      await this.base.meta.delete(CLAVE_ENVIO);
      return true;
    });
  }

  async interrumpir(
    envio: EnvioLocal,
    motivo: 'transitorio' | 'sesion' | 'version' | 'limite' = 'transitorio',
  ): Promise<void> {
    await this.base.transaction('rw', this.base.outbox, this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      const comprobante = await this.actual();
      if (!comprobante || comprobante.id !== envio.id) return;
      for (const op of await this.recuperar(comprobante)) {
        const datos = { ...op };
        delete datos.incidencia;
        const incidencia: IncidenciaSync = {
          tipo: 'transitorio',
          code: 'SIN_CONEXION',
          detail: 'No se pudo enviar. Revisa tu conexión y vuelve a intentar.',
        };
        await this.base.outbox.put({
          ...datos,
          intentos: motivo === 'transitorio' ? op.intentos : Math.max(0, op.intentos - 1),
          estado: motivo === 'transitorio' && op.intentos >= 4 ? 'error' : 'pendiente',
          ...(motivo === 'transitorio' ? { incidencia } : {}),
        });
      }
      await this.base.meta.delete(CLAVE_ENVIO);
    });
  }

  private async reconciliar(op: OperacionLocal): Promise<void> {
    const copia = await this.base.remotos.get([
      this.contexto.empresa_id,
      op.entidad,
      op.registro_id ?? op.entidad_id,
    ]);
    if (!copia) return;
    const tabla = this.base.entidad(op.entidad);
    const id = op.registro_id ?? op.entidad_id;
    const anterior = await tabla.get([this.contexto.empresa_id, id]);
    const pendientes = await this.pendientes(op);
    const reconstruida = this.adaptadores
      .obtener(op.entidad)
      .reconstruir(copia, pendientes, this.contexto, anterior);
    if (!reconstruida) {
      await tabla.delete([this.contexto.empresa_id, id]);
      return;
    }
    const revision =
      pendientes.reduce(
        (maximo, fila) => Math.max(maximo, fila.revision_local),
        Math.max(anterior?.revision_local ?? 0, op.revision_local),
      ) + 1;
    if (!Number.isSafeInteger(revision)) throw new ErrorColaSync();
    await tabla.put({
      ...reconstruida,
      empresa_id: this.contexto.empresa_id,
      id,
      version_servidor: copia.version,
      revision_local: revision,
      estado_sync: pendientes.length ? 'pendiente' : 'sincronizado',
    });
  }

  private pendientes(op: OperacionLocal) {
    return this.base.outbox
      .where('empresa_id')
      .equals(this.contexto.empresa_id)
      .filter(
        (fila) =>
          fila.entidad === op.entidad &&
          (fila.registro_id ?? fila.entidad_id) === (op.registro_id ?? op.entidad_id),
      )
      .sortBy('orden');
  }
  private async actual(): Promise<ComprobanteEnvio | null> {
    const meta = await this.base.meta.get(CLAVE_ENVIO);
    if (!meta?.valor) return null;
    try {
      return leerComprobante(meta.valor);
    } catch {
      throw new ErrorColaSync();
    }
  }
  private async recuperar(comprobante: ComprobanteEnvio): Promise<OperacionLocal[]> {
    const operaciones: OperacionLocal[] = [];
    for (const id of comprobante.operaciones) {
      const fila = await this.base.outbox.where('op_id').equals(id).first();
      if (
        !fila ||
        fila.empresa_id !== this.contexto.empresa_id ||
        fila.estado !== 'sincronizando' ||
        fila.depende_de !== null
      )
        throw new ErrorColaSync();
      operaciones.push(fila);
    }
    return operaciones;
  }
}
