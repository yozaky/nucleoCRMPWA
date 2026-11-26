import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it } from 'vitest';
import { crearId, pipelineEtapaSchema, jsonObjetoSchema } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { ReglasCrmLocales } from './reglas-crm-locales.js';
import { ColaSync } from './cola-sync.js';
import { RepositorioNotas } from './repositorio-notas.js';
import { RepositorioTareas } from './repositorio-tareas.js';
import { RepositorioActividades } from './repositorio-actividades.js';
import { RepositorioOportunidades } from './repositorio-oportunidades.js';
import { RevisionPendientes } from './revision-pendientes.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});
async function confirmar<T extends { id: string; version: number }>(
  p: Awaited<ReturnType<typeof preparar>>,
  datos: T,
  estado: 'ok' | 'duplicada' | 'conflicto' = 'ok',
) {
  const envio = await p.cola.preparar();
  if (!envio) throw new Error('Falta un envío.');
  expect(envio.operaciones).toHaveLength(1);
  const op = envio.operaciones[0]!;
  expect(op.entidad_id).toBe(datos.id);
  await p.cola.confirmar(envio, {
    resultados: [
      {
        op_id: op.op_id,
        entidad: op.entidad,
        entidad_id: datos.id,
        version: datos.version,
        datos: jsonObjetoSchema.parse(datos),
        estado,
        ...(estado === 'conflicto' ? { code: 'VERSION_CONFLICT' } : {}),
      },
    ],
  });
}
async function preparar() {
  const base = new BaseLocal(`crm-escritura-${crearId()}`, {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  });
  bases.push(base);
  const acceso = crearAccesoDiseno();
  const sesion = acceso.sesion()!;
  const datos = new DatosSesion(base);
  const { contexto } = await datos.preparar(sesion.perfil, sesion.suscripcion);
  const padre = await new RepositorioClientes(base, contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const comunes = {
    empresa_id: contexto.empresa_id,
    version: 1,
    creado_en: '2026-10-20T10:00:00Z',
    actualizado_en: '2026-10-20T10:00:00Z',
    creado_por: contexto.membresia_id,
    actualizado_por: contexto.membresia_id,
    eliminado_en: null,
  };
  const etapa = pipelineEtapaSchema.parse({
    ...comunes,
    id: crearId(),
    nombre: 'Contacto',
    orden: 0,
    probabilidad: 10,
    tipo: 'abierta',
  });
  await base.entidad('pipeline_etapa').put({
    empresa_id: contexto.empresa_id,
    id: etapa.id,
    datos: etapa,
    version_servidor: 1,
    revision_local: 0,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  return {
    base,
    datos,
    contexto,
    acceso,
    sesion,
    padre,
    etapa,
    comunes,
    reglas: new ReglasCrmLocales(base, contexto),
    cola: new ColaSync(base, contexto),
  };
}
it('valida referencias al cliente pendiente y rechaza padres cruzados o bloqueados', async () => {
  const p = await preparar();
  expect(await p.reglas.referencias('crm.tareas', p.padre.id)).toEqual([
    { entidad: 'cliente', id: p.padre.id },
  ]);
  await expect(p.reglas.referencias('crm.tareas', crearId())).rejects.toThrow();
  await p.base
    .entidad('cliente')
    .put({ ...p.padre, datos: { ...p.padre.datos, bloqueado_en: new Date().toISOString() } });
  await expect(p.reglas.referencias('crm.tareas', p.padre.id)).rejects.toThrow();
});
it('no permite capturar con plan básico, permiso retirado, huella distinta o sesión cerrada', async () => {
  for (const variante of ['plan', 'permiso', 'huella', 'cerrada']) {
    const p = await preparar();
    if (variante === 'plan')
      await p.datos.preparar(p.sesion.perfil, { ...p.sesion.suscripcion, capacidades: ['crm'] });
    if (variante === 'permiso')
      await p.datos.preparar({ ...p.sesion.perfil, permisos: [] }, p.sesion.suscripcion);
    if (variante === 'huella') await p.base.meta.put({ clave: 'sync:acceso', valor: 'cambiada' });
    if (variante === 'cerrada') await p.datos.limpiar();
    await expect(p.reglas.autorizar('crm.tareas')).rejects.toThrow();
  }
});
it('intersecta alcance propio del cliente y conserva la identidad de las etapas', async () => {
  const p = await preparar();
  expect((await p.reglas.etapa(p.etapa.id)).tipo).toBe('abierta');
  await expect(p.reglas.etapa(crearId())).rejects.toThrow();
  await p.datos.preparar(
    {
      ...p.sesion.perfil,
      permisos: p.sesion.perfil.permisos.map((v) => ({ ...v, alcance: 'propios' })),
    },
    p.sesion.suscripcion,
  );
  await p.base
    .entidad('cliente')
    .put({ ...p.padre, datos: { ...p.padre.datos, responsable_id: crearId() } });
  await expect(p.reglas.autorizar('clientes.editar', p.padre.id)).rejects.toThrow();
});
it('guarda nota y outbox juntas y espera al cliente antes de enviarla', async () => {
  const p = await preparar();
  const repo = new RepositorioNotas(p.base, p.contexto);
  const nota = await repo.crear({
    cliente_id: p.padre.id,
    contenido: 'Nota sin red',
    fijada: false,
  });
  expect(nota).toMatchObject({ estado_sync: 'pendiente', version_servidor: null });
  expect(await p.base.outbox.count()).toBe(2);
  await confirmar(p, p.padre.datos);
  await confirmar(p, nota.datos, 'duplicada');
  expect(await p.base.outbox.count()).toBe(0);
  expect((await repo.obtener(nota.id))?.estado_sync).toBe('sincronizado');
});
it('rechaza notas inválidas o padres bloqueados sin dejar una operación huérfana', async () => {
  const p = await preparar();
  const repo = new RepositorioNotas(p.base, p.contexto);
  await expect(async () =>
    repo.crear({ cliente_id: p.padre.id, contenido: '', fijada: false }),
  ).rejects.toThrow();
  await expect(
    repo.crear({ cliente_id: crearId(), contenido: 'Texto', fijada: false }),
  ).rejects.toThrow();
  expect(await p.base.outbox.count()).toBe(1);
  expect(await p.base.entidad('nota').count()).toBe(0);
});
it('agrega tareas propias, conserva recordatorio y confirma sin duplicar el alta', async () => {
  const p = await preparar();
  const repo = new RepositorioTareas(p.base, p.contexto);
  const t = await repo.crear({
    titulo: 'Llamar',
    prioridad: 'alta',
    cliente_id: p.padre.id,
    vence_en: '2026-10-21T18:00:00Z',
    recordar_en: '2026-10-21T17:00:00Z',
  });
  expect(t.datos).toMatchObject({
    asignada_a: p.contexto.membresia_id,
    estado: 'pendiente',
    origen_tipo: 'manual',
  });
  await confirmar(p, p.padre.datos);
  await confirmar(p, t.datos);
  expect(await repo.listar()).toHaveLength(1);
  expect(await p.base.outbox.count()).toBe(0);
});
it('impide asignaciones ajenas con alcance propio y no acepta campos de estado', async () => {
  const p = await preparar();
  const repo = new RepositorioTareas(p.base, p.contexto);
  await p.datos.preparar(
    {
      ...p.sesion.perfil,
      permisos: p.sesion.perfil.permisos.map((v) => ({ ...v, alcance: 'propios' })),
    },
    p.sesion.suscripcion,
  );
  await expect(
    repo.crear({ titulo: 'Ajena', prioridad: 'media', asignada_a: crearId() }),
  ).rejects.toThrow();
  await expect(async () =>
    repo.crear({ titulo: 'Inyectada', prioridad: 'media', estado: 'hecha' }),
  ).rejects.toThrow();
  expect(await p.base.entidad('tarea').count()).toBe(0);
});
it('agrega actividad manual con actor local y adopta la hora oficial al confirmar', async () => {
  const p = await preparar();
  const repo = new RepositorioActividades(p.base, p.contexto);
  const a = await repo.crear(p.padre.id, {
    tipo: 'llamada',
    resumen: 'Se acordó revisar el pedido.',
  });
  expect(a.datos).toMatchObject({
    autor_id: p.contexto.membresia_id,
    ref_tipo: null,
    ref_id: null,
  });
  await confirmar(p, p.padre.datos);
  await confirmar(p, { ...a.datos, ocurrio_en: '2026-10-21T17:00:00Z' });
  expect((await repo.obtener(a.id))?.datos.ocurrio_en).toBe('2026-10-21T17:00:00Z');
  expect(await p.base.outbox.count()).toBe(0);
});
it('no permite falsificar actividad automática ni identidad del autor', async () => {
  const p = await preparar();
  const repo = new RepositorioActividades(p.base, p.contexto);
  for (const campos of [
    { tipo: 'documento', resumen: 'Falso' },
    { tipo: 'llamada', resumen: 'Falso', autor_id: crearId() },
  ])
    await expect(async () => repo.crear(p.padre.id, campos)).rejects.toThrow();
  expect(await p.base.entidad('actividad').count()).toBe(0);
});
it('crea oportunidad en etapa abierta sin red y conserva centavos al confirmar', async () => {
  const p = await preparar();
  const repo = new RepositorioOportunidades(p.base, p.contexto);
  const o = await repo.crear({
    titulo: 'Venta sintética',
    cliente_id: p.padre.id,
    etapa_id: p.etapa.id,
    monto_estimado: '999999999999.99',
  });
  expect(o.datos).toMatchObject({
    responsable_id: p.contexto.membresia_id,
    monto_estimado: '999999999999.99',
    motivo_perdida: null,
    cerrada_en: null,
  });
  await confirmar(p, p.padre.datos);
  await confirmar(p, o.datos);
  expect((await repo.obtener(o.id))?.datos.monto_estimado).toBe('999999999999.99');
});
it('no crea oportunidades en etapa cerrada ni con referencias inválidas', async () => {
  const p = await preparar();
  const repo = new RepositorioOportunidades(p.base, p.contexto);
  await p.base.entidad('pipeline_etapa').put({
    empresa_id: p.contexto.empresa_id,
    id: p.etapa.id,
    datos: { ...p.etapa, tipo: 'ganada' },
    version_servidor: 1,
    revision_local: 0,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  await expect(
    repo.crear({ titulo: 'Venta', cliente_id: p.padre.id, etapa_id: p.etapa.id }),
  ).rejects.toThrow();
  await expect(
    repo.crear({ titulo: 'Venta', cliente_id: crearId(), etapa_id: crearId() }),
  ).rejects.toThrow();
  expect(await p.base.entidad('oportunidad').count()).toBe(0);
});
it('ordena cliente, oportunidad y tarea vinculada, derivando el cliente sin recaptura', async () => {
  const p = await preparar();
  const o = await new RepositorioOportunidades(p.base, p.contexto).crear({
    titulo: 'Venta',
    cliente_id: p.padre.id,
    etapa_id: p.etapa.id,
  });
  const t = await new RepositorioTareas(p.base, p.contexto).crear({
    titulo: 'Seguimiento',
    prioridad: 'media',
    oportunidad_id: o.id,
  });
  expect(t.datos.cliente_id).toBe(p.padre.id);
  await confirmar(p, p.padre.datos);
  await confirmar(p, o.datos);
  await confirmar(p, t.datos);
  expect(await p.base.outbox.count()).toBe(0);
});
it('reconstruye ediciones y movimiento pendientes y actualiza sus versiones en orden', async () => {
  const p = await preparar();
  const repo = new RepositorioOportunidades(p.base, p.contexto);
  const o = await repo.crear({ titulo: 'Inicial', cliente_id: p.padre.id, etapa_id: p.etapa.id });
  const ganada = { ...p.etapa, id: crearId(), tipo: 'ganada' as const, nombre: 'Ganada' };
  await p.base.entidad('pipeline_etapa').put({
    empresa_id: p.contexto.empresa_id,
    id: ganada.id,
    datos: ganada,
    version_servidor: 1,
    revision_local: 0,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  const e = await repo.editar(o.id, { version: 1, titulo: 'Revisada' }, o.revision_local);
  const m = await repo.mover(o.id, { version: 1, etapa_id: ganada.id }, e.revision_local);
  await confirmar(p, p.padre.datos);
  await confirmar(p, o.datos);
  expect((await repo.obtener(o.id))?.datos).toMatchObject({
    titulo: 'Revisada',
    etapa_id: ganada.id,
    cerrada_en: m.datos.cerrada_en,
  });
  await confirmar(p, { ...e.datos, version: 2 });
  expect((await p.base.outbox.toArray())[0]?.base_version).toBe(2);
  await confirmar(p, { ...m.datos, version: 3 });
  const actual = (await repo.obtener(o.id))!;
  const baja = await repo.borrar(o.id, actual.revision_local);
  await confirmar(p, { ...baja.datos, version: 4 });
  expect(await repo.obtener(o.id)).toBeUndefined();
  expect(await p.base.outbox.count()).toBe(0);
});
it('exige motivo de pérdida y revisión vigente sin dejar cambios parciales', async () => {
  const p = await preparar();
  const repo = new RepositorioOportunidades(p.base, p.contexto);
  const o = await repo.crear({ titulo: 'Inicial', cliente_id: p.padre.id, etapa_id: p.etapa.id });
  await p.base.entidad('pipeline_etapa').put({
    empresa_id: p.contexto.empresa_id,
    id: p.etapa.id,
    datos: { ...p.etapa, tipo: 'perdida' },
    version_servidor: 1,
    revision_local: 0,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  await expect(repo.mover(o.id, { version: 1, etapa_id: p.etapa.id }, 1)).rejects.toThrow();
  await expect(repo.editar(o.id, { version: 1, titulo: 'Obsoleta' }, 0)).rejects.toThrow();
  expect(await p.base.outbox.count()).toBe(2);
});
it('conserva el servidor ante un conflicto y no reaplica operaciones dependientes', async () => {
  const p = await preparar();
  const repo = new RepositorioOportunidades(p.base, p.contexto);
  const o = await repo.crear({ titulo: 'Inicial', cliente_id: p.padre.id, etapa_id: p.etapa.id });
  await confirmar(p, p.padre.datos);
  await confirmar(p, o.datos);
  const actual = (await repo.obtener(o.id))!;
  const e = await repo.editar(
    o.id,
    { version: 1, titulo: 'Propuesta privada' },
    actual.revision_local,
  );
  await repo.editar(o.id, { version: 1, monto_estimado: '9.99' }, e.revision_local);
  await confirmar(p, { ...o.datos, titulo: 'Cambió en servidor', version: 2 }, 'conflicto');
  expect((await repo.obtener(o.id))?.datos).toMatchObject({
    titulo: 'Cambió en servidor',
    monto_estimado: null,
  });
  expect(await p.cola.preparar()).toBeNull();
  expect((await p.base.outbox.toArray())[0]?.estado).toBe('error');
});
it.each(['nota', 'tarea', 'actividad', 'oportunidad'] as const)(
  'permite reintentar %s solo ante falla transitoria y sin exponer la propuesta',
  async (entidad) => {
    const p = await preparar();
    const titulo = {
      nota: 'Crear nota',
      tarea: 'Crear tarea',
      actividad: 'Registrar actividad',
      oportunidad: 'Crear posible venta',
    }[entidad];
    if (entidad === 'nota')
      await new RepositorioNotas(p.base, p.contexto).crear({
        cliente_id: p.padre.id,
        contenido: 'Propuesta privada',
        fijada: false,
      });
    if (entidad === 'tarea')
      await new RepositorioTareas(p.base, p.contexto).crear({
        titulo: 'Propuesta privada',
        prioridad: 'media',
        cliente_id: p.padre.id,
      });
    if (entidad === 'actividad')
      await new RepositorioActividades(p.base, p.contexto).crear(p.padre.id, {
        tipo: 'llamada',
        resumen: 'Propuesta privada',
      });
    if (entidad === 'oportunidad')
      await new RepositorioOportunidades(p.base, p.contexto).crear({
        titulo: 'Propuesta privada',
        cliente_id: p.padre.id,
        etapa_id: p.etapa.id,
      });
    const op = (await p.base.outbox.toArray()).find((f) => f.entidad === entidad)!;
    await p.base.outbox.put({
      ...op,
      estado: 'error',
      intentos: 4,
      incidencia: { tipo: 'transitorio', code: 'SIN_CONEXION', detail: 'Detalle privado' },
    });
    const revision = new RevisionPendientes(p.base, p.contexto);
    const pagina = await revision.listar();
    expect(pagina.filas[0]).toMatchObject({ titulo, reintentable: true });
    expect(JSON.stringify(pagina)).not.toContain('privad');
    expect(await revision.reintentar(op.orden!, op.op_id)).toBe(true);
    const reintentada = (await p.base.outbox.get(op.orden!))!;
    expect(reintentada).toMatchObject({ estado: 'pendiente', intentos: 0, op_id: op.op_id });
    await p.base.outbox.put({
      ...op,
      estado: 'error',
      incidencia: { tipo: 'rechazo', code: 'CAPACIDAD_NO_DISPONIBLE', detail: 'No disponible' },
    });
    expect(await revision.reintentar(op.orden!, op.op_id)).toBe(false);
    await p.base.outbox.put({
      ...op,
      estado: 'error',
      incidencia: { tipo: 'transitorio', code: 'SIN_CONEXION', detail: 'Red' },
    });
    await p.datos.preparar({ ...p.sesion.perfil, permisos: [] }, p.sesion.suscripcion);
    expect(await revision.reintentar(op.orden!, op.op_id)).toBe(false);
  },
);
it('no reintenta una oportunidad ajena después de cambiar a alcance propio', async () => {
  const p = await preparar();
  const o = await new RepositorioOportunidades(p.base, p.contexto).crear({
    titulo: 'Ajena',
    responsable_id: crearId(),
    cliente_id: p.padre.id,
    etapa_id: p.etapa.id,
  });
  const op = (await p.base.outbox.toArray()).find((f) => f.entidad === 'oportunidad')!;
  await p.base.outbox.put({
    ...op,
    estado: 'error',
    incidencia: { tipo: 'transitorio', code: 'SIN_CONEXION', detail: 'Red' },
  });
  await p.datos.preparar(
    {
      ...p.sesion.perfil,
      permisos: p.sesion.perfil.permisos.map((v) => ({ ...v, alcance: 'propios' })),
    },
    p.sesion.suscripcion,
  );
  await p.base.entidad('cliente').put(p.padre);
  await p.base.entidad('oportunidad').put(o);
  expect(await new RevisionPendientes(p.base, p.contexto).reintentar(op.orden!, op.op_id)).toBe(
    false,
  );
});
