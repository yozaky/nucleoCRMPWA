import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal, ErrorContextoLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { IntencionInventario } from './intencion-inventario.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
function preparar() {
  const base = new BaseLocal('prueba-datos-sesion', { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(base);
  const acceso = crearAccesoDiseno().sesion();
  if (!acceso) throw new Error('Faltan datos sintéticos.');
  return { base, datos: new DatosSesion(base), ...structuredClone(acceso) };
}

it('abre la identidad comprobada y conserva la referencia del ámbito al renovar sin cambiar derechos', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const a = await datos.preparar(perfil, suscripcion);
  const repo = new RepositorioClientes(base, a.contexto);
  const cliente = await repo.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  suscripcion.limites.clientes.usado = '12';
  const b = await datos.preparar(perfil, suscripcion);
  expect(b).toBe(a);
  expect(datos.vigente(a)).toBe(true);
  expect(await repo.obtener(cliente.id)).toBeTruthy();
  expect(await datos.contarPendientes()).toBe(1);
});
it('perder costos retira físicamente copias e importe pendiente, conservando clave e identidad', async () => {
  const p = preparar(),
    a = await p.datos.preparar(p.perfil, p.suscripcion),
    intenciones = new IntencionInventario(p.base, a.contexto),
    i = await intenciones.preparar({
      tipo: 'entrada',
      entrada: {
        almacen_id: crearId(),
        producto_id: crearId(),
        cantidad: '0.001',
        costo_unitario: '987.65',
        motivo: 'Entrada sintética',
      },
    });
  await p.base.meta.put({ clave: 'inventario:kardex:copia', valor: 'costo sintético 987.65' });
  const b = await p.datos.preparar(
    { ...p.perfil, permisos: p.perfil.permisos.filter((c) => c.clave !== 'costos.ver') },
    p.suscripcion,
  );
  expect(p.datos.vigente(a)).toBe(false);
  expect(await p.base.meta.get('inventario:kardex:copia')).toBeUndefined();
  const pendiente = await new IntencionInventario(p.base, b.contexto).leer();
  expect(pendiente?.clave).toBe(i.clave);
  expect(pendiente?.comando).toEqual({
    ...i.comando,
    entrada: { ...i.comando.entrada, costo_unitario: null },
  });
  expect(JSON.stringify(await p.base.meta.toArray())).not.toContain('987.65');
  expect(await p.base.outbox.count()).toBe(0);
});

it('no guarda perfil, correo, nombre ni credenciales dentro de la huella de derechos', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  await datos.preparar(perfil, suscripcion);
  const persistido = JSON.stringify(await base.meta.toArray());
  expect(persistido).not.toContain(perfil.usuario.correo);
  expect(persistido).not.toContain(perfil.usuario.nombre);
  expect(persistido).not.toContain('access_token');
  expect(persistido).not.toContain('refresh_token');
});

it.each([
  ['límite de 72 horas', 144, null, false, 72],
  ['fin pagado', 24, null, false, 24],
  ['fin de la gracia conocida', 24, 30, false, 30],
  ['fin pagado después de cancelar la renovación', 24, 30, true, 24],
] as const)(
  'conserva lectura y cola al cruzar el %s',
  async (_caso, fin, gracia, cancelada, limite) => {
    const { base, datos, perfil, suscripcion } = preparar();
    const dia = Date.now();
    const reloj = vi.spyOn(Date, 'now').mockReturnValue(dia);
    suscripcion.suscripcion.periodo_actual_fin = new Date(dia + fin * 3600_000).toISOString();
    suscripcion.suscripcion.gracia_hasta = gracia
      ? new Date(dia + gracia * 3600_000).toISOString()
      : null;
    suscripcion.suscripcion.cancelar_al_final = cancelada;
    const ambito = await datos.preparar(perfil, suscripcion);
    const repo = new RepositorioClientes(base, ambito.contexto);
    reloj.mockReturnValue(dia + limite * 3600_000 - 1);
    const cliente = await repo.crear({
      tipo: 'persona',
      nombre: 'Cliente sintético',
      ciclo: 'cliente',
    });
    expect((await datos.restaurarLectura())?.modo).toBe('escritura');
    const cola = await base.outbox.toArray();
    reloj.mockReturnValue(dia + limite * 3600_000);
    expect((await datos.restaurarLectura())?.modo).toBe('lectura');
    await expect(
      repo.crear({ tipo: 'persona', nombre: 'Otro cliente sintético', ciclo: 'cliente' }),
    ).rejects.toThrow('comprobar el acceso');
    expect(await repo.listar()).toHaveLength(1);
    expect(await repo.obtener(cliente.id)).toBeTruthy();
    expect(await base.outbox.toArray()).toEqual(cola);
  },
);

it('mantiene la consulta de copias anteriores hasta volver a comprobar el acceso', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const ambito = await datos.preparar(perfil, suscripcion);
  const clave = 'sesion:lectura';
  const original = await base.meta.get(clave);
  expect(original?.valor).toContain('captura_hasta');
  await base.meta.put({
    clave,
    valor: original?.valor?.replace(/,"captura_hasta":"[^"]+"/, '') ?? null,
  });
  expect((await datos.restaurarLectura())?.modo).toBe('lectura');
  const repo = new RepositorioClientes(base, ambito.contexto);
  await expect(
    repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' }),
  ).rejects.toThrow('comprobar el acceso');
  await datos.preparar(perfil, suscripcion);
  expect(
    await repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' }),
  ).toBeTruthy();
});

it.each(['rol', 'alcance', 'capacidad', 'limite', 'modo'] as const)(
  'un cambio de %s retira lecturas, conserva la cola e invalida el ámbito anterior',
  async (cambio) => {
    const { base, datos, perfil, suscripcion } = preparar();
    const a = await datos.preparar(perfil, suscripcion);
    const repo = new RepositorioClientes(base, a.contexto);
    const cliente = await repo.crear({
      tipo: 'persona',
      nombre: 'Cliente sintético',
      ciclo: 'cliente',
    });
    const cola = await base.outbox.toArray();
    await base.meta.put({ clave: 'sync:cursor', valor: 'anterior' });
    if (cambio === 'rol') perfil.membresia.rol = 'vendedor';
    if (cambio === 'alcance') perfil.membresia.alcance_datos = 'propios';
    if (cambio === 'capacidad') suscripcion.capacidades = [];
    if (cambio === 'limite') suscripcion.limites.clientes.maximo = 7;
    if (cambio === 'modo') suscripcion.modo = 'lectura';
    const b = await datos.preparar(perfil, suscripcion);
    expect(datos.vigente(a)).toBe(false);
    expect(datos.vigente(b)).toBe(true);
    expect(b.revision).toBeGreaterThan(a.revision);
    expect(await repo.obtener(cliente.id)).toBeUndefined();
    expect(await base.outbox.toArray()).toEqual(cola);
    expect(await base.meta.get('sync:cursor')).toBeUndefined();
  },
);

it('otra identidad no adopta ni borra la base previa sin cierre explícito', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const a = await datos.preparar(perfil, suscripcion);
  const repo = new RepositorioClientes(base, a.contexto);
  await repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' });
  perfil.usuario.id = crearId();
  await expect(datos.preparar(perfil, suscripcion)).rejects.toBeInstanceOf(ErrorContextoLocal);
  expect(await datos.contarPendientes()).toBe(1);
  expect(await base.entidad('cliente').count()).toBe(1);
  expect(datos.actual()).toBeNull();
});

it('el cierre invalida en memoria antes de esperar y borra datos, cola, contexto y marcas', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const a = await datos.preparar(perfil, suscripcion);
  await new RepositorioClientes(base, a.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const limpiar = datos.limpiar();
  expect(datos.actual()).toBeNull();
  expect(datos.vigente(a)).toBe(false);
  await limpiar;
  for (const tabla of base.tables) expect(await tabla.count()).toBe(0);
  const b = await datos.preparar(perfil, suscripcion);
  expect(b.contexto.epoca).not.toBe(a.contexto.epoca);
});

it('cambiar de negocio mantiene la cola y el contexto cuando existen cambios pendientes', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const { contexto } = await datos.preparar(perfil, suscripcion);
  await new RepositorioClientes(base, contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente pendiente',
    ciclo: 'cliente',
  });
  await expect(datos.limpiar({ sinPendientes: true })).rejects.toMatchObject({
    code: 'ESTADO_INVALIDO',
  });
  await expect(base.comprobarContexto(contexto)).resolves.toBeUndefined();
  expect(await datos.contarPendientes()).toBe(1);
  expect(await base.entidad('cliente').count()).toBe(1);
});

it('otra pestaña conserva la cola si el contexto del negocio nuevo ya está preparado', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const otraPestana = new DatosSesion(base);
  await otraPestana.preparar(perfil, suscripcion);
  await datos.limpiar({ sinPendientes: true });
  const empresaId = crearId();
  const membresiaId = crearId();
  perfil.empresa.id = empresaId;
  perfil.membresia.id = membresiaId;
  suscripcion.suscripcion.empresa_id = empresaId;
  const { contexto } = await datos.preparar(perfil, suscripcion);
  await new RepositorioClientes(base, contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente de la sesión nueva',
    ciclo: 'cliente',
  });
  await otraPestana.limpiar({
    conservarIdentidad: {
      usuario_id: perfil.usuario.id,
      empresa_id: empresaId,
      membresia_id: membresiaId,
    },
  });
  expect(await otraPestana.contarPendientes()).toBe(1);
  await expect(base.comprobarContexto(contexto)).resolves.toBeUndefined();
});

it('revocar inmediatamente después de pedir apertura impide publicar una sesión tardía', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const abrir = datos.preparar(perfil, suscripcion);
  const limpiar = datos.limpiar();
  await expect(abrir).rejects.toBeInstanceOf(ErrorContextoLocal);
  await limpiar;
  expect(datos.actual()).toBeNull();
  expect(await base.meta.count()).toBe(0);
});

it('la limpieza de seguridad elimina también un contexto persistido corrupto', async () => {
  const { base, datos } = preparar();
  await base.meta.put({ clave: 'contexto', valor: 'invalido-sintetico' });
  await datos.limpiar();
  expect(await base.meta.count()).toBe(0);
});

it('cuenta pendientes guardados aun sin abrir un ámbito de sesión', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const anterior = await new DatosSesion(base).preparar(perfil, suscripcion);
  await new RepositorioClientes(base, anterior.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  expect(datos.actual()).toBeNull();
  expect(await datos.contarPendientes()).toBe(1);
});

it('si falla el cambio de derechos no publica ámbito y revierte la retirada de lecturas', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const anterior = await datos.preparar(perfil, suscripcion);
  await new RepositorioClientes(base, anterior.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const guardar = base.meta.put.bind(base.meta);
  vi.spyOn(base.meta, 'put').mockImplementation((valor) => {
    if (valor.clave === 'sync:acceso') throw new Error('Falla sintética de almacenamiento');
    return guardar(valor);
  });
  suscripcion.modo = 'lectura';
  await expect(datos.preparar(perfil, suscripcion)).rejects.toThrow();
  expect(datos.actual()).toBeNull();
  expect(await base.entidad('cliente').count()).toBe(1);
  expect(await base.outbox.count()).toBe(1);
});

it('restaura lectura tras reabrir IndexedDB sin perfil, sin JWT y sin modificar pendientes', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const anterior = await datos.preparar(perfil, suscripcion);
  const repo = new RepositorioClientes(base, anterior.contexto);
  const cliente = await repo.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const pendientes = await base.outbox.toArray();
  base.close();
  await base.open();
  const nueva = new DatosSesion(base);
  const lectura = await nueva.restaurarLectura();
  expect(lectura).toMatchObject({
    usuario: { id: perfil.usuario.id },
    membresia: perfil.membresia,
  });
  expect(Object.keys(lectura?.usuario ?? {})).toEqual(['id']);
  expect(Object.keys(lectura?.empresa ?? {})).toEqual(['id', 'moneda']);
  expect(nueva.actual()?.contexto).toEqual(anterior.contexto);
  expect(await repo.obtener(cliente.id)).toBeTruthy();
  expect(await base.outbox.toArray()).toEqual(pendientes);
});

it.each([
  'epoca',
  'cuenta',
  'empresa',
  'membresia',
  'huella',
  'perfil',
  'json',
  'sin-contexto',
] as const)('rechaza lectura guardada con %s alterado sin borrar la cola', async (cambio) => {
  const { base, datos, perfil, suscripcion } = preparar();
  const anterior = await datos.preparar(perfil, suscripcion);
  await new RepositorioClientes(base, anterior.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const entrada = await base.meta.get('sesion:lectura');
  const valor = JSON.parse(entrada?.valor ?? 'null');
  if (cambio === 'epoca') valor.epoca = crearId();
  if (cambio === 'cuenta') valor.usuario.id = crearId();
  if (cambio === 'empresa') valor.empresa.id = crearId();
  if (cambio === 'membresia') valor.membresia.id = crearId();
  if (cambio === 'huella') valor.huella = 'otra-huella';
  if (cambio === 'perfil') valor.usuario.correo = perfil.usuario.correo;
  if (cambio === 'sin-contexto') await base.meta.delete('contexto');
  await base.meta.put({
    clave: 'sesion:lectura',
    valor: cambio === 'json' ? '{' : JSON.stringify(valor),
  });
  expect(await datos.restaurarLectura()).toBeNull();
  expect(datos.actual()).toBeNull();
  expect(await datos.contarPendientes()).toBe(1);
});

it.each([-1, 30 * 24 * 60 * 60 * 1000])(
  'no restaura con antigüedad de %s ms',
  async (diferencia) => {
    const { base, datos, perfil, suscripcion } = preparar();
    await datos.preparar(perfil, suscripcion);
    const guardada = JSON.parse((await base.meta.get('sesion:lectura'))?.valor ?? 'null');
    const reloj = vi
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse(guardada.verificada_en) + diferencia);
    expect(await datos.restaurarLectura()).toBeNull();
    expect(datos.actual()).toBeNull();
    reloj.mockRestore();
  },
);

it('una limpieza concurrente impide publicar la lectura restaurada y no crea contexto al reabrir', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  await datos.preparar(perfil, suscripcion);
  const lectura = datos.restaurarLectura();
  const limpiar = datos.limpiar();
  expect(await lectura).toBeNull();
  await limpiar;
  expect(await datos.restaurarLectura()).toBeNull();
  expect(await base.meta.count()).toBe(0);
});

it('una falla al guardar lectura revierte derechos y conserva intacta la copia anterior', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  await datos.preparar(perfil, suscripcion);
  const anterior = await base.meta.toArray();
  const guardar = base.meta.put.bind(base.meta);
  vi.spyOn(base.meta, 'put').mockImplementation((valor) => {
    if (valor.clave === 'sesion:lectura') throw new Error('Falla sintética');
    return guardar(valor);
  });
  suscripcion.modo = 'lectura';
  await expect(datos.preparar(perfil, suscripcion)).rejects.toThrow();
  expect(await base.meta.toArray()).toEqual(anterior);
  expect(datos.actual()).toBeNull();
});
