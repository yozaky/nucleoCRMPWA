import {
  crearId,
  pagoCopiaSyncSchema,
  pagoRegistrarEntradaSchema,
} from '../packages/shared/dist/index.js';
/** Solo siembra una captura sintética para revisar vistas sin enviarla.
 * @param {Awaited<ReturnType<import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p @param {string} cliente_id */
export async function guardarPagoPendiente(p, cliente_id) {
  const id = crearId(),
    fecha = new Date().toISOString(),
    m = p.cuenta.membresia_id;
  const captura = pagoRegistrarEntradaSchema.parse({
    cliente_id,
    monto: '10.01',
    fecha_pago: '2026-10-26',
    metodo_clave: 'efectivo',
    aplicaciones: [],
  });
  const datos = pagoCopiaSyncSchema.parse({
    id,
    empresa_id: p.cuenta.id,
    creado_en: fecha,
    actualizado_en: fecha,
    creado_por: m,
    actualizado_por: m,
    eliminado_en: null,
    version: 1,
    folio_recibo: 'Recibo local',
    cliente_id,
    cliente_nombre: 'Papelería sintética',
    metodo_clave: 'efectivo',
    fecha_pago: captura.fecha_pago,
    monto: '10.01',
    monto_aplicado: '0.00',
    sin_aplicar: '10.01',
    referencia: null,
    comprobante_archivo_id: null,
    estado: 'aplicado',
    registrado_por: m,
    cancelado_en: null,
    motivo_cancelacion: null,
    aplicaciones: [],
  });
  const op = {
    empresa_id: p.cuenta.id,
    op_id: crearId(),
    entidad: 'pago',
    entidad_id: id,
    tipo: 'pago.registrar',
    base_version: null,
    datos: { captura },
    creada_en: fecha,
    revision_local: 1,
    estado: 'pendiente',
    intentos: 0,
    depende_de: null,
    referencias: [{ entidad: 'cliente', id: cliente_id }],
  };
  await p.pagina.evaluate(
    ({ datos, op }) =>
      new Promise((resolve, reject) => {
        const a = globalThis.indexedDB.open('nu-datos');
        a.onerror = () => reject(a.error);
        a.onsuccess = () => {
          const db = a.result,
            t = db.transaction(['pago', 'outbox'], 'readwrite');
          t.objectStore('pago').add({
            empresa_id: datos.empresa_id,
            id: datos.id,
            datos,
            version_servidor: null,
            revision_local: 1,
            estado_sync: 'pendiente',
            eliminado_en: null,
          });
          t.objectStore('outbox').add(op);
          t.oncomplete = () => {
            db.close();
            resolve(null);
          };
          t.onabort = () => {
            db.close();
            reject(t.error);
          };
        };
      }),
    { datos, op },
  );
  return id;
}
