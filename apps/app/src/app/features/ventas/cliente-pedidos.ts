import { descargarPdfPrivado } from './archivo-pdf.js';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  notaVentaDetalleSchema,
  origenNotaEntradaSchema,
  idSchema,
  pedidoCrearEntradaSchema,
  pedidoActualizarEntradaSchema,
  pedidosConsultaSchema,
  pedidosListaSchema,
  pedidoDetalleSchema,
  pedidoConfirmarEntradaSchema,
  pedidoCancelarComandoSchema,
  pedidoSurtirEntradaSchema,
  type PedidoCrearEntrada,
  type PedidoActualizarEntrada,
  type PedidosConsulta,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient, type EsquemaRespuesta, type OpcionesApi } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import {
  ClienteCotizaciones,
  ACCESO_COTIZACIONES,
  ESCRITURA_COTIZACIONES,
} from './cliente-cotizaciones.js';
import type { SurtidoCaptura } from './pedido-surtido.component.js';
export const ACCESO_PEDIDOS = ACCESO_COTIZACIONES;
export const ESCRITURA_PEDIDOS = ESCRITURA_COTIZACIONES;
/** Se provee junto al catálogo de ventas por pantalla y conserva su identidad. */
@Injectable()
export class ClientePedidos {
  async pdf(id: string, folio: string) {
    return descargarPdfPrivado(this.api, '/pedidos/' + idSchema.parse(id) + '/pdf', folio, () => {
      this.comprobar();
      if (!this.acceso.permite({ capacidad: 'cotizacion_pdf', consulta: true }))
        throw new ApiError(403, 'CAPACIDAD_NO_DISPONIBLE', 'Tu plan no incluye documentos en PDF.');
    });
  }

  private comprobarEmision() {
    this.comprobar(true);
    if (!this.acceso.permite({ permiso: 'ventas.emitir', capacidad: 'ventas', escritura: true }))
      throw new ApiError(403, 'SIN_PERMISO', 'Tu cuenta no permite crear notas de venta.');
  }
  async convertirNota(id: string, version: number, condicion: 'contado' | 'credito') {
    this.comprobarEmision();
    const r = await this.solicitar(
      'POST',
      '/pedidos/' + idSchema.parse(id) + '/convertir-a-nota',
      notaVentaDetalleSchema,
      { body: origenNotaEntradaSchema.parse({ version, condicion_pago: condicion }) },
      true,
    );
    this.comprobarEmision();
    return r;
  }
  private readonly acceso = inject(AccesoService);
  private readonly api = inject(ApiClient);
  private readonly red = inject(RedService);
  private readonly catalogo = inject(ClienteCotizaciones);
  private readonly identidad = this.identidadActual();
  private identidadActual() {
    const p = this.acceso.sesion()?.perfil ?? this.acceso.local();
    return p ? `${p.usuario.id}:${p.empresa.id}:${p.membresia.id}` : '';
  }
  comprobar(escritura = false) {
    if (!this.acceso.sesion() || !this.identidad || this.identidad !== this.identidadActual())
      throw new ApiError(401, 'NO_AUTENTICADO', 'La sesión cambió. Vuelve a abrir la pantalla.');
    if (
      !this.acceso.permite(ACCESO_PEDIDOS) ||
      !this.acceso.permite({ permiso: 'clientes.ver' }) ||
      this.acceso.sesion()?.perfil.membresia.rol === 'caja_almacen' ||
      (escritura && !this.acceso.permite(ESCRITURA_PEDIDOS))
    )
      throw new ApiError(403, 'SIN_PERMISO', 'Tu cuenta no permite esta operación con pedidos.');
    if (!this.red.enLinea())
      throw new ApiError(
        0,
        'SIN_CONEXION',
        'Conéctate a internet para consultar o guardar pedidos. Tu captura sigue en la pantalla.',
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
  async clientes(q = '') {
    this.comprobar(true);
    const r = await this.catalogo.clientes(q);
    this.comprobar(true);
    return r;
  }
  async productos(q = '', cursor: string | null = null) {
    this.comprobar(true);
    const r = await this.catalogo.productos(q, cursor);
    this.comprobar(true);
    return r;
  }
  async listar(consulta: Partial<PedidosConsulta> = {}) {
    const r = pedidosConsultaSchema.safeParse({
      ...consulta,
      ...(consulta.limit === undefined ? {} : { limit: String(consulta.limit) }),
    });
    if (!r.success)
      throw new ApiError(400, 'VALIDACION', 'Revisa los filtros y el tamaño de página.');
    const params = Object.fromEntries(
      Object.entries(r.data)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    );
    return this.solicitar('GET', '/pedidos', pedidosListaSchema, { params });
  }
  async consultar(id: string) {
    return this.solicitar('GET', `/pedidos/${idSchema.parse(id)}`, pedidoDetalleSchema);
  }
  async crear(entrada: PedidoCrearEntrada) {
    return this.solicitar(
      'POST',
      '/pedidos',
      pedidoDetalleSchema,
      { body: pedidoCrearEntradaSchema.parse(entrada) },
      true,
    );
  }
  async actualizar(id: string, entrada: PedidoActualizarEntrada) {
    return this.solicitar(
      'PATCH',
      `/pedidos/${idSchema.parse(id)}`,
      pedidoDetalleSchema,
      { body: pedidoActualizarEntradaSchema.parse(entrada) },
      true,
    );
  }
  async confirmar(id: string, version: number) {
    return this.solicitar(
      'POST',
      `/pedidos/${idSchema.parse(id)}/confirmar`,
      pedidoDetalleSchema,
      { body: pedidoConfirmarEntradaSchema.parse({ version }) },
      true,
    );
  }
  async cancelar(id: string, version: number, motivo: string) {
    if (!this.acceso.permite({ permiso: 'ventas.cancelar' }))
      throw new ApiError(403, 'SIN_PERMISO', 'Tu cuenta no permite cancelar pedidos.');
    return this.solicitar(
      'POST',
      `/pedidos/${idSchema.parse(id)}/cancelar`,
      pedidoDetalleSchema,
      { body: pedidoCancelarComandoSchema.parse({ version, motivo }) },
      true,
    );
  }
  async surtir(id: string, version: number, partidas: SurtidoCaptura[]) {
    return this.solicitar(
      'POST',
      `/pedidos/${idSchema.parse(id)}/surtir`,
      pedidoDetalleSchema,
      { body: pedidoSurtirEntradaSchema.parse({ version, partidas }) },
      true,
    );
  }
}
