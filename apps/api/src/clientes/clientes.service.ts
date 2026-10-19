import { Injectable, NotFoundException } from '@nestjs/common';
import {
  clienteActualizarEntradaSchema,
  clienteConsultaSchema,
  clientesListaRespuestaSchema,
  crearId,
  type ClientesConsulta,
  type ClienteCrearEntrada,
  type ClienteActualizarEntrada,
} from 'shared';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { Prisma, type Cliente } from '../generated/prisma/client.js';
import { ClienteReglasService, type CamposClienteEdicion } from './cliente-reglas.service.js';
import { datosClienteSync, type FilaClientePublica } from './cliente-respuesta.js';

type FilaCaja = Pick<Cliente, 'id' | 'nombre' | 'telefono' | 'saldo_cache'>;
const columnasPublicas = Prisma.sql`id,empresa_id,creado_en,actualizado_en,eliminado_en,
  creado_por,actualizado_por,version,tipo,nombre,razon_social,rfc,regimen_fiscal,cp_fiscal,
  uso_cfdi_defecto,correo,telefono,whatsapp,origen,ciclo,responsable_id,limite_credito,
  dias_credito,saldo_cache,acepta_contacto,aviso_entregado_en,bloqueado_en,anonimizado_en`;

@Injectable()
export class ClientesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly reglas: ClienteReglasService,
    private readonly bitacora: BitacoraService,
  ) {}

  private async leer(consulta: ClientesConsulta, id: string | null = null) {
    const perfil = await this.autorizacion.perfil();
    const permiso = perfil.permisos.find((p) => p.clave === 'clientes.ver');
    if (!permiso) throw new ProblemException(403, 'SIN_PERMISO', 'No puedes consultar clientes.');
    const propios = permiso.alcance === 'propios';
    const caja = this.tenant.sesion.rol === 'caja_almacen';
    if (caja && (consulta.responsable_id !== undefined || consulta.ciclo !== undefined))
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Tu rol permite buscar por nombre y teléfono.',
      );
    const seleccion = caja ? Prisma.sql`id,nombre,telefono,saldo_cache` : columnasPublicas;
    // Buscar o filtrar un campo privado también revelaría información aunque no se devolviera.
    const texto = caja
      ? Prisma.sql`concat_ws(' ',nombre,telefono)`
      : Prisma.sql`concat_ws(' ',nombre,razon_social,correo,telefono,whatsapp,rfc)`;
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const cursor = consulta.cursor ?? null;
    const responsable = consulta.responsable_id ?? null;
    const ciclo = consulta.ciclo ?? null;
    const q = consulta.q ?? '';
    const filas = await this.tenant.db.$queryRaw<Array<FilaClientePublica | FilaCaja>>`
      SELECT ${seleccion} FROM cliente
      WHERE empresa_id=${empresa_id}::uuid AND eliminado_en IS NULL
        AND bloqueado_en IS NULL AND anonimizado_en IS NULL
        AND (${id}::uuid IS NULL OR id=${id}::uuid)
        AND (${propios}::boolean=false OR responsable_id=${membresia_id}::uuid)
        AND (${responsable}::uuid IS NULL OR responsable_id=${responsable}::uuid)
        AND (${ciclo}::text IS NULL OR ciclo=${ciclo}::text)
        AND (${cursor}::uuid IS NULL OR id>${cursor}::uuid)
        AND (${q}::text='' OR
          strpos(public.f_unaccent(lower(${texto})), public.f_unaccent(lower(${q}::text))) > 0 OR
          public.similarity(public.f_unaccent(lower(nombre)),public.f_unaccent(lower(${q}::text))) >= 0.3)
      ORDER BY id ASC LIMIT ${consulta.limit + 1}`;
    return filas.map((fila) =>
      'empresa_id' in fila
        ? datosClienteSync(fila)
        : clienteConsultaSchema.parse({
            id: fila.id,
            nombre: fila.nombre,
            telefono: fila.telefono,
            saldo_cache: fila.saldo_cache.toFixed(2),
          }),
    );
  }

  async listar(consulta: ClientesConsulta) {
    const filas = await this.leer(consulta);
    const datos = filas.slice(0, consulta.limit);
    return clientesListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }

  async consultar(id: string) {
    const [fila] = await this.leer({ limit: 1 }, id);
    if (!fila) throw new NotFoundException();
    return fila;
  }

  async crear(entrada: ClienteCrearEntrada, auditoria: DatosAuditoria) {
    const alcance = await this.reglas.autorizarEscritura();
    const fila = await this.reglas.crear(crearId(), entrada, alcance);
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'cliente', entidad_id: fila.id },
      auditoria,
    );
    return datosClienteSync(fila);
  }

  private async paraEscribir(id: string, version: number) {
    const alcance = await this.reglas.autorizarEscritura();
    const fila = await this.reglas.recuperar(id, alcance);
    if (!fila || fila.eliminado_en || fila.bloqueado_en || fila.anonimizado_en)
      throw new NotFoundException();
    if (fila.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El cliente cambió. Actualiza sus datos antes de guardar.',
      );
    return { fila, alcance };
  }

  async actualizar(id: string, entrada: ClienteActualizarEntrada) {
    const { version, ...datos } = clienteActualizarEntradaSchema.parse(entrada);
    const { fila, alcance } = await this.paraEscribir(id, version);
    const cambios: CamposClienteEdicion = {};
    for (const [campo, valor] of Object.entries(datos))
      if (valor !== undefined) Object.assign(cambios, { [campo]: valor });
    return datosClienteSync(await this.reglas.actualizar(fila, cambios, alcance));
  }

  async eliminar(id: string, version: number) {
    const { fila } = await this.paraEscribir(id, version);
    return datosClienteSync(await this.reglas.retirar(fila));
  }
}
