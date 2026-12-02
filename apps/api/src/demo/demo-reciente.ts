import type { INestApplicationContext } from '@nestjs/common';
import { crearId } from 'shared';
import { ClientesService } from '../clientes/clientes.service.js';
import { BitacoraService } from '../common/bitacora.service.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TareasService } from '../crm/tareas.service.js';
import { InventarioService } from '../inventario/inventario.service.js';
import { NotasVentaService } from '../notas-venta/notas-venta.service.js';
import { PagosService } from '../pagos/pagos.service.js';
import { ProductosService } from '../productos/productos.service.js';
import { auditoriaDemo, ErrorDemo, moverFecha, type AvanzarDemo } from './demo-contexto.js';

export const AMPLIACION_RECIENTE = 'demo_ampliacion_reciente_v1';

export const entregas = [
  ['Papelería Alondra', 'Paquete de carpetas'],
  ['Comercial Cedro', 'Juego de separadores'],
  ['Taller Estela', 'Caja de abrazaderas'],
  ['Ferretería Nopal', 'Paquete de cinta aislante'],
  ['Cafetería Duna', 'Paquete de bolsas de papel'],
  ['Empaques Marea', 'Rollo de plástico burbuja'],
  ['Oficinas Ladera', 'Paquete de sobres'],
  ['Tienda Estación', 'Juego de exhibidores'],
  ['Mantenimiento Sauce', 'Juego de cepillos'],
  ['Distribuidora Cometa', 'Paquete de etiquetas'],
  ['Taller Brújula', 'Caja de tornillos'],
  ['Comercial Violeta', 'Paquete de organizadores'],
] as const;

export async function ampliarDemoReciente(
  app: INestApplicationContext,
  tenant: TenantContext,
  hoy: string,
  avanzar?: AvanzarDemo,
) {
  const { empresa_id } = tenant.sesion;
  const db = tenant.db;
  const unidad = await db.unidadMedida.findUniqueOrThrow({ where: { clave_sat: 'H87' } });
  const impuesto = await db.impuesto.findFirstOrThrow({
    where: { empresa_id: null, clave: 'iva_16' },
  });
  const almacenes = await db.almacen.findMany({
    where: { empresa_id, activo: true, eliminado_en: null },
    orderBy: { id: 'asc' },
  });
  const principal = almacenes.find((almacen) => almacen.es_principal);
  if (!principal) throw new ErrorDemo('La demo requiere un almacén principal activo.');
  const clientes = app.get(ClientesService);
  const productos = app.get(ProductosService);
  const inventario = app.get(InventarioService);
  const notas = app.get(NotasVentaService);
  const pagos = app.get(PagosService);
  const tareas = app.get(TareasService);

  avanzar?.(0, entregas.length);
  for (const [i, [nombreCliente, nombreProducto]] of entregas.entries()) {
    const telefono = `+120255501${i + 50}`;
    const cliente = await clientes.crear(
      {
        tipo: 'empresa',
        ciclo: 'cliente',
        nombre: nombreCliente,
        correo: `reparto-${i + 1}@example.test`,
        telefono,
        whatsapp: telefono,
        dias_credito: i % 3 === 0 ? 3 : 10,
        acepta_contacto: i % 4 !== 0,
      },
      auditoriaDemo,
    );
    const producto = await productos.crear(
      {
        tipo: 'producto',
        sku: `DEMO-REPARTO-${i + 1}`,
        nombre: nombreProducto,
        unidad_id: unidad.id,
        impuesto_id: impuesto.id,
        precio_venta: `${180 + i * 15}.50`,
        costo: `${110 + i * 8}.25`,
        precio_incluye_iva: i % 2 === 0,
        controla_inventario: true,
        stock_minimo: '8.000',
        activo: true,
      },
      auditoriaDemo,
    );
    const fecha = moverFecha(hoy, -(i % 8));
    for (const almacen of almacenes) {
      await inventario.registrarMovimiento({
        almacen_id: almacen.id,
        producto_id: producto.id,
        tipo: 'entrada',
        cantidad: almacen.es_principal ? '25.000' : '15.000',
        costo_unitario: producto.costo ?? null,
        motivo: 'Resurtido para la ruta de demostración',
        ref_tipo: null,
        ref_id: null,
        ref_partida_id: null,
        revierte_a: null,
        clave_idempotencia: `demo:resurtido:${producto.id}:${almacen.id}`,
        ocurrio_en: `${moverFecha(fecha, -1)}T09:00:00-06:00`,
      });
    }
    const { nota_venta: borrador } = await notas.crear(
      {
        cliente_id: cliente.id,
        almacen_id: principal.id,
        fecha_emision: fecha,
        condicion_pago: i % 2 === 0 ? 'contado' : 'credito',
        partidas: [
          {
            orden: 0,
            producto_id: producto.id,
            descripcion: producto.nombre,
            unidad: unidad.abreviatura,
            cantidad: String(2 + (i % 4)),
            precio_unitario: producto.precio_venta,
            precio_incluye_iva: producto.precio_incluye_iva,
            descuento_pct: i % 3 === 0 ? '5.00' : '0.00',
            impuesto_id: impuesto.id,
            tasa_impuesto: impuesto.tasa?.toFixed(4) ?? '0.1600',
            exento: false,
          },
        ],
      },
      auditoriaDemo,
    );
    const { nota_venta: nota } = await notas.emitir(
      borrador.id,
      { version: borrador.version },
      crearId(),
      auditoriaDemo,
    );
    if (i % 2 === 0 || i % 3 === 1) {
      const monto = i % 2 === 0 ? nota.total : '50.00';
      await pagos.registrar(
        {
          cliente_id: cliente.id,
          monto,
          fecha_pago: fecha,
          metodo_clave: i % 4 === 0 ? 'efectivo' : 'transferencia',
          referencia: `DEMO-${nota.folio}`,
          comprobante_archivo_id: null,
          aplicaciones: [{ nota_venta_id: nota.id, monto_aplicado: monto }],
        },
        crearId(),
        auditoriaDemo,
      );
    }
    if (i < 8) {
      const tarea = await tareas.crear(
        {
          cliente_id: cliente.id,
          titulo: `Confirmar entrega con ${cliente.nombre}`,
          vence_en: `${moverFecha(hoy, (i % 5) - 2)}T15:00:00-06:00`,
          prioridad: i % 3 === 0 ? 'alta' : 'media',
        },
        auditoriaDemo,
      );
      if (i < 2) await tareas.completar(tarea.id, tarea.version);
    }
    avanzar?.(i + 1, entregas.length);
  }
  await app
    .get(BitacoraService)
    .registrar(
      { accion: 'crear', entidad_tipo: AMPLIACION_RECIENTE, entidad_id: empresa_id },
      auditoriaDemo,
    );
}
