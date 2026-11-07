import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GuiaBienvenidaComponent } from './guia-bienvenida.component.js';
import { GuiaBienvenidaService, PASOS_GUIA } from '../core/guia-bienvenida.service.js';
import { signal } from '@angular/core';

describe('GuiaBienvenidaComponent', () => {
  let fixture: ComponentFixture<GuiaBienvenidaComponent>;
  let component: GuiaBienvenidaComponent;
  let mockGuia: {
    visible: ReturnType<typeof signal<boolean>>;
    pasos: typeof PASOS_GUIA;
    cerrar: ReturnType<typeof vi.fn>;
    omitir: ReturnType<typeof vi.fn>;
    irAPaso: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockGuia = {
      visible: signal(true),
      pasos: PASOS_GUIA,
      cerrar: vi.fn(),
      omitir: vi.fn(),
      irAPaso: vi.fn().mockResolvedValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [GuiaBienvenidaComponent],
      providers: [{ provide: GuiaBienvenidaService, useValue: mockGuia }],
    }).compileComponents();

    fixture = TestBed.createComponent(GuiaBienvenidaComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('se crea correctamente', () => {
    expect(component).toBeTruthy();
    expect(component.guia.pasos.length).toBe(4);
  });

  it('ejecutarPaso delega en el servicio', () => {
    const paso = PASOS_GUIA[0];
    if (paso) {
      component.ejecutarPaso(paso);
      expect(mockGuia.irAPaso).toHaveBeenCalledWith(paso);
    }
  });
});
