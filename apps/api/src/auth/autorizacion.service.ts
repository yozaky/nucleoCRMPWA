import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { authMeRespuestaSchema } from 'shared';
import type { Permiso } from 'shared';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';

type CampoPropietario = 'responsable_id' | 'vendedor_id' | 'creado_por' | 'asignada_a';
type ClienteConsultable = {
  id: string;
  nombre: string;
  telefono: string | null;
  saldo_cache: string;
};

@Injectable()
export class AutorizacionService {
  constructor(private readonly tenant: TenantContext) {}

  async perfil() {
    const sesion = this.tenant.sesion;
    const db = this.tenant.db;
    const membresia = await db.membresia.findFirst({
      where: {
        id: sesion.membresia_id,
        empresa_id: sesion.empresa_id,
        usuario_id: sesion.usuario_id,
        rol: { is: { clave: sesion.rol } },
      },
      select: { id: true, alcance_datos: true, rol_id: true, puede_cobrar: true },
    });
    if (!membresia) throw new UnauthorizedException();
    const filas = await db.rolPermiso.findMany({
      where: { rol_id: membresia.rol_id },
      select: { permiso_clave: true, alcance: true },
      orderBy: { permiso_clave: 'asc' },
    });
    // El permiso configurable nunca se hereda a otra empresa ni concede cobro a otros roles.
    const base = filas.filter(
      (fila) => sesion.rol !== 'vendedor' || fila.permiso_clave !== 'cobranza.cobrar',
    );
    if (sesion.rol === 'vendedor' && membresia.puede_cobrar) {
      base.push({ permiso_clave: 'cobranza.cobrar', alcance: 'propios' });
    }
    return {
      membresia: authMeRespuestaSchema.shape.membresia.parse({
        id: membresia.id,
        rol: sesion.rol,
        alcance_datos: membresia.alcance_datos,
      }),
      permisos: authMeRespuestaSchema.shape.permisos.parse(
        base
          .map((fila) => ({
            clave: fila.permiso_clave,
            // La configuración del vendedor solo amplía clientes; CRM y ventas conservan el alcance de su rol.
            alcance:
              sesion.rol === 'vendedor' &&
              ['clientes.ver', 'clientes.editar'].includes(fila.permiso_clave)
                ? membresia.alcance_datos
                : fila.alcance,
          }))
          .sort((a, b) => a.clave.localeCompare(b.clave)),
      ),
    };
  }

  async exigir(...requeridos: Permiso[]): Promise<void> {
    const perfil = await this.perfil();
    if (requeridos.some((clave) => !perfil.permisos.some((permiso) => permiso.clave === clave))) {
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'No tienes permiso para realizar esta operación.',
      );
    }
  }

  async alcance(permiso: Permiso) {
    const perfil = await this.perfil();
    const concedido = perfil.permisos.find((fila) => fila.clave === permiso);
    if (!concedido)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'No tienes permiso para realizar esta operación.',
      );
    return concedido.alcance;
  }

  /** Combinar con AND y filtros del servidor; no sobrescribir con datos enviados por el cliente. */
  async filtroPropiedad(
    permiso: Permiso,
    campo: CampoPropietario,
  ): Promise<Partial<Record<CampoPropietario, string>>> {
    return (await this.alcance(permiso)) === 'propios'
      ? { [campo]: this.tenant.sesion.membresia_id }
      : {};
  }

  /** El propietario debe provenir del registro ya recuperado con RLS, nunca de la petición. */
  async verificarPropiedad(permiso: Permiso, propietario: string | null): Promise<void> {
    if (
      (await this.alcance(permiso)) === 'propios' &&
      propietario !== this.tenant.sesion.membresia_id
    )
      throw new NotFoundException();
  }

  proyectarCliente<T extends ClienteConsultable>(cliente: T): T | ClienteConsultable {
    if (this.tenant.sesion.rol !== 'caja_almacen') return cliente;
    return {
      id: cliente.id,
      nombre: cliente.nombre,
      telefono: cliente.telefono,
      saldo_cache: cliente.saldo_cache,
    };
  }
}
