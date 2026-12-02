import { proyectarPedidoLocal, datosCapturaPedido } from './pedido-proyeccion.js';
import { notaVentaPrueba } from './nota-venta-prueba.js';
import { pagoPrueba } from './pago-prueba.js';
import { Dexie } from 'dexie';
import { proyectarCotizacionLocal, datosCapturaCotizacion } from './cotizacion-proyeccion.js';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import {
  crearId,
  clienteSchema,
  productoSchema,
  type CambioSync,
  type EmpresaSuscripcionRespuesta,
} from 'shared';
import { BaseLocal, ErrorContextoLocal, ESQUEMA_LOCAL_V1 } from './base-local.js';
import { DescargasLocales, ErrorDescargaLocal } from './descargas-locales.js';
import { CORTE_COBRANZA_LOCAL } from './cobranza-descargada.js';
import { CobranzaLocal } from './cobranza-local.js';
import { DatosSesion } from './datos-sesion.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import type { ContextoLocal, IdentidadLocal, RegistroLocal } from './modelos-locales.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { ErrorEscrituraLocal, RepositorioLocal } from './repositorio-local.js';

const abiertas: Dexie[] = [];
it('calcula el estado de cuenta local solo con los clientes y documentos del alcance vigente', async () => {
  const sesion = crearAccesoDiseno().sesion()!;
  const { perfil, suscripcion } = sesion;
  const { base, contexto, descargas } = await preparar({
    usuario_id: perfil.usuario.id,
    empresa_id: perfil.empresa.id,
    membresia_id: perfil.membresia.id,
  });
  const datos = new DatosSesion(base);
  await datos.preparar(
    {
      ...perfil,
      permisos: perfil.permisos.map((p) =>
        ['clientes.ver', 'cobranza.ver'].includes(p.clave) ? { ...p, alcance: 'propios' } : p,
      ),
    },
    suscripcion,
  );
  const visible = cliente(contexto);
  const ajeno = { ...cliente(contexto), responsable_id: crearId() };
  const nota = {
    ...notaVentaPrueba(contexto),
    cliente_id: visible.id,
    estado: 'emitida',
    vendedor_id: contexto.membresia_id,
    emitida_en: '2026-10-23T12:00:00Z',
    saldo: '17.42',
    fecha_vencimiento: '2026-10-23',
  } satisfies CambioSync['datos'];
  const otraNota = { ...nota, id: crearId(), vendedor_id: ajeno.responsable_id };
  otraNota.partidas = otraNota.partidas.map((partida) => ({
    ...partida,
    id: crearId(),
    nota_venta_id: otraNota.id,
  }));
  const notaUSD = { ...nota, id: crearId(), moneda: 'USD' };
  notaUSD.partidas = notaUSD.partidas.map((partida) => ({
    ...partida,
    id: crearId(),
    nota_venta_id: notaUSD.id,
  }));
  const pago = pagoPrueba(contexto, visible.id);
  const otroPago = { ...pago, id: crearId(), creado_por: ajeno.responsable_id };
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto, [
      upsert(visible),
      upsert(ajeno),
      ...[nota, otraNota, notaUSD].map((datos): CambioSync => ({
        entidad: 'nota_venta',
        accion: 'upsert',
        id: datos.id,
        version: datos.version,
        datos,
      })),
      ...[pago, otroPago].map((datos): CambioSync => ({
        entidad: 'pago',
        accion: 'upsert',
        id: datos.id,
        version: datos.version,
        datos,
      })),
    ]),
    entidades: ['cliente', 'nota_venta', 'pago'],
  });

  const lector = new CobranzaLocal(datos);
  const resumen = await lector.resumen({ limit: 50 }, 'clientes');
  expect(resumen?.resumen.datos.map((c) => c.id)).toEqual([visible.id]);
  expect(resumen?.resumen.saldo_clientes).toBe('7.41');
  const estado = await lector.estadoCuenta(visible.id, { limit: 50 });
  expect(estado?.notas.map((n) => n.id)).toEqual([nota.id]);
  expect(estado?.pagos.map((p) => p.id)).toEqual([pago.id]);
  const estadoUSD = await lector.estadoCuenta(visible.id, { limit: 50, moneda: 'USD' });
  expect(estadoUSD?.notas.map((n) => n.id)).toEqual([notaUSD.id]);
  expect(estadoUSD?.saldo_actual).toBe('17.42');
  expect(await lector.estadoCuenta(ajeno.id, { limit: 50 })).toBeNull();
});
it('prepara el corte de una PWA ya sincronizada en su siguiente descarga incremental', async () => {
  const { base, contexto, descargas } = await preparar();
  const guardado = cliente(contexto);
  await descargas.aplicar(
    await descargas.iniciar('bootstrap'),
    bootstrap(contexto, [upsert(guardado)]),
  );
  // Una instalación anterior ya tenía las copias, pero no generaba el corte de Cobros.
  await base.meta.put({
    clave: 'sync:entidades',
    valor: JSON.stringify(['cliente', 'nota_venta', 'pago']),
  });
  expect(await base.cobranza.count()).toBe(0);
  await descargas.aplicar(await descargas.iniciar('pull'), pagina());
  expect(
    await base.cobranza.get([contexto.empresa_id, 'corte', 'cliente', guardado.id]),
  ).toMatchObject({
    datos: { nombre: guardado.nombre },
  });
});
it('conserva el corte de Cobros hasta recibir la última página y retira las bajas de inmediato', async () => {
  const { base, contexto, descargas } = await preparar();
  const anterior = cliente(contexto);
  const fila = [contexto.empresa_id, 'corte', 'cliente', anterior.id] as const;
  const leer = () => base.cobranza.get([...fila]);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto, [upsert(anterior)]),
    entidades: ['cliente', 'nota_venta', 'pago'],
  });
  expect((await leer())?.datos).toMatchObject({ nombre: anterior.nombre });
  expect(await base.meta.get(CORTE_COBRANZA_LOCAL)).toBeDefined();

  const nuevo = { ...anterior, version: 2, nombre: 'Nombre corregido' };
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([upsert(nuevo)], null, 'pagina-pendiente'),
  );
  expect((await leer())?.datos).toMatchObject({ nombre: anterior.nombre });
  expect((await base.entidad('cliente').get([contexto.empresa_id, anterior.id]))?.datos).toEqual(
    nuevo,
  );
  await descargas.aplicar(await descargas.iniciar('pull'), pagina());
  expect((await leer())?.datos).toMatchObject({ nombre: nuevo.nombre });

  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina(
      [{ entidad: 'cliente', accion: 'delete', id: anterior.id, version: 3, datos: null }],
      null,
      'privacidad-pendiente',
    ),
  );
  expect(await leer()).toBeUndefined();
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([upsert(nuevo)]));
  expect(await leer()).toBeUndefined();
  await descargas.retirarLecturas();
  expect(await base.cobranza.count()).toBe(0);
  expect(await base.meta.get(CORTE_COBRANZA_LOCAL)).toBeUndefined();
});
it('guarda recibos completos y revierte la página si el pago contiene claves internas', async () => {
  const { base, contexto, descargas } = await preparar();
  const datos = pagoPrueba(contexto);
  const cambio: CambioSync = {
    entidad: 'pago',
    accion: 'upsert',
    id: datos.id,
    version: datos.version,
    datos,
  };
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto, [cambio]),
    entidades: ['pago'],
  });
  expect((await base.entidad('pago').get([contexto.empresa_id, datos.id]))?.datos).toEqual(datos);
  const cursor = (await base.meta.get('sync:cursor'))?.valor;
  await expect(
    descargas.aplicar(
      await descargas.iniciar('pull'),
      pagina([
        { ...cambio, version: 2, datos: { ...datos, version: 2, clave_idempotencia: 'privada' } },
      ]),
    ),
  ).rejects.toThrow(ErrorDescargaLocal);
  expect((await base.meta.get('sync:cursor'))?.valor).toBe(cursor);
  expect((await base.entidad('pago').get([contexto.empresa_id, datos.id]))?.version_servidor).toBe(
    1,
  );
});
it('adopta una nota REST sin avanzar el cursor ni retroceder su versión oficial', async () => {
  const { base, contexto, descargas } = await preparar(),
    datos = notaVentaPrueba(contexto);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), bootstrap(contexto));
  const cursor = (await base.meta.get('sync:cursor'))?.valor;
  await descargas.adoptarNotaVenta(datos);
  const final = { ...datos, version: 2, notas: 'Cabecera oficial actualizada' };
  await descargas.adoptarNotaVenta(final);
  await descargas.adoptarNotaVenta(datos);
  await descargas.adoptarNotaVenta({ ...final, notas: 'Misma versión sin marca de orden' });
  expect((await base.meta.get('sync:cursor'))?.valor).toBe(cursor);
  expect((await base.entidad('nota_venta').get([contexto.empresa_id, datos.id]))?.datos).toEqual(
    final,
  );
  await expect(descargas.adoptarNotaVenta({ ...datos, empresa_id: crearId() })).rejects.toThrow(
    ErrorDescargaLocal,
  );
});

it('una retirada de nota requiere una marca posterior para restaurar la misma versión', async () => {
  const { base, contexto, descargas } = await preparar(),
    datos = notaVentaPrueba(contexto);
  const cambio: CambioSync = {
    entidad: 'nota_venta',
    id: datos.id,
    version: 1,
    accion: 'upsert',
    datos,
    marca: '2026-10-24T12:00:00.000000Z',
  };
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto, [cambio]),
    entidades: ['nota_venta'],
  });
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...cambio, accion: 'delete', datos: null, marca: '2026-10-24T13:00:00.000000Z' }]),
  );
  await descargas.adoptarNotaVenta(datos);
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([cambio]));
  expect(await base.entidad('nota_venta').count()).toBe(0);
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...cambio, marca: '2026-10-24T14:00:00.000000Z' }]),
  );
  expect(await base.entidad('nota_venta').count()).toBe(1);
});

it('las notas oficiales emitidas y canceladas prevalecen y conservan la operación pendiente', async () => {
  const { base, contexto, descargas } = await preparar(),
    datos = notaVentaPrueba(contexto);
  await descargas.adoptarNotaVenta(datos);
  const fila = (await base.entidad('nota_venta').get([contexto.empresa_id, datos.id]))!;
  await base
    .entidad('nota_venta')
    .put({ ...fila, datos: { ...datos, notas: 'Propuesta por enviar' }, estado_sync: 'pendiente' });
  const op = {
    empresa_id: contexto.empresa_id,
    op_id: crearId(),
    entidad: 'nota_venta' as const,
    entidad_id: datos.id,
    tipo: 'nota_venta.actualizar',
    base_version: 1,
    datos: { captura: { notas: 'Propuesta por enviar' } },
    creada_en: '2026-10-24T12:00:00Z',
    revision_local: 2,
    estado: 'pendiente' as const,
    intentos: 0,
    depende_de: null,
  };
  await base.outbox.add(op);
  await descargas.adoptarNotaVenta({ ...datos, version: 2, notas: 'Cambio en otro equipo' });
  expect(
    (await base.entidad('nota_venta').get([contexto.empresa_id, datos.id]))?.datos,
  ).toMatchObject({ notas: 'Propuesta por enviar' });
  const emitida = {
    ...datos,
    version: 3,
    estado: 'emitida',
    emitida_en: '2026-10-24T13:00:00Z',
    fecha_vencimiento: datos.fecha_emision,
    saldo: datos.total,
  };
  await descargas.adoptarNotaVenta(emitida);
  expect((await base.entidad('nota_venta').get([contexto.empresa_id, datos.id]))?.datos).toEqual(
    emitida,
  );
  const cancelada = {
    ...emitida,
    version: 4,
    estado: 'cancelada',
    saldo: '0.00',
    cancelada_en: '2026-10-24T14:00:00Z',
    motivo_cancelacion: 'Cancelación sintética',
  };
  await descargas.adoptarNotaVenta(cancelada);
  expect((await base.entidad('nota_venta').get([contexto.empresa_id, datos.id]))?.datos).toEqual(
    cancelada,
  );
  expect(await base.outbox.where('op_id').equals(op.op_id).first()).toMatchObject(op);
});
it('descarga la nota completa y conserva compatibilidad con la cabecera anterior', async () => {
  const { base, contexto, descargas } = await preparar();
  const datos = notaVentaPrueba(contexto);
  const cambio: CambioSync = {
    entidad: 'nota_venta',
    accion: 'upsert',
    id: datos.id,
    version: 1,
    datos,
  };
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['nota_venta'],
    cambios: [cambio],
  });
  expect((await base.entidad('nota_venta').get([contexto.empresa_id, datos.id]))?.datos).toEqual(
    datos,
  );
  const cabecera = { ...datos, id: crearId() };
  Reflect.deleteProperty(cabecera, 'partidas');
  Reflect.deleteProperty(cabecera, 'cliente_nombre');
  Reflect.deleteProperty(cabecera, 'emitida_en');
  Reflect.deleteProperty(cabecera, 'notas');
  Reflect.deleteProperty(cabecera, 'moneda');
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...cambio, id: cabecera.id, datos: cabecera }]),
  );
  expect(await base.entidad('nota_venta').count()).toBe(2);
  const descarga = await descargas.iniciar('pull');
  await expect(
    descargas.aplicar(
      descarga,
      pagina([
        {
          ...cambio,
          datos: {
            ...datos,
            partidas: datos.partidas.map((p) => ({ ...p, costo_unitario: '99.00' })),
          },
        },
      ]),
    ),
  ).rejects.toThrow(ErrorDescargaLocal);
  expect((await base.entidad('nota_venta').get([contexto.empresa_id, datos.id]))?.datos).toEqual(
    datos,
  );
});
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of abiertas.splice(0)) await base.delete();
});
async function preparar(
  identidad: IdentidadLocal = {
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  },
) {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  const base = new BaseLocal('prueba-descargas', opciones);
  abiertas.push(base);
  const contexto = await base.iniciar(identidad);
  return {
    base,
    contexto,
    opciones,
    descargas: new DescargasLocales(base, contexto),
    repo: new RepositorioClientes(base, contexto),
  };
}
function cliente(contexto: ContextoLocal, id = crearId(), version = 1) {
  return clienteSchema.parse({
    id,
    empresa_id: contexto.empresa_id,
    version,
    creado_en: '2026-10-17T12:00:00Z',
    actualizado_en: '2026-10-17T12:00:00Z',
    eliminado_en: null,
    creado_por: contexto.membresia_id,
    actualizado_por: contexto.membresia_id,
    tipo: 'persona',
    nombre: 'Cliente sintético',
    razon_social: null,
    rfc: null,
    regimen_fiscal: null,
    cp_fiscal: null,
    uso_cfdi_defecto: null,
    correo: null,
    telefono: null,
    whatsapp: null,
    origen: 'manual',
    ciclo: 'cliente',
    responsable_id: contexto.membresia_id,
    limite_credito: null,
    dias_credito: 0,
    saldo_cache: '-0.01',
    acepta_contacto: true,
    aviso_entregado_en: null,
    bloqueado_en: null,
    anonimizado_en: null,
  });
}

function producto(contexto: ContextoLocal) {
  return productoSchema.parse({
    id: crearId(),
    empresa_id: contexto.empresa_id,
    version: 1,
    creado_en: '2026-10-18T12:00:00Z',
    actualizado_en: '2026-10-18T12:00:00Z',
    eliminado_en: null,
    creado_por: contexto.membresia_id,
    actualizado_por: contexto.membresia_id,
    tipo: 'producto',
    sku: null,
    codigo_barras: null,
    nombre: 'Producto sintético',
    descripcion: null,
    categoria_id: null,
    unidad_id: crearId(),
    impuesto_id: crearId(),
    precio_venta: '1234.50',
    precio_incluye_iva: true,
    costo: '78.90',
    controla_inventario: true,
    stock_minimo: '0.125',
    clave_prod_serv_sat: null,
    imagen_archivo_id: null,
    activo: true,
  });
}

it('acepta productos filtrados y reemplaza el costo previo también en la copia oficial', async () => {
  const { base, contexto, descargas } = await preparar();
  const datos = producto(contexto);
  const cambio: CambioSync = {
    entidad: 'producto',
    accion: 'upsert',
    id: datos.id,
    version: 1,
    datos,
  };
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['producto'],
    cambios: [cambio],
  });
  const { costo, ...sinCosto } = datos;
  expect(costo).toBe('78.90');
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...cambio, datos: sinCosto }]),
  );
  const repo = new RepositorioLocal(base, contexto, 'producto');
  const fila = await repo.obtener(datos.id);
  expect(fila?.datos.precio_venta).toBe('1234.50');
  expect(fila?.datos.stock_minimo).toBe('0.125');
  expect(Object.hasOwn(fila?.datos ?? {}, 'costo')).toBe(false);
  const remoto = await base.remotos.get([contexto.empresa_id, 'producto', datos.id]);
  expect(Object.hasOwn(remoto?.datos ?? {}, 'costo')).toBe(false);
  expect(await base.outbox.count()).toBe(0);
});

it('no revive productos retirados ni acepta productos ajenos o rutas privadas', async () => {
  const { base, contexto, descargas } = await preparar();
  const datos = producto(contexto);
  const cambio: CambioSync = {
    entidad: 'producto',
    accion: 'upsert',
    id: datos.id,
    version: 1,
    datos,
  };
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['producto'],
    cambios: [cambio],
  });
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ entidad: 'producto', accion: 'delete', id: datos.id, version: 2, datos: null }]),
  );
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([cambio]));
  expect(await base.entidad('producto').count()).toBe(0);
  const pendiente = await descargas.iniciar('pull');
  await expect(
    descargas.aplicar(
      pendiente,
      pagina([{ ...cambio, version: 3, datos: { ...datos, version: 3, empresa_id: crearId() } }]),
    ),
  ).rejects.toThrow(ErrorDescargaLocal);
  await expect(
    descargas.aplicar(
      pendiente,
      pagina([
        {
          ...cambio,
          version: 3,
          datos: { ...datos, version: 3, ruta_storage: 'privada/sintetica' },
        },
      ]),
    ),
  ).rejects.toThrow(ErrorDescargaLocal);
  expect(await base.entidad('producto').count()).toBe(0);
});
function suscripcion(empresa_id: string): EmpresaSuscripcionRespuesta {
  return {
    suscripcion: {
      id: crearId(),
      empresa_id,
      estado: 'activa',
      periodicidad: 'mensual',
      inicio_en: '2026-10-17T00:00:00Z',
      periodo_actual_fin: null,
      gracia_hasta: null,
      cancelar_al_final: false,
    },
    estado_efectivo: 'activa',
    modo: 'escritura',
    plan: {
      id: crearId(),
      clave: 'gratis',
      nombre: 'Gratis',
      precio_mensual_mxn: '0.00',
      precio_anual_mxn: '0.00',
    },
    capacidades: ['crm'],
    limites: {
      usuarios: { maximo: 1, usado: '1' },
      clientes: { maximo: 30, usado: '1' },
      productos: { maximo: 30, usado: '0' },
      archivos_mb: { maximo: 50, usado: '0' },
    },
  };
}
function upsert(datos: ReturnType<typeof cliente>): CambioSync {
  return { entidad: 'cliente', accion: 'upsert', id: datos.id, version: datos.version, datos };
}
function pagina(
  cambios: CambioSync[] = [],
  cursor: string | null = 'final-sintetico',
  siguiente_cursor: string | null = null,
) {
  return { cambios, cursor, siguiente_cursor };
}
function bootstrap(
  contexto: ContextoLocal,
  cambios: CambioSync[] = [],
  cursor: string | null = 'inicial-sintetico',
  siguiente_cursor: string | null = null,
) {
  return {
    ...pagina(cambios, cursor, siguiente_cursor),
    suscripcion: suscripcion(contexto.empresa_id),
    entidades: ['cliente', 'unidad_medida', 'impuesto'],
  };
}

it.each(['contacto', 'direccion', 'etiqueta', 'cliente_etiqueta'] as const)(
  'restablece %s tras una baja heredada y descarta páginas anteriores con la misma versión',
  async (entidad) => {
    const { base, contexto, descargas } = await preparar();
    const comun = {
      id: crearId(),
      empresa_id: contexto.empresa_id,
      version: 1,
      creado_en: '2026-10-19T12:00:00Z',
      actualizado_en: '2026-10-19T12:00:00Z',
      eliminado_en: null,
      creado_por: contexto.membresia_id,
      actualizado_por: contexto.membresia_id,
    };
    const padre = crearId();
    const campos = {
      contacto: {
        cliente_id: padre,
        nombre: 'Contacto sintético',
        puesto: null,
        correo: null,
        telefono: null,
        whatsapp: null,
        es_principal: false,
      },
      direccion: {
        cliente_id: padre,
        tipo: 'entrega',
        calle: 'Calle sintética',
        num_exterior: null,
        num_interior: null,
        colonia: null,
        municipio: null,
        estado: null,
        cp: '00123',
        referencias: null,
      },
      etiqueta: { nombre: 'Etiqueta sintética', color: null },
      cliente_etiqueta: { cliente_id: padre, etiqueta_id: crearId() },
    };
    const cambio: CambioSync = {
      entidad,
      id: comun.id,
      version: 1,
      accion: 'upsert',
      marca: '2026-10-19T12:00:00.000001Z',
      datos: { ...comun, ...campos[entidad] },
    };
    await descargas.aplicar(await descargas.iniciar('bootstrap'), {
      ...bootstrap(contexto),
      entidades: [entidad],
      cambios: [cambio],
    });
    const clave: [string, string] = [contexto.empresa_id, comun.id];
    const baja: CambioSync = {
      entidad,
      id: comun.id,
      version: 1,
      accion: 'delete',
      marca: '2026-10-19T12:00:00.000002Z',
      datos: null,
    };
    await descargas.aplicar(await descargas.iniciar('pull'), pagina([baja]));
    expect(await base.entidad(entidad).get(clave)).toBeUndefined();
    await descargas.aplicar(await descargas.iniciar('pull'), pagina([cambio]));
    expect(await base.entidad(entidad).get(clave)).toBeUndefined();
    const restaurado = { ...cambio, marca: '2026-10-19T12:00:00.000003Z' };
    await descargas.aplicar(await descargas.iniciar('pull'), pagina([restaurado]));
    expect((await base.entidad(entidad).get(clave))?.datos).toEqual(cambio.datos);
    for (const viejo of [baja, cambio, { ...cambio, marca: undefined }])
      await descargas.aplicar(await descargas.iniciar('pull'), pagina([viejo]));
    expect((await base.entidad(entidad).get(clave))?.datos).toEqual(cambio.datos);
    expect((await base.remotos.get([contexto.empresa_id, entidad, comun.id]))?.marca).toBe(
      restaurado.marca,
    );
    // Un cambio real de la fila con versión mayor sigue prevaleciendo.
    await descargas.aplicar(await descargas.iniciar('pull'), pagina([{ ...baja, version: 2 }]));
    await descargas.aplicar(await descargas.iniciar('pull'), pagina([restaurado]));
    expect(await base.entidad(entidad).get(clave)).toBeUndefined();
  },
);

it('aplica versiones de impuestos de siete campos y no revive retiradas con páginas antiguas', async () => {
  const { base, contexto, descargas } = await preparar();
  const propio = {
    id: crearId(),
    empresa_id: contexto.empresa_id,
    clave: 'iva_16',
    nombre: 'IVA propio',
    tipo: 'IVA',
    tasa: '0.1600',
    codigo_sat: '002',
  };
  const global = { ...propio, id: crearId(), empresa_id: null, nombre: 'IVA del sistema' };
  const cambio = (version: number): CambioSync => ({
    entidad: 'impuesto',
    accion: 'upsert',
    id: propio.id,
    version,
    datos: { ...propio, nombre: `IVA propio versión ${version}` },
  });
  await descargas.aplicar(
    await descargas.iniciar('bootstrap'),
    bootstrap(contexto, [
      cambio(1),
      { entidad: 'impuesto', accion: 'upsert', id: global.id, version: 1, datos: global },
    ]),
  );
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([cambio(2)]));
  const tabla = base.entidad('impuesto');
  const confirmada = await tabla.get([contexto.empresa_id, propio.id]);
  expect(confirmada?.version_servidor).toBe(2);
  expect(confirmada?.datos).toEqual({ ...propio, nombre: 'IVA propio versión 2' });
  expect(Object.keys(confirmada?.datos ?? {})).toHaveLength(7);
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ entidad: 'impuesto', accion: 'delete', id: propio.id, version: 3, datos: null }]),
  );
  for (const version of [2, 3]) {
    await descargas.aplicar(await descargas.iniciar('pull'), pagina([cambio(version)]));
    expect(await tabla.get([contexto.empresa_id, propio.id])).toBeUndefined();
  }
  expect((await tabla.get([contexto.empresa_id, global.id]))?.datos).toEqual(global);
  expect((await base.remotos.get([contexto.empresa_id, 'impuesto', propio.id]))?.version).toBe(3);
});

it('confirma páginas, copias y checkpoint solo al terminar, y reanuda tras reabrir', async () => {
  const { base, contexto, opciones, descargas, repo } = await preparar();
  const datos = cliente(contexto);
  const inicial = await descargas.iniciar('bootstrap');
  const { siguiente, aplicados } = await descargas.aplicar(
    inicial,
    bootstrap(contexto, [upsert(datos)], null, 'segunda-sintetica'),
    0.25,
  );
  expect(aplicados).toBe(1);
  expect(await base.meta.get('sync:cursor')).toBeUndefined();
  expect((await repo.obtener(datos.id))?.datos).toEqual(datos);
  expect(await base.remotos.count()).toBe(1);
  base.close();
  const otra = new BaseLocal(base.name, opciones);
  abiertas.push(otra);
  const reabierta = new DescargasLocales(otra, await otra.iniciar(contexto));
  expect(await reabierta.iniciar('bootstrap')).toEqual(siguiente);
  if (!siguiente) throw new Error('Falta la continuación.');
  expect(siguiente.avance).toEqual({ paginas: 1, total: 4, recibidos: 1, aplicados: 1 });
  await expect(reabierta.aplicar(inicial, bootstrap(contexto))).rejects.toBeInstanceOf(
    ErrorDescargaLocal,
  );
  expect(await reabierta.aplicar(siguiente, bootstrap(contexto))).toEqual({
    siguiente: null,
    aplicados: 0,
    avance: { paginas: 2, total: 2, recibidos: 1, aplicados: 1 },
  });
  expect((await otra.meta.get('sync:cursor'))?.valor).toBe('inicial-sintetico');
  expect(await otra.meta.get('sync:descarga')).toBeUndefined();
  expect((await otra.meta.get('sync:suscripcion'))?.valor).toBeTruthy();
  await expect(reabierta.aplicar(inicial, bootstrap(contexto))).rejects.toBeInstanceOf(
    ErrorDescargaLocal,
  );
});

it('el traslape es idempotente y versiones atrasadas no reemplazan una copia más reciente', async () => {
  const { base, contexto, descargas, repo } = await preparar();
  const datos = cliente(contexto, crearId(), 3);
  await descargas.aplicar(
    await descargas.iniciar('bootstrap'),
    bootstrap(contexto, [upsert(datos)]),
  );
  const antes = await repo.obtener(datos.id);
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([upsert(datos)]));
  expect(await repo.obtener(datos.id)).toEqual(antes);
  const vieja = { ...datos, version: 2, nombre: 'Copia vieja sintética' };
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([upsert(vieja)]));
  expect(await repo.obtener(datos.id)).toEqual(antes);
  expect((await base.remotos.get([contexto.empresa_id, 'cliente', datos.id]))?.version).toBe(3);
});

it('una edición local posterior sobrevive al pull y la cola conserva datos y versión de origen', async () => {
  const { base, contexto, descargas, repo } = await preparar();
  const datos = cliente(contexto);
  await descargas.aplicar(
    await descargas.iniciar('bootstrap'),
    bootstrap(contexto, [upsert(datos)]),
  );
  const local = await repo.editar(datos.id, { version: 1, nombre: 'Edición sin conexión' }, 1);
  const cola = await base.outbox.toArray();
  const remota = { ...datos, version: 2, nombre: 'Edición del servidor' };
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([upsert(remota)]));
  expect(await repo.obtener(datos.id)).toEqual(local);
  expect(await base.outbox.toArray()).toEqual(cola);
  expect((await base.remotos.get([contexto.empresa_id, 'cliente', datos.id]))?.datos).toEqual(
    remota,
  );
});

it('un borrado remoto retira datos personales, conserva el pendiente y gana al upsert repetido', async () => {
  const { base, contexto, descargas, repo } = await preparar();
  const datos = cliente(contexto);
  await descargas.aplicar(
    await descargas.iniciar('bootstrap'),
    bootstrap(contexto, [upsert(datos)]),
  );
  await repo.editar(datos.id, { version: 1, nombre: 'Pendiente sintético' }, 1);
  const cola = await base.outbox.toArray();
  const borrado: CambioSync = {
    entidad: 'cliente',
    accion: 'delete',
    id: datos.id,
    version: 2,
    datos: { nombre: 'Omitir esta copia' },
  };
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([borrado]));
  expect(await repo.obtener(datos.id)).toBeUndefined();
  expect(await base.outbox.toArray()).toEqual(cola);
  expect((await base.remotos.get([contexto.empresa_id, 'cliente', datos.id]))?.datos).toBeNull();
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([upsert({ ...datos, version: 2 })]),
  );
  expect(await repo.obtener(datos.id)).toBeUndefined();
  const mismoId = new RepositorioClientes(base, contexto, { generarId: () => datos.id });
  await expect(
    mismoId.crear({ tipo: 'persona', nombre: 'Resucitar', ciclo: 'cliente' }),
  ).rejects.toBeInstanceOf(ErrorEscrituraLocal);
  // Un desbloqueo autorizado posterior llega con versión superior, sin reactivar un borrado viejo.
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([upsert({ ...datos, version: 3 })]),
  );
  expect((await repo.obtener(datos.id))?.version_servidor).toBe(3);
});

it('caja conserva solo su proyección y no puede convertirla en una escritura completa', async () => {
  const { base, contexto, descargas, repo } = await preparar();
  const datos = {
    id: crearId(),
    nombre: 'Cliente sintético',
    telefono: null,
    saldo_cache: '-0.01',
  };
  await descargas.aplicar(
    await descargas.iniciar('bootstrap'),
    bootstrap(contexto, [
      { entidad: 'cliente', accion: 'upsert', id: datos.id, version: 7, datos },
    ]),
  );
  expect((await repo.obtener(datos.id))?.datos).toEqual(datos);
  await expect(
    repo.editar(datos.id, { version: 7, nombre: 'No guardar' }, 1),
  ).rejects.toBeInstanceOf(ErrorEscrituraLocal);
  await expect(repo.borrar(datos.id, 1)).rejects.toBeInstanceOf(ErrorEscrituraLocal);
  expect(await base.outbox.count()).toBe(0);
});

it('valida dominio, empresa, id y versión de toda la página antes de guardar', async () => {
  const { base, contexto, descargas } = await preparar();
  const datos = cliente(contexto);
  const ticket = await descargas.iniciar('bootstrap');
  for (const invalido of [
    { ...datos, empresa_id: crearId() },
    { ...datos, id: crearId() },
    { ...datos, version: 2 },
    { ...datos, bloqueado_en: '2026-10-17T00:00:00Z' },
    { ...datos, saldo_cache: 0.1 },
    { ...datos, versiones_campos: {} },
  ]) {
    const cambio = { ...upsert(datos), datos: invalido };
    await expect(
      descargas.aplicar(
        ticket,
        bootstrap(contexto, [upsert(cliente(contexto)), cambio as CambioSync]),
      ),
    ).rejects.toThrow();
    expect(await base.entidad('cliente').count()).toBe(0);
    expect(await base.remotos.count()).toBe(0);
    expect(await base.meta.get('sync:cursor')).toBeUndefined();
  }
  await expect(
    descargas.aplicar(ticket, bootstrap(contexto, [upsert(datos), upsert(datos)])),
  ).rejects.toThrow();
  await expect(
    descargas.aplicar(ticket, bootstrap({ ...contexto, empresa_id: crearId() })),
  ).rejects.toThrow();
});

it('revierte registros y copias oficiales si falla el almacenamiento del checkpoint', async () => {
  const { base, contexto, descargas } = await preparar();
  const ticket = await descargas.iniciar('bootstrap');
  const guardar = base.meta.put.bind(base.meta);
  vi.spyOn(base.meta, 'put').mockImplementation((dato) => {
    if (dato.clave === 'sync:cursor') throw new Error('Falla sintética de espacio');
    return guardar(dato);
  });
  await expect(
    descargas.aplicar(ticket, bootstrap(contexto, [upsert(cliente(contexto))])),
  ).rejects.toThrow();
  expect(await base.entidad('cliente').count()).toBe(0);
  expect(await base.remotos.count()).toBe(0);
  expect(await base.meta.get('sync:cursor')).toBeUndefined();
  expect(await descargas.iniciar('bootstrap')).toEqual(ticket);
});

it('serializa dos conexiones que aplican la misma página y rechaza el ticket ya consumido', async () => {
  const { base, contexto, opciones, descargas } = await preparar();
  const otra = new BaseLocal(base.name, opciones);
  abiertas.push(otra);
  const segunda = new DescargasLocales(otra, await otra.iniciar(contexto));
  const a = await descargas.iniciar('bootstrap');
  const b = await segunda.iniciar('bootstrap');
  expect(a).toEqual(b);
  const respuesta = bootstrap(contexto, [upsert(cliente(contexto))]);
  const resultados = await Promise.allSettled([
    descargas.aplicar(a, respuesta),
    segunda.aplicar(b, respuesta),
  ]);
  expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(await base.entidad('cliente').count()).toBe(1);
  expect(await base.remotos.count()).toBe(1);
});

it('un cambio de derechos retira lecturas y cursores, preserva la cola y permite otro bootstrap', async () => {
  const { base, contexto, descargas, repo } = await preparar();
  await descargas.aplicar(
    await descargas.iniciar('bootstrap'),
    bootstrap(contexto, [upsert(cliente(contexto))]),
  );
  await repo.crear({ tipo: 'persona', nombre: 'Pendiente sintético', ciclo: 'cliente' });
  const cola = await base.outbox.toArray();
  await expect(descargas.iniciar('bootstrap')).rejects.toThrow();
  const anterior = await descargas.iniciar('pull');
  await descargas.retirarLecturas();
  expect(await base.entidad('cliente').count()).toBe(0);
  expect(await base.remotos.count()).toBe(0);
  expect(await base.outbox.toArray()).toEqual(cola);
  await expect(descargas.aplicar(anterior, pagina())).rejects.toBeInstanceOf(ErrorDescargaLocal);
  const nueva = await descargas.iniciar('bootstrap');
  expect(nueva.id).not.toBe(anterior.id);
  await descargas.aplicar(nueva, bootstrap(contexto));
  expect(await base.outbox.toArray()).toEqual(cola);
});

it('invalida una descarga al revocar la sesión y no escribe bajo otra época', async () => {
  const { base, contexto, descargas } = await preparar();
  const ticket = await descargas.iniciar('bootstrap');
  await base.limpiar(contexto);
  await base.iniciar(contexto);
  await expect(
    descargas.aplicar(ticket, bootstrap(contexto, [upsert(cliente(contexto))])),
  ).rejects.toBeInstanceOf(ErrorContextoLocal);
  await expect(descargas.retirarLecturas()).rejects.toBeInstanceOf(ErrorContextoLocal);
  expect(await base.remotos.count()).toBe(0);
});

it('al volver a descargar una fila con pendientes no reutiliza una revisión local anterior', async () => {
  const { base, contexto, descargas, repo } = await preparar();
  const datos = cliente(contexto);
  await descargas.aplicar(
    await descargas.iniciar('bootstrap'),
    bootstrap(contexto, [upsert(datos)]),
  );
  await repo.editar(datos.id, { version: 1, nombre: 'Pendiente sintético' }, 1);
  const cola = await base.outbox.toArray();
  await descargas.retirarLecturas();
  await descargas.aplicar(
    await descargas.iniciar('bootstrap'),
    bootstrap(contexto, [upsert(datos)]),
  );
  const reabierta = await repo.obtener(datos.id);
  expect(reabierta?.revision_local).toBe(3);
  expect(reabierta?.estado_sync).toBe('pendiente');
  expect(await base.outbox.toArray()).toEqual(cola);
  await expect(
    repo.editar(datos.id, { version: 1, nombre: 'Formulario viejo' }, 2),
  ).rejects.toBeInstanceOf(ErrorEscrituraLocal);
});

it('consulta catálogos globales bajo el contexto local sin atribuirles una empresa dentro de datos', async () => {
  const { base, contexto, descargas } = await preparar();
  const datos = { id: crearId(), nombre: 'Pieza sintética', clave_sat: 'H87', abreviatura: 'pza' };
  const cambio: CambioSync = {
    entidad: 'unidad_medida',
    accion: 'upsert',
    id: datos.id,
    version: 1,
    datos,
  };
  await descargas.aplicar(await descargas.iniciar('bootstrap'), bootstrap(contexto, [cambio]));
  const repo = new RepositorioLocal(base, contexto, 'unidad_medida');
  expect((await repo.obtener(datos.id))?.datos).toEqual(datos);
  expect((await repo.obtener(datos.id))?.empresa_id).toBe(contexto.empresa_id);
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...cambio, datos: { ...datos, nombre: 'Unidad actualizada' } }]),
  );
  expect((await repo.obtener(datos.id))?.datos.nombre).toBe('Unidad actualizada');
});

it('migra una base real v1 sin perder registro, outbox, contexto ni secuencia', async () => {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  const v1 = new Dexie('migracion-descargas', opciones);
  abiertas.push(v1);
  v1.version(1).stores(ESQUEMA_LOCAL_V1);
  const contexto = {
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
    epoca: crearId(),
  };
  const datos = cliente(contexto);
  const fila: RegistroLocal<'cliente'> = {
    empresa_id: contexto.empresa_id,
    id: datos.id,
    datos,
    version_servidor: null,
    revision_local: 1,
    estado_sync: 'pendiente',
    eliminado_en: null,
  };
  const op = {
    op_id: crearId(),
    empresa_id: contexto.empresa_id,
    entidad: 'cliente',
    entidad_id: datos.id,
    tipo: 'cliente.crear',
    base_version: null,
    datos: { tipo: 'persona', nombre: datos.nombre, ciclo: 'cliente' },
    creada_en: datos.creado_en,
    revision_local: 1,
    depende_de: null,
    intentos: 0,
    estado: 'pendiente',
  };
  await v1.table('meta').put({
    clave: 'contexto',
    valor: [contexto.usuario_id, contexto.empresa_id, contexto.membresia_id, contexto.epoca].join(
      ':',
    ),
  });
  await v1.table('cliente').put(fila);
  await v1.table('outbox').add(op);
  v1.close();
  const migrada = new BaseLocal(v1.name, opciones);
  abiertas.push(migrada);
  expect(await migrada.iniciar(contexto)).toEqual(contexto);
  expect(migrada.verno).toBe(3);
  expect(await migrada.entidad('cliente').get([contexto.empresa_id, datos.id])).toEqual(fila);
  expect(await migrada.outbox.toArray()).toEqual([{ ...op, orden: 1 }]);
  const repo = new RepositorioClientes(migrada, contexto);
  await repo.editar(datos.id, { version: 1, nombre: 'Después de migrar' }, 1);
  expect((await migrada.outbox.toArray()).map((fila) => fila.orden)).toEqual([1, 2]);
  expect(await migrada.remotos.count()).toBe(0);
  expect(await migrada.cobranza.count()).toBe(0);
});

it('acepta la copia completa de cotización y rechaza una cabecera sin partidas', async () => {
  const { base, contexto, descargas } = await preparar();
  const id = crearId(),
    fecha = '2026-10-21T12:00:00Z';
  const meta = {
    empresa_id: contexto.empresa_id,
    creado_en: fecha,
    actualizado_en: fecha,
    creado_por: contexto.membresia_id,
    actualizado_por: contexto.membresia_id,
    eliminado_en: null,
    version: 1,
  };
  const datos = {
    ...meta,
    id,
    cliente_id: crearId(),
    cliente_nombre: 'Cliente sintético',
    folio: 'COT-000001',
    folio_local: 'Borrador local',
    estado: 'borrador',
    vendedor_id: contexto.membresia_id,
    oportunidad_id: null,
    fecha_emision: '2026-10-21',
    vigencia_hasta: null,
    moneda: 'MXN',
    subtotal: '10.00',
    impuestos_total: '1.60',
    descuento_total: '0.00',
    total: '11.60',
    condiciones: null,
    notas_internas: null,
    pdf_archivo_id: null,
    enviada_en: null,
    aceptada_en: null,
    nota_venta_id: null,
    partidas: [
      {
        ...meta,
        id: crearId(),
        cotizacion_id: id,
        orden: 0,
        producto_id: null,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.000',
        precio_unitario: '10.00',
        precio_incluye_iva: false,
        descuento_pct: '0.0000',
        impuesto_id: null,
        tasa_impuesto: '0.1600',
        exento: false,
        importe: '10.00',
        impuesto_monto: '1.60',
        total_partida: '11.60',
      },
    ],
  };
  const cambio: CambioSync = { entidad: 'cotizacion', accion: 'upsert', id, version: 1, datos };
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['cotizacion'],
    cambios: [cambio],
  });
  expect((await base.entidad('cotizacion').get([contexto.empresa_id, id]))?.datos).toEqual(datos);
  const { partidas, ...sinPartidas } = datos;
  expect(partidas).toHaveLength(1);
  const pendiente = await descargas.iniciar('pull');
  await expect(
    descargas.aplicar(pendiente, pagina([{ ...cambio, datos: sinPartidas }])),
  ).rejects.toThrow(ErrorDescargaLocal);
  expect((await base.entidad('cotizacion').get([contexto.empresa_id, id]))?.datos).toEqual(datos);
});

function cotizacionCompleta(contexto: ContextoLocal) {
  const captura = {
    cliente_id: crearId(),
    fecha_emision: '2026-10-21',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.000',
        precio_unitario: '10.00',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      },
    ],
  };
  const datos = {
    ...proyectarCotizacionLocal(captura, {
      contexto,
      id: crearId(),
      fecha: '2026-10-21T12:00:00Z',
      cliente_nombre: 'Cliente sintético',
    }),
    folio: 'COT-000001',
  };
  return {
    captura,
    datos,
    cambio: {
      entidad: 'cotizacion' as const,
      accion: 'upsert' as const,
      id: datos.id,
      version: datos.version,
      marca: '2026-10-21T12:00:00.000000Z',
      datos,
    },
  };
}
it('una copia enviada reemplaza la vista pendiente y conserva íntegra la propuesta de la cola', async () => {
  const { base, contexto, descargas } = await preparar();
  const p = cotizacionCompleta(contexto);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['cotizacion'],
    cambios: [p.cambio],
  });
  const op = {
    empresa_id: contexto.empresa_id,
    op_id: crearId(),
    entidad: 'cotizacion' as const,
    entidad_id: p.datos.id,
    tipo: 'cotizacion.actualizar',
    base_version: 1,
    datos: datosCapturaCotizacion({ ...p.captura, condiciones: 'Conservar propuesta.' }),
    creada_en: '2026-10-21T12:01:00Z',
    revision_local: 2,
    estado: 'pendiente' as const,
    intentos: 0,
    depende_de: null,
  };
  await base.outbox.add(op);
  await base.entidad('cotizacion').put({
    empresa_id: contexto.empresa_id,
    id: p.datos.id,
    datos: { ...p.datos, condiciones: 'Conservar propuesta.' },
    version_servidor: 1,
    revision_local: 2,
    estado_sync: 'pendiente',
    eliminado_en: null,
  });
  const enviada = { ...p.datos, estado: 'enviada', version: 2, enviada_en: '2026-10-21T12:02:00Z' };
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...p.cambio, version: 2, marca: '2026-10-21T12:02:00.000000Z', datos: enviada }]),
  );
  expect((await base.entidad('cotizacion').get([contexto.empresa_id, p.datos.id]))?.datos).toEqual(
    enviada,
  );
  expect((await base.outbox.where('op_id').equals(op.op_id).first())?.datos).toEqual(op.datos);
});
it('una descarga de borrador guarda la copia oficial y conserva la captura que falta enviar', async () => {
  const { base, contexto, descargas } = await preparar();
  const p = cotizacionCompleta(contexto);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['cotizacion'],
    cambios: [p.cambio],
  });
  const propuesta = { ...p.datos, condiciones: 'Captura todavía pendiente.' };
  await base.entidad('cotizacion').put({
    empresa_id: contexto.empresa_id,
    id: p.datos.id,
    datos: propuesta,
    version_servidor: 1,
    revision_local: 2,
    estado_sync: 'pendiente',
    eliminado_en: null,
  });
  await base.outbox.add({
    empresa_id: contexto.empresa_id,
    op_id: crearId(),
    entidad: 'cotizacion',
    entidad_id: p.datos.id,
    tipo: 'cotizacion.actualizar',
    base_version: 1,
    datos: datosCapturaCotizacion({ ...p.captura, condiciones: propuesta.condiciones }),
    creada_en: '2026-10-21T12:01:00Z',
    revision_local: 2,
    estado: 'pendiente',
    intentos: 0,
    depende_de: null,
  });
  const oficial = { ...p.datos, version: 2, condiciones: 'Edición de otro dispositivo.' };
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...p.cambio, version: 2, datos: oficial }]),
  );
  expect((await base.entidad('cotizacion').get([contexto.empresa_id, p.datos.id]))?.datos).toEqual(
    propuesta,
  );
  expect((await base.remotos.get([contexto.empresa_id, 'cotizacion', p.datos.id]))?.datos).toEqual(
    oficial,
  );
});
it('una retirada de cotización no se revierte por una página anterior de igual versión', async () => {
  const { base, contexto, descargas } = await preparar();
  const p = cotizacionCompleta(contexto);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['cotizacion'],
    cambios: [p.cambio],
  });
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([
      {
        entidad: 'cotizacion',
        accion: 'delete',
        id: p.datos.id,
        version: 1,
        marca: '2026-10-21T13:00:00.000000Z',
        datos: null,
      },
    ]),
  );
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([p.cambio]));
  expect(await base.entidad('cotizacion').count()).toBe(0);
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...p.cambio, marca: '2026-10-21T14:00:00.000000Z' }]),
  );
  expect(await base.entidad('cotizacion').count()).toBe(1);
});
it('adoptar una respuesta REST no avanza el cursor ni reemplaza copias más nuevas', async () => {
  const { base, contexto, descargas } = await preparar();
  const p = cotizacionCompleta(contexto);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['cotizacion'],
    cambios: [p.cambio],
  });
  const cursor = (await base.meta.get('sync:cursor'))?.valor;
  await descargas.adoptarCotizacion({
    ...p.datos,
    version: 2,
    estado: 'enviada',
    enviada_en: '2026-10-21T12:02:00Z',
  });
  expect((await base.meta.get('sync:cursor'))?.valor).toBe(cursor);
  await descargas.adoptarCotizacion(p.datos);
  await descargas.adoptarCotizacion({
    ...p.datos,
    version: 2,
    condiciones: 'Respuesta sin orden comprobable.',
  });
  expect(
    (await base.entidad('cotizacion').get([contexto.empresa_id, p.datos.id]))?.version_servidor,
  ).toBe(2);
  await expect(descargas.adoptarCotizacion({ ...p.datos, empresa_id: crearId() })).rejects.toThrow(
    ErrorDescargaLocal,
  );
});
it('acepta la copia completa de pedido y rechaza una cabecera sin partidas', async () => {
  const { base, contexto, descargas } = await preparar();
  const id = crearId(),
    fecha = '2026-10-21T12:00:00Z';
  const meta = {
    empresa_id: contexto.empresa_id,
    creado_en: fecha,
    actualizado_en: fecha,
    creado_por: contexto.membresia_id,
    actualizado_por: contexto.membresia_id,
    eliminado_en: null,
    version: 1,
  };
  const datos = {
    ...meta,
    id,
    cliente_id: crearId(),
    cliente_nombre: 'Cliente sintético',
    folio: 'PED-000001',
    folio_local: 'Borrador local',
    estado: 'borrador',
    vendedor_id: contexto.membresia_id,
    cotizacion_id: null,
    direccion_entrega_id: null,
    fecha_pedido: '2026-10-21',
    entrega_estimada: null,
    moneda: 'MXN',
    subtotal: '10.00',
    impuestos_total: '1.60',
    descuento_total: '0.00',
    total: '11.60',
    notas: null,
    cancelado_en: null,
    motivo_cancelacion: null,
    nota_venta_id: null,
    partidas: [
      {
        ...meta,
        id: crearId(),
        pedido_id: id,
        cotizacion_partida_id: null,
        cantidad_surtida: '0.000',
        orden: 0,
        producto_id: null,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.000',
        precio_unitario: '10.00',
        precio_incluye_iva: false,
        descuento_pct: '0.0000',
        impuesto_id: null,
        tasa_impuesto: '0.1600',
        exento: false,
        importe: '10.00',
        impuesto_monto: '1.60',
        total_partida: '11.60',
      },
    ],
  };
  const cambio: CambioSync = { entidad: 'pedido', accion: 'upsert', id, version: 1, datos };
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['pedido'],
    cambios: [cambio],
  });
  expect((await base.entidad('pedido').get([contexto.empresa_id, id]))?.datos).toEqual(datos);
  const { partidas, ...sinPartidas } = datos;
  expect(partidas).toHaveLength(1);
  const pendiente = await descargas.iniciar('pull');
  await expect(
    descargas.aplicar(pendiente, pagina([{ ...cambio, datos: sinPartidas }])),
  ).rejects.toThrow(ErrorDescargaLocal);
  expect((await base.entidad('pedido').get([contexto.empresa_id, id]))?.datos).toEqual(datos);
});
function pedidoCompleto(contexto: ContextoLocal) {
  const captura = {
    cliente_id: crearId(),
    fecha_pedido: '2026-10-21',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.000',
        precio_unitario: '10.00',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      },
    ],
  };
  const datos = {
    ...proyectarPedidoLocal(captura, {
      contexto,
      id: crearId(),
      fecha: '2026-10-21T12:00:00Z',
      cliente_nombre: 'Cliente sintético',
    }),
    folio: 'PED-000001',
  };
  return {
    captura,
    datos,
    cambio: {
      entidad: 'pedido' as const,
      accion: 'upsert' as const,
      id: datos.id,
      version: datos.version,
      marca: '2026-10-21T12:00:00.000000Z',
      datos,
    },
  };
}
it('una copia confirmada reemplaza la vista pendiente y conserva íntegra la propuesta de la cola', async () => {
  const { base, contexto, descargas } = await preparar();
  const p = pedidoCompleto(contexto);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['pedido'],
    cambios: [p.cambio],
  });
  const op = {
    empresa_id: contexto.empresa_id,
    op_id: crearId(),
    entidad: 'pedido' as const,
    entidad_id: p.datos.id,
    tipo: 'pedido.actualizar',
    base_version: 1,
    datos: datosCapturaPedido({ ...p.captura, notas: 'Conservar propuesta.' }),
    creada_en: '2026-10-21T12:01:00Z',
    revision_local: 2,
    estado: 'sincronizando' as const,
    intentos: 0,
    depende_de: null,
  };
  await base.outbox.add(op);
  await base.entidad('pedido').put({
    empresa_id: contexto.empresa_id,
    id: p.datos.id,
    datos: { ...p.datos, notas: 'Conservar propuesta.' },
    version_servidor: 1,
    revision_local: 2,
    estado_sync: 'pendiente',
    eliminado_en: null,
  });
  const confirmada = { ...p.datos, estado: 'confirmado', version: 2 };
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...p.cambio, version: 2, marca: '2026-10-21T12:02:00.000000Z', datos: confirmada }]),
  );
  expect((await base.entidad('pedido').get([contexto.empresa_id, p.datos.id]))?.datos).toEqual(
    confirmada,
  );
  expect(await base.outbox.where('op_id').equals(op.op_id).first()).toMatchObject(op);
});
it('una descarga de borrador de pedido conserva la captura que falta enviar', async () => {
  const { base, contexto, descargas } = await preparar();
  const p = pedidoCompleto(contexto);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['pedido'],
    cambios: [p.cambio],
  });
  const propuesta = { ...p.datos, notas: 'Captura todavía pendiente.' };
  await base.entidad('pedido').put({
    empresa_id: contexto.empresa_id,
    id: p.datos.id,
    datos: propuesta,
    version_servidor: 1,
    revision_local: 2,
    estado_sync: 'pendiente',
    eliminado_en: null,
  });
  await base.outbox.add({
    empresa_id: contexto.empresa_id,
    op_id: crearId(),
    entidad: 'pedido',
    entidad_id: p.datos.id,
    tipo: 'pedido.actualizar',
    base_version: 1,
    datos: datosCapturaPedido({ ...p.captura, notas: propuesta.notas }),
    creada_en: '2026-10-21T12:01:00Z',
    revision_local: 2,
    estado: 'pendiente',
    intentos: 0,
    depende_de: null,
  });
  const oficial = { ...p.datos, version: 2, notas: 'Edición de otro dispositivo.' };
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...p.cambio, version: 2, datos: oficial }]),
  );
  expect((await base.entidad('pedido').get([contexto.empresa_id, p.datos.id]))?.datos).toEqual(
    propuesta,
  );
  expect((await base.remotos.get([contexto.empresa_id, 'pedido', p.datos.id]))?.datos).toEqual(
    oficial,
  );
});
it('una retirada de pedido no se revierte por una página anterior de igual versión', async () => {
  const { base, contexto, descargas } = await preparar();
  const p = pedidoCompleto(contexto);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['pedido'],
    cambios: [p.cambio],
  });
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([
      {
        entidad: 'pedido',
        accion: 'delete',
        id: p.datos.id,
        version: 1,
        marca: '2026-10-21T13:00:00.000000Z',
        datos: null,
      },
    ]),
  );
  await descargas.aplicar(await descargas.iniciar('pull'), pagina([p.cambio]));
  expect(await base.entidad('pedido').count()).toBe(0);
  await descargas.aplicar(
    await descargas.iniciar('pull'),
    pagina([{ ...p.cambio, marca: '2026-10-21T14:00:00.000000Z' }]),
  );
  expect(await base.entidad('pedido').count()).toBe(1);
});
it('adoptar un pedido REST no avanza el cursor ni reemplaza copias más nuevas', async () => {
  const { base, contexto, descargas } = await preparar();
  const p = pedidoCompleto(contexto);
  await descargas.aplicar(await descargas.iniciar('bootstrap'), {
    ...bootstrap(contexto),
    entidades: ['pedido'],
    cambios: [p.cambio],
  });
  const cursor = (await base.meta.get('sync:cursor'))?.valor;
  await descargas.adoptarPedido({
    ...p.datos,
    version: 2,
    estado: 'confirmado',
  });
  expect((await base.meta.get('sync:cursor'))?.valor).toBe(cursor);
  await descargas.adoptarPedido(p.datos);
  await descargas.adoptarPedido({
    ...p.datos,
    version: 2,
    notas: 'Respuesta sin orden comprobable.',
  });
  expect(
    (await base.entidad('pedido').get([contexto.empresa_id, p.datos.id]))?.version_servidor,
  ).toBe(2);
  await expect(descargas.adoptarPedido({ ...p.datos, empresa_id: crearId() })).rejects.toThrow(
    ErrorDescargaLocal,
  );
});
