import { clienteSchema, oportunidadSchema } from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import { leerSesionGuardada } from './lectura-sesion.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

/** Revalida identidad, derechos y referencias dentro de la transacción IndexedDB. */
export class AccesoCotizacionesLocal {
  constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
  ) {}
  async autorizar(escritura = true) {
    await this.base.comprobarContexto(this.contexto);
    const s = leerSesionGuardada((await this.base.meta.get('sesion:lectura'))?.valor);
    if (
      !s ||
      s.epoca !== this.contexto.epoca ||
      s.huella !== (await this.base.meta.get('sync:acceso'))?.valor ||
      s.lectura.usuario.id !== this.contexto.usuario_id ||
      s.lectura.empresa.id !== this.contexto.empresa_id ||
      s.lectura.membresia.id !== this.contexto.membresia_id ||
      s.lectura.membresia.rol === 'caja_almacen' ||
      !s.lectura.capacidades.includes('ventas') ||
      s.lectura.modo === 'exportacion' ||
      !['ventas.ver', 'clientes.ver'].every((clave) =>
        s.lectura.permisos.some((p) => p.clave === clave),
      ) ||
      (escritura &&
        (s.lectura.modo !== 'escritura' ||
          !s.lectura.permisos.some((p) => p.clave === 'ventas.cotizar')))
    )
      throw new ErrorEscrituraLocal();
    return s.lectura;
  }
  async cliente(id: string, escritura = true) {
    const perfil = await this.autorizar(escritura);
    const fila = await this.base.entidad('cliente').get([this.contexto.empresa_id, id]);
    const c = clienteSchema.safeParse(fila?.datos);
    if (
      !fila ||
      fila.eliminado_en ||
      !c.success ||
      c.data.id !== id ||
      c.data.empresa_id !== this.contexto.empresa_id ||
      c.data.eliminado_en ||
      c.data.bloqueado_en ||
      c.data.anonimizado_en ||
      (await this.base.remotos.get([this.contexto.empresa_id, 'cliente', id]))?.accion ===
        'delete' ||
      (perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios' &&
        c.data.responsable_id !== this.contexto.membresia_id)
    )
      throw new ErrorEscrituraLocal();
    return { perfil, cliente: c.data };
  }
  async oportunidad(id: string, clienteId: string) {
    const perfil = await this.autorizar();
    const permiso = perfil.permisos.find((p) => p.clave === 'crm.oportunidades');
    const fila = await this.base.entidad('oportunidad').get([this.contexto.empresa_id, id]);
    const o = oportunidadSchema.safeParse(fila?.datos);
    if (
      !perfil.capacidades.includes('crm_avanzado') ||
      !permiso ||
      !fila ||
      fila.eliminado_en ||
      !o.success ||
      o.data.cliente_id !== clienteId ||
      o.data.empresa_id !== this.contexto.empresa_id ||
      o.data.eliminado_en ||
      (permiso.alcance === 'propios' && o.data.responsable_id !== this.contexto.membresia_id) ||
      (await this.base.remotos.get([this.contexto.empresa_id, 'oportunidad', id]))?.accion ===
        'delete'
    )
      throw new ErrorEscrituraLocal();
    return o.data;
  }
}
