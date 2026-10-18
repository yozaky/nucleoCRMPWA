import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  cliente,
  controladoresPrueba,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
const { Controller, Post } = requireApi('@nestjs/common');
const { createZodDto, ZodResponse } = requireApi('nestjs-zod');
const { z } = requireApi('zod');
/** @type {typeof import('../apps/api/src/auth/permisos.guard.js')} */
const { Permisos } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/permisos.guard.js')).href
);
/** @type {typeof import('../apps/api/src/planes/cuenta-contra.interceptor.js')} */
const { CuentaContra } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/planes/cuenta-contra.interceptor.js'))
    .href
);
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const moduloLimites = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/planes/limites.service.js')).href
);
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const moduloTenant = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/tenant-context.js')).href
);
const tenant = () => app.get(moduloTenant.TenantContext);
const limites = () => app.get(moduloLimites.LimitesService);
let tamanoPrueba = 1n;
let usuarioInvitado = '';

beforeEach(() => {
  tamanoPrueba = 1n;
  usuarioInvitado = '';
});

/** @param {string} empresa_id @param {string} categoria @param {bigint} tamano_bytes */
function marcador(empresa_id, categoria = 'pdf', tamano_bytes = 0n) {
  return {
    empresa_id,
    categoria,
    nombre_original: 'marcador-sintetico.pdf',
    mime: 'application/pdf',
    tamano_bytes,
    sha256: '0'.repeat(64),
    ruta_storage: 'pruebas/sin-archivo-fisico',
  };
}
function crearMarcador(categoria = 'pdf', tamano = 0n) {
  return tenant().db.archivo.create({
    data: marcador(tenant().sesion.empresa_id, categoria, tamano),
    select: { id: true, empresa_id: true },
  });
}
function crearClientePrueba() {
  return tenant().db.cliente.create({
    data: {
      empresa_id: tenant().sesion.empresa_id,
      tipo: 'persona',
      nombre: 'Cliente sintético de cupo',
    },
    select: { id: true, empresa_id: true },
  });
}
async function crearProductoPrueba() {
  const db = tenant().db;
  const unidad = await db.unidadMedida.findFirstOrThrow({
    orderBy: { id: 'asc' },
    select: { id: true },
  });
  const impuesto = await db.impuesto.findFirstOrThrow({
    where: { empresa_id: null, clave: 'iva_16', eliminado_en: null },
    select: { id: true },
  });
  return db.producto.create({
    data: {
      empresa_id: tenant().sesion.empresa_id,
      tipo: 'producto',
      nombre: 'Producto sintético de cupo',
      unidad_id: unidad.id,
      impuesto_id: impuesto.id,
      precio_venta: '1.00',
      precio_incluye_iva: false,
      controla_inventario: false,
    },
    select: { id: true, empresa_id: true },
  });
}

// Endpoints exclusivos de prueba; usan clientes/productos reales y archivos sintéticos.
class LimitesController {
  crear() {
    return crearClientePrueba();
  }
  async fallar() {
    await crearClientePrueba();
    throw new Error('Falla sintética después de guardar.');
  }
  async invalida() {
    await crearClientePrueba();
    return { estado: 'incorrecto' };
  }
  lote() {
    return limites().ejecutar('clientes', 2n, async () => {
      await tenant().db.cliente.createMany({
        data: Array.from({ length: 2 }, () => ({
          empresa_id: tenant().sesion.empresa_id,
          tipo: 'persona',
          nombre: 'Cliente sintético del lote',
        })),
      });
      return { creados: 2 };
    });
  }
  archivo() {
    return limites().ejecutar('archivos_mb', tamanoPrueba, () =>
      crearMarcador('comprobante', tamanoPrueba),
    );
  }
  async usuario() {
    const rol = await tenant().db.rol.findFirstOrThrow({
      where: { empresa_id: null, clave: 'vendedor' },
      select: { id: true },
    });
    return tenant().db.membresia.create({
      data: {
        empresa_id: tenant().sesion.empresa_id,
        usuario_id: usuarioInvitado,
        rol_id: rol.id,
        alcance_datos: 'propios',
      },
      select: { id: true },
    });
  }
  producto() {
    return crearProductoPrueba();
  }
  async ambos() {
    await crearClientePrueba();
    return crearProductoPrueba();
  }
  async fallarAmbos() {
    await this.ambos();
    throw new Error('Falla sintética después de guardar cliente y producto.');
  }
  async invalidaAmbos() {
    await this.ambos();
    return { estado: 'incorrecto' };
  }
}
Controller('prueba-limites')(LimitesController);
/** @param {string} nombre @param {MethodDecorator[]} decoradores */
function decorar(nombre, decoradores) {
  const descriptor = Object.getOwnPropertyDescriptor(LimitesController.prototype, nombre);
  assert.ok(descriptor);
  for (const decorador of decoradores) decorador(LimitesController.prototype, nombre, descriptor);
}
for (const nombre of ['crear', 'fallar', 'invalida'])
  decorar(nombre, [Post(nombre), Permisos('clientes.editar'), CuentaContra('clientes')]);
class SoloOk extends createZodDto(z.object({ estado: z.literal('ok') })) {}
decorar('invalida', [ZodResponse({ type: SoloOk })]);
decorar('lote', [Post('lote'), Permisos('clientes.editar')]);
decorar('archivo', [Post('archivo'), Permisos('clientes.editar')]);
decorar('usuario', [Post('usuario'), Permisos('usuarios.administrar'), CuentaContra('usuarios')]);
decorar('producto', [Post('producto'), Permisos('clientes.editar'), CuentaContra('productos')]);
for (const nombre of ['ambos', 'fallarAmbos', 'invalidaAmbos'])
  decorar(nombre, [
    Post(nombre),
    Permisos('clientes.editar'),
    CuentaContra('clientes', 'productos'),
  ]);
decorar('invalidaAmbos', [ZodResponse({ type: SoloOk })]);
controladoresPrueba.push(LimitesController);

async function iniciar() {
  const datos = await cuentaVerificada();
  const respuesta = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(respuesta.status, 200);
  const tokens = await respuesta.json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  return { cuenta, tokens };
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
/** @param {string} empresa @param {number} cantidad @param {string} categoria @param {bigint} tamano */
async function sembrar(empresa, cantidad, categoria = 'clientes', tamano = 0n) {
  await enEmpresa(empresa, async () => {
    if (categoria === 'clientes') {
      await cliente.query(
        "INSERT INTO cliente(empresa_id,tipo,nombre) SELECT $1,'persona','Cliente sintético' FROM generate_series(1,$2::int)",
        [empresa, cantidad],
      );
      return;
    }
    if (categoria === 'producto') {
      await cliente.query(
        `INSERT INTO producto(empresa_id,tipo,nombre,unidad_id,impuesto_id,
          precio_venta,precio_incluye_iva,controla_inventario)
        SELECT $1,'producto','Producto sintético',
          (SELECT id FROM unidad_medida ORDER BY id LIMIT 1),
          (SELECT id FROM impuesto WHERE empresa_id IS NULL AND clave='iva_16'),
          1,false,false FROM generate_series(1,$2::int)`,
        [empresa, cantidad],
      );
      return;
    }
    await cliente.query(
      `INSERT INTO archivo (empresa_id,categoria,nombre_original,mime,tamano_bytes,sha256,ruta_storage)
      SELECT $1,$2,'marcador.pdf','application/pdf',$3,$4,'pruebas/sin-archivo-fisico' FROM generate_series(1,$5::int)`,
      [empresa, categoria, tamano.toString(), '0'.repeat(64), cantidad],
    );
  });
}
/** @param {string} empresa @param {string} categoria */
async function contar(empresa, categoria = 'clientes') {
  let total = 0;
  await enEmpresa(empresa, async () => {
    if (categoria === 'clientes') {
      total = (
        await cliente.query(
          'SELECT count(*)::int AS total FROM cliente WHERE empresa_id=$1 AND eliminado_en IS NULL',
          [empresa],
        )
      ).rows[0].total;
      return;
    }
    if (categoria === 'producto') {
      total = (
        await cliente.query(
          'SELECT count(*)::int AS total FROM producto WHERE empresa_id=$1 AND eliminado_en IS NULL',
          [empresa],
        )
      ).rows[0].total;
      return;
    }
    const filas = await cliente.query(
      'SELECT count(*)::int AS total FROM archivo WHERE empresa_id=$1 AND categoria=$2 AND eliminado_en IS NULL',
      [empresa, categoria],
    );
    total = filas.rows[0].total;
  });
  return total;
}
/** @param {string} empresa @param {string} clave @param {number|null} valor */
async function ajustar(empresa, clave, valor) {
  await enEmpresa(empresa, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste (empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'limite',$2,$3 FROM suscripcion WHERE empresa_id=$1 AND eliminado_en IS NULL`,
      [empresa, clave, valor],
    );
  });
}
/** @param {string} token @param {string} ruta @param {Record<string,string>} cabeceras */
function pedir(token, ruta = 'crear', cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/prueba-limites/${ruta}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, ...cabeceras },
  });
}

test('el cliente 31 de Gratis se rechaza con límite, usado y máximo sin crear una fila', async () => {
  const { cuenta, tokens } = await iniciar();
  await sembrar(cuenta.id, 30);
  const respuesta = await pedir(tokens.access_token);
  assert.equal(respuesta.status, 403);
  assert.deepEqual(await respuesta.json(), {
    type: 'about:blank',
    title: 'Límite del plan alcanzado',
    status: 403,
    code: 'LIMITE_DEL_PLAN',
    detail: 'El negocio alcanzó el límite de su plan. Revisa el uso o solicita un cambio de plan.',
    limite: 'clientes',
    usado: 30,
    maximo: 30,
  });
  assert.equal(await contar(cuenta.id), 30);
});

test('seis altas concurrentes compiten por el último lugar y solo una se confirma', async () => {
  const { cuenta, tokens } = await iniciar();
  await sembrar(cuenta.id, 29);
  const respuestas = await Promise.all(Array.from({ length: 6 }, () => pedir(tokens.access_token)));
  assert.equal(respuestas.filter((respuesta) => respuesta.status === 201).length, 1);
  assert.equal(respuestas.filter((respuesta) => respuesta.status === 403).length, 5);
  assert.equal(await contar(cuenta.id), 30);
});

test('un lote se verifica por su tamaño completo antes de guardar', async () => {
  const { cuenta, tokens } = await iniciar();
  await sembrar(cuenta.id, 29);
  assert.equal((await pedir(tokens.access_token, 'lote')).status, 403);
  assert.equal(await contar(cuenta.id), 29);
  await ajustar(cuenta.id, 'clientes', 31);
  assert.equal((await pedir(tokens.access_token, 'lote')).status, 201);
  assert.equal(await contar(cuenta.id), 31);
});

test('los ajustes de cupo se reflejan de inmediato y bajar el máximo conserva las filas', async () => {
  const { cuenta, tokens } = await iniciar();
  await ajustar(cuenta.id, 'clientes', 0);
  assert.equal((await pedir(tokens.access_token)).status, 403);
  await ajustar(cuenta.id, 'clientes', null);
  await sembrar(cuenta.id, 32);
  assert.equal((await pedir(tokens.access_token)).status, 201);
  await ajustar(cuenta.id, 'clientes', 1);
  assert.equal((await pedir(tokens.access_token)).status, 403);
  assert.equal(await contar(cuenta.id), 33);
});

test('un fallo de escritura o serialización revierte la fila y libera el último lugar', async () => {
  const { cuenta, tokens } = await iniciar();
  await sembrar(cuenta.id, 29);
  for (const ruta of ['fallar', 'invalida']) {
    assert.equal((await pedir(tokens.access_token, ruta)).status, 500);
    assert.equal(await contar(cuenta.id), 29);
  }
  assert.equal((await pedir(tokens.access_token)).status, 201);
  assert.equal(await contar(cuenta.id), 30);
});

test('las filas eliminadas no ocupan lugares y un contador cacheado no sustituye al conteo real', async () => {
  const { cuenta, tokens } = await iniciar();
  await sembrar(cuenta.id, 30);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      'UPDATE cliente SET eliminado_en=clock_timestamp() WHERE id=(SELECT id FROM cliente WHERE empresa_id=$1 LIMIT 1)',
      [cuenta.id],
    );
    await cliente.query(
      "UPDATE uso_empresa SET valor=999 WHERE empresa_id=$1 AND limite_clave='clientes'",
      [cuenta.id],
    );
  });
  assert.equal((await pedir(tokens.access_token)).status, 201);
  assert.equal(await contar(cuenta.id), 30);
});

test('la empresa llena no bloquea el cupo de otra ni acepta su identificador por cabecera', async () => {
  const a = await iniciar();
  const b = await iniciar();
  await sembrar(a.cuenta.id, 30);
  const respuestas = await Promise.all([
    pedir(a.tokens.access_token, 'crear', { 'X-Empresa-Id': b.cuenta.id }),
    pedir(b.tokens.access_token, 'crear', { 'X-Empresa-Id': a.cuenta.id }),
  ]);
  assert.deepEqual(
    respuestas.map((respuesta) => respuesta.status),
    [403, 201],
  );
  assert.equal(await contar(a.cuenta.id), 30);
  assert.equal(await contar(b.cuenta.id), 1);
});

test('archivos compara bytes exactos y rechaza un solo byte por encima del máximo', async () => {
  const { cuenta, tokens } = await iniciar();
  await ajustar(cuenta.id, 'archivos_mb', 1);
  await sembrar(cuenta.id, 1, 'comprobante', 999_999n);
  assert.equal((await pedir(tokens.access_token, 'archivo')).status, 201);
  const respuesta = await pedir(tokens.access_token, 'archivo');
  assert.equal(respuesta.status, 403);
  assert.equal((await respuesta.json()).limite, 'archivos_mb');
  assert.equal(await contar(cuenta.id, 'comprobante'), 2);
});

test('un uso de archivos mayor que int32 se informa sin redondeo de punto flotante', async () => {
  const { cuenta, tokens } = await iniciar();
  await sembrar(cuenta.id, 1, 'comprobante', 3_000_000_000_000_001n);
  const respuesta = await pedir(tokens.access_token, 'archivo');
  assert.equal(respuesta.status, 403);
  const cuerpo = await respuesta.json();
  assert.equal(cuerpo.usado, 3_000_000_001);
  assert.equal(cuerpo.maximo, 50);
});

test('usuarios cuenta membresías activas dentro de la misma transacción', async () => {
  const a = await iniciar();
  const b = await iniciar();
  usuarioInvitado = b.cuenta.usuario_id;
  const respuesta = await pedir(a.tokens.access_token, 'usuario');
  assert.equal(respuesta.status, 403);
  assert.equal((await respuesta.json()).limite, 'usuarios');
  await ajustar(a.cuenta.id, 'usuarios', 2);
  assert.equal((await pedir(a.tokens.access_token, 'usuario')).status, 201);
});

test('productos cuenta inactivos, excluye borrados y no usa una proyección cacheada', async () => {
  const { cuenta, tokens } = await iniciar();
  await sembrar(cuenta.id, 30, 'producto');
  await enEmpresa(cuenta.id, async () => {
    await cliente.query('UPDATE producto SET activo=false WHERE empresa_id=$1', [cuenta.id]);
    await cliente.query(
      "UPDATE uso_empresa SET valor=0 WHERE empresa_id=$1 AND limite_clave='productos'",
      [cuenta.id],
    );
  });
  const llena = await pedir(tokens.access_token, 'producto');
  assert.equal(llena.status, 403);
  const rechazo = await llena.json();
  assert.equal(rechazo.code, 'LIMITE_DEL_PLAN');
  assert.equal(rechazo.limite, 'productos');
  assert.equal(rechazo.usado, 30);
  assert.equal(rechazo.maximo, 30);
  assert.equal(await contar(cuenta.id, 'producto'), 30);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      'UPDATE producto SET eliminado_en=clock_timestamp() WHERE id=(SELECT id FROM producto WHERE empresa_id=$1 LIMIT 1)',
      [cuenta.id],
    );
    await cliente.query(
      "UPDATE uso_empresa SET valor=999 WHERE empresa_id=$1 AND limite_clave='productos'",
      [cuenta.id],
    );
  });
  assert.equal((await pedir(tokens.access_token, 'producto')).status, 201);
  assert.equal(await contar(cuenta.id, 'producto'), 30);
});

test('una operación que consume dos cupos verifica ambos antes de guardar', async () => {
  const { cuenta, tokens } = await iniciar();
  await ajustar(cuenta.id, 'productos', 0);
  assert.equal((await pedir(tokens.access_token, 'ambos')).status, 403);
  assert.equal(await contar(cuenta.id), 0);
  assert.equal(await contar(cuenta.id, 'producto'), 0);
  await ajustar(cuenta.id, 'productos', 1);
  assert.equal((await pedir(tokens.access_token, 'ambos')).status, 201);
  assert.equal(await contar(cuenta.id), 1);
  assert.equal(await contar(cuenta.id, 'producto'), 1);
});

test('un fallo de escritura o respuesta revierte los dos cupos y permite volver a usarlos', async () => {
  const { cuenta, tokens } = await iniciar();
  await ajustar(cuenta.id, 'clientes', 1);
  await ajustar(cuenta.id, 'productos', 1);
  for (const ruta of ['fallarAmbos', 'invalidaAmbos']) {
    assert.equal((await pedir(tokens.access_token, ruta)).status, 500);
    assert.equal(await contar(cuenta.id), 0);
    assert.equal(await contar(cuenta.id, 'producto'), 0);
  }
  assert.equal((await pedir(tokens.access_token, 'ambos')).status, 201);
  assert.equal(await contar(cuenta.id), 1);
  assert.equal(await contar(cuenta.id, 'producto'), 1);
});
