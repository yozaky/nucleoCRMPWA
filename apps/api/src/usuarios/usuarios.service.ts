import { Injectable, NotFoundException } from '@nestjs/common';
import { usuarioMembresiaRespuestaSchema, usuariosListaRespuestaSchema } from 'shared';
import type { UsuarioMembresiaActualizarEntrada, UsuariosConsulta } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';

const seleccion = {
  id: true,
  usuario_id: true,
  rol_id: true,
  estado: true,
  alcance_datos: true,
  puede_cobrar: true,
  version: true,
  desde: true,
  hasta: true,
} satisfies Prisma.MembresiaSelect;
type Fila = Prisma.MembresiaGetPayload<{ select: typeof seleccion }>;

@Injectable()
export class UsuariosService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly limites: LimitesService,
    private readonly derechos: DerechosService,
  ) {}

  private async proyectar(filas: Fila[]) {
    const db = this.tenant.db;
    // Consultas secuenciales sobre identidades obtenidas de membresías visibles por RLS.
    const usuarios = await db.usuario.findMany({
      where: { id: { in: filas.map((fila) => fila.usuario_id) } },
      select: { id: true, nombre: true, correo: true },
    });
    const roles = await db.rol.findMany({
      where: { id: { in: filas.map((fila) => fila.rol_id) } },
      select: { id: true, clave: true },
    });
    return filas.map((fila) => {
      const usuario = usuarios.find((valor) => valor.id === fila.usuario_id);
      const rol = roles.find((valor) => valor.id === fila.rol_id);
      if (!usuario || !rol)
        throw new Error('La membresía no tiene una identidad o un rol visible.');
      return usuarioMembresiaRespuestaSchema.parse({
        id: fila.id,
        usuario,
        rol: rol.clave,
        estado: fila.estado,
        alcance_datos: fila.alcance_datos,
        puede_cobrar: fila.puede_cobrar,
        version: fila.version,
        desde: fila.desde.toISOString(),
        hasta: fila.hasta?.toISOString() ?? null,
      });
    });
  }

  async listar(consulta: UsuariosConsulta) {
    const filas = await this.tenant.db.membresia.findMany({
      where: {
        empresa_id: this.tenant.sesion.empresa_id,
        eliminado_en: null,
        ...(consulta.cursor ? { id: { gt: consulta.cursor } } : {}),
        ...(consulta.estado ? { estado: consulta.estado } : {}),
        ...(consulta.q
          ? {
              usuario: {
                is: {
                  OR: [
                    { nombre: { contains: consulta.q, mode: 'insensitive' } },
                    { correo: { contains: consulta.q, mode: 'insensitive' } },
                  ],
                },
              },
            }
          : {}),
      },
      select: seleccion,
      orderBy: { id: 'asc' },
      take: consulta.limit + 1,
    });
    const pagina = filas.slice(0, consulta.limit);
    return usuariosListaRespuestaSchema.parse({
      datos: await this.proyectar(pagina),
      siguiente_cursor: filas.length > consulta.limit ? (pagina.at(-1)?.id ?? null) : null,
    });
  }

  async actualizar(id: string, entrada: UsuarioMembresiaActualizarEntrada) {
    const db = this.tenant.db;
    const empresa_id = this.tenant.sesion.empresa_id;
    const candidata = await db.membresia.findFirst({
      where: { empresa_id, id, eliminado_en: null },
      select: { usuario_id: true },
    });
    if (!candidata) throw new NotFoundException();
    // El orden usuario/empresa coincide con login, refresh y recuperación; evita sesiones que escapen a la suspensión.
    await db.$queryRaw`SELECT id FROM usuario WHERE id=${candidata.usuario_id}::uuid FOR UPDATE`;
    await this.limites.bloquearEmpresa();
    const actual = await db.membresia.findFirst({
      where: { empresa_id, id, usuario_id: candidata.usuario_id, eliminado_en: null },
      select: seleccion,
    });
    if (!actual) throw new NotFoundException();
    if (actual.version !== entrada.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La membresía cambió. Actualiza la lista antes de guardar.',
      );
    const anterior = await db.rol.findUnique({
      where: { id: actual.rol_id },
      select: { clave: true },
    });
    if (!anterior) throw new NotFoundException();
    const rol = entrada.rol ?? anterior.clave;
    const estado = entrada.estado ?? actual.estado;
    const ahora = new Date();
    const vigente =
      actual.estado === 'activa' &&
      actual.desde <= ahora &&
      (!actual.hasta || actual.hasta > ahora);
    const reactivar = entrada.estado === 'activa' && !vigente;
    if (
      rol !== 'vendedor' &&
      (entrada.alcance_datos === 'propios' || entrada.puede_cobrar === true)
    )
      throw new ProblemException(
        400,
        'VALIDACION',
        'El alcance propio y el cobro opcional solo se configuran para vendedores.',
      );
    if (rol === 'contador' && estado === 'activa' && (anterior.clave !== 'contador' || reactivar)) {
      if (!(await this.derechos.vigentes()).capacidades.includes('contador'))
        throw new ProblemException(
          403,
          'CAPACIDAD_NO_DISPONIBLE',
          'La suscripción del negocio no permite activar el rol Contador.',
        );
    }
    if (anterior.clave === 'dueno' && (rol !== 'dueno' || estado !== 'activa')) {
      const otros = await db.membresia.count({
        where: {
          empresa_id,
          id: { not: id },
          eliminado_en: null,
          estado: 'activa',
          desde: { lte: ahora },
          OR: [{ hasta: null }, { hasta: { gt: ahora } }],
          rol: { is: { clave: 'dueno' } },
          usuario: { is: { estado: 'activo', correo_verificado_en: { not: null } } },
        },
      });
      if (!otros)
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'El negocio debe conservar al menos un dueño activo.',
        );
    }
    const nuevoRol =
      rol === anterior.clave
        ? { id: actual.rol_id }
        : await db.rol.findFirstOrThrow({
            where: { empresa_id: null, clave: rol },
            select: { id: true },
          });
    const guardar = async () => {
      const cambio = await db.membresia.updateMany({
        where: { empresa_id, id, version: entrada.version },
        data: {
          rol_id: nuevoRol.id,
          estado,
          actualizado_por: this.tenant.sesion.membresia_id,
          alcance_datos:
            rol === 'vendedor'
              ? (entrada.alcance_datos ??
                (anterior.clave === 'vendedor' ? actual.alcance_datos : 'propios'))
              : 'todos',
          puede_cobrar:
            rol === 'vendedor'
              ? (entrada.puede_cobrar ?? (anterior.clave === 'vendedor' && actual.puede_cobrar))
              : false,
          ...(reactivar ? { desde: ahora, hasta: null } : {}),
          ...(estado === 'baja' ? { hasta: actual.desde > ahora ? actual.desde : ahora } : {}),
        },
      });
      if (!cambio.count)
        throw new ProblemException(
          409,
          'VERSION_CONFLICT',
          'La membresía cambió. Actualiza la lista antes de guardar.',
        );
      if (estado !== 'activa')
        await db.sesion.updateMany({
          where: { empresa_id, usuario_id: actual.usuario_id, revocada_en: null },
          data: { revocada_en: ahora },
        });
      const fila = await db.membresia.findFirstOrThrow({
        where: { empresa_id, id },
        select: seleccion,
      });
      const respuesta = (await this.proyectar([fila]))[0];
      if (!respuesta) throw new Error('No se recuperó la membresía actualizada.');
      return respuesta;
    };
    return reactivar ? this.limites.ejecutar('usuarios', 1n, guardar) : guardar();
  }
}
