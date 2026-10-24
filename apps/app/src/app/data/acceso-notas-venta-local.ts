import { clienteSchema, clienteConsultaSchema, almacenSchema } from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import { leerSesionGuardada } from './lectura-sesion.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

/** Comprueba la sesión y sus referencias dentro de la transacción local de la nota. */
export class AccesoNotasVentaLocal {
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
      !s.lectura.capacidades.includes('ventas') ||
      s.lectura.modo === 'exportacion' ||
      !['ventas.ver', 'clientes.ver'].every((clave) =>
        s.lectura.permisos.some((p) => p.clave === clave),
      ) ||
      (escritura &&
        (s.lectura.modo !== 'escritura' ||
          !s.lectura.permisos.some((p) => p.clave === 'ventas.emitir')))
    )
      throw new ErrorEscrituraLocal();
    return s.lectura;
  }
  async cliente(id: string, escritura = true) {
    const perfil = await this.autorizar(escritura);
    const fila = await this.base.entidad('cliente').get([this.contexto.empresa_id, id]);
    const completa = clienteSchema.safeParse(fila?.datos);
    const c = completa.success
      ? completa
      : perfil.membresia.rol === 'caja_almacen'
        ? clienteConsultaSchema.safeParse(fila?.datos)
        : completa;
    if (
      !fila ||
      fila.empresa_id !== this.contexto.empresa_id ||
      fila.id !== id ||
      fila.eliminado_en ||
      !c.success ||
      c.data.id !== id ||
      (completa.success &&
        (completa.data.empresa_id !== this.contexto.empresa_id ||
          completa.data.eliminado_en ||
          completa.data.bloqueado_en ||
          completa.data.anonimizado_en)) ||
      (await this.base.remotos.get([this.contexto.empresa_id, 'cliente', id]))?.accion ===
        'delete' ||
      (perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios' &&
        (!completa.success || completa.data.responsable_id !== this.contexto.membresia_id))
    )
      throw new ErrorEscrituraLocal();
    return { perfil, cliente: c.data };
  }
  async almacen(id: string) {
    await this.autorizar();
    const fila = await this.base.entidad('almacen').get([this.contexto.empresa_id, id]);
    const a = almacenSchema.safeParse(fila?.datos);
    if (
      !fila ||
      fila.empresa_id !== this.contexto.empresa_id ||
      fila.id !== id ||
      fila.eliminado_en ||
      !a.success ||
      a.data.id !== id ||
      a.data.empresa_id !== this.contexto.empresa_id ||
      !a.data.activo ||
      a.data.eliminado_en ||
      (await this.base.remotos.get([this.contexto.empresa_id, 'almacen', id]))?.accion === 'delete'
    )
      throw new ErrorEscrituraLocal();
  }
}
