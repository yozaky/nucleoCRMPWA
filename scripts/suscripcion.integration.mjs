import assert from 'node:assert/strict';
import { test } from 'node:test';
import { empresaSuscripcionRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';

async function iniciar() {
  const datos = await cuentaVerificada();
  const acceso = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(acceso.status, 200);
  const tokens = await acceso.json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  return { tokens, cuenta };
}

/** @param {string} token @param {Record<string,string>} cabeceras @param {string} consulta */
function consultar(token = '', cabeceras = {}, consulta = '') {
  return fetch(`${origen.replace(/\/auth$/, '')}/empresa/suscripcion${consulta}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabeceras },
  });
}

/** @param {string} token */
async function derechos(token) {
  const respuesta = await consultar(token);
  assert.equal(respuesta.status, 200);
  return empresaSuscripcionRespuestaSchema.parse(await respuesta.json());
}

/** @param {string} empresa @param {() => Promise<void>} accion */
async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    await accion();
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

/** @param {string} empresa @param {'capacidad'|'limite'} tipo @param {string} clave @param {number|null} valor */
async function ajustar(empresa, tipo, clave, valor) {
  await cliente.query(
    `INSERT INTO suscripcion_ajuste (empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,$2,$3,$4 FROM suscripcion WHERE empresa_id=$1 AND eliminado_en IS NULL`,
    [empresa, tipo, clave, valor],
  );
}

/** @param {string} empresa @param {number} cantidad @param {boolean} activo @param {boolean} eliminado */
async function sembrarProductos(empresa, cantidad, activo = true, eliminado = false) {
  await cliente.query(
    `INSERT INTO producto(empresa_id,tipo,nombre,unidad_id,impuesto_id,precio_venta,
      precio_incluye_iva,controla_inventario,activo,eliminado_en)
    SELECT $1,'producto','Producto sintético de uso',
      (SELECT id FROM unidad_medida ORDER BY id LIMIT 1),
      (SELECT id FROM impuesto WHERE empresa_id IS NULL AND clave='iva_16'),
      1,false,false,$3,CASE WHEN $4 THEN clock_timestamp() ELSE NULL END
    FROM generate_series(1,$2::int)`,
    [empresa, cantidad, activo, eliminado],
  );
}

test('la suscripción requiere bearer y devuelve el plan Gratis con precios y derechos de las tablas', async () => {
  assert.equal((await consultar()).status, 401);
  const { tokens, cuenta } = await iniciar();
  const respuesta = await consultar(tokens.access_token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  const cuerpo = empresaSuscripcionRespuestaSchema.parse(await respuesta.json());
  assert.equal(cuerpo.suscripcion.empresa_id, cuenta.id);
  assert.equal(cuerpo.estado_efectivo, 'activa');
  assert.equal(cuerpo.modo, 'escritura');
  assert.equal(cuerpo.plan.clave, 'gratis');
  assert.equal(cuerpo.plan.precio_mensual_mxn, '0.00');
  assert.deepEqual(cuerpo.capacidades, ['crm']);
  assert.deepEqual(cuerpo.limites, {
    usuarios: { maximo: 1, usado: '1' },
    clientes: { maximo: 30, usado: '0' },
    productos: { maximo: 30, usado: '0' },
    archivos_mb: { maximo: 50, usado: '0.000000' },
  });
  for (const interno of [
    'proveedor_pago',
    'referencia_externa',
    'motivo',
    'ruta_storage',
    'correo',
  ]) {
    assert.equal(JSON.stringify(cuerpo).includes(`"${interno}"`), false);
  }
});

test('un ajuste puede agregar o retirar una capacidad sin renovar el JWT ni reiniciar la API', async () => {
  const { tokens, cuenta } = await iniciar();
  assert.deepEqual((await derechos(tokens.access_token)).capacidades, ['crm']);
  await enEmpresa(cuenta.id, async () => {
    await ajustar(cuenta.id, 'capacidad', 'inventario', 1);
    await ajustar(cuenta.id, 'capacidad', 'crm', 0);
  });
  assert.deepEqual((await derechos(tokens.access_token)).capacidades, ['inventario']);
  await enEmpresa(cuenta.id, async () => {
    await ajustar(cuenta.id, 'capacidad', 'inventario', 0);
  });
  assert.deepEqual((await derechos(tokens.access_token)).capacidades, []);
});

test('los límites ajustados sustituyen al anterior y distinguen cero, valor e ilimitado', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await ajustar(cuenta.id, 'limite', 'clientes', 3);
    await ajustar(cuenta.id, 'limite', 'clientes', 47);
    await ajustar(cuenta.id, 'limite', 'productos', null);
    await ajustar(cuenta.id, 'limite', 'archivos_mb', 0);
  });
  const cuerpo = await derechos(tokens.access_token);
  assert.equal(cuerpo.limites.clientes.maximo, 47);
  assert.equal(cuerpo.limites.productos.maximo, null);
  assert.equal(cuerpo.limites.archivos_mb.maximo, 0);
  await enEmpresa(cuenta.id, async () => {
    await ajustar(cuenta.id, 'limite', 'productos', 5);
  });
  assert.equal((await derechos(tokens.access_token)).limites.productos.maximo, 5);
});

test('ajustes vencidos, inactivos y eliminados no conceden derechos', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    for (const clave of ['ventas', 'inventario', 'crm_avanzado'])
      await ajustar(cuenta.id, 'capacidad', clave, 1);
    await cliente.query(
      "UPDATE suscripcion_ajuste SET vigente_hasta='2000-01-01' WHERE empresa_id=$1 AND clave='ventas'",
      [cuenta.id],
    );
    await cliente.query(
      "UPDATE suscripcion_ajuste SET activo=false WHERE empresa_id=$1 AND clave='inventario'",
      [cuenta.id],
    );
    await cliente.query(
      "UPDATE suscripcion_ajuste SET eliminado_en=clock_timestamp() WHERE empresa_id=$1 AND clave='crm_avanzado'",
      [cuenta.id],
    );
  });
  assert.deepEqual((await derechos(tokens.access_token)).capacidades, ['crm']);
});

test('el uso cuenta membresías, catálogos y bytes reales dentro de su empresa', async () => {
  const a = await iniciar();
  const b = await iniciar();
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO membresia (empresa_id,usuario_id,rol_id)
      SELECT $1,$2,rol_id FROM membresia WHERE id=$3`,
      [a.cuenta.id, b.cuenta.usuario_id, a.cuenta.membresia_id],
    );
    await cliente.query(
      "UPDATE uso_empresa SET valor=99 WHERE empresa_id=$1 AND limite_clave IN ('usuarios','productos','archivos_mb')",
      [a.cuenta.id],
    );
    await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre) SELECT $1,'persona','Cliente sintético' FROM generate_series(1,12)",
      [a.cuenta.id],
    );
    await sembrarProductos(a.cuenta.id, 5);
    await sembrarProductos(a.cuenta.id, 3, false);
    await sembrarProductos(a.cuenta.id, 2, false, true);
    for (const [tamano, borrado] of [
      [1_234_567, false],
      [1, false],
      [9_000_000, true],
    ]) {
      await cliente.query(
        `INSERT INTO archivo (empresa_id,categoria,nombre_original,mime,tamano_bytes,sha256,ruta_storage,eliminado_en)
        VALUES ($1,'producto','sintetico.png','image/png',$2,$3,'sintetico/no-existe',CASE WHEN $4 THEN clock_timestamp() ELSE NULL END)`,
        [a.cuenta.id, tamano, '0'.repeat(64), borrado],
      );
    }
  });
  const cuerpo = await derechos(a.tokens.access_token);
  assert.equal(cuerpo.limites.usuarios.usado, '2');
  assert.equal(cuerpo.limites.clientes.usado, '12');
  assert.equal(cuerpo.limites.productos.usado, '8');
  assert.equal(cuerpo.limites.archivos_mb.usado, '1.234568');
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query(
      'UPDATE membresia SET hasta=clock_timestamp() WHERE empresa_id=$1 AND usuario_id=$2',
      [a.cuenta.id, b.cuenta.usuario_id],
    );
  });
  assert.equal((await derechos(a.tokens.access_token)).limites.usuarios.usado, '1');
  assert.equal((await derechos(b.tokens.access_token)).limites.productos.usado, '0');
  assert.equal((await derechos(b.tokens.access_token)).limites.archivos_mb.usado, '0.000000');
});

test('dos empresas concurrentes conservan sus ajustes aun con empresa ajena en consulta y cabeceras', async () => {
  const a = await iniciar();
  const b = await iniciar();
  await enEmpresa(a.cuenta.id, async () => {
    await ajustar(a.cuenta.id, 'limite', 'clientes', 47);
  });
  const respuestas = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      consultar(
        i % 2 ? a.tokens.access_token : b.tokens.access_token,
        { 'X-Empresa-Id': i % 2 ? b.cuenta.id : a.cuenta.id },
        `?empresa_id=${i % 2 ? b.cuenta.id : a.cuenta.id}`,
      ),
    ),
  );
  for (let i = 0; i < respuestas.length; i++) {
    const respuesta = respuestas[i];
    assert.ok(respuesta);
    assert.equal(respuesta.status, 200);
    const cuerpo = empresaSuscripcionRespuestaSchema.parse(await respuesta.json());
    assert.equal(cuerpo.suscripcion.empresa_id, i % 2 ? a.cuenta.id : b.cuenta.id);
    assert.equal(cuerpo.limites.clientes.maximo, i % 2 ? 47 : 30);
  }
});

test('las fechas derivan gracia, vencimiento y cancelación sin esperar un trabajo diario', async () => {
  const { tokens, cuenta } = await iniciar();
  const casos = /** @type {const} */ ([
    ['activa', true, false, 'en_gracia', 'escritura'],
    ['activa', false, false, 'vencida', 'lectura'],
    ['activa', true, true, 'cancelada', 'exportacion'],
    ['prueba', false, false, 'vencida', 'lectura'],
    ['en_gracia', false, false, 'vencida', 'lectura'],
    ['cancelada', true, false, 'cancelada', 'exportacion'],
  ]);
  for (const [estado, gracia, cancelar, efectivo, modo] of casos) {
    await enEmpresa(cuenta.id, async () => {
      await cliente.query(
        `UPDATE suscripcion SET estado=$2,inicio_en='1999-01-01',periodo_actual_fin='2000-01-01',
        gracia_hasta=CASE WHEN $3 THEN '2100-01-01'::timestamptz ELSE NULL END,cancelar_al_final=$4 WHERE empresa_id=$1`,
        [cuenta.id, estado, gracia, cancelar],
      );
    });
    const cuerpo = await derechos(tokens.access_token);
    assert.equal(cuerpo.suscripcion.estado, estado);
    assert.equal(cuerpo.estado_efectivo, efectivo);
    assert.equal(cuerpo.modo, modo);
  }
});

test('cambiar de plan aplica de inmediato y bajar no reduce ni elimina el uso existente', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre) SELECT $1,'persona','Cliente sintético' FROM generate_series(1,53)",
      [cuenta.id],
    );
    await cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='crece') WHERE empresa_id=$1",
      [cuenta.id],
    );
  });
  const crece = await derechos(tokens.access_token);
  assert.equal(crece.plan.clave, 'crece');
  assert.equal(crece.plan.precio_mensual_mxn, '499.00');
  assert.equal(crece.plan.precio_anual_mxn, '4990.00');
  assert.equal(crece.limites.clientes.maximo, null);
  assert.equal(crece.limites.clientes.usado, '53');
  assert.ok(crece.capacidades.includes('inventario'));
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='gratis') WHERE empresa_id=$1",
      [cuenta.id],
    );
  });
  const gratis = await derechos(tokens.access_token);
  assert.equal(gratis.limites.clientes.maximo, 30);
  assert.equal(gratis.limites.clientes.usado, '53');
  assert.deepEqual(gratis.capacidades, ['crm']);
});

test('al terminar el periodo pagado o la gracia se aplica Gratis sin modificar el contrato', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await ajustar(cuenta.id, 'limite', 'clientes', 75);
    await ajustar(cuenta.id, 'capacidad', 'crm_avanzado', 0);
  });
  const casos = /** @type {const} */ ([
    ['activa', '2100-01-01', null, true, 'activa', 'negocio'],
    ['activa', '2000-01-01', '2100-01-01', false, 'en_gracia', 'negocio'],
    ['en_gracia', '2000-01-01', '2000-01-08', false, 'vencida', 'gratis'],
    ['activa', '2000-01-01', null, false, 'vencida', 'gratis'],
    ['vencida', '2000-01-01', null, false, 'vencida', 'gratis'],
    ['activa', '2000-01-01', '2100-01-01', true, 'cancelada', 'gratis'],
  ]);
  for (const [estado, fin, gracia, cancelar, efectivo, plan] of casos) {
    await enEmpresa(cuenta.id, async () => {
      await cliente.query(
        `UPDATE suscripcion
         SET estado=$2, inicio_en='1999-01-01', periodo_actual_fin=$3, gracia_hasta=$4,
             cancelar_al_final=$5, plan_id=(SELECT id FROM plan WHERE clave='negocio')
         WHERE empresa_id=$1`,
        [cuenta.id, estado, fin, gracia, cancelar],
      );
    });
    const respuesta = await derechos(tokens.access_token);
    assert.equal(respuesta.plan.clave, plan);
    assert.equal(respuesta.suscripcion.estado, estado);
    assert.equal(respuesta.estado_efectivo, efectivo);
    assert.equal(respuesta.modo, 'escritura');
    assert.equal(respuesta.limites.clientes.maximo, plan === 'gratis' ? 30 : 75);
    assert.equal(respuesta.capacidades.includes('ventas'), plan === 'negocio');
    if (plan === 'gratis') assert.deepEqual(respuesta.capacidades, ['crm']);
    await enEmpresa(cuenta.id, async () => {
      const fila = await cliente.query(
        'SELECT p.clave, s.estado FROM suscripcion s JOIN plan p ON p.id=s.plan_id WHERE s.empresa_id=$1',
        [cuenta.id],
      );
      assert.deepEqual(fila.rows, [{ clave: 'negocio', estado }]);
    });
  }
});

test('una suscripción futura o eliminada no autoriza ni toma el plan de otra empresa', async () => {
  const { tokens, cuenta } = await iniciar();
  await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET inicio_en='2100-01-01' WHERE empresa_id=$1", [
      cuenta.id,
    ]);
  });
  assert.equal((await consultar(tokens.access_token)).status, 409);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      "UPDATE suscripcion SET inicio_en='2000-01-01',eliminado_en=clock_timestamp() WHERE empresa_id=$1",
      [cuenta.id],
    );
  });
  const respuesta = await consultar(tokens.access_token);
  assert.equal(respuesta.status, 409);
  assert.equal((await respuesta.json()).code, 'ESTADO_INVALIDO');
});

test('cerrar sesión también revoca el acceso a la suscripción', async () => {
  const { tokens } = await iniciar();
  assert.equal((await consultar(tokens.access_token)).status, 200);
  assert.equal(
    (await post('logout', { refresh_token: tokens.refresh_token }, { 'X-Client': 'native' }))
      .status,
    200,
  );
  assert.equal((await consultar(tokens.access_token)).status, 401);
});

test('la suscripción iniciada más reciente excluye ajustes históricos y altas futuras o eliminadas', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET inicio_en='2000-01-01' WHERE empresa_id=$1", [
      cuenta.id,
    ]);
    await ajustar(cuenta.id, 'capacidad', 'inventario', 0);
    await cliente.query(
      `INSERT INTO suscripcion (empresa_id,plan_id,inicio_en)
      SELECT $1,id,'2001-01-01' FROM plan WHERE clave='negocio'`,
      [cuenta.id],
    );
    await cliente.query(
      `INSERT INTO suscripcion (empresa_id,plan_id,inicio_en)
      SELECT $1,id,'2100-01-01' FROM plan WHERE clave='crece'`,
      [cuenta.id],
    );
    await cliente.query(
      `INSERT INTO suscripcion (empresa_id,plan_id,inicio_en,eliminado_en)
      SELECT $1,id,'2002-01-01',clock_timestamp() FROM plan WHERE clave='inicio'`,
      [cuenta.id],
    );
  });
  const cuerpo = await derechos(tokens.access_token);
  assert.equal(cuerpo.plan.clave, 'negocio');
  assert.ok(cuerpo.capacidades.includes('inventario'));
  assert.equal(cuerpo.limites.clientes.maximo, 2000);
});

test('el uso de clientes ignora una proyección cacheada incoherente y excluye borrados', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      "UPDATE uso_empresa SET valor=999 WHERE empresa_id=$1 AND limite_clave='clientes'",
      [cuenta.id],
    );
    await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,eliminado_en) VALUES($1,'persona','Cliente activo',NULL),($1,'persona','Cliente eliminado',clock_timestamp())",
      [cuenta.id],
    );
  });
  assert.equal((await derechos(tokens.access_token)).limites.clientes.usado, '1');
});

test('el uso real de productos conserva inactivos y funciona con una proyección incoherente o ausente', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await sembrarProductos(cuenta.id, 1);
    await sembrarProductos(cuenta.id, 1, false);
    await sembrarProductos(cuenta.id, 1, false, true);
    await cliente.query(
      "UPDATE uso_empresa SET valor=0.5 WHERE empresa_id=$1 AND limite_clave='productos'",
      [cuenta.id],
    );
  });
  assert.equal((await derechos(tokens.access_token)).limites.productos.usado, '2');
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      "UPDATE uso_empresa SET eliminado_en=clock_timestamp() WHERE empresa_id=$1 AND limite_clave='productos'",
      [cuenta.id],
    );
  });
  assert.equal((await derechos(tokens.access_token)).limites.productos.usado, '2');
});
