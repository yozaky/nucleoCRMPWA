import { expect, it, vi } from 'vitest';
import { defer, of, type Observable } from 'rxjs';
import { crearId } from 'shared';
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
