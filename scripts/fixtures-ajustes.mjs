import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import {
  authMeRespuestaSchema,
  empresaSuscripcionRespuestaSchema,
  documentosRegistroRespuestaSchema,
} from '../packages/shared/dist/index.js';

export const perfilAjustes = authMeRespuestaSchema.parse({
  usuario: {
    id: '019a0000-0000-7000-8000-000000000001',
    nombre: 'Persona sintética',
    correo: 'ajustes@example.invalid',
    telefono: null,
    idioma: 'es-MX',
  },
  empresa: {
    id: '019a0000-0000-7000-8000-000000000002',
    nombre_comercial: 'Negocio sintético',
    zona_horaria: 'America/Mexico_City',
    moneda: 'MXN',
    permite_stock_negativo: false,
  },
  membresia: { id: '019a0000-0000-7000-8000-000000000003', rol: 'dueno', alcance_datos: 'todos' },
  permisos: [{ clave: 'clientes.ver', alcance: 'todos' }],
});
const suscripcion = empresaSuscripcionRespuestaSchema.parse({
  suscripcion: {
    id: '019a0000-0000-7000-8000-000000000004',
    empresa_id: perfilAjustes.empresa.id,
    estado: 'activa',
    periodicidad: 'mensual',
    inicio_en: '2026-10-01T00:00:00.000Z',
    periodo_actual_fin: '2026-11-01T00:00:00.000Z',
    gracia_hasta: null,
    cancelar_al_final: false,
  },
  estado_efectivo: 'activa',
  modo: 'escritura',
  capacidades: ['crm'],
  plan: {
    id: '019a0000-0000-7000-8000-000000000005',
    clave: 'gratis',
    nombre: 'Gratis',
    precio_mensual_mxn: '0.00',
    precio_anual_mxn: '0.00',
  },
  limites: {
    usuarios: { usado: '1', maximo: 1 },
    clientes: { usado: '0', maximo: 30 },
    productos: { usado: '0', maximo: 30 },
    archivos_mb: { usado: '0', maximo: 50 },
  },
});
const documentos = documentosRegistroRespuestaSchema.parse({
  borrador: true,
  terminos: {
    version: 'prueba-1',
    contenido: 'BORRADOR. Términos sintéticos para comprobar la lectura del documento.',
  },
  encargo: {
    version: 'prueba-1',
    contenido: 'BORRADOR. Encargo sintético de tratamiento de datos.',
  },
  aviso_privacidad: {
    version: 'prueba-1',
    simplificado: 'BORRADOR. Aviso simplificado sintético.',
    integral:
      'BORRADOR. Aviso integral sintético para comprobar su lectura. <script>texto seguro</script>',
  },
});

/** API HTTP sintético de presentación; no sustituye el E2E con PostgreSQL real. */
export async function crearApiAjustesPrueba() {
  const estado = {
    activa: true,
    fallarDocumento: false,
    syncBloqueado: false,
    edicionClientes: false,
    permisosAdicionales: /** @type {import('../packages/shared/dist/index.js').Permiso[]} */ ([]),
    capacidadesAdicionales:
      /** @type {import('../packages/shared/dist/index.js').Capacidad[]} */ ([]),
    cambiosClientes: /** @type {import('../packages/shared/dist/index.js').CambioSync[]} */ ([]),
    rol: /** @type {'dueno' | 'caja_almacen'} */ ('dueno'),
  };
  const api = createServer((peticion, respuesta) => {
    const ruta = new URL(peticion.url ?? '/', 'http://localhost').pathname;
    /** @param {unknown} datos @param {number} [status] */
    const enviar = (datos, status = 200) =>
      respuesta
        .writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify(datos));
    if (ruta === '/api/v1/auth/documentos') {
      if (estado.fallarDocumento) {
        estado.fallarDocumento = false;
        return enviar(
          {
            status: 503,
            code: 'SERVICIO_NO_DISPONIBLE',
            detail: 'No se pudo cargar el documento. Vuelve a intentar.',
          },
          503,
        );
      }
      return enviar(documentos);
    }
    if (!estado.activa)
      return enviar(
        { status: 401, code: 'NO_AUTENTICADO', detail: 'Inicia sesión para continuar.' },
        401,
      );
    if (ruta === '/api/v1/auth/refresh')
      return enviar({ access_token: 'a'.repeat(120), token_type: 'Bearer', expires_in: 900 });
    if (ruta === '/api/v1/auth/logout') {
      estado.activa = false;
      return enviar({ mensaje: 'Sesión cerrada.' });
    }
    if (ruta === '/api/v1/me')
      return enviar({
        ...perfilAjustes,
        membresia: { ...perfilAjustes.membresia, rol: estado.rol },
        permisos: [
          ...perfilAjustes.permisos,
          ...(estado.edicionClientes ? [{ clave: 'clientes.editar', alcance: 'todos' }] : []),
          ...estado.permisosAdicionales.map((clave) => ({ clave, alcance: 'todos' })),
        ],
      });
    const derechos = {
      ...suscripcion,
      capacidades: [...new Set([...suscripcion.capacidades, ...estado.capacidadesAdicionales])],
    };
    if (ruta === '/api/v1/empresa/suscripcion') return enviar(derechos);
    if (estado.syncBloqueado && ruta.startsWith('/api/v1/sync/'))
      return enviar(
        { status: 403, code: 'SIN_PERMISO', detail: 'No tienes permiso para sincronizar.' },
        403,
      );
    if (ruta === '/api/v1/sync/bootstrap' || ruta === '/api/v1/sync/pull') {
      const consulta = new URL(peticion.url ?? '/', 'http://localhost');
      const desde = Number(consulta.searchParams.get('cursor') ?? 0);
      const bootstrap = ruta.endsWith('/bootstrap');
      const pagina = {
        cambios: bootstrap ? estado.cambiosClientes.slice(desde, desde + 50) : [],
        cursor:
          bootstrap && desde + 50 < estado.cambiosClientes.length
            ? null
            : 'checkpoint-sintetico-ajustes',
        siguiente_cursor:
          bootstrap && desde + 50 < estado.cambiosClientes.length ? String(desde + 50) : null,
      };
      return enviar(
        ruta.endsWith('/bootstrap')
          ? {
              ...pagina,
              suscripcion: derechos,
              entidades: [...new Set(['cliente', ...estado.cambiosClientes.map((c) => c.entidad)])],
            }
          : pagina,
      );
    }
    return enviar({ status: 404, code: 'NO_ENCONTRADO', detail: 'No disponible.' }, 404);
  });
  await new Promise((resolve, reject) => {
    api.once('error', reject);
    api.listen(0, '127.0.0.1', () => resolve(undefined));
  });
  const direccion = api.address();
  assert.ok(direccion && typeof direccion !== 'string');
  return {
    origen: `http://127.0.0.1:${direccion.port}`,
    estado,
    cerrar: () =>
      new Promise((resolve, reject) => {
        api.close((error) => (error ? reject(error) : resolve(undefined)));
        api.closeAllConnections();
      }),
  };
}
