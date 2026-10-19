import { Dexie, liveQuery } from 'dexie';
import {
  direccionCrearEntradaSchema,
  direccionSchema,
  etiquetaCrearSchema,
  etiquetaSchema,
  clienteEtiquetaSchema,
  type Direccion,
} from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { AmbitoDatosSesion, DatosSesion } from './datos-sesion.js';
import type { RegistroLectura } from './modelos-locales.js';
import { EditorClientes, ErrorEdicionCliente } from './editor-clientes.js';
import { FichaClientes } from './ficha-cliente.js';
import { RepositorioDirecciones } from './repositorio-direcciones.js';
import { RepositorioEtiquetas } from './repositorio-etiquetas.js';
import { RepositorioClienteEtiquetas } from './repositorio-cliente-etiquetas.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

export interface DireccionLista {
  readonly datos: Direccion;
  readonly revision: number;
  readonly pendiente: boolean;
}
export interface EtiquetaAsignada {
  readonly nombre: string;
  readonly retirada: boolean;
  readonly pendiente: boolean;
  readonly asociacion: RegistroLectura<'cliente_etiqueta'>;
}
export interface ConsultaRelaciones {
  readonly direccion: string | null;
  readonly catalogo: string | null;
  readonly asignadas: string | null;
  readonly busqueda: string;
}
export interface PaginaRelaciones {
  readonly direcciones: readonly DireccionLista[];
  readonly siguienteDireccion: string | null;
  readonly asignadas: readonly EtiquetaAsignada[];
  readonly siguienteAsignadas: string | null;
  readonly opciones: readonly { id: string; nombre: string }[];
  readonly siguienteCatalogo: string | null;
}
const buscar = (valor: string) =>
  valor.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');

export class DireccionesEtiquetasCliente {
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
  private async leer() {
    if (!this.datos.vigente(this.ambito)) throw new ErrorEscrituraLocal();
    const ficha = await new FichaClientes(this.datos, this.acceso).cargar(this.cliente_id);
    if (!ficha || !('ciclo' in ficha.datos)) throw new ErrorEscrituraLocal();
  }
  private async escribir() {
    if (!this.datos.vigente(this.ambito)) throw new ErrorEscrituraLocal();
    await new EditorClientes(this.datos, this.acceso).cargar(this.cliente_id);
  }
  async listar(consulta: ConsultaRelaciones): Promise<PaginaRelaciones> {
    return this.datos.base.transaction('r', this.datos.base.tables, async () => {
      await this.leer();
      const base = this.datos.base;
      const empresa = this.ambito.contexto.empresa_id;
      const direcciones = await base
        .entidad('direccion')
        .where('[empresa_id+id]')
        .between(
          [empresa, consulta.direccion ?? Dexie.minKey],
          [empresa, Dexie.maxKey],
          !consulta.direccion,
          true,
        )
        .filter((f) => !f.eliminado_en && f.datos.cliente_id === this.cliente_id)
        .limit(51)
        .toArray();
      const vinculos = await base
        .entidad('cliente_etiqueta')
        .where('empresa_id')
        .equals(empresa)
        .filter((f) => !f.eliminado_en && f.datos.cliente_id === this.cliente_id)
        .toArray();
      const catalogo = await base
        .entidad('etiqueta')
        .bulkGet(vinculos.map((f) => [empresa, f.datos.etiqueta_id]));
      const texto = buscar(consulta.busqueda.trim());
      const asignadas = vinculos
        .map((f, i) => {
          const datos = clienteEtiquetaSchema.parse(f.datos);
          if (datos.id !== f.id || datos.empresa_id !== empresa) throw new ErrorEscrituraLocal();
          const fila = catalogo[i];
          const etiqueta = fila ? etiquetaSchema.parse(fila.datos) : null;
          return {
            nombre: etiqueta?.nombre ?? 'Etiqueta no disponible',
            retirada: !etiqueta || !!fila?.eliminado_en,
            pendiente: f.estado_sync === 'pendiente' || fila?.estado_sync === 'pendiente',
            asociacion: f,
          };
        })
        .filter(
          (f) =>
            buscar(f.nombre).includes(texto) &&
            (!consulta.asignadas || f.asociacion.id > consulta.asignadas),
        )
        .sort((a, b) => a.asociacion.id.localeCompare(b.asociacion.id))
        .slice(0, 51);
      const usados = new Set(vinculos.map((f) => f.datos.etiqueta_id));
      const opciones = await base
        .entidad('etiqueta')
        .where('[empresa_id+id]')
        .between(
          [empresa, consulta.catalogo ?? Dexie.minKey],
          [empresa, Dexie.maxKey],
          !consulta.catalogo,
          true,
        )
        .filter(
          (f) => !f.eliminado_en && !usados.has(f.id) && buscar(f.datos.nombre).includes(texto),
        )
        .limit(51)
        .toArray();
      await this.leer();
      return {
        direcciones: direcciones.slice(0, 50).map((f) => ({
          datos: direccionSchema.parse(f.datos),
          revision: f.revision_local,
          pendiente: f.estado_sync === 'pendiente',
        })),
        siguienteDireccion: direcciones.length > 50 ? (direcciones[49]?.id ?? null) : null,
        asignadas: asignadas.slice(0, 50),
        siguienteAsignadas: asignadas.length > 50 ? (asignadas[49]?.asociacion.id ?? null) : null,
        opciones: opciones
          .slice(0, 50)
          .map((f) => ({ id: f.id, nombre: etiquetaSchema.parse(f.datos).nombre })),
        siguienteCatalogo: opciones.length > 50 ? (opciones[49]?.id ?? null) : null,
      };
    });
  }
  observar(
    consulta: ConsultaRelaciones,
    siguiente: (p: PaginaRelaciones) => void,
    error: () => void,
  ) {
    const parametros = structuredClone(consulta);
    const sub = liveQuery(() => this.listar(parametros)).subscribe({ next: siguiente, error });
    return () => sub.unsubscribe();
  }
  private async comprobarDireccion(anterior: DireccionLista) {
    const repo = new RepositorioDirecciones(this.datos.base, this.ambito.contexto);
    const actual = await repo.obtener(anterior.datos.id);
    if (
      !actual ||
      actual.datos.cliente_id !== this.cliente_id ||
      actual.revision_local !== anterior.revision ||
      actual.datos.version !== anterior.datos.version
    )
      throw new ErrorEdicionCliente(
        'La dirección cambió. Vuelve a abrirla antes de guardar o eliminar.',
      );
    return repo;
  }
  guardarDireccion(entrada: unknown, anterior: DireccionLista | null) {
    const campos = direccionCrearEntradaSchema.parse(entrada);
    return this.datos.base.transaction('rw', this.datos.base.tables, async () => {
      await this.escribir();
      if (!anterior)
        return new RepositorioDirecciones(this.datos.base, this.ambito.contexto).crear(
          this.cliente_id,
          campos,
        );
      const repo = await this.comprobarDireccion(anterior);
      return repo.editar(
        anterior.datos.id,
        { ...campos, version: anterior.datos.version },
        anterior.revision,
      );
    });
  }
  borrarDireccion(anterior: DireccionLista) {
    return this.datos.base.transaction('rw', this.datos.base.tables, async () => {
      await this.escribir();
      const repo = await this.comprobarDireccion(anterior);
      return repo.borrar(anterior.datos.id, anterior.revision);
    });
  }
  private async asignar(etiqueta_id: string) {
    const base = this.datos.base;
    const empresa = this.ambito.contexto.empresa_id;
    const repo = new RepositorioClienteEtiquetas(base, this.ambito.contexto);
    const fila = await base
      .entidad('cliente_etiqueta')
      .where('empresa_id')
      .equals(empresa)
      .filter((f) => f.datos.cliente_id === this.cliente_id && f.datos.etiqueta_id === etiqueta_id)
      .first();
    if (fila?.eliminado_en) {
      if (fila.version_servidor === null)
        throw new ErrorEdicionCliente(
          'Sincroniza la etiqueta retirada antes de volver a asignarla.',
        );
      return repo.reactivar(fila.id, fila.version_servidor, fila.revision_local);
    }
    if (!fila) {
      const remoto = await base.remotos
        .where('empresa_id')
        .equals(empresa)
        .filter(
          (r) =>
            r.entidad === 'cliente_etiqueta' &&
            r.asociacion?.cliente_id === this.cliente_id &&
            r.asociacion.etiqueta_id === etiqueta_id,
        )
        .first();
      if (remoto?.accion === 'delete') return repo.reactivar(remoto.id, remoto.version, null);
    }
    return repo.asignar(this.cliente_id, etiqueta_id);
  }
  asignarEtiqueta(etiqueta_id: string) {
    return this.datos.base.transaction('rw', this.datos.base.tables, async () => {
      await this.escribir();
      return this.asignar(etiqueta_id);
    });
  }
  crearYAsignar(nombre: string) {
    const campos = etiquetaCrearSchema.parse({ nombre, color: null });
    return this.datos.base.transaction('rw', this.datos.base.tables, async () => {
      await this.escribir();
      const permiso = this.acceso
        .sesion()
        ?.perfil.permisos.find((p) => p.clave === 'clientes.editar');
      if (permiso?.alcance !== 'todos')
        throw new ErrorEdicionCliente('No tienes permiso para crear etiquetas del negocio.');
      const existente = await this.datos.base
        .entidad('etiqueta')
        .where('empresa_id')
        .equals(this.ambito.contexto.empresa_id)
        .filter(
          (f) =>
            f.datos.nombre.normalize('NFC').toLocaleLowerCase('es-MX') ===
            campos.nombre.normalize('NFC').toLocaleLowerCase('es-MX'),
        )
        .first();
      if (existente?.eliminado_en)
        throw new ErrorEdicionCliente(
          'Esta etiqueta está retirada. Revisa el catálogo antes de reutilizar su nombre.',
        );
      const etiqueta =
        existente ??
        (await new RepositorioEtiquetas(this.datos.base, this.ambito.contexto).crear(campos));
      return this.asignar(etiqueta.id);
    });
  }
  quitarEtiqueta(anterior: EtiquetaAsignada) {
    return this.datos.base.transaction('rw', this.datos.base.tables, async () => {
      await this.escribir();
      const repo = new RepositorioClienteEtiquetas(this.datos.base, this.ambito.contexto);
      const actual = await repo.obtener(anterior.asociacion.id);
      if (
        !actual ||
        actual.datos.cliente_id !== this.cliente_id ||
        actual.datos.etiqueta_id !== anterior.asociacion.datos.etiqueta_id ||
        actual.revision_local !== anterior.asociacion.revision_local ||
        actual.datos.version !== anterior.asociacion.datos.version
      )
        throw new ErrorEscrituraLocal();
      return repo.borrar(actual.id, actual.revision_local);
    });
  }
}
