import { Injectable } from '@nestjs/common';
import {
  crearId,
  type ConfirmacionFacturacion,
  type RecuperarTitularFacturacion,
  type TitularFacturacion,
} from 'shared';
import { OperadorPlanesGuard } from '../admin/admin.guard.js';
import type { DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { LimitesService } from '../planes/limites.service.js';
import { ConfirmacionFacturacionService } from './confirmacion-facturacion.service.js';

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
    private readonly confirmacion: ConfirmacionFacturacionService,
    private readonly operadores: OperadorPlanesGuard,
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
      confirmacion: await this.confirmacion.metodo(),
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

  async designar(
    titularId: string,
    entrada: ConfirmacionFacturacion,
    sesionId: string,
    cliente: string | undefined,
  ) {
    this.exigirDuenoWeb(cliente);
    await this.limites.bloquearEmpresa();
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const { titular, autoridad, candidatos, intento } = await this.contexto();
    if (autoridad !== membresia_id || !candidatos.some((candidato) => candidato.id === titularId))
      throw this.sinPermiso();
    await this.confirmacion.comprobar(
      { accion: 'designar', titular_id: titularId },
      entrada,
      sesionId,
    );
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

  async aceptar(
    propuestaId: string,
    entrada: ConfirmacionFacturacion,
    sesionId: string,
    cliente: string | undefined,
  ) {
    this.exigirDuenoWeb(cliente);
    await this.limites.bloquearEmpresa();
    const { membresia_id } = this.tenant.sesion;
    const { registro, titular, propuesta, intento } = await this.contexto();
    if (propuesta?.id !== membresia_id || registro?.propuesta_id !== propuestaId)
      throw this.sinPermiso();
    await this.confirmacion.comprobar(
      { accion: 'aceptar', propuesta_id: propuestaId },
      entrada,
      sesionId,
    );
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
    const { rol, membresia_id } = this.tenant.sesion;
    if (rol !== 'dueno' || cliente === 'native') return null;
    const { titular, candidatos } = await this.contexto();
    if (titular !== membresia_id || !candidatos.some((candidato) => candidato.id === titular))
      return null;
    return { id: membresia_id };
  }

  async recuperar(entrada: RecuperarTitularFacturacion, datos: DatosAuditoria) {
    const operador = this.tenant.sesion;
    this.operadores.exigir(operador.usuario_id);
    const db = this.tenant.db;
    const { empresa_id, titular_id, motivo } = entrada;
    // La operación de sistema fijó el destino después de validar al operador y su sesión.
    await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresa_id}, true)`;
    await this.limites.bloquearEnTransaccion(db, empresa_id);
    const empresa = await db.empresa.findFirst({
      where: { id: empresa_id, estado: 'activa' },
      select: { id: true },
    });
    if (!empresa)
      throw new ProblemException(
        404,
        'NO_ENCONTRADO',
        'La empresa especificada no está disponible.',
      );
    const { registro, intento, candidatos } = await this.contexto(empresa_id);
    const anterior = registro?.titular_id ?? intento?.titular_id;
    if (!anterior || candidatos.some(({ id }) => id === anterior))
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Usa la designación o el traspaso de la empresa.',
      );
    if (!candidatos.some(({ id }) => id === titular_id))
      throw new ProblemException(
        404,
        'NO_ENCONTRADO',
        'La membresía no está disponible para facturación.',
      );
    if (intento?.estado === 'pendiente')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Concilia el pago pendiente antes de recuperar la titularidad.',
      );
    await this.persistirTitular(
      empresa_id,
      titular_id,
      intento?.estado === 'pagado' ? intento.id : null,
    );
    const mismaEmpresa = operador.empresa_id === empresa_id;
    await db.bitacoraAuditoria.create({
      data: {
        empresa_id,
        usuario_id: mismaEmpresa ? operador.usuario_id : null,
        creado_por: mismaEmpresa ? operador.membresia_id : null,
        accion: 'actualizar',
        entidad_tipo: 'titular_facturacion',
        entidad_id: empresa_id,
        ...datos,
        cambios: {
          fase: 'recuperacion',
          anterior,
          titular: titular_id,
          motivo,
          operador_usuario_id: operador.usuario_id,
        },
      },
    });
  }

  private async contexto(empresa_id = this.tenant.sesion.empresa_id) {
    const db = this.tenant.db;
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
    await this.persistirTitular(
      this.tenant.sesion.empresa_id,
      id,
      id === anterior ? null : intentoPagado,
    );
    await this.registrar({ fase: 'designacion', anterior, titular: id });
  }

  private async persistirTitular(empresa_id: string, id: string, intentoPagado: string | null) {
    const db = this.tenant.db;
    await db.titularFacturacion.upsert({
      where: { empresa_id },
      create: { empresa_id, titular_id: id },
      update: { titular_id: id, ...sinPropuesta },
    });
    if (intentoPagado)
      await db.intentoPagoStripe.update({
        where: { id: intentoPagado },
        data: { titular_id: id, autorizado_hasta: new Date(0) },
      });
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
