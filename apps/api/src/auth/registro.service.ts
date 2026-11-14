import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { crearId, registroEntradaSchema, type RegistroEntrada } from 'shared';
import { fijarSesionUtc, PrismaService } from '../common/prisma.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { EntornoApi } from '../config/entorno.js';
import type { Prisma } from '../generated/prisma/client.js';
import { Mailer } from './mailer.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import valores from './registro-defaults.json';
import {
  crearTokenOpaco,
  DURACION_VERIFICACION_MS,
  PasswordService,
  resumirToken,
} from './seguridad.js';

export const MENSAJE_REGISTRO =
  'Si el correo puede registrarse, recibirás un enlace para verificarlo.';

@Injectable()
export class RegistroService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly mailer: Mailer,
    private readonly entorno: ConfigService<EntornoApi, true>,
    private readonly bitacora: BitacoraService,
  ) {}

  /**
   * Los documentos de registro son borrador marcado: en producción exigen la
   * decisión explícita DOCUMENTOS_BORRADOR=1 (demo) o documentos revisados.
   */
  private comprobarDocumentosBorrador(): void {
    if (
      this.entorno.get('NODE_ENV', { infer: true }) === 'production' &&
      !this.entorno.get('DOCUMENTOS_BORRADOR', { infer: true })
    )
      throw new Error(
        'El registro en producción exige documentos revisados por un abogado o DOCUMENTOS_BORRADOR=1 para la demo.',
      );
  }

  async documentos() {
    this.comprobarDocumentosBorrador();
    return this.documentosEnTransaccion(this.prisma.cliente);
  }

  async documentosEnTransaccion(db: Prisma.TransactionClient) {
    this.comprobarDocumentosBorrador();
    const avisos = await db.avisoPrivacidadVersion.findMany({
      where: {
        empresa_id: null,
        version: valores.documentos.version,
        vigente_desde: { lte: new Date() },
        vigente_hasta: null,
      },
      select: { tipo: true, contenido: true },
    });
    const integral = avisos.find((a) => a.tipo === 'integral');
    const simplificado = avisos.find((a) => a.tipo === 'simplificado');
    if (!integral || !simplificado)
      throw new Error('Ejecuta db:seed para preparar los documentos de registro.');
    return {
      borrador: true as const,
      terminos: { version: valores.documentos.version, contenido: valores.documentos.terminos },
      encargo: { version: valores.documentos.version, contenido: valores.documentos.encargo },
      aviso_privacidad: {
        version: valores.documentos.version,
        integral: integral.contenido,
        simplificado: simplificado.contenido,
      },
    };
  }

  async registrar(
    entrada: RegistroEntrada,
    datosAuditoria?: DatosAuditoria,
  ): Promise<{ mensaje: string }> {
    this.comprobarDocumentosBorrador();
    const datos = registroEntradaSchema.parse(entrada);
    if (
      datos.terminos_version !== valores.documentos.version ||
      datos.aviso_privacidad_version !== valores.documentos.version
    ) {
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'Los documentos del registro cambiaron. Revísalos antes de continuar.',
      );
    }
    // El trabajo costoso sucede antes de adquirir la transacción y también para correos existentes.
    const passwordHash = await this.passwords.crear(datos.password);
    await this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT 1::int AS bloqueo FROM pg_advisory_xact_lock(185318, hashtext(${datos.correo}))`;
        if (await db.usuario.findUnique({ where: { correo: datos.correo }, select: { id: true } }))
          return;
        const ahora = new Date();
        const aviso = await db.avisoPrivacidadVersion.findFirst({
          where: {
            empresa_id: null,
            tipo: 'integral',
            version: datos.aviso_privacidad_version,
            vigente_desde: { lte: ahora },
            vigente_hasta: null,
          },
          select: { id: true },
        });
        const plan = await db.plan.findUnique({ where: { clave: 'gratis' }, select: { id: true } });
        const rol = await db.rol.findFirst({
          where: { empresa_id: null, clave: 'dueno', es_sistema: true },
          select: { id: true },
        });
        if (!aviso || !plan || !rol) throw new Error('Faltan catálogos para registrar la empresa.');
        const usuario = await db.usuario.create({
          data: { correo: datos.correo, nombre: datos.nombre, password_hash: passwordHash },
          select: { id: true },
        });
        const { empresaId, membresiaId } = await this.inicializarEmpresaEnTransaccion(
          db,
          usuario.id,
          datos.nombre_empresa,
          ahora,
          datos.terminos_version,
          aviso.id,
        );
        await fijarSesionUtc(db);
        const { token, hash } = crearTokenOpaco();
        await db.authToken.create({
          data: {
            usuario_id: usuario.id,
            tipo: 'verificar_correo',
            token_hash: hash,
            expira_en: new Date(ahora.getTime() + DURACION_VERIFICACION_MS),
          },
          select: { id: true },
        });
        const enlace = new URL(
          '/acceso/verificar',
          this.entorno.get('APP_ORIGIN', { infer: true }),
        );
        enlace.hash = new URLSearchParams({ token }).toString();
        // Solo correo local; el archivo se escribe antes de confirmar los datos del registro.
        await this.bitacora.registrarEnTransaccion(
          db,
          {
            empresa_id: empresaId,
            usuario_id: usuario.id,
            membresia_id: membresiaId,
          },
          { accion: 'crear', entidad_tipo: 'empresa', entidad_id: empresaId },
          datosAuditoria,
        );
        await this.mailer.enviar({
          destinatario: datos.correo,
          asunto: 'Verifica tu correo en Núcleo',
          texto: `Verifica tu correo para acceder a Núcleo. El enlace vence en 24 horas:\n${enlace.href}\nSi no solicitaste esta cuenta, puedes ignorar este mensaje.`,
        });
      },
      { maxWait: 5000, timeout: 15_000 },
    );
    return { mensaje: MENSAJE_REGISTRO };
  }

  async verificarCorreo(token: string, auditoria?: DatosAuditoria): Promise<{ mensaje: string }> {
    this.comprobarDocumentosBorrador();
    const hash = resumirToken(token);
    const candidata = await this.prisma.cliente.authToken.findUnique({
      where: { token_hash: hash },
      select: { usuario_id: true },
    });
    if (!candidata) throw new BadRequestException('El enlace venció o ya fue utilizado.');
    await this.prisma.cliente.$transaction(async (db) => {
      await fijarSesionUtc(db);
      // El orden usuario/token coincide con reenvío, recuperación y rotación.
      await db.$queryRaw`SELECT id FROM usuario WHERE id=${candidata.usuario_id}::uuid FOR UPDATE`;
      const consumidos = await db.$queryRaw<{ usuario_id: string }[]>`
        UPDATE auth_token SET usado_en=clock_timestamp()
        WHERE token_hash=${hash} AND usuario_id=${candidata.usuario_id}::uuid AND tipo='verificar_correo'
          AND usado_en IS NULL AND revocado_en IS NULL AND expira_en>clock_timestamp()
        RETURNING usuario_id`;
      const consumido = consumidos[0];
      if (!consumido) throw new BadRequestException('El enlace venció o ya fue utilizado.');
      await db.usuario.update({
        where: { id: consumido.usuario_id },
        data: { correo_verificado_en: new Date() },
        select: { id: true },
      });
      await db.authToken.updateMany({
        where: {
          usuario_id: consumido.usuario_id,
          tipo: 'verificar_correo',
          usado_en: null,
          revocado_en: null,
        },
        data: { revocado_en: new Date() },
      });
      await this.bitacora.registrarParaUsuarioEnTransaccion(
        db,
        consumido.usuario_id,
        {
          accion: 'actualizar',
          entidad_tipo: 'verificacion_correo',
          entidad_id: consumido.usuario_id,
        },
        auditoria,
      );
    });
    return { mensaje: 'Correo verificado. Ya puedes iniciar sesión.' };
  }

  async inicializarEmpresaEnTransaccion(
    db: Prisma.TransactionClient,
    usuarioId: string,
    nombreEmpresa: string,
    ahora: Date,
    terminosVersion?: string,
    avisoVersionId?: string,
  ): Promise<{ empresaId: string; membresiaId: string }> {
    const versionTerminos = terminosVersion ?? valores.documentos.version;
    let avisoId = avisoVersionId;
    if (!avisoId) {
      const aviso = await db.avisoPrivacidadVersion.findFirst({
        where: {
          empresa_id: null,
          tipo: 'integral',
          version: versionTerminos,
          vigente_desde: { lte: ahora },
          vigente_hasta: null,
        },
        select: { id: true },
      });
      if (!aviso) throw new Error('Faltan catálogos para registrar la empresa.');
      avisoId = aviso.id;
    }
    const plan = await db.plan.findUnique({ where: { clave: 'gratis' }, select: { id: true } });
    const rol = await db.rol.findFirst({
      where: { empresa_id: null, clave: 'dueno', es_sistema: true },
      select: { id: true },
    });
    if (!plan || !rol) throw new Error('Faltan catálogos para registrar la empresa.');

    const empresaId = crearId();
    const membresiaId = crearId();

    await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresaId}, true)`;
    await db.empresa.create({
      data: {
        id: empresaId,
        slug: `negocio-${empresaId}`,
        nombre_comercial: nombreEmpresa,
        terminos_version: versionTerminos,
        terminos_aceptados_en: ahora,
      },
      select: { id: true },
    });
    await db.membresia.create({
      data: {
        id: membresiaId,
        empresa_id: empresaId,
        usuario_id: usuarioId,
        rol_id: rol.id,
        creado_por: membresiaId,
        desde: ahora,
      },
      select: { id: true },
    });
    const auditoria = { empresa_id: empresaId, creado_por: membresiaId };
    await db.suscripcion.create({
      data: {
        ...auditoria,
        plan_id: plan.id,
        estado: 'activa',
        periodicidad: 'mensual',
        inicio_en: ahora,
      },
      select: { id: true },
    });
    await db.almacen.create({
      data: { ...auditoria, ...valores.almacen },
      select: { id: true },
    });
    await db.serieFolio.createMany({
      data: valores.series.map((s) => ({ ...auditoria, ...s })),
    });
    await db.pipelineEtapa.createMany({
      data: valores.etapas.map((e) => ({ ...auditoria, ...e })),
    });
    await db.plantillaMensaje.createMany({
      data: valores.plantillas.map((p) => ({ ...auditoria, ...p })),
    });
    await db.consentimiento.create({
      data: {
        ...auditoria,
        usuario_id: usuarioId,
        finalidad: 'principal',
        otorgado: true,
        aviso_version_id: avisoId,
        medio: 'app',
        otorgado_en: ahora,
      },
      select: { id: true },
    });
    await db.usoEmpresa.createMany({
      data: ['usuarios', 'clientes', 'productos', 'archivos_mb'].map((limite_clave) => ({
        ...auditoria,
        limite_clave,
        periodo: 'total',
        valor: limite_clave === 'usuarios' ? '1' : '0',
      })),
    });

    return { empresaId, membresiaId };
  }
}
