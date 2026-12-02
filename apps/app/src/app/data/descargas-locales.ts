import {
  ESQUEMAS_ENTIDAD,
  ENTIDADES_SYNC,
  clienteConsultaSchema,
  productoRespuestaSchema,
  cotizacionCopiaSyncSchema,
  pedidoCopiaSyncSchema,
  notaVentaCopiaSyncSchema,
  pagoCopiaSyncSchema,
  crearId,
  cursorSyncSchema,
  idSchema,
  jsonObjetoSchema,
  syncBootstrapRespuestaSchema,
  syncPullRespuestaSchema,
  type CambioSync,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, RegistroLectura } from './modelos-locales.js';
import { copiaAsociacion } from './copias-asociaciones.js';
import { CORTE_COBRANZA_LOCAL, guardarDescargaCobranza } from './cobranza-descargada.js';

export interface DescargaLocal {
  readonly id: string;
  readonly tipo: 'bootstrap' | 'pull';
  readonly cursor: string | null;
  readonly avance: AvanceDescargaLocal;
}

interface AvanceDescargaLocal {
  readonly paginas: number;
  readonly recibidos: number;
  readonly aplicados: number;
  readonly total: number | null;
}

const AVANCE_INICIAL: AvanceDescargaLocal = Object.freeze({
  paginas: 0,
  recibidos: 0,
  aplicados: 0,
  total: null,
});

export class ErrorDescargaLocal extends Error {
  constructor() {
    super('No se pudo aplicar la descarga. Vuelve a sincronizar.');
    this.name = 'ErrorDescargaLocal';
  }
}

function contador(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= 0;
}

function validarAvance(avance: unknown): AvanceDescargaLocal {
  if (
    typeof avance !== 'object' ||
    avance === null ||
    !('paginas' in avance) ||
    !('recibidos' in avance) ||
    !('aplicados' in avance) ||
    !('total' in avance) ||
    !contador(avance.paginas) ||
    !contador(avance.recibidos) ||
    !contador(avance.aplicados) ||
    !(avance.total === null || (contador(avance.total) && avance.total >= avance.paginas))
  )
    throw new ErrorDescargaLocal();
  return {
    paginas: avance.paginas,
    recibidos: avance.recibidos,
    aplicados: avance.aplicados,
    total: avance.total,
  };
}

function validarDescarga(entrada: unknown): DescargaLocal {
  if (
    typeof entrada !== 'object' ||
    entrada === null ||
    Object.keys(entrada).length !== 3 ||
    !('id' in entrada) ||
    !('tipo' in entrada) ||
    !('cursor' in entrada) ||
    (entrada.tipo !== 'bootstrap' && entrada.tipo !== 'pull')
  )
    throw new ErrorDescargaLocal();
  const id = idSchema.safeParse(entrada.id);
  const cursor = cursorSyncSchema.nullable().safeParse(entrada.cursor);
  if (!id.success || !cursor.success) throw new ErrorDescargaLocal();
  return {
    id: id.data,
    tipo: entrada.tipo,
    cursor: cursor.data,
    avance: AVANCE_INICIAL,
  };
}

function preparar(cambio: CambioSync, empresa: string): CambioSync {
  if (cambio.accion === 'delete') return { ...cambio, datos: null };
  const completa =
    cambio.entidad === 'cotizacion'
      ? cotizacionCopiaSyncSchema.safeParse(cambio.datos)
      : cambio.entidad === 'pedido'
        ? pedidoCopiaSyncSchema.safeParse(cambio.datos)
        : cambio.entidad === 'nota_venta' && 'partidas' in cambio.datos
          ? notaVentaCopiaSyncSchema.safeParse(cambio.datos)
          : cambio.entidad === 'pago'
            ? pagoCopiaSyncSchema.safeParse(cambio.datos)
            : ESQUEMAS_ENTIDAD[cambio.entidad].safeParse(cambio.datos);
  const resultado =
    !completa.success && cambio.entidad === 'cliente'
      ? clienteConsultaSchema.safeParse(cambio.datos)
      : !completa.success && cambio.entidad === 'producto'
        ? productoRespuestaSchema.safeParse(cambio.datos)
        : completa;
  if (!resultado.success) throw new ErrorDescargaLocal();
  const datos = resultado.data;
  if (
    datos.id !== cambio.id ||
    ('empresa_id' in datos &&
      datos.empresa_id !== empresa &&
      !(cambio.entidad === 'impuesto' && datos.empresa_id === null)) ||
    ('version' in datos && datos.version !== cambio.version) ||
    ('eliminado_en' in datos && datos.eliminado_en !== null) ||
    (cambio.entidad === 'cliente' &&
      (('bloqueado_en' in datos && datos.bloqueado_en !== null) ||
        ('anonimizado_en' in datos && datos.anonimizado_en !== null)))
  )
    throw new ErrorDescargaLocal();
  return { ...cambio, datos: jsonObjetoSchema.parse(datos) };
}

/** Sin red: aplica cada página, copias oficiales y avance de descarga en una transacción. */
export class DescargasLocales {
  private readonly contexto: ContextoLocal;
  constructor(
    private readonly base: BaseLocal,
    contexto: ContextoLocal,
  ) {
    this.contexto = Object.freeze({ ...contexto });
  }

  /** Respuesta REST autorizada: actualiza la copia local sin adelantar el cursor de sync. */
  async adoptarCotizacion(entrada: unknown): Promise<void> {
    const validacion = cotizacionCopiaSyncSchema.safeParse(entrada);
    if (!validacion.success) throw new ErrorDescargaLocal();
    const datos = validacion.data;
    const cambio = preparar(
      {
        entidad: 'cotizacion',
        accion: 'upsert',
        id: datos.id,
        version: datos.version,
        datos: jsonObjetoSchema.parse(datos),
      },
      this.contexto.empresa_id,
    );
    await this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const anterior = await this.base.remotos.get([
        this.contexto.empresa_id,
        'cotizacion',
        datos.id,
      ]);
      // REST no aporta la marca agregada de pull: una misma versión no ordena esas respuestas.
      if (anterior && datos.version <= anterior.version) return;
      await this.aplicarCambio(cambio);
    });
  }

  /** Adopta un pedido autorizado sin adelantar el cursor de descarga. */
  async adoptarPedido(entrada: unknown): Promise<void> {
    const validacion = pedidoCopiaSyncSchema.safeParse(entrada);
    if (!validacion.success) throw new ErrorDescargaLocal();
    const datos = validacion.data;
    const cambio = preparar(
      {
        entidad: 'pedido',
        accion: 'upsert',
        id: datos.id,
        version: datos.version,
        datos: jsonObjetoSchema.parse(datos),
      },
      this.contexto.empresa_id,
    );
    await this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const anterior = await this.base.remotos.get([this.contexto.empresa_id, 'pedido', datos.id]);
      // REST no aporta la marca agregada de pull: una misma versión no ordena esas respuestas.
      if (anterior && datos.version <= anterior.version) return;
      await this.aplicarCambio(cambio);
    });
  }

  /** Adopta una nota de venta autorizada sin adelantar el cursor de descarga. */
  async adoptarNotaVenta(entrada: unknown): Promise<void> {
    const validacion = notaVentaCopiaSyncSchema.safeParse(entrada);
    if (!validacion.success) throw new ErrorDescargaLocal();
    const datos = validacion.data;
    const cambio = preparar(
      {
        entidad: 'nota_venta',
        accion: 'upsert',
        id: datos.id,
        version: datos.version,
        datos: jsonObjetoSchema.parse(datos),
      },
      this.contexto.empresa_id,
    );
    await this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const anterior = await this.base.remotos.get([
        this.contexto.empresa_id,
        'nota_venta',
        datos.id,
      ]);
      // REST no aporta la marca agregada de pull: una misma versión no ordena esas respuestas.
      if (anterior && datos.version <= anterior.version) return;
      await this.aplicarCambio(cambio);
    });
  }

  async iniciar(tipo: DescargaLocal['tipo']): Promise<DescargaLocal> {
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      const pendiente = await this.actual();
      if (pendiente) {
        if (pendiente.tipo !== tipo) throw new ErrorDescargaLocal();
        return Object.freeze(pendiente);
      }
      const guardado = (await this.base.meta.get('sync:cursor'))?.valor ?? null;
      if (tipo === 'bootstrap' && guardado !== null) throw new ErrorDescargaLocal();
      const cursor = tipo === 'pull' ? guardado : null;
      if (tipo === 'pull' && cursor === null) throw new ErrorDescargaLocal();
      const descarga = validarDescarga({ id: crearId(), tipo, cursor });
      await this.guardar(descarga);
      return Object.freeze(descarga);
    });
  }

  /** Una respuesta REST autorizada actualiza el recibo sin avanzar el cursor de descarga. */
  async adoptarPago(entrada: unknown): Promise<void> {
    const validacion = pagoCopiaSyncSchema.safeParse(entrada);
    if (!validacion.success) throw new ErrorDescargaLocal();
    const datos = validacion.data;
    const cambio = preparar(
      {
        entidad: 'pago',
        accion: 'upsert',
        id: datos.id,
        version: datos.version,
        datos: jsonObjetoSchema.parse(datos),
      },
      this.contexto.empresa_id,
    );
    await this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const anterior = await this.base.remotos.get([this.contexto.empresa_id, 'pago', datos.id]);
      if (anterior && datos.version <= anterior.version) return;
      await this.aplicarCambio(cambio);
    });
  }

  /** Filas de la página escritas de verdad; el traslape re-envía filas ya presentes. */
  async aplicar(
    descarga: DescargaLocal,
    entrada: unknown,
    fraccion = 0,
  ): Promise<{ siguiente: DescargaLocal | null; aplicados: number; avance: AvanceDescargaLocal }> {
    validarDescarga({ id: descarga.id, tipo: descarga.tipo, cursor: descarga.cursor });
    const bootstrap =
      descarga.tipo === 'bootstrap' ? syncBootstrapRespuestaSchema.parse(entrada) : null;
    const respuesta = bootstrap ?? syncPullRespuestaSchema.parse(entrada);
    if (respuesta.siguiente_cursor !== null && respuesta.siguiente_cursor === descarga.cursor)
      throw new ErrorDescargaLocal();
    if (bootstrap && bootstrap.suscripcion.suscripcion.empresa_id !== this.contexto.empresa_id)
      throw new ErrorDescargaLocal();
    const cambios = respuesta.cambios.map((cambio) => preparar(cambio, this.contexto.empresa_id));
    if (new Set(cambios.map((cambio) => `${cambio.entidad}:${cambio.id}`)).size !== cambios.length)
      throw new ErrorDescargaLocal();
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const actual = await this.actual();
      if (
        !actual ||
        actual.id !== descarga.id ||
        actual.tipo !== descarga.tipo ||
        actual.cursor !== descarga.cursor
      )
        throw new ErrorDescargaLocal();
      const confirmados: CambioSync[] = [];
      for (const cambio of cambios) if (await this.aplicarCambio(cambio)) confirmados.push(cambio);
      const aplicados = confirmados.length;
      const entidades: unknown =
        bootstrap?.entidades ??
        JSON.parse((await this.base.meta.get('sync:entidades'))?.valor ?? '[]');
      if (
        Array.isArray(entidades) &&
        ['cliente', 'nota_venta', 'pago'].every((e) => entidades.includes(e))
      ) {
        await guardarDescargaCobranza(
          this.base,
          this.contexto.empresa_id,
          confirmados,
          respuesta.siguiente_cursor === null,
          bootstrap === null,
        );
      }
      const paginas = actual.avance.paginas + 1;
      const estimacion =
        fraccion > 0 && fraccion < 1 ? Math.ceil(paginas / fraccion) : actual.avance.total;
      const avance: AvanceDescargaLocal = {
        paginas,
        recibidos: actual.avance.recibidos + cambios.length,
        aplicados: actual.avance.aplicados + aplicados,
        total: respuesta.siguiente_cursor
          ? estimacion === null
            ? null
            : Math.max(paginas + 1, estimacion)
          : paginas,
      };
      if (respuesta.siguiente_cursor) {
        const siguiente = { ...actual, cursor: respuesta.siguiente_cursor, avance };
        await this.guardar(siguiente);
        return { siguiente: Object.freeze(siguiente), aplicados, avance };
      }
      await this.base.meta.put({ clave: 'sync:cursor', valor: respuesta.cursor });
      await this.base.meta.bulkDelete(['sync:descarga', 'sync:avance-descarga']);
      if (bootstrap) {
        await this.base.meta.put({
          clave: 'sync:suscripcion',
          valor: JSON.stringify(bootstrap.suscripcion),
        });
        await this.base.meta.put({
          clave: 'sync:entidades',
          valor: JSON.stringify(bootstrap.entidades),
        });
      }
      return { siguiente: null, aplicados, avance };
    });
  }

  /** Cambio de derechos: retira lecturas y copias oficiales; conserva operaciones para revisión. */
  async retirarLecturas(): Promise<void> {
    await this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      for (const entidad of ENTIDADES_SYNC) await this.base.entidad(entidad).clear();
      await this.base.remotos.clear();
      await this.base.cobranza.clear();
      await this.base.meta.filter((m) => m.clave.startsWith('inventario:kardex:')).delete();
      await this.base.meta.bulkDelete([
        'sync:cursor',
        'sync:descarga',
        'sync:avance-descarga',
        'sync:suscripcion',
        'sync:entidades',
        'sync:envio',
        'pagos:metodos',
        'panel:resumen',
        CORTE_COBRANZA_LOCAL,
      ]);
      await this.base.meta.put({ clave: 'panel:generacion', valor: crearId() });
      await this.base.meta.filter((m) => m.clave.startsWith('avisos:')).delete();
      await this.base.meta.put({ clave: 'avisos:generacion', valor: crearId() });
      await this.base.outbox
        .where('empresa_id')
        .equals(this.contexto.empresa_id)
        .filter((op) => op.estado === 'sincronizando')
        .modify({ estado: 'pendiente' });
    });
  }

  /** True cuando el cambio movió la fila de la entidad; el traslape suele devolver false. */
  private async aplicarCambio(cambio: CambioSync): Promise<boolean> {
    const empresa_id = this.contexto.empresa_id;
    const clave = [empresa_id, cambio.entidad, cambio.id] as [
      string,
      typeof cambio.entidad,
      string,
    ];
    const anteriorRemoto = await this.base.remotos.get(clave);
    const tabla = this.base.entidad(cambio.entidad);
    const anterior = await tabla.get([empresa_id, cambio.id]);
    const version = Math.max(anteriorRemoto?.version ?? 0, anterior?.version_servidor ?? 0);
    const posterior =
      anteriorRemoto?.marca !== undefined &&
      cambio.marca !== undefined &&
      cambio.marca > anteriorRemoto.marca;
    if (
      cambio.version < version ||
      (cambio.version === version &&
        anteriorRemoto?.marca !== undefined &&
        (cambio.marca === undefined || cambio.marca < anteriorRemoto.marca)) ||
      (anteriorRemoto?.accion === 'delete' &&
        cambio.accion === 'upsert' &&
        cambio.version === anteriorRemoto.version &&
        !posterior)
    )
      return false;
    await this.base.remotos.put({
      ...cambio,
      empresa_id,
      ...copiaAsociacion(cambio, anteriorRemoto?.asociacion ?? anterior?.datos),
    });
    if (cambio.accion === 'delete') {
      await tabla.delete([empresa_id, cambio.id]);
      return true;
    }
    const pendiente = await this.base.outbox
      .where('empresa_id')
      .equals(empresa_id)
      .filter(
        (op) => op.entidad === cambio.entidad && (op.registro_id ?? op.entidad_id) === cambio.id,
      )
      .last();
    if (pendiente && anterior) {
      const estado =
        cambio.entidad === 'cotizacion'
          ? cotizacionCopiaSyncSchema.parse(cambio.datos).estado
          : cambio.entidad === 'pedido'
            ? pedidoCopiaSyncSchema.parse(cambio.datos).estado
            : cambio.entidad === 'nota_venta' && 'partidas' in cambio.datos
              ? notaVentaCopiaSyncSchema.parse(cambio.datos).estado
              : null;
      if (estado === null || estado === 'borrador') return false;
      // Una propuesta pendiente sigue en outbox; nunca oculta un estado oficial no editable.
    }
    if (
      anterior?.version_servidor === cambio.version &&
      JSON.stringify(anterior.datos) === JSON.stringify(cambio.datos)
    )
      return false;
    const revision = Math.max(anterior?.revision_local ?? 0, pendiente?.revision_local ?? 0) + 1;
    if (!Number.isSafeInteger(revision)) throw new ErrorDescargaLocal();
    // preparar() correlacionó entidad y esquema, ids, empresa y versión antes de abrir la transacción.
    const fila = {
      empresa_id,
      id: cambio.id,
      datos: cambio.datos,
      version_servidor: cambio.version,
      revision_local: revision,
      estado_sync: pendiente ? 'pendiente' : 'sincronizado',
      eliminado_en: null,
    } as RegistroLectura;
    await tabla.put(fila);
    return true;
  }

  private async actual(): Promise<DescargaLocal | null> {
    const [meta, progreso] = await this.base.meta.bulkGet([
      'sync:descarga',
      'sync:avance-descarga',
    ]);
    if (!meta?.valor) return null;
    let descarga: DescargaLocal;
    try {
      descarga = validarDescarga(JSON.parse(meta.valor));
    } catch {
      throw new ErrorDescargaLocal();
    }
    if (!progreso?.valor) return descarga;
    try {
      const avance: unknown = JSON.parse(progreso.valor);
      if (
        typeof avance === 'object' &&
        avance !== null &&
        'id' in avance &&
        avance.id === descarga.id &&
        'cursor' in avance &&
        avance.cursor === descarga.cursor
      )
        return { ...descarga, avance: validarAvance(avance) };
    } catch {
      // Un dato de presentación dañado no impide continuar desde el cursor confirmado.
    }
    return descarga;
  }
  private async guardar(descarga: DescargaLocal): Promise<void> {
    const { id, tipo, cursor, avance } = descarga;
    await this.base.meta.bulkPut([
      { clave: 'sync:descarga', valor: JSON.stringify({ id, tipo, cursor }) },
      { clave: 'sync:avance-descarga', valor: JSON.stringify({ id, cursor, ...avance }) },
    ]);
  }
}
