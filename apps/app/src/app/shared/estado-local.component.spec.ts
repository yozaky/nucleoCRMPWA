import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EstadoLocalComponent } from './estado-local.component.js';

describe('EstadoLocalComponent', () => {
  let fixture: ComponentFixture<EstadoLocalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EstadoLocalComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(EstadoLocalComponent);
  });

  it('se oculta cuando no hay nada pendiente ni por revisar', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.hasAttribute('hidden')).toBe(true);
  });

  it('muestra "Pendiente de enviar" cuando hay cambios sin enviar', () => {
    fixture.componentRef.setInput('pendiente', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.hasAttribute('hidden')).toBe(false);
    expect(fixture.nativeElement.textContent.trim()).toBe('Pendiente de enviar');
    expect(fixture.nativeElement.classList.contains('revisar')).toBe(false);
  });

  it('muestra "Pendiente por revisar" con clase de atencion cuando hubo un rechazo', () => {
    fixture.componentRef.setInput('pendiente', true);
    fixture.componentRef.setInput('revisar', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('Pendiente por revisar');
    expect(fixture.nativeElement.classList.contains('revisar')).toBe(true);
  });
});
