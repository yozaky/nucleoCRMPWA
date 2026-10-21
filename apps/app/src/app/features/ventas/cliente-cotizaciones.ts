import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  cotizacionCrearEntradaSchema,
  cotizacionActualizarEntradaSchema,
  cotizacionesConsultaSchema,
  cotizacionesListaSchema,
  cotizacionDetalleSchema,
  cotizacionEnviarEntradaSchema,
  idSchema,
  type CotizacionCrearEntrada,
  type CotizacionActualizarEntrada,
  type CotizacionesConsulta,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient, type EsquemaRespuesta, type OpcionesApi } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
export const ACCESO_COTIZACIONES = {
  permiso: 'ventas.ver',
  capacidad: 'ventas',
  consulta: true,
} as const;
export const ESCRITURA_COTIZACIONES = {
  permiso: 'ventas.cotizar',
  capacidad: 'ventas',
  escritura: true,
} as const;
export type AccionCotizacion = 'enviar' | 'aceptar' | 'rechazar';
/** Se provee por pantalla: una respuesta nunca se incorpora a otra identidad. */
@Injectable()
export class ClienteCotizaciones {
  private readonly acceso = inject(AccesoService);
  private readonly api = inject(ApiClient);
  private readonly red = inject(RedService);
  private readonly identidad = this.identidadActual();
  private identidadActual() {
    const p = this.acceso.sesion()?.perfil;
    return p ? `${p.usuario.id}:${p.empresa.id}:${p.membresia.id}` : '';
  }
  comprobar(escritura = false) {
    if (!this.identidad || this.identidad !== this.identidadActual())
      throw new ApiError(401, 'NO_AUTENTICADO', 'La sesión cambió. Vuelve a abrir la pantalla.');
    if (
      !this.acceso.permite(ACCESO_COTIZACIONES) ||
      !this.acceso.permite({ permiso: 'clientes.ver' }) ||
      this.acceso.sesion()?.perfil.membresia.rol === 'caja_almacen' ||
      (escritura && !this.acceso.permite(ESCRITURA_COTIZACIONES))
    )
      throw new ApiError(
        403,
        'SIN_PERMISO',
        'Tu cuenta no permite esta operación con cotizaciones.',
      );
    if (!this.red.enLinea())
      throw new ApiError(
        0,
        'SIN_CONEXION',
        'Conéctate a internet para consultar o guardar cotizaciones. Tu captura sigue en la pantalla.',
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
  listar(consulta: Partial<CotizacionesConsulta> = {}) {
    const e = cotizacionesConsultaSchema.parse(consulta);
    const params = Object.fromEntries(
      Object.entries(e)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    );
    return this.solicitar('GET', '/cotizaciones', cotizacionesListaSchema, { params });
  }
  consultar(id: string) {
    return this.solicitar('GET', `/cotizaciones/${idSchema.parse(id)}`, cotizacionDetalleSchema);
  }
  crear(entrada: CotizacionCrearEntrada) {
    return this.solicitar(
      'POST',
      '/cotizaciones',
      cotizacionDetalleSchema,
      { body: cotizacionCrearEntradaSchema.parse(entrada) },
      true,
    );
  }
  actualizar(id: string, entrada: CotizacionActualizarEntrada) {
    return this.solicitar(
      'PATCH',
      `/cotizaciones/${idSchema.parse(id)}`,
      cotizacionDetalleSchema,
      { body: cotizacionActualizarEntradaSchema.parse(entrada) },
      true,
    );
  }
  cambiarEstado(id: string, accion: AccionCotizacion, version: number) {
    if (!['enviar', 'aceptar', 'rechazar'].includes(accion))
      throw new ApiError(400, 'VALIDACION', 'Elige una acción válida.');
    return this.solicitar(
      'POST',
      `/cotizaciones/${idSchema.parse(id)}/${accion}`,
      cotizacionDetalleSchema,
      { body: cotizacionEnviarEntradaSchema.parse({ version }) },
      true,
    );
  }
}
