import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente, cuentaVerificada, empresaDelCorreo } from './auth-fixture.mjs';
import { crearId } from '../packages/shared/dist/index.js';

/** @template T @param {string} empresa @param {() => Promise<T>} accion */
async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const resultado = await accion();
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

async function preparar() {
  const datos = await cuentaVerificada();
  const empresa = await empresaDelCorreo(datos.correo);
  assert.ok(empresa);
  return enEmpresa(empresa.id, async () => {
    const padre = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre) VALUES($1,'persona','Cliente sintético CRM') RETURNING id",
      [empresa.id],
    );
    const etapa = await cliente.query('SELECT id FROM pipeline_etapa WHERE empresa_id=$1 LIMIT 1', [
      empresa.id,
    ]);
    assert.ok(etapa.rows[0]);
    /** @type {Record<string,string>} */
    const ids = { oportunidad: crearId(), tarea: crearId(), nota: crearId(), actividad: crearId() };
    const parametros = [empresa.id, padre.rows[0].id, empresa.membresia_id];
    await cliente.query(
      `INSERT INTO oportunidad(empresa_id,cliente_id,responsable_id,id,etapa_id,titulo,monto_estimado)
      VALUES($1,$2,$3,$4,$5,'Venta sintética',0.01)`,
      [...parametros, ids.oportunidad, etapa.rows[0].id],
    );
    await cliente.query(
      `INSERT INTO tarea(empresa_id,cliente_id,asignada_a,id,oportunidad_id,titulo)
      VALUES($1,$2,$3,$4,$5,'Llamar al cliente')`,
      [...parametros, ids.tarea, ids.oportunidad],
    );
    await cliente.query(
      `INSERT INTO nota(empresa_id,cliente_id,autor_id,id,oportunidad_id,contenido)
      VALUES($1,$2,$3,$4,$5,'Nota sintética')`,
      [...parametros, ids.nota, ids.oportunidad],
    );
    await cliente.query(
      `INSERT INTO actividad(empresa_id,cliente_id,autor_id,id,tipo,resumen,ocurrio_en)
      VALUES($1,$2,$3,$4,'llamada','Llamada sintética',now())`,
      [...parametros, ids.actividad],
    );
    return { ...empresa, cliente_id: padre.rows[0].id, etapa_id: etapa.rows[0].id, ids };
  });
}

test('CRM: cuatro tablas con RLS forzado, privilegios mínimos e índices por empresa', async () => {
  const tablas = ['nota', 'tarea', 'actividad', 'oportunidad'];
  const resultado = await cliente.query(
    `SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity,
    has_table_privilege(current_user,c.oid,'SELECT') AS lectura,
    has_table_privilege(current_user,c.oid,'INSERT') AS alta,
    has_table_privilege(current_user,c.oid,'UPDATE') AS edicion,
    has_table_privilege(current_user,c.oid,'DELETE') AS baja
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[])`,
    [tablas],
  );
  assert.equal(resultado.rowCount, 4);
  for (const fila of resultado.rows) {
    assert.equal(fila.relrowsecurity, true);
    assert.equal(fila.relforcerowsecurity, true);
    assert.equal(fila.lectura, true);
    assert.equal(fila.alta, true);
    assert.equal(fila.edicion, fila.relname !== 'actividad');
    assert.equal(fila.baja, false);
  }
  const indices = await cliente.query(
    `SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1::text[])`,
    [tablas],
  );
  for (const indice of indices.rows) assert.match(indice.indexdef, /\(empresa_id[,)]/);
});

test('CRM: sin contexto no hay filas y una empresa no puede leer ni escribir las de otra', async () => {
  const a = await preparar();
  const b = await preparar();
  for (const tabla of ['nota', 'tarea', 'actividad', 'oportunidad']) {
    assert.equal((await cliente.query(`SELECT id FROM ${tabla}`)).rowCount, 0);
    await enEmpresa(b.id, async () => {
      assert.equal(
        (await cliente.query(`SELECT id FROM ${tabla} WHERE id=$1`, [a.ids[tabla]])).rowCount,
        0,
      );
    });
  }
  await assert.rejects(
    enEmpresa(b.id, () =>
      cliente.query(
        `INSERT INTO nota(empresa_id,cliente_id,autor_id,contenido)
    VALUES($1,$2,$3,'No debe guardarse')`,
        [a.id, a.cliente_id, a.membresia_id],
      ),
    ),
    { code: '42501' },
  );
});

test('CRM: claves compuestas rechazan clientes, actores, etapas y oportunidades ajenos', async () => {
  const a = await preparar();
  const b = await preparar();
  /** @type {[string,unknown[]][]} */
  const consultas = [
    [
      "INSERT INTO nota(empresa_id,cliente_id,autor_id,contenido) VALUES($1,$2,$3,'Prueba')",
      [a.id, b.cliente_id, a.membresia_id],
    ],
    [
      "INSERT INTO nota(empresa_id,cliente_id,autor_id,contenido) VALUES($1,$2,$3,'Prueba')",
      [a.id, a.cliente_id, b.membresia_id],
    ],
    [
      "INSERT INTO oportunidad(empresa_id,cliente_id,etapa_id,titulo) VALUES($1,$2,$3,'Prueba')",
      [a.id, a.cliente_id, b.etapa_id],
    ],
    [
      "INSERT INTO tarea(empresa_id,oportunidad_id,titulo) VALUES($1,$2,'Prueba')",
      [a.id, b.ids.oportunidad],
    ],
    [
      "INSERT INTO actividad(empresa_id,cliente_id,autor_id,tipo,resumen,ocurrio_en) VALUES($1,$2,$3,'visita','Prueba',now())",
      [a.id, a.cliente_id, b.membresia_id],
    ],
  ];
  for (const [sql, parametros] of consultas)
    await assert.rejects(
      enEmpresa(a.id, () => cliente.query(sql, parametros)),
      { code: '23503' },
    );
});

test('CRM: notas versionadas, metadatos por campo y dinero exacto sin modificar catálogos sembrados', async () => {
  const a = await preparar();
  await enEmpresa(a.id, async () => {
    const original = (await cliente.query('SELECT * FROM nota WHERE id=$1', [a.ids.nota])).rows[0];
    assert.equal(original.version, 1);
    assert.equal(original.versiones_campos.contenido, 1);
    const editada = (
      await cliente.query(
        "UPDATE nota SET contenido='Segunda nota',fijada=true WHERE id=$1 RETURNING *",
        [a.ids.nota],
      )
    ).rows[0];
    assert.equal(editada.version, 2);
    assert.equal(editada.versiones_campos.contenido, 2);
    assert.equal(editada.versiones_campos.fijada, 2);
    assert.equal(editada.versiones_campos.cliente_id, 1);
    assert.ok(editada.actualizado_en >= original.actualizado_en);
    assert.equal(
      (
        await cliente.query('SELECT monto_estimado FROM oportunidad WHERE id=$1', [
          a.ids.oportunidad,
        ])
      ).rows[0].monto_estimado,
      '0.01',
    );
    assert.equal((await cliente.query('SELECT id FROM pipeline_etapa')).rowCount, 5);
    assert.equal((await cliente.query('SELECT id FROM plantilla_mensaje')).rowCount, 3);
  });
  for (const tabla of ['nota', 'tarea', 'oportunidad']) {
    const actualizada = await enEmpresa(a.id, () =>
      cliente.query(
        `UPDATE ${tabla} SET eliminado_en=now() WHERE id=$1 RETURNING version,eliminado_en`,
        [a.ids[tabla]],
      ),
    );
    assert.ok(actualizada.rows[0].eliminado_en);
    assert.ok(actualizada.rows[0].version >= 2);
  }
});

test('CRM: restricciones de datos y actividades de solo agregado', async () => {
  const a = await preparar();
  /** @type {[string,unknown[]][]} */
  const invalidas = [
    [
      "INSERT INTO nota(empresa_id,cliente_id,autor_id,contenido) VALUES($1,$2,$3,'   ')",
      [a.id, a.cliente_id, a.membresia_id],
    ],
    ["INSERT INTO tarea(empresa_id,titulo,estado) VALUES($1,'Prueba','inventado')", [a.id]],
    ["INSERT INTO tarea(empresa_id,titulo,prioridad) VALUES($1,'Prueba','urgente')", [a.id]],
    [
      "INSERT INTO oportunidad(empresa_id,cliente_id,etapa_id,titulo,monto_estimado) VALUES($1,$2,$3,'Prueba',-0.01)",
      [a.id, a.cliente_id, a.etapa_id],
    ],
    [
      "INSERT INTO actividad(empresa_id,cliente_id,tipo,resumen,ocurrio_en) VALUES($1,$2,'inventada','Prueba',now())",
      [a.id, a.cliente_id],
    ],
  ];
  for (const [sql, parametros] of invalidas)
    await assert.rejects(
      enEmpresa(a.id, () => cliente.query(sql, parametros)),
      { code: '23514' },
    );
  await assert.rejects(
    enEmpresa(a.id, () =>
      cliente.query("UPDATE actividad SET resumen='Cambio' WHERE id=$1", [a.ids.actividad]),
    ),
    { code: '42501' },
  );
  await assert.rejects(
    enEmpresa(a.id, () => cliente.query('DELETE FROM actividad WHERE id=$1', [a.ids.actividad])),
    { code: '42501' },
  );
});
