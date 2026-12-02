import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente, origen } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa, descargar } from './crm-fixture.mjs';
import { medirRafagaSync } from './medir-capacidad-sync.mjs';

for (const concurrentes of [1, 5, 10, 20, 40]) {
  test('sincronización de ' + concurrentes + ' dispositivos', async (t) => {
    /** @type {Array<{p: Awaited<ReturnType<typeof iniciar>>, c: string, cursor: string}>} */
    const negocios = [];
    for (let i = 0; i < Math.min(concurrentes, 3); i++) {
      const p = await iniciar();
      const c = await enEmpresa(p.cuenta.id, async () => {
        const resultado = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id,creado_en,actualizado_en) VALUES($1,'persona','Cliente de carga',$2,now()-interval '5 minutes',now()-interval '5 minutes') RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        );
        return resultado.rows[0].id;
      });
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO pago(empresa_id,cliente_id,folio_recibo,metodo_clave,fecha_pago,monto,clave_idempotencia,solicitud_hash,creado_por,registrado_por,creado_en,actualizado_en) SELECT $1,$2,'REC-'||n,'efectivo',CURRENT_DATE,10.01,uuidv7()::text,repeat('a',64),$3,$3,now()-interval '5 minutes',now()-interval '5 minutes' FROM generate_series(1,80) n",
          [p.cuenta.id, c, p.cuenta.membresia_id],
        ),
      );
      negocios.push({ p, c: await padre(p), cursor: (await descargar(p.token)).cursor });
    }
    const url = new URL(new URL(origen).origin);
    const sesiones = Array.from({ length: concurrentes }, (_, i) => {
      const negocio = negocios[i % negocios.length];
      assert.ok(negocio);
      return { token: negocio.p.token };
    });
    const inicial = await medirRafagaSync(url, sesiones, '1.0.0');
    t.diagnostic('Bootstrap ' + JSON.stringify(inicial));
    if (concurrentes <= 20) assert.equal(inicial.completas, concurrentes);
    else assert.equal(inicial.errores.HTTP_429, concurrentes - inicial.completas);

    /** @type {Array<{token: string, cursor: string}>} */
    const perfiles = [];
    for (const { p, c, cursor } of negocios) {
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE cliente SET nombre=$1 WHERE id=$2', ['Cliente actualizado', c]),
      );
      perfiles.push({ token: p.token, cursor });
    }
    const reconexion = Array.from({ length: concurrentes }, (_, i) => {
      const perfil = perfiles[i % perfiles.length];
      assert.ok(perfil);
      return perfil;
    });
    const incremental = await medirRafagaSync(url, reconexion, '1.0.0');
    t.diagnostic('Pull ' + JSON.stringify(incremental));
    assert.equal(incremental.completas, concurrentes);
  });
}
