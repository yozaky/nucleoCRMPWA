import { Logger } from '@nestjs/common';
import { NotFoundException } from '@nestjs/common';
import { crearId } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { CotizacionesService } from '../cotizaciones/cotizaciones.service.js';
import { PedidosService } from '../pedidos/pedidos.service.js';
import { NotasVentaService } from '../notas-venta/notas-venta.service.js';
import { PagosConsultaService } from '../pagos/pagos-consulta.service.js';
import { CotizacionLecturaSyncService } from './cotizacion-lectura-sync.service.js';
import { NotaVentaLecturaSyncService } from './nota-venta-lectura-sync.service.js';
import { PagoLecturaSyncService } from './pago-lectura-sync.service.js';
import { PedidoLecturaSyncService } from './pedido-lectura-sync.service.js';
import type { ConsultaLector, ContextoLectura } from './lectores-sync.js';

function contexto(): ContextoLectura {
  return {
    perfil: {
      membresia: { rol: 'dueno' },
      permisos: [
        { clave: 'clientes.ver', alcance: 'todos' },
        { clave: 'ventas.ver', alcance: 'todos' },
        { clave: 'cobranza.ver', alcance: 'todos' },
      ],
    },
    suscripcion: {
      capacidades: ['ventas'],
      limites: { clientes: { maximo: null } },
    },
  } as unknown as ContextoLectura;
}
function consulta(): ConsultaLector {
  return {
    hasta: '2026-11-14T00:00:00.000000Z',
    desde: null,
    marca: null,
    id: null,
    limit: 10,
    bootstrap: true,
  };
}
function tenant(filas: Array<{ id: string; version: number; marca: string; retirada: boolean }>) {
  return {
    sesion: { empresa_id: crearId(), membresia_id: crearId() },
    db: { $queryRaw: jest.fn(async () => filas) },
  } as unknown as TenantContext;
}
function fila(id: string, version = 1) {
  return { id, version, marca: '2026-11-10T19:16:11.265371Z', retirada: false };
}
/** Copia coherente: 100.00 más IVA 16 %; una cabecera descuadrada se obtiene alterando el total. */
function detalleCotizacion(total: string) {
  const empresa_id = crearId();
  const documento_id = crearId();
  const partida = {
    id: crearId(),
    empresa_id,
    creado_en: '2026-10-20T10:00:00Z',
    actualizado_en: '2026-10-20T10:00:00Z',
    eliminado_en: null,
    creado_por: crearId(),
    actualizado_por: null,
    version: 1,
    producto_id: crearId(),
    descripcion: 'Producto sintético',
    unidad: 'Pieza',
    cantidad: '1.000',
    precio_unitario: '100.00',
    precio_incluye_iva: false,
    descuento_pct: '0.00',
    impuesto_id: crearId(),
    tasa_impuesto: '0.1600',
    importe: '100.00',
    impuesto_monto: '16.00',
    total_partida: '116.00',
    cotizacion_id: documento_id,
    orden: 1,
    exento: false,
  };
  return {
    nota_venta_id: null,
    cliente_nombre: 'Cliente Sintético',
    cotizacion: {
      id: documento_id,
      empresa_id,
      creado_en: '2026-10-20T10:00:00Z',
      actualizado_en: '2026-10-20T10:00:00Z',
      eliminado_en: null,
      creado_por: partida.creado_por,
      actualizado_por: null,
      version: 1,
      folio: 'COT-0099',
      folio_local: null,
      cliente_id: crearId(),
      vendedor_id: null,
      oportunidad_id: null,
      estado: 'borrador' as const,
      fecha_emision: '2026-10-20',
      vigencia_hasta: '2026-11-20',
      moneda: 'MXN' as const,
      condiciones: null,
      notas_internas: null,
      pdf_archivo_id: null,
      enviada_en: null,
      aceptada_en: null,
      subtotal: '100.00',
      descuento_total: '0.00',
      impuestos_total: '16.00',
      total,
    },
    partidas: [partida],
  };
}

describe('lectores de documentos: una copia inválida no tumba la página', () => {
  let registrarError: jest.Spied<typeof Logger.prototype.error>;
  beforeEach(() => {
    // La configuración de jest restaura los espías antes de cada prueba; se crea aquí.
    registrarError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  it('cotizacion: entrega la fila válida y omite la de cabecera descuadrada', async () => {
    const valida = detalleCotizacion('116.00');
    const invalida = detalleCotizacion('300.00');
    const cotizaciones = {
      copiaParaDescarga: jest.fn(async (id: string) =>
        id === invalida.cotizacion.id ? invalida : valida,
      ),
    } as unknown as CotizacionesService;
    const servicio = new CotizacionLecturaSyncService(
      tenant([fila(invalida.cotizacion.id), fila(valida.cotizacion.id)]),
      cotizaciones,
    );
    const cambios = await servicio.pagina(consulta(), contexto());
    expect(cambios.map((f) => f.cambio.id)).toEqual([valida.cotizacion.id]);
    expect(cambios[0]?.cambio).toMatchObject({
      entidad: 'cotizacion',
      accion: 'upsert',
      version: 1,
    });
    expect(registrarError).toHaveBeenCalledWith(expect.stringContaining(invalida.cotizacion.id));
    const registrados = registrarError.mock.calls.map(([mensaje]) => String(mensaje)).join(' ');
    expect(registrados).not.toContain('Cliente Sintético');
    expect(cotizaciones.copiaParaDescarga).toHaveBeenCalledTimes(2);
  });

  it('pedido: omite la fila con copia inválida y devuelve el resto de la página vacía', async () => {
    const pedidos = {
      copiaParaDescarga: jest.fn(async () => ({
        pedido: { version: 1 },
        cliente_nombre: 'Cliente Sintético',
        partidas: [],
        nota_venta_id: null,
      })),
    } as unknown as PedidosService;
    const servicio = new PedidoLecturaSyncService(tenant([fila(crearId())]), pedidos);
    await expect(servicio.pagina(consulta(), contexto())).resolves.toEqual([]);
    expect(registrarError).toHaveBeenCalledWith(expect.stringContaining('esquema'));
  });

  it('nota_venta: omite la fila con copia inválida sin romper la descarga', async () => {
    const notas = {
      copiaParaDescarga: jest.fn(async () => ({
        nota_venta: { version: 1 },
        cliente_nombre: 'Cliente Sintético',
        partidas: [],
        nota_venta_id: null,
      })),
    } as unknown as NotasVentaService;
    const servicio = new NotaVentaLecturaSyncService(tenant([fila(crearId())]), notas);
    await expect(servicio.pagina(consulta(), contexto())).resolves.toEqual([]);
    expect(registrarError).toHaveBeenCalledWith(expect.stringContaining('esquema'));
  });

  it('pago: omite la fila con copia inválida y mantiene el rechazo 409 por recibo cambiado', async () => {
    const pagos = {
      consultar: jest.fn(async () => ({ pago: { version: 1 }, aplicaciones: [] })),
    } as unknown as PagosConsultaService;
    const servicio = new PagoLecturaSyncService(tenant([fila(crearId())]), pagos);
    await expect(servicio.pagina(consulta(), contexto())).resolves.toEqual([]);
    expect(registrarError).toHaveBeenCalledWith(expect.stringContaining('esquema'));

    const cambiado = { consultar: jest.fn(async () => Promise.reject(new NotFoundException())) };
    const conCambio = new PagoLecturaSyncService(
      tenant([fila(crearId())]),
      cambiado as unknown as PagosConsultaService,
    );
    try {
      await conCambio.pagina(consulta(), contexto());
      throw new Error('La fila cambiada fue admitida.');
    } catch (error) {
      expect(error).toBeInstanceOf(ProblemException);
      expect((error as ProblemException).getStatus()).toBe(409);
    }
  });

  it('cotizacion: un cambio de versión durante la descarga sigue siendo un 409 reintenable', async () => {
    const detalle = detalleCotizacion('116.00');
    const cambiado = { ...detalle, cotizacion: { ...detalle.cotizacion, version: 5 } };
    const cotizaciones = {
      copiaParaDescarga: jest.fn(async () => cambiado),
    } as unknown as CotizacionesService;
    const servicio = new CotizacionLecturaSyncService(
      tenant([fila(detalle.cotizacion.id)]),
      cotizaciones,
    );
    try {
      await servicio.pagina(consulta(), contexto());
      throw new Error('El cambio de versión fue admitido.');
    } catch (error) {
      expect(error).toBeInstanceOf(ProblemException);
      expect((error as ProblemException).getStatus()).toBe(409);
    }
  });
});
