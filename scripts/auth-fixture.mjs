import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach } from 'node:test';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import valores from '../apps/api/src/auth/registro-defaults.json' with { type: 'json' };
import { cargarEntornoLocal, RAIZ_REPOSITORIO, validarUrlLocal } from './db-local.mjs';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
const { Test } = requireApi('@nestjs/testing');
const { ConfigService } = requireApi('@nestjs/config');
const empresas = new Set();
const usuarios = new Set();
const ofertas = new Set();
/** @type {import('../apps/api/src/auth/mailer.js').CorreoSalida[]} */
export const correos = [];
/** @type {Array<new (...argumentos: never[]) => object>} */
export const controladoresPrueba = [];
/** @type {Map<Function, unknown>} Proveedores aislados para pruebas; vacío por omisión. */
export const proveedoresPrueba = new Map();
let fallaCorreo = false;
export let origen = '';
let conexion = '';
let conexionLimpieza = '';
/** @type {pg.Client} */
export let cliente;
/** @type {Awaited<ReturnType<typeof import('../apps/api/src/bootstrap.js').crearApi>>} */
export let app;
const modoAnterior = process.env['NODE_ENV'];

before(async () => {
  process.env['NODE_ENV'] = 'test';
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_URL, 'nucleo_app', 'nucleo_dev');
  url.pathname = '/nucleo_test';
  conexion = url.href;
  const migrador = validarUrlLocal(entorno.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
  migrador.pathname = '/nucleo_test';
  conexionLimpieza = migrador.href;
  cliente = new pg.Client({ connectionString: conexion, connectionTimeoutMillis: 5000 });
  await cliente.connect();
});

beforeEach(async () => {
  correos.length = 0;
  fallaCorreo = false;
  /** @type {typeof import('../apps/api/src/app.module.js')} */
  const moduloApp = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/app.module.js')).href
  );
  /** @type {typeof import('../apps/api/src/config/entorno.js')} */
  const config = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/config/entorno.js')).href
  );
  /** @type {typeof import('../apps/api/src/common/prisma.js')} */
  const prisma = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/prisma.js')).href
  );
  /** @type {typeof import('../apps/api/src/auth/mailer.js')} */
  const mail = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/mailer.js')).href
  );
  /** @type {typeof import('../apps/api/src/common/configurar-http.js')} */
  const http = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/configurar-http.js')).href
  );
  const configuracion = new ConfigService(
    config.validarEntorno({
      NODE_ENV: 'test',
      DATABASE_URL: conexion,
      LOG_LEVEL: 'silent',
      JWT_ACCESS_SECRET: 'ab'.repeat(32),
      GOOGLE_CLIENT_ID: 'test-google-client-id.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'GOCSPX-test-client-secret',
    }),
  );
  const proveedor = new prisma.PrismaService(configuracion);
  // La extensión solo registra identificadores generados para revisar y eliminar estas pruebas.
  const observado = proveedor.cliente.$extends({
    query: {
      empresa: {
        async create({ args, query }) {
          const fila = await query(args);
          empresas.add(fila.id);
          return fila;
        },
      },
      usuario: {
        async create({ args, query }) {
          const fila = await query(args);
          usuarios.add(fila.id);
          return fila;
        },
      },
    },
  });
  const constructorModulo = Test.createTestingModule({
    imports: [moduloApp.AppModule],
    controllers: controladoresPrueba,
  })
    .overrideProvider(ConfigService)
    .useValue(configuracion)
    .overrideProvider(prisma.PrismaService)
    .useValue({ cliente: observado, onModuleDestroy: () => proveedor.onModuleDestroy() })
    .overrideProvider(mail.Mailer)
    .useValue({
      /** @param {import('../apps/api/src/auth/mailer.js').CorreoSalida} correo */
      async enviar(correo) {
        if (fallaCorreo) throw new Error('Falla de correo sintética.');
        correos.push(correo);
        return { id: randomUUID() };
      },
    });
  for (const [token, valor] of proveedoresPrueba)
    constructorModulo.overrideProvider(token).useValue(valor);
  const modulo = await constructorModulo.compile();
  app = modulo.createNestApplication({ logger: false, bodyParser: false });
  http.configurarHttp(app);
  await app.listen(0, '127.0.0.1');
  const direccion = /** @type {import('node:net').AddressInfo} */ (app.getHttpServer().address());
  origen = `http://127.0.0.1:${direccion.port}/api/v1/auth`;
});

afterEach(async () => {
  await app?.close();
});

after(async () => {
  try {
    // Solo el migrador de nucleo_test elimina evidencias sintéticas, nunca el rol de la API.
    const limpiador = new pg.Client({
      connectionString: conexionLimpieza,
      connectionTimeoutMillis: 5000,
    });
    try {
      await limpiador.connect();
      await limpiador.query('BEGIN');
      for (const empresa of empresas) {
        await limpiador.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
        await limpiador.query("DELETE FROM nucleo_jobs.job WHERE data->>'empresa_id'=$1", [
          empresa,
        ]);
        await limpiador.query('DELETE FROM bitacora_auditoria WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM intento_pago_stripe WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM titular_facturacion WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM cambio_plan_stripe WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM reversion_cobro_stripe WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM cobro_suscripcion WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM nucleo_jobs.diferencia_saldo WHERE empresa_id=$1', [
          empresa,
        ]);
        await limpiador.query('DELETE FROM nucleo_jobs.diferencia_inventario WHERE empresa_id=$1', [
          empresa,
        ]);
        await limpiador.query('DELETE FROM operacion_sync WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM importacion_error WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM importacion WHERE empresa_id=$1', [empresa]);
        for (const tabla of [
          'exportacion',
          'incidente_seguridad',
          'conservacion_cliente',
          'evento_arco',
          'solicitud_arco',
          'entrega_aviso',
          'notificacion_entrega',
          'aviso_negocio',
          'notificacion',
          'recordatorio_cobro',
          'config_cobranza',
          'pago_aplicacion',
          'pago',
          'nota_venta_partida',
          'nota_venta',
          'pedido_partida',
          'pedido',
          'cotizacion_partida',
          'cotizacion',
          'actividad',
          'nota',
          'tarea',
          'oportunidad',
        ]) {
          await limpiador.query(`DELETE FROM ${tabla} WHERE empresa_id=$1`, [empresa]);
        }
        await limpiador.query('DELETE FROM cliente_etiqueta WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM etiqueta WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM contacto WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM direccion WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM movimiento_inventario WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM existencia WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM producto WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM categoria_producto WHERE empresa_id=$1', [empresa]);
        await limpiador.query('DELETE FROM impuesto WHERE empresa_id=$1', [empresa]);
      }
      await limpiador.query('COMMIT');
    } finally {
      await limpiador.end();
    }
    await cliente.query('BEGIN');
    for (const empresa of empresas) {
      await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
      await cliente.query('DELETE FROM sesion WHERE empresa_id=$1', [empresa]);
      for (const tabla of [
        'consentimiento',
        'cliente',
        'aviso_privacidad_version',
        'invitacion',
        'uso_empresa',
        'archivo',
        'plantilla_mensaje',
        'pipeline_etapa',
        'serie_folio',
        'almacen',
        'suscripcion_ajuste',
        'suscripcion',
        'membresia',
        'rol',
      ]) {
        // Solo tablas de la lista fija e identificadores de las altas de esta ejecución.
        await cliente.query(`DELETE FROM ${tabla} WHERE empresa_id=$1`, [empresa]);
      }
      await cliente.query('DELETE FROM empresa WHERE id=$1', [empresa]);
    }
    await cliente.query('DELETE FROM auth_token WHERE usuario_id=ANY($1::uuid[])', [[...usuarios]]);
    await cliente.query(
      'DELETE FROM push_suscripcion WHERE dispositivo_id IN (SELECT id FROM dispositivo WHERE usuario_id=ANY($1::uuid[]))',
      [[...usuarios]],
    );
    await cliente.query('DELETE FROM dispositivo WHERE usuario_id=ANY($1::uuid[])', [
      [...usuarios],
    ]);
    await cliente.query('DELETE FROM usuario WHERE id=ANY($1::uuid[])', [[...usuarios]]);
    await cliente.query('COMMIT');
    if (ofertas.size) {
      const db = new pg.Client({
        connectionString: conexionLimpieza,
        connectionTimeoutMillis: 5000,
      });
      try {
        await db.connect();
        await db.query('DELETE FROM oferta_suscripcion WHERE id=ANY($1::uuid[])', [[...ofertas]]);
      } finally {
        await db.end();
      }
    }
  } finally {
    await cliente?.end();
    if (modoAnterior === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = modoAnterior;
  }
});

/** @param {{plan: string, version: number, precio: string, periodicidad: 'anual'|'mensual',
 * base: number, impuesto: number, desde: Date, hasta?: Date, entorno?: 'prueba'|'produccion'}} datos */
export async function ofertaSintetica(datos) {
  const db = new pg.Client({ connectionString: conexionLimpieza, connectionTimeoutMillis: 5000 });
  try {
    await db.connect();
    const { rows } = await db.query(
      `INSERT INTO oferta_suscripcion(plan_id,version,precio_externo,proveedor,entorno,periodicidad,
       moneda,importe_base_centavos,impuesto_centavos,monto_centavos,vigente_desde,vigente_hasta)
       SELECT id,$2,$3,'stripe',$4,$5,'MXN',$6,$7,$8,$9,$10 FROM plan WHERE clave=$1 RETURNING id`,
      [
        datos.plan,
        datos.version,
        datos.precio,
        datos.entorno ?? 'prueba',
        datos.periodicidad,
        datos.base,
        datos.impuesto,
        datos.base + datos.impuesto,
        datos.desde,
        datos.hasta ?? null,
      ],
    );
    const id = /** @type {string} */ (rows[0]?.id);
    assert.ok(id);
    ofertas.add(id);
    return id;
  } finally {
    await db.end();
  }
}

export function entrada() {
  return {
    correo: `registro-${randomUUID()}@ejemplo.invalid`,
    password: 'Frase sintética segura 42',
    nombre: 'Persona sintética',
    nombre_empresa: 'Empresa sintética',
    acepta_terminos: true,
    terminos_version: valores.documentos.version,
    acepta_aviso_privacidad: true,
    aviso_privacidad_version: valores.documentos.version,
  };
}

/** @param {string} ruta @param {unknown} datos @param {Record<string,string>} cabeceras */
export function post(ruta, datos, cabeceras = {}) {
  return fetch(`${origen}/${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...cabeceras },
    body: JSON.stringify(datos),
  });
}

/** @param {string} correo */
export async function empresaDelCorreo(correo) {
  for (const empresa of empresas) {
    await cliente.query('BEGIN');
    try {
      await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
      const filas = await cliente.query(
        'SELECT e.id,m.id AS membresia_id,u.id AS usuario_id FROM empresa e JOIN membresia m ON m.empresa_id=e.id JOIN usuario u ON u.id=m.usuario_id WHERE u.correo=$1',
        [correo],
      );
      if (filas.rows[0]) return filas.rows[0];
    } finally {
      await cliente.query('ROLLBACK');
    }
  }
  return undefined;
}

export function tokenDelCorreo() {
  assert.equal(correos.length, 1);
  const enlace = correos[0]?.texto.split('\n').find((linea) => linea.startsWith('http'));
  assert.ok(enlace);
  const url = new URL(enlace);
  assert.equal(url.search, '');
  const token = new URLSearchParams(url.hash.slice(1)).get('token');
  assert.ok(token);
  return token;
}

export { ConfigService };
export function provocarFallaCorreo() {
  fallaCorreo = true;
}

export async function cuentaVerificada() {
  correos.length = 0;
  const datos = entrada();
  assert.equal((await post('registro', datos)).status, 202);
  assert.equal((await post('verificar-correo', { token: tokenDelCorreo() })).status, 200);
  return datos;
}
