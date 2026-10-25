import { Injectable } from '@nestjs/common';
import {
  movimientoInventarioRegistrarSchema,
  movimientoInventarioSchema,
  type MovimientoInventario,
} from 'shared';
import { Prisma, type MovimientoInventario as FilaMovimiento } from '../generated/prisma/client.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';

const DecimalInventario = Prisma.Decimal.clone({ precision: 40 });

function representar(fila: FilaMovimiento): MovimientoInventario {
  const { solicitud_hash, ...publicos } = fila;
  void solicitud_hash;
  return movimientoInventarioSchema.parse({
    ...publicos,
    cantidad: fila.cantidad.toFixed(3),
    costo_unitario: fila.costo_unitario?.toFixed(2) ?? null,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    ocurrio_en: fila.ocurrio_en.toISOString(),
  });
}

function estadoInvalido(detalle: string): never {
  throw new ProblemException(409, 'ESTADO_INVALIDO', detalle);
}

@Injectable()
export class InventarioService {
  constructor(private readonly tenant: TenantContext) {}

  /** El llamador comprueba permisos/capacidades; aquí se comparte su transacción y RLS. */
  async registrarMovimiento(
    entrada: unknown,
    solicitud_hash?: string,
  ): Promise<MovimientoInventario> {
    if (solicitud_hash !== undefined && !/^[a-f0-9]{64}$/.test(solicitud_hash))
      throw new Error('La huella interna no es válida.');
    const validacion = movimientoInventarioRegistrarSchema.safeParse(entrada);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa los datos del movimiento de inventario.',
      );
    const datos = {
      ...validacion.data,
      cantidad: new DecimalInventario(validacion.data.cantidad).toFixed(3),
      costo_unitario:
        validacion.data.costo_unitario === null
          ? null
          : new DecimalInventario(validacion.data.costo_unitario).toFixed(2),
      ocurrio_en: new Date(validacion.data.ocurrio_en).toISOString(),
    };
    const db = this.tenant.db;
    const { empresa_id, membresia_id } = this.tenant.sesion;

    // Un bloqueo por negocio cubre claves repetidas, primeras existencias y reversas.
    // Se libera al terminar la transacción exterior, incluidos documentos con varias partidas.
    const bloqueo = `nucleo:inventario:${empresa_id}`;
    await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${bloqueo}::text, 0))::text`;
    const anterior = await db.movimientoInventario.findUnique({
      where: {
        empresa_id_clave_idempotencia: { empresa_id, clave_idempotencia: datos.clave_idempotencia },
      },
    });
    if (anterior) {
      if (anterior.solicitud_hash !== (solicitud_hash ?? null))
        estadoInvalido('La clave de inventario ya se usó con otra captura.');
      const guardado = representar(anterior);
      if (
        Object.entries(datos).some(
          ([campo, valor]) => guardado[campo as keyof MovimientoInventario] !== valor,
        )
      )
        estadoInvalido(
          'La clave de inventario ya se usó con otros datos. Conserva los datos originales.',
        );
      return guardado;
    }

    if (datos.revierte_a) {
      const original = await db.movimientoInventario.findUnique({
        where: { empresa_id_id: { empresa_id, id: datos.revierte_a } },
      });
      if (
        !original ||
        original.almacen_id !== datos.almacen_id ||
        original.producto_id !== datos.producto_id ||
        !original.cantidad.negated().equals(datos.cantidad)
      )
        estadoInvalido(
          'La reversa debe compensar el movimiento original del mismo producto y almacén.',
        );
      if (
        await db.movimientoInventario.findFirst({
          where: { empresa_id, revierte_a: datos.revierte_a },
        })
      )
        estadoInvalido('El movimiento de inventario ya tiene una reversa.');
    } else {
      // Mantener vigentes producto y almacén hasta confirmar, incluso ante un archivo concurrente.
      const productos = await db.$queryRaw<{ controla_inventario: boolean }[]>`
        SELECT controla_inventario FROM producto
        WHERE empresa_id=${empresa_id}::uuid AND id=${datos.producto_id}::uuid
          AND eliminado_en IS NULL AND activo FOR SHARE`;
      const almacenes = await db.$queryRaw<{ id: string }[]>`
        SELECT id FROM almacen WHERE empresa_id=${empresa_id}::uuid AND id=${datos.almacen_id}::uuid
          AND eliminado_en IS NULL AND activo FOR SHARE`;
      if (!productos[0] || !almacenes[0])
        throw new ProblemException(
          404,
          'NO_ENCONTRADO',
          'El producto o almacén no está disponible.',
        );
      if (!productos[0].controla_inventario)
        estadoInvalido('El producto no controla inventario. Revisa su configuración.');
    }

    const empresas = await db.$queryRaw<{ permite_stock_negativo: boolean }[]>`
      SELECT permite_stock_negativo FROM empresa WHERE id=${empresa_id}::uuid FOR SHARE`;
    if (!empresas[0])
      throw new ProblemException(404, 'NO_ENCONTRADO', 'El negocio no está disponible.');
    const llave = { empresa_id, almacen_id: datos.almacen_id, producto_id: datos.producto_id };
    const existencia = await db.existencia.findUnique({
      where: { empresa_id_almacen_id_producto_id: llave },
    });
    const cantidad = new DecimalInventario(existencia?.cantidad.toString() ?? '0').plus(
      datos.cantidad,
    );
    if (cantidad.abs().gt('99999999999.999'))
      estadoInvalido('La existencia excedería la cantidad máxima permitida. Revisa el movimiento.');
    if (cantidad.isNegative() && !empresas[0].permite_stock_negativo)
      estadoInvalido('No hay existencia suficiente. Registra una entrada o revisa la cantidad.');
    if (existencia?.eliminado_en)
      estadoInvalido(
        'La existencia está desactivada. Revisa el registro antes de mover inventario.',
      );

    const movimiento = await db.movimientoInventario.create({
      data: {
        ...datos,
        solicitud_hash: solicitud_hash ?? null,
        empresa_id,
        ocurrio_en: new Date(datos.ocurrio_en),
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });
    await db.existencia.upsert({
      where: { empresa_id_almacen_id_producto_id: llave },
      create: {
        ...llave,
        cantidad: cantidad.toFixed(3),
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
      update: { cantidad: cantidad.toFixed(3), actualizado_por: membresia_id },
    });
    return representar(movimiento);
  }
}
