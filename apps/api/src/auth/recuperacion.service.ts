import { Injectable } from '@nestjs/common';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ConfigService } from '@nestjs/config';
import {
  correoSchema,
  restablecerPasswordEntradaSchema,
  type RestablecerPasswordEntrada,
} from 'shared';
import { fijarSesionUtc, PrismaService } from '../common/prisma.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { EntornoApi } from '../config/entorno.js';
import { Mailer } from './mailer.js';
import {
  crearTokenOpaco,
  DURACION_VERIFICACION_MS,
  PasswordService,
  resumirToken,
} from './seguridad.js';

const DURACION_RESET_MS = 45 * 60 * 1000;
const ESPERA_ENTRE_CORREOS_MS = 60 * 1000;
const MENSAJE_SOLICITUD = 'Si la cuenta puede recibir este enlace, lo enviaremos a su correo.';
type TipoEnlace = 'verificar_correo' | 'restablecer_password';

@Injectable()
export class RecuperacionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly mailer: Mailer,
    private readonly entorno: ConfigService<EntornoApi, true>,
    private readonly bitacora: BitacoraService,
  ) {}

  olvidePassword(correo: string): Promise<{ mensaje: string }> {
    return this.solicitar(correo, 'restablecer_password');
  }

  reenviarVerificacion(correo: string): Promise<{ mensaje: string }> {
    return this.solicitar(correo, 'verificar_correo');
  }

  private comprobarModoDesarrollo(): void {
    if (this.entorno.get('NODE_ENV', { infer: true }) === 'production') {
      throw new Error('Los enlaces de acceso requieren un transporte de correo de producción.');
    }
  }

  private async solicitar(entrada: string, tipo: TipoEnlace): Promise<{ mensaje: string }> {
    this.comprobarModoDesarrollo();
    const correo = correoSchema.parse(entrada);
    const candidata = await this.prisma.cliente.usuario.findUnique({
      where: { correo },
      select: { id: true },
    });
    if (!candidata) return { mensaje: MENSAJE_SOLICITUD };
    await this.prisma.cliente.$transaction(
      async (db) => {
        await fijarSesionUtc(db);
        await db.$queryRaw`SELECT id FROM usuario WHERE id=${candidata.id}::uuid FOR UPDATE`;
        const usuario = await db.usuario.findUnique({
          where: { id: candidata.id },
          select: { correo: true, estado: true, correo_verificado_en: true },
        });
        if (
          !usuario ||
          usuario.correo !== correo ||
          usuario.estado !== 'activo' ||
          (tipo === 'verificar_correo' && usuario.correo_verificado_en)
        )
          return;
        const ahora = new Date();
        const reciente = await db.authToken.findFirst({
          where: {
            usuario_id: candidata.id,
            tipo,
            creado_en: { gt: new Date(ahora.getTime() - ESPERA_ENTRE_CORREOS_MS) },
          },
          select: { id: true },
        });
        if (reciente) return;
        await db.authToken.updateMany({
          where: { usuario_id: candidata.id, tipo, usado_en: null, revocado_en: null },
          data: { revocado_en: ahora },
        });
        const { token, hash } = crearTokenOpaco();
        const esVerificacion = tipo === 'verificar_correo';
        await db.authToken.create({
          data: {
            usuario_id: candidata.id,
            tipo,
            token_hash: hash,
            expira_en: new Date(
              ahora.getTime() + (esVerificacion ? DURACION_VERIFICACION_MS : DURACION_RESET_MS),
            ),
          },
          select: { id: true },
        });
        const enlace = new URL(
          esVerificacion ? '/acceso/verificar' : '/acceso/restablecer',
          this.entorno.get('APP_ORIGIN', { infer: true }),
        );
        enlace.hash = new URLSearchParams({ token }).toString();
        await this.mailer.enviar({
          destinatario: correo,
          asunto: esVerificacion
            ? 'Verifica tu correo en Núcleo'
            : 'Restablece tu contraseña de Núcleo',
          texto: esVerificacion
            ? `Verifica tu correo. Este enlace vence en 24 horas:\n${enlace.href}\nSi no solicitaste esta cuenta, puedes ignorar el mensaje.`
            : `Cambia tu contraseña. Este enlace vence en 45 minutos y cerrará tus sesiones al usarlo:\n${enlace.href}\nSi no lo solicitaste, tu contraseña no cambiará y puedes ignorar el mensaje.`,
        });
      },
      { maxWait: 5000, timeout: 15_000 },
    );
    return { mensaje: MENSAJE_SOLICITUD };
  }

  async restablecerPassword(
    entrada: RestablecerPasswordEntrada,
    auditoria?: DatosAuditoria,
  ): Promise<{ mensaje: string }> {
    this.comprobarModoDesarrollo();
    const datos = restablecerPasswordEntradaSchema.parse(entrada);
    const hash = resumirToken(datos.token);
    const candidata = await this.prisma.cliente.authToken.findUnique({
      where: { token_hash: hash },
      select: { usuario_id: true },
    });
    if (!candidata) throw this.enlaceInvalido();
    // Argon2 queda fuera de la transacción para no retener conexiones durante el cálculo.
    const passwordHash = await this.passwords.crear(datos.password);
    await this.prisma.cliente.$transaction(
      async (db) => {
        await fijarSesionUtc(db);
        await db.$queryRaw`SELECT id FROM usuario WHERE id=${candidata.usuario_id}::uuid FOR UPDATE`;
        const consumidos = await db.$queryRaw<{ usuario_id: string }[]>`
        UPDATE auth_token SET usado_en=clock_timestamp()
        WHERE token_hash=${hash} AND usuario_id=${candidata.usuario_id}::uuid AND tipo='restablecer_password'
          AND usado_en IS NULL AND revocado_en IS NULL AND expira_en>clock_timestamp()
        RETURNING usuario_id`;
        const consumido = consumidos[0];
        if (!consumido) throw this.enlaceInvalido();
        const ahora = new Date();
        await db.usuario.update({
          where: { id: consumido.usuario_id },
          data: { password_hash: passwordHash, intentos_fallidos: 0, bloqueado_hasta: null },
          select: { id: true },
        });
        await db.sesion.updateMany({
          where: { usuario_id: consumido.usuario_id, revocada_en: null },
          data: { revocada_en: ahora },
        });
        await db.authToken.updateMany({
          where: {
            usuario_id: consumido.usuario_id,
            tipo: 'restablecer_password',
            usado_en: null,
            revocado_en: null,
          },
          data: { revocado_en: ahora },
        });
        await this.bitacora.registrarParaUsuarioEnTransaccion(
          db,
          consumido.usuario_id,
          { accion: 'actualizar', entidad_tipo: 'credencial', entidad_id: consumido.usuario_id },
          auditoria,
        );
      },
      { maxWait: 5000, timeout: 15_000 },
    );
    return { mensaje: 'Contraseña actualizada. Inicia sesión de nuevo en tus dispositivos.' };
  }

  private enlaceInvalido(): ProblemException {
    return new ProblemException(
      400,
      'VALIDACION',
      'El enlace venció o ya fue utilizado. Solicita otro.',
    );
  }
}
