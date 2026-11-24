import { authMeRespuestaSchema, empresaSuscripcionRespuestaSchema } from 'shared';
import type { EmpresaSuscripcionRespuesta } from 'shared';
import { BaseLocal, ErrorContextoLocal, type OpcionesLimpiezaLocal } from './base-local.js';
import { DescargasLocales } from './descargas-locales.js';
import type { ContextoLocal } from './modelos-locales.js';
import type { LecturaSesionLocal } from '../core/acceso.service.js';
import { crearLecturaSesion, leerSesionGuardada } from './lectura-sesion.js';
import { IntencionInventario } from './intencion-inventario.js';
import { ApiError } from '../core/api-error.js';

type PerfilDatos = ReturnType<typeof authMeRespuestaSchema.parse>;
export interface AmbitoDatosSesion {
  readonly contexto: ContextoLocal;
  readonly revision: number;
}

function accesoLocal(perfil: PerfilDatos, suscripcion: EmpresaSuscripcionRespuesta): string {
  return JSON.stringify({
    empresa: perfil.empresa.id,
    usuario: perfil.usuario.id,
    membresia: perfil.membresia,
    permisos: [...perfil.permisos].sort((a, b) => a.clave.localeCompare(b.clave)),
    capacidades: [...suscripcion.capacidades].sort(),
    modo: suscripcion.modo,
    limites: Object.entries(suscripcion.limites).map(([clave, valor]) => [clave, valor.maximo]),
  });
}

/** Ciclo de vida local; guarda derechos mínimos, sin credenciales ni llamadas de red. */
export class DatosSesion {
  private ambito: AmbitoDatosSesion | null = null;
  private huella: string | null = null;
  private revision = 0;
  private invalidacion = 0;
  private cola: Promise<unknown> = Promise.resolve();
  constructor(readonly base: BaseLocal) {}

  actual(): AmbitoDatosSesion | null {
    return this.ambito;
  }
  vigente(ambito: AmbitoDatosSesion): boolean {
    return this.ambito === ambito;
  }

  preparar(
    entradaPerfil: PerfilDatos,
    entradaSuscripcion: EmpresaSuscripcionRespuesta,
  ): Promise<AmbitoDatosSesion> {
    const perfil = authMeRespuestaSchema.parse(entradaPerfil);
    const suscripcion = empresaSuscripcionRespuestaSchema.parse(entradaSuscripcion);
    if (perfil.empresa.id !== suscripcion.suscripcion.empresa_id)
      return Promise.reject(new ErrorContextoLocal());
    const huella = accesoLocal(perfil, suscripcion);
    const invalidacion = this.invalidacion;
    return this.serializar(async () => {
      if (invalidacion !== this.invalidacion) throw new ErrorContextoLocal();
      if (this.huella !== huella) this.ambito = null;
      const contexto = await this.base.transaction('rw', this.base.tables, async () => {
        const contexto = await this.base.iniciar({
          usuario_id: perfil.usuario.id,
          empresa_id: perfil.empresa.id,
          membresia_id: perfil.membresia.id,
        });
        const anterior = await this.base.meta.get('sync:acceso');
        if (anterior?.valor !== huella) {
          await new DescargasLocales(this.base, contexto).retirarLecturas();
          if (!perfil.permisos.some((p) => p.clave === 'costos.ver'))
            await new IntencionInventario(this.base, contexto).retirarCosto();
          await this.base.meta.put({ clave: 'sync:acceso', valor: huella });
        }
        await this.base.meta.put({
          clave: 'sesion:lectura',
          valor: crearLecturaSesion(perfil, suscripcion, contexto.epoca, huella),
        });
        await this.base.meta.put({
          clave: 'empresa:zona_horaria',
          valor: perfil.empresa.zona_horaria,
        });
        await this.base.meta.put({
          clave: 'empresa:pdf',
          valor: JSON.stringify({
            id: perfil.empresa.id,
            nombre_comercial: perfil.empresa.nombre_comercial,
          }),
        });
        return contexto;
      });
      if (invalidacion !== this.invalidacion) throw new ErrorContextoLocal();
      this.huella = huella;
      if (!this.ambito || this.ambito.contexto.epoca !== contexto.epoca) {
        this.ambito = Object.freeze({ contexto, revision: ++this.revision });
      }
      return this.ambito;
    });
  }

  /** Solo tras falla de red: no crea contexto ni recupera una sesión cerrada o revocada. */
  restaurarLectura(): Promise<LecturaSesionLocal | null> {
    const invalidacion = this.invalidacion;
    return this.serializar(async () => {
      if (invalidacion !== this.invalidacion) return null;
      this.ambito = null;
      this.huella = null;
      const guardada = await this.base.transaction('r', this.base.meta, async () => {
        const guardada = leerSesionGuardada((await this.base.meta.get('sesion:lectura'))?.valor);
        if (!guardada || (await this.base.meta.get('sync:acceso'))?.valor !== guardada.huella)
          return null;
        const contexto: ContextoLocal = {
          usuario_id: guardada.lectura.usuario.id,
          empresa_id: guardada.lectura.empresa.id,
          membresia_id: guardada.lectura.membresia.id,
          epoca: guardada.epoca,
        };
        try {
          await this.base.comprobarContexto(contexto);
        } catch (error) {
          if (error instanceof ErrorContextoLocal) return null;
          throw error;
        }
        return { ...guardada, contexto: Object.freeze(contexto) };
      });
      if (!guardada || invalidacion !== this.invalidacion) return null;
      this.huella = guardada.huella;
      this.ambito = Object.freeze({ contexto: guardada.contexto, revision: ++this.revision });
      return guardada.lectura;
    });
  }

  /** Se invalida en memoria antes de esperar IndexedDB; una respuesta de red ya no es vigente. */
  limpiar(opciones: OpcionesLimpiezaLocal = {}): Promise<void> {
    if (!opciones.sinPendientes) this.invalidar();
    return this.serializar(async () => {
      if (!(await this.base.cerrarSesion(opciones)))
        throw new ApiError(
          409,
          'ESTADO_INVALIDO',
          'Sincroniza tus cambios pendientes antes de cambiar de negocio.',
        );
      if (opciones.sinPendientes) this.invalidar();
    });
  }

  private invalidar(): void {
    this.invalidacion++;
    this.ambito = null;
    this.huella = null;
  }

  /** Cuenta también errores y envíos; puede advertir antes de login aunque no haya JWT en memoria. */
  contarPendientes(): Promise<number> {
    return this.serializar(() => this.base.outbox.count());
  }

  private serializar<T>(accion: () => Promise<T>): Promise<T> {
    const resultado = this.cola.then(accion);
    this.cola = resultado.catch(() => {});
    return resultado;
  }
}
