import { Injectable, NotFoundException } from '@nestjs/common';
import {
  calcularTotales,
  calcularPartida,
  claveEmisionSchema,
  notaVentaEmitirEntradaSchema,
  vencimientoNota,
} from 'shared';
import type { NotaVenta, NotaVentaPartida } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
export interface PartidaEmision {
  partida: NotaVentaPartida;
  costo: string | null;
  inventario: boolean;
}
export type PreparacionEmision =
  | { repetida: true }
  | {
      repetida: false;
      clave: string;
      version: number;
      almacen_id: string | null;
      vencimiento: string;
      hoy: string;
      partidas: PartidaEmision[];
    };
@Injectable()
export class EmisionNotaService {
  constructor(private readonly tenant: TenantContext) {}
  /** El llamador ya autorizó la escritura y bloqueó la cabecera dentro de la petición. */
  async preparar(
    f: NotaVenta,
    entrada: { version: number },
    clave: unknown,
  ): Promise<PreparacionEmision> {
    const e = notaVentaEmitirEntradaSchema.parse(entrada),
      validacion = claveEmisionSchema.safeParse(clave);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Envía Idempotency-Key con una clave de emisión válida.',
      );
    if (f.clave_emision === validacion.data) {
      if (f.version_emision !== e.version)
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'La clave de emisión ya se usó con otra versión.',
        );
      return { repetida: true };
    }
    const usada = await this.tenant.db.notaVenta.findFirst({
      where: { empresa_id: f.empresa_id, clave_emision: validacion.data },
      select: { id: true },
    });
    if (usada)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La clave de emisión ya corresponde a otra nota.',
      );
    if (f.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La nota cambió. Actualiza antes de emitir.',
      );
    if (f.estado !== 'borrador')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Solo puedes emitir una nota en borrador.',
      );
    if (f.creado_por !== this.tenant.sesion.membresia_id)
      throw new ProblemException(403, 'SIN_PERMISO', 'Solo quien creó el borrador puede emitirlo.');
    const filas = await this.tenant.db.notaVentaPartida.findMany({
      where: { empresa_id: f.empresa_id, nota_venta_id: f.id, eliminado_en: null },
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      take: 101,
    });
    const calculadas = filas.map((p) =>
      calcularPartida({
        cantidad: p.cantidad.toFixed(3),
        precio_unitario: p.precio_unitario.toFixed(2),
        precio_incluye_iva: p.precio_incluye_iva,
        descuento_pct: p.descuento_pct.toFixed(4),
        tasa_impuesto: p.tasa_impuesto.toFixed(4),
        exento: p.exento,
      }),
    );
    const totales = calcularTotales(calculadas);
    if (
      !filas.length ||
      filas.length > 100 ||
      filas.some((p, i) =>
        ['importe', 'impuesto_monto', 'total_partida'].some(
          (k) =>
            p[k as 'importe' | 'impuesto_monto' | 'total_partida'].toFixed(2) !==
            calculadas[i]?.[k as 'importe' | 'impuesto_monto' | 'total_partida'],
        ),
      ) ||
      Object.entries(totales).some(([k, v]) => f[k as keyof typeof totales].toFixed(2) !== v)
    )
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Revisa las partidas y los totales antes de emitir.',
      );
    const productos = new Map<string, { costo: string | null; controla_inventario: boolean }>();
    for (const id of [
      ...new Set(filas.flatMap((p) => (p.producto_id ? [p.producto_id] : []))),
    ].sort()) {
      const [p] = await this.tenant.db.$queryRaw<
        Array<{ costo: string | null; controla_inventario: boolean }>
      >`SELECT costo::text,controla_inventario FROM producto WHERE empresa_id=${f.empresa_id}::uuid AND id=${id}::uuid AND activo AND eliminado_en IS NULL FOR SHARE`;
      if (!p) throw new NotFoundException();
      productos.set(id, p);
    }
    const partidas = filas.map((partida) => {
      const p = partida.producto_id ? productos.get(partida.producto_id) : undefined;
      return { partida, costo: p?.costo ?? null, inventario: p?.controla_inventario ?? false };
    });
    let almacen_id = f.almacen_id;
    if (partidas.some((p) => p.inventario)) {
      const filas = almacen_id
        ? await this.tenant.db.$queryRaw<
            Array<{ id: string }>
          >`SELECT id FROM almacen WHERE empresa_id=${f.empresa_id}::uuid AND id=${almacen_id}::uuid AND activo AND eliminado_en IS NULL FOR SHARE`
        : await this.tenant.db.$queryRaw<
            Array<{ id: string }>
          >`SELECT id FROM almacen WHERE empresa_id=${f.empresa_id}::uuid AND es_principal AND activo AND eliminado_en IS NULL ORDER BY id LIMIT 1 FOR SHARE`;
      if (!filas[0])
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'Selecciona un almacén activo antes de emitir.',
        );
      almacen_id = filas[0].id;
    }
    const cliente = await this.tenant.db.cliente.findUnique({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id: f.cliente_id } },
      select: { dias_credito: true },
    });
    const [reloj] = await this.tenant.db.$queryRaw<
      Array<{ hoy: string }>
    >`SELECT (now() AT TIME ZONE zona_horaria)::date::text hoy FROM empresa WHERE id=${f.empresa_id}::uuid`;
    if (!cliente || !reloj) throw new NotFoundException();
    let vencimiento: string;
    try {
      vencimiento = vencimientoNota(
        f.fecha_emision.toISOString().slice(0, 10),
        f.condicion_pago as 'contado' | 'credito',
        cliente.dias_credito,
      );
    } catch {
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa la fecha de emisión y los días de crédito del cliente.',
      );
    }
    return {
      repetida: false,
      clave: validacion.data,
      version: e.version,
      almacen_id,
      vencimiento,
      hoy: reloj.hoy,
      partidas,
    };
  }
}
