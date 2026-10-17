import { Injectable, signal } from '@angular/core';
import type {
  Capacidad,
  EmpresaSuscripcionRespuesta,
  Permiso,
  authMeRespuestaSchema,
} from 'shared';

export type PerfilSesion = ReturnType<typeof authMeRespuestaSchema.parse>;
export interface RequisitoAcceso {
  permiso?: Permiso;
  capacidad?: Capacidad;
  consulta?: boolean;
}
export type MotivoDenegacion = 'sesion' | 'permiso' | 'capacidad' | 'suscripcion';

interface DatosAcceso {
  readonly perfil: PerfilSesion;
  readonly suscripcion: EmpresaSuscripcionRespuesta;
}

@Injectable({ providedIn: 'root' })
export class AccesoService {
  private readonly datos = signal<DatosAcceso | null>(null);
  readonly sesion = this.datos.asReadonly();

  /** T2.5 entregará las dos respuestas validadas por los esquemas compartidos. */
  confirmar(perfil: PerfilSesion, suscripcion: EmpresaSuscripcionRespuesta): void {
    if (perfil.empresa.id !== suscripcion.suscripcion.empresa_id) {
      this.limpiar();
      throw new Error('La suscripción no corresponde a la empresa de la sesión.');
    }
    this.datos.set(structuredClone({ perfil, suscripcion }));
  }

  limpiar(): void {
    this.datos.set(null);
  }

  motivoDenegacion(requisito: RequisitoAcceso = {}): MotivoDenegacion | null {
    const datos = this.datos();
    if (!datos) return 'sesion';
    if (
      requisito.permiso &&
      !datos.perfil.permisos.some((permiso) => permiso.clave === requisito.permiso)
    )
      return 'permiso';
    if (requisito.capacidad && !datos.suscripcion.capacidades.includes(requisito.capacidad))
      return 'capacidad';
    if (requisito.consulta && datos.suscripcion.modo === 'exportacion') return 'suscripcion';
    return null;
  }

  permite(requisito: RequisitoAcceso = {}): boolean {
    return this.motivoDenegacion(requisito) === null;
  }
}
