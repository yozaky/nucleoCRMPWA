import { ComponentFixture, TestBed } from '@angular/core/testing';
import { addIcons } from 'ionicons';
import { helpCircleOutline } from 'ionicons/icons';
import { AyudaContextualComponent } from './ayuda-contextual.component.js';

describe('AyudaContextualComponent', () => {
  let fixture: ComponentFixture<AyudaContextualComponent>;
  let component: AyudaContextualComponent;

  beforeEach(async () => {
    addIcons({ helpCircleOutline });
    await TestBed.configureTestingModule({
      imports: [AyudaContextualComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(AyudaContextualComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('texto', 'Explicación del campo');
    fixture.detectChanges();
  });

  it('se crea con texto requerido', () => {
    expect(component).toBeTruthy();
    expect(component.texto()).toBe('Explicación del campo');
    expect(component.idGenerado()).toBeTruthy();
  });

  it('calcula la etiqueta aria correctamente cuando hay título', () => {
    fixture.componentRef.setInput('titulo', 'Cálculo de IVA');
    fixture.componentRef.setInput('etiquetaAria', 'Ayuda');
    fixture.detectChanges();

    expect(component.etiquetaCalculada()).toBe('Ayuda: Cálculo de IVA');
  });

  it('usa el id proporcionado si existe', () => {
    fixture.componentRef.setInput('id', 'mi-id-personalizado');
    fixture.detectChanges();

    expect(component.idGenerado()).toBe('mi-id-personalizado');
  });
});
