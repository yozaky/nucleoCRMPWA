import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente, cuentaVerificada, empresaDelCorreo } from './auth-fixture.mjs';
import { enEmpresa } from './ui-catalogo-prueba.mjs';

async function preparar() {
  const datos = await cuentaVerificada();
  const empresa = await empresaDelCorreo(datos.correo);
  assert.ok(empresa);
  return enEmpresa(empresa.id, async () => {
    const c = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre) VALUES($1,'persona','Cliente de cotización') RETURNING id",
      [empresa.id],
    );
    const q = await cliente.query(
      "INSERT INTO cotizacion(empresa_id,folio,cliente_id,fecha_emision,creado_por) VALUES($1,'COT-000001',$2,'2026-10-20',$3) RETURNING id",
      [empresa.id, c.rows[0].id, empresa.membresia_id],
    );
    const p = await cliente.query(
      "INSERT INTO cotizacion_partida(empresa_id,cotizacion_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Producto sintético','Pieza',1,0.01,false,0,0.16,0.01,0,0.01) RETURNING id",
      [empresa.id, q.rows[0].id],
    );
    return {
      ...empresa,
      cliente_id: c.rows[0].id,
      cotizacion_id: q.rows[0].id,
      partida_id: p.rows[0].id,
    };
  });
}
test('cotizaciones y partidas: RLS forzado, permisos mínimos e índices por empresa', async () => {
  const tablas = ['cotizacion', 'cotizacion_partida'];
  const r = await cliente.query(
    "SELECT relname,relrowsecurity,relforcerowsecurity,has_table_privilege(current_user,oid,'DELETE') baja FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY($1::text[])",
    [tablas],
  );
  assert.equal(r.rowCount, 2);
  for (const t of r.rows) {
    assert.equal(t.relrowsecurity, true);
    assert.equal(t.relforcerowsecurity, true);
    assert.equal(t.baja, false);
  }
  const indices = await cliente.query(
    "SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1::text[])",
    [tablas],
  );
  for (const i of indices.rows) assert.match(i.indexdef, /\(empresa_id[,)]/);
});
test('sin contexto no hay datos y otra empresa no puede leer, editar ni insertar', async () => {
  const a = await preparar(),
    b = await preparar();
  for (const [tabla, id] of [
    ['cotizacion', a.cotizacion_id],
    ['cotizacion_partida', a.partida_id],
  ]) {
    assert.equal((await cliente.query(`SELECT id FROM ${tabla}`)).rowCount, 0);
    await enEmpresa(b.id, async () => {
      assert.equal((await cliente.query(`SELECT id FROM ${tabla} WHERE id=$1`, [id])).rowCount, 0);
      assert.equal(
        (await cliente.query(`UPDATE ${tabla} SET eliminado_en=now() WHERE id=$1`, [id])).rowCount,
        0,
      );
    });
  }
  await assert.rejects(
    enEmpresa(b.id, () =>
      cliente.query(
        "INSERT INTO cotizacion(empresa_id,folio,cliente_id,fecha_emision) VALUES($1,'AJENA',$2,'2026-10-20')",
        [a.id, a.cliente_id],
      ),
    ),
    { code: '42501' },
  );
  await assert.rejects(
    enEmpresa(a.id, () =>
      cliente.query('UPDATE cotizacion SET cliente_id=$2 WHERE id=$1', [
        a.cotizacion_id,
        b.cliente_id,
      ]),
    ),
    { code: '23503' },
  );
  await assert.rejects(
    enEmpresa(a.id, () =>
      cliente.query('UPDATE cotizacion SET vendedor_id=$2 WHERE id=$1', [
        a.cotizacion_id,
        b.membresia_id,
      ]),
    ),
    { code: '23503' },
  );
  await assert.rejects(
    enEmpresa(a.id, () =>
      cliente.query(
        "INSERT INTO cotizacion_partida(empresa_id,cotizacion_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,2,'Ajena','Pieza',1,1,false,0,0,1,0,1)",
        [a.id, b.cotizacion_id],
      ),
    ),
    { code: '23514' },
  );
});
test('rechaza importes negativos, NaN, tasas y cantidades inválidas y conserva descuento de 100%', async () => {
  const a = await preparar();
  for (const [campo, valor] of [
    ['cantidad', '0'],
    ['cantidad', 'NaN'],
    ['precio_unitario', '-0.01'],
    ['importe', 'NaN'],
    ['tasa_impuesto', '0.10'],
    ['descuento_pct', '100.0001'],
  ])
    await assert.rejects(
      enEmpresa(a.id, () =>
        cliente.query(`UPDATE cotizacion_partida SET ${campo}=$2 WHERE id=$1`, [
          a.partida_id,
          valor,
        ]),
      ),
      { code: '23514' },
    );
  await enEmpresa(a.id, () =>
    cliente.query('UPDATE cotizacion_partida SET descuento_pct=100 WHERE id=$1', [a.partida_id]),
  );
});
test('el envío impide cambiar datos y partidas; la versión ignora la enviada por el cliente', async () => {
  const a = await preparar();
  const r = await enEmpresa(a.id, () =>
    cliente.query(
      "UPDATE cotizacion SET estado='enviada',enviada_en=now(),version=900 WHERE id=$1 RETURNING version",
      [a.cotizacion_id],
    ),
  );
  assert.equal(r.rows[0].version, 2);
  await assert.rejects(
    enEmpresa(a.id, () =>
      cliente.query("UPDATE cotizacion SET condiciones='Cambio' WHERE id=$1", [a.cotizacion_id]),
    ),
    { code: '23514' },
  );
  await assert.rejects(
    enEmpresa(a.id, () =>
      cliente.query("UPDATE cotizacion_partida SET descripcion='Cambio' WHERE id=$1", [
        a.partida_id,
      ]),
    ),
    { code: '23514' },
  );
  await assert.rejects(
    enEmpresa(a.id, () => cliente.query('DELETE FROM cotizacion WHERE id=$1', [a.cotizacion_id])),
    { code: '42501' },
  );
});
test('permite impuestos globales y propios; rechaza impuesto privado ajeno y exento con tasa', async () => {
  const a = await preparar(),
    b = await preparar();
  const impuesto = await enEmpresa(b.id, () =>
    cliente.query(
      "INSERT INTO impuesto(empresa_id,clave,nombre,tipo,tasa) VALUES($1,'iva_16','Impuesto sintético','IVA',0.16) RETURNING id",
      [b.id],
    ),
  );
  await assert.rejects(
    enEmpresa(a.id, () =>
      cliente.query('UPDATE cotizacion_partida SET impuesto_id=$2 WHERE id=$1', [
        a.partida_id,
        impuesto.rows[0].id,
      ]),
    ),
    { code: '23503' },
  );
  const global = await cliente.query(
    "SELECT id FROM impuesto WHERE empresa_id IS NULL AND clave='iva_16' LIMIT 1",
  );
  await enEmpresa(a.id, () =>
    cliente.query('UPDATE cotizacion_partida SET impuesto_id=$2 WHERE id=$1', [
      a.partida_id,
      global.rows[0].id,
    ]),
  );
  await assert.rejects(
    enEmpresa(a.id, () =>
      cliente.query('UPDATE cotizacion_partida SET exento=true WHERE id=$1', [a.partida_id]),
    ),
    { code: '23514' },
  );
});
