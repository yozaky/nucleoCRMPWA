import type { INestApplicationContext } from '@nestjs/common';
import { crearId, tipoAvisoCobro, type NotaVentaDetalle, type PagoRegistrarEntrada } from 'shared';
import { mensajeRecordatorio } from '../cobranza/mensaje-recordatorio.js';
import type { TenantContext } from '../common/tenant-context.js';
import { CotizacionesService } from '../cotizaciones/cotizaciones.service.js';
import { NotasVentaService } from '../notas-venta/notas-venta.service.js';
import { PagosService } from '../pagos/pagos.service.js';
import { PedidosService } from '../pedidos/pedidos.service.js';
import type { sembrarCatalogoDemo, sembrarCrmDemo } from './demo-catalogo-crm.js';
import { auditoriaDemo, ErrorDemo, moverFecha, type AvanzarDemo } from './demo-contexto.js';

type Clientes = Awaited<ReturnType<typeof sembrarCrmDemo>>;
type Catalogo = Awaited<ReturnType<typeof sembrarCatalogoDemo>>;

async function sembrarAvisos(tenant: TenantContext, hoy: string, notas: NotaVentaDetalle[]) {
  const { empresa_id, membresia_id, usuario_id } = tenant.sesion;
  const db = tenant.db;
  const empresa = await db.empresa.findUniqueOrThrow({ where: { id: empresa_id } });
  const config = await db.configCobranza.findUniqueOrThrow({ where: { empresa_id } });
  const plantilla = await db.plantillaMensaje.findFirstOrThrow({
    where: { empresa_id, clave: 'cobro' },
  });
  for (const { nota_venta } of notas) {
    const { id, cliente_id, fecha_vencimiento } = nota_venta;
    if (!fecha_vencimiento) throw new ErrorDemo('Falta el vencimiento de una nota de ejemplo.');
    const tipo = tipoAvisoCobro(hoy, fecha_vencimiento, config.dias_recordatorio);
    const cliente = await db.cliente.findUniqueOrThrow({
      where: { empresa_id_id: { empresa_id, id: cliente_id } },
    });
    const mensaje = mensajeRecordatorio(
      cliente,
      { ...nota_venta, fecha_vencimiento },
      empresa.nombre_comercial,
      plantilla,
    );
    if (!tipo || !mensaje) throw new ErrorDemo('No se pudo preparar el recordatorio de ejemplo.');
    const aviso = await db.recordatorioCobro.create({
      data: {
        empresa_id,
        nota_venta_id: id,
        cliente_id,
        destinatario_id: membresia_id,
        programado_para: new Date(hoy + 'T00:00:00Z'),
        tipo,
        estado: 'notificado',
        mensaje_sugerido: mensaje.texto,
      },
    });
    await db.notificacion.create({
      data: {
        empresa_id,
        usuario_id,
        tipo: 'cobro',
        titulo: 'Recordatorio de cobro',
        cuerpo: 'Hay una nota por revisar en Cobranza.',
        ref_tipo: 'recordatorio_cobro',
        ref_id: aviso.id,
      },
    });
  }
}

export async function sembrarVentasDemo(
  app: INestApplicationContext,
  tenant: TenantContext,
  hoy: string,
  clientes: Clientes,
  catalogo: Catalogo,
  avanzar?: AvanzarDemo,
) {
  const cotizaciones = app.get(CotizacionesService);
  const pedidos = app.get(PedidosService);
  const notas = app.get(NotasVentaService);
  const pagos = app.get(PagosService);
  const [taller, parcial, vencida, venceHoy, credito] = clientes;
  const almacen_id = catalogo.principal.id;
  const mercancia = catalogo.productos.filter((p) => !p.producto.sku?.endsWith('-10'));
  if (!taller || !parcial || !vencida || !venceHoy || !credito || !mercancia.length) {
    throw new ErrorDemo('Faltan clientes o productos para los documentos de demostración.');
  }
  function partidas(i: number) {
    return [0, 1].map((orden) => {
      const item = mercancia[(i * 7 + orden * 9) % mercancia.length];
      if (!item) throw new ErrorDemo('No se encontró el producto de la partida.');
      return {
        orden,
        producto_id: item.producto.id,
        descripcion: item.producto.nombre,
        unidad: item.unidad,
        cantidad: String(2 + ((i + orden) % 5)),
        precio_unitario: item.producto.precio_venta,
        precio_incluye_iva: item.producto.precio_incluye_iva,
        descuento_pct: i % 3 === 0 ? '5.00' : '0.00',
        impuesto_id: item.producto.impuesto_id,
        tasa_impuesto: item.tasa_impuesto,
        exento: item.exento,
      };
    });
  }
  function emitir({ nota_venta }: NotaVentaDetalle) {
    return notas.emitir(nota_venta.id, { version: nota_venta.version }, crearId(), auditoriaDemo);
  }
  async function notaDirecta(cliente_id: string, fecha_emision: string, i: number) {
    return notas.crear(
      { cliente_id, almacen_id, fecha_emision, condicion_pago: 'credito', partidas: partidas(i) },
      auditoriaDemo,
    );
  }
  async function pagar(
    d: NotaVentaDetalle,
    monto = d.nota_venta.total,
    metodo_clave: PagoRegistrarEntrada['metodo_clave'] = 'transferencia',
  ) {
    return pagos.registrar(
      {
        cliente_id: d.nota_venta.cliente_id,
        monto,
        fecha_pago: d.nota_venta.fecha_emision,
        metodo_clave,
        referencia: `DEMO-${d.nota_venta.folio}`,
        comprobante_archivo_id: null,
        aplicaciones: [{ nota_venta_id: d.nota_venta.id, monto_aplicado: monto }],
      },
      crearId(),
      auditoriaDemo,
    );
  }

  const escenarios = [
    'convertida',
    'enviada',
    'aceptada',
    'rechazada',
    'borrador',
    'enviada',
  ] as const;
  const diasMesAnterior = ['04', '10', '15', '20', '25'];
  const diasMesActual = [1, 3, 5, 7, 10, 15];
  const total = escenarios.length + diasMesAnterior.length + diasMesActual.length + 6;
  for (const [i, estado] of escenarios.entries()) {
    avanzar?.(i, total);
    const cliente = clientes[i];
    if (!cliente) throw new ErrorDemo('Falta un cliente para la cotización.');
    const oportunidad = await tenant.db.oportunidad.findFirst({
      where: {
        empresa_id: tenant.sesion.empresa_id,
        cliente_id: cliente.id,
        titulo: `Resurtido para ${cliente.nombre}`,
        eliminado_en: null,
      },
      select: { id: true },
    });
    const cot = await cotizaciones.crear(
      {
        cliente_id: cliente.id,
        oportunidad_id: oportunidad?.id ?? null,
        fecha_emision: hoy,
        vigencia_hasta: moverFecha(hoy, 14 + i),
        condiciones: 'Entrega en el almacén principal. Precios en pesos mexicanos.',
        partidas: partidas(i),
      },
      auditoriaDemo,
    );
    if (estado === 'borrador') continue;
    const enviada = await cotizaciones.cambiarEstado(
      cot.cotizacion.id,
      { version: cot.cotizacion.version },
      'enviada',
      auditoriaDemo,
    );
    if (estado === 'enviada') continue;
    const final = await cotizaciones.cambiarEstado(
      enviada.cotizacion.id,
      { version: enviada.cotizacion.version },
      estado === 'rechazada' ? 'rechazada' : 'aceptada',
      auditoriaDemo,
    );
    if (estado !== 'convertida') continue;
    const pedido = await pedidos.desdeCotizacion(
      final.cotizacion.id,
      { version: final.cotizacion.version, destino: 'pedido' },
      auditoriaDemo,
    );
    const surtido = await pedidos.surtir(
      pedido.pedido.id,
      {
        version: pedido.pedido.version,
        partidas: pedido.partidas.map((p) => ({ pedido_partida_id: p.id, cantidad: p.cantidad })),
      },
      auditoriaDemo,
    );
    const venta = await notas.desdePedido(
      surtido.pedido.id,
      { version: surtido.pedido.version, condicion_pago: 'contado', almacen_id },
      auditoriaDemo,
    );
    await pagar(await emitir(venta), venta.nota_venta.total, 'efectivo');
  }
  let procesados = escenarios.length;
  avanzar?.(procesados, total);
  const completar = () => avanzar?.(++procesados, total);

  const pedido = await pedidos.crear(
    {
      cliente_id: credito.id,
      fecha_pedido: hoy,
      entrega_estimada: moverFecha(hoy, 3),
      partidas: partidas(7),
    },
    auditoriaDemo,
  );
  await pedidos.confirmar(pedido.pedido.id, { version: pedido.pedido.version }, auditoriaDemo);
  completar();
  const mesAnterior = moverFecha(hoy.slice(0, 7) + '-01', -1).slice(0, 7);
  for (const [i, dia] of diasMesAnterior.entries()) {
    await pagar(await emitir(await notaDirecta(taller.id, `${mesAnterior}-${dia}`, 10 + i)));
    completar();
  }
  const primeroDelMes = hoy.slice(0, 7) + '-01';
  for (const [i, dias] of diasMesActual.entries()) {
    const fecha = moverFecha(hoy, -dias);
    await pagar(
      await emitir(
        await notaDirecta(credito.id, fecha < primeroDelMes ? primeroDelMes : fecha, 15 + i),
      ),
    );
    completar();
  }

  const abono = await emitir(await notaDirecta(parcial.id, hoy, 21));
  await pagar(abono, '40.00');
  completar();
  const atrasada = await emitir(await notaDirecta(vencida.id, moverFecha(hoy, -22), 22));
  const porCobrar = await emitir(await notaDirecta(venceHoy.id, moverFecha(hoy, -15), 23));
  await sembrarAvisos(tenant, hoy, [atrasada, porCobrar]);
  completar();
  await pagos.registrar(
    {
      cliente_id: credito.id,
      monto: '150.00',
      fecha_pago: hoy,
      metodo_clave: 'transferencia',
      referencia: 'DEMO-ANTICIPO',
      comprobante_archivo_id: null,
      aplicaciones: [],
    },
    crearId(),
    auditoriaDemo,
  );
  completar();
  const cancelable = await emitir(await notaDirecta(taller.id, hoy, 24));
  const { pago } = await pagar(cancelable, '25.00', 'tarjeta');
  await pagos.cancelar(
    pago.id,
    { version: pago.version, motivo_cancelacion: 'Se corrigió un pago de demostración.' },
    auditoriaDemo,
  );
  const reabierta = (await notas.consultar(cancelable.nota_venta.id)).nota_venta;
  await notas.cancelar(
    reabierta.id,
    { version: reabierta.version, motivo_cancelacion: 'Pedido duplicado durante la demostración.' },
    auditoriaDemo,
  );
  completar();
  await notaDirecta(credito.id, hoy, 25);
  completar();
}
