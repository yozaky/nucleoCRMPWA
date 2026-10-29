import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

const tablas = [
  'acceso_aviso_publico',
  'aviso_negocio',
  'conservacion_cliente',
  'entrega_aviso',
  'evento_arco',
  'exportacion',
  'incidente_seguridad',
  'notificacion_entrega',
  'solicitud_arco',
  'config_cobranza',
  'recordatorio_cobro',
  'notificacion',
  'pago',
  'pago_aplicacion',
  'cotizacion',
  'nota_venta_partida',
  'nota_venta',
  'pedido_partida',
  'pedido',
  'cotizacion_partida',
  'nota',
  'tarea',
  'oportunidad',
  'actividad',
  'importacion',
  'importacion_error',
  'usuario',
  'empresa',
  'rol',
  'permiso',
  'rol_permiso',
  'membresia',
  'invitacion',
  'sesion',
  'dispositivo',
  'push_suscripcion',
  'mfa_metodo',
  'plan',
  'capacidad',
  'plan_capacidad',
  'plan_limite',
  'suscripcion',
  'suscripcion_ajuste',
  'cobro_suscripcion',
  'uso_empresa',
  'archivo',
  'unidad_medida',
  'impuesto',
  'metodo_pago',
  'auth_token',
  'acceso_membresia',
  'acceso_invitacion',
  'almacen',
  'serie_folio',
  'pipeline_etapa',
  'plantilla_mensaje',
  'aviso_privacidad_version',
  'consentimiento',
  'bitacora_auditoria',
  'cliente',
  'operacion_sync',
  'categoria_producto',
  'producto',
  'existencia',
  'movimiento_inventario',
  'contacto',
  'direccion',
  'etiqueta',
  'cliente_etiqueta',
];
const negocios = [
  'cotizacion',
  'nota_venta_partida',
  'nota_venta',
  'pedido_partida',
  'pedido',
  'cotizacion_partida',
  'nota',
  'tarea',
  'oportunidad',
  'importacion',
  'importacion_error',
  'exportacion',
  'contacto',
  'direccion',
  'etiqueta',
  'cliente_etiqueta',
  'categoria_producto',
  'producto',
  'existencia',
  'cliente',
  'almacen',
  'serie_folio',
  'pipeline_etapa',
  'plantilla_mensaje',
  'consentimiento',
  'membresia',
  'invitacion',
  'suscripcion',
  'suscripcion_ajuste',
  'cobro_suscripcion',
  'uso_empresa',
  'archivo',
];
const privacidadVersionada = [
  'aviso_negocio',
  'conservacion_cliente',
  'incidente_seguridad',
  'solicitud_arco',
];
const privadosSinVersion = ['entrega_aviso', 'evento_arco', 'notificacion_entrega'];

/** @param {pg.Client} conexion @param {string} empresa @param {string} actor */
async function crearCatalogo(conexion, empresa, actor) {
  const categoria = await conexion.query(
    `INSERT INTO categoria_producto(empresa_id,nombre,creado_por)
     VALUES($1,'Categoría sintética',$2) RETURNING id::text`,
    [empresa, actor],
  );
  const almacen = await conexion.query(
    `INSERT INTO almacen(empresa_id,nombre,creado_por)
     VALUES($1,'Almacén sintético',$2) RETURNING id::text`,
    [empresa, actor],
  );
  const producto = await conexion.query(
    `INSERT INTO producto(empresa_id,nombre,tipo,categoria_id,unidad_id,impuesto_id,
      precio_venta,precio_incluye_iva,costo,controla_inventario,stock_minimo,creado_por)
     SELECT $1,'Producto José','producto',$2,u.id,i.id,19.99,true,0.01,true,0.125,$3
     FROM unidad_medida u CROSS JOIN impuesto i
     WHERE u.clave_sat='H87' AND i.empresa_id IS NULL AND i.clave='iva_16'
     RETURNING id::text`,
    [empresa, categoria.rows[0].id, actor],
  );
  assert.equal(producto.rowCount, 1);
  await conexion.query(
    `INSERT INTO existencia(empresa_id,almacen_id,producto_id,cantidad,creado_por)
     VALUES($1,$2,$3,0.125,$4)`,
    [empresa, almacen.rows[0].id, producto.rows[0].id, actor],
  );
  const movimiento = await conexion.query(
    `INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,
      costo_unitario,clave_idempotencia,ocurrio_en,creado_por)
     VALUES($1,$2,$3,'inventario_inicial',0.125,0.01,'inicial-sintetico',now(),$4)
     RETURNING id::text`,
    [empresa, almacen.rows[0].id, producto.rows[0].id, actor],
  );
  return {
    categoria: /** @type {string} */ (categoria.rows[0].id),
    almacen: /** @type {string} */ (almacen.rows[0].id),
    producto: /** @type {string} */ (producto.rows[0].id),
    movimiento: /** @type {string} */ (movimiento.rows[0].id),
  };
}

test('catálogo e inventario aíslan las cuatro tablas y no muestran filas sin empresa', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    const primero = await crearCatalogo(conexion, a.empresa, a.membresia);
    await fijarEmpresa(conexion, b.empresa);
    const segundo = await crearCatalogo(conexion, b.empresa, b.membresia);
    for (const tabla of ['categoria_producto', 'producto', 'existencia', 'movimiento_inventario']) {
      assert.deepEqual(
        (await conexion.query(`SELECT DISTINCT empresa_id::text FROM ${tabla}`)).rows,
        [{ empresa_id: b.empresa }],
      );
      await rechazar(conexion, `DELETE FROM ${tabla}`, [], '42501');
    }
    for (const [tabla, id] of [
      ['categoria_producto', primero.categoria],
      ['producto', primero.producto],
    ]) {
      assert.equal(
        (await conexion.query(`UPDATE ${tabla} SET nombre='Ajeno' WHERE id=$1`, [id])).rowCount,
        0,
      );
    }
    await rechazar(
      conexion,
      'INSERT INTO categoria_producto(empresa_id,nombre) VALUES($1,$2)',
      [a.empresa, 'Ajena'],
      '42501',
    );
    await fijarEmpresa(conexion, '');
    for (const tabla of ['categoria_producto', 'producto', 'existencia', 'movimiento_inventario']) {
      assert.equal((await conexion.query(`SELECT id FROM ${tabla}`)).rowCount, 0);
    }
    await rechazar(
      conexion,
      `INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,
       clave_idempotencia,ocurrio_en) VALUES($1,$2,$3,'entrada',1,'sin-contexto',now())`,
      [b.empresa, segundo.almacen, segundo.producto],
      '42501',
    );
  });
});

test('las relaciones de catálogo, existencias, reversas y actores rechazan otra empresa', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    const propio = await crearCatalogo(conexion, a.empresa, a.membresia);
    await fijarEmpresa(conexion, b.empresa);
    const ajeno = await crearCatalogo(conexion, b.empresa, b.membresia);
    await fijarEmpresa(conexion, a.empresa);
    for (const [tabla, campo, id, otro] of [
      ['categoria_producto', 'padre_id', propio.categoria, ajeno.categoria],
      ['categoria_producto', 'creado_por', propio.categoria, b.membresia],
      ['producto', 'categoria_id', propio.producto, ajeno.categoria],
      ['producto', 'imagen_archivo_id', propio.producto, b.archivo],
      ['producto', 'actualizado_por', propio.producto, b.membresia],
    ]) {
      await rechazar(conexion, `UPDATE ${tabla} SET ${campo}=$2 WHERE id=$1`, [id, otro], '23503');
    }
    for (const [almacen, producto] of [
      [ajeno.almacen, propio.producto],
      [propio.almacen, ajeno.producto],
    ]) {
      await rechazar(
        conexion,
        'INSERT INTO existencia(empresa_id,almacen_id,producto_id) VALUES($1,$2,$3)',
        [a.empresa, almacen, producto],
        '23503',
      );
      await rechazar(
        conexion,
        `INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,
         clave_idempotencia,ocurrio_en) VALUES($1,$2,$3,'entrada',1,'ajeno',now())`,
        [a.empresa, almacen, producto],
        '23503',
      );
    }
    await rechazar(
      conexion,
      `INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,
       clave_idempotencia,ocurrio_en,revierte_a) VALUES($1,$2,$3,'salida',-0.125,'reversa',now(),$4)`,
      [a.empresa, propio.almacen, propio.producto, ajeno.movimiento],
      '23503',
    );
  });
});

test('producto admite impuestos globales y propios pero rechaza impuestos ajenos', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    const catalogo = await crearCatalogo(conexion, a.empresa, a.membresia);
    const propio = await conexion.query(
      `INSERT INTO impuesto(empresa_id,clave,nombre,tipo,tasa)
       VALUES($1,'iva_16','IVA propio','IVA',0.16) RETURNING id::text`,
      [a.empresa],
    );
    await conexion.query('UPDATE producto SET impuesto_id=$2 WHERE id=$1', [
      catalogo.producto,
      propio.rows[0].id,
    ]);
    await fijarEmpresa(conexion, b.empresa);
    const ajeno = await conexion.query(
      `INSERT INTO impuesto(empresa_id,clave,nombre,tipo,tasa)
       VALUES($1,'iva_8','IVA ajeno','IVA',0.08) RETURNING id::text`,
      [b.empresa],
    );
    await fijarEmpresa(conexion, a.empresa);
    await rechazar(
      conexion,
      'UPDATE producto SET impuesto_id=$2 WHERE id=$1',
      [catalogo.producto, ajeno.rows[0].id],
      '23503',
    );
  });
});

test('catálogo conserva centavos, milésimas, borrado lógico y versión oficial', async () => {
  await transaccion(async (conexion) => {
    const { a } = await crearDosEmpresas(conexion);
    const catalogo = await crearCatalogo(conexion, a.empresa, a.membresia);
    const { rows } = await conexion.query(
      `SELECT precio_venta::text,costo::text,stock_minimo::text,
       f_unaccent(lower(nombre)) AS nombre FROM producto WHERE id=$1`,
      [catalogo.producto],
    );
    assert.deepEqual(rows[0], {
      precio_venta: '19.99',
      costo: '0.01',
      stock_minimo: '0.125',
      nombre: 'producto jose',
    });
    for (const [tabla, id] of [
      ['categoria_producto', catalogo.categoria],
      ['producto', catalogo.producto],
    ]) {
      const cambio = await conexion.query(
        `UPDATE ${tabla} SET eliminado_en=now(),version=700,actualizado_en='2000-01-01'
         WHERE id=$1 RETURNING version,actualizado_en,eliminado_en`,
        [id],
      );
      assert.equal(cambio.rows[0].version, 2);
      assert.ok(cambio.rows[0].actualizado_en > new Date('2020-01-01'));
      assert.ok(cambio.rows[0].eliminado_en);
    }
    const cambio = await conexion.query(
      `UPDATE existencia SET cantidad=cantidad-0.126,version=80 WHERE producto_id=$1
       RETURNING cantidad::text,version`,
      [catalogo.producto],
    );
    assert.deepEqual(cambio.rows[0], { cantidad: '-0.001', version: 2 });
    await rechazar(
      conexion,
      'INSERT INTO existencia(empresa_id,almacen_id,producto_id) VALUES($1,$2,$3)',
      [a.empresa, catalogo.almacen, catalogo.producto],
      '23505',
    );
  });
});

test('libro de inventario es inmutable y su clave idempotente pertenece a la empresa', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    const catalogo = await crearCatalogo(conexion, a.empresa, a.membresia);
    await rechazar(conexion, 'UPDATE movimiento_inventario SET cantidad=2', [], '42501');
    await rechazar(conexion, 'TRUNCATE movimiento_inventario', [], '42501');
    const alta = `INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,
      cantidad,clave_idempotencia,ocurrio_en) VALUES($1,$2,$3,'entrada',1,'inicial-sintetico',now())`;
    await rechazar(conexion, alta, [a.empresa, catalogo.almacen, catalogo.producto], '23505');
    await fijarEmpresa(conexion, b.empresa);
    // La misma clave en otro negocio no colisiona y no revela el primer movimiento.
    await crearCatalogo(conexion, b.empresa, b.membresia);
    assert.equal((await conexion.query('SELECT id FROM movimiento_inventario')).rowCount, 1);
  });
});

test('restricciones rechazan servicios inventariables, precios negativos y cantidades inválidas', async () => {
  await transaccion(async (conexion) => {
    const { a } = await crearDosEmpresas(conexion);
    const catalogo = await crearCatalogo(conexion, a.empresa, a.membresia);
    for (const cambio of [
      "tipo='servicio'",
      'precio_venta=-0.01',
      'costo=-0.01',
      'stock_minimo=-1',
    ]) {
      await rechazar(
        conexion,
        `UPDATE producto SET ${cambio} WHERE id=$1`,
        [catalogo.producto],
        '23514',
      );
    }
    await rechazar(conexion, 'UPDATE categoria_producto SET padre_id=id', [], '23514');
    for (const [tipo, cantidad] of [
      ['entrada', '-1'],
      ['salida', '1'],
      ['ajuste', '0'],
      ['merma', '1'],
    ]) {
      await rechazar(
        conexion,
        `INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,
         clave_idempotencia,ocurrio_en) VALUES($1,$2,$3,$4,$5,'invalido',now())`,
        [a.empresa, catalogo.almacen, catalogo.producto, tipo, cantidad],
        '23514',
      );
    }
  });
});

test('las cuatro tablas nuevas fuerzan RLS y todos sus índices empiezan por empresa', async () => {
  await transaccion(async (conexion) => {
    const tablasNuevas = ['categoria_producto', 'producto', 'existencia', 'movimiento_inventario'];
    const rls = await conexion.query(
      'SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE relname=ANY($1::text[])',
      [tablasNuevas],
    );
    assert.equal(rls.rowCount, 4);
    assert.ok(rls.rows.every((r) => r.relrowsecurity && r.relforcerowsecurity));
    const indices = await conexion.query(
      "SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1::text[])",
      [tablasNuevas],
    );
    assert.ok(indices.rows.length > 4);
    assert.ok(indices.rows.every((r) => r.indexdef.includes('(empresa_id,')));
    await rechazar(conexion, 'SELECT validar_impuesto_producto()', [], '42501');
  });
});

/** @param {pg.Client} conexion @param {string} empresa @param {string | null} responsable */
async function crearClienteSync(conexion, empresa, responsable = null) {
  const filas = await conexion.query(
    `INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id)
     VALUES($1,'persona','Cliente sintético de sync',$2) RETURNING id::text`,
    [empresa, responsable],
  );
  return /** @type {string} */ (filas.rows[0].id);
}

/** @param {pg.Client} conexion @param {string} empresa @param {string} opId @param {string} entidadId */
async function guardarOperacionSync(conexion, empresa, opId, entidadId) {
  const resultado = {
    op_id: opId,
    entidad: 'cliente',
    entidad_id: entidadId,
    estado: 'ok',
    version: 1,
    datos: { nombre: 'Cliente sintético de sync' },
  };
  await conexion.query(
    `INSERT INTO operacion_sync(empresa_id,op_id,tipo,entidad_tipo,entidad_id,resultado,resultado_json)
     VALUES($1,$2,'cliente.crear','cliente',$3,'ok',$4::jsonb)`,
    [empresa, opId, entidadId, JSON.stringify(resultado)],
  );
  return resultado;
}

test('cliente aísla lecturas y escrituras entre empresas y no revela datos sin contexto', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    const idA = await crearClienteSync(conexion, a.empresa, a.membresia);
    await fijarEmpresa(conexion, b.empresa);
    const idB = await crearClienteSync(conexion, b.empresa, b.membresia);
    assert.deepEqual((await conexion.query('SELECT id::text FROM cliente')).rows, [{ id: idB }]);
    assert.equal(
      (await conexion.query('UPDATE cliente SET nombre=$2 WHERE id=$1', [idA, 'No guardar']))
        .rowCount,
      0,
    );
    assert.equal((await conexion.query('DELETE FROM cliente WHERE id=$1', [idA])).rowCount, 0);
    await rechazar(
      conexion,
      "INSERT INTO cliente(empresa_id,tipo,nombre) VALUES($1,'persona','No guardar')",
      [a.empresa],
      '42501',
    );
    await fijarEmpresa(conexion, '');
    assert.equal((await conexion.query('SELECT id FROM cliente')).rowCount, 0);
    await rechazar(
      conexion,
      "INSERT INTO cliente(empresa_id,tipo,nombre) VALUES($1,'persona','Sin contexto')",
      [b.empresa],
      '42501',
    );
  });
});

test('cliente conserva centavos, borrado lógico, versión oficial y relaciones de su empresa', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    await rechazar(
      conexion,
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Ajeno',$2)",
      [a.empresa, b.membresia],
      '23503',
    );
    const id = await crearClienteSync(conexion, a.empresa, a.membresia);
    await rechazar(
      conexion,
      'UPDATE cliente SET creado_por=$2 WHERE id=$1',
      [id, b.membresia],
      '23503',
    );
    const fila = await conexion.query(
      `UPDATE cliente SET saldo_cache=-0.01,limite_credito=999999999999.99,version=999,
       actualizado_en='2000-01-01T00:00:00Z',creado_por=$2 WHERE id=$1
       RETURNING version,saldo_cache::text,limite_credito::text,actualizado_en>=creado_en AS fecha_oficial`,
      [id, a.membresia],
    );
    assert.deepEqual(fila.rows[0], {
      version: 2,
      saldo_cache: '-0.01',
      limite_credito: '999999999999.99',
      fecha_oficial: true,
    });
    await conexion.query('UPDATE cliente SET eliminado_en=clock_timestamp() WHERE id=$1', [id]);
    const borrada = await conexion.query(
      'SELECT version,eliminado_en IS NOT NULL AS eliminada FROM cliente WHERE id=$1',
      [id],
    );
    assert.deepEqual(borrada.rows[0], { version: 3, eliminada: true });
  });
});

test('las marcas internas de cliente solo avanzan por campo cambiado y no se pueden falsificar', async () => {
  await transaccion(async (conexion) => {
    const { a } = await crearDosEmpresas(conexion);
    const id = await crearClienteSync(conexion, a.empresa);
    const inicial = (await conexion.query('SELECT versiones_campos FROM cliente WHERE id=$1', [id]))
      .rows[0].versiones_campos;
    assert.equal(inicial.nombre, 1);
    assert.equal(inicial.telefono, 1);
    const cambio = await conexion.query(
      "UPDATE cliente SET nombre='Nombre cambiado', versiones_campos='{\"telefono\":999}' WHERE id=$1 RETURNING version,versiones_campos",
      [id],
    );
    assert.equal(cambio.rows[0].version, 2);
    assert.equal(cambio.rows[0].versiones_campos.nombre, 2);
    assert.equal(cambio.rows[0].versiones_campos.telefono, 1);
    await conexion.query("UPDATE cliente SET saldo_cache=1,versiones_campos='{}' WHERE id=$1", [
      id,
    ]);
    const otra = (
      await conexion.query('SELECT version,versiones_campos FROM cliente WHERE id=$1', [id])
    ).rows[0];
    assert.equal(otra.version, 3);
    assert.deepEqual(otra.versiones_campos, cambio.rows[0].versiones_campos);
    const funcion = await conexion.query(
      "SELECT prosecdef,has_function_privilege(current_user,oid,'EXECUTE') AS ejecutable FROM pg_proc WHERE oid='public.estampar_campos_cliente()'::regprocedure",
    );
    assert.deepEqual(funcion.rows[0], { prosecdef: false, ejecutable: false });
  });
});

test('cliente rechaza dominio, teléfonos y crédito inválidos en almacenamiento', async () => {
  await transaccion(async (conexion) => {
    const { a } = await crearDosEmpresas(conexion);
    const id = await crearClienteSync(conexion, a.empresa);
    for (const [columna, valor] of [
      ['tipo', 'otro'],
      ['ciclo', 'otro'],
      ['origen', 'otro'],
      ['nombre', '   '],
      ['telefono', '5512345678'],
      ['whatsapp', 'texto'],
      ['dias_credito', -1],
      ['limite_credito', '-0.01'],
      ['cp_fiscal', '123'],
    ]) {
      // Identificadores de esta lista fija, nunca entrada externa.
      await rechazar(
        conexion,
        `UPDATE cliente SET ${columna}=$2 WHERE id=$1`,
        [id, valor],
        '23514',
      );
    }
    await rechazar(
      conexion,
      'UPDATE cliente SET saldo_cache=1000000000000 WHERE id=$1',
      [id],
      '22003',
    );
  });
});

test('operacion_sync guarda una respuesta por empresa/op_id y mantiene el libro inmutable para la API', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    const idA = await crearClienteSync(conexion, a.empresa);
    const resultado = await guardarOperacionSync(conexion, a.empresa, a.archivo, idA);
    await rechazar(
      conexion,
      `INSERT INTO operacion_sync(empresa_id,op_id,tipo,entidad_tipo,entidad_id,resultado)
       VALUES($1,$2,'cliente.crear','cliente',$3,'ok')`,
      [a.empresa, a.archivo, idA],
      '23505',
    );
    await rechazar(
      conexion,
      "UPDATE operacion_sync SET resultado='rechazada' WHERE op_id=$1",
      [a.archivo],
      '42501',
    );
    await rechazar(conexion, 'DELETE FROM operacion_sync WHERE op_id=$1', [a.archivo], '42501');
    await rechazar(conexion, 'TRUNCATE TABLE operacion_sync', [], '42501');
    assert.deepEqual(
      (
        await conexion.query('SELECT resultado_json FROM operacion_sync WHERE op_id=$1', [
          a.archivo,
        ])
      ).rows[0].resultado_json,
      resultado,
    );
    await fijarEmpresa(conexion, b.empresa);
    assert.equal((await conexion.query('SELECT id FROM operacion_sync')).rowCount, 0);
    const idB = await crearClienteSync(conexion, b.empresa);
    await guardarOperacionSync(conexion, b.empresa, a.archivo, idB);
    await rechazar(
      conexion,
      `INSERT INTO operacion_sync(empresa_id,op_id,tipo,entidad_tipo,entidad_id,resultado)
       VALUES($1,$2,'cliente.crear','cliente',$3,'ok')`,
      [a.empresa, idB, idA],
      '42501',
    );
    await fijarEmpresa(conexion, '');
    assert.equal((await conexion.query('SELECT id FROM operacion_sync')).rowCount, 0);
    const politica = await conexion.query(
      "SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='public.operacion_sync'::regclass",
    );
    assert.deepEqual(politica.rows[0], { relrowsecurity: true, relforcerowsecurity: true });
  });
});

test('operacion_sync rechaza resultados incoherentes y errores que requieren reintento de la petición', async () => {
  await transaccion(async (conexion) => {
    const { a } = await crearDosEmpresas(conexion);
    const id = await crearClienteSync(conexion, a.empresa);
    for (const [estado, codigo] of [
      ['rechazada', null],
      ['conflicto', 'SIN_PERMISO'],
      ['rechazada', 'NO_AUTENTICADO'],
    ])
      await rechazar(
        conexion,
        `INSERT INTO operacion_sync(empresa_id,op_id,tipo,entidad_tipo,entidad_id,resultado,codigo_error)
         VALUES($1,uuidv7(),'cliente.crear','cliente',$2,$3,$4)`,
        [a.empresa, id, estado, codigo],
        '23514',
      );
    await rechazar(
      conexion,
      `INSERT INTO operacion_sync(empresa_id,op_id,tipo,entidad_tipo,entidad_id,resultado,resultado_json)
       VALUES($1,$2,'cliente.crear','cliente',$3,'ok',$4::jsonb)`,
      [
        a.empresa,
        a.archivo,
        id,
        JSON.stringify({ op_id: null, estado: 'ok', entidad: 'cliente', entidad_id: id }),
      ],
      '23514',
    );
    assert.equal((await conexion.query('SELECT id FROM operacion_sync')).rowCount, 0);
  });
});

test('operacion_sync solo vincula un dispositivo global con la persona de su membresía creadora', async () => {
  await transaccion(async (conexion) => {
    const funcion = await conexion.query(
      "SELECT prosecdef,proconfig,has_function_privilege(current_user,oid,'EXECUTE') AS ejecutable FROM pg_proc WHERE oid='public.validar_dispositivo_sync()'::regprocedure",
    );
    assert.deepEqual(funcion.rows[0], {
      prosecdef: false,
      proconfig: ['search_path=pg_catalog, public, pg_temp'],
      ejecutable: false,
    });
    const { a, b, usuario } = await crearDosEmpresas(conexion);
    const propio = (
      await conexion.query(
        "INSERT INTO dispositivo(usuario_id,plataforma) VALUES($1,'web') RETURNING id",
        [usuario],
      )
    ).rows[0].id;
    const otraPersona = (
      await conexion.query(
        "INSERT INTO usuario(correo,password_hash,nombre) VALUES(uuidv7()::text||'@ejemplo.invalid','hash-sintetico','Otra persona sintética') RETURNING id",
      )
    ).rows[0].id;
    const ajeno = (
      await conexion.query(
        "INSERT INTO dispositivo(usuario_id,plataforma) VALUES($1,'web') RETURNING id",
        [otraPersona],
      )
    ).rows[0].id;
    const sql = `INSERT INTO operacion_sync(empresa_id,op_id,tipo,entidad_tipo,entidad_id,resultado,creado_por,dispositivo_id)
       VALUES($1,uuidv7(),'cliente.crear','cliente',$2,'ok',$3,$4)`;
    await rechazar(conexion, sql, [a.empresa, a.archivo, a.membresia, ajeno], '23503');
    await rechazar(conexion, sql, [a.empresa, a.archivo, b.membresia, propio], '23503');
    await rechazar(conexion, sql, [a.empresa, a.archivo, null, propio], '23503');
    await conexion.query(sql, [a.empresa, a.archivo, a.membresia, propio]);
    assert.equal(
      (await conexion.query('SELECT dispositivo_id FROM operacion_sync')).rows[0].dispositivo_id,
      propio,
    );
  });
});

test('la bitácora permite insertar y consultar, pero nunca actualizar, borrar ni truncar como API', async () => {
  await transaccion(async (cliente) => {
    const { a, usuario } = await crearDosEmpresas(cliente);
    const fila = await cliente.query(
      `INSERT INTO bitacora_auditoria(empresa_id,usuario_id,creado_por,accion,entidad_tipo,entidad_id,cambios)
       VALUES($1,$2,$3,'cambio_rol','membresia',$3,'{"antes":{"rol":"vendedor"},"despues":{"rol":"dueno"}}') RETURNING id::text`,
      [a.empresa, usuario, a.membresia],
    );
    const id = fila.rows[0].id;
    assert.ok(BigInt(id) > 0n);
    assert.equal(
      (await cliente.query('SELECT id FROM bitacora_auditoria WHERE id=$1', [id])).rowCount,
      1,
    );
    await rechazar(
      cliente,
      "UPDATE bitacora_auditoria SET accion='eliminar' WHERE id=$1",
      [id],
      '42501',
    );
    await rechazar(cliente, 'DELETE FROM bitacora_auditoria WHERE id=$1', [id], '42501');
    await rechazar(cliente, 'TRUNCATE TABLE bitacora_auditoria', [], '42501');
    await rechazar(cliente, "SELECT setval('bitacora_auditoria_id_seq',1)", [], '42501');
    assert.equal(
      (await cliente.query('SELECT accion FROM bitacora_auditoria WHERE id=$1', [id])).rows[0]
        .accion,
      'cambio_rol',
    );
  });
});

test('la bitácora mantiene RLS al leer e insertar entre dos empresas y sin contexto', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    await cliente.query(
      "INSERT INTO bitacora_auditoria(empresa_id,accion) VALUES($1,'consultar')",
      [a.empresa],
    );
    await fijarEmpresa(cliente, b.empresa);
    assert.equal((await cliente.query('SELECT id FROM bitacora_auditoria')).rowCount, 0);
    await rechazar(
      cliente,
      "INSERT INTO bitacora_auditoria(empresa_id,accion) VALUES($1,'crear')",
      [a.empresa],
      '42501',
    );
    await cliente.query(
      "INSERT INTO bitacora_auditoria(empresa_id,accion) VALUES($1,'consultar')",
      [b.empresa],
    );
    assert.equal(
      (await cliente.query('SELECT empresa_id FROM bitacora_auditoria')).rows[0].empresa_id,
      b.empresa,
    );
    await fijarEmpresa(cliente, '');
    assert.equal((await cliente.query('SELECT id FROM bitacora_auditoria')).rowCount, 0);
    await rechazar(
      cliente,
      "INSERT INTO bitacora_auditoria(empresa_id,accion) VALUES($1,'crear')",
      [a.empresa],
      '42501',
    );
  });
});

test('la bitácora rechaza actores y creadores de otra empresa y dispositivos de otra persona', async () => {
  await transaccion(async (cliente) => {
    const { a, b, usuario } = await crearDosEmpresas(cliente);
    const otro = (
      await cliente.query(
        "INSERT INTO usuario(correo,password_hash,nombre) VALUES(uuidv7()::text||'@ejemplo.invalid','hash-sintetico','Otra persona sintética') RETURNING id",
      )
    ).rows[0].id;
    const dispositivo = (
      await cliente.query(
        "INSERT INTO dispositivo(usuario_id,plataforma) VALUES($1,'web') RETURNING id",
        [otro],
      )
    ).rows[0].id;
    await rechazar(
      cliente,
      "INSERT INTO bitacora_auditoria(empresa_id,creado_por,accion) VALUES($1,$2,'crear')",
      [a.empresa, b.membresia],
      '23503',
    );
    await rechazar(
      cliente,
      "INSERT INTO bitacora_auditoria(empresa_id,usuario_id,accion) VALUES($1,$2,'crear')",
      [a.empresa, otro],
      '23503',
    );
    await rechazar(
      cliente,
      "INSERT INTO bitacora_auditoria(empresa_id,usuario_id,dispositivo_id,accion) VALUES($1,$2,$3,'crear')",
      [a.empresa, usuario, dispositivo],
      '23503',
    );
    await rechazar(
      cliente,
      "INSERT INTO bitacora_auditoria(empresa_id,dispositivo_id,accion) VALUES($1,$2,'crear')",
      [a.empresa, dispositivo],
      '23514',
    );
  });
});

test('la bitácora limita el formato de cambios y las acciones y confirma rollback con la escritura', async () => {
  await transaccion(async (cliente) => {
    const { a } = await crearDosEmpresas(cliente);
    for (const cambios of ['[]', '"dato"', JSON.stringify({ dato: 'x'.repeat(10001) })])
      await rechazar(
        cliente,
        "INSERT INTO bitacora_auditoria(empresa_id,accion,cambios) VALUES($1,'crear',$2::jsonb)",
        [a.empresa, cambios],
        '23514',
      );
    await rechazar(
      cliente,
      "INSERT INTO bitacora_auditoria(empresa_id,accion) VALUES($1,'sql')",
      [a.empresa],
      '23514',
    );
    await cliente.query('SAVEPOINT escritura');
    const id = (
      await cliente.query(
        "INSERT INTO bitacora_auditoria(empresa_id,accion) VALUES($1,'actualizar') RETURNING id",
        [a.empresa],
      )
    ).rows[0].id;
    await cliente.query('ROLLBACK TO SAVEPOINT escritura');
    assert.equal(
      (await cliente.query('SELECT id FROM bitacora_auditoria WHERE id=$1', [id])).rowCount,
      0,
    );
  });
});

test('el dueño de la bitácora también está sujeto a RLS y todos los índices empiezan por empresa', async () => {
  await transaccion(async (cliente) => {
    const { a } = await crearDosEmpresas(cliente);
    await cliente.query(
      "INSERT INTO bitacora_auditoria(empresa_id,accion) VALUES($1,'consultar')",
      [a.empresa],
    );
    await fijarEmpresa(cliente, '');
    assert.equal((await cliente.query('SELECT id FROM bitacora_auditoria')).rowCount, 0);
    const flags = (
      await cliente.query(
        "SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='public.bitacora_auditoria'::regclass",
      )
    ).rows[0];
    assert.deepEqual(flags, { relrowsecurity: true, relforcerowsecurity: true });
    const indices = await cliente.query(
      "SELECT indexdef FROM pg_indexes WHERE tablename='bitacora_auditoria' AND indexname<>'bitacora_auditoria_pkey'",
    );
    assert.equal(indices.rowCount, 5);
    assert.ok(indices.rows.every((r) => r.indexdef.includes('(empresa_id,')));
    const columnas = (
      await cliente.query(
        "SELECT column_name FROM information_schema.columns WHERE table_name='bitacora_auditoria' AND column_name='eliminado_en'",
      )
    ).rows;
    assert.deepEqual(columnas, []);
  }, 'nucleo_migrator');
});

/** @param {pg.Client} cliente @param {{empresa:string,membresia:string}} empresa @param {string} hash */
async function crearInvitacion(cliente, empresa, hash = 'a'.repeat(64)) {
  await fijarEmpresa(cliente, empresa.empresa);
  const filas = await cliente.query(
    `INSERT INTO invitacion (empresa_id,correo,rol_id,token_hash,expira_en,invitada_por,creado_por)
    VALUES ($1,'persona-invitada@ejemplo.invalid',(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'),$2,clock_timestamp()+interval '1 day',$3,$3) RETURNING id::text`,
    [empresa.empresa, hash, empresa.membresia],
  );
  return filas.rows[0].id;
}

test('el localizador de invitaciones expone solo hash e identidad sin abrir la invitación por RLS', async () => {
  await transaccion(async (cliente) => {
    const { a } = await crearDosEmpresas(cliente);
    const invitacion = await crearInvitacion(cliente, a);
    await fijarEmpresa(cliente, '');
    assert.deepEqual(
      (await cliente.query('SELECT * FROM acceso_invitacion WHERE token_hash=$1', ['a'.repeat(64)]))
        .rows,
      [{ invitacion_id: invitacion, empresa_id: a.empresa, token_hash: 'a'.repeat(64) }],
    );
    assert.equal(
      (await cliente.query('SELECT id FROM invitacion WHERE id=$1', [invitacion])).rowCount,
      0,
    );
    const columnas = await cliente.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='acceso_invitacion' ORDER BY ordinal_position",
    );
    assert.deepEqual(
      columnas.rows.map((fila) => fila.column_name),
      ['invitacion_id', 'empresa_id', 'token_hash'],
    );
  });
});

test('el trigger actualiza el hash y el borrado de invitación elimina el localizador', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    const invitacion = await crearInvitacion(cliente, a);
    await fijarEmpresa(cliente, b.empresa);
    assert.equal(
      (
        await cliente.query('UPDATE invitacion SET token_hash=$2 WHERE id=$1', [
          invitacion,
          'b'.repeat(64),
        ])
      ).rowCount,
      0,
    );
    await fijarEmpresa(cliente, a.empresa);
    await cliente.query('UPDATE invitacion SET token_hash=$2 WHERE id=$1', [
      invitacion,
      'c'.repeat(64),
    ]);
    assert.equal(
      (
        await cliente.query('SELECT invitacion_id FROM acceso_invitacion WHERE token_hash=$1', [
          'a'.repeat(64),
        ])
      ).rowCount,
      0,
    );
    assert.equal(
      (
        await cliente.query('SELECT invitacion_id FROM acceso_invitacion WHERE token_hash=$1', [
          'c'.repeat(64),
        ])
      ).rows[0].invitacion_id,
      invitacion,
    );
    await cliente.query('DELETE FROM invitacion WHERE id=$1', [invitacion]);
    assert.equal(
      (
        await cliente.query('SELECT invitacion_id FROM acceso_invitacion WHERE invitacion_id=$1', [
          invitacion,
        ])
      ).rowCount,
      0,
    );
  });
});

test('la API no escribe el localizador, no ejecuta su función y no conserva políticas de traslado', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    const invitacion = await crearInvitacion(cliente, a);
    await rechazar(
      cliente,
      'INSERT INTO acceso_invitacion (invitacion_id,empresa_id,token_hash) VALUES ($1,$2,$3)',
      [invitacion, b.empresa, 'd'.repeat(64)],
      '42501',
    );
    await rechazar(
      cliente,
      'UPDATE acceso_invitacion SET empresa_id=$1 WHERE invitacion_id=$2',
      [b.empresa, invitacion],
      '42501',
    );
    await rechazar(
      cliente,
      'DELETE FROM acceso_invitacion WHERE invitacion_id=$1',
      [invitacion],
      '42501',
    );
    const funcion = await cliente.query(
      "SELECT prosecdef,proconfig,has_function_privilege(current_user,oid,'EXECUTE') AS ejecutable FROM pg_proc WHERE oid='public.indexar_acceso_invitacion()'::regprocedure",
    );
    assert.deepEqual(funcion.rows[0], {
      prosecdef: true,
      proconfig: ['search_path=pg_catalog, public, pg_temp'],
      ejecutable: false,
    });
    assert.equal(
      (await cliente.query("SELECT 1 FROM pg_policies WHERE policyname='traslado_invitaciones'"))
        .rowCount,
      0,
    );
  });
});

/** @param {pg.Client} conexion @param {string} empresa @param {string} actor */
async function crearRelacionesCliente(conexion, empresa, actor) {
  const cliente = await crearClienteSync(conexion, empresa, actor);
  const contacto = await conexion.query(
    `INSERT INTO contacto(empresa_id,cliente_id,nombre,correo,telefono,whatsapp,creado_por,versiones_campos)
     VALUES($1,$2,'Contacto sintético','CONTACTO@EJEMPLO.INVALID','+525500000001','+525500000002',$3,'{"falso":999}')
     RETURNING id::text`,
    [empresa, cliente, actor],
  );
  const direccion = await conexion.query(
    `INSERT INTO direccion(empresa_id,cliente_id,tipo,calle,cp,creado_por,versiones_campos)
     VALUES($1,$2,'entrega','Calle sintética','00001',$3,'{"falso":999}') RETURNING id::text`,
    [empresa, cliente, actor],
  );
  const etiqueta = await conexion.query(
    `INSERT INTO etiqueta(empresa_id,nombre,color,creado_por,versiones_campos)
     VALUES($1,'Seguimiento sintético','#1B4965',$2,'{"falso":999}') RETURNING id::text`,
    [empresa, actor],
  );
  const enlace = await conexion.query(
    `INSERT INTO cliente_etiqueta(empresa_id,cliente_id,etiqueta_id,creado_por)
     VALUES($1,$2,$3,$4) RETURNING id::text`,
    [empresa, cliente, etiqueta.rows[0].id, actor],
  );
  return {
    cliente,
    contacto: /** @type {string} */ (contacto.rows[0].id),
    direccion: /** @type {string} */ (direccion.rows[0].id),
    etiqueta: /** @type {string} */ (etiqueta.rows[0].id),
    cliente_etiqueta: /** @type {string} */ (enlace.rows[0].id),
  };
}

test('las cuatro relaciones de clientes aíslan lectura y escritura con RLS y exigen empresa', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    const primero = await crearRelacionesCliente(conexion, a.empresa, a.membresia);
    await fijarEmpresa(conexion, b.empresa);
    const segundo = await crearRelacionesCliente(conexion, b.empresa, b.membresia);
    for (const tabla of /** @type {const} */ ([
      'contacto',
      'direccion',
      'etiqueta',
      'cliente_etiqueta',
    ])) {
      assert.deepEqual((await conexion.query(`SELECT id::text FROM ${tabla}`)).rows, [
        { id: segundo[tabla] },
      ]);
      assert.equal(
        (
          await conexion.query(`UPDATE ${tabla} SET eliminado_en=now() WHERE id=$1`, [
            primero[tabla],
          ])
        ).rowCount,
        0,
      );
      await rechazar(conexion, `DELETE FROM ${tabla} WHERE id=$1`, [segundo[tabla]], '42501');
      await rechazar(conexion, `TRUNCATE TABLE ${tabla}`, [], '42501');
    }
    await rechazar(
      conexion,
      "INSERT INTO etiqueta(empresa_id,nombre) VALUES($1,'Otra empresa')",
      [a.empresa],
      '42501',
    );
    await rechazar(
      conexion,
      "INSERT INTO contacto(empresa_id,cliente_id,nombre) VALUES($1,$2,'Otra empresa')",
      [a.empresa, segundo.cliente],
      '42501',
    );
    await rechazar(
      conexion,
      "INSERT INTO direccion(empresa_id,cliente_id,tipo,calle) VALUES($1,$2,'entrega','Otra empresa')",
      [a.empresa, segundo.cliente],
      '42501',
    );
    await rechazar(
      conexion,
      'INSERT INTO cliente_etiqueta(empresa_id,cliente_id,etiqueta_id) VALUES($1,$2,$3)',
      [a.empresa, segundo.cliente, segundo.etiqueta],
      '42501',
    );
    await fijarEmpresa(conexion, '');
    for (const tabla of ['contacto', 'direccion', 'etiqueta', 'cliente_etiqueta']) {
      assert.equal((await conexion.query(`SELECT id FROM ${tabla}`)).rowCount, 0);
    }
    await rechazar(
      conexion,
      "INSERT INTO etiqueta(empresa_id,nombre) VALUES($1,'Sin contexto')",
      [b.empresa],
      '42501',
    );
  });
});

test('cliente, etiqueta y actores de cada relación deben pertenecer a la misma empresa', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    const propio = await crearRelacionesCliente(conexion, a.empresa, a.membresia);
    await fijarEmpresa(conexion, b.empresa);
    const ajeno = await crearRelacionesCliente(conexion, b.empresa, b.membresia);
    await fijarEmpresa(conexion, a.empresa);
    for (const tabla of /** @type {const} */ ([
      'contacto',
      'direccion',
      'etiqueta',
      'cliente_etiqueta',
    ])) {
      for (const campo of ['creado_por', 'actualizado_por']) {
        await rechazar(
          conexion,
          `UPDATE ${tabla} SET ${campo}=$2 WHERE id=$1`,
          [propio[tabla], b.membresia],
          '23503',
        );
      }
      if (tabla !== 'etiqueta') {
        await rechazar(
          conexion,
          `UPDATE ${tabla} SET cliente_id=$2 WHERE id=$1`,
          [propio[tabla], ajeno.cliente],
          '23503',
        );
      }
    }
    await rechazar(
      conexion,
      'UPDATE cliente_etiqueta SET etiqueta_id=$2 WHERE id=$1',
      [propio.cliente_etiqueta, ajeno.etiqueta],
      '23503',
    );
    await rechazar(conexion, 'DELETE FROM cliente WHERE id=$1', [propio.cliente], '23001');
  });
});

test('relaciones conservan su identidad, versión oficial e historia al retirar y reactivar', async () => {
  await transaccion(async (conexion) => {
    const { a } = await crearDosEmpresas(conexion);
    const relaciones = await crearRelacionesCliente(conexion, a.empresa, a.membresia);
    for (const tabla of /** @type {const} */ ([
      'contacto',
      'direccion',
      'etiqueta',
      'cliente_etiqueta',
    ])) {
      const fila = await conexion.query(
        `UPDATE ${tabla} SET eliminado_en=clock_timestamp(),version=999,
         actualizado_en='2000-01-01T00:00:00Z',actualizado_por=$2 WHERE id=$1
         RETURNING id::text,version,eliminado_en IS NOT NULL AS retirada,actualizado_en>=creado_en AS fecha_oficial`,
        [relaciones[tabla], a.membresia],
      );
      assert.deepEqual(fila.rows[0], {
        id: relaciones[tabla],
        version: 2,
        retirada: true,
        fecha_oficial: true,
      });
      const reactivada = await conexion.query(
        `UPDATE ${tabla} SET eliminado_en=NULL WHERE id=$1 RETURNING id::text,version`,
        [relaciones[tabla]],
      );
      assert.deepEqual(reactivada.rows[0], { id: relaciones[tabla], version: 3 });
    }
    const correo = await conexion.query('SELECT id::text FROM contacto WHERE correo=$1', [
      'contacto@ejemplo.invalid',
    ]);
    assert.deepEqual(correo.rows, [{ id: relaciones.contacto }]);
    assert.equal(
      (await conexion.query('SELECT cp FROM direccion WHERE id=$1', [relaciones.direccion])).rows[0]
        .cp,
      '00001',
    );
  });
});

test('las marcas por campo de contactos, direcciones y etiquetas no se pueden falsificar', async () => {
  await transaccion(async (conexion) => {
    const { a } = await crearDosEmpresas(conexion);
    const relaciones = await crearRelacionesCliente(conexion, a.empresa, a.membresia);
    for (const [tabla, campo, valor] of [
      ['contacto', 'nombre', 'Contacto cambiado'],
      ['direccion', 'calle', 'Calle cambiada'],
      ['etiqueta', 'nombre', 'Etiqueta cambiada'],
    ]) {
      assert.ok(tabla && campo && valor);
      const id = relaciones[/** @type {'contacto' | 'direccion' | 'etiqueta'} */ (tabla)];
      const inicial = (
        await conexion.query(`SELECT versiones_campos FROM ${tabla} WHERE id=$1`, [id])
      ).rows[0].versiones_campos;
      assert.ok(Object.values(inicial).every((version) => version === 1));
      const cambio = await conexion.query(
        `UPDATE ${tabla} SET ${campo}=$2,versiones_campos='{"ajeno":999}' WHERE id=$1
         RETURNING version,versiones_campos`,
        [id, valor],
      );
      assert.equal(cambio.rows[0].version, 2);
      assert.deepEqual(cambio.rows[0].versiones_campos, { ...inicial, [campo]: 2 });
      const retirada = await conexion.query(
        `UPDATE ${tabla} SET eliminado_en=now(),versiones_campos='{}' WHERE id=$1
         RETURNING version,versiones_campos`,
        [id],
      );
      assert.equal(retirada.rows[0].version, 3);
      assert.deepEqual(retirada.rows[0].versiones_campos, cambio.rows[0].versiones_campos);
    }
    await rechazar(conexion, 'SELECT estampar_campos_relacion_cliente()', [], '42501');
    const funcion = await conexion.query(
      "SELECT prosecdef,proconfig FROM pg_proc WHERE oid='public.estampar_campos_relacion_cliente()'::regprocedure",
    );
    assert.deepEqual(funcion.rows[0], {
      prosecdef: false,
      proconfig: ['search_path=pg_catalog, public, pg_temp'],
    });
  });
});

test('etiquetas y asociaciones son únicas dentro de la empresa, incluso tras su baja lógica', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    const relaciones = await crearRelacionesCliente(conexion, a.empresa, a.membresia);
    const altaEtiqueta =
      "INSERT INTO etiqueta(empresa_id,nombre) VALUES($1,'Seguimiento sintético')";
    const altaEnlace =
      'INSERT INTO cliente_etiqueta(empresa_id,cliente_id,etiqueta_id) VALUES($1,$2,$3)';
    await rechazar(conexion, altaEtiqueta, [a.empresa], '23505');
    await rechazar(
      conexion,
      altaEnlace,
      [a.empresa, relaciones.cliente, relaciones.etiqueta],
      '23505',
    );
    await conexion.query('UPDATE cliente_etiqueta SET eliminado_en=now() WHERE id=$1', [
      relaciones.cliente_etiqueta,
    ]);
    await conexion.query('UPDATE etiqueta SET eliminado_en=now() WHERE id=$1', [
      relaciones.etiqueta,
    ]);
    await rechazar(conexion, altaEtiqueta, [a.empresa], '23505');
    await rechazar(
      conexion,
      altaEnlace,
      [a.empresa, relaciones.cliente, relaciones.etiqueta],
      '23505',
    );
    await fijarEmpresa(conexion, b.empresa);
    await conexion.query(altaEtiqueta, [b.empresa]);
  });
});

test('almacenamiento de relaciones rechaza textos, teléfonos, código postal y colores inválidos', async () => {
  await transaccion(async (conexion) => {
    const { a } = await crearDosEmpresas(conexion);
    const relaciones = await crearRelacionesCliente(conexion, a.empresa, a.membresia);
    for (const [tabla, campo, valor] of [
      ['contacto', 'nombre', '   '],
      ['contacto', 'nombre', 'a'.repeat(201)],
      ['contacto', 'puesto', '   '],
      ['contacto', 'correo', 'a'.repeat(255)],
      ['contacto', 'telefono', '5500000001'],
      ['contacto', 'whatsapp', '+012345678'],
      ['direccion', 'tipo', 'otra'],
      ['direccion', 'calle', '   '],
      ['direccion', 'num_exterior', 'a'.repeat(41)],
      ['direccion', 'num_interior', 'a'.repeat(41)],
      ['direccion', 'colonia', '   '],
      ['direccion', 'municipio', 'a'.repeat(201)],
      ['direccion', 'estado', '   '],
      ['direccion', 'cp', '1234'],
      ['direccion', 'cp', 'ABCDE'],
      ['direccion', 'referencias', 'a'.repeat(10001)],
      ['etiqueta', 'nombre', '   '],
      ['etiqueta', 'color', 'rojo'],
      ['etiqueta', 'color', '#12345G'],
    ]) {
      assert.ok(tabla && campo && valor);
      const id = relaciones[/** @type {'contacto' | 'direccion' | 'etiqueta'} */ (tabla)];
      await rechazar(conexion, `UPDATE ${tabla} SET ${campo}=$2 WHERE id=$1`, [id, valor], '23514');
    }
  });
});

test('el migrador también respeta RLS de relaciones y todos sus índices empiezan por empresa', async () => {
  await transaccion(async (conexion) => {
    const { a, b } = await crearDosEmpresas(conexion);
    await crearRelacionesCliente(conexion, a.empresa, a.membresia);
    await fijarEmpresa(conexion, b.empresa);
    await crearRelacionesCliente(conexion, b.empresa, b.membresia);
    for (const tabla of ['contacto', 'direccion', 'etiqueta', 'cliente_etiqueta']) {
      assert.deepEqual(
        (await conexion.query(`SELECT DISTINCT empresa_id::text FROM ${tabla}`)).rows,
        [{ empresa_id: b.empresa }],
      );
      const indices = await conexion.query(
        "SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=$1",
        [tabla],
      );
      assert.ok(
        indices.rowCount && indices.rows.every((fila) => fila.indexdef.includes('(empresa_id,')),
      );
    }
    await fijarEmpresa(conexion, '');
    for (const tabla of ['contacto', 'direccion', 'etiqueta', 'cliente_etiqueta']) {
      assert.equal((await conexion.query(`SELECT id FROM ${tabla}`)).rowCount, 0);
    }
  }, 'nucleo_migrator');
});

/**
 * Cada prueba revierte todo lo que escribe; nunca conecta a otra base.
 * @param {(cliente: pg.Client) => Promise<void>} accion
 * @param {'nucleo_app' | 'nucleo_migrator'} rol
 */
async function transaccion(accion, rol = 'nucleo_app') {
  const valores = await cargarEntornoLocal();
  const variable = rol === 'nucleo_app' ? 'DATABASE_URL' : 'DATABASE_MIGRATION_URL';
  const url = validarUrlLocal(valores[variable], rol, 'nucleo_dev');
  url.pathname = '/nucleo_test';
  const cliente = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  try {
    await cliente.connect();
    await cliente.query('BEGIN');
    await accion(cliente);
  } finally {
    await cliente.query('ROLLBACK').catch(() => {});
    await cliente.end();
  }
}

/** @param {pg.Client} db @param {{empresa:string,membresia:string,archivo:string}} datos */
async function crearImportacion(db, datos) {
  const alta = await db.query(
    `INSERT INTO importacion(empresa_id,tipo,archivo_id,creada_por,creado_por)
     VALUES($1,'clientes',$2,$3,$3) RETURNING id::text`,
    [datos.empresa, datos.archivo, datos.membresia],
  );
  const id = String(alta.rows[0].id);
  const error = await db.query(
    `INSERT INTO importacion_error(empresa_id,importacion_id,fila,campo,mensaje,creado_por)
     VALUES($1,$2,2,'correo','Revisa el correo.',$3) RETURNING id::text`,
    [datos.empresa, id, datos.membresia],
  );
  return { importacion: id, importacion_error: String(error.rows[0].id) };
}

test('importaciones y errores aíslan lectura y escritura entre dos empresas', async () => {
  await transaccion(async (db) => {
    const { a, b } = await crearDosEmpresas(db);
    const primero = await crearImportacion(db, a);
    await fijarEmpresa(db, b.empresa);
    const segundo = await crearImportacion(db, b);
    for (const tabla of /** @type {const} */ (['importacion', 'importacion_error'])) {
      assert.deepEqual((await db.query(`SELECT id::text FROM ${tabla}`)).rows, [
        { id: segundo[tabla] },
      ]);
      assert.equal(
        (await db.query(`UPDATE ${tabla} SET eliminado_en=now() WHERE id=$1`, [primero[tabla]]))
          .rowCount,
        0,
      );
    }
    await rechazar(
      db,
      "INSERT INTO importacion(empresa_id,tipo,archivo_id,creada_por) VALUES($1,'clientes',$2,$3)",
      [a.empresa, a.archivo, a.membresia],
      '42501',
    );
    await fijarEmpresa(db, '');
    for (const tabla of ['importacion', 'importacion_error'])
      assert.equal((await db.query(`SELECT id FROM ${tabla}`)).rowCount, 0);
    await rechazar(
      db,
      "INSERT INTO importacion_error(empresa_id,importacion_id,fila,mensaje) VALUES($1,$2,1,'Error sintético')",
      [b.empresa, segundo.importacion],
      '42501',
    );
  });
});

test('importaciones rechazan archivos, autores, errores y actores de otra empresa', async () => {
  await transaccion(async (db) => {
    const { a, b } = await crearDosEmpresas(db);
    const propio = await crearImportacion(db, a);
    await fijarEmpresa(db, b.empresa);
    const ajeno = await crearImportacion(db, b);
    await fijarEmpresa(db, a.empresa);
    for (const [tabla, campo, id, otro] of [
      ['importacion', 'archivo_id', propio.importacion, b.archivo],
      ['importacion', 'creada_por', propio.importacion, b.membresia],
      ['importacion', 'creado_por', propio.importacion, b.membresia],
      ['importacion', 'actualizado_por', propio.importacion, b.membresia],
      ['importacion_error', 'importacion_id', propio.importacion_error, ajeno.importacion],
      ['importacion_error', 'creado_por', propio.importacion_error, b.membresia],
      ['importacion_error', 'actualizado_por', propio.importacion_error, b.membresia],
    ])
      await rechazar(db, `UPDATE ${tabla} SET ${campo}=$2 WHERE id=$1`, [id, otro], '23503');
  });
});

test('importación conserva mapeo y no permite totales o estados incoherentes', async () => {
  await transaccion(async (db) => {
    const { a } = await crearDosEmpresas(db);
    const ids = await crearImportacion(db, a);
    for (const [columna, valor] of [
      ['tipo', 'ventas'],
      ['estado', 'procesando'],
      ['total_filas', -1],
      ['filas_ok', -1],
      ['filas_error', -1],
      ['filas_ok', 1],
      ['mapeo_columnas', '[]'],
    ])
      await rechazar(
        db,
        `UPDATE importacion SET ${columna}=$2 WHERE id=$1`,
        [ids.importacion, valor],
        '23514',
      );
    await db.query(
      'UPDATE importacion SET total_filas=200,filas_ok=189,filas_error=10 WHERE id=$1',
      [ids.importacion],
    );
    for (const estado of ['validada', 'aplicada'])
      await rechazar(
        db,
        'UPDATE importacion SET estado=$2 WHERE id=$1',
        [ids.importacion, estado],
        '23514',
      );
    const mapeo = { Nombre: 'nombre', Correo: 'correo' };
    await db.query(
      "UPDATE importacion SET filas_ok=190,estado='validada',mapeo_columnas=$2::jsonb WHERE id=$1",
      [ids.importacion, JSON.stringify(mapeo)],
    );
    const r = await db.query(
      'SELECT total_filas,filas_ok,filas_error,mapeo_columnas FROM importacion WHERE id=$1',
      [ids.importacion],
    );
    assert.deepEqual(r.rows[0], {
      total_filas: 200,
      filas_ok: 190,
      filas_error: 10,
      mapeo_columnas: mapeo,
    });
    await rechazar(
      db,
      'UPDATE importacion SET filas_ok=2147483647,filas_error=2147483647 WHERE id=$1',
      [ids.importacion],
      '23514',
    );
  });
});

test('el reporte admite varios errores por fila pero exige fila, campo y mensaje válidos', async () => {
  await transaccion(async (db) => {
    const { a } = await crearDosEmpresas(db);
    const ids = await crearImportacion(db, a);
    for (const [columna, valor] of [
      ['fila', 0],
      ['fila', -1],
      ['campo', ' '],
      ['campo', 'a'.repeat(201)],
      ['mensaje', ' '],
      ['mensaje', 'a'.repeat(10001)],
    ])
      await rechazar(
        db,
        `UPDATE importacion_error SET ${columna}=$2 WHERE id=$1`,
        [ids.importacion_error, valor],
        '23514',
      );
    await db.query(
      "INSERT INTO importacion_error(empresa_id,importacion_id,fila,campo,mensaje) VALUES($1,$2,2,NULL,'Error de fila.')",
      [a.empresa, ids.importacion],
    );
    assert.equal(
      (
        await db.query('SELECT id FROM importacion_error WHERE importacion_id=$1', [
          ids.importacion,
        ])
      ).rowCount,
      2,
    );
  });
});

test('importaciones y errores tienen versión oficial, baja lógica y prohíben borrado físico', async () => {
  await transaccion(async (db) => {
    const { a } = await crearDosEmpresas(db);
    const ids = await crearImportacion(db, a);
    for (const tabla of /** @type {const} */ (['importacion', 'importacion_error'])) {
      const r = await db.query(
        `UPDATE ${tabla} SET version=999,actualizado_en='2000-01-01',eliminado_en=now() WHERE id=$1 RETURNING version,actualizado_en,eliminado_en`,
        [ids[tabla]],
      );
      assert.equal(r.rows[0].version, 2);
      assert.ok(r.rows[0].actualizado_en > new Date('2020-01-01'));
      assert.ok(r.rows[0].eliminado_en);
      await rechazar(db, `DELETE FROM ${tabla} WHERE id=$1`, [ids[tabla]], '42501');
      await rechazar(db, `TRUNCATE ${tabla}`, [], '42501');
    }
  });
});

test('importaciones fuerzan RLS y sus índices comienzan por empresa', async () => {
  await transaccion(async (db) => {
    const nuevas = ['importacion', 'importacion_error'];
    const r = await db.query(
      'SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE relname=ANY($1::text[])',
      [nuevas],
    );
    assert.equal(r.rowCount, 2);
    assert.ok(r.rows.every((f) => f.relrowsecurity && f.relforcerowsecurity));
    const indices = await db.query(
      "SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1::text[])",
      [nuevas],
    );
    assert.ok(indices.rows.length > 2);
    assert.ok(indices.rows.every((f) => f.indexdef.includes('(empresa_id,')));
  });
});

test('exportación aísla lectura y escritura, valida estados y vincula miembros y archivos propios', async () => {
  await transaccion(async (db) => {
    const { a, b } = await crearDosEmpresas(db);
    const expA = await db.query(
      `INSERT INTO exportacion(empresa_id,tipo,solicitada_por,expira_en)
       VALUES($1,'empresa_completa',$2,now() + interval '7 days') RETURNING id::text`,
      [a.empresa, a.membresia],
    );
    const idA = expA.rows[0].id;
    await fijarEmpresa(db, b.empresa);
    const expB = await db.query(
      `INSERT INTO exportacion(empresa_id,tipo,solicitada_por,expira_en)
       VALUES($1,'clientes',$2,now() + interval '7 days') RETURNING id::text`,
      [b.empresa, b.membresia],
    );
    const idB = expB.rows[0].id;
    assert.deepEqual((await db.query('SELECT id::text FROM exportacion')).rows, [{ id: idB }]);
    assert.equal(
      (await db.query("UPDATE exportacion SET estado='lista' WHERE id=$1", [idA])).rowCount,
      0,
    );
    await rechazar(
      db,
      `INSERT INTO exportacion(empresa_id,tipo,solicitada_por,expira_en)
       VALUES($1,'empresa_completa',$2,now() + interval '7 days')`,
      [a.empresa, a.membresia],
      '42501',
    );
    await fijarEmpresa(db, '');
    assert.equal((await db.query('SELECT id FROM exportacion')).rowCount, 0);

    await fijarEmpresa(db, a.empresa);
    await rechazar(
      db,
      `INSERT INTO exportacion(empresa_id,tipo,solicitada_por,archivo_id,expira_en)
       VALUES($1,'clientes',$2,$3,now() + interval '7 days')`,
      [a.empresa, b.membresia, a.archivo],
      '23503',
    );
    await rechazar(
      db,
      `INSERT INTO exportacion(empresa_id,tipo,solicitada_por,archivo_id,expira_en)
       VALUES($1,'clientes',$2,$3,now() + interval '7 days')`,
      [a.empresa, a.membresia, b.archivo],
      '23503',
    );

    for (const tipoInvalido of ['invalido', 'todo', 'usuarios']) {
      await rechazar(
        db,
        'UPDATE exportacion SET tipo=$2 WHERE id=$1',
        [idA, tipoInvalido],
        '23514',
      );
    }
    for (const estadoInvalido of ['invalido', 'procesando', 'en_cola']) {
      await rechazar(
        db,
        'UPDATE exportacion SET estado=$2 WHERE id=$1',
        [idA, estadoInvalido],
        '23514',
      );
    }

    const act = await db.query(
      `UPDATE exportacion SET version=999,actualizado_en='2000-01-01',estado='lista'
       WHERE id=$1 RETURNING version,actualizado_en>creado_en AS posterior`,
      [idA],
    );
    assert.deepEqual(act.rows[0], { version: 2, posterior: true });
    await rechazar(db, 'DELETE FROM exportacion WHERE id=$1', [idA], '42501');
  });
});

/** @param {pg.Client} cliente @param {string} empresa */
async function fijarEmpresa(cliente, empresa) {
  await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresa]);
}

/** @param {pg.Client} cliente @param {string} sql @param {unknown[]} valores @param {string} codigo */
async function rechazar(cliente, sql, valores, codigo) {
  await cliente.query('SAVEPOINT rechazo');
  try {
    await assert.rejects(cliente.query(sql, valores), { code: codigo });
  } finally {
    await cliente.query('ROLLBACK TO SAVEPOINT rechazo');
    await cliente.query('RELEASE SAVEPOINT rechazo');
  }
}

/** @param {pg.Client} cliente @param {string} empresa */
async function crearArchivo(cliente, empresa) {
  const { rows } = await cliente.query(
    `INSERT INTO archivo
    (empresa_id, categoria, nombre_original, mime, tamano_bytes, sha256, ruta_storage)
    VALUES ($1, 'pdf', 'prueba.pdf', 'application/pdf', 12, $2, 'pruebas/sintetico')
    RETURNING id::text`,
    [empresa, '0'.repeat(64)],
  );
  return /** @type {string} */ (rows[0].id);
}

/** @param {pg.Client} cliente */
async function crearDosEmpresas(cliente) {
  /** @type {{ rows: { a: string, b: string, usuario: string }[] }} */
  const ids = await cliente.query(
    'SELECT uuidv7()::text AS a, uuidv7()::text AS b, uuidv7()::text AS usuario',
  );
  const id = ids.rows[0];
  assert.ok(id);
  await cliente.query(
    `INSERT INTO usuario (id, correo, password_hash, nombre)
    VALUES ($1, $2, 'hash-sintetico-sin-password-real', 'Persona de prueba')`,
    [id.usuario, `${id.usuario}@ejemplo.invalid`],
  );
  /** @type {{ empresa: string, membresia: string, rol: string, archivo: string }[]} */
  const empresas = [];
  for (const empresa of [id.a, id.b]) {
    await fijarEmpresa(cliente, empresa);
    await cliente.query(
      `INSERT INTO empresa (id, slug, nombre_comercial)
      VALUES ($1, $2, 'Negocio de prueba')`,
      [empresa, `prueba-${empresa}`],
    );
    const rol = await cliente.query(
      `INSERT INTO rol (empresa_id, clave, nombre, es_sistema)
      VALUES ($1, 'dueno', 'Rol de prueba', false) RETURNING id::text`,
      [empresa],
    );
    const membresia = await cliente.query(
      `INSERT INTO membresia (empresa_id, usuario_id, rol_id)
      VALUES ($1, $2, $3) RETURNING id::text`,
      [empresa, id.usuario, rol.rows[0].id],
    );
    empresas.push({
      empresa,
      membresia: membresia.rows[0].id,
      rol: rol.rows[0].id,
      archivo: await crearArchivo(cliente, empresa),
    });
  }
  const [a, b] = empresas;
  assert.ok(a && b);
  await fijarEmpresa(cliente, a.empresa);
  return { a, b, usuario: id.usuario };
}

test('las migraciones contienen las tablas implementadas y sus extensiones', async () => {
  await transaccion(async (cliente) => {
    const { rows } = await cliente.query(`SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`);
    assert.deepEqual(rows.map((fila) => fila.tablename).sort(), [...tablas].sort());
    const extension = await cliente.query(`SELECT count(*)::int AS total FROM pg_extension
      WHERE extname IN ('citext', 'pg_trgm', 'unaccent')`);
    assert.equal(extension.rows[0].total, 3);
    const funcion = await cliente.query("SELECT f_unaccent('Núcleo MÉXICO') AS texto");
    assert.equal(funcion.rows[0].texto, 'Nucleo MEXICO');
  });
});

test('el rol de aplicación no es dueño ni puede omitir RLS o editar catálogos', async () => {
  await transaccion(async (cliente) => {
    const { rows } = await cliente.query(`SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
      FROM pg_roles WHERE rolname = current_user`);
    assert.deepEqual(rows[0], {
      rolsuper: false,
      rolbypassrls: false,
      rolcreatedb: false,
      rolcreaterole: false,
    });
    const propiedad = await cliente.query(`SELECT count(*)::int AS total FROM pg_class
      WHERE relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)`);
    assert.equal(propiedad.rows[0].total, 0);
    await rechazar(
      cliente,
      "INSERT INTO plan (clave,nombre,precio_mensual_mxn,precio_anual_mxn,orden) VALUES ('gratis','Prueba',0,0,0)",
      [],
      '42501',
    );
    await rechazar(cliente, 'SELECT * FROM _prisma_migrations', [], '42501');
    await rechazar(cliente, 'SELECT habilitar_rls($1::regclass)', ['archivo'], '42501');
  });
});

test('todas las tablas de empresa tienen RLS forzada, índices y trigger de versión', async () => {
  await transaccion(async (cliente) => {
    const resultado = await cliente.query(
      `SELECT relname, relrowsecurity, relforcerowsecurity
      FROM pg_class WHERE relname = ANY($1::text[]) AND relnamespace = 'public'::regnamespace`,
      [
        [
          ...negocios,
          ...privacidadVersionada,
          ...privadosSinVersion,
          'config_cobranza',
          'recordatorio_cobro',
          'notificacion',
          'pago',
          'pago_aplicacion',
          'actividad',
          'empresa',
          'rol',
          'impuesto',
          'rol_permiso',
          'aviso_privacidad_version',
        ],
      ],
    );
    assert.equal(
      resultado.rowCount,
      negocios.length + 11 + privacidadVersionada.length + privadosSinVersion.length,
    );
    for (const fila of resultado.rows) {
      assert.equal(fila.relrowsecurity, true);
      assert.equal(fila.relforcerowsecurity, true);
    }
    const triggers = await cliente.query(`SELECT c.relname FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND t.tgname = 'version_actualizada'`);
    // El recibo se versiona; sus aplicaciones son de solo agregado y no se actualizan.
    assert.deepEqual(
      triggers.rows.map((f) => f.relname).sort(),
      [
        ...negocios,
        ...privacidadVersionada,
        'impuesto',
        'pago',
        'config_cobranza',
        'recordatorio_cobro',
        'notificacion',
      ].sort(),
    );
    const indices = await cliente.query(`SELECT tablename FROM pg_indexes
      WHERE indexname LIKE '%_activos_idx' AND schemaname = 'public'`);
    assert.deepEqual(indices.rows.map((f) => f.tablename).sort(), [...negocios].sort());
  });
});

test('RLS aísla SELECT, INSERT, UPDATE y DELETE entre dos empresas', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    const visibles = await cliente.query('SELECT id::text FROM archivo');
    assert.deepEqual(visibles.rows, [{ id: a.archivo }]);
    assert.equal((await cliente.query('SELECT id FROM empresa')).rowCount, 1);
    assert.equal((await cliente.query('SELECT id FROM membresia')).rowCount, 1);
    assert.equal(
      (await cliente.query('UPDATE archivo SET tamano_bytes = 99 WHERE id = $1', [b.archivo]))
        .rowCount,
      0,
    );
    assert.equal(
      (await cliente.query('DELETE FROM archivo WHERE id = $1', [b.archivo])).rowCount,
      0,
    );
    await rechazar(
      cliente,
      `INSERT INTO archivo (empresa_id,categoria,nombre_original,mime,tamano_bytes,sha256,ruta_storage)
      VALUES ($1,'pdf','prueba.pdf','application/pdf',1,$2,'pruebas/rechazado')`,
      [b.empresa, '0'.repeat(64)],
      '42501',
    );
    await rechazar(
      cliente,
      'UPDATE archivo SET empresa_id = $1 WHERE id = $2',
      [b.empresa, a.archivo],
      '42501',
    );
    await fijarEmpresa(cliente, b.empresa);
    assert.deepEqual((await cliente.query('SELECT id::text FROM archivo')).rows, [
      { id: b.archivo },
    ]);
  });
});

test('sin empresa fijada no se ven filas ni se pueden insertar archivos', async () => {
  await transaccion(async (cliente) => {
    const { a } = await crearDosEmpresas(cliente);
    await fijarEmpresa(cliente, '');
    for (const tabla of ['empresa', 'membresia', 'archivo']) {
      assert.equal((await cliente.query(`SELECT id FROM ${tabla}`)).rowCount, 0);
    }
    await rechazar(
      cliente,
      `INSERT INTO archivo (empresa_id,categoria,nombre_original,mime,tamano_bytes,sha256,ruta_storage)
      VALUES ($1,'pdf','prueba.pdf','application/pdf',1,$2,'pruebas/rechazado')`,
      [a.empresa, '0'.repeat(64)],
      '42501',
    );
  });
});

test('las llaves compuestas impiden autoría y logos de otra empresa', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    await rechazar(
      cliente,
      'UPDATE archivo SET creado_por = $1 WHERE id = $2',
      [b.membresia, a.archivo],
      '23503',
    );
    await rechazar(
      cliente,
      'UPDATE empresa SET logo_archivo_id = $1 WHERE id = $2',
      [b.archivo, a.empresa],
      '23503',
    );
    await cliente.query('UPDATE archivo SET creado_por = $1 WHERE id = $2', [
      a.membresia,
      a.archivo,
    ]);
    await cliente.query('UPDATE empresa SET logo_archivo_id = $1 WHERE id = $2', [
      a.archivo,
      a.empresa,
    ]);
  });
});

test('el rol privado de otra empresa no se ve ni se puede asignar', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    assert.equal((await cliente.query('SELECT id FROM rol WHERE id = $1', [b.rol])).rowCount, 0);
    await rechazar(
      cliente,
      'UPDATE membresia SET rol_id = $1 WHERE id = $2',
      [b.rol, a.membresia],
      '23503',
    );
    await rechazar(
      cliente,
      "INSERT INTO rol (clave,nombre,es_sistema) VALUES ('vendedor','Prueba',true)",
      [],
      '42501',
    );
  });
});

test('el trigger controla versión y fecha aunque el cliente envíe otros valores', async () => {
  await transaccion(async (cliente) => {
    const { a } = await crearDosEmpresas(cliente);
    const { rows } = await cliente.query(
      `UPDATE archivo SET tamano_bytes=15,
      version=999, actualizado_en='2000-01-01' WHERE id=$1
      RETURNING version, actualizado_en > creado_en AS posterior`,
      [a.archivo],
    );
    assert.deepEqual(rows[0], { version: 2, posterior: true });
    assert.match(
      a.archivo,
      /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
    await rechazar(
      cliente,
      "UPDATE archivo SET categoria='desconocida' WHERE id=$1",
      [a.archivo],
      '23514',
    );
    await rechazar(
      cliente,
      "INSERT INTO uso_empresa (empresa_id,limite_clave,periodo,valor) VALUES ($1,'clientes','total',-1)",
      [a.empresa],
      '23514',
    );
  });
});

test('los catálogos del sistema no admiten claves duplicadas con empresa nula', async () => {
  await transaccion(async (cliente) => {
    await cliente.query(
      "INSERT INTO rol (clave,nombre,es_sistema) VALUES ('dueno','Prueba',true) ON CONFLICT DO NOTHING",
    );
    await rechazar(
      cliente,
      "INSERT INTO rol (clave,nombre,es_sistema) VALUES ('dueno','Duplicado',true)",
      [],
      '23505',
    );
    await cliente.query(
      "INSERT INTO impuesto (clave,nombre,tipo,tasa) VALUES ('iva_16','IVA de prueba','IVA',0.16) ON CONFLICT DO NOTHING",
    );
    await rechazar(
      cliente,
      "INSERT INTO impuesto (clave,nombre,tipo,tasa) VALUES ('iva_16','Duplicado','IVA',0.16)",
      [],
      '23505',
    );
    await rechazar(
      cliente,
      "INSERT INTO impuesto (clave,nombre,tipo,tasa) VALUES ('iva_8','Sin tasa','IVA',null)",
      [],
      '23514',
    );
  }, 'nucleo_migrator');
});

test('los impuestos propios conservan versión, autoría compuesta y borrado lógico sin DELETE de la API', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    await fijarEmpresa(cliente, a.empresa);
    const alta = await cliente.query(
      `INSERT INTO impuesto(empresa_id,clave,nombre,tipo,tasa,creado_por,actualizado_por)
      VALUES($1,'iva_16','IVA propio sintético','IVA',0.16,$2,$2) RETURNING id,version`,
      [a.empresa, a.membresia],
    );
    const id = alta.rows[0].id;
    assert.equal(alta.rows[0].version, 1);
    const cambio = await cliente.query(
      `UPDATE impuesto SET nombre='Nombre editado',version=999,actualizado_en='2000-01-01'
      WHERE id=$1 RETURNING version,actualizado_en>creado_en AS posterior`,
      [id],
    );
    assert.deepEqual(cambio.rows[0], { version: 2, posterior: true });
    await rechazar(
      cliente,
      'UPDATE impuesto SET actualizado_por=$2 WHERE id=$1',
      [id, b.membresia],
      '23503',
    );
    await rechazar(cliente, 'DELETE FROM impuesto WHERE id=$1', [id], '42501');
    await cliente.query('UPDATE impuesto SET eliminado_en=clock_timestamp() WHERE id=$1', [id]);
    const retirada = await cliente.query(
      'SELECT version,eliminado_en IS NOT NULL AS retirada FROM impuesto WHERE id=$1',
      [id],
    );
    assert.deepEqual(retirada.rows[0], { version: 3, retirada: true });
    await fijarEmpresa(cliente, b.empresa);
    assert.equal((await cliente.query('SELECT id FROM impuesto WHERE id=$1', [id])).rowCount, 0);
    assert.equal(
      (await cliente.query('UPDATE impuesto SET nombre=$2 WHERE id=$1', [id, 'Ajeno'])).rowCount,
      0,
    );
    assert.equal(
      (
        await cliente.query(
          'UPDATE impuesto SET eliminado_en=clock_timestamp() WHERE empresa_id IS NULL',
        )
      ).rowCount,
      0,
    );
  });
});

test('los impuestos globales conservan los metadatos reservados al sistema y los índices de empresa', async () => {
  await transaccion(async (cliente) => {
    await rechazar(
      cliente,
      'UPDATE impuesto SET eliminado_en=clock_timestamp() WHERE empresa_id IS NULL',
      [],
      '23514',
    );
    const privilegios =
      await cliente.query(`SELECT has_table_privilege('nucleo_app','public.impuesto','DELETE') AS borrar,
      has_table_privilege('nucleo_app','public.impuesto','UPDATE') AS editar`);
    assert.deepEqual(privilegios.rows[0], { borrar: false, editar: true });
    const indices = await cliente.query(
      `SELECT indexdef FROM pg_indexes WHERE tablename='impuesto' AND indexname<>'impuesto_pkey'`,
    );
    for (const fila of indices.rows) assert.match(fila.indexdef, /\(empresa_id,/);
    const politica = await cliente.query(
      `SELECT policyname FROM pg_policies WHERE tablename='impuesto' AND policyname='eliminar_propia'`,
    );
    assert.equal(politica.rowCount, 0);
  }, 'nucleo_migrator');
});

test('habilitar_rls es repetible y rechaza tablas que carecen de empresa_id', async () => {
  await transaccion(async (cliente) => {
    await cliente.query("SELECT habilitar_rls('archivo'::regclass)");
    await cliente.query("SELECT habilitar_rls('archivo'::regclass)");
    const { rows } = await cliente.query(
      "SELECT count(*)::int AS total FROM pg_policies WHERE tablename='archivo' AND policyname='aislamiento'",
    );
    assert.equal(rows[0].total, 1);
    await rechazar(cliente, "SELECT habilitar_rls('usuario'::regclass)", [], 'P0001');
  }, 'nucleo_migrator');
});

test('los valores iniciales de registro quedan aislados y sus autores son de la misma empresa', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    const altas = [
      { tabla: 'almacen', campos: 'nombre', valores: "'Principal'" },
      { tabla: 'serie_folio', campos: 'tipo_documento,prefijo', valores: "'cotizacion','COT-'" },
      {
        tabla: 'pipeline_etapa',
        campos: 'nombre,orden,probabilidad,tipo',
        valores: "'Contacto',0,10,'abierta'",
      },
      {
        tabla: 'plantilla_mensaje',
        campos: 'clave,canal,texto',
        valores: "'cobro','whatsapp','Saldo de {{cliente}}'",
      },
    ];
    for (const { tabla, campos, valores } of altas) {
      // Identificadores y valores provienen exclusivamente de la lista fija de la prueba.
      const alta = `INSERT INTO ${tabla} (empresa_id,creado_por,${campos}) VALUES ($1,$2,${valores}) RETURNING id`;
      await rechazar(cliente, alta, [b.empresa, b.membresia], '42501');
      await rechazar(cliente, alta, [a.empresa, b.membresia], '23503');
      const creado = await cliente.query(alta, [a.empresa, a.membresia]);
      await fijarEmpresa(cliente, b.empresa);
      assert.equal(
        (await cliente.query(`SELECT id FROM ${tabla} WHERE id=$1`, [creado.rows[0].id])).rowCount,
        0,
      );
      assert.equal(
        (await cliente.query(`UPDATE ${tabla} SET version=9 WHERE id=$1`, [creado.rows[0].id]))
          .rowCount,
        0,
      );
      assert.equal(
        (await cliente.query(`DELETE FROM ${tabla} WHERE id=$1`, [creado.rows[0].id])).rowCount,
        0,
      );
      await fijarEmpresa(cliente, a.empresa);
    }
  });
});

test('solo hay un almacén principal activo por empresa y las series rechazan números negativos', async () => {
  await transaccion(async (cliente) => {
    const { a } = await crearDosEmpresas(cliente);
    const principal =
      "INSERT INTO almacen (empresa_id,nombre,es_principal) VALUES ($1,'Principal',true)";
    await cliente.query(principal, [a.empresa]);
    await rechazar(cliente, principal, [a.empresa], '23505');
    await cliente.query('UPDATE almacen SET activo=false WHERE empresa_id=$1', [a.empresa]);
    await cliente.query(principal, [a.empresa]);
    for (const numero of [-1, -10]) {
      await rechazar(
        cliente,
        "INSERT INTO serie_folio (empresa_id,tipo_documento,prefijo,ultimo_numero) VALUES ($1,'recibo','REC-',$2)",
        [a.empresa, numero],
        '23514',
      );
    }
    await rechazar(
      cliente,
      "INSERT INTO pipeline_etapa (empresa_id,nombre,orden,probabilidad,tipo) VALUES ($1,'Prueba',0,101,'abierta')",
      [a.empresa],
      '23514',
    );
    await rechazar(
      cliente,
      "INSERT INTO plantilla_mensaje (empresa_id,clave,canal,texto) VALUES ($1,'cobro','sms','Prueba')",
      [a.empresa],
      '23514',
    );
  });
});

test('el consentimiento exige aviso y usuario de la empresa y no permite alterar avisos del sistema', async () => {
  await transaccion(async (cliente) => {
    const { a, b, usuario } = await crearDosEmpresas(cliente);
    const avisos = [];
    for (const empresa of [a.empresa, b.empresa]) {
      await fijarEmpresa(cliente, empresa);
      const aviso = await cliente.query(
        "INSERT INTO aviso_privacidad_version (empresa_id,tipo,version,contenido,vigente_desde) VALUES ($1,'integral','prueba','BORRADOR: requiere revisión de un abogado',now()) RETURNING id",
        [empresa],
      );
      avisos.push(aviso.rows[0].id);
    }
    await fijarEmpresa(cliente, a.empresa);
    const alta =
      "INSERT INTO consentimiento (empresa_id,usuario_id,finalidad,otorgado,aviso_version_id,medio) VALUES ($1,$2,'principal',true,$3,'app')";
    await cliente.query(alta, [a.empresa, usuario, avisos[0]]);
    await rechazar(cliente, alta, [a.empresa, usuario, avisos[1]], '23503');
    await rechazar(cliente, alta, [b.empresa, usuario, avisos[0]], '23503');
    const otro = await cliente.query(
      "INSERT INTO usuario (correo,password_hash,nombre) VALUES ($1,'hash-sintetico','Persona sintética') RETURNING id",
      [`otro-${usuario}@ejemplo.invalid`],
    );
    await rechazar(cliente, alta, [a.empresa, otro.rows[0].id, avisos[0]], '23503');
    await rechazar(
      cliente,
      "INSERT INTO aviso_privacidad_version (tipo,version,contenido,vigente_desde) VALUES ('integral','prueba-global','BORRADOR: requiere revisión de un abogado',now())",
      [],
      '42501',
    );
    assert.equal(
      (await cliente.query('SELECT id FROM aviso_privacidad_version WHERE id=$1', [avisos[1]]))
        .rowCount,
      0,
    );
    await fijarEmpresa(cliente, b.empresa);
    assert.equal((await cliente.query('SELECT id FROM consentimiento')).rowCount, 0);
  });
});

test('el aviso global admite una sola versión por tipo aunque la empresa sea nula', async () => {
  await transaccion(async (cliente) => {
    const sql =
      "INSERT INTO aviso_privacidad_version (tipo,version,contenido,vigente_desde) VALUES ('integral','prueba-rls','BORRADOR: requiere revisión de un abogado',now())";
    await cliente.query(sql);
    await rechazar(cliente, sql, [], '23505');
    await rechazar(
      cliente,
      "INSERT INTO aviso_privacidad_version (tipo,version,contenido,vigente_desde,vigente_hasta) VALUES ('integral','fechas-invalidas','BORRADOR: requiere revisión de un abogado',now(),now()-interval '1 day')",
      [],
      '23514',
    );
  }, 'nucleo_migrator');
});

test('el token de un uso se consume con una actualización atómica y respeta expiración y revocación', async () => {
  await transaccion(async (cliente) => {
    const { usuario } = await crearDosEmpresas(cliente);
    await cliente.query(
      "INSERT INTO auth_token (usuario_id,tipo,token_hash,expira_en) VALUES ($1,'verificar_correo',$2,now()+interval '1 hour')",
      [usuario, 'a'.repeat(64)],
    );
    const consumir = `UPDATE auth_token SET usado_en=clock_timestamp() WHERE token_hash=$1 AND tipo=$2
      AND usado_en IS NULL AND revocado_en IS NULL AND expira_en>clock_timestamp() RETURNING id`;
    assert.equal(
      (await cliente.query(consumir, ['a'.repeat(64), 'restablecer_password'])).rowCount,
      0,
    );
    assert.equal((await cliente.query(consumir, ['a'.repeat(64), 'verificar_correo'])).rowCount, 1);
    assert.equal((await cliente.query(consumir, ['a'.repeat(64), 'verificar_correo'])).rowCount, 0);
    await cliente.query(
      "INSERT INTO auth_token (usuario_id,tipo,token_hash,creado_en,expira_en) VALUES ($1,'verificar_correo',$2,now()-interval '2 hours',now()-interval '1 hour')",
      [usuario, 'b'.repeat(64)],
    );
    assert.equal((await cliente.query(consumir, ['b'.repeat(64), 'verificar_correo'])).rowCount, 0);
    await cliente.query(
      "INSERT INTO auth_token (usuario_id,tipo,token_hash,expira_en,revocado_en) VALUES ($1,'verificar_correo',$2,now()+interval '1 hour',clock_timestamp())",
      [usuario, 'c'.repeat(64)],
    );
    assert.equal((await cliente.query(consumir, ['c'.repeat(64), 'verificar_correo'])).rowCount, 0);
    await rechazar(
      cliente,
      "INSERT INTO auth_token (usuario_id,tipo,token_hash,expira_en) VALUES ($1,'verificar_correo','token-original',now()+interval '1 hour')",
      [usuario],
      '23514',
    );
    await rechazar(
      cliente,
      "INSERT INTO auth_token (usuario_id,tipo,token_hash,expira_en) VALUES ($1,'otro',$2,now()+interval '1 hour')",
      [usuario, 'd'.repeat(64)],
      '23514',
    );
  });
});

test('una sesión usada en rotación siempre queda revocada', async () => {
  await transaccion(async (cliente) => {
    const { a, usuario } = await crearDosEmpresas(cliente);
    const alta = await cliente.query(
      "INSERT INTO sesion (usuario_id,empresa_id,refresh_hash,familia_id,expira_en) VALUES ($1,$2,$3,uuidv7(),now()+interval '30 days') RETURNING id",
      [usuario, a.empresa, 'e'.repeat(64)],
    );
    await rechazar(
      cliente,
      'UPDATE sesion SET usada_en=clock_timestamp() WHERE id=$1',
      [alta.rows[0].id],
      '23514',
    );
    await cliente.query(
      'UPDATE sesion SET usada_en=clock_timestamp(),revocada_en=clock_timestamp() WHERE id=$1',
      [alta.rows[0].id],
    );
  });
});

test('el índice de acceso se mantiene por trigger sin dar escritura directa ni abrir RLS', async () => {
  await transaccion(async (cliente) => {
    const { a, b, usuario } = await crearDosEmpresas(cliente);
    const accesos = await cliente.query(
      'SELECT membresia_id,empresa_id FROM acceso_membresia WHERE usuario_id=$1 ORDER BY empresa_id',
      [usuario],
    );
    assert.deepEqual(
      accesos.rows,
      [
        { membresia_id: a.membresia, empresa_id: a.empresa },
        { membresia_id: b.membresia, empresa_id: b.empresa },
      ].sort((uno, dos) => uno.empresa_id.localeCompare(dos.empresa_id)),
    );
    assert.equal((await cliente.query('SELECT id FROM membresia')).rowCount, 1);
    await rechazar(
      cliente,
      'DELETE FROM acceso_membresia WHERE membresia_id=$1',
      [a.membresia],
      '42501',
    );
    await rechazar(
      cliente,
      'UPDATE acceso_membresia SET empresa_id=$1 WHERE membresia_id=$2',
      [b.empresa, a.membresia],
      '42501',
    );
    await rechazar(cliente, 'SELECT indexar_acceso_membresia()', [], '42501');
    const politica = await cliente.query(
      "SELECT policyname FROM pg_policies WHERE policyname='traslado_acceso'",
    );
    assert.equal(politica.rowCount, 0);
    const funcion = await cliente.query(
      "SELECT proconfig FROM pg_proc WHERE oid='public.indexar_acceso_membresia()'::regprocedure",
    );
    assert.deepEqual(funcion.rows[0].proconfig, ['search_path=pg_catalog, public, pg_temp']);
    // La membresía no tiene dependencias que impidan su baja en esta empresa.
    await cliente.query('DELETE FROM membresia WHERE id=$1', [a.membresia]);
    assert.equal(
      (
        await cliente.query('SELECT membresia_id FROM acceso_membresia WHERE membresia_id=$1', [
          a.membresia,
        ])
      ).rowCount,
      0,
    );
  });
});
