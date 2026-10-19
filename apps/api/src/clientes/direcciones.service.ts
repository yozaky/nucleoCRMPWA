import { Injectable, NotFoundException } from '@nestjs/common';
import {
  direccionActualizarEntradaSchema,
  direccionCrearEntradaSchema,
  direccionesListaRespuestaSchema,
  crearId,
  type DireccionActualizarEntrada,
  type DireccionCrearEntrada,
  type DireccionesConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { Prisma } from '../generated/prisma/client.js';
import { ClienteRelacionesService } from './cliente-relaciones.service.js';
import { datosDireccion, type FilaDireccionPublica } from './direccion-respuesta.js';

const seleccion = {
  id: true,
  empresa_id: true,
  creado_en: true,
  actualizado_en: true,
  eliminado_en: true,
  creado_por: true,
  actualizado_por: true,
  version: true,
  cliente_id: true,
  tipo: true,
  calle: true,
  num_exterior: true,
  num_interior: true,
  colonia: true,
  municipio: true,
  estado: true,
  cp: true,
  referencias: true,
} satisfies Prisma.DireccionSelect;

@Injectable()
export class DireccionesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly relaciones: ClienteRelacionesService,
    private readonly bitacora: BitacoraService,
  ) {}

  async listar(cliente_id: string, consulta: DireccionesConsulta) {
    await this.relaciones.autorizarConsulta(cliente_id);
    const { empresa_id } = this.tenant.sesion;
    const cursor = consulta.cursor ?? null;
    const tipo = consulta.tipo ?? null;
    const q = consulta.q ?? '';
    const filas = await this.tenant.db.$queryRaw<FilaDireccionPublica[]>`
      SELECT id,empresa_id,creado_en,actualizado_en,eliminado_en,creado_por,actualizado_por,
        version,cliente_id,tipo,calle,num_exterior,num_interior,colonia,municipio,estado,cp,referencias
      FROM direccion
      WHERE empresa_id=${empresa_id}::uuid AND cliente_id=${cliente_id}::uuid
        AND eliminado_en IS NULL AND (${cursor}::uuid IS NULL OR id>${cursor}::uuid)
        AND (${tipo}::text IS NULL OR tipo=${tipo}::text)
        AND (${q}::text='' OR strpos(public.f_unaccent(lower(concat_ws(' ',calle,num_exterior,
          num_interior,colonia,municipio,estado,cp,referencias))),public.f_unaccent(lower(${q}::text))) > 0)
      ORDER BY id ASC LIMIT ${consulta.limit + 1}`;
    const datos = filas.slice(0, consulta.limit).map(datosDireccion);
    return direccionesListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }

  private async recuperar(cliente_id: string, id: string) {
    const fila = await this.tenant.db.direccion.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, cliente_id, id, eliminado_en: null },
      select: seleccion,
    });
    if (!fila) throw new NotFoundException();
    return fila;
  }

  async consultar(cliente_id: string, id: string) {
    await this.relaciones.autorizarConsulta(cliente_id);
    return datosDireccion(await this.recuperar(cliente_id, id));
  }

  async crear(cliente_id: string, entrada: DireccionCrearEntrada, auditoria: DatosAuditoria) {
    await this.relaciones.autorizarEscritura(cliente_id);
    const datos = direccionCrearEntradaSchema.parse(entrada);
    const fila = await this.tenant.db.direccion.create({
      data: {
        ...datos,
        num_exterior: datos.num_exterior ?? null,
        num_interior: datos.num_interior ?? null,
        colonia: datos.colonia ?? null,
        municipio: datos.municipio ?? null,
        estado: datos.estado ?? null,
        cp: datos.cp ?? null,
        referencias: datos.referencias ?? null,
        id: crearId(),
        cliente_id,
        empresa_id: this.tenant.sesion.empresa_id,
        creado_por: this.tenant.sesion.membresia_id,
        actualizado_por: this.tenant.sesion.membresia_id,
      },
      select: seleccion,
    });
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'direccion', entidad_id: fila.id },
      auditoria,
    );
    return datosDireccion(fila);
  }

  private async paraEscribir(cliente_id: string, id: string, version: number) {
    await this.relaciones.autorizarEscritura(cliente_id);
    // El mismo padre coordina estas mutaciones con su baja, reasignación y otros hijos.
    const fila = await this.recuperar(cliente_id, id);
    if (fila.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La dirección cambió. Actualiza sus datos antes de guardar.',
      );
    return fila;
  }

  async actualizar(cliente_id: string, id: string, entrada: DireccionActualizarEntrada) {
    const { version, ...datos } = direccionActualizarEntradaSchema.parse(entrada);
    const fila = await this.paraEscribir(cliente_id, id, version);
    const cambios: Prisma.DireccionUncheckedUpdateInput = {
      actualizado_por: this.tenant.sesion.membresia_id,
    };
    for (const [campo, valor] of Object.entries(datos))
      if (valor !== undefined) Object.assign(cambios, { [campo]: valor });
    return datosDireccion(
      await this.tenant.db.direccion.update({
        where: {
          empresa_id_id: { empresa_id: fila.empresa_id, id },
          cliente_id,
          version: fila.version,
        },
        data: cambios,
        select: seleccion,
      }),
    );
  }

  async eliminar(cliente_id: string, id: string, version: number) {
    const fila = await this.paraEscribir(cliente_id, id, version);
    return datosDireccion(
      await this.tenant.db.direccion.update({
        where: {
          empresa_id_id: { empresa_id: fila.empresa_id, id },
          cliente_id,
          version: fila.version,
        },
        data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
        select: seleccion,
      }),
    );
  }
}
