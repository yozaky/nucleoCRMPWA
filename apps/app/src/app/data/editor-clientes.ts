import { clienteCrearSchema, clienteSchema, type Cliente } from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { AmbitoDatosSesion, DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';

export interface ClienteEdicion {
  readonly datos: Cliente;
  readonly revision: number;
}
export class ErrorEdicionCliente extends Error {}
export class EditorClientes {
  private readonly ambito: AmbitoDatosSesion;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
  ) {
    const ambito = datos.actual();
    if (!ambito) throw new ErrorEdicionCliente('No hay una sesión local vigente.');
    this.ambito = ambito;
    this.autorizar();
  }
  private autorizar(cliente?: Cliente) {
    if (
      !this.datos.vigente(this.ambito) ||
      !this.acceso.permite({ permiso: 'clientes.editar', capacidad: 'crm', escritura: true })
    )
      throw new ErrorEdicionCliente('Tu acceso cambió. Vuelve a Clientes antes de guardar.');
    const perfil = this.acceso.sesion()?.perfil;
    if (
      !perfil ||
      perfil.empresa.id !== this.ambito.contexto.empresa_id ||
      perfil.usuario.id !== this.ambito.contexto.usuario_id ||
      perfil.membresia.id !== this.ambito.contexto.membresia_id
    )
      throw new ErrorEdicionCliente('La sesión cambió. Vuelve a abrir Clientes.');
    const permiso = perfil.permisos.find((p) => p.clave === 'clientes.editar');
    if (cliente && permiso?.alcance === 'propios' && cliente.responsable_id !== perfil.membresia.id)
      throw new ErrorEdicionCliente('No tienes permiso para editar este cliente.');
  }
  async cargar(id: string): Promise<ClienteEdicion> {
    this.autorizar();
    const fila = await new RepositorioClientes(this.datos.base, this.ambito.contexto).obtener(id);
    const datos = clienteSchema.safeParse(fila?.datos);
    if (!fila || !datos.success || datos.data.bloqueado_en || datos.data.anonimizado_en)
      throw new ErrorEdicionCliente(
        'El cliente no está disponible para editar. Vuelve a Clientes.',
      );
    this.autorizar(datos.data);
    return { datos: datos.data, revision: fila.revision_local };
  }
  async guardar(entrada: unknown, anterior: ClienteEdicion | null) {
    const campos = clienteCrearSchema.parse(entrada);
    return this.datos.base.transaction('rw', this.datos.base.tables, async () => {
      this.autorizar();
      const repo = new RepositorioClientes(this.datos.base, this.ambito.contexto);
      if (!anterior) return repo.crear(campos);
      const actual = await this.cargar(anterior.datos.id);
      if (actual.revision !== anterior.revision || actual.datos.version !== anterior.datos.version)
        throw new ErrorEdicionCliente(
          'El cliente cambió en otro lugar. Vuelve a abrirlo antes de guardar.',
        );
      return repo.editar(
        anterior.datos.id,
        { ...campos, version: anterior.datos.version },
        anterior.revision,
      );
    });
  }
}
