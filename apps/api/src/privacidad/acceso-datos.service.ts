import { Injectable } from '@nestjs/common';
import { accesoDatosRespuestaSchema, type AccesoDatosEntrada } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { PrivacidadAccesoService } from './privacidad-acceso.service.js';
import { ArcoService } from './arco.service.js';
@Injectable()
export class AccesoDatosService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: PrivacidadAccesoService,
    private readonly arco: ArcoService,
    private readonly bitacora: BitacoraService,
  ) {}
  async consultar(
    id: string,
    e: AccesoDatosEntrada,
    a: DatosAuditoria,
    formato: 'json' | 'pdf' = 'json',
  ) {
    await this.acceso.exigir();
    const s = await this.arco.fila(e.solicitud_id);
    if (s.cliente_id !== id || s.derecho !== 'acceso')
      throw new ProblemException(
        404,
        'NO_ENCONTRADO',
        'La solicitud de acceso no corresponde a este cliente.',
      );
    if (!s.identidad_verificada_en || s.estado === 'rechazada')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Registra la verificación de identidad y revisa el estado de la solicitud antes de exportar.',
      );
    const db = this.tenant.db,
      empresa_id = this.tenant.sesion.empresa_id;
    const c = await db.cliente.findFirst({
      where: { empresa_id, id },
      select: {
        id: true,
        tipo: true,
        nombre: true,
        razon_social: true,
        rfc: true,
        regimen_fiscal: true,
        cp_fiscal: true,
        correo: true,
        telefono: true,
        whatsapp: true,
        dias_credito: true,
        limite_credito: true,
        saldo_cache: true,
        acepta_contacto: true,
        aviso_entregado_en: true,
        bloqueado_en: true,
        anonimizado_en: true,
      },
    });
    if (!c) throw new ProblemException(404, 'NO_ENCONTRADO', 'No se encontró el cliente.');
    const empresa = await db.empresa.findUniqueOrThrow({
      where: { id: empresa_id },
      select: { nombre_comercial: true, zona_horaria: true },
    });
    const donde = { empresa_id, cliente_id: id, eliminado_en: null },
      fecha = {
        ...(e.fecha_desde ? { gte: new Date(e.fecha_desde + 'T00:00:00Z') } : {}),
        ...(e.fecha_hasta ? { lte: new Date(e.fecha_hasta + 'T00:00:00Z') } : {}),
      };
    const doc = {
      where: { ...donde, fecha_emision: fecha },
      orderBy: { id: 'asc' } as const,
      take: 2001,
      select: { folio: true, estado: true, fecha_emision: true, total: true },
    };
    const [direcciones, cotizaciones, pedidos, notas, pagos, consentimientos, entregas] =
      await Promise.all([
        db.direccion.findMany({
          where: donde,
          orderBy: { id: 'asc' },
          take: 2001,
          select: {
            tipo: true,
            calle: true,
            num_exterior: true,
            num_interior: true,
            colonia: true,
            municipio: true,
            estado: true,
            cp: true,
          },
        }),
        db.cotizacion.findMany(doc),
        db.pedido.findMany({
          where: { ...donde, fecha_pedido: fecha },
          orderBy: { id: 'asc' },
          take: 2001,
          select: { folio: true, estado: true, fecha_pedido: true, total: true },
        }),
        db.notaVenta.findMany({ ...doc, select: { ...doc.select, saldo: true } }),
        db.pago.findMany({
          where: { ...donde, fecha_pago: fecha },
          orderBy: { id: 'asc' },
          take: 2001,
          select: { folio_recibo: true, estado: true, fecha_pago: true, monto: true },
        }),
        db.consentimiento.findMany({
          where: donde,
          orderBy: { id: 'asc' },
          take: 2001,
          include: { aviso: { select: { version: true } } },
        }),
        db.entregaAviso.findMany({
          where: { empresa_id, cliente_id: id },
          orderBy: { id: 'asc' },
          take: 2001,
          include: { aviso: { select: { version: true } } },
        }),
      ]);
    if (
      [direcciones, cotizaciones, pedidos, notas, pagos, consentimientos, entregas].some(
        (f) => f.length > 2000,
      ) ||
      cotizaciones.length + pedidos.length + notas.length > 2000
    )
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La exportación supera 2000 registros por sección. Acota las fechas de documentos y pagos; para otros datos solicita una revisión manual. No se entregó una copia incompleta.',
      );
    const base = (f: (typeof cotizaciones)[number]) => ({
      folio: f.folio,
      estado: f.estado,
      fecha: f.fecha_emision.toISOString().slice(0, 10),
      total: f.total.toFixed(2),
    });
    const d = accesoDatosRespuestaSchema.parse({
      formato: 1,
      generado_en: new Date().toISOString(),
      solicitud_id: s.id,
      empresa: empresa.nombre_comercial,
      zona_horaria: empresa.zona_horaria,
      periodo: { fecha_desde: e.fecha_desde ?? null, fecha_hasta: e.fecha_hasta ?? null },
      cliente: {
        id: c.id,
        tipo: c.tipo,
        nombre: c.nombre,
        razon_social: c.razon_social,
        rfc: c.rfc,
        regimen_fiscal: c.regimen_fiscal,
        cp_fiscal: c.cp_fiscal,
        correo: c.correo,
        telefono: c.telefono,
        whatsapp: c.whatsapp,
        dias_credito: c.dias_credito,
        limite_credito: c.limite_credito?.toFixed(2) ?? null,
        saldo: c.saldo_cache.toFixed(2),
        acepta_contacto: c.acepta_contacto,
        aviso_entregado_en: c.aviso_entregado_en?.toISOString() ?? null,
        bloqueado_en: c.bloqueado_en?.toISOString() ?? null,
        anonimizado_en: c.anonimizado_en?.toISOString() ?? null,
      },
      direcciones,
      documentos: [
        ...cotizaciones.map((f) => ({ ...base(f), tipo: 'cotizacion', saldo: null })),
        ...pedidos.map((f) => ({
          ...base({ ...f, fecha_emision: f.fecha_pedido }),
          tipo: 'pedido',
          saldo: null,
        })),
        ...notas.map((f) => ({ ...base(f), tipo: 'nota_venta', saldo: f.saldo.toFixed(2) })),
      ],
      pagos: pagos.map((f) => ({
        folio: f.folio_recibo,
        estado: f.estado,
        fecha: f.fecha_pago.toISOString().slice(0, 10),
        monto: f.monto.toFixed(2),
      })),
      consentimientos: consentimientos.map((f) => ({
        id: f.id,
        version: f.version,
        finalidad: f.finalidad,
        otorgado: f.otorgado,
        aviso_version_id: f.aviso_version_id,
        aviso_version: f.aviso.version,
        medio: f.medio,
        otorgado_en: f.otorgado_en.toISOString(),
        revocado_en: f.revocado_en?.toISOString() ?? null,
      })),
      entregas: entregas.map((f) => ({
        fecha: f.entregado_en.toISOString(),
        medio: f.medio,
        aviso_version: f.aviso.version,
      })),
      exclusiones: [
        'Contactos adicionales, datos del personal, credenciales, costos y rutas de archivos no se incluyen.',
        'Textos libres, referencias, instantáneas históricas y adjuntos requieren revisión manual para proteger a terceros.',
        'Las fechas acotan documentos y pagos; los demás datos corresponden al registro conservado. Esta copia no sustituye la revisión y respuesta del responsable.',
      ],
    });
    await this.bitacora.registrar(
      {
        accion: 'exportar',
        entidad_tipo: formato === 'pdf' ? 'datos_cliente_pdf' : 'datos_cliente',
        entidad_id: id,
      },
      a,
    );
    return d;
  }
}
