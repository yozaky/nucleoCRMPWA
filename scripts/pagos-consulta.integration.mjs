import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crearId,
  pagosListaSchema,
  pagoDetalleSchema,
  clientesCobranzaListaSchema,
  metodosPagoListaSchema,
} from '../packages/shared/dist/index.js';
import { cliente, app } from './auth-fixture.mjs';
import { createRequire } from 'node:module';
const paqueteApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = paqueteApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = paqueteApi('nestjs-zod');
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
/** @typedef {Awaited<ReturnType<typeof iniciar>>} Contexto */
/** @param {Contexto} p @param {string} c @param {{cantidad?:number,autor?:string|null,id?:string}} [opciones] */
async function sembrar(p, c, opciones = {}) {
  return enEmpresa(p.cuenta.id, async () => {
    const ids = [];
    for (let i = 1; i <= (opciones.cantidad ?? 1); i++) {
      const id = opciones.id ?? crearId();
      await cliente.query(
        "INSERT INTO pago(id,empresa_id,cliente_id,folio_recibo,metodo_clave,fecha_pago,monto,clave_idempotencia,solicitud_hash,creado_por,registrado_por) VALUES($1,$2,$3,$4,'efectivo','2026-10-24',10.01,$5,$6,$7,$7)",
        [
          id,
          p.cuenta.id,
          c,
          'REC-' + String(i).padStart(6, '0'),
          crearId(),
          'a'.repeat(64),
          opciones.autor === undefined ? p.cuenta.membresia_id : opciones.autor,
        ],
      );
      ids.push(id);
    }
    return ids;
  });
}
test('consulta pagos con cursor, filtro, centavos y cabeceras privadas sin claves internas', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await sembrar(p, c, { cantidad: 51 });
  const r = await pedir('GET', 'pagos?limit=50', p.token);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const primera = pagosListaSchema.parse(await r.json());
  assert.equal(primera.datos.length, 50);
  assert.ok(primera.siguiente_cursor);
  assert.ok(primera.datos.every((f) => f.monto === '10.01' && f.sin_aplicar === '10.01'));
  assert.ok(!JSON.stringify(primera).includes('solicitud_hash'));
  assert.ok(!JSON.stringify(primera).includes('clave_idempotencia'));
  const segunda = await pedir('GET', 'pagos?cursor=' + primera.siguiente_cursor, p.token);
  assert.equal(segunda.status, 200);
  assert.equal(pagosListaSchema.parse(await segunda.json()).datos.length, 1);
  const filtro = await pedir('GET', 'pagos?q=REC-000051', p.token);
  assert.equal(pagosListaSchema.parse(await filtro.json()).datos.length, 1);
  const fecha = await pedir('GET', 'pagos?fecha_desde=2026-10-25', p.token);
  assert.equal(pagosListaSchema.parse(await fecha.json()).datos.length, 0);
  const primero = primera.datos[0];
  assert.ok(primero);
  const detalle = await pedir('GET', 'pagos/' + primero.id, p.token);
  assert.equal(detalle.status, 200);
  assert.equal(pagoDetalleSchema.parse(await detalle.json()).pago.cliente_id, c);
  assert.equal((await pedir('GET', 'pagos?empresa_id=' + crearId(), p.token)).status, 400);
});
test('Caja y Contador consultan pagos y catálogos operativos mínimos sin datos privados del cliente', async () => {
  for (const rol of /** @type {const} */ (['caja_almacen', 'contador'])) {
    const p = await iniciar(rol, 'negocio'),
      c = await padre(p),
      [id] = await sembrar(p, c);
    const detalle = await pedir('GET', 'pagos/' + id, p.token);
    assert.equal(detalle.status, 200, await detalle.clone().text());
    assert.equal(pagoDetalleSchema.parse(await detalle.json()).pago.monto, '10.01');
    const r = await pedir('GET', 'pagos/clientes?q=sintético', p.token);
    assert.equal(r.status, 200);
    const opciones = clientesCobranzaListaSchema.parse(await r.json());
    assert.equal(opciones.datos.length, 1);
    const opcion = opciones.datos[0];
    assert.ok(opcion);
    assert.deepEqual(Object.keys(opcion).sort(), ['id', 'nombre', 'saldo', 'telefono']);
    const metodos = await pedir('GET', 'pagos/metodos', p.token);
    assert.equal(metodos.status, 200);
    const datos = metodosPagoListaSchema.parse(await metodos.json());
    assert.equal(datos.datos.length, 6);
    assert.ok(datos.datos.every((m) => m.codigo_sat === null || /^\d{2}$/.test(m.codigo_sat)));
  }
});
test('el vendedor solo consulta pagos creados por su membresía y clientes de su alcance vigente', async () => {
  const p = await iniciar('vendedor'),
    c = await padre(p),
    [propio] = await sembrar(p, c);
  const ajeno = await enEmpresa(p.cuenta.id, async () => {
    const id = crearId();
    await cliente.query(
      "INSERT INTO pago(id,empresa_id,cliente_id,folio_recibo,metodo_clave,fecha_pago,monto,clave_idempotencia,solicitud_hash) VALUES($1,$2,$3,'REC-000002','efectivo','2026-10-24',1,$4,$5)",
      [id, p.cuenta.id, c, crearId(), 'a'.repeat(64)],
    );
    return id;
  });
  const r = await pedir('GET', 'pagos', p.token);
  assert.deepEqual(
    pagosListaSchema.parse(await r.json()).datos.map((f) => f.id),
    [propio],
  );
  assert.equal((await pedir('GET', 'pagos/' + ajeno, p.token)).status, 404);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=NULL WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c,
    ]),
  );
  assert.equal((await pedir('GET', 'pagos/' + propio, p.token)).status, 404);
  const opciones = await pedir('GET', 'pagos/clientes', p.token);
  assert.equal(clientesCobranzaListaSchema.parse(await opciones.json()).datos.length, 0);
});
test('el UUID coincidente entre empresas solo devuelve el pago y cliente de la sesión', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    ca = await padre(a),
    cb = await padre(b),
    id = crearId();
  await sembrar(a, ca, { id });
  await sembrar(b, cb, { id });
  for (const [p, c] of /** @type {Array<[Contexto,string]>} */ ([
    [a, ca],
    [b, cb],
  ])) {
    const r = await pedir('GET', 'pagos/' + id, p.token);
    assert.equal(r.status, 200);
    const pago = pagoDetalleSchema.parse(await r.json()).pago;
    assert.equal(pago.empresa_id, p.cuenta.id);
    assert.equal(pago.cliente_id, c);
  }
  assert.equal((await pedir('GET', 'pagos?cliente_id=' + cb, a.token)).status, 404);
});
test('OpenAPI publica consultas autenticadas de pagos y esquemas sin claves internas', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const ruta of [
    '/api/v1/pagos',
    '/api/v1/pagos/{id}',
    '/api/v1/pagos/clientes',
    '/api/v1/pagos/metodos',
  ]) {
    const operacion = documento.paths[ruta]?.get;
    assert.ok(operacion);
    assert.ok(operacion.security?.some((f) => Object.hasOwn(f, 'bearer')));
    assert.ok(operacion.responses['200']);
  }
  const esquemas = Object.entries(documento.components?.schemas ?? {}).filter(([nombre]) =>
    nombre.startsWith('Pago'),
  );
  assert.ok(esquemas.some(([nombre]) => nombre.startsWith('PagosLista')));
  assert.ok(esquemas.some(([nombre]) => nombre.startsWith('PagoDetalle')));
  const texto = JSON.stringify(esquemas);
  assert.ok(!texto.includes('clave_idempotencia'));
  assert.ok(!texto.includes('solicitud_hash'));
});
test('el plan sin ventas bloquea consulta y la suscripción de solo lectura conserva los pagos', async () => {
  const gratis = await iniciar('dueno', 'gratis');
  const bloqueado = await pedir('GET', 'pagos', gratis.token);
  assert.equal(bloqueado.status, 403);
  assert.equal((await bloqueado.json()).code, 'CAPACIDAD_NO_DISPONIBLE');
  const p = await iniciar(),
    c = await padre(p);
  await sembrar(p, c);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  const r = await pedir('GET', 'pagos', p.token);
  assert.equal(r.status, 200);
  assert.equal(pagosListaSchema.parse(await r.json()).datos.length, 1);
});
