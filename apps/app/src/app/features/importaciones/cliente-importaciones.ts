import { firstValueFrom } from 'rxjs';
import {
  MAXIMO_ARCHIVO_IMPORTACION,
  importacionColumnasRespuestaSchema,
  importacionPlantillaParametrosSchema,
} from 'shared';
import type { AccesoService } from '../../core/acceso.service.js';
import type { ApiClient } from '../../core/api-client.js';
export const ACCESO_IMPORTACIONES = {
  permiso: 'importar.ejecutar',
  capacidad: 'importar_excel',
  escritura: true,
} as const;
export type TipoImportacion = 'clientes' | 'productos';
/** Todas las transferencias pertenecen a la identidad que abrió este asistente. */
export class ClienteImportaciones {
  private readonly identidad: string;
  constructor(
    private readonly acceso: AccesoService,
    private readonly api: ApiClient,
    private readonly enLinea: () => boolean,
    private readonly permiteTransferir: () => boolean,
  ) {
    const p = acceso.sesion()?.perfil;
    this.identidad = p ? `${p.usuario.id}:${p.empresa.id}:${p.membresia.id}` : '';
  }
  comprobar(tipo: TipoImportacion) {
    const p = this.acceso.sesion()?.perfil;
    if (
      !p ||
      !this.identidad ||
      this.identidad !== `${p.usuario.id}:${p.empresa.id}:${p.membresia.id}` ||
      !this.acceso.permite(ACCESO_IMPORTACIONES)
    )
      throw new Error('El acceso a importaciones cambió. Vuelve a abrir el asistente.');
    if (!this.enLinea()) throw new Error('Conéctate a internet para importar.');
    if (!this.permiteTransferir())
      throw new Error(
        'Modo ahorro de datos: conecta Wi-Fi o desactívalo en Ajustes para transferir archivos.',
      );
    if (
      tipo === 'clientes'
        ? !this.acceso.permite({ permiso: 'clientes.ver', capacidad: 'crm' }) ||
          !this.acceso.permite({ permiso: 'clientes.editar' })
        : !this.acceso.permite({
            permiso: 'inventario.ver',
            algunaCapacidad: ['crm', 'ventas', 'inventario'],
          }) || !this.acceso.permite({ permiso: 'inventario.mover' })
    )
      throw new Error('Tu cuenta no permite importar este tipo de registros.');
  }
  validarArchivo(archivo: File) {
    if (
      !/\.(csv|xlsx)$/iu.test(archivo.name) ||
      !archivo.size ||
      archivo.size > MAXIMO_ARCHIVO_IMPORTACION
    )
      throw new Error('Elige un archivo CSV UTF-8 o xlsx de hasta 5 MB, con datos.');
  }
  async inspeccionar(tipo: TipoImportacion, archivo: File) {
    this.comprobar(tipo);
    this.validarArchivo(archivo);
    const body = new FormData();
    body.append('tipo', tipo);
    body.append(
      'archivo',
      archivo,
      'importacion.' + (/\.xlsx$/iu.test(archivo.name) ? 'xlsx' : 'csv'),
    );
    const r = await firstValueFrom(
      this.api.request('POST', '/importaciones/columnas', importacionColumnasRespuestaSchema, {
        body,
        silenciosa: true,
      }),
    );
    this.comprobar(tipo);
    return r;
  }
  async plantilla(tipo: TipoImportacion) {
    this.comprobar(tipo);
    importacionPlantillaParametrosSchema.parse({ tipo });
    const r = await firstValueFrom(this.api.blob(`/importaciones/plantillas/${tipo}`));
    this.comprobar(tipo);
    return r;
  }
}
