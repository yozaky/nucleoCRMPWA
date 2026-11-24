import { Injectable } from '@nestjs/common';
import type { Exportacion, ExportacionCrearEntrada, HistorialNegocioConsulta } from 'shared';
import { exportacionSchema } from 'shared';
import { StorageService } from '../archivos/storage.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { consultarHistorialNegocio } from './historial-negocio.js';

function serializadorBigInt(_clave: string, valor: unknown): unknown {
  if (typeof valor === 'bigint') return valor.toString();
  if (valor instanceof Date) return valor.toISOString();
  return valor;
}

function formatearExportacion(fila: {
  id: string;
  empresa_id: string;
  creado_en: Date;
  actualizado_en: Date;
  eliminado_en: Date | null;
  creado_por: string | null;
  actualizado_por: string | null;
  version: number;
  tipo: string;
  estado: string;
  archivo_id: string | null;
  solicitada_por: string;
  expira_en: Date;
}): Exportacion {
  return exportacionSchema.parse({
    id: fila.id,
    empresa_id: fila.empresa_id,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
    creado_por: fila.creado_por,
    actualizado_por: fila.actualizado_por,
    version: fila.version,
    tipo: fila.tipo,
    estado: fila.estado,
    archivo_id: fila.archivo_id,
    solicitada_por: fila.solicitada_por,
    expira_en: fila.expira_en.toISOString(),
  });
}

@Injectable()
export class ExportacionesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly storage: StorageService,
    private readonly bitacora: BitacoraService,
  ) {}

  historial(consulta: HistorialNegocioConsulta) {
    return consultarHistorialNegocio(this.tenant.db, this.tenant.sesion.empresa_id, consulta);
  }

  async crear(entrada: ExportacionCrearEntrada, auditoria: DatosAuditoria): Promise<Exportacion> {
    const { empresa_id, membresia_id } = this.tenant.sesion;

    let datosPaquete: Record<string, unknown> = {};

    if (entrada.tipo === 'datos_de_cliente') {
      if (!entrada.cliente_id) {
        throw new ProblemException(400, 'VALIDACION', 'Indica el cliente para exportar sus datos.');
      }
      const cliente = await this.tenant.db.cliente.findFirst({
        where: { empresa_id, id: entrada.cliente_id, eliminado_en: null },
        include: {
          contactos: { where: { eliminado_en: null } },
          direcciones: { where: { eliminado_en: null } },
          etiquetas: true,
        },
      });
      if (!cliente) {
        throw new ProblemException(
          404,
          'NO_ENCONTRADO',
          'El cliente solicitado no existe o fue eliminado.',
        );
      }
      const [consentimientos, cotizaciones, pedidos, notas, pagos] = await Promise.all([
        this.tenant.db.consentimiento.findMany({
          where: { empresa_id, cliente_id: entrada.cliente_id },
        }),
        this.tenant.db.cotizacion.findMany({
          where: { empresa_id, cliente_id: entrada.cliente_id, eliminado_en: null },
          include: { partidas: true },
        }),
        this.tenant.db.pedido.findMany({
          where: { empresa_id, cliente_id: entrada.cliente_id, eliminado_en: null },
          include: { partidas: true },
        }),
        this.tenant.db.notaVenta.findMany({
          where: { empresa_id, cliente_id: entrada.cliente_id, eliminado_en: null },
          include: { partidas: true },
        }),
        this.tenant.db.pago.findMany({
          where: { empresa_id, cliente_id: entrada.cliente_id, eliminado_en: null },
          include: { aplicaciones: true },
        }),
      ]);
      datosPaquete = {
        cliente,
        consentimientos,
        cotizaciones,
        pedidos,
        notas_venta: notas,
        pagos,
      };
    } else if (entrada.tipo === 'clientes') {
      const clientes = await this.tenant.db.cliente.findMany({
        where: { empresa_id, eliminado_en: null },
        include: {
          contactos: { where: { eliminado_en: null } },
          direcciones: { where: { eliminado_en: null } },
          etiquetas: true,
        },
        orderBy: { creado_en: 'asc' },
      });
      datosPaquete = { clientes };
    } else if (entrada.tipo === 'ventas') {
      const [cotizaciones, pedidos, notas, pagos] = await Promise.all([
        this.tenant.db.cotizacion.findMany({
          where: { empresa_id, eliminado_en: null },
          include: { partidas: true },
          orderBy: { creado_en: 'asc' },
        }),
        this.tenant.db.pedido.findMany({
          where: { empresa_id, eliminado_en: null },
          include: { partidas: true },
          orderBy: { creado_en: 'asc' },
        }),
        this.tenant.db.notaVenta.findMany({
          where: { empresa_id, eliminado_en: null },
          include: { partidas: true },
          orderBy: { creado_en: 'asc' },
        }),
        this.tenant.db.pago.findMany({
          where: { empresa_id, eliminado_en: null },
          include: { aplicaciones: true },
          orderBy: { creado_en: 'asc' },
        }),
      ]);
      datosPaquete = {
        cotizaciones,
        pedidos,
        notas_venta: notas,
        pagos,
      };
    } else if (entrada.tipo === 'empresa_completa') {
      const [
        empresa,
        almacenes,
        categorias,
        productos,
        existencias,
        movimientos,
        clientes,
        cotizaciones,
        pedidos,
        notas,
        pagos,
        configCobranza,
        tareas,
        notasCrm,
        oportunidades,
        actividades,
      ] = await Promise.all([
        this.tenant.db.empresa.findUnique({
          where: { id: empresa_id },
          select: {
            id: true,
            slug: true,
            nombre_comercial: true,
            razon_social: true,
            rfc: true,
            regimen_fiscal: true,
            zona_horaria: true,
            moneda: true,
            estado: true,
            creado_en: true,
          },
        }),
        this.tenant.db.almacen.findMany({
          where: { empresa_id, eliminado_en: null },
        }),
        this.tenant.db.categoriaProducto.findMany({
          where: { empresa_id, eliminado_en: null },
        }),
        this.tenant.db.producto.findMany({
          where: { empresa_id, eliminado_en: null },
        }),
        this.tenant.db.existencia.findMany({
          where: { empresa_id },
        }),
        this.tenant.db.movimientoInventario.findMany({
          where: { empresa_id },
          omit: { clave_idempotencia: true, solicitud_hash: true },
          orderBy: [{ ocurrio_en: 'asc' }, { id: 'asc' }],
        }),
        this.tenant.db.cliente.findMany({
          where: { empresa_id, eliminado_en: null },
          include: {
            contactos: { where: { eliminado_en: null } },
            direcciones: { where: { eliminado_en: null } },
            etiquetas: true,
          },
        }),
        this.tenant.db.cotizacion.findMany({
          where: { empresa_id, eliminado_en: null },
          include: { partidas: true },
        }),
        this.tenant.db.pedido.findMany({
          where: { empresa_id, eliminado_en: null },
          include: { partidas: true },
        }),
        this.tenant.db.notaVenta.findMany({
          where: { empresa_id, eliminado_en: null },
          include: { partidas: true },
        }),
        this.tenant.db.pago.findMany({
          where: { empresa_id, eliminado_en: null },
          include: { aplicaciones: true },
        }),
        this.tenant.db.configCobranza.findFirst({
          where: { empresa_id },
        }),
        this.tenant.db.tarea.findMany({
          where: { empresa_id, eliminado_en: null },
        }),
        this.tenant.db.nota.findMany({
          where: { empresa_id, eliminado_en: null },
        }),
        this.tenant.db.oportunidad.findMany({
          where: { empresa_id, eliminado_en: null },
        }),
        this.tenant.db.actividad.findMany({
          where: {
            empresa_id,
            cliente: { is: { eliminado_en: null, bloqueado_en: null, anonimizado_en: null } },
          },
          orderBy: [{ ocurrio_en: 'asc' }, { id: 'asc' }],
        }),
      ]);
      datosPaquete = {
        empresa,
        almacenes,
        categorias,
        productos,
        existencias,
        movimientos_inventario: movimientos,
        clientes,
        cotizaciones,
        pedidos,
        notas_venta: notas,
        pagos,
        config_cobranza: configCobranza,
        tareas,
        notas: notasCrm,
        oportunidades,
        actividades,
      };
    }

    const contenido = {
      formato: 'nucleo_exportacion_v1',
      tipo: entrada.tipo,
      empresa_id,
      generado_en: new Date().toISOString(),
      solicitada_por: membresia_id,
      datos: datosPaquete,
    };

    const buffer = Buffer.from(JSON.stringify(contenido, serializadorBigInt, 2), 'utf-8');

    const guardado = await this.storage.guardar(empresa_id, buffer);

    const archivo = await this.tenant.db.archivo.create({
      data: {
        empresa_id,
        categoria: 'exportacion',
        nombre_original: `exportacion-${entrada.tipo}-${Date.now()}.json`,
        mime: 'application/json',
        tamano_bytes: guardado.tamano_bytes,
        sha256: guardado.sha256,
        ruta_storage: guardado.clave,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
        subido_por: membresia_id,
      },
    });

    const expiraEn = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const fila = await this.tenant.db.exportacion.create({
      data: {
        empresa_id,
        tipo: entrada.tipo,
        estado: 'lista',
        archivo_id: archivo.id,
        solicitada_por: membresia_id,
        expira_en: expiraEn,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });

    await this.bitacora.registrar(
      {
        accion: 'exportar',
        entidad_tipo: 'exportacion',
        entidad_id: fila.id,
      },
      auditoria,
    );

    return formatearExportacion(fila);
  }

  async consultar(id: string): Promise<Exportacion> {
    const empresa_id = this.tenant.sesion.empresa_id;
    const fila = await this.tenant.db.exportacion.findFirst({
      where: { empresa_id, id, eliminado_en: null },
    });
    if (!fila) {
      throw new ProblemException(404, 'NO_ENCONTRADO', 'La exportación no existe.');
    }

    let estado = fila.estado;
    if (fila.expira_en < new Date() && fila.estado !== 'expirada') {
      await this.tenant.db.exportacion.update({
        where: { empresa_id_id: { empresa_id, id: fila.id } },
        data: { estado: 'expirada' },
      });
      estado = 'expirada';
    }

    return formatearExportacion({ ...fila, estado });
  }

  async descargar(id: string): Promise<{ contenido: Buffer; nombre: string; mime: string }> {
    const empresa_id = this.tenant.sesion.empresa_id;
    const fila = await this.tenant.db.exportacion.findFirst({
      where: { empresa_id, id, eliminado_en: null },
      include: { archivo: true },
    });
    if (!fila) {
      throw new ProblemException(404, 'NO_ENCONTRADO', 'La exportación no existe.');
    }
    if (fila.expira_en < new Date()) {
      if (fila.estado !== 'expirada') {
        await this.tenant.db.exportacion.update({
          where: { empresa_id_id: { empresa_id, id: fila.id } },
          data: { estado: 'expirada' },
        });
      }
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'La exportación ha expirado.');
    }
    if (fila.estado !== 'lista' || !fila.archivo) {
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La exportación aún no está lista para su descarga.',
      );
    }

    const contenido = await this.storage.leer(empresa_id, fila.archivo.ruta_storage);
    return {
      contenido,
      nombre: fila.archivo.nombre_original,
      mime: fila.archivo.mime,
    };
  }
}
