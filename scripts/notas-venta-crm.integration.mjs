import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId, lineaTiempoRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa, pedir, descargar } from './crm-fixture.mjs';

test('la actividad automática de nota de venta respeta vendedor y cliente en REST, bootstrap y retiros', async () => {
  const p = await iniciar('vendedor'),
    c = await padre(p),
    otro = await padre(p);
  const propia = crearId(),
    ajena = crearId(),
    cruzada = crearId();
  await enEmpresa(p.cuenta.id, async () => {
    for (const [id, vendedor, clienteId] of [
      [propia, p.cuenta.membresia_id, c],
      [ajena, null, c],
      [cruzada, p.cuenta.membresia_id, otro],
    ]) {
      await cliente.query(
        "INSERT INTO nota_venta(id,empresa_id,cliente_id,folio,fecha_emision,vendedor_id) VALUES($1,$2,$3,$4,'2026-10-23',$5)",
        [id, p.cuenta.id, clienteId, 'NV-' + id, vendedor],
      );
      await cliente.query(
        "INSERT INTO nota_venta_partida(empresa_id,nota_venta_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Servicio sintético','servicio',1,0,false,0,0.16,0,0,0)",
        [p.cuenta.id, id],
      );
      await cliente.query(
        "INSERT INTO actividad(empresa_id,cliente_id,tipo,resumen,ref_tipo,ref_id,autor_id,ocurrio_en) VALUES($1,$2,'documento','Cambio automático sintético','nota_venta',$3,NULL,now())",
        [p.cuenta.id, c, id],
      );
    }
  });
  const rest = await pedir('GET', `clientes/${c}/linea-de-tiempo`, p.token);
  assert.equal(rest.status, 200);
  const actividades = lineaTiempoRespuestaSchema.parse(await rest.json()).datos;
  assert.deepEqual(
    actividades.map((a) => a.ref_id),
    [propia],
  );
  const inicial = await descargar(p.token);
  assert.deepEqual(
    inicial.cambios.filter((a) => a.entidad === 'actividad').map((a) => a.datos?.['ref_id']),
    [propia],
  );
  const evento = inicial.cambios.find((a) => a.entidad === 'actividad');
  assert.ok(evento);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE nota_venta SET eliminado_en=now() WHERE id=$1', [propia]),
  );
  const retiro = await descargar(p.token, 'pull', inicial.cursor);
  assert.ok(
    retiro.cambios.some(
      (a) =>
        a.entidad === 'actividad' &&
        a.id === evento.id &&
        a.accion === 'delete' &&
        a.datos === null,
    ),
    JSON.stringify(retiro.cambios.filter((a) => a.entidad === 'actividad')),
  );
  const posterior = await pedir('GET', `clientes/${c}/linea-de-tiempo`, p.token);
  assert.equal(posterior.status, 200);
  assert.equal(lineaTiempoRespuestaSchema.parse(await posterior.json()).datos.length, 0);
});
