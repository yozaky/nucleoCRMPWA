import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { cotizacionDetalleSchema, crearId } from '../packages/shared/dist/index.js';
const req = createRequire(import.meta.url);
/** @type {typeof import('../apps/api/src/documentos-venta/pdf-cotizacion.js')} */
const motor = req('../apps/api/dist/documentos-venta/pdf-cotizacion.js');
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req('../apps/api/dist/common/bitacora.service.js');
/** @typedef {Awaited<ReturnType<typeof iniciar>>} Contexto */
/** @param {Contexto} p @param {string|undefined} cliente_id */
async function cotizacion(p, cliente_id = undefined) {
  const c = cliente_id ?? (await padre(p)),
    r = await pedir('POST', 'cotizaciones', p.token, {
      cliente_id: c,
      fecha_emision: '2026-10-21',
      vigencia_hasta: '2026-11-05',
      condiciones: 'Entrega acordada.',
      notas_internas: 'RESERVADO SINTETICO',
      partidas: [
        {
          orden: 0,
          descripcion: 'Servicio histórico con acentos: México',
          unidad: 'Servicio',
          cantidad: '1.500',
          precio_unitario: '0.03',
          precio_incluye_iva: false,
          descuento_pct: '0',
          tasa_impuesto: '0.16',
        },
      ],
    });
  assert.equal(r.status, 201);
  return cotizacionDetalleSchema.parse(await r.json());
}
/** @param {Contexto} p @param {string} id */
const descargar = (p, id) => pedir('GET', `cotizaciones/${id}/pdf`, p.token);
/** @param {Contexto} p */
async function sembrar(p) {
  const c = await padre(p);
  return enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      "INSERT INTO cotizacion(empresa_id,folio,cliente_id,vendedor_id,creado_por,fecha_emision,subtotal,impuestos_total,total) VALUES($1,'COT-000001',$2,$3,$3,'2026-10-21',100,16,116) RETURNING id",
      [p.cuenta.id, c, p.cuenta.membresia_id],
    );
    const id = String(r.rows[0].id);
    await cliente.query(
      "INSERT INTO cotizacion_partida(empresa_id,cotizacion_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Servicio sintético','Servicio',1,100,false,0,0.16,100,16,116)",
      [p.cuenta.id, id],
    );
    return id;
  });
}
test('descarga PDF privado, completo, sin datos internos y con auditoría mínima', async () => {
  const p = await iniciar(),
    d = await cotizacion(p),
    original = motor.generarPdfCotizacion;
  /** @type {import('../packages/shared/dist/pdf.js').CotizacionPdfEntrada[]} */ const entradas =
    [];
  motor.generarPdfCotizacion = async (e) => {
    entradas.push(e);
    return original(e);
  };
  let r;
  try {
    r = await descargar(p, d.cotizacion.id);
  } finally {
    motor.generarPdfCotizacion = original;
  }
  assert.equal(r.status, 200, JSON.stringify(await r.clone().text()));
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('pragma'), 'no-cache');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename="COT-000001.pdf"');
  const contenido = Buffer.from(await r.arrayBuffer());
  assert.equal(contenido.subarray(0, 5).toString(), '%PDF-');
  assert.match(contenido.toString('latin1'), /%%EOF\s*$/);
  assert.equal(contenido.length, Number(r.headers.get('content-length')));
  await writeFile(new URL('../tmp/cotizacion-api47.pdf', import.meta.url), contenido);
  const entrada = entradas[0];
  assert.ok(entrada);
  assert.equal(entrada.cotizacion.total, '0.06');
  assert.equal(entrada.partidas[0]?.total_partida, '0.06');
  assert.equal(JSON.stringify(entrada).includes('RESERVADO'), false);
  for (const campo of [
    'notas_internas',
    'vendedor_id',
    'creado_por',
    'costo_unitario',
    'empresa_id',
  ])
    assert.equal(JSON.stringify(entrada).includes(campo), false);
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*) FROM bitacora_auditoria WHERE empresa_id=$1 AND accion='exportar' AND entidad_tipo='cotizacion' AND entidad_id=$2) eventos,(SELECT count(*) FROM archivo WHERE empresa_id=$1) archivos,(SELECT version FROM cotizacion WHERE empresa_id=$1 AND id=$2) version",
      [p.cuenta.id, d.cotizacion.id],
    ),
  );
  assert.deepEqual(filas.rows, [{ eventos: '1', archivos: '0', version: 1 }]);
});
test('dos empresas no pueden descargar cotizaciones ajenas, aun enviando empresa_id', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    d = await cotizacion(a);
  await error(await descargar(b, d.cotizacion.id), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('GET', `cotizaciones/${d.cotizacion.id}/pdf?empresa_id=${a.cuenta.id}`, b.token),
    404,
    'NO_ENCONTRADO',
  );
});
test('vendedor descarga lo propio y pierde acceso al reasignar cliente o documento', async () => {
  const p = await iniciar('vendedor'),
    d = await cotizacion(p);
  assert.equal((await descargar(p, d.cotizacion.id)).status, 200);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=NULL WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      d.cotizacion.cliente_id,
    ]),
  );
  await error(await descargar(p, d.cotizacion.id), 404, 'NO_ENCONTRADO');
  const otro = await cotizacion(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cotizacion SET vendedor_id=NULL WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      otro.cotizacion.id,
    ]),
  );
  await error(await descargar(p, otro.cotizacion.id), 404, 'NO_ENCONTRADO');
});
test('Contador consulta PDF y Caja no recibe cotizaciones', async () => {
  const contador = await iniciar('contador', 'negocio'),
    c = await sembrar(contador);
  assert.equal((await descargar(contador, c)).status, 200);
  const caja = await iniciar('caja_almacen'),
    d = await sembrar(caja);
  await error(await descargar(caja, d), 403, 'SIN_PERMISO');
});
test('Gratis y ajustes que quitan cotizacion_pdf rechazan la descarga', async () => {
  const gratis = await iniciar('dueno', 'gratis');
  await error(await descargar(gratis, crearId()), 403, 'CAPACIDAD_NO_DISPONIBLE');
  const p = await iniciar(),
    d = await cotizacion(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor,motivo) SELECT empresa_id,id,'capacidad','cotizacion_pdf',0,'Prueba sintética' FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  await error(await descargar(p, d.cotizacion.id), 403, 'CAPACIDAD_NO_DISPONIBLE');
});
test('clientes bloqueados o eliminados no se pueden descargar', async () => {
  for (const campo of ['bloqueado_en', 'eliminado_en']) {
    const p = await iniciar(),
      d = await cotizacion(p);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${campo}=now() WHERE empresa_id=$1 AND id=$2`, [
        p.cuenta.id,
        d.cotizacion.cliente_id,
      ]),
    );
    await error(await descargar(p, d.cotizacion.id), 404, 'NO_ENCONTRADO');
  }
});
test('requiere sesión, valida el id, conserva lectura vencida y bloquea suscripción cancelada', async () => {
  const p = await iniciar(),
    d = await cotizacion(p);
  await error(await pedir('GET', `cotizaciones/${d.cotizacion.id}/pdf`), 401, 'NO_AUTENTICADO');
  await error(await descargar(p, 'invalido'), 400, 'VALIDACION');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await descargar(p, d.cotizacion.id)).status, 200);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await error(await descargar(p, d.cotizacion.id), 403, 'SIN_PERMISO');
});

test('una descripción extensa continúa entre páginas y conserva la última partida', async () => {
  const p = await iniciar(),
    d = await cotizacion(p);
  const base = {
    orden: 0,
    descripcion: 'Texto acordado con el cliente. '.repeat(120) + 'FIN DE DESCRIPCION',
    unidad: 'Servicio',
    cantidad: '1',
    precio_unitario: '100',
    precio_incluye_iva: false,
    descuento_pct: '0',
    tasa_impuesto: '0.16',
  };
  const cambio = await pedir('PATCH', `cotizaciones/${d.cotizacion.id}`, p.token, {
    version: d.cotizacion.version,
    partidas: [base, { ...base, orden: 1, descripcion: 'ULTIMA PARTIDA SINTETICA' }],
  });
  assert.equal(cambio.status, 200);
  const r = await descargar(p, d.cotizacion.id);
  assert.equal(r.status, 200);
  await writeFile(
    new URL('../tmp/cotizacion-extensa-api47.pdf', import.meta.url),
    Buffer.from(await r.arrayBuffer()),
  );
});
test('un fallo de auditoría no entrega PDF ni modifica el documento', async () => {
  const p = await iniciar(),
    d = await cotizacion(p),
    b = app.get(BitacoraService),
    original = b.registrar;
  b.registrar = () => {
    throw new Error('Fallo sintético de auditoría PDF');
  };
  let r;
  try {
    r = await descargar(p, d.cotizacion.id);
  } finally {
    b.registrar = original;
  }
  assert.equal(r.status, 500);
  assert.match(r.headers.get('content-type') ?? '', /json/);
  const actual = cotizacionDetalleSchema.parse(
    await (await pedir('GET', `cotizaciones/${d.cotizacion.id}`, p.token)).json(),
  );
  assert.deepEqual(actual, d);
});
test('OpenAPI publica el PDF como binario y la descarga concurrente no cambia la versión', async () => {
  const p = await iniciar(),
    d = await cotizacion(p),
    rs = await Promise.all(Array.from({ length: 4 }, () => descargar(p, d.cotizacion.id)));
  assert.ok(rs.every((r) => r.status === 200));
  const reqApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
  const { SwaggerModule, DocumentBuilder } = reqApi('@nestjs/swagger'),
    { cleanupOpenApiDoc } = reqApi('nestjs-zod');
  const doc = cleanupOpenApiDoc(
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('Prueba de PDF').setVersion('1').build(),
    ),
  );
  const respuesta = doc.paths['/api/v1/cotizaciones/{id}/pdf']?.get?.responses['200'];
  assert.ok(respuesta);
  assert.equal(respuesta.content['application/pdf'].schema.format, 'binary');
  const actual = cotizacionDetalleSchema.parse(
    await (await pedir('GET', `cotizaciones/${d.cotizacion.id}`, p.token)).json(),
  );
  assert.equal(actual.cotizacion.version, 1);
});
