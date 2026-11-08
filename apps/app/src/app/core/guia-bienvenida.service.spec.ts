import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { DOCUMENT } from '@angular/common';
import {
  CLAVE_GUIA_COMPLETADA,
  GuiaBienvenidaService,
  PASOS_GUIA,
  type PasoGuia,
} from './guia-bienvenida.service.js';
import { AccesoService } from './acceso.service.js';
import { AvisosService } from './avisos.service.js';
import { PushPreferenciasService } from '../features/ajustes/push-preferencias.service.js';

describe('GuiaBienvenidaService', () => {
  let servicio: GuiaBienvenidaService;
  let mockRouter: { navigateByUrl: ReturnType<typeof vi.fn> };
  let mockAcceso: {
    sesion: ReturnType<typeof vi.fn>;
    local: ReturnType<typeof vi.fn>;
  };
  let mockPush: { comprobarYActivarAutomatico: ReturnType<typeof vi.fn> };
  let mockAvisos: { mostrarMensaje: ReturnType<typeof vi.fn> };
  let almacenamiento: Record<string, string>;

  beforeEach(() => {
    almacenamiento = {};
    const mockStorage = {
      getItem: vi.fn((k: string) => almacenamiento[k] ?? null),
      setItem: vi.fn((k: string, v: string) => {
        almacenamiento[k] = v;
      }),
      removeItem: vi.fn((k: string) => {
        delete almacenamiento[k];
      }),
      clear: vi.fn(() => {
        almacenamiento = {};
      }),
    };

    mockRouter = {
      navigateByUrl: vi.fn().mockResolvedValue(true),
    };

    mockAcceso = {
      sesion: vi.fn().mockReturnValue(null),
      local: vi.fn().mockReturnValue(null),
    };

    mockPush = {
      comprobarYActivarAutomatico: vi.fn().mockResolvedValue(undefined),
    };

    mockAvisos = {
      mostrarMensaje: vi.fn(),
    };

    const mockDocument = {
      defaultView: {
        localStorage: mockStorage,
      },
    };

    TestBed.configureTestingModule({
      providers: [
        GuiaBienvenidaService,
        { provide: Router, useValue: mockRouter },
        { provide: AccesoService, useValue: mockAcceso },
        { provide: DOCUMENT, useValue: mockDocument },
        { provide: PushPreferenciasService, useValue: mockPush },
        { provide: AvisosService, useValue: mockAvisos },
      ],
    });

    servicio = TestBed.inject(GuiaBienvenidaService);
  });

  it('inicia cerrada por omisión', () => {
    expect(servicio.visible()).toBe(false);
    expect(servicio.pasos.length).toBe(4);
  });

  it('no abre si el usuario no tiene sesión activa', () => {
    mockAcceso.sesion.mockReturnValue(null);
    servicio.comprobarPrimerAcceso();
    expect(servicio.visible()).toBe(false);
  });

  it('abre automáticamente al primer acceso si tiene sesión activa', () => {
    mockAcceso.sesion.mockReturnValue({ perfil: {}, suscripcion: {} });
    servicio.comprobarPrimerAcceso();
    expect(servicio.visible()).toBe(true);
  });

  it('no abre si ya fue completada previamente', () => {
    mockAcceso.sesion.mockReturnValue({ perfil: {}, suscripcion: {} });
    almacenamiento[CLAVE_GUIA_COMPLETADA] = '1';
    servicio.comprobarPrimerAcceso();
    expect(servicio.visible()).toBe(false);
  });

  it('permite abrirla manualmente desde Ajustes', () => {
    servicio.abrir();
    expect(servicio.visible()).toBe(true);
  });

  it('cierra y marca como completada al omitir', () => {
    servicio.abrir();
    expect(servicio.visible()).toBe(true);
    servicio.omitir();
    expect(servicio.visible()).toBe(false);
    expect(almacenamiento[CLAVE_GUIA_COMPLETADA]).toBe('1');
  });

  it('navega a la ruta del paso y cierra la guía', async () => {
    servicio.abrir();
    const primerPaso = PASOS_GUIA[0] as PasoGuia;
    expect(primerPaso).toBeDefined();

    await servicio.irAPaso(primerPaso);

    expect(servicio.visible()).toBe(false);
    expect(almacenamiento[CLAVE_GUIA_COMPLETADA]).toBe('1');
    expect(mockRouter.navigateByUrl).toHaveBeenCalledWith(primerPaso.ruta);
  });

  it('solicita avisos automáticos al cerrar la guía', () => {
    servicio.abrir();
    servicio.cerrar();
    expect(mockPush.comprobarYActivarAutomatico).toHaveBeenCalledWith(mockAvisos);
  });
});
