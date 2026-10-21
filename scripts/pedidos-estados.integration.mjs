import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, error, enEmpresa } from './crm-fixture.mjs';
import {
  crearId,
  pedidoDetalleSchema,
  cotizacionDetalleSchema,
} from '../packages/shared/dist/index.js';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/bitacora.service.js'),
);
/** @typedef {Awaited<ReturnType<typeof iniciar>>} Contexto */
const linea = (orden = 0) => ({
  orden,
  descripcion: 'Servicio sintético',
  unidad: 'Servicio',
  cantidad: '1.500',
  precio_unitario: '19.99',
  precio_incluye_iva: true,
  descuento_pct: '12.5',
  tasa_impuesto: '0.16',
});
/** @param {Contexto} p */
async function borrador(p) {
  const c = await padre(p),
    r = await pedir('POST', 'pedidos', p.token, {
      cliente_id: c,
      fecha_pedido: '2026-10-21',
      partidas: [linea(), linea(1)],
    });
  assert.equal(r.status, 201);
  return pedidoDetalleSchema.parse(await r.json());
}
/** @param {Contexto} p @param {import('../packages/shared/dist/index.js').PedidoDetalle} d */
async function confirmar(p, d) {
  const r = await pedir('POST', `pedidos/${d.pedido.id}/confirmar`, p.token, {
    version: d.pedido.version,
  });
  assert.equal(r.status, 200);
  return pedidoDetalleSchema.parse(await r.json());
}
/** @param {Contexto} p */
async function aceptada(p) {
  const c = await padre(p),
    r = await pedir('POST', 'cotizaciones', p.token, {
      cliente_id: c,
      fecha_emision: '2026-10-21',
      condiciones: 'Entrega acordada',
      notas_internas: 'Información del negocio',
      partidas: [linea()],
    });
  assert.equal(r.status, 201);
  let d = cotizacionDetalleSchema.parse(await r.json());
  for (const a of ['enviar', 'aceptar']) {
    const r = await pedir('POST', `cotizaciones/${d.cotizacion.id}/${a}`, p.token, {
      version: d.cotizacion.version,
    });
    assert.equal(r.status, 200);
    d = cotizacionDetalleSchema.parse(await r.json());
  }
  return d;
}
test('confirmar y surtir conserva importes y rechaza excesos, repetidos, partidas ajenas y retrocesos', async () => {
  const p = await iniciar();
  let d = await borrador(p);
  const ruta = `pedidos/${d.pedido.id}`;
  const surtir = (cantidad = '0.125', id = d.partidas[0]?.id) =>
    pedir('POST', ruta + '/surtir', p.token, {
      version: d.pedido.version,
      partidas: [{ pedido_partida_id: id, cantidad }],
    });
  await error(await surtir(), 409, 'ESTADO_INVALIDO');
  d = await confirmar(p, d);
  const total = d.pedido.total;
  for (const cantidad of ['0', '-1', '0.0001', 'NaN'])
    await error(await surtir(cantidad), 400, 'VALIDACION');
  await error(
    await pedir('POST', ruta + '/surtir', p.token, {
      version: d.pedido.version,
      partidas: [
        { pedido_partida_id: d.partidas[0]?.id, cantidad: '0.1' },
        { pedido_partida_id: d.partidas[0]?.id, cantidad: '0.2' },
      ],
    }),
    400,
    'VALIDACION',
  );
  await error(await surtir('0.125', crearId()), 404, 'NO_ENCONTRADO');
  let r = await surtir();
  assert.equal(r.status, 200);
  d = pedidoDetalleSchema.parse(await r.json());
  assert.equal(d.pedido.estado, 'parcial');
  assert.equal(d.partidas[0]?.cantidad_surtida, '0.125');
  assert.equal(d.partidas[1]?.cantidad_surtida, '0.000');
  await error(await surtir('1.376'), 409, 'ESTADO_INVALIDO');
  await error(
    await pedir('POST', ruta + '/cancelar', p.token, {
      version: d.pedido.version,
      motivo: 'Solicitud sintética',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  r = await pedir('POST', ruta + '/surtir', p.token, {
    version: d.pedido.version,
    partidas: d.partidas.map((p, i) => ({
      pedido_partida_id: p.id,
      cantidad: i ? '1.500' : '1.375',
    })),
  });
  assert.equal(r.status, 200);
  d = pedidoDetalleSchema.parse(await r.json());
  assert.equal(d.pedido.estado, 'surtido');
  assert.equal(d.pedido.total, total);
  await error(await surtir(), 409, 'ESTADO_INVALIDO');
  const movimientos = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*) FROM movimiento_inventario WHERE empresa_id=$1', [p.cuenta.id]),
  );
  assert.equal(movimientos.rows[0].count, '0');
  await assert.rejects(
    enEmpresa(p.cuenta.id, () =>
      cliente.query("UPDATE pedido SET estado='borrador' WHERE empresa_id=$1 AND id=$2", [
        p.cuenta.id,
        d.pedido.id,
      ]),
    ),
    { code: '23514' },
  );
});
test('dos surtidos simultáneos con la misma versión registran solo uno', async () => {
  const p = await iniciar(),
    d = await confirmar(p, await borrador(p));
  const r = await Promise.all(
    [1, 2].map(() =>
      pedir('POST', `pedidos/${d.pedido.id}/surtir`, p.token, {
        version: d.pedido.version,
        partidas: [{ pedido_partida_id: d.partidas[0]?.id, cantidad: '0.125' }],
      }),
    ),
  );
  assert.deepEqual(r.map((r) => r.status).sort(), [200, 409]);
  const final = pedidoDetalleSchema.parse(
    await (await pedir('GET', `pedidos/${d.pedido.id}`, p.token)).json(),
  );
  assert.equal(final.partidas[0]?.cantidad_surtida, '0.125');
  assert.equal(final.pedido.version, 3);
});
test('cancelar requiere motivo y ningún surtido; conserva historial y es terminal', async () => {
  const p = await iniciar(),
    d = await confirmar(p, await borrador(p)),
    ruta = `pedidos/${d.pedido.id}`;
  await error(
    await pedir('POST', ruta + '/cancelar', p.token, { version: d.pedido.version, motivo: ' ' }),
    400,
    'VALIDACION',
  );
  const r = await pedir('POST', ruta + '/cancelar', p.token, {
    version: d.pedido.version,
    motivo: 'Cliente canceló la entrega',
  });
  assert.equal(r.status, 200);
  const f = pedidoDetalleSchema.parse(await r.json());
  assert.equal(f.pedido.estado, 'cancelado');
  assert.ok(f.pedido.cancelado_en);
  assert.equal(f.pedido.motivo_cancelacion, 'Cliente canceló la entrega');
  assert.deepEqual(f.partidas, d.partidas);
  await error(
    await pedir('POST', ruta + '/confirmar', p.token, { version: f.pedido.version }),
    409,
    'ESTADO_INVALIDO',
  );
});
test('vendedor prepara y surte lo propio, pero no cancela; Contador y Caja no escriben', async () => {
  const p = await iniciar('vendedor'),
    d = await confirmar(p, await borrador(p));
  assert.equal(
    (
      await pedir('POST', `pedidos/${d.pedido.id}/surtir`, p.token, {
        version: d.pedido.version,
        partidas: [{ pedido_partida_id: d.partidas[0]?.id, cantidad: '0.125' }],
      })
    ).status,
    200,
  );
  await error(
    await pedir('POST', `pedidos/${d.pedido.id}/cancelar`, p.token, {
      version: d.pedido.version,
      motivo: 'Prueba',
    }),
    403,
    'SIN_PERMISO',
  );
  for (const rol of /** @type {const} */ (['contador', 'caja_almacen'])) {
    const p = await iniciar(rol, 'negocio');
    for (const a of ['confirmar', 'surtir', 'cancelar'])
      assert.equal(
        (
          await pedir('POST', `pedidos/${crearId()}/${a}`, p.token, {
            version: 1,
            partidas: [{ pedido_partida_id: crearId(), cantidad: '1' }],
            motivo: 'Prueba',
          })
        ).status,
        403,
      );
  }
});
test('las direcciones pertenecen al mismo cliente y empresa del pedido', async () => {
  const p = await iniciar(),
    a = await padre(p),
    b = await padre(p);
  const direccion = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO direccion(empresa_id,cliente_id,tipo,calle) VALUES($1,$2,'entrega','Calle sintética') RETURNING id",
      [p.cuenta.id, b],
    ),
  );
  const datos = {
    cliente_id: a,
    direccion_entrega_id: direccion.rows[0].id,
    fecha_pedido: '2026-10-21',
    partidas: [linea()],
  };
  await error(await pedir('POST', 'pedidos', p.token, datos), 404, 'NO_ENCONTRADO');
  const r = await pedir('POST', 'pedidos', p.token, { ...datos, cliente_id: b });
  assert.equal(r.status, 201);
  const d = pedidoDetalleSchema.parse(await r.json());
  await error(
    await pedir('PATCH', `pedidos/${d.pedido.id}`, p.token, {
      version: d.pedido.version,
      cliente_id: a,
    }),
    404,
    'NO_ENCONTRADO',
  );
});
test('conversión concurrente crea un solo pedido confirmado con snapshots y vínculos intactos', async () => {
  const p = await iniciar(),
    q = await aceptada(p),
    ruta = `cotizaciones/${q.cotizacion.id}/convertir`,
    body = { version: q.cotizacion.version, destino: 'pedido' };
  const r = await Promise.all([
    pedir('POST', ruta, p.token, body),
    pedir('POST', ruta, p.token, body),
  ]);
  assert.deepEqual(r.map((r) => r.status).sort(), [201, 409]);
  const respuesta = r.find((r) => r.status === 201);
  assert.ok(respuesta);
  const d = pedidoDetalleSchema.parse(await respuesta.json());
  assert.equal(d.pedido.estado, 'confirmado');
  assert.equal(d.pedido.cotizacion_id, q.cotizacion.id);
  assert.equal(d.pedido.notas, q.cotizacion.condiciones);
  assert.equal(d.pedido.total, q.cotizacion.total);
  for (const campo of /** @type {const} */ ([
    'descripcion',
    'unidad',
    'cantidad',
    'precio_unitario',
    'precio_incluye_iva',
    'descuento_pct',
    'tasa_impuesto',
    'exento',
    'importe',
    'impuesto_monto',
    'total_partida',
  ]))
    assert.equal(d.partidas[0]?.[campo], q.partidas[0]?.[campo]);
  assert.equal(d.partidas[0]?.cotizacion_partida_id, q.partidas[0]?.id);
  const final = cotizacionDetalleSchema.parse(
    await (await pedir('GET', `cotizaciones/${q.cotizacion.id}`, p.token)).json(),
  );
  assert.equal(final.cotizacion.estado, 'convertida');
  const conteo = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT count(*) pedidos,(SELECT ultimo_numero::text FROM serie_folio WHERE empresa_id=$1 AND tipo_documento='pedido') numero FROM pedido WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  assert.deepEqual(conteo.rows, [{ pedidos: '1', numero: '1' }]);
});
test('una cotización no aceptada, obsoleta o ajena no se convierte', async () => {
  const p = await iniciar(),
    q = await aceptada(p),
    a = await iniciar();
  await error(
    await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, a.token, {
      version: q.cotizacion.version,
      destino: 'pedido',
    }),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, {
      version: 1,
      destino: 'pedido',
    }),
    409,
    'VERSION_CONFLICT',
  );
  await error(
    await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, {
      version: q.cotizacion.version,
      destino: 'nota_venta',
    }),
    400,
    'VALIDACION',
  );
  const c = await padre(p),
    r = await pedir('POST', 'cotizaciones', p.token, {
      cliente_id: c,
      fecha_emision: '2026-10-21',
      partidas: [linea()],
    });
  const d = cotizacionDetalleSchema.parse(await r.json());
  await error(
    await pedir('POST', `cotizaciones/${d.cotizacion.id}/convertir`, p.token, {
      version: 1,
      destino: 'pedido',
    }),
    409,
    'ESTADO_INVALIDO',
  );
});
test('fallo de auditoría revierte conversión, pedido, partidas, actividad y folio', async () => {
  const p = await iniciar(),
    q = await aceptada(p),
    bitacora = app.get(BitacoraService),
    original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  try {
    assert.equal(
      (
        await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, {
          version: q.cotizacion.version,
          destino: 'pedido',
        })
      ).status,
      500,
    );
  } finally {
    bitacora.registrar = original;
  }
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*) FROM pedido WHERE empresa_id=$1) pedidos,(SELECT count(*) FROM pedido_partida WHERE empresa_id=$1) partidas,(SELECT ultimo_numero::text FROM serie_folio WHERE empresa_id=$1 AND tipo_documento='pedido') numero,(SELECT estado FROM cotizacion WHERE empresa_id=$1 AND id=$2) estado,(SELECT count(*) FROM actividad WHERE empresa_id=$1 AND ref_tipo='pedido') actividades",
      [p.cuenta.id, q.cotizacion.id],
    ),
  );
  assert.deepEqual(filas.rows, [
    { pedidos: '0', partidas: '0', numero: '0', estado: 'aceptada', actividades: '0' },
  ]);
});
test('un surtido inválido o una auditoría fallida revierte todas las partidas', async () => {
  const p = await iniciar(),
    d = await confirmar(p, await borrador(p)),
    ruta = `pedidos/${d.pedido.id}/surtir`;
  await error(
    await pedir('POST', ruta, p.token, {
      version: d.pedido.version,
      partidas: [
        { pedido_partida_id: d.partidas[0]?.id, cantidad: '0.125' },
        { pedido_partida_id: d.partidas[1]?.id, cantidad: '2' },
      ],
    }),
    409,
    'ESTADO_INVALIDO',
  );
  const bitacora = app.get(BitacoraService),
    original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  try {
    assert.equal(
      (
        await pedir('POST', ruta, p.token, {
          version: d.pedido.version,
          partidas: [{ pedido_partida_id: d.partidas[0]?.id, cantidad: '0.125' }],
        })
      ).status,
      500,
    );
  } finally {
    bitacora.registrar = original;
  }
  const f = pedidoDetalleSchema.parse(
    await (await pedir('GET', `pedidos/${d.pedido.id}`, p.token)).json(),
  );
  assert.deepEqual(f, d);
});
test('convertir conserva el producto histórico aunque cambie el catálogo y no admite origen de otra cotización', async () => {
  const p = await iniciar(),
    c = await padre(p);
  const producto = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO producto(empresa_id,tipo,nombre,unidad_id,impuesto_id,precio_venta,precio_incluye_iva,controla_inventario) SELECT $1,'producto','Nombre acordado',u.id,i.id,19.99,true,true FROM unidad_medida u CROSS JOIN impuesto i WHERE i.empresa_id IS NULL AND i.clave='iva_16' ORDER BY u.id LIMIT 1 RETURNING id",
      [p.cuenta.id],
    ),
  );
  const r = await pedir('POST', 'cotizaciones', p.token, {
    cliente_id: c,
    fecha_emision: '2026-10-21',
    partidas: [{ ...linea(), producto_id: producto.rows[0].id }],
  });
  assert.equal(r.status, 201);
  let q = cotizacionDetalleSchema.parse(await r.json());
  for (const a of ['enviar', 'aceptar']) {
    const r = await pedir('POST', `cotizaciones/${q.cotizacion.id}/${a}`, p.token, {
      version: q.cotizacion.version,
    });
    assert.equal(r.status, 200);
    q = cotizacionDetalleSchema.parse(await r.json());
  }
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE producto SET nombre='Nombre modificado',precio_venta=999,activo=false,eliminado_en=now() WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, producto.rows[0].id],
    ),
  );
  const convertido = await pedir('POST', `cotizaciones/${q.cotizacion.id}/convertir`, p.token, {
    version: q.cotizacion.version,
    destino: 'pedido',
  });
  assert.equal(convertido.status, 201);
  const d = pedidoDetalleSchema.parse(await convertido.json());
  assert.equal(d.partidas[0]?.descripcion, 'Nombre acordado');
  assert.equal(d.partidas[0]?.precio_unitario, '19.99');
  assert.equal(d.pedido.total, q.cotizacion.total);
  const otra = await aceptada(p);
  await assert.rejects(
    enEmpresa(p.cuenta.id, () =>
      cliente.query(
        'UPDATE pedido_partida SET cotizacion_partida_id=$3 WHERE empresa_id=$1 AND id=$2',
        [p.cuenta.id, d.partidas[0]?.id, otra.partidas[0]?.id],
      ),
    ),
    { code: '23503' },
  );
});
