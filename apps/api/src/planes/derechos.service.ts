import { Injectable } from '@nestjs/common';
import { LIMITES, empresaSuscripcionRespuestaSchema } from 'shared';
import type { Limite } from 'shared';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { aplicarAjustes, resolverVigencia } from './derechos.js';
import type { Prisma } from '../generated/prisma/client.js';

const seleccionPlan = {
  id: true,
  clave: true,
  nombre: true,
  precio_mensual_mxn: true,
  precio_anual_mxn: true,
} as const satisfies Prisma.PlanSelect;

@Injectable()
export class DerechosService {
  constructor(private readonly tenant: TenantContext) {}

  async vigentes() {
    return this.enTransaccion(this.tenant.db, this.tenant.sesion.empresa_id);
  }

  /** Para autenticación pública con empresa localizada y comprobada por el servidor, nunca del cuerpo. */
  async enTransaccion(db: Prisma.TransactionClient, empresa_id: string) {
    const ahora = new Date();
    const suscripcion = await db.suscripcion.findFirst({
      where: { empresa_id, eliminado_en: null, inicio_en: { lte: ahora } },
      orderBy: [{ inicio_en: 'desc' }, { creado_en: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        empresa_id: true,
        plan_id: true,
        estado: true,
        periodicidad: true,
        inicio_en: true,
        periodo_actual_fin: true,
        gracia_hasta: true,
        cancelar_al_final: true,
      },
    });
    if (!suscripcion)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El negocio no tiene una suscripción disponible. Solicita la revisión del plan.',
      );
    // Una conexión transaccional: cada consulta espera a la anterior.
    const planContratado = await db.plan.findUniqueOrThrow({
      where: { id: suscripcion.plan_id },
      select: seleccionPlan,
    });
    const vigencia = resolverVigencia(suscripcion, ahora);
    const fin =
      suscripcion.periodo_actual_fin ??
      (suscripcion.estado === 'en_gracia' ? suscripcion.gracia_hasta : null);
    const regresoGratis =
      planContratado.clave !== 'gratis' &&
      suscripcion.estado !== 'prueba' &&
      fin !== null &&
      fin <= ahora &&
      vigencia.modo !== 'escritura' &&
      (vigencia.estado_efectivo === 'cancelada' ||
        !suscripcion.gracia_hasta ||
        suscripcion.gracia_hasta <= ahora);
    // El contrato y los ajustes anteriores quedan disponibles para auditoría.
    const plan = regresoGratis
      ? await db.plan.findUniqueOrThrow({ where: { clave: 'gratis' }, select: seleccionPlan })
      : planContratado;
    const capacidades = await db.planCapacidad.findMany({
      where: { plan_id: plan.id },
      select: { capacidad_clave: true },
    });
    const limites = await db.planLimite.findMany({
      where: { plan_id: plan.id },
      select: { limite_clave: true, valor: true },
    });
    const ajustes = regresoGratis
      ? []
      : await db.suscripcionAjuste.findMany({
          where: {
            empresa_id,
            suscripcion_id: suscripcion.id,
            activo: true,
            eliminado_en: null,
            OR: [{ vigente_hasta: null }, { vigente_hasta: { gt: ahora } }],
          },
          orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
          select: { tipo: true, clave: true, valor: true },
        });
    const base = {} as Record<Limite, number | null>;
    for (const clave of LIMITES) {
      const fila = limites.find((limite) => limite.limite_clave === clave);
      if (!fila)
        throw new Error(
          `Plan "${plan.id}" (${plan.clave}) sin límite "${clave}". Vuelve a ejecutar el script de siembra de catálogos.`,
        );
      base[clave] = fila.valor;
    }
    const efectivos = aplicarAjustes(
      capacidades.map((fila) => fila.capacidad_clave),
      base,
      ajustes,
    );
    return {
      suscripcion: {
        id: suscripcion.id,
        empresa_id,
        estado: suscripcion.estado,
        periodicidad: suscripcion.periodicidad,
        inicio_en: suscripcion.inicio_en.toISOString(),
        periodo_actual_fin: suscripcion.periodo_actual_fin?.toISOString() ?? null,
        gracia_hasta: suscripcion.gracia_hasta?.toISOString() ?? null,
        cancelar_al_final: suscripcion.cancelar_al_final,
      },
      estado_efectivo: vigencia.estado_efectivo,
      modo: regresoGratis ? ('escritura' as const) : vigencia.modo,
      plan: {
        ...plan,
        precio_mensual_mxn: plan.precio_mensual_mxn.toFixed(2),
        precio_anual_mxn: plan.precio_anual_mxn.toFixed(2),
      },
      ...efectivos,
    };
  }

  async consultar() {
    const derechos = await this.vigentes();
    const db = this.tenant.db;
    const empresa_id = this.tenant.sesion.empresa_id;
    const ahora = new Date();
    const usuarios = await db.membresia.count({
      where: {
        empresa_id,
        eliminado_en: null,
        estado: 'activa',
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
      },
    });
    const archivos = await db.archivo.aggregate({
      where: { empresa_id, eliminado_en: null },
      _sum: { tamano_bytes: true, miniatura_tamano_bytes: true },
    });
    const clientes = await db.cliente.count({ where: { empresa_id, eliminado_en: null } });
    const productos = await db.producto.count({ where: { empresa_id, eliminado_en: null } });
    const bytes = (archivos._sum.tamano_bytes ?? 0n) + (archivos._sum.miniatura_tamano_bytes ?? 0n);
    const mb = `${bytes / 1_000_000n}.${(bytes % 1_000_000n).toString().padStart(6, '0')}`;
    return empresaSuscripcionRespuestaSchema.parse({
      ...derechos,
      limites: {
        usuarios: { maximo: derechos.limites.usuarios, usado: usuarios.toString() },
        clientes: { maximo: derechos.limites.clientes, usado: clientes.toString() },
        productos: { maximo: derechos.limites.productos, usado: productos.toString() },
        archivos_mb: { maximo: derechos.limites.archivos_mb, usado: mb },
      },
    });
  }
}
