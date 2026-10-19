import { Injectable, NotFoundException } from '@nestjs/common';
import {
  contactoActualizarEntradaSchema,
  contactoCrearEntradaSchema,
  contactosListaRespuestaSchema,
  crearId,
  type ContactoActualizarEntrada,
  type ContactoCrearEntrada,
  type ContactosConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { Prisma } from '../generated/prisma/client.js';
import { ClienteRelacionesService } from './cliente-relaciones.service.js';
import { datosContacto, type FilaContactoPublica } from './contacto-respuesta.js';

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
  nombre: true,
  puesto: true,
  correo: true,
  telefono: true,
  whatsapp: true,
  es_principal: true,
} satisfies Prisma.ContactoSelect;

@Injectable()
export class ContactosService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly relaciones: ClienteRelacionesService,
    private readonly bitacora: BitacoraService,
  ) {}

  async listar(cliente_id: string, consulta: ContactosConsulta) {
    await this.relaciones.autorizarConsulta(cliente_id);
    const { empresa_id } = this.tenant.sesion;
    const cursor = consulta.cursor ?? null;
    const q = consulta.q ?? '';
    const filas = await this.tenant.db.$queryRaw<FilaContactoPublica[]>`
      SELECT id,empresa_id,creado_en,actualizado_en,eliminado_en,creado_por,actualizado_por,
        version,cliente_id,nombre,puesto,correo,telefono,whatsapp,es_principal FROM contacto
      WHERE empresa_id=${empresa_id}::uuid AND cliente_id=${cliente_id}::uuid
        AND eliminado_en IS NULL AND (${cursor}::uuid IS NULL OR id>${cursor}::uuid)
        AND (${q}::text='' OR strpos(public.f_unaccent(lower(concat_ws(' ',nombre,puesto,correo,telefono,whatsapp))),
          public.f_unaccent(lower(${q}::text))) > 0)
      ORDER BY id ASC LIMIT ${consulta.limit + 1}`;
    const datos = filas.slice(0, consulta.limit).map(datosContacto);
    return contactosListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }

  private async recuperar(cliente_id: string, id: string) {
    const fila = await this.tenant.db.contacto.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, cliente_id, id, eliminado_en: null },
      select: seleccion,
    });
    if (!fila) throw new NotFoundException();
    return fila;
  }

  async consultar(cliente_id: string, id: string) {
    await this.relaciones.autorizarConsulta(cliente_id);
    return datosContacto(await this.recuperar(cliente_id, id));
  }

  async crear(cliente_id: string, entrada: ContactoCrearEntrada, auditoria: DatosAuditoria) {
    await this.relaciones.autorizarEscritura(cliente_id);
    const datos = contactoCrearEntradaSchema.parse(entrada);
    const fila = await this.tenant.db.contacto.create({
      data: {
        ...datos,
        puesto: datos.puesto ?? null,
        correo: datos.correo ?? null,
        telefono: datos.telefono ?? null,
        whatsapp: datos.whatsapp ?? null,
        id: crearId(),
        cliente_id,
        empresa_id: this.tenant.sesion.empresa_id,
        creado_por: this.tenant.sesion.membresia_id,
        actualizado_por: this.tenant.sesion.membresia_id,
      },
      select: seleccion,
    });
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'contacto', entidad_id: fila.id },
      auditoria,
    );
    return datosContacto(fila);
  }

  private async paraEscribir(cliente_id: string, id: string, version: number) {
    await this.relaciones.autorizarEscritura(cliente_id);
    // El bloqueo del padre serializa sus mutaciones y las de sus relaciones.
    const fila = await this.recuperar(cliente_id, id);
    if (fila.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El contacto cambió. Actualiza sus datos antes de guardar.',
      );
    return fila;
  }

  async actualizar(cliente_id: string, id: string, entrada: ContactoActualizarEntrada) {
    const { version, ...datos } = contactoActualizarEntradaSchema.parse(entrada);
    const fila = await this.paraEscribir(cliente_id, id, version);
    const cambios: Prisma.ContactoUncheckedUpdateInput = {
      actualizado_por: this.tenant.sesion.membresia_id,
    };
    for (const [campo, valor] of Object.entries(datos))
      if (valor !== undefined) Object.assign(cambios, { [campo]: valor });
    return datosContacto(
      await this.tenant.db.contacto.update({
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
    return datosContacto(
      await this.tenant.db.contacto.update({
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
