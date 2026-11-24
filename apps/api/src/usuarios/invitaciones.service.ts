import { Injectable } from '@nestjs/common';
import { crearId } from 'shared';
import type { InvitacionAceptarEntrada, InvitacionCrearEntrada } from 'shared';
import { registrarFalloAuth } from '../auth/intentos-auth.js';
import { Mailer } from '../auth/mailer.js';
import { RegistroService } from '../auth/registro.service.js';
import { PasswordService, crearTokenOpaco, resumirToken } from '../auth/seguridad.js';
import { ConfigService } from '@nestjs/config';
import type { EntornoApi } from '../config/entorno.js';
import { fijarSesionUtc, PrismaService } from '../common/prisma.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';

const MENSAJE_INVITACION =
  'Si el correo puede recibirla, se enviará una invitación para entrar al negocio.';
const MENSAJE_ACEPTADA = 'Invitación aceptada. Inicia sesión con el correo que la recibió.';
const DURACION_INVITACION_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class InvitacionesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly prisma: PrismaService,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
    private readonly mailer: Mailer,
    private readonly passwords: PasswordService,
    private readonly registro: RegistroService,
    private readonly entorno: ConfigService<EntornoApi, true>,
    private readonly bitacora: BitacoraService,
  ) {}

  async crear(entrada: InvitacionCrearEntrada) {
    const db = this.tenant.db;
    const sesion = this.tenant.sesion;
    await this.registro.documentosEnTransaccion(db);
    await this.limites.bloquearEmpresa();
    const ahora = new Date();
    const vigente = await db.membresia.findFirst({
      where: {
        empresa_id: sesion.empresa_id,
        eliminado_en: null,
        estado: 'activa',
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
        usuario: { is: { correo: entrada.correo } },
      },
      select: { id: true },
    });
    if (vigente) return { mensaje: MENSAJE_INVITACION };
    if (
      entrada.rol === 'contador' &&
      !(await this.derechos.vigentes()).capacidades.includes('contador')
    )
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'La suscripción del negocio no permite invitar al rol Contador.',
      );
    return this.limites.ejecutar('usuarios', 1n, async () => {
      const empresa = await db.empresa.findUniqueOrThrow({
        where: { id: sesion.empresa_id },
        select: { nombre_comercial: true },
      });
      const rol = await db.rol.findFirstOrThrow({
        where: { empresa_id: null, clave: entrada.rol },
        select: { id: true },
      });
      // Reenviar reemplaza las invitaciones pendientes del mismo destinatario y negocio.
      await db.invitacion.updateMany({
        where: {
          empresa_id: sesion.empresa_id,
          correo: entrada.correo,
          aceptada_en: null,
          eliminado_en: null,
        },
        data: { eliminado_en: ahora, actualizado_por: sesion.membresia_id },
      });
      const opaco = crearTokenOpaco();
      await db.invitacion.create({
        data: {
          empresa_id: sesion.empresa_id,
          correo: entrada.correo,
          rol_id: rol.id,
          token_hash: opaco.hash,
          expira_en: new Date(ahora.getTime() + DURACION_INVITACION_MS),
          invitada_por: sesion.membresia_id,
          creado_por: sesion.membresia_id,
        },
        select: { id: true },
      });
      const enlace = new URL('/acceso/invitacion', this.entorno.get('APP_ORIGIN', { infer: true }));
      enlace.hash = new URLSearchParams({ token: opaco.token }).toString();
      await this.mailer.enviar({
        destinatario: entrada.correo,
        asunto: 'Invitación a Núcleo',
        texto: `Te invitaron a ${empresa.nombre_comercial} en Núcleo. El enlace vence en siete días:\n${enlace.href}\nSi ya tienes cuenta, usa tu contraseña al aceptar. Si no esperabas esta invitación, puedes ignorarla.`,
      });
      return { mensaje: MENSAJE_INVITACION };
    });
  }

  async aceptar(entrada: InvitacionAceptarEntrada, auditoria?: DatosAuditoria) {
    const documentos = await this.registro.documentos();
    if (
      entrada.terminos_version !== documentos.terminos.version ||
      entrada.aviso_privacidad_version !== documentos.aviso_privacidad.version
    )
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'Los documentos de acceso cambiaron. Revísalos antes de aceptar la invitación.',
      );
    const hash = resumirToken(entrada.token);
    const acceso = await this.prisma.cliente.accesoInvitacion.findUnique({
      where: { token_hash: hash },
      select: { empresa_id: true, invitacion_id: true },
    });
    if (!acceso) throw this.noValida();
    const aceptada = await this.prisma.cliente.$transaction(
      async (db) => {
        await fijarSesionUtc(db);
        // La empresa proviene del localizador por hash; la petición no admite elegirla.
        await db.$queryRaw`SELECT set_config('app.empresa_id',${acceso.empresa_id},true)`;
        const candidata = await db.invitacion.findFirst({
          where: {
            empresa_id: acceso.empresa_id,
            id: acceso.invitacion_id,
            token_hash: hash,
            eliminado_en: null,
            aceptada_en: null,
            expira_en: { gt: new Date() },
          },
          select: { correo: true },
        });
        if (!candidata) return false;
        const correo = candidata.correo.toLowerCase();
        // Comparte la exclusión por correo del registro y el orden usuario/empresa de las sesiones.
        await db.$queryRaw`SELECT 1::int AS bloqueo FROM pg_advisory_xact_lock(185318, hashtext(${correo}))`;
        let usuario = await db.usuario.findUnique({ where: { correo } });
        if (usuario) {
          await db.$queryRaw`SELECT id FROM usuario WHERE id=${usuario.id}::uuid FOR UPDATE`;
          usuario = await db.usuario.findUnique({ where: { id: usuario.id } });
          const ahora = new Date();
          if (
            !usuario ||
            usuario.estado !== 'activo' ||
            !usuario.password_hash ||
            (usuario.bloqueado_hasta && usuario.bloqueado_hasta > ahora)
          )
            return false;
          if (!(await this.passwords.comprobar(usuario.password_hash, entrada.password))) {
            await registrarFalloAuth(db, usuario, ahora);
            return false; // El 401 se lanza después de COMMIT para conservar el bloqueo por intentos.
          }
        }
        const nombre = entrada.nombre;
        if (!usuario && !nombre)
          throw new ProblemException(
            400,
            'VALIDACION',
            'Escribe tu nombre para crear la cuenta y aceptar la invitación.',
          );
        // Este flujo público conserva Argon2 bajo el bloqueo de correo/usuario para no crear dos identidades.
        const hashNuevo = usuario ? undefined : await this.passwords.crear(entrada.password);
        await this.limites.bloquearEnTransaccion(db, acceso.empresa_id);
        const ahora = new Date();
        const invitacion = await db.invitacion.findFirst({
          where: {
            empresa_id: acceso.empresa_id,
            id: acceso.invitacion_id,
            token_hash: hash,
            eliminado_en: null,
            aceptada_en: null,
            expira_en: { gt: ahora },
          },
        });
        if (!invitacion || invitacion.correo.toLowerCase() !== correo) return false;
        const invitador = await db.membresia.findFirst({
          where: {
            empresa_id: acceso.empresa_id,
            id: invitacion.invitada_por,
            eliminado_en: null,
            estado: 'activa',
            desde: { lte: ahora },
            OR: [{ hasta: null }, { hasta: { gt: ahora } }],
            usuario: { is: { estado: 'activo', correo_verificado_en: { not: null } } },
            empresa: { is: { estado: 'activa' } },
          },
          select: { rol_id: true },
        });
        if (
          !invitador ||
          !(await db.rolPermiso.findUnique({
            where: {
              rol_id_permiso_clave: {
                rol_id: invitador.rol_id,
                permiso_clave: 'usuarios.administrar',
              },
            },
            select: { permiso_clave: true },
          }))
        )
          return false;
        const rol = await db.rol.findUnique({
          where: { id: invitacion.rol_id },
          select: { clave: true },
        });
        if (!rol || !['vendedor', 'caja_almacen', 'contador'].includes(rol.clave)) return false;
        const derechos = await this.derechos.enTransaccion(db, acceso.empresa_id);
        if (derechos.modo !== 'escritura')
          throw new ProblemException(
            403,
            'SIN_PERMISO',
            'La suscripción del negocio no permite aceptar nuevas membresías. Solicita su renovación.',
          );
        if (rol.clave === 'contador' && !derechos.capacidades.includes('contador'))
          throw new ProblemException(
            403,
            'CAPACIDAD_NO_DISPONIBLE',
            'La suscripción del negocio no permite activar el rol Contador.',
          );
        const aviso = await db.avisoPrivacidadVersion.findFirst({
          where: {
            empresa_id: null,
            tipo: 'integral',
            version: entrada.aviso_privacidad_version,
            vigente_desde: { lte: ahora },
            vigente_hasta: null,
          },
          select: { id: true },
        });
        if (!aviso)
          throw new ProblemException(
            409,
            'VERSION_CONFLICT',
            'El aviso de privacidad cambió. Revísalo antes de continuar.',
          );
        const usuarioId = usuario?.id ?? crearId();
        const previa = await db.membresia.findUnique({
          where: {
            empresa_id_usuario_id: { empresa_id: acceso.empresa_id, usuario_id: usuarioId },
          },
        });
        const yaActiva =
          previa?.estado === 'activa' &&
          !previa.eliminado_en &&
          previa.desde <= ahora &&
          (!previa.hasta || previa.hasta > ahora);
        const antes = previa
          ? await this.bitacora.estadoMembresia(db, acceso.empresa_id, previa.id)
          : null;
        const guardar = async () => {
          const consumida = await db.invitacion.updateMany({
            where: {
              empresa_id: acceso.empresa_id,
              id: invitacion.id,
              token_hash: hash,
              eliminado_en: null,
              aceptada_en: null,
              expira_en: { gt: new Date() },
            },
            data: { aceptada_en: new Date() },
          });
          if (consumida.count !== 1) throw this.noValida();
          if (!usuario) {
            if (!hashNuevo || !nombre)
              throw new Error('Faltan los datos validados de la cuenta nueva.');
            await db.usuario.create({
              data: {
                id: usuarioId,
                correo,
                nombre,
                password_hash: hashNuevo,
                correo_verificado_en: ahora,
              },
              select: { id: true },
            });
          } else {
            await db.usuario.update({
              where: { id: usuarioId },
              data: {
                intentos_fallidos: 0,
                bloqueado_hasta: null,
                correo_verificado_en: usuario.correo_verificado_en ?? ahora,
              },
              select: { id: true },
            });
            await db.authToken.updateMany({
              where: {
                usuario_id: usuarioId,
                tipo: 'verificar_correo',
                usado_en: null,
                revocado_en: null,
              },
              data: { revocado_en: ahora },
            });
          }
          let membresiaId = previa?.id;
          if (!yaActiva) {
            const datos = {
              rol_id: invitacion.rol_id,
              estado: 'activa',
              eliminado_en: null,
              desde: ahora,
              hasta: null,
              alcance_datos: rol.clave === 'vendedor' ? 'propios' : 'todos',
              puede_cobrar: false,
            };
            if (previa)
              await db.membresia.update({
                where: { empresa_id_id: { empresa_id: acceso.empresa_id, id: previa.id } },
                data: { ...datos, actualizado_por: invitacion.invitada_por },
                select: { id: true },
              });
            else {
              const creada = await db.membresia.create({
                data: {
                  ...datos,
                  empresa_id: acceso.empresa_id,
                  usuario_id: usuarioId,
                  creado_por: invitacion.invitada_por,
                },
                select: { id: true },
              });
              membresiaId = creada.id;
            }
          }
          if (!membresiaId) throw new Error('No se recuperó la membresía aceptada.');
          await db.consentimiento.create({
            data: {
              empresa_id: acceso.empresa_id,
              usuario_id: usuarioId,
              creado_por: membresiaId,
              finalidad: 'principal',
              otorgado: true,
              aviso_version_id: aviso.id,
              medio: 'app',
              otorgado_en: ahora,
            },
            select: { id: true },
          });
          const despues = await this.bitacora.estadoMembresia(db, acceso.empresa_id, membresiaId);
          await this.bitacora.registrarEnTransaccion(
            db,
            {
              empresa_id: acceso.empresa_id,
              usuario_id: usuarioId,
              membresia_id: membresiaId,
            },
            {
              accion: !antes ? 'crear' : antes.rol !== despues?.rol ? 'cambio_rol' : 'actualizar',
              entidad_tipo: 'membresia',
              entidad_id: membresiaId,
              cambios: { antes, despues },
            },
            auditoria,
          );
          return membresiaId;
        };
        return yaActiva
          ? guardar()
          : this.limites.enTransaccion(db, acceso.empresa_id, 'usuarios', 1n, guardar);
      },
      { maxWait: 5000, timeout: 15_000, isolationLevel: 'ReadCommitted' },
    );
    if (!aceptada) throw this.noValida();
    return {
      mensaje: MENSAJE_ACEPTADA,
      ...(entrada.devolver_membresia ? { membresia_id: aceptada } : {}),
    };
  }

  private noValida() {
    return new ProblemException(
      401,
      'NO_AUTENTICADO',
      'La invitación ya no está disponible o la contraseña no coincide. Solicita otro enlace o recupera tu contraseña.',
    );
  }
}
