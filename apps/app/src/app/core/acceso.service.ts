import { Injectable, computed, signal } from '@angular/core';
import type {
  Capacidad,
  EmpresaSuscripcionRespuesta,
  Permiso,
  authMeRespuestaSchema,
} from 'shared';

export type PerfilSesion = ReturnType<typeof authMeRespuestaSchema.parse>;
/** Derechos de lectura guardados; no es una credencial ni contiene datos de contacto. */
export interface LecturaSesionLocal {
  usuario: Pick<PerfilSesion['usuario'], 'id'>;
  empresa: Pick<PerfilSesion['empresa'], 'id'> & {
    moneda?: PerfilSesion['empresa']['moneda'] | undefined;
  };
  membresia: PerfilSesion['membresia'];
  permisos: PerfilSesion['permisos'];
  capacidades: EmpresaSuscripcionRespuesta['capacidades'];
  modo: EmpresaSuscripcionRespuesta['modo'];
  verificada_en: string;
  captura_hasta?: string | undefined;
}
export interface RequisitoAcceso {
  permiso?: Permiso;
  capacidad?: Capacidad;
  algunaCapacidad?: readonly Capacidad[];
  consulta?: boolean;
  escritura?: boolean;
}
export type MotivoDenegacion = 'sesion' | 'permiso' | 'capacidad' | 'suscripcion';

interface DatosAcceso {
  readonly perfil: PerfilSesion;
  readonly suscripcion: EmpresaSuscripcionRespuesta;
}

@Injectable({ providedIn: 'root' })
export class AccesoService {
  private readonly datos = signal<DatosAcceso | null>(null);
  private readonly lectura = signal<LecturaSesionLocal | null>(null);
  readonly sesion = this.datos.asReadonly();
  readonly local = this.lectura.asReadonly();
  readonly moneda = computed(
    () => this.sesion()?.perfil.empresa.moneda ?? this.local()?.empresa.moneda ?? 'MXN',
  );

  /** Recibe las dos respuestas validadas por los esquemas compartidos. */
  confirmar(perfil: PerfilSesion, suscripcion: EmpresaSuscripcionRespuesta): void {
    if (perfil.empresa.id !== suscripcion.suscripcion.empresa_id) {
      this.limpiar();
      throw new Error('La suscripción no corresponde a la empresa de la sesión.');
    }
    this.datos.set(structuredClone({ perfil, suscripcion }));
    this.lectura.set(null);
  }

  confirmarLocal(lectura: LecturaSesionLocal): void {
    this.datos.set(null);
    this.lectura.set(structuredClone(lectura));
  }

  limpiar(): void {
    this.datos.set(null);
    this.lectura.set(null);
  }

  motivoDenegacion(requisito: RequisitoAcceso = {}): MotivoDenegacion | null {
    const datos = this.datos();
    const local = this.lectura();
    if (!datos && !local) return 'sesion';
    const permisos = datos?.perfil.permisos ?? local?.permisos ?? [];
    const capacidades = datos?.suscripcion.capacidades ?? local?.capacidades ?? [];
    const modo = datos?.suscripcion.modo ?? local?.modo;
    if (requisito.permiso && !permisos.some((permiso) => permiso.clave === requisito.permiso))
      return 'permiso';
    if (requisito.capacidad && !capacidades.includes(requisito.capacidad)) return 'capacidad';
    if (
      requisito.algunaCapacidad &&
      !requisito.algunaCapacidad.some((c) => capacidades.includes(c))
    )
      return 'capacidad';
    if (requisito.consulta && modo === 'exportacion') return 'suscripcion';
    if (requisito.escritura && (local || modo !== 'escritura')) return 'suscripcion';
    return null;
  }

  permite(requisito: RequisitoAcceso = {}): boolean {
    return this.motivoDenegacion(requisito) === null;
  }
}
