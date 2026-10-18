import { authMeRespuestaSchema, empresaSuscripcionRespuestaSchema } from 'shared';
import type { EmpresaSuscripcionRespuesta } from 'shared';
import { BaseLocal, ErrorContextoLocal } from './base-local.js';
import { DescargasLocales } from './descargas-locales.js';
import type { ContextoLocal } from './modelos-locales.js';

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

/** Ciclo de vida local; no guarda perfil, credenciales ni tokens y no hace llamadas de red. */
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
          await this.base.meta.put({ clave: 'sync:acceso', valor: huella });
        }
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

  /** Se invalida en memoria antes de esperar IndexedDB; una respuesta de red ya no es vigente. */
  limpiar(): Promise<void> {
    this.invalidacion++;
    this.ambito = null;
    this.huella = null;
    return this.serializar(() => this.base.cerrarSesion());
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
