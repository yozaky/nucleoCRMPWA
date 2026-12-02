import type { INestApplicationContext } from '@nestjs/common';
import { arcoCrearSchema, crearId } from 'shared';
import { AlmacenesService } from '../catalogos/almacenes.service.js';
import { CategoriasService } from '../catalogos/categorias.service.js';
import { ClienteEtiquetasService } from '../clientes/cliente-etiquetas.service.js';
import { ClientesService } from '../clientes/clientes.service.js';
import { ContactosService } from '../clientes/contactos.service.js';
import { DireccionesService } from '../clientes/direcciones.service.js';
import { EtiquetasService } from '../clientes/etiquetas.service.js';
import { NotasService } from '../clientes/notas.service.js';
import type { TenantContext } from '../common/tenant-context.js';
import { OportunidadesService } from '../crm/oportunidades.service.js';
import { TareasService } from '../crm/tareas.service.js';
import { InventarioService } from '../inventario/inventario.service.js';
import { ArcoService } from '../privacidad/arco.service.js';
import { ProductosService } from '../productos/productos.service.js';
import { auditoriaDemo, ErrorDemo, moverFecha, type AvanzarDemo } from './demo-contexto.js';

const sectores = [
  'Taller',
  'Papelería',
  'Distribuidora',
  'Constructora',
  'Cafetería',
  'Ferretería',
  'Empaques',
  'Mantenimiento',
  'Oficinas',
  'Cooperativa',
];
const nombres = ['Faro', 'Brisa', 'Mirador', 'Jacaranda', 'Alameda'];

export async function sembrarCrmDemo(
  app: INestApplicationContext,
  tenant: TenantContext,
  hoy: string,
  avanzar?: AvanzarDemo,
) {
  const clientesService = app.get(ClientesService);
  const clientes = [];
  const nombresClientes = sectores.flatMap((s) => nombres.map((n) => `${s} ${n}`));
  const conSeguimiento = Math.min(10, nombresClientes.length);
  const total = nombresClientes.length + conSeguimiento + 1;
  avanzar?.(0, total);
  for (const [i, nombre] of nombresClientes.entries()) {
    const telefono = `+120255501${String(i).padStart(2, '0')}`;
    const cliente = await clientesService.crear(
      {
        tipo: i < 40 ? 'empresa' : 'persona',
        ciclo: i < 30 ? 'cliente' : i < 45 ? 'prospecto' : 'inactivo',
        nombre,
        correo: `cliente-${i + 1}@example.test`,
        telefono,
        whatsapp: telefono,
        dias_credito: 15,
        limite_credito: '15000.00',
        acepta_contacto: i % 7 !== 6,
      },
      auditoriaDemo,
    );
    clientes.push(cliente);
    avanzar?.(i + 1, total);
  }

  const { empresa_id } = tenant.sesion;
  const etapas = await tenant.db.pipelineEtapa.findMany({
    where: { empresa_id },
    orderBy: { orden: 'asc' },
  });
  const [primera, segunda, tercera, ganada, perdida] = etapas;
  if (!primera || !segunda || !tercera || !ganada || !perdida) {
    throw new ErrorDemo('Faltan etapas del tablero en la demostración.');
  }
  const abiertas = [primera, segunda, tercera];
  const etiquetasService = app.get(EtiquetasService);
  const frecuente = await etiquetasService.crear(
    { nombre: 'Frecuente', color: '#1B4965' },
    auditoriaDemo,
  );
  const mayoreo = await etiquetasService.crear(
    { nombre: 'Mayoreo', color: '#1E7B4A' },
    auditoriaDemo,
  );
  const oportunidades = app.get(OportunidadesService);
  const tareas = app.get(TareasService);

  for (const [i, cliente] of clientes.slice(0, conSeguimiento).entries()) {
    await app.get(ContactosService).crear(
      cliente.id,
      {
        nombre: `Compras de ${cliente.nombre}`,
        puesto: 'Compras',
        telefono: cliente.telefono,
        es_principal: true,
      },
      auditoriaDemo,
    );
    await app.get(DireccionesService).crear(
      cliente.id,
      {
        tipo: 'entrega',
        calle: 'Andador de demostración',
        num_exterior: String(100 + i),
        municipio: 'Municipio de Ejemplo',
        estado: 'Ciudad de México',
      },
      auditoriaDemo,
    );
    await app
      .get(ClienteEtiquetasService)
      .asignar(
        cliente.id,
        { etiqueta_id: i % 2 === 0 ? frecuente.id : mayoreo.id, version: null },
        auditoriaDemo,
      );
    const etapa = abiertas[i % abiertas.length] ?? primera;
    const oportunidad = await oportunidades.crear(
      {
        cliente_id: cliente.id,
        etapa_id: etapa.id,
        titulo: `Resurtido para ${cliente.nombre}`,
        monto_estimado: `${1500 + i * 325}.00`,
        cierre_estimado: moverFecha(hoy, 5 + i),
      },
      auditoriaDemo,
    );
    if (i === 3 || i === 4) {
      await oportunidades.mover(oportunidad.id, {
        version: oportunidad.version,
        etapa_id: i === 3 ? ganada.id : perdida.id,
        ...(i === 4 ? { motivo_perdida: 'El cliente pospuso el resurtido.' } : {}),
      });
    }
    const tarea = await tareas.crear(
      {
        cliente_id: cliente.id,
        oportunidad_id: oportunidad.id,
        titulo: `Revisar pedido con ${cliente.nombre}`,
        vence_en: `${moverFecha(hoy, i < 4 ? 0 : i - 5)}T11:00:00-06:00`,
        prioridad: i % 3 === 0 ? 'alta' : 'media',
      },
      auditoriaDemo,
    );
    if (i === 2) await tareas.completar(tarea.id, tarea.version);
    await app.get(NotasService).crear(
      cliente.id,
      {
        contenido: 'Confirmar disponibilidad y horario de entrega antes de preparar el pedido.',
        fijada: i === 0,
      },
      auditoriaDemo,
    );
    avanzar?.(nombresClientes.length + i + 1, total);
  }
  const clienteArco = clientes[0];
  if (!clienteArco) throw new ErrorDemo('Faltan clientes de demostración.');
  await app.get(ArcoService).crear(
    arcoCrearSchema.parse({
      id: crearId(),
      cliente_id: clienteArco.id,
      usuario_id: null,
      derecho: 'rectificacion',
      solicitante: clienteArco.nombre,
      contacto: 'privacidad@example.test',
      descripcion: 'Solicitud de práctica para corregir el domicilio de entrega.',
    }),
    auditoriaDemo,
  );
  avanzar?.(total, total);
  return clientes;
}

export const familias = [
  { categoria: 'Empaque', producto: 'Caja de cartón', precio: 35 },
  { categoria: 'Papelería', producto: 'Papel bond', precio: 95 },
  { categoria: 'Limpieza', producto: 'Paño de microfibra', precio: 58 },
  { categoria: 'Seguridad', producto: 'Guantes de trabajo', precio: 145 },
  { categoria: 'Herramientas', producto: 'Juego de brocas', precio: 180 },
  { categoria: 'Organización', producto: 'Charola apilable', precio: 210 },
  { categoria: 'Mostrador', producto: 'Portaetiquetas', precio: 72 },
  { categoria: 'Servicios', producto: 'Preparación de paquetes', precio: 320 },
];

export async function sembrarCatalogoDemo(
  app: INestApplicationContext,
  tenant: TenantContext,
  hoy: string,
  avanzar?: AvanzarDemo,
) {
  const { empresa_id } = tenant.sesion;
  const db = tenant.db;
  const principal = await db.almacen.findFirstOrThrow({
    where: { empresa_id, es_principal: true },
  });
  const secundario = await app.get(AlmacenesService).crear({ nombre: 'Mostrador' }, auditoriaDemo);
  const unidades = await db.unidadMedida.findMany({ where: { clave_sat: { in: ['H87', 'E48'] } } });
  const impuestos = await db.impuesto.findMany({ where: { empresa_id: null } });
  const inventario = app.get(InventarioService);
  const categorias = app.get(CategoriasService);
  const productosService = app.get(ProductosService);
  const productos = [];
  const variantes = 10;
  const total = familias.length * variantes;
  avanzar?.(0, total);

  for (const [i, familia] of familias.entries()) {
    const categoria = await categorias.crear({ nombre: familia.categoria }, auditoriaDemo);
    const servicio = familia.categoria === 'Servicios';
    const unidad = unidades.find((u) => u.clave_sat === (servicio ? 'E48' : 'H87'));
    const impuesto = impuestos.find(
      (t) => t.clave === (servicio ? 'exento' : i === 6 ? 'iva_8' : 'iva_16'),
    );
    if (!unidad || !impuesto)
      throw new ErrorDemo('Faltan unidades o impuestos. Ejecuta pnpm db:seed.');

    for (let variante = 1; variante <= variantes; variante++) {
      const producto = await productosService.crear(
        {
          tipo: servicio ? 'servicio' : 'producto',
          nombre: `${familia.producto} · modelo ${variante}`,
          sku: `DEMO-${i + 1}-${String(variante).padStart(2, '0')}`,
          categoria_id: categoria.id,
          unidad_id: unidad.id,
          impuesto_id: impuesto.id,
          precio_venta: `${familia.precio + 12 * variante}.90`,
          precio_incluye_iva: variante % 2 === 0,
          costo: servicio ? null : `${familia.precio - 12 + 7 * variante}.40`,
          controla_inventario: !servicio,
          stock_minimo: servicio ? null : '8.000',
          activo: true,
        },
        auditoriaDemo,
      );
      productos.push({
        producto,
        unidad: unidad.abreviatura,
        tasa_impuesto: impuesto.tasa?.toFixed(4) ?? '0.0000',
        exento: impuesto.clave === 'exento',
      });
      const existencias = servicio
        ? []
        : ([
            [principal, variante === variantes ? '4.000' : '65.000'],
            [secundario, variante === variantes ? '1.000' : '15.000'],
          ] as const);
      for (const [almacen, cantidad] of existencias) {
        await inventario.registrarMovimiento({
          almacen_id: almacen.id,
          producto_id: producto.id,
          tipo: 'entrada',
          cantidad,
          costo_unitario: producto.costo ?? null,
          motivo: 'Inventario inicial de demostración',
          ref_tipo: null,
          ref_id: null,
          ref_partida_id: null,
          revierte_a: null,
          clave_idempotencia: `demo:entrada:${producto.id}:${almacen.id}`,
          ocurrio_en: `${moverFecha(hoy, -65)}T10:00:00-06:00`,
        });
      }
      avanzar?.(productos.length, total);
    }
  }
  return { productos, principal };
}
