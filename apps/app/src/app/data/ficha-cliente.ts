import { liveQuery } from 'dexie';
import {
  clienteConsultaSchema,
  clienteRespuestaSchema,
  enlaceWhatsApp,
  type Cliente,
  type ClienteConsulta,
} from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { AmbitoDatosSesion, DatosSesion } from './datos-sesion.js';
import { RepositorioLocal } from './repositorio-local.js';

export interface FichaCliente {
  readonly datos: Cliente | ClienteConsulta;
  readonly pendiente: boolean;
}
export function accionesCliente(ficha: FichaCliente) {
  const c = ficha.datos;
  return {
    llamar: c.telefono ? `tel:${c.telefono}` : null,
    whatsapp:
      'whatsapp' in c && c.whatsapp && c.acepta_contacto ? enlaceWhatsApp(c.whatsapp) : null,
  };
}
export class FichaClientes {
  private readonly ambito: AmbitoDatosSesion;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
  ) {
    const ambito = datos.actual();
    if (!ambito) throw new Error('No hay acceso local vigente.');
    this.ambito = ambito;
  }
  private perfil() {
    const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
    const c = this.ambito.contexto;
    if (
      !this.datos.vigente(this.ambito) ||
      !this.acceso.permite({ permiso: 'clientes.ver', capacidad: 'crm', consulta: true }) ||
      !perfil ||
      perfil.usuario.id !== c.usuario_id ||
      perfil.empresa.id !== c.empresa_id ||
      perfil.membresia.id !== c.membresia_id
    )
      throw new Error('El acceso a los clientes cambió.');
    return perfil;
  }
  async cargar(id: string): Promise<FichaCliente | null> {
    this.perfil();
    const fila = await new RepositorioLocal(
      this.datos.base,
      this.ambito.contexto,
      'cliente',
    ).obtener(id);
    const perfil = this.perfil();
    if (!fila) return null;
    const c = clienteRespuestaSchema.parse(fila.datos);
    if ('bloqueado_en' in c && (c.bloqueado_en || c.anonimizado_en)) return null;
    const alcance = perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance;
    if (
      alcance === 'propios' &&
      (!('responsable_id' in c) || c.responsable_id !== perfil.membresia.id)
    )
      return null;
    const proyeccion =
      perfil.membresia.rol === 'caja_almacen'
        ? clienteConsultaSchema.parse({
            id: c.id,
            nombre: c.nombre,
            telefono: c.telefono,
            saldo_cache: c.saldo_cache,
          })
        : c;
    return { datos: proyeccion, pendiente: fila.estado_sync === 'pendiente' };
  }
  observar(id: string, siguiente: (ficha: FichaCliente | null) => void, error: () => void) {
    const sub = liveQuery(() => this.cargar(id)).subscribe({ next: siguiente, error });
    return () => sub.unsubscribe();
  }
}
