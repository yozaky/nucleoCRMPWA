import { expect, it, vi } from 'vitest';
import { defer, of, type Observable } from 'rxjs';
import { crearId, importacionSchema } from 'shared';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import type { ApiClient } from '../../core/api-client.js';
import { ClienteImportaciones } from './cliente-importaciones.js';
const resultado = { formato: 'csv', columnas: ['Nombre'], total_filas: 1 };
function preparar() {
  const acceso = crearAccesoDiseno();
  const request = vi.fn((): Observable<unknown> => of(resultado));
  const blob = vi.fn(() => of(new Blob(['nombre\nCliente sintético\n'])));
  let red = true;
  let transferencia = true;
  const cliente = new ClienteImportaciones(
    acceso,
    { request, blob } as unknown as ApiClient,
    () => red,
    () => transferencia,
  );
  return {
    acceso,
    request,
    blob,
    cliente,
    offline: () => {
      red = false;
    },
    ahorro: () => {
      transferencia = false;
    },
  };
}
const archivo = () =>
  new File(['Nombre\nCliente sintético\n'], 'privado.csv', { type: 'text/csv' });
function validada(t: ReturnType<typeof preparar>) {
  const s = t.acceso.sesion();
  if (!s) throw new Error('Falta sesión sintética.');
  return importacionSchema.parse({
    id: crearId(),
    empresa_id: s.perfil.empresa.id,
    creado_en: '2026-10-19T00:00:00Z',
    actualizado_en: '2026-10-19T00:00:00Z',
    eliminado_en: null,
    creado_por: s.perfil.membresia.id,
    actualizado_por: s.perfil.membresia.id,
    version: 2,
    tipo: 'clientes',
    archivo_id: crearId(),
    estado: 'validada',
    total_filas: 200,
    filas_ok: 190,
    filas_error: 10,
    mapeo_columnas: { Nombre: 'nombre' },
    creada_por: s.perfil.membresia.id,
  });
}
it('aplica con versión conocida y JSON aun con ahorro; no muta la revisión', async () => {
  const t = preparar();
  const i = validada(t);
  const aplicada = { ...i, estado: 'aplicada', version: 3 };
  t.request.mockReturnValue(of(aplicada));
  t.ahorro();
  expect(await t.cliente.aplicar(i)).toEqual(aplicada);
  expect(t.request).toHaveBeenCalledWith(
    'POST',
    `/importaciones/${i.id}/aplicar`,
    expect.anything(),
    { body: { version: 2 }, silenciosa: true },
  );
  expect(i.estado).toBe('validada');
});
it('impide aplicar una revisión sin validar, sin filas o ajena antes de HTTP', async () => {
  const t = preparar();
  const i = validada(t);
  for (const cambio of [{ estado: 'cargada' as const }, { filas_ok: 0 }, { empresa_id: crearId() }])
    await expect(t.cliente.aplicar({ ...i, ...cambio })).rejects.toThrow('Actualiza');
  expect(t.request).not.toHaveBeenCalled();
});
it('no confirma un resultado con id ajeno o que no está aplicado', async () => {
  const t = preparar();
  const i = validada(t);
  for (const r of [{ ...i, estado: 'aplicada', id: crearId() }, i]) {
    t.request.mockReturnValue(of(r));
    await expect(t.cliente.aplicar(i)).rejects.toThrow('confirmar');
  }
});
it('no publica aplicación si la sesión se retira mientras llega la respuesta', async () => {
  const t = preparar();
  const i = validada(t);
  t.request.mockImplementation(() =>
    defer(() => {
      t.acceso.limpiar();
      return of({ ...i, estado: 'aplicada' });
    }),
  );
  await expect(t.cliente.aplicar(i)).rejects.toThrow('acceso');
});
it('no carga mapeos duplicados o costos sin permiso', async () => {
  const t = preparar();
  await expect(
    t.cliente.cargar('clientes', archivo(), { Nombre: 'nombre', Otro: 'nombre' }),
  ).rejects.toThrow();
  const s = t.acceso.sesion();
  if (!s) throw new Error('Falta sesión sintética.');
  t.acceso.confirmar(
    { ...s.perfil, permisos: s.perfil.permisos.filter((p) => p.clave !== 'costos.ver') },
    s.suscripcion,
  );
  await expect(
    t.cliente.cargar('productos', archivo(), {
      Nombre: 'nombre',
      Precio: 'precio_venta',
      Costo: 'costo',
    }),
  ).rejects.toThrow('costos');
  expect(t.request).not.toHaveBeenCalled();
});
it('no publica reporte de otra empresa y permite JSON con ahorro activado', async () => {
  const t = preparar();
  t.ahorro();
  const id = crearId();
  t.request.mockReturnValue(
    of({
      importacion: { id, empresa_id: crearId(), tipo: 'clientes' },
      errores: [],
      trabajo: 'pendiente',
      siguiente_cursor: null,
    }),
  );
  await expect(t.cliente.reporte(id)).rejects.toThrow('empresa');
  expect(t.request).toHaveBeenCalledOnce();
});
it('rechaza muestra de otra importación y enlaces inválidos', async () => {
  const t = preparar();
  await expect(t.cliente.reporte('invalido')).rejects.toThrow('enlace');
  expect(t.request).not.toHaveBeenCalled();
  t.request.mockReturnValue(
    of({ importacion_id: crearId(), muestra: [], muestra_recortada: false }),
  );
  await expect(t.cliente.vistaPrevia(crearId(), 'clientes')).rejects.toThrow('muestra');
});
it('inspecciona con nombre regenerado y recibe solo metadatos', async () => {
  const t = preparar();
  expect(await t.cliente.inspeccionar('clientes', archivo())).toEqual(resultado);
  const llamada = t.request.mock.calls[0] as unknown as [
    string,
    string,
    unknown,
    { body: FormData },
  ];
  expect(llamada[1]).toBe('/importaciones/columnas');
  expect((llamada[3].body.get('archivo') as File).name).toBe('importacion.csv');
  expect(llamada[3].body.get('tipo')).toBe('clientes');
});
it('rechaza vacío, formato no admitido y exceso de tamaño antes de HTTP', async () => {
  const t = preparar();
  for (const f of [
    new File([], 'vacio.csv'),
    new File(['x'], 'foto.png'),
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'grande.xlsx'),
  ])
    await expect(t.cliente.inspeccionar('clientes', f)).rejects.toThrow('Elige');
  expect(t.request).not.toHaveBeenCalled();
});
it('no transfiere sin red, con ahorro, sin permiso o en consulta', async () => {
  for (const caso of ['red', 'ahorro', 'permiso', 'consulta']) {
    const t = preparar();
    if (caso === 'red') t.offline();
    if (caso === 'ahorro') t.ahorro();
    if (caso === 'permiso') t.acceso.limpiar();
    if (caso === 'consulta') {
      const s = t.acceso.sesion();
      if (s) t.acceso.confirmar(s.perfil, { ...s.suscripcion, modo: 'lectura' });
    }
    await expect(t.cliente.inspeccionar('clientes', archivo())).rejects.toThrow();
    expect(t.request).not.toHaveBeenCalled();
  }
});
it('no publica una respuesta que llega después de cambiar de identidad', async () => {
  const t = preparar();
  t.request.mockImplementation(() =>
    defer(() => {
      const s = t.acceso.sesion();
      if (s)
        t.acceso.confirmar(
          { ...s.perfil, usuario: { ...s.perfil.usuario, id: crearId() } },
          s.suscripcion,
        );
      return of(resultado);
    }),
  );
  await expect(t.cliente.inspeccionar('clientes', archivo())).rejects.toThrow('acceso');
});
it('exige permiso de dominio y descarga plantilla autenticada', async () => {
  const t = preparar();
  const s = t.acceso.sesion();
  if (!s) throw new Error('Falta sesión sintética.');
  t.acceso.confirmar(
    { ...s.perfil, permisos: s.perfil.permisos.filter((p) => p.clave !== 'inventario.mover') },
    s.suscripcion,
  );
  await expect(t.cliente.inspeccionar('productos', archivo())).rejects.toThrow('tipo');
  await t.cliente.plantilla('clientes');
  expect(t.blob).toHaveBeenCalledWith('/importaciones/plantillas/clientes');
});
