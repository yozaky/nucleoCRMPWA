import { firstValueFrom } from 'rxjs';
import {
  MAXIMO_ARCHIVO_IMPORTACION,
  importacionColumnasRespuestaSchema,
  importacionPlantillaParametrosSchema,
  importacionValidarEntradaSchema,
  importacionSchema,
  importacionReporteRespuestaSchema,
  importacionVistaPreviaSchema,
  idSchema,
  importacionAplicarSchema,
} from 'shared';
import type { AccesoService } from '../../core/acceso.service.js';
import type { ApiClient } from '../../core/api-client.js';
export const ACCESO_IMPORTACIONES = {
  permiso: 'importar.ejecutar',
  capacidad: 'importar_excel',
  escritura: true,
} as const;
export type TipoImportacion = 'clientes' | 'productos';
export type ImportacionGuardada = ReturnType<typeof importacionSchema.parse>;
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
  comprobar(tipo?: TipoImportacion, transferir = true) {
    const p = this.acceso.sesion()?.perfil;
    if (
      !p ||
      !this.identidad ||
      this.identidad !== `${p.usuario.id}:${p.empresa.id}:${p.membresia.id}` ||
      !this.acceso.permite(ACCESO_IMPORTACIONES)
    )
      throw new Error('El acceso a importaciones cambió. Vuelve a abrir el asistente.');
    if (!this.enLinea()) throw new Error('Conéctate a internet para importar.');
    if (transferir && !this.permiteTransferir())
      throw new Error(
        'Modo ahorro de datos: conecta Wi-Fi o desactívalo en Ajustes para transferir archivos.',
      );
    if (
      tipo &&
      (tipo === 'clientes'
        ? !this.acceso.permite({ permiso: 'clientes.ver', capacidad: 'crm' }) ||
          !this.acceso.permite({ permiso: 'clientes.editar' })
        : !this.acceso.permite({
            permiso: 'inventario.ver',
            algunaCapacidad: ['crm', 'ventas', 'inventario'],
          }) || !this.acceso.permite({ permiso: 'inventario.mover' }))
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
  async cargar(tipo: TipoImportacion, archivo: File, mapeo_columnas: Record<string, string>) {
    this.comprobar(tipo);
    this.validarArchivo(archivo);
    const entrada = importacionValidarEntradaSchema.parse({ tipo, mapeo_columnas });
    if (
      Object.values(entrada.mapeo_columnas).includes('costo') &&
      !this.acceso.permite({ permiso: 'costos.ver' })
    )
      throw new Error('Tu cuenta no puede importar costos.');
    if (
      Object.values(entrada.mapeo_columnas).some((c) =>
        ['rfc', 'regimen_fiscal', 'cp_fiscal', 'uso_cfdi_defecto', 'clave_prod_serv_sat'].includes(
          c,
        ),
      ) &&
      !this.acceso.permite({ capacidad: 'datos_cfdi' })
    )
      throw new Error('El plan no incluye datos fiscales.');
    const body = new FormData();
    body.append('tipo', tipo);
    body.append('mapeo_columnas', JSON.stringify(entrada.mapeo_columnas));
    body.append(
      'archivo',
      archivo,
      'importacion.' + (/\.xlsx$/iu.test(archivo.name) ? 'xlsx' : 'csv'),
    );
    const r = await firstValueFrom(
      this.api.request('POST', '/importaciones', importacionSchema, { body, silenciosa: true }),
    );
    this.comprobar(tipo);
    if (r.empresa_id !== this.acceso.sesion()?.perfil.empresa.id || r.tipo !== tipo)
      throw new Error('No se pudo comprobar la importación cargada. Revisa antes de repetir.');
    return r;
  }
  async reporte(id: string, cursor: string | null = null) {
    this.comprobar(undefined, false);
    if (!idSchema.safeParse(id).success)
      throw new Error('El enlace de importación no es válido. Inicia una nueva revisión.');
    if (cursor) idSchema.parse(cursor);
    const r = await firstValueFrom(
      this.api.request('GET', `/importaciones/${id}/reporte`, importacionReporteRespuestaSchema, {
        params: { limit: 10, ...(cursor ? { cursor } : {}) },
        silenciosa: true,
      }),
    );
    this.comprobar(r.importacion.tipo, false);
    if (
      r.importacion.id !== id ||
      r.importacion.empresa_id !== this.acceso.sesion()?.perfil.empresa.id
    )
      throw new Error('La revisión no corresponde a esta empresa.');
    return r;
  }
  async vistaPrevia(id: string, tipo: TipoImportacion) {
    this.comprobar(tipo, false);
    idSchema.parse(id);
    const r = await firstValueFrom(
      this.api.request('GET', `/importaciones/${id}/vista-previa`, importacionVistaPreviaSchema, {
        silenciosa: true,
      }),
    );
    this.comprobar(tipo, false);
    if (r.importacion_id !== id) throw new Error('La muestra no corresponde a esta importación.');
    return r;
  }
  async aplicar(importacion: ImportacionGuardada) {
    this.comprobar(importacion.tipo, false);
    if (
      importacion.empresa_id !== this.acceso.sesion()?.perfil.empresa.id ||
      importacion.estado !== 'validada' ||
      importacion.filas_ok < 1
    )
      throw new Error(
        'Actualiza la revisión y comprueba que tenga filas válidas antes de aplicar.',
      );
    const body = importacionAplicarSchema.parse({ version: importacion.version });
    const r = await firstValueFrom(
      this.api.request(
        'POST',
        `/importaciones/${idSchema.parse(importacion.id)}/aplicar`,
        importacionSchema,
        { body, silenciosa: true },
      ),
    );
    this.comprobar(importacion.tipo, false);
    if (
      r.id !== importacion.id ||
      r.empresa_id !== importacion.empresa_id ||
      r.tipo !== importacion.tipo ||
      r.estado !== 'aplicada'
    )
      throw new Error(
        'No se pudo confirmar la aplicación. Actualiza la revisión antes de repetir.',
      );
    return r;
  }
}
