import { Injectable, NotFoundException } from '@nestjs/common';
import {
  almacenSchema,
  almacenesListaRespuestaSchema,
  type CatalogoConsulta,
  type AlmacenCrearEntrada,
  type AlmacenActualizarEntrada,
} from 'shared';
import type { Almacen as FilaAlmacen } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { CatalogosService } from './catalogos.service.js';

function representar(fila: FilaAlmacen) {
  return almacenSchema.parse({
    ...fila,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
  });
}
function estadoInvalido(detalle: string): never {
  throw new ProblemException(409, 'ESTADO_INVALIDO', detalle);
}

@Injectable()
export class AlmacenesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly catalogos: CatalogosService,
    private readonly bitacora: BitacoraService,
  ) {}

  async listar(consulta: CatalogoConsulta) {
    await this.catalogos.comprobarCapacidad();
    const empresa = this.tenant.sesion.empresa_id;
    const cursor = consulta.cursor ?? null;
    const q = consulta.q ?? '';
    const filas = await this.tenant.db.$queryRaw<FilaAlmacen[]>`SELECT * FROM almacen
      WHERE empresa_id=${empresa}::uuid AND eliminado_en IS NULL
      AND (${cursor}::uuid IS NULL OR id>${cursor}::uuid)
      AND (${q}::text='' OR strpos(public.f_unaccent(lower(nombre)),public.f_unaccent(lower(${q}::text)))>0
        OR public.similarity(public.f_unaccent(lower(nombre)),public.f_unaccent(lower(${q}::text)))>=0.3)
      ORDER BY id LIMIT ${consulta.limit + 1}`;
    const datos = filas.slice(0, consulta.limit).map(representar);
    return almacenesListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }

  private async buscar(id: string) {
    const fila = await this.tenant.db.almacen.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, eliminado_en: null },
    });
    if (!fila) throw new NotFoundException();
    return fila;
  }
  async consultar(id: string) {
    await this.catalogos.comprobarCapacidad();
    return representar(await this.buscar(id));
  }

  private async bloquear() {
    await this.catalogos.comprobarCapacidad();
    // Comparte el bloqueo del libro antes de tomar filas: cubre también reversas concurrentes.
    const bloqueo = `nucleo:inventario:${this.tenant.sesion.empresa_id}`;
    await this.tenant.db
      .$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${bloqueo}::text,0))::text`;
  }
  private async paraEscribir(id: string, version: number) {
    await this.bloquear();
    const empresa = this.tenant.sesion.empresa_id;
    await this.tenant.db
      .$queryRaw`SELECT id FROM almacen WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid AND eliminado_en IS NULL FOR UPDATE`;
    const fila = await this.buscar(id);
    this.comprobarVersion(fila.version, version);
    return fila;
  }
  private comprobarVersion(actual: number, conocida: number) {
    if (actual !== conocida)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El almacén cambió. Actualiza la lista antes de guardar.',
      );
  }
  private async comprobarSinExistencias(id: string) {
    const filas = await this.tenant.db.existencia.count({
      where: { empresa_id: this.tenant.sesion.empresa_id, almacen_id: id, cantidad: { not: '0' } },
    });
    if (filas)
      estadoInvalido(
        'El almacén tiene existencias. Déjalo en cero antes de desactivarlo o retirarlo.',
      );
  }
  private async cambiarPrincipal(id: string | null, auditoria: DatosAuditoria) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const anteriores = await this.tenant.db.almacen.findMany({
      where: {
        empresa_id,
        es_principal: true,
        eliminado_en: null,
        ...(id ? { id: { not: id } } : {}),
      },
      select: { id: true },
    });
    for (const anterior of anteriores) {
      await this.tenant.db.almacen.update({
        where: { id: anterior.id },
        data: { es_principal: false, actualizado_por: membresia_id },
      });
      await this.bitacora.registrar(
        { accion: 'actualizar', entidad_tipo: 'almacen', entidad_id: anterior.id },
        auditoria,
      );
    }
  }
  async crear(entrada: AlmacenCrearEntrada, auditoria: DatosAuditoria) {
    await this.bloquear();
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const principal = await this.tenant.db.almacen.count({
      where: { empresa_id, es_principal: true, activo: true, eliminado_en: null },
    });
    const es_principal = entrada.es_principal ?? principal === 0;
    const activo = entrada.activo ?? true;
    if (!principal && !es_principal)
      estadoInvalido('El negocio debe conservar un almacén principal activo.');
    if (es_principal && !activo) estadoInvalido('El almacén principal debe estar activo.');
    if (es_principal) await this.cambiarPrincipal(null, auditoria);
    const fila = await this.tenant.db.almacen.create({
      data: {
        empresa_id,
        nombre: entrada.nombre,
        es_principal,
        activo,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'almacen', entidad_id: fila.id },
      auditoria,
    );
    return representar(fila);
  }
  async actualizar(id: string, entrada: AlmacenActualizarEntrada, auditoria: DatosAuditoria) {
    const actual = await this.paraEscribir(id, entrada.version);
    const activo = entrada.activo ?? actual.activo;
    const principal = entrada.es_principal ?? actual.es_principal;
    if (actual.es_principal && (!principal || !activo))
      estadoInvalido('Elige otro almacén principal antes de desactivar o quitar esta selección.');
    if (principal && !activo) estadoInvalido('El almacén principal debe estar activo.');
    if (!activo && actual.activo) await this.comprobarSinExistencias(id);
    if (principal) await this.cambiarPrincipal(id, auditoria);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const { version } = entrada;
    const cambio = await this.tenant.db.almacen.updateMany({
      where: { empresa_id, id, version, eliminado_en: null },
      data: {
        nombre: entrada.nombre ?? actual.nombre,
        activo,
        es_principal: principal,
        actualizado_por: membresia_id,
      },
    });
    this.comprobarVersion(cambio.count, 1);
    return representar(await this.buscar(id));
  }
  async eliminar(id: string, version: number) {
    const actual = await this.paraEscribir(id, version);
    if (actual.es_principal)
      estadoInvalido('Elige otro almacén principal antes de retirar este almacén.');
    await this.comprobarSinExistencias(id);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const cambio = await this.tenant.db.almacen.updateMany({
      where: { empresa_id, id, version, eliminado_en: null },
      data: { eliminado_en: new Date(), activo: false, actualizado_por: membresia_id },
    });
    this.comprobarVersion(cambio.count, 1);
    return representar(await this.tenant.db.almacen.findUniqueOrThrow({ where: { id } }));
  }
}
