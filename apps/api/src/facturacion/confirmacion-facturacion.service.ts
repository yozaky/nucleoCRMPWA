import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt } from 'node:crypto';
import { crearId, type AccionFacturacion, type ConfirmacionFacturacion } from 'shared';
import { Mailer } from '../auth/mailer.js';
import { PasswordService } from '../auth/seguridad.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import type { EntornoApi } from '../config/entorno.js';

const TIPO = 'confirmar_facturacion';
const VIGENCIA_MS = 5 * 60_000;
const nombresAccion = {
  autorizar: 'abrir el pago de la suscripción',
  programar_cambio: 'programar un cambio de plan',
  actualizar_tarjeta: 'actualizar la tarjeta de la suscripción',
  cancelar_renovacion: 'cancelar la renovación de la suscripción',
  designar: 'designar al titular de facturación',
  aceptar: 'aceptar la titularidad de facturación',
} satisfies Record<AccionFacturacion['accion'], string>;

@Injectable()
export class ConfirmacionFacturacionService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly entorno: ConfigService<EntornoApi, true>,
    private readonly passwords: PasswordService,
    private readonly mailer: Mailer,
  ) {}

  async metodo(): Promise<'password' | 'correo' | null> {
    const usuario = await this.usuarioVerificado();
    if (usuario?.password_hash) return 'password';
    return usuario?.google_id ? 'correo' : null;
  }

  async enviar(accion: AccionFacturacion, sesionId: string, cliente: string | undefined) {
    const { usuario_id, rol } = this.tenant.sesion;
    if (rol !== 'dueno' || cliente === 'native') throw this.codigoInvalido();
    const usuario = await this.usuarioVerificado();
    if (!usuario?.google_id || usuario.password_hash) throw this.codigoInvalido();
    const codigo = String(randomInt(10_000_000_000)).padStart(10, '0');
    const reto_id = crearId();
    await this.tenant.db.authToken.create({
      data: {
        id: reto_id,
        usuario_id,
        tipo: TIPO,
        token_hash: this.hash(accion, sesionId, usuario.correo, reto_id, codigo),
        expira_en: new Date(Date.now() + VIGENCIA_MS),
      },
    });
    try {
      await this.mailer.enviar({
        destinatario: usuario.correo,
        asunto: 'Código de confirmación de Núcleo',
        texto: `Código: ${codigo}\n\nÚsalo para ${nombresAccion[accion.accion]}. Vence en cinco minutos. Si tú no hiciste la solicitud, puedes ignorar este mensaje.`,
      });
    } catch {
      throw new ServiceUnavailableException('No pudimos enviar el código.');
    }
    return { reto_id };
  }

  async comprobar(accion: AccionFacturacion, entrada: ConfirmacionFacturacion, sesionId: string) {
    const usuario = await this.usuarioVerificado();
    if ('password' in entrada) {
      if (
        usuario?.password_hash &&
        (await this.passwords.comprobar(usuario.password_hash, entrada.password))
      )
        return;
      throw new ProblemException(403, 'SIN_PERMISO', 'Confirma tu contraseña para continuar.');
    }
    if (!usuario?.google_id || usuario.password_hash) throw this.codigoInvalido();
    const ahora = new Date();
    const { count } = await this.tenant.db.authToken.updateMany({
      where: {
        id: entrada.reto_id,
        usuario_id: this.tenant.sesion.usuario_id,
        tipo: TIPO,
        token_hash: this.hash(accion, sesionId, usuario.correo, entrada.reto_id, entrada.codigo),
        expira_en: { gt: ahora },
        usado_en: null,
        revocado_en: null,
      },
      data: { usado_en: ahora },
    });
    if (count !== 1) throw this.codigoInvalido();
  }

  private usuarioVerificado() {
    return this.tenant.db.usuario.findFirst({
      where: {
        id: this.tenant.sesion.usuario_id,
        estado: 'activo',
        correo_verificado_en: { not: null },
      },
      select: { correo: true, password_hash: true, google_id: true },
    });
  }

  private hash(
    accion: AccionFacturacion,
    sesionId: string,
    correo: string,
    retoId: string,
    codigo: string,
  ): string {
    const clave = this.entorno.get('JWT_ACCESS_SECRET', { infer: true });
    if (!clave) throw this.codigoInvalido();
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const destino =
      'titular_id' in accion
        ? accion.titular_id
        : 'propuesta_id' in accion
          ? accion.propuesta_id
          : 'oferta_id' in accion
            ? (accion.oferta_id ?? null)
            : null;
    return createHmac('sha256', Buffer.from(clave, 'hex'))
      .update(
        JSON.stringify([
          TIPO,
          empresa_id,
          membresia_id,
          sesionId,
          accion.accion,
          destino,
          correo,
          retoId,
          codigo,
        ]),
      )
      .digest('hex');
  }

  private codigoInvalido() {
    return new ProblemException(
      403,
      'SIN_PERMISO',
      'El código venció o no corresponde a esta operación. Solicita otro código.',
    );
  }
}
