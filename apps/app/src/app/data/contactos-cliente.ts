import { Dexie, liveQuery } from 'dexie';
import { contactoCrearEntradaSchema, contactoSchema, type Contacto } from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { AmbitoDatosSesion, DatosSesion } from './datos-sesion.js';
import { EditorClientes, ErrorEdicionCliente } from './editor-clientes.js';
import { FichaClientes } from './ficha-cliente.js';
import { RepositorioContactos } from './repositorio-contactos.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

export interface ContactoLista {
  readonly datos: Contacto;
  readonly revision: number;
  readonly pendiente: boolean;
}
export interface PaginaContactos {
  readonly filas: readonly ContactoLista[];
  readonly siguiente: string | null;
}
export class ContactosCliente {
  private readonly ambito: AmbitoDatosSesion;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
    private readonly cliente_id: string,
  ) {
    const ambito = datos.actual();
    if (!ambito) throw new ErrorEscrituraLocal();
    this.ambito = ambito;
  }
  async listar(desde: string | null = null): Promise<PaginaContactos> {
    return this.datos.base.transaction('r', this.datos.base.tables, async () => {
      if (!this.datos.vigente(this.ambito)) throw new ErrorEscrituraLocal();
      const cliente = await new FichaClientes(this.datos, this.acceso).cargar(this.cliente_id);
      if (!cliente || !('ciclo' in cliente.datos)) throw new ErrorEscrituraLocal();
      const empresa = this.ambito.contexto.empresa_id;
      const filas = await this.datos.base
        .entidad('contacto')
        .where('[empresa_id+id]')
        .between([empresa, desde ?? Dexie.minKey], [empresa, Dexie.maxKey], !desde, true)
        .filter((f) => !f.eliminado_en && f.datos.cliente_id === this.cliente_id)
        .limit(51)
        .toArray();
      const resumen = filas.slice(0, 50).map((f) => {
        const datos = contactoSchema.parse(f.datos);
        if (datos.empresa_id !== empresa || datos.id !== f.id) throw new ErrorEscrituraLocal();
        return { datos, revision: f.revision_local, pendiente: f.estado_sync === 'pendiente' };
      });
      if (!this.datos.vigente(this.ambito)) throw new ErrorEscrituraLocal();
      return { filas: resumen, siguiente: filas.length > 50 ? (filas[49]?.id ?? null) : null };
    });
  }
  observar(desde: string | null, siguiente: (pagina: PaginaContactos) => void, error: () => void) {
    const sub = liveQuery(() => this.listar(desde)).subscribe({ next: siguiente, error });
    return () => sub.unsubscribe();
  }
  private async autorizar() {
    if (!this.datos.vigente(this.ambito)) throw new ErrorEscrituraLocal();
    await new EditorClientes(this.datos, this.acceso).cargar(this.cliente_id);
    return new RepositorioContactos(this.datos.base, this.ambito.contexto);
  }
  private async comprobar(repo: RepositorioContactos, anterior: ContactoLista) {
    const actual = await repo.obtener(anterior.datos.id);
    if (
      !actual ||
      actual.datos.cliente_id !== this.cliente_id ||
      actual.revision_local !== anterior.revision ||
      actual.datos.version !== anterior.datos.version
    )
      throw new ErrorEdicionCliente(
        'El contacto cambió. Vuelve a abrirlo antes de guardar o eliminar.',
      );
  }
  guardar(entrada: unknown, anterior: ContactoLista | null) {
    const campos = contactoCrearEntradaSchema.parse(entrada);
    return this.datos.base.transaction('rw', this.datos.base.tables, async () => {
      const repo = await this.autorizar();
      if (!anterior) return repo.crear(this.cliente_id, campos);
      await this.comprobar(repo, anterior);
      return repo.editar(
        anterior.datos.id,
        { ...campos, version: anterior.datos.version },
        anterior.revision,
      );
    });
  }
  borrar(anterior: ContactoLista) {
    return this.datos.base.transaction('rw', this.datos.base.tables, async () => {
      const repo = await this.autorizar();
      await this.comprobar(repo, anterior);
      return repo.borrar(anterior.datos.id, anterior.revision);
    });
  }
}
