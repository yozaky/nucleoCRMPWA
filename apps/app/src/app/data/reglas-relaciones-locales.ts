import { clienteSchema } from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import { leerSesionGuardada } from './lectura-sesion.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

/** Derechos guardados por la sesión; el servidor vuelve a comprobarlos al sincronizar. */
export class ReglasRelacionesLocales {
  constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
  ) {}

  async autorizar(cliente_id?: string): Promise<void> {
    const sesion = leerSesionGuardada((await this.base.meta.get('sesion:lectura'))?.valor);
    if (
      !sesion ||
      sesion.epoca !== this.contexto.epoca ||
      sesion.huella !== (await this.base.meta.get('sync:acceso'))?.valor ||
      sesion.lectura.usuario.id !== this.contexto.usuario_id ||
      sesion.lectura.empresa.id !== this.contexto.empresa_id ||
      sesion.lectura.membresia.id !== this.contexto.membresia_id ||
      sesion.lectura.modo !== 'escritura' ||
      !sesion.lectura.capacidades.includes('crm')
    )
      throw new ErrorEscrituraLocal();
    const permisos = sesion.lectura.permisos;
    const ver = permisos.find((p) => p.clave === 'clientes.ver');
    const editar = permisos.find((p) => p.clave === 'clientes.editar');
    if (!ver || !editar) throw new ErrorEscrituraLocal();
    if (cliente_id === undefined) {
      if (editar.alcance !== 'todos') throw new ErrorEscrituraLocal();
      return;
    }
    const fila = await this.base.entidad('cliente').get([this.contexto.empresa_id, cliente_id]);
    const remoto = await this.base.remotos.get([this.contexto.empresa_id, 'cliente', cliente_id]);
    const cliente = clienteSchema.safeParse(fila?.datos);
    if (
      !fila ||
      fila.eliminado_en ||
      remoto?.accion === 'delete' ||
      !cliente.success ||
      cliente.data.id !== cliente_id ||
      cliente.data.empresa_id !== this.contexto.empresa_id ||
      cliente.data.eliminado_en ||
      cliente.data.bloqueado_en ||
      cliente.data.anonimizado_en ||
      ((ver.alcance === 'propios' || editar.alcance === 'propios') &&
        cliente.data.responsable_id !== this.contexto.membresia_id)
    )
      throw new ErrorEscrituraLocal();
  }
}
