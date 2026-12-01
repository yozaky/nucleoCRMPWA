import { descargarPdfPrivado } from './archivo-pdf.js';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  notaVentaCrearEntradaSchema,
  notaVentaActualizarEntradaSchema,
  notasVentaConsultaSchema,
  notasVentaListaSchema,
  notaVentaDetalleSchema,
  notaVentaEmitirEntradaSchema,
  notaVentaCancelarComandoSchema,
  claveEmisionSchema,
  idSchema,
  clientesListaRespuestaSchema,
  productosListaRespuestaSchema,
  unidadesListaRespuestaSchema,
  impuestosListaRespuestaSchema,
  type NotaVentaCrearEntrada,
  type NotaVentaActualizarEntrada,
  type NotasVentaConsulta,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient, type EsquemaRespuesta, type OpcionesApi } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import type { ProductoParaCotizar } from './producto-cotizacion.js';
export const ACCESO_NOTAS_VENTA = {
  permiso: 'ventas.ver',
  capacidad: 'ventas',
  consulta: true,
} as const;
export const ESCRITURA_NOTAS_VENTA = {
  permiso: 'ventas.emitir',
  capacidad: 'ventas',
  escritura: true,
} as const;
/** Se provee por pantalla: una respuesta nunca se incorpora a otra identidad. */
@Injectable()
export class ClienteNotasVenta {
  async pdf(id: string, folio: string) {
    return descargarPdfPrivado(
      this.api,
      '/notas-venta/' + idSchema.parse(id) + '/pdf',
      folio,
      () => {
        this.comprobar();
        if (!this.acceso.permite({ capacidad: 'cotizacion_pdf', consulta: true }))
          throw new ApiError(
            403,
            'CAPACIDAD_NO_DISPONIBLE',
            'Tu plan no incluye documentos en PDF.',
          );
      },
    );
  }

  async clientes(q = '') {
    const r = await this.solicitar('GET', '/clientes', clientesListaRespuestaSchema, {
      params: { limit: 50, ...(q.trim() ? { q: q.trim() } : {}) },
    });
    return r.datos.map((c) => ({ id: c.id, nombre: c.nombre }));
  }
  private async catalogo<T>(
    ruta: string,
    esquema: EsquemaRespuesta<{ datos: T[]; siguiente_cursor: string | null }>,
  ) {
    const filas: T[] = [];
    let cursor: string | null = null;
    for (let pagina = 0; pagina < 100; pagina++) {
      const r: { datos: T[]; siguiente_cursor: string | null } = await this.solicitar(
        'GET',
        ruta,
        esquema,
        {
          params: { limit: 50, ...(cursor ? { cursor } : {}) },
        },
      );
      filas.push(...r.datos);
      if (!r.siguiente_cursor) return filas;
      if (r.siguiente_cursor === cursor) break;
      cursor = r.siguiente_cursor;
    }
    throw new ApiError(
      502,
      'RESPUESTA_INVALIDA',
      'No se pudo completar el catálogo. Vuelve a intentar.',
    );
  }
  async productos(q = '', cursor: string | null = null) {
    this.comprobar(true);
    const [r, unidades, impuestos] = await Promise.all([
      this.solicitar('GET', '/productos', productosListaRespuestaSchema, {
        params: {
          limit: 50,
          activo: 'true',
          ...(q.trim() ? { q: q.trim() } : {}),
          ...(cursor ? { cursor } : {}),
        },
      }),
      this.catalogo('/unidades', unidadesListaRespuestaSchema),
      this.catalogo('/impuestos', impuestosListaRespuestaSchema),
    ]);
    const datos: ProductoParaCotizar[] = r.datos
      .filter((p) => p.activo && !p.eliminado_en)
      .map((p) => {
        const u = unidades.find((u) => u.id === p.unidad_id),
          i = impuestos.find((i) => i.id === p.impuesto_id);
        if (!u || !i || i.tipo !== 'IVA')
          throw new ApiError(
            400,
            'VALIDACION',
            'Revisa la unidad y el IVA del producto antes de preparar la nota.',
          );
        return {
          id: p.id,
          nombre: p.nombre,
          sku: p.sku,
          imagen_archivo_id: p.imagen_archivo_id,
          activo: p.activo,
          unidad: u.abreviatura,
          precio: p.precio_venta,
          precio_incluye_iva: p.precio_incluye_iva,
          impuesto_id: i.id,
          tasa_impuesto: i.tasa ?? '0.0000',
          exento: i.clave === 'exento',
        };
      });
    this.comprobar(true);
    return { datos, siguiente_cursor: r.siguiente_cursor };
  }
  private readonly acceso = inject(AccesoService);
  private readonly api = inject(ApiClient);
  private readonly red = inject(RedService);
  private readonly identidad = this.identidadActual();
  private identidadActual() {
    const p = this.acceso.sesion()?.perfil ?? this.acceso.local();
    return p ? `${p.usuario.id}:${p.empresa.id}:${p.membresia.id}` : '';
  }
  comprobar(escritura = false) {
    if (!this.acceso.sesion() || !this.identidad || this.identidad !== this.identidadActual())
      throw new ApiError(401, 'NO_AUTENTICADO', 'La sesión cambió. Vuelve a abrir la pantalla.');
    if (
      !this.acceso.permite(ACCESO_NOTAS_VENTA) ||
      !this.acceso.permite({ permiso: 'clientes.ver' }) ||
      (escritura && !this.acceso.permite(ESCRITURA_NOTAS_VENTA))
    )
      throw new ApiError(
        403,
        'SIN_PERMISO',
        'Tu cuenta no permite esta operación con notas de venta.',
      );
    if (!this.red.enLinea())
      throw new ApiError(
        0,
        'SIN_CONEXION',
        'Conéctate a internet para consultar o guardar notas de venta. Tu captura sigue en la pantalla.',
      );
  }
  private async solicitar<T>(
    metodo: 'GET' | 'POST' | 'PATCH',
    ruta: string,
    esquema: EsquemaRespuesta<T>,
    opciones: OpcionesApi = {},
    escritura = false,
  ): Promise<T> {
    this.comprobar(escritura);
    const r = await firstValueFrom(
      this.api.request(metodo, ruta, esquema, { ...opciones, silenciosa: true }),
    );
    this.comprobar(escritura);
    return r;
  }
  async listar(consulta: Partial<NotasVentaConsulta> = {}) {
    const resultado = notasVentaConsultaSchema.safeParse({
      ...consulta,
      ...(consulta.limit === undefined ? {} : { limit: String(consulta.limit) }),
    });
    if (!resultado.success)
      throw new ApiError(400, 'VALIDACION', 'Revisa los filtros y el tamaño de página.');
    const e = resultado.data;
    const params = Object.fromEntries(
      Object.entries(e)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    );
    return this.solicitar('GET', '/notas-venta', notasVentaListaSchema, { params });
  }
  async consultar(id: string) {
    return this.solicitar('GET', `/notas-venta/${idSchema.parse(id)}`, notaVentaDetalleSchema);
  }
  async crear(entrada: NotaVentaCrearEntrada) {
    return this.solicitar(
      'POST',
      '/notas-venta',
      notaVentaDetalleSchema,
      { body: notaVentaCrearEntradaSchema.parse(entrada) },
      true,
    );
  }
  async actualizar(id: string, entrada: NotaVentaActualizarEntrada) {
    return this.solicitar(
      'PATCH',
      `/notas-venta/${idSchema.parse(id)}`,
      notaVentaDetalleSchema,
      { body: notaVentaActualizarEntradaSchema.parse(entrada) },
      true,
    );
  }

  async emitir(id: string, version: number, clave: string) {
    return this.solicitar(
      'POST',
      '/notas-venta/' + idSchema.parse(id) + '/emitir',
      notaVentaDetalleSchema,
      {
        body: notaVentaEmitirEntradaSchema.parse({ version }),
        idempotencia: claveEmisionSchema.parse(clave),
      },
      true,
    );
  }
  async cancelar(id: string, version: number, motivo: string) {
    if (!this.acceso.permite({ permiso: 'ventas.cancelar' }))
      throw new ApiError(403, 'SIN_PERMISO', 'Tu cuenta no permite cancelar notas de venta.');
    return this.solicitar(
      'POST',
      '/notas-venta/' + idSchema.parse(id) + '/cancelar',
      notaVentaDetalleSchema,
      { body: notaVentaCancelarComandoSchema.parse({ version, motivo_cancelacion: motivo }) },
      true,
    );
  }
}
