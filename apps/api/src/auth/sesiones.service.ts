import { Injectable } from '@nestjs/common';
import { ROLES, crearId, loginEntradaSchema } from 'shared';
import type { AuthEmpresasEntrada, AuthEmpresasRespuesta, LoginEntrada } from 'shared';
import { z } from 'zod';
import { fijarSesionUtc, PrismaService } from '../common/prisma.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { IdentidadSesion } from '../common/tenant-context.js';
import type { Prisma, Sesion } from '../generated/prisma/client.js';
import { CupoUsuariosGratisService } from '../planes/cupo-usuarios-gratis.service.js';
import { registrarFalloAuth } from './intentos-auth.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import {
  AccessTokenService,
  crearTokenOpaco,
  DURACION_ACCESS_SEGUNDOS,
  DURACION_REFRESH_MS,
  PasswordService,
  resumirToken,
} from './seguridad.js';

export interface TokensSesion {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: 900;
}
type ResultadoOperacion<T> = { ok: true; valor: T } | { ok: false };

@Injectable()
export class SesionesService {
  private hashFicticio: Promise<string> | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly accesos: AccessTokenService,
    private readonly bitacora: BitacoraService,
    private readonly cupoGratis: CupoUsuariosGratisService,
  ) {}

  async login(entrada: LoginEntrada, auditoria?: DatosAuditoria): Promise<TokensSesion> {
    const datos = loginEntradaSchema.parse(entrada);
    const usuario = await this.prisma.cliente.usuario.findUnique({
      where: { correo: datos.correo },
      select: { id: true, password_hash: true },
    });
    let hashPassword = usuario?.password_hash;
    if (!hashPassword) {
      this.hashFicticio ??= this.passwords.crear(crearTokenOpaco().token);
      hashPassword = await this.hashFicticio;
    }
    const coincide = await this.passwords.comprobar(hashPassword, datos.password);
    if (!usuario) throw this.credencialesInvalidas();
    const resultado = await this.prisma.cliente.$transaction(
      async (db) => {
        await fijarSesionUtc(db);
        await db.$queryRaw`SELECT id FROM usuario WHERE id=${usuario.id}::uuid FOR UPDATE`;
        const actual = await db.usuario.findUnique({
          where: { id: usuario.id },
          select: {
            id: true,
            password_hash: true,
            estado: true,
            bloqueado_hasta: true,
            intentos_fallidos: true,
            correo_verificado_en: true,
          },
        });
        const ahora = new Date();
        if (
          !actual ||
          actual.estado !== 'activo' ||
          actual.password_hash !== usuario.password_hash ||
          (actual.bloqueado_hasta && actual.bloqueado_hasta > ahora)
        ) {
          if (actual) await this.auditarFallo(db, actual.id, ahora, auditoria);
          return null;
        }
        if (!coincide) {
          await registrarFalloAuth(db, actual, ahora);
          await this.auditarFallo(db, actual.id, ahora, auditoria);
          return null;
        }
        if (!actual.correo_verificado_en) {
          await this.auditarFallo(db, actual.id, ahora, auditoria);
          return 'verificar' as const;
        }
        const tokens = await this.emitirSesionParaUsuario(
          db,
          actual.id,
          ahora,
          auditoria,
          datos.membresia_id,
        );
        return tokens ?? (datos.membresia_id ? ('negocio' as const) : null);
      },
      { maxWait: 5000, timeout: 15_000 },
    );
    // El rechazo sucede después del COMMIT para conservar intentos y bloqueo temporal.
    if (resultado === 'verificar')
      throw new ProblemException(403, 'SIN_PERMISO', 'Verifica tu correo antes de iniciar sesión.');
    if (resultado === 'negocio')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'El negocio de la invitación no está disponible para esta cuenta.',
      );
    if (!resultado) throw this.credencialesInvalidas();
    return resultado;
  }

  async emitirSesionParaUsuario(
    db: Prisma.TransactionClient,
    usuarioId: string,
    ahora: Date,
    auditoria?: DatosAuditoria,
    membresiaId?: string,
  ): Promise<TokensSesion | null> {
    // La proyección solo localiza identidades; membresía, rol y empresa se validan con RLS.
    const candidatas = await db.accesoMembresia.findMany({
      where: { usuario_id: usuarioId, ...(membresiaId ? { membresia_id: membresiaId } : {}) },
      orderBy: { membresia_id: 'asc' },
    });
    let identidad: IdentidadSesion | undefined;
    for (const candidata of candidatas) {
      identidad = await this.identidadMembresia(
        db,
        usuarioId,
        candidata.empresa_id,
        ahora,
        candidata.membresia_id,
      );
      if (identidad && (await this.bloquearMembresiaActiva(db, identidad))) break;
      identidad = undefined;
    }
    if (!identidad) return null;
    const refresh = crearTokenOpaco();
    const sesion = await db.sesion.create({
      data: {
        usuario_id: usuarioId,
        empresa_id: identidad.empresa_id,
        refresh_hash: refresh.hash,
        familia_id: crearId(),
        expira_en: new Date(ahora.getTime() + DURACION_REFRESH_MS),
      },
      select: { id: true },
    });
    const access = await this.accesos.crear(identidad, sesion.id);
    await db.usuario.update({
      where: { id: usuarioId },
      data: { intentos_fallidos: 0, bloqueado_hasta: null, ultimo_acceso_en: ahora },
      select: { id: true },
    });
    await this.bitacora.registrarEnTransaccion(
      db,
      identidad,
      {
        accion: 'login',
        entidad_tipo: 'sesion',
        entidad_id: sesion.id,
      },
      auditoria,
    );
    return {
      access_token: access,
      refresh_token: refresh.token,
      token_type: 'Bearer' as const,
      expires_in: DURACION_ACCESS_SEGUNDOS,
    } satisfies TokensSesion;
  }

  private credencialesInvalidas(): ProblemException {
    return new ProblemException(
      401,
      'NO_AUTENTICADO',
      'Revisa tu correo y contraseña. Si hubo varios intentos, espera 15 minutos.',
    );
  }

  async refrescar(token: string): Promise<TokensSesion> {
    return this.rotar(token);
  }

  async cambiarEmpresa(
    token: string,
    membresiaId: string,
    auditoria?: DatosAuditoria,
  ): Promise<TokensSesion> {
    return this.rotar(token, membresiaId, auditoria);
  }

  async empresas(token: string, entrada: AuthEmpresasEntrada): Promise<AuthEmpresasRespuesta> {
    return this.conSesionBloqueada<AuthEmpresasRespuesta>(token, async (db, sesion) => {
      const ahora = new Date();
      const actual = await this.identidadSesionVigente(db, sesion, ahora);
      if (!actual) return { ok: false };
      const candidatas = await db.accesoMembresia.findMany({
        where: {
          usuario_id: sesion.usuario_id,
          ...(entrada.cursor ? { membresia_id: { gt: entrada.cursor } } : {}),
        },
        orderBy: { membresia_id: 'asc' },
        take: entrada.limit + 1,
      });
      const pagina = candidatas.slice(0, entrada.limit);
      const datos: AuthEmpresasRespuesta['datos'] = [];
      for (const candidata of pagina) {
        const identidad = await this.identidadMembresia(
          db,
          sesion.usuario_id,
          candidata.empresa_id,
          ahora,
          candidata.membresia_id,
        );
        if (!identidad) continue;
        const empresa = await db.empresa.findUniqueOrThrow({
          where: { id: identidad.empresa_id },
          select: { id: true, nombre_comercial: true },
        });
        datos.push({
          membresia_id: identidad.membresia_id,
          empresa,
          rol: identidad.rol,
          actual: identidad.membresia_id === actual.membresia_id,
        });
      }
      return {
        ok: true,
        valor: {
          datos,
          // El cursor avanza por candidatos propios, aun si una página no tiene membresías vigentes.
          siguiente_cursor:
            candidatas.length > entrada.limit ? (pagina.at(-1)?.membresia_id ?? null) : null,
        },
      };
    });
  }

  private async rotar(
    token: string,
    membresiaId?: string,
    auditoria?: DatosAuditoria,
  ): Promise<TokensSesion> {
    return this.conSesionBloqueada<TokensSesion>(token, async (db, sesion) => {
      const ahora = new Date();
      let identidad = await this.identidadSesionVigente(db, sesion, ahora);
      if (!identidad) return { ok: false };
      if (membresiaId) {
        const destino = await db.accesoMembresia.findFirst({
          where: { usuario_id: sesion.usuario_id, membresia_id: membresiaId },
          select: { empresa_id: true },
        });
        identidad = destino
          ? await this.identidadMembresia(
              db,
              sesion.usuario_id,
              destino.empresa_id,
              ahora,
              membresiaId,
            )
          : undefined;
        if (!identidad)
          throw new ProblemException(
            404,
            'NO_ENCONTRADO',
            'La membresía elegida no está disponible. Actualiza la lista de negocios.',
          );
      }
      if (!(await this.bloquearMembresiaActiva(db, identidad))) return { ok: false };
      const usada = await db.sesion.updateMany({
        where: { id: sesion.id, usada_en: null, revocada_en: null },
        data: { usada_en: ahora, revocada_en: ahora },
      });
      if (usada.count !== 1) return { ok: false };
      const refresh = crearTokenOpaco();
      const nueva = await db.sesion.create({
        data: {
          usuario_id: sesion.usuario_id,
          empresa_id: identidad.empresa_id,
          dispositivo_id: sesion.dispositivo_id,
          familia_id: sesion.familia_id,
          refresh_hash: refresh.hash,
          expira_en: sesion.expira_en,
        },
        select: { id: true },
      });
      const access = await this.accesos.crear(identidad, nueva.id);
      if (membresiaId)
        await this.bitacora.registrarEnTransaccion(
          db,
          {
            ...identidad,
            dispositivo_id: sesion.dispositivo_id,
          },
          { accion: 'login', entidad_tipo: 'sesion', entidad_id: nueva.id },
          auditoria,
        );
      return {
        ok: true,
        valor: {
          access_token: access,
          refresh_token: refresh.token,
          token_type: 'Bearer',
          expires_in: DURACION_ACCESS_SEGUNDOS,
        },
      };
    });
  }

  private async identidadSesionVigente(
    db: Prisma.TransactionClient,
    sesion: Sesion,
    ahora: Date,
  ): Promise<IdentidadSesion | undefined> {
    if (sesion.usada_en) {
      await this.revocarFamilia(db, sesion, ahora);
      return undefined;
    }
    if (sesion.revocada_en || sesion.expira_en <= ahora) return undefined;
    const usuario = await db.usuario.findUnique({
      where: { id: sesion.usuario_id },
      select: { estado: true, correo_verificado_en: true },
    });
    const identidad = await this.identidadMembresia(
      db,
      sesion.usuario_id,
      sesion.empresa_id,
      ahora,
    );
    if (!usuario || usuario.estado !== 'activo' || !usuario.correo_verificado_en || !identidad) {
      await this.revocarFamilia(db, sesion, ahora);
      return undefined;
    }
    return identidad;
  }

  async cerrar(
    token: string,
    todas: boolean,
    auditoria?: DatosAuditoria,
  ): Promise<{ mensaje: string }> {
    await this.conSesionBloqueada<void>(token, async (db, sesion) => {
      const ahora = new Date();
      if (todas) {
        if (sesion.usada_en) {
          await this.revocarFamilia(db, sesion, ahora);
          return { ok: false };
        }
        if (sesion.revocada_en || sesion.expira_en <= ahora) return { ok: false };
        await db.sesion.updateMany({
          where: { usuario_id: sesion.usuario_id, revocada_en: null },
          data: { revocada_en: ahora },
        });
      } else {
        // Reintentar el cierre de esta familia es idempotente, aun con el token anterior.
        await this.revocarFamilia(db, sesion, ahora);
      }
      // La empresa y la persona proceden del refresh comprobado, incluso al reintentar su cierre.
      await db.$queryRaw`SELECT set_config('app.empresa_id',${sesion.empresa_id},true)`;
      const miembro = await db.membresia.findUnique({
        where: {
          empresa_id_usuario_id: { empresa_id: sesion.empresa_id, usuario_id: sesion.usuario_id },
        },
        select: { id: true },
      });
      if (miembro)
        await this.bitacora.registrarEnTransaccion(
          db,
          {
            empresa_id: sesion.empresa_id,
            usuario_id: sesion.usuario_id,
            membresia_id: miembro.id,
            dispositivo_id: sesion.dispositivo_id,
          },
          {
            accion: 'actualizar',
            entidad_tipo: todas ? 'sesiones' : 'sesion',
            entidad_id: sesion.id,
          },
          auditoria,
        );
      return { ok: true, valor: undefined };
    });
    return {
      mensaje: todas
        ? 'Se cerraron tus sesiones en todos los dispositivos.'
        : 'Se cerró la sesión.',
    };
  }

  private async auditarFallo(
    db: Prisma.TransactionClient,
    usuarioId: string,
    ahora: Date,
    datos?: DatosAuditoria,
  ) {
    const candidatas = await db.accesoMembresia.findMany({
      where: { usuario_id: usuarioId },
      orderBy: { membresia_id: 'asc' },
    });
    for (const candidata of candidatas) {
      const identidad = await this.identidadMembresia(
        db,
        usuarioId,
        candidata.empresa_id,
        ahora,
        candidata.membresia_id,
      );
      if (!identidad) continue;
      await this.bitacora.registrarEnTransaccion(
        db,
        { ...identidad, membresia_id: null },
        { accion: 'login_fallido', entidad_tipo: 'sesion' },
        datos,
      );
      break;
    }
  }

  private async conSesionBloqueada<T>(
    token: string,
    accion: (db: Prisma.TransactionClient, sesion: Sesion) => Promise<ResultadoOperacion<T>>,
  ): Promise<T> {
    const candidata = await this.prisma.cliente.sesion.findUnique({
      where: { refresh_hash: resumirToken(token) },
      select: { id: true, usuario_id: true },
    });
    if (!candidata) throw this.sesionInvalida();
    const resultado = await this.prisma.cliente.$transaction(
      async (db) => {
        await fijarSesionUtc(db);
        // Login, rotación, logout y recuperación deben tomar siempre este mismo bloqueo.
        await db.$queryRaw`SELECT id FROM usuario WHERE id=${candidata.usuario_id}::uuid FOR UPDATE`;
        const sesion = await db.sesion.findUnique({ where: { id: candidata.id } });
        if (!sesion || sesion.usuario_id !== candidata.usuario_id) return { ok: false as const };
        return accion(db, sesion);
      },
      { maxWait: 5000, timeout: 15_000 },
    );
    // La reutilización confirma primero la revocación familiar, incluso si termina en 401.
    if (!resultado.ok) throw this.sesionInvalida();
    return resultado.valor;
  }

  private async revocarFamilia(
    db: Prisma.TransactionClient,
    sesion: Sesion,
    ahora: Date,
  ): Promise<void> {
    await db.sesion.updateMany({
      where: { usuario_id: sesion.usuario_id, familia_id: sesion.familia_id, revocada_en: null },
      data: { revocada_en: ahora },
    });
  }

  private sesionInvalida(): ProblemException {
    return new ProblemException(
      401,
      'NO_AUTENTICADO',
      'La sesión venció o fue cerrada. Inicia sesión de nuevo.',
    );
  }

  private async identidadMembresia(
    db: Prisma.TransactionClient,
    usuarioId: string,
    empresaId: string,
    ahora: Date,
    membresiaId?: string,
  ): Promise<IdentidadSesion | undefined> {
    await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresaId}, true)`;
    const membresia = await db.membresia.findFirst({
      where: {
        ...(membresiaId ? { id: membresiaId } : {}),
        usuario_id: usuarioId,
        empresa_id: empresaId,
        estado: 'activa',
        eliminado_en: null,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
      },
      select: {
        id: true,
        empresa_id: true,
        rol: { select: { clave: true } },
        empresa: { select: { estado: true } },
      },
    });
    if (membresia?.empresa.estado !== 'activa') return undefined;
    if (await this.cupoGratis.excede(db, empresaId, membresia.id, ahora)) return undefined;
    return {
      usuario_id: usuarioId,
      empresa_id: empresaId,
      membresia_id: membresia.id,
      rol: z.enum(ROLES).parse(membresia.rol.clave),
    };
  }

  private async bloquearMembresiaActiva(db: Prisma.TransactionClient, identidad: IdentidadSesion) {
    // La suspensión espera una sesión en emisión para revocarla en la misma transacción.
    const filas = await db.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM membresia
      WHERE empresa_id=${identidad.empresa_id}::uuid AND id=${identidad.membresia_id}::uuid
        AND estado='activa' AND eliminado_en IS NULL
      FOR SHARE
    `;
    return filas.length === 1;
  }
}
