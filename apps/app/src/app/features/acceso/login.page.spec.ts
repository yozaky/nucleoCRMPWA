import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../core/api-error.js';
import { GoogleAuthPwaService } from '../../core/google-auth.service.js';
import { SessionService } from '../../core/session.service.js';
import { LoginPage } from './login.page.js';

const iniciar = vi.fn<() => Promise<void>>();
const iniciarConGoogle = vi.fn<() => Promise<void>>();
const googleDisponible = vi.fn<() => boolean>(() => false);
const googleIniciar = vi.fn<() => Promise<{ id_token: string }>>();

beforeEach(() => {
  iniciar.mockReset().mockResolvedValue();
  iniciarConGoogle.mockReset().mockResolvedValue();
  googleDisponible.mockReset().mockReturnValue(false);
  googleIniciar.mockReset().mockResolvedValue({ id_token: 'token_google_mock' });

  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: SessionService,
        useValue: { iniciar, iniciarConGoogle },
      },
      {
        provide: GoogleAuthPwaService,
        useValue: {
          disponible: googleDisponible,
          iniciar: googleIniciar,
        },
      },
    ],
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

function preparar() {
  const fixture = TestBed.createComponent(LoginPage);
  const pagina = fixture.componentInstance;
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  pagina.formulario.setValue({
    correo: 'PERSONA@ejemplo.invalid',
    password: 'Frase sintética segura 42',
  });
  fixture.detectChanges();
  return { fixture, pagina, navegar };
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

  describe('inicio de sesión con Google', () => {
    it('no muestra el botón si Google no está disponible', () => {
      googleDisponible.mockReturnValue(false);
      const { fixture } = preparar();
      const boton = fixture.nativeElement.querySelector('.boton-google');
      expect(boton).toBeNull();
    });

    it('muestra el botón con diseño sobrio y etiqueta accesible si está disponible', () => {
      googleDisponible.mockReturnValue(true);
      const { fixture } = preparar();
      const boton = fixture.nativeElement.querySelector('.boton-google');
      expect(boton).not.toBeNull();
      expect(boton.getAttribute('aria-label')).toBe('Continuar con Google');
      expect(boton.textContent).toContain('Continuar con Google');
      const icono = boton.querySelector('.icono-google');
      expect(icono).not.toBeNull();
    });

    it('ejecuta entrarConGoogle, obtiene credencial, inicia sesión y navega a /inicio', async () => {
      googleDisponible.mockReturnValue(true);
      const { pagina, navegar } = preparar();
      await pagina.entrarConGoogle();

      expect(googleIniciar).toHaveBeenCalledOnce();
      expect(iniciarConGoogle).toHaveBeenCalledWith({ id_token: 'token_google_mock' });
      expect(pagina.formulario.controls.password.value).toBe('');
      expect(navegar).toHaveBeenCalledWith('/inicio', { replaceUrl: true });
    });

    it('muestra el mensaje de error cuando falla la autenticación de Google', async () => {
      googleDisponible.mockReturnValue(true);
      googleIniciar.mockRejectedValueOnce(
        new ApiError(401, 'NO_AUTENTICADO', 'Inicio de sesión cancelado.'),
      );
      const { pagina, navegar } = preparar();
      await pagina.entrarConGoogle();

      expect(pagina.error()).toBe('Inicio de sesión cancelado.');
      expect(navegar).not.toHaveBeenCalled();
      expect(pagina.enviandoGoogle()).toBe(false);
    });

    it('ignora el doble clic mientras se conecta con Google', async () => {
      googleDisponible.mockReturnValue(true);
      let terminar: (() => void) | undefined;
      googleIniciar.mockImplementationOnce(
        () =>
          new Promise<{ id_token: string }>((resolve) => {
            terminar = () => resolve({ id_token: 'token_google_mock' });
          }),
      );
      const { pagina } = preparar();
      const pendiente = pagina.entrarConGoogle();
      await pagina.entrarConGoogle();

      expect(googleIniciar).toHaveBeenCalledOnce();
      terminar?.();
      await pendiente;
    });
  });
});
