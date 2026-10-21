import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, origen } from './auth-fixture.mjs';
import { iniciar, padre, pedir, error, enEmpresa } from './crm-fixture.mjs';
import {
  notaVentaDetalleSchema,
  cotizacionDetalleSchema,
  pedidoDetalleSchema,
} from '../packages/shared/dist/index.js';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/bitacora.service.js'),
);
/** @typedef {Awaited<ReturnType<typeof iniciar>>} Contexto */
/** @param {Contexto} p @param {boolean} aceptar */
async function cotizacion(p, aceptar = true) {
  const c = await padre(p),
    r = await pedir('POST', 'cotizaciones', p.token, {
      cliente_id: c,
      fecha_emision: '2026-10-21',
      condiciones: 'Entrega acordada',
      notas_internas: 'Nota interna sintética',
      partidas: [
        {
          orden: 0,
          descripcion: 'Servicio acordado',
          unidad: 'Servicio',
          cantidad: '1.500',
          precio_unitario: '20',
          precio_incluye_iva: false,
          descuento_pct: '0',
          tasa_impuesto: '0.16',
        },
      ],
    });
  assert.equal(r.status, 201);
  let d = cotizacionDetalleSchema.parse(await r.json());
  if (aceptar)
    for (const accion of ['enviar', 'aceptar']) {
      const s = await pedir('POST', `cotizaciones/${d.cotizacion.id}/${accion}`, p.token, {
        version: d.cotizacion.version,
      });
      assert.equal(s.status, 200);
      d = cotizacionDetalleSchema.parse(await s.json());
    }
  return d;
}
test('orígenes: copia histórica desde cotización y pedido, sin recapturar, emitir ni mover inventario', async () => {
  for (const viaPedido of [false, true]) {
    const p = await iniciar(),
      q = await cotizacion(p);
    let pedido = null;
    if (viaPedido) {
      const r = await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, {
        version: q.cotizacion.version,
        destino: 'pedido',
      });
      assert.equal(r.status, 201);
      pedido = pedidoDetalleSchema.parse(await r.json());
    }
    const ruta = pedido
      ? `pedidos/${pedido.pedido.id}/convertir-a-nota`
      : `cotizaciones/${q.cotizacion.id}/convertir`;
    const r = await pedir('POST', ruta, p.token, {
      version: pedido?.pedido.version ?? q.cotizacion.version,
      condicion_pago: 'credito',
      ...(pedido ? {} : { destino: 'nota_venta' }),
    });
    assert.equal(r.status, 201, JSON.stringify(await r.clone().json()));
    const n = notaVentaDetalleSchema.parse(await r.json());
    assert.equal(n.nota_venta.estado, 'borrador');
    assert.equal(n.nota_venta.saldo, '0.00');
    assert.equal(n.nota_venta.total, q.cotizacion.total);
    assert.equal(n.partidas[0]?.descripcion, q.partidas[0]?.descripcion);
    assert.equal(n.partidas[0]?.cotizacion_partida_id, q.partidas[0]?.id);
    assert.equal(n.nota_venta.pedido_id, pedido?.pedido.id ?? null);
    const despues = cotizacionDetalleSchema.parse(
      await (await pedir('GET', `cotizaciones/${q.cotizacion.id}`, p.token)).json(),
    );
    assert.equal(despues.nota_venta_id, n.nota_venta.id);
    assert.equal(despues.cotizacion.estado, 'convertida');
    if (pedido) {
      const actual = pedidoDetalleSchema.parse(
        await (await pedir('GET', `pedidos/${pedido.pedido.id}`, p.token)).json(),
      );
      assert.equal(actual.nota_venta_id, n.nota_venta.id);
      assert.equal(actual.pedido.estado, pedido.pedido.estado);
      assert.equal(actual.pedido.version, pedido.pedido.version + 1);
    }
    const editar = await pedir('PATCH', `notas-venta/${n.nota_venta.id}`, p.token, {
      version: 1,
      notas: 'Conservar partidas',
      condicion_pago: 'contado',
    });
    assert.equal(editar.status, 200);
    const f = notaVentaDetalleSchema.parse(await editar.json());
    assert.deepEqual(f.partidas, n.partidas);
    await error(
      await pedir('PATCH', `notas-venta/${n.nota_venta.id}`, p.token, {
        version: f.nota_venta.version,
        partidas: [
          {
            orden: 0,
            descripcion: 'Otra captura',
            unidad: 'Servicio',
            cantidad: '1',
            precio_unitario: '1',
            precio_incluye_iva: false,
            descuento_pct: '0',
            tasa_impuesto: '0',
          },
        ],
      }),
      409,
      'ESTADO_INVALIDO',
    );
    const m = await enEmpresa(p.cuenta.id, () =>
      cliente.query('SELECT count(*) FROM movimiento_inventario WHERE empresa_id=$1', [
        p.cuenta.id,
      ]),
    );
    assert.equal(m.rows[0].count, '0');
  }
});
test('conversiones concurrentes crean una sola nota y un solo folio', async () => {
  const p = await iniciar(),
    q = await cotizacion(p),
    ruta = `cotizaciones/${q.cotizacion.id}/convertir`,
    e = { version: q.cotizacion.version, destino: 'nota_venta', condicion_pago: 'contado' };
  const respuestas = await Promise.all(
    Array.from({ length: 10 }, () => pedir('POST', ruta, p.token, e)),
  );
  assert.equal(respuestas.filter((r) => r.status === 201).length, 1);
  assert.ok(respuestas.every((r) => [201, 409].includes(r.status)));
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT folio FROM nota_venta WHERE empresa_id=$1', [p.cuenta.id]),
  );
  assert.deepEqual(filas.rows, [{ folio: 'NV-000001' }]);
});
test('borradores no aceptados y documentos ajenos no se convierten', async () => {
  const p = await iniciar(),
    q = await cotizacion(p, false),
    b = await iniciar();
  const e = { version: 1, destino: 'nota_venta', condicion_pago: 'contado' };
  await error(
    await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, e),
    409,
    'ESTADO_INVALIDO',
  );
  await error(
    await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, b.token, e),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, {
      version: 1,
      destino: 'nota_venta',
    }),
    400,
    'VALIDACION',
  );
});
test('fallo de auditoría revierte copia, estado de origen, actividad y folio', async () => {
  const p = await iniciar(),
    q = await cotizacion(p),
    b = app.get(BitacoraService),
    original = b.registrar;
  b.registrar = () => {
    throw new Error('Fallo sintético de conversión');
  };
  try {
    assert.equal(
      (
        await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, {
          version: q.cotizacion.version,
          destino: 'nota_venta',
          condicion_pago: 'contado',
        })
      ).status,
      500,
    );
  } finally {
    b.registrar = original;
  }
  const f = cotizacionDetalleSchema.parse(
    await (await pedir('GET', `cotizaciones/${q.cotizacion.id}`, p.token)).json(),
  );
  assert.equal(f.cotizacion.estado, 'aceptada');
  assert.equal(f.cotizacion.version, q.cotizacion.version);
  assert.equal(f.nota_venta_id, null);
  const r = await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, {
    version: q.cotizacion.version,
    destino: 'nota_venta',
    condicion_pago: 'contado',
  });
  assert.equal(r.status, 201);
  assert.equal(notaVentaDetalleSchema.parse(await r.json()).nota_venta.folio, 'NV-000001');
});
test('notas y partidas tienen RLS forzado, índices por empresa y ningún DELETE para el API', async () => {
  const tablas = ['nota_venta', 'nota_venta_partida'];
  const filas = await cliente.query(
    "SELECT relname,relrowsecurity,relforcerowsecurity,has_table_privilege(current_user,oid,'DELETE') baja FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY($1::text[])",
    [tablas],
  );
  assert.equal(filas.rowCount, 2);
  for (const f of filas.rows) {
    assert.equal(f.relrowsecurity, true);
    assert.equal(f.relforcerowsecurity, true);
    assert.equal(f.baja, false);
  }
  const indices = await cliente.query(
    "SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1::text[])",
    [tablas],
  );
  for (const i of indices.rows) assert.match(i.indexdef, /\(empresa_id[,)]/);
});
test('OpenAPI publica contratos de conversión y cabecera obligatoria de emisión', () => {
  const { SwaggerModule, DocumentBuilder } = req('@nestjs/swagger'),
    { cleanupOpenApiDoc } = req('nestjs-zod');
  const doc = cleanupOpenApiDoc(
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('Prueba de documentos').setVersion('1').build(),
    ),
  );
  assert.ok(doc.paths['/api/v1/cotizaciones/{id}/convertir']?.post);
  assert.ok(doc.paths['/api/v1/pedidos/{id}/convertir-a-nota']?.post);
  const emision = doc.paths['/api/v1/notas-venta/{id}/emitir']?.post;
  assert.ok(emision);
  assert.ok(
    emision.parameters?.some(
      /** @param {unknown} p */ (p) =>
        typeof p === 'object' &&
        p !== null &&
        'name' in p &&
        p.name === 'Idempotency-Key' &&
        'required' in p &&
        p.required,
    ),
  );
});

test('pedido con nota activa no se cancela; una nota cancelada lo permite si no hubo surtidos', async () => {
  const p = await iniciar(),
    q = await cotizacion(p);
  let r = await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, {
    version: q.cotizacion.version,
    destino: 'pedido',
  });
  assert.equal(r.status, 201);
  let pedido = pedidoDetalleSchema.parse(await r.json());
  r = await pedir('POST', `pedidos/${pedido.pedido.id}/convertir-a-nota`, p.token, {
    version: pedido.pedido.version,
    condicion_pago: 'contado',
  });
  assert.equal(r.status, 201);
  let nota = notaVentaDetalleSchema.parse(await r.json());
  pedido = pedidoDetalleSchema.parse(
    await (await pedir('GET', `pedidos/${pedido.pedido.id}`, p.token)).json(),
  );
  await error(
    await pedir('POST', `pedidos/${pedido.pedido.id}/cancelar`, p.token, {
      version: pedido.pedido.version,
      motivo: 'Cliente canceló',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  r = await fetch(`${origen.replace(/\/auth$/, '')}/notas-venta/${nota.nota_venta.id}/emitir`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${p.token}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'emision-origen-sintetica',
    },
    body: JSON.stringify({ version: nota.nota_venta.version }),
  });
  assert.equal(r.status, 200);
  nota = notaVentaDetalleSchema.parse(await r.json());
  r = await pedir('POST', `notas-venta/${nota.nota_venta.id}/cancelar`, p.token, {
    version: nota.nota_venta.version,
    motivo_cancelacion: 'Cliente canceló',
  });
  assert.equal(r.status, 200);
  r = await pedir('POST', `pedidos/${pedido.pedido.id}/cancelar`, p.token, {
    version: pedido.pedido.version,
    motivo: 'Sin surtidos y nota cancelada',
  });
  assert.equal(r.status, 200);
  assert.equal(pedidoDetalleSchema.parse(await r.json()).pedido.estado, 'cancelado');
});
