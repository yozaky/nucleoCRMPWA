import { describe, expect, it, jest } from '@jest/globals';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import {
  SESION_AUTENTICADA,
  SESION_TOKEN_ID,
  type PeticionConSesion,
} from '../common/tenant-context.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import type { AccessTokenService } from './seguridad.js';

const identidad = Object.freeze({
  usuario_id: '0199ab00-0000-7000-8000-000000000001',
  empresa_id: '0199ab00-0000-7000-8000-000000000002',
  membresia_id: '0199ab00-0000-7000-8000-000000000003',
  rol: 'dueno' as const,
});
const sesionId = '0199ab00-0000-7000-8000-000000000004';

function preparar(authorization?: string) {
  const verificar = jest
    .fn<AccessTokenService['verificar']>()
    .mockResolvedValue({ identidad, sesion_id: sesionId });
  const guardia = new JwtAuthGuard({ verificar } as unknown as AccessTokenService);
  const peticion = {
    headers: { authorization },
    body: { empresa_id: 'otra-empresa' },
  } as unknown as PeticionConSesion;
  const contexto = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => peticion }),
  } as unknown as ExecutionContext;
  return { guardia, verificar, peticion, contexto };
}

describe('guardia JWT', () => {
  it.each([
    undefined,
    '',
    'Basic abc',
    'Bearer incompleto',
    'Bearer a.b.c extra',
    'Bearer a.b.c,d.e.f',
    `Bearer ${'a'.repeat(4090)}.b.c`,
  ])('rechaza cabeceras inválidas antes de verificar: %s', async (cabecera) => {
    const { guardia, verificar, peticion, contexto } = preparar(cabecera);
    await expect(guardia.canActivate(contexto)).rejects.toThrow(UnauthorizedException);
    expect(verificar).not.toHaveBeenCalled();
    expect(peticion[SESION_AUTENTICADA]).toBeUndefined();
  });

  it('solo asigna identidad e id de sesión después de verificar la firma', async () => {
    const { guardia, verificar, peticion, contexto } = preparar('bearer a.b.c');
    expect(await guardia.canActivate(contexto)).toBe(true);
    expect(verificar).toHaveBeenCalledWith('a.b.c');
    expect(peticion[SESION_AUTENTICADA]).toBe(identidad);
    expect(peticion[SESION_TOKEN_ID]).toBe(sesionId);
  });

  it('limpia una identidad anterior y no la conserva si falla la verificación', async () => {
    const { guardia, verificar, peticion, contexto } = preparar('Bearer a.b.c');
    peticion[SESION_AUTENTICADA] = identidad;
    peticion[SESION_TOKEN_ID] = sesionId;
    verificar.mockRejectedValue(new UnauthorizedException());
    await expect(guardia.canActivate(contexto)).rejects.toThrow(UnauthorizedException);
    expect(peticion[SESION_AUTENTICADA]).toBeUndefined();
    expect(peticion[SESION_TOKEN_ID]).toBeUndefined();
  });

  it('no autentica transportes distintos de HTTP', async () => {
    const { guardia, verificar } = preparar();
    await expect(
      guardia.canActivate({ getType: () => 'ws' } as unknown as ExecutionContext),
    ).rejects.toThrow(UnauthorizedException);
    expect(verificar).not.toHaveBeenCalled();
  });
});
