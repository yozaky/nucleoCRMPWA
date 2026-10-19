import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crearId,
  contactoSchema,
  direccionSchema,
  etiquetaSchema,
  clienteEtiquetaSchema,
  syncBootstrapRespuestaSchema,
  syncPullRespuestaSchema,
} from '../packages/shared/dist/index.js';
import { cliente, iniciar, enEmpresa, pedir, error } from './etiquetas-fixture.mjs';

const entidades = /** @type {const} */ (['contacto', 'direccion', 'etiqueta', 'cliente_etiqueta']);
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {boolean} propio @param {number} contactos */
async function sembrar(p, propio = true, contactos = 1) {
  const ids = {
    cliente: crearId(),
    contacto: crearId(),
    direccion: crearId(),
    etiqueta: crearId(),
    cliente_etiqueta: crearId(),
  };
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO cliente(id,empresa_id,tipo,nombre,responsable_id,actualizado_en) VALUES($1,$2,'persona','Cliente sintético',$3,'2026-10-01T00:00:00Z')",
      [ids.cliente, p.cuenta.id, propio ? p.cuenta.membresia_id : null],
    );
    await cliente.query(
      "INSERT INTO contacto(id,empresa_id,cliente_id,nombre,actualizado_en) VALUES($1,$2,$3,'Contacto sintético','2026-10-01T00:00:00.000001Z')",
      [ids.contacto, p.cuenta.id, ids.cliente],
    );
    if (contactos > 1)
      await cliente.query(
        "INSERT INTO contacto(empresa_id,cliente_id,nombre,actualizado_en) SELECT $1,$2,'Contacto sintético '||n,'2026-10-01T00:00:00.000001Z' FROM generate_series(2,$3::int) n",
        [p.cuenta.id, ids.cliente, contactos],
      );
    await cliente.query(
      "INSERT INTO direccion(id,empresa_id,cliente_id,tipo,calle,num_exterior,cp,actualizado_en) VALUES($1,$2,$3,'entrega','Calle sintética','S/N','00123','2026-10-01T00:00:00.000002Z')",
      [ids.direccion, p.cuenta.id, ids.cliente],
    );
    await cliente.query(
      "INSERT INTO etiqueta(id,empresa_id,nombre,actualizado_en) VALUES($1,$2,$3,'2026-10-01T00:00:00Z')",
      [ids.etiqueta, p.cuenta.id, `Etiqueta sintética ${ids.etiqueta}`],
    );
    await cliente.query(
      "INSERT INTO cliente_etiqueta(id,empresa_id,cliente_id,etiqueta_id,actualizado_en) VALUES($1,$2,$3,$4,'2026-10-01T00:00:00.000003Z')",
      [ids.cliente_etiqueta, p.cuenta.id, ids.cliente, ids.etiqueta],
    );
  });
  return ids;
}
/** @param {string} token @param {'bootstrap'|'pull'} tipo @param {string|null} cursor @param {number} limit */
async function descargar(token, tipo = 'bootstrap', cursor = null, limit = 50) {
  /** @type {import('../packages/shared/dist/index.js').CambioSync[]} */
  const cambios = [];
  /** @type {string[]} */
  let anunciadas = [];
  const vistos = new Set();
  for (let n = 0; n < 150; n++) {
    const r = await pedir(
      'GET',
      `sync/${tipo}?${new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) })}`,
      token,
    );
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const inicial =
      tipo === 'bootstrap' ? syncBootstrapRespuestaSchema.parse(await r.json()) : null;
    const pagina = inicial ?? syncPullRespuestaSchema.parse(await r.json());
    assert.ok(pagina.cambios.length <= limit);
    cambios.push(...pagina.cambios);
    if (inicial) anunciadas = inicial.entidades;
    if (pagina.siguiente_cursor === null) {
      assert.ok(pagina.cursor);
      return { cambios, cursor: pagina.cursor, entidades: anunciadas };
    }
    assert.equal(vistos.has(pagina.siguiente_cursor), false);
    vistos.add(pagina.siguiente_cursor);
    cursor = pagina.siguiente_cursor;
  }
  throw new Error('La descarga no terminó en el máximo de páginas de la prueba.');
}
/** @param {Awaited<ReturnType<typeof descargar>>} descarga @param {string} id */
function buscar(descarga, id) {
  const fila = descarga.cambios.find((c) => c.id === id);
  assert.ok(fila, 'Falta un cambio esperado.');
  return fila;
}

test('bootstrap anuncia relaciones y devuelve solo proyecciones públicas con marcas en microsegundos', async () => {
  const p = await iniciar();
  const ids = await sembrar(p);
  const descarga = await descargar(p.token, 'bootstrap', null, 2);
  const esquemas = {
    contacto: contactoSchema,
    direccion: direccionSchema,
    etiqueta: etiquetaSchema,
    cliente_etiqueta: clienteEtiquetaSchema,
  };
  for (const entidad of entidades) {
    assert.ok(descarga.entidades.includes(entidad));
    const cambio = buscar(descarga, ids[entidad]);
    assert.equal(cambio.accion, 'upsert');
    assert.equal(cambio.version, 1);
    const datos = esquemas[entidad].parse(cambio.datos);
    assert.equal(datos.empresa_id, p.cuenta.id);
    assert.match(cambio.marca ?? '', /^2026-10-01T00:00:00\.\d{6}Z$/);
    assert.equal('versiones_campos' in datos, false);
    assert.equal('retirada' in datos, false);
    assert.equal('orden' in datos, false);
  }
  const direccion = direccionSchema.parse(buscar(descarga, ids.direccion).datos);
  assert.equal(direccion.cp, '00123');
  assert.equal(direccion.num_exterior, 'S/N');
});

test('página de contactos con igual microsegundo desempata por UUID sin perder ni repetir registros', async () => {
  const p = await iniciar();
  await sembrar(p, true, 105);
  const descarga = await descargar(p.token, 'bootstrap', null, 17);
  const contactos = descarga.cambios.filter((c) => c.entidad === 'contacto');
  assert.equal(contactos.length, 105);
  assert.equal(new Set(contactos.map((c) => c.id)).size, 105);
  assert.deepEqual(
    contactos.map((c) => c.id),
    contactos.map((c) => c.id).sort(),
  );
  assert.ok(contactos.every((c) => c.marca === '2026-10-01T00:00:00.000001Z'));
});

test('RLS no descarga relaciones ni catálogo de otra empresa', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const propias = await sembrar(a);
  const ajenas = await sembrar(b);
  for (const tipo of /** @type {const} */ (['bootstrap', 'pull'])) {
    const descarga = await descargar(a.token, tipo);
    for (const entidad of entidades) {
      assert.ok(buscar(descarga, propias[entidad]));
      assert.equal(
        descarga.cambios.some((c) => c.id === ajenas[entidad]),
        false,
      );
    }
  }
});

for (const rol of /** @type {const} */ (['vendedor', 'contador', 'caja_almacen']))
  test(`${rol} recibe únicamente las relaciones que permiten su rol y alcance`, async () => {
    const p = await iniciar(rol);
    const propias = await sembrar(p);
    const otras = await sembrar(p, false);
    const descarga = await descargar(p.token);
    if (rol === 'caja_almacen') {
      assert.ok(entidades.every((e) => !descarga.entidades.includes(e)));
      assert.ok(descarga.cambios.every((c) => !entidades.some((e) => e === c.entidad)));
      const padre = buscar(descarga, propias.cliente);
      assert.deepEqual(Object.keys(padre.datos ?? {}).sort(), [
        'id',
        'nombre',
        'saldo_cache',
        'telefono',
      ]);
    } else {
      for (const entidad of entidades) {
        assert.ok(buscar(descarga, propias[entidad]));
        assert.equal(
          descarga.cambios.some((c) => c.id === otras[entidad]),
          rol === 'contador' || entidad === 'etiqueta',
        );
      }
    }
  });

test('cambiar responsable invalida el cursor propio y la nueva descarga retira todos los hijos ajenos', async () => {
  const p = await iniciar('vendedor');
  const ids = await sembrar(p);
  const primera = await descargar(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=NULL WHERE id=$1', [ids.cliente]),
  );
  await error(
    await pedir('GET', `sync/pull?cursor=${encodeURIComponent(primera.cursor)}`, p.token),
    409,
    'ESTADO_INVALIDO',
  );
  const otra = await descargar(p.token);
  for (const entidad of ['contacto', 'direccion', 'cliente_etiqueta'])
    assert.equal(
      otra.cambios.some(
        (c) => c.id === ids[/** @type {'contacto'|'direccion'|'cliente_etiqueta'} */ (entidad)],
      ),
      false,
    );
  // El catálogo compartido sí permanece consultable.
  assert.ok(buscar(otra, ids.etiqueta));
});

for (const campo of ['eliminado_en', 'bloqueado_en', 'anonimizado_en'])
  test(`${campo} del cliente produce bajas heredadas sin datos y sin cambiar versión del hijo`, async () => {
    const p = await iniciar();
    const ids = await sembrar(p);
    const inicial = await descargar(p.token);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${campo}=now() WHERE id=$1`, [ids.cliente]),
    );
    const baja = await descargar(p.token, 'pull', inicial.cursor);
    for (const entidad of /** @type {const} */ (['contacto', 'direccion', 'cliente_etiqueta'])) {
      const fila = buscar(baja, ids[entidad]);
      assert.equal(fila.accion, 'delete');
      assert.equal(fila.datos, null);
      assert.equal(fila.version, 1);
      assert.ok((fila.marca ?? '') > (buscar(inicial, ids[entidad]).marca ?? ''));
    }
    const limpia = await descargar(p.token);
    assert.equal(
      limpia.cambios.some(
        (c) => c.id === ids.contacto || c.id === ids.direccion || c.id === ids.cliente_etiqueta,
      ),
      false,
    );
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${campo}=NULL WHERE id=$1`, [ids.cliente]),
    );
    const vuelta = await descargar(p.token, 'pull', baja.cursor);
    for (const entidad of /** @type {const} */ (['contacto', 'direccion', 'cliente_etiqueta'])) {
      const fila = buscar(vuelta, ids[entidad]);
      assert.equal(fila.accion, 'upsert');
      assert.equal(fila.version, 1);
      assert.ok((fila.marca ?? '') > (buscar(baja, ids[entidad]).marca ?? ''));
    }
  });

test('retirar una etiqueta oculta sus asociaciones antiguas y restablecerla vuelve a publicarlas', async () => {
  const p = await iniciar();
  const ids = await sembrar(p);
  const inicial = await descargar(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE etiqueta SET eliminado_en=now() WHERE id=$1', [ids.etiqueta]),
  );
  const baja = await descargar(p.token, 'pull', inicial.cursor);
  for (const id of [ids.etiqueta, ids.cliente_etiqueta]) {
    assert.equal(buscar(baja, id).accion, 'delete');
    assert.equal(buscar(baja, id).datos, null);
  }
  assert.equal(buscar(baja, ids.cliente_etiqueta).version, 1);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE etiqueta SET eliminado_en=NULL WHERE id=$1', [ids.etiqueta]),
  );
  const vuelta = await descargar(p.token, 'pull', baja.cursor);
  assert.equal(buscar(vuelta, ids.cliente_etiqueta).accion, 'upsert');
  assert.equal(buscar(vuelta, ids.cliente_etiqueta).version, 1);
  assert.ok(
    (buscar(vuelta, ids.cliente_etiqueta).marca ?? '') >
      (buscar(baja, ids.cliente_etiqueta).marca ?? ''),
  );
});

test('bajas propias siguen llegando como delete y no se restauran al restablecer el padre', async () => {
  const p = await iniciar();
  const ids = await sembrar(p);
  const inicial = await descargar(p.token);
  await enEmpresa(p.cuenta.id, async () => {
    for (const tabla of entidades)
      await cliente.query(`UPDATE ${tabla} SET eliminado_en=now() WHERE id=$1`, [ids[tabla]]);
    await cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [ids.cliente]);
  });
  const baja = await descargar(p.token, 'pull', inicial.cursor);
  for (const entidad of entidades) {
    assert.equal(buscar(baja, ids[entidad]).accion, 'delete');
    assert.equal(buscar(baja, ids[entidad]).version, 2);
    assert.equal(buscar(baja, ids[entidad]).datos, null);
  }
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=NULL WHERE id=$1', [ids.cliente]),
  );
  const vuelta = await descargar(p.token, 'pull', baja.cursor);
  for (const entidad of entidades) assert.equal(buscar(vuelta, ids[entidad]).accion, 'delete');
});

for (const maximo of [0, 1, null])
  test(`bootstrap respeta cupo ${maximo ?? 'ilimitado'} de padres sin descargar hijos huérfanos y pull conserva todos`, async () => {
    const p = await iniciar();
    await sembrar(p);
    await sembrar(p);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'limite','clientes',$2 FROM suscripcion WHERE empresa_id=$1",
        [p.cuenta.id, maximo],
      ),
    );
    const inicial = await descargar(p.token, 'bootstrap', null, 2);
    const padres = inicial.cambios.filter((c) => c.entidad === 'cliente').map((c) => c.id);
    assert.equal(padres.length, maximo ?? 2);
    const hijos = inicial.cambios.filter((c) =>
      ['contacto', 'direccion', 'cliente_etiqueta'].includes(c.entidad),
    );
    assert.equal(hijos.length, padres.length * 3);
    for (const hijo of hijos) assert.ok(padres.includes(String(hijo.datos?.cliente_id)));
    const pull = await descargar(p.token, 'pull');
    assert.equal(
      pull.cambios.filter((c) => ['contacto', 'direccion', 'cliente_etiqueta'].includes(c.entidad))
        .length,
      6,
    );
  });

for (const restriccion of ['crm', 'vencida', 'cancelada'])
  test(`la descarga aplica el estado ${restriccion} de suscripción y capacidades`, async () => {
    const p = await iniciar();
    await sembrar(p);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        restriccion === 'crm'
          ? "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1"
          : 'UPDATE suscripcion SET estado=$2 WHERE empresa_id=$1',
        restriccion === 'crm' ? [p.cuenta.id] : [p.cuenta.id, restriccion],
      ),
    );
    if (restriccion === 'cancelada')
      await error(await pedir('GET', 'sync/bootstrap', p.token), 403, 'SIN_PERMISO');
    else {
      const descarga = await descargar(p.token);
      for (const entidad of entidades)
        assert.equal(descarga.entidades.includes(entidad), restriccion === 'vencida');
    }
  });
