import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, padre, enEmpresa, error, oportunidad, descargar } from './crm-fixture.mjs';
import {
  crearId,
  notaSchema,
  tareaSchema,
  oportunidadSchema,
  actividadSchema,
  pipelineEtapaSchema,
  plantillaMensajeSchema,
} from '../packages/shared/dist/index.js';
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function sembrar(p) {
  const c = await padre(p);
  const { fila: o } = await oportunidad(p, c);
  const nota = notaSchema.parse(
    await (
      await pedir('POST', `clientes/${c}/notas`, p.token, {
        contenido: 'Nota sintética',
        fijada: false,
      })
    ).json(),
  );
  const tarea = tareaSchema.parse(
    await (
      await pedir('POST', 'tareas', p.token, {
        cliente_id: c,
        titulo: 'Llamar',
        prioridad: 'media',
      })
    ).json(),
  );
  const actividad = actividadSchema.parse(
    await (
      await pedir('POST', `clientes/${c}/actividades`, p.token, {
        tipo: 'llamada',
        resumen: 'Contacto sintético',
      })
    ).json(),
  );
  return { c, o, nota, tarea, actividad };
}
test('lectura CRM: bootstrap paginado incluye seis entidades canónicas sin metadatos', async () => {
  const p = await iniciar();
  const ids = await sembrar(p);
  const d = await descargar(p.token, 'bootstrap', null, 2);
  const esquemas = {
    nota: notaSchema,
    tarea: tareaSchema,
    oportunidad: oportunidadSchema,
    actividad: actividadSchema,
    pipeline_etapa: pipelineEtapaSchema,
    plantilla_mensaje: plantillaMensajeSchema,
  };
  for (const [entidad, esquema] of Object.entries(esquemas)) {
    assert.ok(d.entidades.includes(entidad));
    const filas = d.cambios.filter((f) => f.entidad === entidad);
    assert.ok(filas.length);
    for (const f of filas) {
      assert.equal(f.accion, 'upsert');
      assert.ok(esquema.safeParse(f.datos).success);
      assert.ok(!JSON.stringify(f.datos).includes('versiones_campos'));
      assert.match(f.marca ?? '', /\.\d{6}Z$/);
    }
  }
  assert.ok(d.cambios.some((f) => f.id === ids.o.id));
});
test('lectura CRM: dos empresas y plan/rol solo descargan entidades permitidas', async () => {
  const a = await iniciar();
  const ids = await sembrar(a);
  const b = await iniciar();
  const db = await descargar(b.token);
  assert.ok(
    !db.cambios.some((f) => [ids.o.id, ids.nota.id, ids.tarea.id, ids.actividad.id].includes(f.id)),
  );
  const gratis = await iniciar('dueno', 'gratis');
  const g = await descargar(gratis.token);
  assert.ok(g.entidades.includes('nota') && g.entidades.includes('actividad'));
  for (const e of ['oportunidad', 'pipeline_etapa', 'tarea', 'plantilla_mensaje'])
    assert.ok(!g.entidades.includes(e));
});
for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`lectura CRM: proyección de ${rol}`, async () => {
    const p = await iniciar(rol, 'negocio');
    const d = await descargar(p.token);
    assert.equal(d.entidades.includes('nota'), rol === 'contador');
    assert.equal(d.entidades.includes('actividad'), rol === 'contador');
    for (const e of ['oportunidad', 'pipeline_etapa', 'tarea', 'plantilla_mensaje'])
      assert.ok(!d.entidades.includes(e));
  });
test('lectura CRM: bloquear al padre produce bajas también de actividad inmutable', async () => {
  const p = await iniciar();
  const ids = await sembrar(p);
  const anterior = await descargar(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [ids.c]),
  );
  const d = await descargar(p.token, 'pull', anterior.cursor);
  for (const id of [ids.o.id, ids.nota.id, ids.tarea.id, ids.actividad.id]) {
    const f = d.cambios.find((f) => f.id === id);
    assert.ok(f);
    assert.equal(f.accion, 'delete');
    assert.equal(f.datos, null);
  }
});
for (const entidad of /** @type {const} */ (['oportunidad', 'tarea']))
  test(`lectura CRM: reasignar ${entidad} invalida el cursor aun con clientes todos`, async () => {
    const p = await iniciar('vendedor');
    const ids = await sembrar(p);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
        p.cuenta.membresia_id,
      ]),
    );
    const d = await descargar(p.token);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        entidad === 'oportunidad'
          ? 'UPDATE oportunidad SET responsable_id=NULL WHERE id=$1'
          : 'UPDATE tarea SET asignada_a=NULL WHERE id=$1',
        [entidad === 'oportunidad' ? ids.o.id : ids.tarea.id],
      ),
    );
    await error(
      await pedir('GET', `sync/pull?cursor=${d.cursor}`, p.token),
      409,
      'ESTADO_INVALIDO',
    );
    const nueva = await descargar(p.token);
    assert.ok(
      !nueva.cambios.some((f) => f.id === (entidad === 'oportunidad' ? ids.o.id : ids.tarea.id)),
    );
  });
test('lectura CRM: presupuesto de clientes no deja hijos fuera del bootstrap', async () => {
  const p = await iniciar();
  const ids = await sembrar(p);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("UPDATE cliente SET actualizado_en=now()+interval '1 day' WHERE id=$1", [
      ids.c,
    ]);
    await cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'limite','clientes',0 FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    );
  });
  const d = await descargar(p.token);
  for (const id of [ids.o.id, ids.nota.id, ids.tarea.id, ids.actividad.id])
    assert.ok(!d.cambios.some((f) => f.id === id));
});
test('lectura CRM: mismo microsegundo pagina sin pérdida de notas', async () => {
  const p = await iniciar('dueno', 'gratis');
  const c = await padre(p);
  const ids = Array.from({ length: 12 }, () => crearId());
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO nota(id,empresa_id,cliente_id,autor_id,contenido,actualizado_en) SELECT unnest($1::uuid[]),$2,$3,$4,'Nota de prueba','2026-10-01T00:00:00.000001Z'",
      [ids, p.cuenta.id, c, p.cuenta.membresia_id],
    ),
  );
  const d = await descargar(p.token, 'bootstrap', null, 2);
  const notas = d.cambios.filter((f) => f.entidad === 'nota');
  assert.equal(notas.length, 12);
  assert.equal(new Set(notas.map((f) => f.id)).size, 12);
});
