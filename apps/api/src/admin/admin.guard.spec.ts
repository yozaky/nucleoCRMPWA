import { describe, expect, it } from '@jest/globals';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProblemException } from '../common/problem-details.filter.js';
import { SESION_AUTENTICADA, type IdentidadSesion } from '../common/tenant-context.js';
import { type EntornoApi, validarEntorno } from '../config/entorno.js';
import { OperadorPlanesGuard } from './admin.guard.js';

const sesionDueno: IdentidadSesion = {
  usuario_id: '0199ab00-0000-7000-8000-000000000001',
  empresa_id: '0199ab00-0000-7000-8000-000000000002',
  membresia_id: '0199ab00-0000-7000-8000-000000000003',
  rol: 'dueno',
};

function contextoHttp(sesion?: IdentidadSesion): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ [SESION_AUTENTICADA]: sesion }) }),
  } as ExecutionContext;
}

describe('OperadorPlanesGuard', () => {
  function crearGuard(operadores?: string) {
    const config = new ConfigService<EntornoApi, true>(
      validarEntorno({ OPERADORES_PLANES_IDS: operadores }),
    );
    return new OperadorPlanesGuard(config);
  }

  it('rechaza peticiones sin identidad verificada', () => {
    expect(() => crearGuard().canActivate(contextoHttp())).toThrow(UnauthorizedException);
  });

  it('deniega las sesiones de dueños cuando la lista está vacía', () => {
    expect(() => crearGuard().canActivate(contextoHttp(sesionDueno))).toThrow(ProblemException);
  });

  it('deniega a un dueño cuando la lista autoriza a otro usuario', () => {
    const guard = crearGuard('0199ab00-0000-7000-8000-000000000004');
    expect(() => guard.exigir(sesionDueno.usuario_id)).toThrow(ProblemException);
  });

  it('autoriza al operador por su usuario aunque su rol comercial sea vendedor', () => {
    const guard = crearGuard(sesionDueno.usuario_id);
    expect(guard.canActivate(contextoHttp({ ...sesionDueno, rol: 'vendedor' }))).toBe(true);
  });
});
