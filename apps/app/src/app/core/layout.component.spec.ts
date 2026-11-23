import { resolverMigaja } from './layout.component.js';

describe('resolverMigaja', () => {
  const base = '/empresa-demo';

  it('presenta Posibles ventas conservando la ruta de oportunidades', () => {
    expect(resolverMigaja(`${base}/oportunidades`, base)).toEqual({ seccion: 'Posibles ventas' });
  });

  it('presenta Resumen conservando la ruta del panel', () => {
    expect(resolverMigaja(`${base}/panel`, base)).toEqual({ seccion: 'Resumen' });
  });
  it('presenta Estado de guardado conservando la ruta de sincronización', () => {
    expect(resolverMigaja(`${base}/sincronizacion`, base)).toEqual({
      seccion: 'Estado de guardado',
    });
  });

  it('resuelve inicio cuando la url está vacía o es la raíz', () => {
    expect(resolverMigaja('', base)).toEqual({ seccion: 'Inicio' });
    expect(resolverMigaja(`${base}`, base)).toEqual({ seccion: 'Inicio' });
    expect(resolverMigaja(`${base}/`, base)).toEqual({ seccion: 'Inicio' });
    expect(resolverMigaja(`${base}/inicio`, base)).toEqual({ seccion: 'Inicio' });
  });

  it('resuelve clientes y sus subsecciones', () => {
    expect(resolverMigaja(`${base}/clientes`, base)).toEqual({ seccion: 'Clientes' });
    expect(resolverMigaja(`${base}/clientes/nuevo`, base)).toEqual({
      seccion: 'Clientes',
      rutaSeccion: `${base}/clientes`,
      subseccion: 'Nuevo cliente',
    });
    expect(resolverMigaja(`${base}/clientes/cli-123`, base)).toEqual({
      seccion: 'Clientes',
      rutaSeccion: `${base}/clientes`,
      subseccion: 'Detalle de cliente',
    });
  });

  it('resuelve ventas y cotizaciones, pedidos y notas de venta', () => {
    expect(resolverMigaja(`${base}/ventas`, base)).toEqual({ seccion: 'Ventas' });
    expect(resolverMigaja(`${base}/ventas/cotizaciones/nueva`, base)).toEqual({
      seccion: 'Ventas',
      rutaSeccion: `${base}/ventas`,
      subseccion: 'Nueva cotización',
    });
    expect(resolverMigaja(`${base}/ventas/pedidos/ped-123`, base)).toEqual({
      seccion: 'Ventas',
      rutaSeccion: `${base}/ventas`,
      subseccion: 'Pedido',
    });
    expect(resolverMigaja(`${base}/ventas/notas-venta/nueva`, base)).toEqual({
      seccion: 'Ventas',
      rutaSeccion: `${base}/ventas`,
      subseccion: 'Nueva nota de venta',
    });
  });

  it('resuelve cobranza y pagos', () => {
    expect(resolverMigaja(`${base}/cobranza`, base)).toEqual({ seccion: 'Cobros' });
    expect(resolverMigaja(`${base}/cobranza/pagos/nuevo`, base)).toEqual({
      seccion: 'Cobros',
      rutaSeccion: `${base}/cobranza`,
      subseccion: 'Registrar cobro',
    });
    expect(resolverMigaja(`${base}/cobranza/pagos`, base)).toEqual({
      seccion: 'Cobros',
      rutaSeccion: `${base}/cobranza`,
      subseccion: 'Historial de cobros',
    });
    expect(resolverMigaja(`${base}/cobranza/pagos/recibo`, base)).toEqual({
      seccion: 'Cobros',
      rutaSeccion: `${base}/cobranza`,
      subseccion: 'Detalle del cobro',
    });
  });

  it('resuelve ajustes y sus secciones', () => {
    expect(resolverMigaja(`${base}/ajustes`, base)).toEqual({ seccion: 'Ajustes' });
    expect(resolverMigaja(`${base}/ajustes/plan`, base)).toEqual({
      seccion: 'Ajustes',
      rutaSeccion: `${base}/ajustes`,
      subseccion: 'Plan y uso',
    });
    expect(resolverMigaja(`${base}/ajustes/bitacora`, base)).toEqual({
      seccion: 'Ajustes',
      rutaSeccion: `${base}/ajustes`,
      subseccion: 'Historial de movimientos',
    });
  });

  it('ubica cobros de hoy, cuenta y recordatorios usando sus URL actuales', () => {
    for (const [ruta, subseccion] of [
      ['cobranza/hoy', 'Cobros de hoy'],
      ['cobranza/clientes/cliente', 'Estado de cuenta'],
    ])
      expect(resolverMigaja(`${base}/${ruta}`, base)).toEqual({
        seccion: 'Cobros',
        rutaSeccion: `${base}/cobranza`,
        subseccion,
      });
    expect(resolverMigaja(`${base}/ajustes/cobranza`, base)).toEqual({
      seccion: 'Ajustes',
      rutaSeccion: `${base}/ajustes`,
      subseccion: 'Recordatorios de cobro',
    });
  });

  it('ignora parámetros de búsqueda y fragmentos', () => {
    expect(resolverMigaja(`${base}/clientes?q=juan#top`, base)).toEqual({
      seccion: 'Clientes',
    });
  });
});
