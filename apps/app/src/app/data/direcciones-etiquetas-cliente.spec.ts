import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioEtiquetas } from './repositorio-etiquetas.js';
import { RepositorioClienteEtiquetas } from './repositorio-cliente-etiquetas.js';
import {
  DireccionesEtiquetasCliente,
  type ConsultaRelaciones,
} from './direcciones-etiquetas-cliente.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
const consulta: ConsultaRelaciones = {
  direccion: null,
  catalogo: null,
  asignadas: null,
  busqueda: '',
};
const direccion = { tipo: 'entrega', calle: 'Calle sintética', cp: '00123', num_exterior: '12B' };
async function preparar() {
  const base = new BaseLocal(`prueba-direcciones-ui-${crearId()}`, {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  });
  bases.push(base);
  const acceso = crearAccesoDiseno();
  const sesion = acceso.sesion();
  if (!sesion) throw new Error('Faltan datos sintéticos.');
  const { perfil, suscripcion } = structuredClone(sesion);
  const datos = new DatosSesion(base);
  const ambito = await datos.preparar(perfil, suscripcion);
  const clientes = new RepositorioClientes(base, ambito.contexto);
  const cliente = await clientes.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  return {
    base,
    acceso,
    perfil,
    suscripcion,
    datos,
    ambito,
    clientes,
    cliente,
    servicio: new DireccionesEtiquetasCliente(datos, acceso, cliente.id),
  };
}
it('crea, edita y retira una dirección conservando CP con ceros y número alfanumérico', async () => {
  const { servicio } = await preparar();
  await servicio.guardarDireccion(direccion, null);
  const fila = (await servicio.listar(consulta)).direcciones[0];
  if (!fila) throw new Error('Falta dirección.');
  expect(fila.datos).toMatchObject({ cp: '00123', num_exterior: '12B' });
  await servicio.guardarDireccion({ ...direccion, calle: 'Calle editada' }, fila);
  const editada = (await servicio.listar(consulta)).direcciones[0];
  if (!editada) throw new Error('Falta dirección.');
  expect(editada.datos.calle).toBe('Calle editada');
  await servicio.borrarDireccion(editada);
  expect((await servicio.listar(consulta)).direcciones).toEqual([]);
});
it('un padre ajeno y una revisión obsoleta no permiten modificar direcciones', async () => {
  const { servicio, clientes, datos, acceso } = await preparar();
  const otro = await clientes.crear({ tipo: 'persona', nombre: 'Otro cliente', ciclo: 'cliente' });
  const ajeno = new DireccionesEtiquetasCliente(datos, acceso, otro.id);
  await ajeno.guardarDireccion(direccion, null);
  const prestada = (await ajeno.listar(consulta)).direcciones[0];
  if (!prestada) throw new Error('Falta dirección.');
  await expect(servicio.guardarDireccion(direccion, prestada)).rejects.toThrow(
    'La dirección cambió',
  );
  await expect(servicio.borrarDireccion(prestada)).rejects.toThrow('La dirección cambió');
  await ajeno.guardarDireccion({ ...direccion, calle: 'Cambio vigente' }, prestada);
  await expect(ajeno.guardarDireccion(direccion, prestada)).rejects.toThrow('La dirección cambió');
});
it('crear y asignar una etiqueta es atómico y reutiliza el nombre local conocido', async () => {
  const { servicio, base } = await preparar();
  const creada = await servicio.crearYAsignar('Mayoreo');
  await servicio.crearYAsignar('mayoreo');
  expect(await base.entidad('etiqueta').count()).toBe(1);
  expect(await base.entidad('cliente_etiqueta').count()).toBe(1);
  expect((await servicio.listar(consulta)).asignadas[0]?.asociacion.id).toBe(creada.id);
  expect((await base.outbox.toArray()).map((op) => op.tipo)).toEqual([
    'cliente.crear',
    'etiqueta.crear',
    'cliente_etiqueta.asignar',
  ]);
});
it('un fallo de asignación revierte etiqueta nueva, vínculo y sus operaciones', async () => {
  const { servicio, base } = await preparar();
  vi.spyOn(RepositorioClienteEtiquetas.prototype, 'asignar').mockRejectedValueOnce(
    new Error('Fallo sintético de asociación.'),
  );
  await expect(servicio.crearYAsignar('Reversible')).rejects.toThrow('Fallo sintético');
  expect(await base.entidad('etiqueta').count()).toBe(0);
  expect(await base.entidad('cliente_etiqueta').count()).toBe(0);
  expect(await base.outbox.count()).toBe(1);
});
it('reactiva una asociación oficial retirada sin inventar otra identidad', async () => {
  const { servicio, base, ambito } = await preparar();
  const fila = await servicio.crearYAsignar('Frecuente');
  await base.entidad('cliente_etiqueta').delete([ambito.contexto.empresa_id, fila.id]);
  await base.outbox.clear();
  await base.remotos.put({
    empresa_id: ambito.contexto.empresa_id,
    entidad: 'cliente_etiqueta',
    id: fila.id,
    version: 4,
    accion: 'delete',
    datos: null,
    asociacion: { ...fila.datos, version: 4, eliminado_en: '2026-10-19T12:00:00Z' },
  });
  const reactivada = await servicio.asignarEtiqueta(fila.datos.etiqueta_id);
  expect(reactivada.id).toBe(fila.id);
  expect((await base.outbox.toArray())[0]).toMatchObject({
    tipo: 'cliente_etiqueta.reactivar',
    base_version: 4,
  });
});
it('no reasigna una baja local sin versión oficial ni modifica asociaciones de otro padre', async () => {
  const { servicio, datos, acceso, clientes, base } = await preparar();
  const fila = await servicio.crearYAsignar('Pendiente');
  const asignada = (await servicio.listar(consulta)).asignadas[0];
  if (!asignada) throw new Error('Falta etiqueta.');
  const otro = await clientes.crear({ tipo: 'persona', nombre: 'Otro cliente', ciclo: 'cliente' });
  const ajeno = new DireccionesEtiquetasCliente(datos, acceso, otro.id);
  await expect(ajeno.quitarEtiqueta(asignada)).rejects.toThrow();
  await servicio.quitarEtiqueta(asignada);
  const cantidad = await base.outbox.count();
  await expect(servicio.asignarEtiqueta(fila.datos.etiqueta_id)).rejects.toThrow(
    'Sincroniza la etiqueta',
  );
  expect(await base.outbox.count()).toBe(cantidad);
});
it('pagina direcciones, catálogo y asignaciones y busca etiquetas sin acentos', async () => {
  const { servicio, base, ambito } = await preparar();
  for (let i = 0; i < 51; i++)
    await servicio.guardarDireccion({ ...direccion, calle: `Calle ${i}` }, null);
  const etiquetas = new RepositorioEtiquetas(base, ambito.contexto);
  const filas = [];
  for (let i = 0; i < 52; i++)
    filas.push(await etiquetas.crear({ nombre: i === 51 ? 'México' : `Etiqueta ${i}` }));
  const a = await servicio.listar(consulta);
  const b = await servicio.listar({
    ...consulta,
    direccion: a.siguienteDireccion,
    catalogo: a.siguienteCatalogo,
  });
  expect([
    a.direcciones.length,
    b.direcciones.length,
    a.opciones.length,
    b.opciones.length,
  ]).toEqual([50, 1, 50, 2]);
  for (const e of filas) await servicio.asignarEtiqueta(e.id);
  const primera = await servicio.listar(consulta);
  const segunda = await servicio.listar({ ...consulta, asignadas: primera.siguienteAsignadas });
  expect([primera.asignadas.length, segunda.asignadas.length]).toEqual([50, 2]);
  expect((await servicio.listar({ ...consulta, busqueda: 'mexico' })).asignadas[0]?.nombre).toBe(
    'México',
  );
});
it('caja no consulta relaciones y el alcance propio no puede crear etiquetas del catálogo', async () => {
  const { servicio, acceso, perfil, suscripcion } = await preparar();
  perfil.membresia.rol = 'caja_almacen';
  acceso.confirmar(perfil, suscripcion);
  await expect(servicio.listar(consulta)).rejects.toThrow();
  perfil.membresia.rol = 'vendedor';
  perfil.permisos = [
    { clave: 'clientes.ver', alcance: 'propios' },
    { clave: 'clientes.editar', alcance: 'propios' },
  ];
  acceso.confirmar(perfil, suscripcion);
  await expect(servicio.crearYAsignar('No permitida')).rejects.toThrow(
    'No tienes permiso para crear etiquetas',
  );
});
it('los derechos retirados impiden escribir aunque el adaptador siga abierto', async () => {
  const { servicio, acceso, perfil, suscripcion, datos } = await preparar();
  suscripcion.modo = 'lectura';
  acceso.confirmar(perfil, suscripcion);
  await expect(servicio.guardarDireccion(direccion, null)).rejects.toThrow('Tu acceso cambió');
  await datos.limpiar();
  await expect(servicio.listar(consulta)).rejects.toThrow();
});
