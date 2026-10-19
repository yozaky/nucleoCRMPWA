import { Injectable } from '@nestjs/common';
import { jsonObjetoSchema } from 'shared';
import { Prisma, type ClienteEtiqueta } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { datosContacto, type FilaContactoPublica } from '../clientes/contacto-respuesta.js';
import { datosDireccion, type FilaDireccionPublica } from '../clientes/direccion-respuesta.js';
import { datosEtiqueta, type FilaEtiquetaPublica } from '../clientes/etiqueta-respuesta.js';
import { datosClienteEtiqueta } from '../clientes/cliente-etiqueta-respuesta.js';
import type { ConsultaLector, ContextoLectura, FilaSync } from './lectores-sync.js';

const comunes = Prisma.sql`h.id,h.empresa_id,h.creado_en,h.actualizado_en,h.eliminado_en,
  h.creado_por,h.actualizado_por,h.version`;
const tablas = {
  contacto: Prisma.sql`contacto`,
  direccion: Prisma.sql`direccion`,
  cliente_etiqueta: Prisma.sql`cliente_etiqueta`,
};
type Tabla = keyof typeof tablas;
interface Vigencia {
  id: string;
  version: number;
  marca: string;
  retirada: boolean;
}

@Injectable()
export class ClienteRelacionesSyncService {
  constructor(private readonly tenant: TenantContext) {}

  private async pagina<T extends Vigencia>(
    tabla: Tabla,
    columnas: Prisma.Sql,
    consulta: ConsultaLector,
    contexto: ContextoLectura,
  ): Promise<T[]> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const propios =
      contexto.perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios';
    const asociacion = tabla === 'cliente_etiqueta';
    const marca = asociacion
      ? Prisma.sql`GREATEST(h.actualizado_en,c.actualizado_en,e.actualizado_en)`
      : Prisma.sql`GREATEST(h.actualizado_en,c.actualizado_en)`;
    const retirada = Prisma.sql`(h.eliminado_en IS NOT NULL OR c.eliminado_en IS NOT NULL
      OR c.bloqueado_en IS NOT NULL OR c.anonimizado_en IS NOT NULL
      ${asociacion ? Prisma.sql`OR e.eliminado_en IS NOT NULL` : Prisma.empty})`;
    // La descarga inicial no deja hijos de clientes recortados por el cupo de bootstrap.
    // Las fechas y el desempate se comparan en PostgreSQL, sin truncar microsegundos.
    return this.tenant.db.$queryRaw<T[]>`
      WITH padres AS (
        SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid AND eliminado_en IS NULL
          AND actualizado_en<=${consulta.hasta}::timestamptz
          AND (NOT ${propios}::boolean OR responsable_id=${membresia_id}::uuid)
        ORDER BY actualizado_en,id LIMIT ${contexto.suscripcion.limites.clientes.maximo}::int
      ), filas AS (
        SELECT ${comunes},${columnas},${marca} orden,${retirada} retirada
        FROM ${tablas[tabla]} h JOIN cliente c ON c.empresa_id=h.empresa_id AND c.id=h.cliente_id
        ${asociacion ? Prisma.sql`JOIN etiqueta e ON e.empresa_id=h.empresa_id AND e.id=h.etiqueta_id` : Prisma.empty}
        WHERE h.empresa_id=${empresa_id}::uuid
          AND (NOT ${propios}::boolean OR c.responsable_id=${membresia_id}::uuid)
          AND (NOT ${consulta.bootstrap}::boolean OR
            (NOT ${retirada} AND c.id IN (SELECT id FROM padres)))
      )
      SELECT *,to_char(orden AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca FROM filas
      WHERE orden<=${consulta.hasta}::timestamptz
        AND (${consulta.desde}::timestamptz IS NULL OR orden>=${consulta.desde}::timestamptz)
        AND (${consulta.marca}::timestamptz IS NULL OR (orden,id)>(${consulta.marca}::timestamptz,${consulta.id}::uuid))
      ORDER BY orden,id LIMIT ${consulta.limit}`;
  }

  private cambios<T extends Vigencia>(
    entidad: Tabla | 'etiqueta',
    filas: T[],
    representar: (fila: T) => unknown,
  ): FilaSync[] {
    return filas.map((fila) => ({
      marca: fila.marca,
      cambio: {
        entidad,
        id: fila.id,
        version: fila.version,
        marca: fila.marca,
        ...(fila.retirada
          ? { accion: 'delete' as const, datos: null }
          : { accion: 'upsert' as const, datos: jsonObjetoSchema.parse(representar(fila)) }),
      },
    }));
  }

  async contactos(consulta: ConsultaLector, contexto: ContextoLectura) {
    const filas = await this.pagina<FilaContactoPublica & Vigencia>(
      'contacto',
      Prisma.sql`h.cliente_id,h.nombre,h.puesto,h.correo,h.telefono,h.whatsapp,h.es_principal`,
      consulta,
      contexto,
    );
    return this.cambios('contacto', filas, datosContacto);
  }
  async direcciones(consulta: ConsultaLector, contexto: ContextoLectura) {
    const filas = await this.pagina<FilaDireccionPublica & Vigencia>(
      'direccion',
      Prisma.sql`h.cliente_id,h.tipo,h.calle,h.num_exterior,h.num_interior,h.colonia,
        h.municipio,h.estado,h.cp,h.referencias`,
      consulta,
      contexto,
    );
    return this.cambios('direccion', filas, datosDireccion);
  }
  async asociaciones(consulta: ConsultaLector, contexto: ContextoLectura) {
    const filas = await this.pagina<ClienteEtiqueta & Vigencia>(
      'cliente_etiqueta',
      Prisma.sql`h.cliente_id,h.etiqueta_id`,
      consulta,
      contexto,
    );
    return this.cambios('cliente_etiqueta', filas, datosClienteEtiqueta);
  }
  async etiquetas(consulta: ConsultaLector) {
    const filas = await this.tenant.db.$queryRaw<Array<FilaEtiquetaPublica & Vigencia>>`
      SELECT ${comunes},h.nombre,h.color,(h.eliminado_en IS NOT NULL) retirada,
        to_char(h.actualizado_en AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca
      FROM etiqueta h WHERE h.empresa_id=${this.tenant.sesion.empresa_id}::uuid
        AND h.actualizado_en<=${consulta.hasta}::timestamptz
        AND (${consulta.desde}::timestamptz IS NULL OR h.actualizado_en>=${consulta.desde}::timestamptz)
        AND (${consulta.marca}::timestamptz IS NULL OR (h.actualizado_en,h.id)>(${consulta.marca}::timestamptz,${consulta.id}::uuid))
        AND (NOT ${consulta.bootstrap}::boolean OR h.eliminado_en IS NULL)
      ORDER BY h.actualizado_en,h.id LIMIT ${consulta.limit}`;
    return this.cambios('etiqueta', filas, datosEtiqueta);
  }
}
