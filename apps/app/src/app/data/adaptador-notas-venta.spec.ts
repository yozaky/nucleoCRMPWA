import { expect, it } from 'vitest';
import { crearId, notaVentaCopiaSyncSchema, type NotaVentaCrearEntrada } from 'shared';
import { proyectarNotaVentaLocal, datosCapturaNotaVenta } from './nota-venta-proyeccion.js';
import { AdaptadoresCola, ErrorColaSync } from './adaptadores-cola.js';
import type { ContextoLocal, OperacionLocal } from './modelos-locales.js';

function preparar() {
  const contexto: ContextoLocal = {
    empresa_id: crearId(),
    usuario_id: crearId(),
    membresia_id: crearId(),
    epoca: crearId(),
  };
  const captura: NotaVentaCrearEntrada = {
    cliente_id: crearId(),
    condicion_pago: 'contado',
    fecha_emision: '2026-10-21',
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
  const local = proyectarNotaVentaLocal(captura, {
    contexto,
    id,
    fecha,
    cliente_nombre: 'Cliente sintético',
  });
  const oficial = { ...local, folio: 'NV-000001' };
  const op: OperacionLocal = {
    empresa_id: contexto.empresa_id,
    op_id: crearId(),
    entidad: 'nota_venta',
    entidad_id: id,
    tipo: 'nota_venta.crear',
    base_version: null,
    datos: datosCapturaNotaVenta(captura),
    creada_en: fecha,
    revision_local: 1,
    intentos: 0,
    estado: 'pendiente',
    depende_de: null,
    vista_nota_venta: { cliente_nombre: 'Cliente sintético' },
  };
  const adaptador = new AdaptadoresCola().obtener('nota_venta');
  const resultado = {
    op_id: op.op_id,
    entidad: 'nota_venta' as const,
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
  const posterior = proyectarNotaVentaLocal(
    { ...p.captura, notas: 'Entrega editada.' },
    {
      contexto: p.contexto,
      id: p.id,
      cliente_nombre: 'Cliente sintético',
      fecha: p.fecha,
      anterior: p.oficial,
    },
  );
  expect(posterior.folio).toBe('NV-000001');
  expect(posterior.version).toBe(1);
  expect(posterior.partidas[0]?.id).toBe(p.oficial.partidas[0]?.id);
});

it('una cabecera de origen conserva todas las partidas y rechaza recapturar su historia', () => {
  const p = preparar();
  const anterior = notaVentaCopiaSyncSchema.parse({
    ...p.oficial,
    cotizacion_id: crearId(),
    partidas: p.oficial.partidas.map((f) => ({ ...f, cotizacion_partida_id: crearId() })),
  });
  const opciones = {
    contexto: p.contexto,
    id: p.id,
    cliente_nombre: 'Cliente sintético',
    fecha: p.fecha,
    anterior,
  };
  const posterior = proyectarNotaVentaLocal(
    { ...p.captura, condicion_pago: 'credito', notas: 'Acordado' },
    opciones,
  );
  expect(posterior.partidas).toEqual(anterior.partidas);
  expect(posterior.cotizacion_id).toBe(anterior.cotizacion_id);
  expect(() =>
    proyectarNotaVentaLocal(
      { ...p.captura, partidas: [{ ...p.captura.partidas[0]!, precio_unitario: '11.00' }] },
      opciones,
    ),
  ).toThrow();
});

it('ninguna confirmación local admite costos aunque su valor sea nulo', () => {
  const p = preparar();
  expect(() =>
    p.adaptador.validar(
      {
        ...p.resultado,
        datos: {
          ...p.oficial,
          partidas: p.oficial.partidas.map((f) => ({ ...f, costo_unitario: null })),
        },
      },
      p.contexto,
      p.op,
    ),
  ).toThrow();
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
    tipo: 'nota_venta.actualizar',
    base_version: 1,
    datos: datosCapturaNotaVenta(editada),
  };
  const copia = {
    ...p.adaptador.validar(p.resultado, p.contexto, p.op),
    empresa_id: p.contexto.empresa_id,
  };
  const reconstruida = p.adaptador.reconstruir(copia, [op], p.contexto);
  expect(reconstruida).not.toBeNull();
  const datos = notaVentaCopiaSyncSchema.parse(reconstruida?.datos);
  expect(datos.folio).toBe('NV-000001');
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
    tipo: 'nota_venta.actualizar',
    base_version: 1,
    depende_de: error.op_id,
    datos: datosCapturaNotaVenta({ ...p.captura, notas: 'No adelantar esta edición.' }),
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
        entidad: 'nota_venta',
        id: p.id,
        version: 2,
        accion: 'delete',
        datos: null,
      },
      [p.op],
      p.contexto,
    ),
  ).toBeNull();
  const confirmado = {
    ...p.oficial,
    estado: 'emitida' as const,
    emitida_en: p.fecha,
    fecha_vencimiento: p.captura.fecha_emision,
    saldo: p.oficial.total,
    estatus_cobro: 'vencida' as const,
    version: 2,
  };
  expect(
    p.adaptador.reconstruir(
      {
        empresa_id: p.contexto.empresa_id,
        entidad: 'nota_venta',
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
    proyectarNotaVentaLocal(p.captura, {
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
    datos: datosCapturaNotaVenta({ ...p.captura, cliente_id: crearId() }),
  };
  delete op.vista_nota_venta;
  const copia = {
    ...p.adaptador.validar(p.resultado, p.contexto, p.op),
    empresa_id: p.contexto.empresa_id,
  };
  expect(() => p.adaptador.reconstruir(copia, [op], p.contexto)).toThrow(ErrorColaSync);
});

it('editar un borrador REST conserva sus valores nulos y no cambia su origen', () => {
  const p = preparar();
  const anterior = { ...p.oficial, folio_local: null, vendedor_id: null };
  const copia = proyectarNotaVentaLocal(p.captura, {
    contexto: p.contexto,
    id: p.id,
    cliente_nombre: 'Cliente sintético',
    fecha: p.fecha,
    anterior,
  });
  expect(copia.folio_local).toBeNull();
  expect(copia.vendedor_id).toBeNull();
});

it('una copia emitida conserva el saldo oficial frente a una propuesta atrasada', () => {
  const p = preparar();
  const parcial = {
    ...p.oficial,
    estado: 'emitida' as const,
    version: 3,
    emitida_en: p.fecha,
    fecha_vencimiento: p.captura.fecha_emision,
    total_pagado: '1.00',
    saldo: '16.42',
    estatus_cobro: 'vencida' as const,
  };
  expect(
    p.adaptador.reconstruir(
      {
        empresa_id: p.contexto.empresa_id,
        entidad: 'nota_venta',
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

it('conserva o limpia explícitamente almacén y notas sin cambiar el folio', () => {
  const p = preparar();
  const anterior = {
    ...p.oficial,
    almacen_id: crearId(),
    notas: 'Entrega sintética',
  };
  const opciones = {
    contexto: p.contexto,
    id: p.id,
    fecha: p.fecha,
    cliente_nombre: 'Cliente sintético',
    anterior,
  };
  expect(proyectarNotaVentaLocal(p.captura, opciones)).toMatchObject(anterior);
  expect(
    proyectarNotaVentaLocal({ ...p.captura, almacen_id: null, notas: null }, opciones),
  ).toMatchObject({
    almacen_id: null,

    notas: null,
    folio: 'NV-000001',
    version: 1,
  });
});

it('la emisión pendiente no adelanta saldo y su confirmación exige estado oficial', () => {
  const p = preparar();
  const op: OperacionLocal = {
    ...p.op,
    tipo: 'nota_venta.emitir',
    base_version: 1,
    datos: {},
    referencias: [{ entidad: 'cliente', id: p.local.cliente_id }],
  };
  const copia = {
    ...p.adaptador.validar(p.resultado, p.contexto, p.op),
    empresa_id: p.contexto.empresa_id,
  };
  expect(p.adaptador.reconstruir(copia, [op], p.contexto)?.datos).toEqual(p.oficial);
  expect(() => p.adaptador.validar(p.resultado, p.contexto, op)).toThrow(ErrorColaSync);
  const oficial = {
    ...p.oficial,
    estado: 'emitida',
    version: 2,
    emitida_en: p.fecha,
    fecha_vencimiento: p.captura.fecha_emision,
    saldo: p.oficial.total,
  };
  expect(
    p.adaptador.validar({ ...p.resultado, version: 2, datos: oficial }, p.contexto, op),
  ).toMatchObject({ version: 2, datos: oficial });
});
it('un conflicto de emisión conserva la copia autorizada aunque haya cambiado el cliente', () => {
  const p = preparar(),
    op: OperacionLocal = {
      ...p.op,
      tipo: 'nota_venta.emitir',
      base_version: 1,
      datos: {},
      referencias: [{ entidad: 'cliente', id: p.captura.cliente_id }],
    };
  const copia = {
    ...p.oficial,
    version: 2,
    cliente_id: crearId(),
    cliente_nombre: 'Otro cliente sintético',
  };
  expect(
    p.adaptador.validar(
      { ...p.resultado, estado: 'conflicto', code: 'VERSION_CONFLICT', version: 2, datos: copia },
      p.contexto,
      op,
    ),
  ).toMatchObject({ version: 2, datos: copia });
});
