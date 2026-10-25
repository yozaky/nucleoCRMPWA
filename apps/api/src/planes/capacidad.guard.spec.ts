import { describe, expect, it } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permisos } from '../auth/permisos.guard.js';
import { CapacidadGuard, OperacionDeConsulta, RequiereCapacidad } from './capacidad.guard.js';
import type { DerechosService } from './derechos.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
@Permisos('inventario.ver')
@RequiereCapacidad('inventario')
class Rutas {
  @OperacionDeConsulta()
  comprobar() {}
  consultar() {}
  @OperacionDeConsulta()
  @Permisos('inventario.mover')
  mover() {}
}
function preparar(
  accion: keyof Rutas,
  metodo: string,
  modo: 'escritura' | 'lectura' | 'exportacion',
  capacidad = true,
) {
  const derechos = {
    vigentes: async () => ({ modo, capacidades: capacidad ? ['inventario'] : [] }),
  } as unknown as DerechosService;
  const guardia = new CapacidadGuard(new Reflector(), derechos),
    contexto = {
      getClass: () => Rutas,
      getHandler: () => Rutas.prototype[accion],
      switchToHttp: () => ({ getRequest: () => ({ method: metodo }) }),
    } as unknown as ExecutionContext;
  return () => guardia.canActivate(contexto);
}
describe('consultas explícitas con cuerpo y planes', () => {
  it('admite comprobar en modo lectura', async () => {
    await expect(preparar('comprobar', 'POST', 'lectura')()).resolves.toBe(true);
  });
  it('los POST habituales conservan la exigencia de escritura', async () => {
    await expect(preparar('consultar', 'POST', 'lectura')()).rejects.toBeInstanceOf(
      ProblemException,
    );
  });
  it('la marca no permite permisos de movimiento en modo lectura', async () => {
    await expect(preparar('mover', 'POST', 'lectura')()).rejects.toBeInstanceOf(ProblemException);
  });
  it('la consulta marcada sigue exigiendo capacidad', async () => {
    await expect(preparar('comprobar', 'POST', 'lectura', false)()).rejects.toBeInstanceOf(
      ProblemException,
    );
  });
  it('el modo exportación no admite la consulta marcada', async () => {
    await expect(preparar('comprobar', 'POST', 'exportacion')()).rejects.toBeInstanceOf(
      ProblemException,
    );
  });
  it('las consultas GET conservan lectura', async () => {
    await expect(preparar('consultar', 'GET', 'lectura')()).resolves.toBe(true);
  });
  it('la escritura autorizada conserva operaciones', async () => {
    await expect(preparar('mover', 'POST', 'escritura')()).resolves.toBe(true);
  });
});
