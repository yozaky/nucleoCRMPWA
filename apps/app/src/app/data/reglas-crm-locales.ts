import { clienteSchema, oportunidadSchema, pipelineEtapaSchema } from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, OperacionLocal } from './modelos-locales.js';
import { leerSesionGuardada } from './lectura-sesion.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

export type PermisoCrmLocal = 'clientes.editar' | 'crm.tareas' | 'crm.oportunidades';
/** Comprueba derechos persistidos dentro de la misma transacción que guarda la cola. */
export class ReglasCrmLocales {
  constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
  ) {}

  async autorizar(permiso: PermisoCrmLocal, cliente_id?: string | null) {
    await this.base.comprobarContexto(this.contexto);
    const s = leerSesionGuardada((await this.base.meta.get('sesion:lectura'))?.valor);
    if (
      !s ||
      s.epoca !== this.contexto.epoca ||
      s.huella !== (await this.base.meta.get('sync:acceso'))?.valor ||
      s.lectura.usuario.id !== this.contexto.usuario_id ||
      s.lectura.empresa.id !== this.contexto.empresa_id ||
      s.lectura.membresia.id !== this.contexto.membresia_id ||
      s.lectura.modo !== 'escritura' ||
      !s.lectura.capacidades.includes('crm') ||
      (permiso !== 'clientes.editar' && !s.lectura.capacidades.includes('crm_avanzado'))
    )
      throw new ErrorEscrituraLocal();
    const ver = s.lectura.permisos.find((p) => p.clave === 'clientes.ver');
    const escribir = s.lectura.permisos.find((p) => p.clave === permiso);
    if (!ver || !escribir) throw new ErrorEscrituraLocal();
    if (cliente_id) {
      const c = await this.base.entidad('cliente').get([this.contexto.empresa_id, cliente_id]);
      const d = clienteSchema.safeParse(c?.datos);
      if (
        !c ||
        c.eliminado_en ||
        !d.success ||
        d.data.id !== cliente_id ||
        d.data.empresa_id !== this.contexto.empresa_id ||
        d.data.eliminado_en ||
        d.data.bloqueado_en ||
        d.data.anonimizado_en ||
        (await this.base.remotos.get([this.contexto.empresa_id, 'cliente', cliente_id]))?.accion ===
          'delete' ||
        ((ver.alcance === 'propios' ||
          (permiso === 'clientes.editar' && escribir.alcance === 'propios')) &&
          d.data.responsable_id !== this.contexto.membresia_id)
      )
        throw new ErrorEscrituraLocal();
    }
    return escribir.alcance;
  }
  async oportunidad(id: string, cliente_id: string | null, permiso: PermisoCrmLocal) {
    const alcance = await this.autorizar(permiso, cliente_id);
    await this.autorizar('crm.oportunidades', cliente_id);
    const f = await this.base.entidad('oportunidad').get([this.contexto.empresa_id, id]);
    const o = oportunidadSchema.safeParse(f?.datos);
    if (
      !f ||
      f.eliminado_en ||
      !o.success ||
      o.data.id !== id ||
      o.data.empresa_id !== this.contexto.empresa_id ||
      o.data.eliminado_en ||
      (cliente_id && o.data.cliente_id !== cliente_id) ||
      (await this.base.remotos.get([this.contexto.empresa_id, 'oportunidad', id]))?.accion ===
        'delete'
    )
      throw new ErrorEscrituraLocal();
    const alcanceOportunidad = await this.autorizar('crm.oportunidades', o.data.cliente_id);
    if (
      (alcance === 'propios' || alcanceOportunidad === 'propios') &&
      o.data.responsable_id !== this.contexto.membresia_id
    )
      throw new ErrorEscrituraLocal();
    return o.data;
  }
  async referencias(
    permiso: PermisoCrmLocal,
    cliente_id: string | null,
    oportunidad_id: string | null = null,
  ) {
    await this.autorizar(permiso, cliente_id);
    const referencias: NonNullable<OperacionLocal['referencias']> = [];
    if (oportunidad_id) {
      const o = await this.oportunidad(oportunidad_id, cliente_id, permiso);
      cliente_id = o.cliente_id;
      referencias.push({ entidad: 'oportunidad', id: o.id });
    }
    if (cliente_id) referencias.push({ entidad: 'cliente', id: cliente_id });
    return referencias;
  }
  async etapa(id: string) {
    const f = await this.base.entidad('pipeline_etapa').get([this.contexto.empresa_id, id]);
    const e = pipelineEtapaSchema.safeParse(f?.datos);
    if (
      !f ||
      f.eliminado_en ||
      !e.success ||
      e.data.empresa_id !== this.contexto.empresa_id ||
      e.data.id !== id ||
      e.data.eliminado_en
    )
      throw new ErrorEscrituraLocal();
    return e.data;
  }
}
