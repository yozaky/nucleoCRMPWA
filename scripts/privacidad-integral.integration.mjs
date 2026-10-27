import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import {
  fechaCalendarioEmpresa,
  accesoDatosRespuestaSchema,
} from '../packages/shared/dist/index.js';
import { app, cliente, ConfigService } from './auth-fixture.mjs';
import { pedir, enEmpresa } from './crm-fixture.mjs';
import { preparar, generar } from './recordatorios-fixture.mjs';
import { crearArco, entradaArco, rutaArco } from './arco-fixture.mjs';
import { pagar, entrada } from './pagos-fixture.mjs';
const req = createRequire(import.meta.url);
test('el worker real consume la conservación durable y cierra sin HTTP', async () => {
  const { p, c } = await preparar();
  const ruta = `clientes/${c}/privacidad`;
  const d = await (await pedir('GET', ruta, p.token)).json();
  await pedir('POST', ruta + '/bloquear', p.token, { version: d.cliente.version });
  const f = await (await pedir('GET', ruta + '/conservacion', p.token)).json();
  assert.equal(
    (
      await pedir('PUT', ruta + '/conservacion', p.token, {
        cliente_version: f.cliente.version,
        version: null,
        fecha: fechaCalendarioEmpresa(new Date(), f.zona_horaria),
        motivo: 'Conservación sintética revisada para el consumidor real',
        revision_confirmada: true,
      })
    ).status,
    200,
  );
  const { Test } = req('../apps/api/node_modules/@nestjs/testing'),
    { WorkerModule } = req('../apps/api/dist/app.module.js');
  const worker = await Test.createTestingModule({ imports: [WorkerModule] })
    .overrideProvider(ConfigService)
    .useValue(app.get(ConfigService))
    .compile();
  try {
    await worker.init();
    assert.equal('getHttpServer' in worker, false);
    let completado = false;
    for (let intento = 0; intento < 160; intento++) {
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "SELECT c.anonimizado_en,(SELECT state FROM nucleo_jobs.job WHERE name='privacidad_anonimizar' AND data->>'cliente_id'=$1::text LIMIT 1) estado FROM cliente c WHERE id=$1::uuid",
          [c],
        ),
      );
      if (r.rows[0].anonimizado_en && r.rows[0].estado === 'completed') {
        completado = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(completado, true, 'El trabajo debe confirmar el retiro programado.');
  } finally {
    await worker.close();
  }
});
test('ARCO completo: acceso, resolución separada, oposición, bloqueo y retiro con dinero conservado', async () => {
  const { p, c, notas } = await preparar(),
    n = notas[0];
  assert.ok(n);
  const f = await crearArco(p, c);
  let r = await pedir('PATCH', rutaArco + '/' + f.entrada.id, p.token, {
    version: 1,
    accion: 'verificar_identidad',
    confirmada: true,
    motivo: 'Identidad sintética verificada presencialmente',
  });
  assert.equal(r.status, 200);
  const exportar = () =>
    pedir('POST', `clientes/${c}/exportar-datos`, p.token, { solicitud_id: f.entrada.id });
  const inicial = accesoDatosRespuestaSchema.parse(await (await exportar()).json());
  assert.equal(inicial.documentos[0]?.total, '100.01');
  const pdf = await pedir('POST', `clientes/${c}/exportar-datos/pdf`, p.token, {
    solicitud_id: f.entrada.id,
  });
  assert.equal(pdf.status, 200);
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    '%PDF-',
  );
  r = await pedir('PATCH', rutaArco + '/' + f.entrada.id, p.token, {
    version: 2,
    accion: 'atender',
    resolucion: 'Copia sintética revisada y entregada por el medio acordado',
  });
  assert.equal(r.status, 200);
  const cancelacion = await entradaArco(p, c, 'cancelacion');
  assert.equal((await pedir('POST', rutaArco, p.token, cancelacion)).status, 201);
  await pedir('PATCH', rutaArco + '/' + cancelacion.id, p.token, {
    version: 1,
    accion: 'verificar_identidad',
    confirmada: true,
    motivo: 'Verificación sintética para cancelación',
  });
  assert.equal(
    (
      await pedir('PATCH', rutaArco + '/' + cancelacion.id, p.token, {
        version: 2,
        accion: 'atender',
        resolucion: 'Bloqueo y conservación revisados, ejecución por confirmar',
      })
    ).status,
    200,
  );
  let d = await (await pedir('GET', `clientes/${c}/privacidad`, p.token)).json();
  assert.equal(d.cliente.bloqueado_en, null);
  assert.equal(
    (
      await pedir('POST', `clientes/${c}/privacidad/oposicion`, p.token, {
        version: d.cliente.version,
      })
    ).status,
    200,
  );
  assert.equal((await generar(p)).creadas, 0);
  assert.equal(
    (
      await pagar(
        p,
        entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] }),
      )
    ).status,
    201,
  );
  d = await (await pedir('GET', `clientes/${c}/privacidad`, p.token)).json();
  assert.equal(
    (
      await pedir('POST', `clientes/${c}/privacidad/bloquear`, p.token, {
        version: d.cliente.version,
      })
    ).status,
    200,
  );
  assert.equal((await pedir('GET', `clientes/${c}`, p.token)).status, 404);
  assert.equal((await exportar()).status, 200);
  const ruta = `clientes/${c}/privacidad/conservacion`,
    v = await (await pedir('GET', ruta, p.token)).json();
  assert.equal(
    (
      await pedir('PUT', ruta, p.token, {
        cliente_version: v.cliente.version,
        version: null,
        fecha: fechaCalendarioEmpresa(new Date(), v.zona_horaria),
        motivo: 'Caso sintético revisado: documentos y copias separados',
        revision_confirmada: true,
      })
    ).status,
    200,
  );
  const { PrismaService } = req('../apps/api/dist/common/prisma.js'),
    { AnonimizarClienteService } = req('../apps/api/dist/privacidad/anonimizar-cliente.service.js');
  assert.equal(
    await new AnonimizarClienteService(app.get(PrismaService)).procesar({
      empresa_id: p.cuenta.id,
      cliente_id: c,
    }),
    true,
  );
  const final = accesoDatosRespuestaSchema.parse(await (await exportar()).json());
  assert.equal(final.cliente.nombre, 'Cliente anonimizado');
  assert.equal(final.cliente.correo, null);
  assert.equal(final.documentos[0]?.saldo, '60.00');
  assert.equal(final.pagos[0]?.monto, '40.01');
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal(
      (
        await cliente.query(
          'SELECT count(*)::int cantidad FROM nota_venta_partida WHERE nota_venta_id=$1',
          [n.id],
        )
      ).rows[0].cantidad,
      1,
    );
    assert.equal(
      (await cliente.query('SELECT estado FROM conservacion_cliente WHERE cliente_id=$1', [c]))
        .rows[0].estado,
      'ejecutada',
    );
  });
});
test('fallar al publicar el trabajo revierte programación y evidencia', async () => {
  const { p, c } = await preparar();
  let d = await (await pedir('GET', `clientes/${c}/privacidad`, p.token)).json();
  await pedir('POST', `clientes/${c}/privacidad/bloquear`, p.token, { version: d.cliente.version });
  const ruta = `clientes/${c}/privacidad/conservacion`;
  d = await (await pedir('GET', ruta, p.token)).json();
  const { ColaJobsService } = req('../apps/api/dist/jobs/cola-jobs.service.js'),
    colas = app.get(ColaJobsService),
    original = colas.obtener;
  colas.obtener = () => Promise.reject(Error('Fallo sintético de cola'));
  try {
    assert.equal(
      (
        await pedir('PUT', ruta, p.token, {
          cliente_version: d.cliente.version,
          version: null,
          fecha: '2090-01-01',
          motivo: 'Conservación sintética revisada sin publicar',
          revision_confirmada: true,
        })
      ).status,
      500,
    );
  } finally {
    colas.obtener = original;
  }
  const f = await (await pedir('GET', ruta, p.token)).json();
  assert.equal(f.programacion, null);
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal(
      (
        await cliente.query(
          "SELECT id FROM bitacora_auditoria WHERE entidad_tipo='cliente_conservacion' AND accion='actualizar'",
        )
      ).rowCount,
      0,
    ),
  );
});
