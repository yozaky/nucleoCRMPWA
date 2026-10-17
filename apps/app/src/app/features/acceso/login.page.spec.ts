import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../core/api-error.js';
import { SessionService } from '../../core/session.service.js';
import { LoginPage } from './login.page.js';

const iniciar = vi.fn<() => Promise<void>>();
beforeEach(() => {
  iniciar.mockReset().mockResolvedValue();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SessionService, useValue: { iniciar } }],
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

function preparar() {
  const pagina = TestBed.createComponent(LoginPage).componentInstance;
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  pagina.formulario.setValue({
    correo: 'PERSONA@ejemplo.invalid',
    password: 'Frase sintética segura 42',
  });
  return { pagina, navegar };
}

describe('inicio de sesión', () => {
  it('valida con shared, normaliza solo el correo y entra después de confirmar la sesión', async () => {
    const { pagina, navegar } = preparar();
    await pagina.entrar();
    expect(iniciar).toHaveBeenCalledWith({
      correo: 'persona@ejemplo.invalid',
      password: 'Frase sintética segura 42',
    });
    expect(pagina.formulario.controls.password.value).toBe('');
    expect(navegar).toHaveBeenCalledWith('/inicio', { replaceUrl: true });
  });
  it('no envía campos inválidos y permite mostrar sus errores al enviar', async () => {
    const { pagina, navegar } = preparar();
    pagina.formulario.setValue({ correo: 'no-es-correo', password: 'corta' });
    await pagina.entrar();
    expect(iniciar).not.toHaveBeenCalled();
    expect(navegar).not.toHaveBeenCalled();
    expect(pagina.formulario.controls.correo.touched).toBe(true);
    expect(pagina.formulario.controls.password.invalid).toBe(true);
  });
  it('muestra el error seguro del API y permite reintentar sin perder el correo', async () => {
    const { pagina, navegar } = preparar();
    iniciar.mockRejectedValueOnce(
      new ApiError(401, 'NO_AUTENTICADO', 'Revisa el correo y la contraseña.'),
    );
    await pagina.entrar();
    expect(pagina.error()).toBe('Revisa el correo y la contraseña.');
    expect(navegar).not.toHaveBeenCalled();
    expect(pagina.enviando()).toBe(false);
    await pagina.entrar();
    expect(pagina.error()).toBe('');
    expect(navegar).toHaveBeenCalledOnce();
  });
  it('ignora el doble envío mientras la sesión se está comprobando', async () => {
    const { pagina } = preparar();
    let terminar: (() => void) | undefined;
    iniciar.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          terminar = resolve;
        }),
    );
    const pendiente = pagina.entrar();
    await pagina.entrar();
    expect(iniciar).toHaveBeenCalledOnce();
    terminar?.();
    await pendiente;
  });
});
