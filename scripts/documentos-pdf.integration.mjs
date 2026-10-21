import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { crearId } from '../packages/shared/dist/index.js';
const req = createRequire(import.meta.url);
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req('../apps/api/dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/documentos-venta/pdf-cotizacion.js')} */
const motor = req('../apps/api/dist/documentos-venta/pdf-cotizacion.js');
const tipos = /** @type {const} */ ([
  { tabla: 'pedido', ruta: 'pedidos', fecha: 'fecha_pedido', prefijo: 'PED' },
  { tabla: 'nota_venta', ruta: 'notas-venta', fecha: 'fecha_emision', prefijo: 'NV' },
]);
let consecutivo = 0;
/** @typedef {typeof tipos[number]} Tipo */
/** @typedef {Awaited<ReturnType<typeof iniciar>>} Contexto */
/** @param {Tipo} t @param {Contexto} p */
async function sembrar(t, p) {
  const cliente_id = await padre(p);
  const folio = t.prefijo + '-' + String(++consecutivo).padStart(6, '0');
  return enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "UPDATE cliente SET rfc='SINT010101AA1',razon_social='Razón sintética reservada' WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, cliente_id],
    );
    const r = await cliente.query(
      `INSERT INTO ${t.tabla}(empresa_id,folio,cliente_id,vendedor_id,creado_por,${t.fecha},notas,subtotal,impuestos_total,total) VALUES($1,$2,$3,$4,$4,'2026-10-21','RESERVADO SINTETICO',0.05,0.01,0.06) RETURNING id`,
      [p.cuenta.id, folio, cliente_id, p.cuenta.membresia_id],
    );
    const id = String(r.rows[0].id);
    await cliente.query(
      `INSERT INTO ${t.tabla}_partida(empresa_id,${t.tabla}_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Servicio histórico sintético','Servicio',1.5,0.03,false,0,0.16,0.05,0.01,0.06)`,
      [p.cuenta.id, id],
    );
    return { id, cliente_id, folio };
  });
}
/** @param {Tipo} t @param {Contexto} p @param {string} id */
const descargar = (t, p, id) => pedir('GET', `${t.ruta}/${id}/pdf`, p.token);
for (const t of tipos) {
  test(`${t.ruta}: vendedor pierde acceso al reasignar documento, cliente o bloquearlo`, async () => {
    const p = await iniciar('vendedor');
    for (const modo of ['vendedor', 'responsable', 'bloqueado']) {
      const d = await sembrar(t, p);
      assert.equal((await descargar(t, p, d.id)).status, 200);
      await enEmpresa(p.cuenta.id, () =>
        modo === 'vendedor'
          ? cliente.query(`UPDATE ${t.tabla} SET vendedor_id=NULL WHERE empresa_id=$1 AND id=$2`, [
              p.cuenta.id,
              d.id,
            ])
          : cliente.query(
              `UPDATE cliente SET ${modo === 'responsable' ? 'responsable_id=NULL' : 'bloqueado_en=now()'} WHERE empresa_id=$1 AND id=$2`,
              [p.cuenta.id, d.cliente_id],
            ),
      );
      await error(await descargar(t, p, d.id), 404, 'NO_ENCONTRADO');
    }
  });
  test(`${t.ruta}: Contador consulta, capacidad efectiva y modo de suscripción`, async () => {
    const p = await iniciar('contador', 'negocio'),
      d = await sembrar(t, p);
    assert.equal((await descargar(t, p, d.id)).status, 200);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
    );
    assert.equal((await descargar(t, p, d.id)).status, 200);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor,motivo) SELECT empresa_id,id,'capacidad','cotizacion_pdf',0,'Prueba sintética' FROM suscripcion WHERE empresa_id=$1",
        [p.cuenta.id],
      ),
    );
    await error(await descargar(t, p, d.id), 403, 'CAPACIDAD_NO_DISPONIBLE');
    await enEmpresa(p.cuenta.id, () =>
      cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [p.cuenta.id]),
    );
    await error(await descargar(t, p, d.id), 403, 'SIN_PERMISO');
  });
  test(`${t.ruta}: sesión, id y plan básico validados antes de generar`, async () => {
    const p = await iniciar(),
      d = await sembrar(t, p);
    await error(await pedir('GET', `${t.ruta}/${d.id}/pdf`), 401, 'NO_AUTENTICADO');
    await error(await descargar(t, p, 'invalido'), 400, 'VALIDACION');
    const gratis = await iniciar('dueno', 'gratis');
    await error(await descargar(t, gratis, crearId()), 403, 'CAPACIDAD_NO_DISPONIBLE');
  });
  test(`${t.ruta}: descarga concurrente no cambia datos y un fallo de auditoría impide entregar`, async () => {
    const p = await iniciar(),
      d = await sembrar(t, p),
      b = app.get(BitacoraService),
      original = b.registrar;
    const rs = await Promise.all(Array.from({ length: 3 }, () => descargar(t, p, d.id)));
    assert.ok(rs.every((r) => r.status === 200));
    for (const r of rs) {
      assert.equal(r.headers.get('cache-control'), 'private, no-store');
      assert.equal(r.headers.get('pragma'), 'no-cache');
      assert.equal(r.headers.get('content-disposition'), `attachment; filename="${d.folio}.pdf"`);
    }
    b.registrar = () => {
      throw new Error('Fallo sintético de auditoría');
    };
    try {
      const r = await descargar(t, p, d.id);
      assert.equal(r.status, 500);
      assert.match(r.headers.get('content-type') ?? '', /json/);
    } finally {
      b.registrar = original;
    }
    const filas = await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        `SELECT version,(SELECT count(*) FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_id=$2 AND accion='exportar') eventos,(SELECT count(*) FROM archivo WHERE empresa_id=$1) archivos FROM ${t.tabla} WHERE empresa_id=$1 AND id=$2`,
        [p.cuenta.id, d.id],
      ),
    );
    assert.deepEqual(filas.rows, [{ version: 1, eventos: '3', archivos: '0' }]);
  });
}
test('Caja recibe solo el nombre del cliente y ningún costo en el PDF de nota', async () => {
  const p = await iniciar('caja_almacen', 'negocio'),
    t = tipos[1],
    d = await sembrar(t, p),
    original = motor.generarPdfNotaVenta;
  /** @type {import('../packages/shared/dist/pdf.js').NotaVentaPdfEntrada|undefined} */ let entrada;
  motor.generarPdfNotaVenta = (e) => {
    entrada = e;
    return original(e);
  };
  try {
    assert.equal((await descargar(t, p, d.id)).status, 200);
  } finally {
    motor.generarPdfNotaVenta = original;
  }
  assert.ok(entrada);
  assert.deepEqual(entrada.cliente, { nombre: 'Cliente sintético CRM' });
  assert.equal(entrada.nota_venta.total, '0.06');
  for (const privado of [
    'costo_unitario',
    'empresa_id',
    'creado_por',
    'RESERVADO',
    'SINT010101AA1',
    'Razón sintética reservada',
  ])
    assert.equal(JSON.stringify(entrada).includes(privado), false);
});
test('OpenAPI declara ambos PDF binarios sin DTO JSON', () => {
  const local = createRequire(new URL('../apps/api/package.json', import.meta.url)),
    { SwaggerModule, DocumentBuilder } = local('@nestjs/swagger'),
    { cleanupOpenApiDoc } = local('nestjs-zod'),
    doc = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder().setTitle('Prueba de documentos PDF').setVersion('1').build(),
      ),
    );
  for (const t of tipos)
    assert.equal(
      doc.paths[`/api/v1/${t.ruta}/{id}/pdf`]?.get?.responses['200']?.content['application/pdf']
        .schema.format,
      'binary',
    );
});
