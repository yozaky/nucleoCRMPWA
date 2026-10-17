import { Injectable } from '@nestjs/common';
import type { Limite } from 'shared';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { ContadoresLimite } from './contadores-limite.service.js';
import { DerechosService } from './derechos.service.js';
import type { Prisma } from '../generated/prisma/client.js';

@Injectable()
export class LimitesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly derechos: DerechosService,
    private readonly contadores: ContadoresLimite,
  ) {}

  /** También debe usarse al cambiar plan/cupos (T8.5), sin bloquear la fila referida por las sesiones. */
  async bloquearEmpresa(): Promise<void> {
    return this.bloquearEnTransaccion(this.tenant.db, this.tenant.sesion.empresa_id);
  }

  async bloquearEnTransaccion(db: Prisma.TransactionClient, empresaId: string): Promise<void> {
    const clave = `nucleo:cupos:${empresaId}`;
    await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clave}::text, 0))::text`;
  }

  /** Cuenta y escribe bajo el mismo bloqueo/transacción. Archivos recibe bytes verificados por el servidor. */
  async ejecutar<T>(clave: Limite, incremento: bigint, guardar: () => Promise<T>): Promise<T> {
    return this.enTransaccion(
      this.tenant.db,
      this.tenant.sesion.empresa_id,
      clave,
      incremento,
      guardar,
    );
  }

  /** El flujo de autenticación aporta su transacción ya fijada a una empresa comprobada. */
  async enTransaccion<T>(
    db: Prisma.TransactionClient,
    empresaId: string,
    clave: Limite,
    incremento: bigint,
    guardar: () => Promise<T>,
  ): Promise<T> {
    if (typeof incremento !== 'bigint' || incremento <= 0n)
      throw new Error('El incremento del cupo debe ser un entero positivo.');
    await this.bloquearEnTransaccion(db, empresaId);
    const derechos = await this.derechos.enTransaccion(db, empresaId);
    if (derechos.modo !== 'escritura')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La suscripción del negocio no permite guardar cambios. Consulta o exporta tus datos.',
      );
    const usado = await this.contadores.enTransaccion(db, empresaId, clave);
    if (typeof usado !== 'bigint' || usado < 0n)
      throw new Error('El contador debe devolver un entero no negativo.');
    const maximo = derechos.limites[clave];
    const unidad = clave === 'archivos_mb' ? 1_000_000n : 1n;
    if (maximo !== null && usado + incremento > BigInt(maximo) * unidad) {
      const mostrado = (usado + unidad - 1n) / unidad;
      if (mostrado > BigInt(Number.MAX_SAFE_INTEGER))
        throw new Error('El uso excede el rango entero seguro de la respuesta.');
      throw new ProblemException(
        403,
        'LIMITE_DEL_PLAN',
        'El negocio alcanzó el límite de su plan. Revisa el uso o solicita un cambio de plan.',
        { limite: clave, usado: Number(mostrado), maximo },
      );
    }
    return guardar();
  }
}
