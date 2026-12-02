import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import {
  crearId,
  clienteSchema,
  type Cliente,
  type EmpresaSuscripcionRespuesta,
  type OperacionPush,
} from 'shared';
import { BaseLocal } from '../data/base-local.js';
import { RepositorioClientes } from '../data/repositorio-clientes.js';
import {
  MotorSync,
  type ControlMotorSync,
  type FaseSync,
  type ProgresoDescargaSync,
} from './motor-sync.js';
import { ApiError } from './api-error.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
async function preparar() {
  const base = new BaseLocal('prueba-motor', { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(base);
  const contexto = await base.iniciar({
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  });
  const repo = new RepositorioClientes(base, contexto);
  const fila = await repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' });
  const plantilla = clienteSchema.parse(fila.datos);
  const servidor = new Map<string, Cliente>();
  const aplicadas = new Map<string, ReturnType<typeof respuestaPush>>();
  const llamadas: string[] = [];
  const fases: FaseSync[] = [];
  const progresos: ProgresoDescargaSync[] = [];
  const estado = { vigente: true, enLinea: true, escritura: true };
  const control: ControlMotorSync = {
    vigente: () => estado.vigente,
    enLinea: () => estado.enLinea,
    permiteEscritura: () => estado.escritura,
    fase: (fase) => fases.push(fase),
    progreso: (progreso) => progresos.push(progreso),
  };
  const suscripcion: EmpresaSuscripcionRespuesta = {
    suscripcion: {
      id: crearId(),
      empresa_id: contexto.empresa_id,
      estado: 'activa',
      periodicidad: 'mensual',
      inicio_en: '2026-10-17T00:00:00Z',
      periodo_actual_fin: null,
      gracia_hasta: null,
      cancelar_al_final: false,
    },
    estado_efectivo: 'activa',
    modo: 'escritura',
    plan: {
      id: crearId(),
      clave: 'gratis',
      nombre: 'Gratis',
      precio_mensual_mxn: '0.00',
      precio_anual_mxn: '0.00',
    },
    capacidades: ['crm'],
    limites: {
      usuarios: { maximo: 1, usado: '1' },
      clientes: { maximo: 30, usado: '1' },
      productos: { maximo: 30, usado: '0' },
      archivos_mb: { maximo: 50, usado: '0' },
    },
  };
  function respuestaPush(op: OperacionPush, datos: Cliente) {
    return {
      op_id: op.op_id,
      entidad: op.entidad,
      entidad_id: op.entidad_id,
      estado: 'ok' as const,
      version: datos.version,
      datos,
    };
  }
  function pagina() {
    return {
      cambios: [...servidor.values()].map((datos) =>
        datos.eliminado_en
          ? {
              entidad: 'cliente',
              accion: 'delete',
              id: datos.id,
              version: datos.version,
              datos: null,
            }
          : { entidad: 'cliente', accion: 'upsert', id: datos.id, version: datos.version, datos },
      ),
      cursor: 'checkpoint-sintetico',
      siguiente_cursor: null,
    };
  }
  function bootstrap() {
    return { ...pagina(), suscripcion, entidades: ['cliente'] };
  }
  const transporte = {
    bootstrap: vi.fn(async (cursor: string | null): Promise<unknown> => {
      llamadas.push(`bootstrap:${cursor ?? ''}`);
      return bootstrap();
    }),
    pull: vi.fn(async (cursor: string): Promise<unknown> => {
      llamadas.push(`pull:${cursor}`);
      return pagina();
    }),
    push: vi.fn(async (operaciones: OperacionPush[]): Promise<unknown> => {
      llamadas.push('push');
      const resultados = operaciones.map((op) => {
        const anterior = aplicadas.get(op.op_id);
        if (anterior) return anterior;
        const filaServidor = servidor.get(op.entidad_id);
        const version = (filaServidor?.version ?? 0) + 1;
        const datos = clienteSchema.parse({
          ...plantilla,
          ...filaServidor,
          ...op.datos,
          id: op.entidad_id,
          version,
          eliminado_en: op.tipo === 'cliente.eliminar' ? '2026-10-17T12:00:00Z' : null,
        });
        servidor.set(datos.id, datos);
        const resultado = respuestaPush(op, datos);
        aplicadas.set(op.op_id, resultado);
        return resultado;
      });
      return { resultados };
    }),
  };
  const motor = new MotorSync(base, contexto, transporte, control);
  return {
    base,
    contexto,
    repo,
    fila,
    plantilla,
    servidor,
    transporte,
    motor,
    estado,
    llamadas,
    fases,
    progresos,
    bootstrap,
    pagina,
  };
}
const sinRed = () => new ApiError(0, 'SIN_CONEXION', 'No se pudo conectar.');

it('ejecuta push, bootstrap y pull con almacenamiento real, sin duplicar el cliente', async () => {
  const { motor, base, repo, fila, servidor, llamadas, fases } = await preparar();
  expect(await motor.sincronizar()).toMatchObject({
    estado: 'completo',
    continuar: false,
    descarga: { tipo: 'bootstrap' },
  });
  expect(llamadas).toEqual(['push', 'bootstrap:', 'pull:checkpoint-sintetico']);
  expect(servidor.size).toBe(1);
  expect(await base.outbox.count()).toBe(0);
  expect((await repo.obtener(fila.id))?.estado_sync).toBe('sincronizado');
  expect(fases).toEqual(['enviando', 'descargando', 'descargando', 'inactivo']);
});

it('envía la outbox aunque la descarga falle con 500 y reintenta solo la descarga', async () => {
  const { motor, base, repo, fila, servidor, transporte } = await preparar();
  transporte.bootstrap.mockRejectedValueOnce(
    new ApiError(500, 'ERROR_INTERNO', 'Falla sintética del servidor.'),
  );
  expect(await motor.sincronizar()).toMatchObject({ estado: 'fallo', reintentar_ms: 2000 });
  expect(await base.outbox.count()).toBe(0);
  expect(servidor.size).toBe(1);
  expect((await repo.obtener(fila.id))?.estado_sync).toBe('sincronizado');
  expect(await motor.sincronizar()).toMatchObject({
    estado: 'completo',
    continuar: false,
    descarga: { tipo: 'bootstrap' },
  });
  expect(transporte.push).toHaveBeenCalledTimes(1);
});

it('un 401 en la descarga detiene el ciclo sin perder lo ya enviado', async () => {
  const { motor, base, servidor, transporte } = await preparar();
  transporte.bootstrap.mockRejectedValueOnce(
    new ApiError(401, 'NO_AUTENTICADO', 'Sesión vencida.'),
  );
  expect(await motor.sincronizar()).toMatchObject({ estado: 'sesion', reintentar_ms: null });
  expect(await base.outbox.count()).toBe(0);
  expect(servidor.size).toBe(1);
});

it('envía crear, editar y borrar en peticiones separadas con versiones causales', async () => {
  const { motor, repo, fila, transporte, base } = await preparar();
  await repo.editar(fila.id, { version: 1, nombre: 'Después' }, 1);
  await repo.borrar(fila.id, 2);
  expect((await motor.sincronizar()).estado).toBe('completo');
  expect(transporte.push.mock.calls.map(([ops]) => ops.map((op) => op.tipo))).toEqual([
    ['cliente.crear'],
    ['cliente.actualizar'],
    ['cliente.eliminar'],
  ]);
  expect(transporte.push.mock.calls.map(([ops]) => ops[0]?.base_version)).toEqual([null, 1, 2]);
  expect(await base.outbox.count()).toBe(0);
  expect(await repo.obtener(fila.id)).toBeUndefined();
});

it('agrupa llamadas concurrentes en un solo ciclo', async () => {
  const { motor, transporte } = await preparar();
  const a = motor.sincronizar();
  const b = motor.sincronizar();
  expect(a).toBe(b);
  await Promise.all([a, b]);
  expect(transporte.bootstrap).toHaveBeenCalledTimes(1);
  expect(transporte.push).toHaveBeenCalledTimes(1);
});

it('si se corta después de aplicar push, repite las mismas operaciones sin duplicar datos', async () => {
  const { motor, transporte, servidor, base } = await preparar();
  const aplicar = transporte.push.getMockImplementation();
  if (!aplicar) throw new Error('Falta el transporte.');
  transporte.push.mockImplementationOnce(async (ops) => {
    await aplicar(ops);
    throw sinRed();
  });
  expect(await motor.sincronizar()).toMatchObject({ estado: 'fallo', reintentar_ms: 2000 });
  expect(servidor.size).toBe(1);
  expect(await base.outbox.count()).toBe(1);
  expect((await motor.sincronizar()).estado).toBe('completo');
  expect(transporte.push.mock.calls[1]).toEqual(transporte.push.mock.calls[0]);
  expect(servidor.size).toBe(1);
  expect(await base.outbox.count()).toBe(0);
});

it.each([
  ['corte de red', sinRed()],
  ['HTTP 500', new ApiError(500, 'ERROR_INTERNO', 'Falla sintética del servidor.')],
])(
  'reanuda la continuación de bootstrap después de %s y conserva la página confirmada',
  async (_tipo, error) => {
    const { motor, transporte, base, bootstrap, plantilla, repo } = await preparar();
    await base.outbox.clear();
    await base.entidad('cliente').clear();
    transporte.bootstrap
      .mockResolvedValueOnce({
        ...bootstrap(),
        cambios: [
          { entidad: 'cliente', accion: 'upsert', id: plantilla.id, version: 1, datos: plantilla },
        ],
        cursor: null,
        siguiente_cursor: 'pagina-dos',
      })
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(bootstrap());
    expect(await motor.sincronizar()).toMatchObject({ estado: 'fallo', reintentar_ms: 2000 });
    expect(await base.meta.get('sync:cursor')).toBeUndefined();
    expect((await repo.obtener(plantilla.id))?.datos.nombre).toBe(plantilla.nombre);
    expect((await motor.sincronizar()).estado).toBe('completo');
    expect(transporte.bootstrap.mock.calls.map(([cursor]) => cursor)).toEqual([
      null,
      'pagina-dos',
      'pagina-dos',
    ]);
  },
);

it('un HTTP 500 durante pull conserva la copia local y reintenta desde el checkpoint', async () => {
  const { motor, base, repo, fila, transporte } = await preparar();
  expect((await motor.sincronizar()).estado).toBe('completo');
  transporte.pull.mockRejectedValueOnce(
    new ApiError(500, 'ERROR_INTERNO', 'Falla sintética del servidor.'),
  );
  expect(await motor.sincronizar()).toMatchObject({ estado: 'fallo', reintentar_ms: 2000 });
  expect((await base.meta.get('sync:cursor'))?.valor).toBe('checkpoint-sintetico');
  expect(await repo.obtener(fila.id)).toBeDefined();
  expect((await motor.sincronizar()).estado).toBe('completo');
  expect(transporte.bootstrap).toHaveBeenCalledExactlyOnceWith(null, expect.any(Function));
  expect(transporte.pull.mock.calls.map(([cursor]) => cursor)).toEqual([
    'checkpoint-sintetico',
    'checkpoint-sintetico',
    'checkpoint-sintetico',
  ]);
});

it('un cursor de otro contexto retira lecturas y rehace bootstrap preservando pendientes por revisar', async () => {
  const { motor, base, transporte, repo, fila } = await preparar();
  await base.meta.put({ clave: 'sync:cursor', valor: 'cursor-anterior' });
  const [op] = await base.outbox.toArray();
  if (!op) throw new Error('Falta la operación.');
  await base.outbox.put({ ...op, estado: 'error' });
  transporte.pull.mockRejectedValueOnce(
    new ApiError(409, 'ESTADO_INVALIDO', 'Inicia una descarga completa.'),
  );
  expect((await motor.sincronizar()).estado).toBe('completo');
  expect(transporte.bootstrap).toHaveBeenCalledTimes(1);
  expect(await base.outbox.count()).toBe(1);
  expect(await repo.obtener(fila.id)).toBeUndefined();
});

it('cancelar el contexto mientras espera push impide confirmar su respuesta tardía', async () => {
  const { motor, transporte, estado, base } = await preparar();
  const aplicar = transporte.push.getMockImplementation();
  if (!aplicar) throw new Error('Falta el transporte.');
  transporte.push.mockImplementationOnce(async (ops) => {
    const respuesta = await aplicar(ops);
    estado.vigente = false;
    return respuesta;
  });
  expect(await motor.sincronizar()).toEqual({ estado: 'cancelado' });
  expect(await base.remotos.count()).toBe(0);
  expect(await base.outbox.count()).toBe(1);
});

it('revocar sesión durante una descarga no escribe en la época nueva', async () => {
  const { motor, transporte, base, contexto, bootstrap, plantilla } = await preparar();
  transporte.bootstrap.mockImplementationOnce(async () => {
    await base.limpiar(contexto);
    await base.iniciar(contexto);
    return {
      ...bootstrap(),
      cambios: [
        { entidad: 'cliente', accion: 'upsert', id: plantilla.id, version: 1, datos: plantilla },
      ],
    };
  });
  expect(await motor.sincronizar()).toEqual({ estado: 'cancelado' });
  expect(await base.remotos.count()).toBe(0);
  expect(await base.entidad('cliente').count()).toBe(0);
});

it('sin permiso de escritura descarga y conserva la cola sin enviarla', async () => {
  const { motor, estado, transporte, base } = await preparar();
  estado.escritura = false;
  expect((await motor.sincronizar()).estado).toBe('completo');
  expect(transporte.push).not.toHaveBeenCalled();
  expect(await base.outbox.count()).toBe(1);
});

it('sin conexión del dispositivo espera el evento de reconexión y no hace peticiones', async () => {
  const { motor, estado, transporte } = await preparar();
  estado.enLinea = false;
  expect(await motor.sincronizar()).toEqual({ estado: 'sin-conexion' });
  expect(transporte.bootstrap).not.toHaveBeenCalled();
  expect(transporte.push).not.toHaveBeenCalled();
});

it.each([
  [401, 'NO_AUTENTICADO', 'sesion', null],
  [426, 'ACTUALIZAR_APP', 'actualizar', null],
  [429, 'LIMITE_DE_PETICIONES', 'limitado', 60_000],
  [403, 'SIN_PERMISO', 'sin-permiso', null],
] as const)(
  'HTTP %s interrumpe sin guardar un rechazo definitivo',
  async (status, code, esperado, espera) => {
    const { motor, transporte, base } = await preparar();
    transporte.push.mockRejectedValueOnce(new ApiError(status, code, 'Error sintético.'));
    expect(await motor.sincronizar()).toMatchObject({ estado: esperado, reintentar_ms: espera });
    expect((await base.outbox.toArray())[0]).toMatchObject({ estado: 'pendiente', intentos: 0 });
    expect((await base.outbox.toArray())[0]?.incidencia).toBeUndefined();
  },
);

it('calcula espera creciente y la reinicia después de un ciclo correcto', async () => {
  const { motor, transporte } = await preparar();
  for (const espera of [2000, 5000, 15_000, 60_000, 60_000]) {
    transporte.bootstrap.mockRejectedValueOnce(sinRed());
    expect(await motor.sincronizar()).toMatchObject({ estado: 'fallo', reintentar_ms: espera });
  }
  expect((await motor.sincronizar()).estado).toBe('completo');
  transporte.pull.mockRejectedValueOnce(sinRed());
  expect(await motor.sincronizar()).toMatchObject({ estado: 'fallo', reintentar_ms: 2000 });
});

it('un error de IndexedDB deja el ciclo detenido sin intentar escribir por la red', async () => {
  const { motor, base, transporte } = await preparar();
  vi.spyOn(base.meta, 'put').mockImplementation(() => {
    throw new Error('Espacio sintético agotado');
  });
  expect(await motor.sincronizar()).toEqual({ estado: 'almacen' });
  expect(transporte.push).not.toHaveBeenCalled();
});

it('una continuación que no avanza se rechaza sin guardar un checkpoint final', async () => {
  const { motor, transporte, base, bootstrap } = await preparar();
  transporte.bootstrap.mockResolvedValue({
    ...bootstrap(),
    cursor: null,
    siguiente_cursor: 'misma-pagina',
  });
  expect(await motor.sincronizar()).toEqual({ estado: 'almacen' });
  expect(transporte.bootstrap).toHaveBeenCalledTimes(2);
  expect(await base.meta.get('sync:cursor')).toBeUndefined();
});

it('cede al pull después de veinte lotes y continúa el resto sin perder la cadena causal', async () => {
  const { motor, repo, fila, transporte, base } = await preparar();
  for (let n = 1; n <= 20; n++)
    await repo.editar(fila.id, { version: 1, nombre: `Edición sintética ${n}` }, n);
  expect(await motor.sincronizar()).toMatchObject({
    estado: 'completo',
    continuar: true,
    descarga: { tipo: 'bootstrap' },
  });
  expect(transporte.push).toHaveBeenCalledTimes(20);
  expect(transporte.pull).toHaveBeenCalledTimes(1);
  expect(await base.outbox.count()).toBe(1);
  expect(await motor.sincronizar()).toMatchObject({
    estado: 'completo',
    continuar: false,
    descarga: { tipo: 'pull' },
  });
  expect(await base.outbox.count()).toBe(0);
  expect((await repo.obtener(fila.id))?.datos.nombre).toBe('Edición sintética 20');
});

it('un rechazo por operación queda para revisión sin detener el pull ni entrar en un ciclo de reenvío', async () => {
  const { motor, transporte, base } = await preparar();
  const [op] = await base.outbox.toArray();
  if (!op) throw new Error('Falta la operación.');
  transporte.push.mockResolvedValueOnce({
    resultados: [
      {
        op_id: op.op_id,
        entidad: op.entidad,
        entidad_id: op.entidad_id,
        estado: 'rechazada',
        code: 'LIMITE_DEL_PLAN',
        detail: 'Se alcanzó el límite de clientes.',
        limite: 'clientes',
        usado: 30,
        maximo: 30,
      },
    ],
  });
  expect(await motor.sincronizar()).toMatchObject({
    estado: 'completo',
    continuar: false,
    descarga: { tipo: 'bootstrap' },
  });
  expect(transporte.push).toHaveBeenCalledTimes(1);
  expect(transporte.pull).toHaveBeenCalledTimes(1);
  expect((await base.outbox.toArray())[0]?.incidencia?.tipo).toBe('rechazo');
});

it('el progreso cuenta filas aplicadas, no recibidas, y el resultado resume la descarga', async () => {
  const { motor, base, servidor, plantilla, progresos } = await preparar();
  await base.outbox.clear();
  servidor.set(plantilla.id, plantilla);
  expect(await motor.sincronizar()).toEqual({
    estado: 'completo',
    continuar: false,
    descarga: { tipo: 'bootstrap', aplicados: 1 },
  });
  expect(progresos[0]).toEqual({ tipo: 'bootstrap', paginas: 0, aplicados: 0 });
  expect(progresos).toContainEqual({ tipo: 'bootstrap', paginas: 1, aplicados: 1 });
  // El pull traslapa la misma fila ya aplicada: cero escrituras, cero aviso.
  expect(progresos).toContainEqual({ tipo: 'pull', paginas: 1, aplicados: 0 });
  expect(await motor.sincronizar()).toEqual({
    estado: 'completo',
    continuar: false,
    descarga: { tipo: 'pull', aplicados: 0 },
  });
});
