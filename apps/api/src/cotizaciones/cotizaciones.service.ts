import { Injectable, NotFoundException } from '@nestjs/common';
import {
  calcularPartida,
  calcularTotales,
  crearId,
  cotizacionCrearEntradaSchema,
  cotizacionActualizarEntradaSchema,
  cotizacionDetalleSchema,
  cotizacionesListaSchema,
  cotizacionEnviarEntradaSchema,
  type CotizacionCrearEntrada,
  type CotizacionActualizarEntrada,
  type CotizacionesConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { ClienteRelacionesService } from '../clientes/cliente-relaciones.service.js';
import { ClienteReglasService } from '../clientes/cliente-reglas.service.js';
import { OportunidadesService } from '../crm/oportunidades.service.js';
import { ActividadesService } from '../crm/actividades.service.js';
import { FoliosService } from '../folios/folios.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { Cotizacion, Prisma } from '../generated/prisma/client.js';
import { datosCotizacion, datosCotizacionPartida } from './cotizacion-respuesta.js';
type Cabecera = Omit<CotizacionCrearEntrada, 'partidas'>;
@Injectable()
export class CotizacionesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
    private readonly clientes: ClienteRelacionesService,
    private readonly personas: ClienteReglasService,
    private readonly oportunidades: OportunidadesService,
    private readonly folios: FoliosService,
    private readonly bitacora: BitacoraService,
    private readonly actividades: ActividadesService,
  ) {}
  private async filtro() {
    await this.autorizacion.exigir('ventas.ver', 'clientes.ver');
    if (this.tenant.sesion.rol === 'caja_almacen')
      throw new ProblemException(403, 'SIN_PERMISO', 'Tu rol no permite consultar cotizaciones.');
    const derecho = await this.derechos.vigentes();
    if (!derecho.capacidades.includes('ventas'))
      throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye ventas.');
    if (derecho.modo === 'exportacion')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción solo permite exportar.');
    return {
      empresa_id: this.tenant.sesion.empresa_id,
      eliminado_en: null,
      ...(await this.autorizacion.filtroPropiedad('ventas.ver', 'vendedor_id')),
      cliente: {
        is: {
          eliminado_en: null,
          bloqueado_en: null,
          anonimizado_en: null,
          ...(await this.autorizacion.filtroPropiedad('clientes.ver', 'responsable_id')),
        },
      },
    } satisfies Prisma.CotizacionWhereInput;
  }
  private async escritura() {
    await this.tenant.db
      .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    await this.membresias.canActivate();
    await this.autorizacion.exigir('ventas.cotizar', 'ventas.ver', 'clientes.ver');
    const d = await this.derechos.vigentes();
    if (!d.capacidades.includes('ventas'))
      throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye ventas.');
    if (d.modo !== 'escritura')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La suscripción no permite guardar cotizaciones.',
      );
  }
  private async obtener(id: string, escritura = false) {
    const referencia = await this.tenant.db.cotizacion.findFirst({
      where: { ...(await this.filtro()), id },
      select: { cliente_id: true },
    });
    if (!referencia) throw new NotFoundException();
    await this.clientes.autorizarConsulta(referencia.cliente_id);
    const empresa = this.tenant.sesion.empresa_id;
    if (escritura)
      await this.tenant.db
        .$queryRaw`SELECT id FROM cotizacion WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid FOR UPDATE`;
    else
      await this.tenant.db
        .$queryRaw`SELECT id FROM cotizacion WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid FOR SHARE`;
    const f = await this.tenant.db.cotizacion.findFirst({
      where: { ...(await this.filtro()), id },
    });
    if (!f) throw new NotFoundException();
    if (f.cliente_id !== referencia.cliente_id)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La cotización cambió de cliente. Vuelve a abrirla.',
      );
    return f;
  }
  async listar(c: CotizacionesConsulta) {
    const where = await this.filtro();
    if (c.cliente_id) await this.clientes.autorizarConsulta(c.cliente_id);
    const filas = await this.tenant.db.cotizacion.findMany({
      where: {
        AND: [
          where,
          c.cursor ? { id: { gt: c.cursor } } : {},
          c.cliente_id ? { cliente_id: c.cliente_id } : {},
          c.estado ? { estado: c.estado } : {},
          c.q
            ? {
                OR: [
                  { folio: { contains: c.q, mode: 'insensitive' } },
                  { cliente: { is: { nombre: { contains: c.q, mode: 'insensitive' } } } },
                ],
              }
            : {},
        ],
      },
      orderBy: { id: 'asc' },
      take: c.limit + 1,
      include: { cliente: { select: { nombre: true } } },
    });
    const datos = filas
      .slice(0, c.limit)
      .map(({ cliente, ...f }) => ({ ...datosCotizacion(f), cliente_nombre: cliente.nombre }));
    return cotizacionesListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > c.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }
  async consultar(id: string) {
    return this.detalle(await this.obtener(id));
  }
  private async detalle(f: Cotizacion) {
    const cliente = await this.tenant.db.cliente.findUnique({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id: f.cliente_id } },
      select: { nombre: true },
    });
    if (!cliente) throw new NotFoundException();
    const filas = await this.tenant.db.cotizacionPartida.findMany({
      where: { empresa_id: f.empresa_id, cotizacion_id: f.id, eliminado_en: null },
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      take: 101,
    });
    return cotizacionDetalleSchema.parse({
      cotizacion: datosCotizacion(f),
      cliente_nombre: cliente.nombre,
      partidas: filas.map(datosCotizacionPartida),
    });
  }
  private async referencias(e: Cabecera) {
    await this.clientes.autorizarConsulta(e.cliente_id);
    const alcance = await this.autorizacion.alcance('ventas.cotizar');
    if (alcance === 'propios' && e.vendedor_id !== this.tenant.sesion.membresia_id)
      throw new ProblemException(403, 'SIN_PERMISO', 'Solo puedes cotizar a tu nombre.');
    await this.personas.responsable(e.vendedor_id ?? null, alcance);
    if (e.oportunidad_id) {
      const o = await this.oportunidades.recuperar(e.oportunidad_id);
      if (o.eliminado_en || o.cliente_id !== e.cliente_id) throw new NotFoundException();
    }
  }
  private cabecera(e: Cabecera) {
    if (e.vigencia_hasta && e.vigencia_hasta < e.fecha_emision)
      throw new ProblemException(
        400,
        'VALIDACION',
        'La vigencia debe ser igual o posterior a la fecha de emisión.',
      );
    return {
      cliente_id: e.cliente_id,
      oportunidad_id: e.oportunidad_id ?? null,
      vendedor_id: e.vendedor_id ?? null,
      fecha_emision: new Date(e.fecha_emision + 'T00:00:00Z'),
      vigencia_hasta: e.vigencia_hasta ? new Date(e.vigencia_hasta + 'T00:00:00Z') : null,
      moneda: 'MXN',
      condiciones: e.condiciones ?? null,
      notas_internas: e.notas_internas ?? null,
    };
  }
  private async partidas(entradas: CotizacionCrearEntrada['partidas']) {
    const resultado = [];
    for (const e of entradas) {
      let descripcion = e.descripcion,
        unidad = e.unidad,
        impuesto_id = e.impuesto_id ?? null;
      if (e.producto_id) {
        const filas = await this.tenant.db.$queryRaw<
          Array<{ nombre: string; unidad: string; impuesto_id: string }>
        >`SELECT p.nombre,u.abreviatura unidad,p.impuesto_id FROM producto p JOIN unidad_medida u ON u.id=p.unidad_id WHERE p.empresa_id=${this.tenant.sesion.empresa_id}::uuid AND p.id=${e.producto_id}::uuid AND p.activo AND p.eliminado_en IS NULL FOR SHARE OF p`;
        const p = filas[0];
        if (!p) throw new NotFoundException();
        descripcion = p.nombre;
        unidad = p.unidad;
        if (e.impuesto_id === undefined) impuesto_id = p.impuesto_id;
      }
      let tasa = e.tasa_impuesto,
        exento = e.exento ?? false;
      if (impuesto_id) {
        // Las filas del sistema son de solo consulta; FOR SHARE también exige la política UPDATE.
        let filas = await this.tenant.db.$queryRaw<
          Array<{ clave: string; tipo: string; tasa: string | null }>
        >`SELECT clave,tipo,tasa::text FROM impuesto WHERE id=${impuesto_id}::uuid AND empresa_id IS NULL AND eliminado_en IS NULL`;
        if (!filas.length)
          filas = await this.tenant.db.$queryRaw<
            Array<{ clave: string; tipo: string; tasa: string | null }>
          >`SELECT clave,tipo,tasa::text FROM impuesto WHERE id=${impuesto_id}::uuid AND empresa_id=${this.tenant.sesion.empresa_id}::uuid AND eliminado_en IS NULL FOR SHARE`;
        const i = filas[0];
        if (!i) throw new NotFoundException();
        tasa = i.tasa ?? '0.0000';
        exento = i.clave === 'exento';
        if (
          i.tipo !== 'IVA' ||
          calcularPartida({ ...e, exento: e.exento ?? false }).tasa_impuesto !== tasa ||
          (e.exento !== undefined && e.exento !== exento)
        )
          throw new ProblemException(
            400,
            'VALIDACION',
            'La tasa y condición exenta deben coincidir con el impuesto seleccionado.',
          );
      }
      const calculada = calcularPartida({ ...e, tasa_impuesto: tasa, exento });
      resultado.push({
        orden: e.orden,
        producto_id: e.producto_id ?? null,
        descripcion,
        unidad,
        impuesto_id,
        exento,
        cantidad: calculada.cantidad,
        precio_unitario: calculada.precio_unitario,
        precio_incluye_iva: calculada.precio_incluye_iva,
        descuento_pct: calculada.descuento_pct,
        tasa_impuesto: calculada.tasa_impuesto,
        importe: calculada.importe,
        impuesto_monto: calculada.impuesto_monto,
        total_partida: calculada.total_partida,
      });
    }
    return resultado;
  }
  private guardarPartidas(
    id: string,
    partidas: Awaited<ReturnType<CotizacionesService['partidas']>>,
  ) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    return this.tenant.db.cotizacionPartida.createMany({
      data: partidas.map((p) => ({
        ...p,
        id: crearId(),
        empresa_id,
        cotizacion_id: id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      })),
    });
  }
  async crear(entrada: CotizacionCrearEntrada, auditoria: DatosAuditoria) {
    const e = cotizacionCrearEntradaSchema.parse(entrada);
    await this.escritura();
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const cabecera = {
      ...e,
      vendedor_id: e.vendedor_id === undefined ? membresia_id : e.vendedor_id,
    };
    await this.referencias(cabecera);
    const partidas = await this.partidas(e.partidas),
      totales = calcularTotales(partidas);
    const f = await this.tenant.db.cotizacion.create({
      data: {
        ...this.cabecera(cabecera),
        ...totales,
        id: crearId(),
        empresa_id,
        folio: await this.folios.siguiente('cotizacion'),
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });
    await this.guardarPartidas(f.id, partidas);
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'cotizacion', entidad_id: f.id },
      auditoria,
    );
    return this.detalle(f);
  }
  async cambiarEstado(
    id: string,
    entrada: { version: number },
    estado: 'enviada' | 'aceptada' | 'rechazada',
    auditoria: DatosAuditoria,
  ) {
    const e = cotizacionEnviarEntradaSchema.parse(entrada);
    await this.escritura();
    const f = await this.obtener(id, true);
    if (f.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La cotización cambió. Vuelve a abrirla.',
      );
    const anterior = estado === 'enviada' ? 'borrador' : 'enviada';
    if (f.estado !== anterior)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El estado actual no permite esta acción.',
      );
    if (estado === 'enviada' && f.creado_por !== this.tenant.sesion.membresia_id)
      throw new ProblemException(403, 'SIN_PERMISO', 'Solo quien creó el borrador puede enviarlo.');
    const [reloj] = await this.tenant.db.$queryRaw<
      Array<{ hoy: string }>
    >`SELECT (now() AT TIME ZONE zona_horaria)::date::text hoy FROM empresa WHERE id=${f.empresa_id}::uuid`;
    if (!reloj) throw new NotFoundException();
    if (f.vigencia_hasta && f.vigencia_hasta.toISOString().slice(0, 10) < reloj.hoy)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La vigencia terminó. No puedes cambiar esta cotización.',
      );
    if (estado === 'enviada') {
      const detalle = await this.detalle(f);
      if (!detalle.partidas.length)
        throw new ProblemException(409, 'ESTADO_INVALIDO', 'Agrega una partida antes de enviar.');
      const totales = calcularTotales(detalle.partidas);
      if (
        Object.entries(totales).some(
          ([k, v]) => detalle.cotizacion[k as keyof typeof totales] !== v,
        )
      )
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'Los totales no coinciden. Revisa las partidas.',
        );
    }
    const final = await this.tenant.db.cotizacion.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id }, version: e.version },
      data: {
        estado,
        actualizado_por: this.tenant.sesion.membresia_id,
        ...(estado === 'enviada' ? { enviada_en: new Date() } : {}),
        ...(estado === 'aceptada' ? { aceptada_en: new Date() } : {}),
      },
    });
    await this.actividades.documento(
      f.cliente_id,
      'cotizacion',
      id,
      `Cotización ${f.folio}: ${estado}.`,
    );
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'cotizacion', entidad_id: id },
      auditoria,
    );
    return this.detalle(final);
  }
  async actualizar(id: string, entrada: CotizacionActualizarEntrada, auditoria: DatosAuditoria) {
    const e = cotizacionActualizarEntradaSchema.parse(entrada);
    await this.escritura();
    const f = await this.obtener(id, true);
    if (f.estado !== 'borrador')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Solo puedes editar una cotización en borrador.',
      );
    if (f.creado_por !== this.tenant.sesion.membresia_id)
      throw new ProblemException(403, 'SIN_PERMISO', 'Solo quien creó el borrador puede editarlo.');
    if (f.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La cotización cambió. Actualiza antes de guardar.',
      );
    const anterior = datosCotizacion(f);
    const cabecera = {
      cliente_id: e.cliente_id ?? f.cliente_id,
      vendedor_id: e.vendedor_id === undefined ? f.vendedor_id : e.vendedor_id,
      oportunidad_id: e.oportunidad_id === undefined ? f.oportunidad_id : e.oportunidad_id,
      fecha_emision: e.fecha_emision ?? anterior.fecha_emision,
      vigencia_hasta: e.vigencia_hasta === undefined ? anterior.vigencia_hasta : e.vigencia_hasta,
      condiciones: e.condiciones === undefined ? f.condiciones : e.condiciones,
      notas_internas: e.notas_internas === undefined ? f.notas_internas : e.notas_internas,
    };
    await this.referencias(cabecera);
    const partidas = e.partidas ? await this.partidas(e.partidas) : null;
    const final = await this.tenant.db.cotizacion.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id: f.id }, version: f.version },
      data: {
        ...this.cabecera(cabecera),
        ...(partidas ? calcularTotales(partidas) : {}),
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    if (partidas) {
      await this.tenant.db.cotizacionPartida.updateMany({
        where: { empresa_id: f.empresa_id, cotizacion_id: id, eliminado_en: null },
        data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
      });
      await this.guardarPartidas(id, partidas);
    }
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'cotizacion', entidad_id: id },
      auditoria,
    );
    return this.detalle(final);
  }
}
