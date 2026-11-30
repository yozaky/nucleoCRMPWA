import { Injectable } from '@nestjs/common';
import { crearId, type TitularFacturacion } from 'shared';
import { PasswordService } from '../auth/seguridad.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { LimitesService } from '../planes/limites.service.js';

const sinPropuesta = {
  propuesta_id: null,
  propuesto_id: null,
  propuesto_por: null,
  propuesta_hasta: null,
};

@Injectable()
export class TitularFacturacionService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly limites: LimitesService,
    private readonly passwords: PasswordService,
  ) {}

  async estado(cliente: string | undefined): Promise<TitularFacturacion> {
    this.exigirDuenoWeb(cliente);
    const contexto = await this.contexto();
    const actor = this.tenant.sesion.membresia_id;
    const { registro, titular, autoridad, candidatos, intento, propuesta } = contexto;
    if (!candidatos.some((candidato) => candidato.id === actor)) throw this.sinPermiso();
    const puedeDesignar = autoridad === actor;
    return {
      titular: candidatos.find((candidato) => candidato.id === titular) ?? null,
      puede_designar: puedeDesignar,
      candidatos: puedeDesignar ? candidatos : [],
      propuesta:
        propuesta &&
        registro?.propuesta_id &&
        registro.propuesta_hasta &&
        (puedeDesignar || propuesta.id === actor)
          ? {
              id: registro.propuesta_id,
              receptor: propuesta,
              vence_en: registro.propuesta_hasta.toISOString(),
              puede_aceptar: propuesta.id === actor,
            }
          : null,
      conciliar_checkout: intento?.estado === 'pendiente',
    };
  }

  async designar(titularId: string, password: string, cliente: string | undefined) {
    this.exigirDuenoWeb(cliente);
    await this.limites.bloquearEmpresa();
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const { titular, autoridad, candidatos, intento } = await this.contexto();
    if (autoridad !== membresia_id || !candidatos.some((candidato) => candidato.id === titularId))
      throw this.sinPermiso();
    await this.confirmarPassword(password);
    if (titularId === membresia_id) {
      await this.guardarTitular(
        titularId,
        titular,
        intento?.estado === 'pagado' ? intento.id : null,
      );
      return;
    }
    const propuesta = {
      propuesta_id: crearId(),
      propuesto_id: titularId,
      propuesto_por: membresia_id,
      propuesta_hasta: new Date(Date.now() + 24 * 60 * 60_000),
    };
    await this.tenant.db.titularFacturacion.upsert({
      where: { empresa_id },
      create: { empresa_id, titular_id: titular, ...propuesta },
      update: propuesta,
    });
    await this.registrar({
      fase: 'propuesta',
      propuesta_id: propuesta.propuesta_id,
      receptor: titularId,
    });
  }

  async aceptar(propuestaId: string, password: string, cliente: string | undefined) {
    this.exigirDuenoWeb(cliente);
    await this.limites.bloquearEmpresa();
    const { membresia_id } = this.tenant.sesion;
    const { registro, titular, propuesta, intento } = await this.contexto();
    if (propuesta?.id !== membresia_id || registro?.propuesta_id !== propuestaId)
      throw this.sinPermiso();
    await this.confirmarPassword(password);
    if (intento?.estado === 'pendiente')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El pago sigue por confirmar. Revisa el intento antes de cambiar al titular.',
      );
    await this.guardarTitular(
      membresia_id,
      titular,
      intento?.estado === 'pagado' ? intento.id : null,
    );
  }

  async accesoCobro(cliente: string | undefined) {
    const { rol, membresia_id, usuario_id } = this.tenant.sesion;
    if (rol !== 'dueno' || cliente === 'native') return null;
    const { titular, candidatos } = await this.contexto();
    if (titular !== membresia_id || !candidatos.some((candidato) => candidato.id === titular))
      return null;
    const usuario = await this.tenant.db.usuario.findUnique({
      where: { id: usuario_id },
      select: { password_hash: true },
    });
    return usuario ? { id: membresia_id, tienePassword: usuario.password_hash !== null } : null;
  }

  async confirmarPassword(password: string) {
    const usuario = await this.tenant.db.usuario.findUnique({
      where: { id: this.tenant.sesion.usuario_id },
      select: { password_hash: true },
    });
    if (
      !usuario?.password_hash ||
      !(await this.passwords.comprobar(usuario.password_hash, password))
    )
      throw new ProblemException(403, 'SIN_PERMISO', 'Confirma tu contraseña para continuar.');
  }

  private async contexto() {
    const db = this.tenant.db;
    const { empresa_id } = this.tenant.sesion;
    const ahora = new Date();
    const registro = await db.titularFacturacion.findUnique({ where: { empresa_id } });
    const intento = await db.intentoPagoStripe.findFirst({
      where: { empresa_id, estado: { not: 'cerrado' } },
      select: { id: true, estado: true, titular_id: true },
    });
    const duenos = await db.membresia.findMany({
      where: {
        empresa_id,
        estado: 'activa',
        eliminado_en: null,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
        rol: { clave: 'dueno' },
        usuario: { estado: 'activo', correo_verificado_en: { not: null } },
      },
      orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
      select: { id: true, usuario: { select: { nombre: true } } },
    });
    const candidatos = duenos.map(({ id, usuario }) => ({ id, nombre: usuario.nombre }));
    // Un intento heredado mantiene su vínculo hasta que termina o se transfiere un contrato pagado.
    const titular =
      registro?.titular_id ??
      intento?.titular_id ??
      (candidatos.length === 1 ? (candidatos[0]?.id ?? null) : null);
    const autoridad = titular ?? candidatos[0]?.id;
    const propuesta =
      registro?.propuesta_hasta &&
      registro.propuesta_hasta > ahora &&
      registro.propuesto_por === autoridad &&
      candidatos.some((candidato) => candidato.id === autoridad)
        ? candidatos.find(({ id }) => id === registro.propuesto_id)
        : undefined;
    return { registro, titular, autoridad, candidatos, intento, propuesta };
  }

  private async guardarTitular(id: string, anterior: string | null, intentoPagado: string | null) {
    const db = this.tenant.db;
    const { empresa_id } = this.tenant.sesion;
    await db.titularFacturacion.upsert({
      where: { empresa_id },
      create: { empresa_id, titular_id: id },
      update: { titular_id: id, ...sinPropuesta },
    });
    if (intentoPagado && id !== anterior)
      await db.intentoPagoStripe.update({
        where: { id: intentoPagado },
        data: { titular_id: id, autorizado_hasta: new Date(0) },
      });
    await this.registrar({ fase: 'designacion', anterior, titular: id });
  }

  private async registrar(cambios: Record<string, string | null>) {
    const { empresa_id, usuario_id, membresia_id } = this.tenant.sesion;
    await this.tenant.db.bitacoraAuditoria.create({
      data: {
        empresa_id,
        usuario_id,
        creado_por: membresia_id,
        accion: 'actualizar',
        entidad_tipo: 'titular_facturacion',
        entidad_id: empresa_id,
        cambios,
      },
    });
  }

  private exigirDuenoWeb(cliente: string | undefined) {
    if (this.tenant.sesion.rol !== 'dueno' || cliente === 'native') throw this.sinPermiso();
  }

  private sinPermiso() {
    return new ProblemException(
      403,
      'SIN_PERMISO',
      'Confirma tu identidad como Dueño del negocio.',
    );
  }
}
