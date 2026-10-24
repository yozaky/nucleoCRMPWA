import { expect, it } from 'vitest';
import { crearId, pedidoCopiaSyncSchema, type PedidoCrearEntrada } from 'shared';
import { proyectarPedidoLocal, datosCapturaPedido } from './pedido-proyeccion.js';
import { AdaptadoresCola, ErrorColaSync } from './adaptadores-cola.js';
import type { ContextoLocal, OperacionLocal } from './modelos-locales.js';

function preparar() {
  const contexto: ContextoLocal = {
    empresa_id: crearId(),
    usuario_id: crearId(),
    membresia_id: crearId(),
    epoca: crearId(),
  };
  const captura: PedidoCrearEntrada = {
    cliente_id: crearId(),
    fecha_pedido: '2026-10-21',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.500',
        precio_unitario: '10.01',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      },
    ],
  };
  const id = crearId(),
    fecha = '2026-10-21T12:00:00Z';
  const local = proyectarPedidoLocal(captura, {
    contexto,
    id,
    fecha,
    cliente_nombre: 'Cliente sintético',
  });
  const oficial = { ...local, folio: 'PED-000001' };
  const op: OperacionLocal = {
    empresa_id: contexto.empresa_id,
    op_id: crearId(),
    entidad: 'pedido',
    entidad_id: id,
    tipo: 'pedido.crear',
    base_version: null,
    datos: datosCapturaPedido(captura),
    creada_en: fecha,
    revision_local: 1,
    intentos: 0,
    estado: 'pendiente',
    depende_de: null,
    vista_pedido: { cliente_nombre: 'Cliente sintético' },
  };
  const adaptador = new AdaptadoresCola().obtener('pedido');
  const resultado = {
    op_id: op.op_id,
    entidad: 'pedido' as const,
    entidad_id: id,
    version: 1,
    estado: 'ok' as const,
    datos: oficial,
  };
  return { contexto, captura, id, fecha, local, oficial, op, adaptador, resultado };
}
it('proyecta un borrador local con cálculo exacto y sin inventar un folio oficial', () => {
  const p = preparar();
  expect(p.local.folio).toBe('Borrador local');
  expect(p.local.total).toBe('17.42');
  expect(p.local.partidas[0]?.importe).toBe('15.02');
  const posterior = proyectarPedidoLocal(
    { ...p.captura, notas: 'Entrega editada.' },
    {
      contexto: p.contexto,
      id: p.id,
      cliente_nombre: 'Cliente sintético',
      fecha: p.fecha,
      anterior: p.oficial,
    },
  );
  expect(posterior.folio).toBe('PED-000001');
  expect(posterior.version).toBe(1);
  expect(posterior.partidas[0]?.id).toBe(p.oficial.partidas[0]?.id);
});
it('valida confirmaciones y no acepta una copia de otra empresa, entidad o versión', () => {
  const p = preparar();
  expect(p.adaptador.validar(p.resultado, p.contexto, p.op).datos).toEqual(p.oficial);
  for (const datos of [
    { ...p.oficial, empresa_id: crearId() },
    { ...p.oficial, id: crearId() },
    { ...p.oficial, version: 2 },
    { ...p.oficial, creado_por: crearId() },
  ])
    expect(() => p.adaptador.validar({ ...p.resultado, datos }, p.contexto, p.op)).toThrow();
});
it('una confirmación conserva la edición pendiente sobre el folio oficial', () => {
  const p = preparar();
  const primera = p.captura.partidas[0]!;
  const editada = { ...p.captura, partidas: [{ ...primera, precio_unitario: '20.01' }] };
  const op: OperacionLocal = {
    ...p.op,
    op_id: crearId(),
    tipo: 'pedido.actualizar',
    base_version: 1,
    datos: datosCapturaPedido(editada),
  };
  const copia = {
    ...p.adaptador.validar(p.resultado, p.contexto, p.op),
    empresa_id: p.contexto.empresa_id,
  };
  const reconstruida = p.adaptador.reconstruir(copia, [op], p.contexto);
  expect(reconstruida).not.toBeNull();
  const datos = pedidoCopiaSyncSchema.parse(reconstruida?.datos);
  expect(datos.folio).toBe('PED-000001');
  expect(datos.total).toBe('34.82');
  expect(datos.version).toBe(1);
});
it('un conflicto y sus operaciones dependientes no alteran la copia oficial', () => {
  const p = preparar();
  const error: OperacionLocal = {
    ...p.op,
    estado: 'error',
    incidencia: { tipo: 'conflicto', code: 'VERSION_CONFLICT', detail: 'Revisa los cambios.' },
  };
  const hija: OperacionLocal = {
    ...p.op,
    op_id: crearId(),
    tipo: 'pedido.actualizar',
    base_version: 1,
    depende_de: error.op_id,
    datos: datosCapturaPedido({ ...p.captura, notas: 'No adelantar esta edición.' }),
  };
  const copia = {
    ...p.adaptador.validar(p.resultado, p.contexto, p.op),
    empresa_id: p.contexto.empresa_id,
  };
  expect(p.adaptador.reconstruir(copia, [error, hija], p.contexto)?.datos).toEqual(p.oficial);
});
it('una retirada o un documento confirmado no se convierte de nuevo en borrador', () => {
  const p = preparar();
  expect(
    p.adaptador.reconstruir(
      {
        empresa_id: p.contexto.empresa_id,
        entidad: 'pedido',
        id: p.id,
        version: 2,
        accion: 'delete',
        datos: null,
      },
      [p.op],
      p.contexto,
    ),
  ).toBeNull();
  const confirmado = { ...p.oficial, estado: 'confirmado' as const, version: 2 };
  expect(
    p.adaptador.reconstruir(
      {
        empresa_id: p.contexto.empresa_id,
        entidad: 'pedido',
        id: p.id,
        version: 2,
        accion: 'upsert',
        datos: confirmado,
      },
      [p.op],
      p.contexto,
    )?.datos,
  ).toEqual(confirmado);
  expect(() =>
    proyectarPedidoLocal(p.captura, {
      contexto: p.contexto,
      id: p.id,
      fecha: p.fecha,
      cliente_nombre: 'Cliente sintético',
      anterior: confirmado,
    }),
  ).toThrow();
});
it('una captura que cambia de cliente necesita el nombre autorizado de esa referencia', () => {
  const p = preparar();
  const op: OperacionLocal = {
    ...p.op,
    datos: datosCapturaPedido({ ...p.captura, cliente_id: crearId() }),
  };
  delete op.vista_pedido;
  const copia = {
    ...p.adaptador.validar(p.resultado, p.contexto, p.op),
    empresa_id: p.contexto.empresa_id,
  };
  expect(() => p.adaptador.reconstruir(copia, [op], p.contexto)).toThrow(ErrorColaSync);
});

it('editar un borrador REST conserva sus valores nulos y no cambia su origen', () => {
  const p = preparar();
  const anterior = { ...p.oficial, folio_local: null, vendedor_id: null };
  const copia = proyectarPedidoLocal(p.captura, {
    contexto: p.contexto,
    id: p.id,
    cliente_nombre: 'Cliente sintético',
    fecha: p.fecha,
    anterior,
  });
  expect(copia.folio_local).toBeNull();
  expect(copia.vendedor_id).toBeNull();
});

it('una copia parcial conserva los surtidos oficiales frente a una propuesta atrasada', () => {
  const p = preparar();
  const parcial = {
    ...p.oficial,
    estado: 'parcial' as const,
    version: 3,
    partidas: p.oficial.partidas.map((f) => ({ ...f, cantidad_surtida: '0.125' })),
  };
  expect(
    p.adaptador.reconstruir(
      {
        empresa_id: p.contexto.empresa_id,
        entidad: 'pedido',
        id: p.id,
        version: 3,
        accion: 'upsert',
        datos: parcial,
      },
      [p.op],
      p.contexto,
    )?.datos,
  ).toEqual(parcial);
});

it('conserva o limpia explícitamente dirección, entrega y notas sin cambiar el folio', () => {
  const p = preparar();
  const anterior = {
    ...p.oficial,
    direccion_entrega_id: crearId(),
    entrega_estimada: '2026-10-24',
    notas: 'Entrega sintética',
  };
  const opciones = {
    contexto: p.contexto,
    id: p.id,
    fecha: p.fecha,
    cliente_nombre: 'Cliente sintético',
    anterior,
  };
  expect(proyectarPedidoLocal(p.captura, opciones)).toMatchObject(anterior);
  expect(
    proyectarPedidoLocal(
      { ...p.captura, direccion_entrega_id: null, entrega_estimada: null, notas: null },
      opciones,
    ),
  ).toMatchObject({
    direccion_entrega_id: null,
    entrega_estimada: null,
    notas: null,
    folio: 'PED-000001',
    version: 1,
  });
});
