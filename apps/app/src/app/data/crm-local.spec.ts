import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { Dexie } from 'dexie';
import { afterEach, expect, it } from 'vitest';
import {
  crearId,
  notaSchema,
  tareaSchema,
  oportunidadSchema,
  plantillaMensajeSchema,
} from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { observarAgenda, type AgendaTareas } from '../features/panel/agenda-tareas.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { CrmLocal } from './crm-local.js';
const bases: BaseLocal[] = [];
const originales = { ...Dexie.dependencies };
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
  Object.assign(Dexie.dependencies, originales);
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal(`crm-${crearId()}`, opciones);
  bases.push(base);
  const acceso = crearAccesoDiseno();
  const s = acceso.sesion()!;
  const datos = new DatosSesion(base);
  const ambito = await datos.preparar(s.perfil, s.suscripcion);
  await base.meta.put({
    clave: 'sync:entidades',
    valor: JSON.stringify(['nota', 'actividad', 'tarea', 'oportunidad', 'pipeline_etapa']),
  });
  const cliente = await new RepositorioClientes(base, ambito.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const comunes = {
    empresa_id: s.perfil.empresa.id,
    creado_en: '2026-10-20T10:00:00Z',
    actualizado_en: '2026-10-20T10:00:00Z',
    creado_por: s.perfil.membresia.id,
    actualizado_por: s.perfil.membresia.id,
    version: 1,
    eliminado_en: null,
  };
  const nota = notaSchema.parse({
    ...comunes,
    id: crearId(),
    cliente_id: cliente.id,
    oportunidad_id: null,
    autor_id: s.perfil.membresia.id,
    contenido: 'Texto <script>literal</script>',
    fijada: false,
  });
  await base.entidad('nota').put({
    empresa_id: nota.empresa_id,
    id: nota.id,
    datos: nota,
    version_servidor: 1,
    revision_local: 0,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  return { base, acceso, datos, cliente, nota, lector: new CrmLocal(datos, acceso) };
}
it('intersecta Hoy, Vencidas y Mías por fecha civil y asignación', async () => {
  const p = await preparar();
  const s = p.acceso.sesion()!;
  const comunes: Record<string, unknown> = { ...p.nota };
  delete comunes['contenido'];
  delete comunes['fijada'];
  delete comunes['autor_id'];
  const guardar = async (vence_en: string, asignada_a = s.perfil.membresia.id) => {
    const t = tareaSchema.parse({
      ...comunes,
      id: crearId(),
      titulo: 'Llamar',
      descripcion: null,
      asignada_a,
      vence_en,
      recordar_en: null,
      prioridad: 'media',
      estado: 'pendiente',
      completada_en: null,
      origen_tipo: 'manual',
      origen_id: null,
    });
    await p.base.entidad('tarea').put({
      empresa_id: t.empresa_id,
      id: t.id,
      datos: t,
      version_servidor: 1,
      revision_local: 0,
      estado_sync: 'sincronizado',
      eliminado_en: null,
    });
    return t;
  };
  const hoy = await guardar('2026-10-21T02:00:00Z');
  const vencida = await guardar('2026-10-20T02:00:00Z');
  await guardar('2026-10-21T02:00:00Z', crearId());
  const filtro = { ahora: '2026-10-21T03:00:00Z' };
  expect(
    (await p.lector.listar('tarea', null, null, { ...filtro, tareas: 'hoy' })).filas,
  ).toHaveLength(2);
  expect(
    (await p.lector.listar('tarea', null, null, { ...filtro, tareas: 'vencidas' })).filas,
  ).toEqual([vencida]);
  expect((await p.lector.listar('tarea', null, null, { ...filtro, tareas: 'mias' })).filas).toEqual(
    [hoy, vencida],
  );
  expect(
    (await p.lector.listar('tarea', null, null, { ...filtro, tareas: 'mias', orden: 'vence_en' }))
      .filas,
  ).toEqual([vencida, hoy]);
  const agenda = () =>
    new Promise<AgendaTareas | null>((resolve, reject) => {
      const sub = observarAgenda(p.datos, p.acceso).subscribe({
        next: (resultado) => {
          sub.unsubscribe();
          resolve(resultado);
        },
        error: reject,
      });
    });
  expect((await agenda())?.porDia.get('2026-10-20')).toHaveLength(2);
  const perfil = structuredClone(s.perfil);
  perfil.membresia.rol = 'vendedor';
  p.acceso.confirmar(perfil, s.suscripcion);
  expect((await p.lector.listar('tarea', null, null, { ...filtro, tareas: 'hoy' })).filas).toEqual([
    hoy,
  ]);
  expect((await agenda())?.porDia.get('2026-10-20')).toEqual([{ tarea: hoy, sinEnviar: false }]);
  p.acceso.confirmar(perfil, { ...s.suscripcion, capacidades: ['crm'] });
  await expect(agenda()).rejects.toThrow('disponibles desde el plan Inicio');
});
it('lee solo notas del padre, conserva texto literal y omite bajas', async () => {
  const p = await preparar();
  expect((await p.lector.listar('nota', p.cliente.id)).filas).toEqual([p.nota]);
  expect((await p.lector.listar('nota', p.cliente.id, p.nota.id)).filas).toEqual([]);
  await p.base
    .entidad('nota')
    .update([p.nota.empresa_id, p.nota.id], { eliminado_en: '2026-10-20T11:00:00Z' });
  expect((await p.lector.listar('nota', p.cliente.id)).filas).toEqual([]);
});
it('oportunidades conservan alcance propio y comparan dinero sin flotantes', async () => {
  const p = await preparar();
  const s = p.acceso.sesion()!;
  const comunes: Record<string, unknown> = { ...p.nota };
  delete comunes['contenido'];
  delete comunes['fijada'];
  delete comunes['autor_id'];
  delete comunes['oportunidad_id'];
  const guardar = async (monto_estimado: string, responsable_id = s.perfil.membresia.id) => {
    const o = oportunidadSchema.parse({
      ...comunes,
      id: crearId(),
      titulo: 'Venta sintética',
      etapa_id: crearId(),
      responsable_id,
      monto_estimado,
      cierre_estimado: null,
      motivo_perdida: null,
      cerrada_en: null,
    });
    await p.base.entidad('oportunidad').put({
      empresa_id: o.empresa_id,
      id: o.id,
      datos: o,
      version_servidor: 1,
      revision_local: 0,
      estado_sync: 'sincronizado',
      eliminado_en: null,
    });
    return o;
  };
  const grande = await guardar('100.00'),
    pequena = await guardar('9.99');
  await guardar('0.01', crearId());
  const perfil = structuredClone(s.perfil);
  perfil.membresia.rol = 'vendedor';
  p.acceso.confirmar(perfil, s.suscripcion);
  expect(
    (await p.lector.listar('oportunidad', null, null, { ordenOportunidades: 'monto_estimado' }))
      .filas,
  ).toEqual([pequena, grande]);
  const suscripcion = structuredClone(s.suscripcion);
  suscripcion.capacidades = ['crm'];
  p.acceso.confirmar(perfil, suscripcion);
  await expect(p.lector.listar('oportunidad', null)).rejects.toThrow('plan Inicio');
});
it('no entrega notas de padre bloqueado ni después de retirar derechos', async () => {
  const p = await preparar();
  await p.base
    .entidad('cliente')
    .where('[empresa_id+id]')
    .equals([p.nota.empresa_id, p.cliente.id])
    .modify((f) => {
      if ('bloqueado_en' in f.datos) f.datos.bloqueado_en = '2026-10-20T11:00:00Z';
    });
  await expect(p.lector.listar('nota', p.cliente.id)).rejects.toThrow('cliente');
  p.acceso.limpiar();
  await expect(p.lector.listar('nota', p.cliente.id)).rejects.toThrow('acceso');
});
it('rechaza un sobre con empresa distinta aunque su índice coincida', async () => {
  const p = await preparar();
  await p.base
    .entidad('nota')
    .where('[empresa_id+id]')
    .equals([p.nota.empresa_id, p.nota.id])
    .modify((f) => {
      f.datos.empresa_id = crearId();
    });
  await expect(p.lector.listar('nota', p.cliente.id)).rejects.toThrow('comprobar');
});
it('solo ofrece plantillas activas de WhatsApp y exige CRM avanzado', async () => {
  const p = await preparar();
  await p.base.meta.put({ clave: 'sync:entidades', valor: JSON.stringify(['plantilla_mensaje']) });
  for (const [canal, activa] of [
    ['whatsapp', true],
    ['correo', true],
    ['whatsapp', false],
  ] as const) {
    const datos = plantillaMensajeSchema.parse({
      id: crearId(),
      empresa_id: p.nota.empresa_id,
      version: 1,
      creado_en: p.nota.creado_en,
      actualizado_en: p.nota.actualizado_en,
      creado_por: p.nota.creado_por,
      actualizado_por: p.nota.actualizado_por,
      eliminado_en: null,
      clave: 'seguimiento',
      canal,
      activa,
      texto: 'Seguimiento de {{cliente.nombre}}',
    });
    await p.base.entidad('plantilla_mensaje').put({
      empresa_id: datos.empresa_id,
      id: datos.id,
      datos,
      version_servidor: 1,
      revision_local: 0,
      estado_sync: 'sincronizado',
      eliminado_en: null,
    });
  }
  expect((await p.lector.listar('plantilla_mensaje', p.cliente.id)).filas).toHaveLength(1);
  const s = p.acceso.sesion()!;
  p.acceso.confirmar(s.perfil, { ...s.suscripcion, capacidades: ['crm'] });
  await expect(p.lector.listar('plantilla_mensaje', p.cliente.id)).rejects.toThrow('plan Inicio');
});
