import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { afterEach, expect, it, vi } from 'vitest';
import { CampoComponent, ControlCampoDirective } from './campo.component.js';

@Component({
  imports: [CampoComponent, ControlCampoDirective, ReactiveFormsModule],
  template: `<nu-campo
      nombre="Referencia"
      [obligatorio]="obligatorio()"
      ayuda="Distingue clientes con el mismo nombre."
      ejemplo="Mostrador 02"
    >
      <label for="referencia">Referencia</label>
      <input
        id="referencia"
        nuControl
        [formControl]="valor"
        aria-describedby="ayuda-original"
      /> </nu-campo
    ><span id="ayuda-original">Ayuda del control.</span>`,
})
class PruebaCampo {
  readonly obligatorio = signal(true);
  readonly valor = new FormControl('Sin cambiar', { nonNullable: true });
}
afterEach(() => TestBed.resetTestingModule());
async function preparar() {
  TestBed.configureTestingModule({ imports: [PruebaCampo] });
  const fixture = TestBed.createComponent(PruebaCampo);
  await fixture.whenStable();
  const el: HTMLElement = fixture.nativeElement;
  const entrada = el.querySelector('input')!;
  const boton = el.querySelector('button')!;
  await vi.waitFor(() => expect(entrada.getAttribute('aria-describedby')).toContain('-marca'));
  return { fixture, el, entrada, boton };
}

it('conserva la etiqueta, el valor y la descripción original del control proyectado', async () => {
  const { fixture, el, entrada } = await preparar();
  expect(el.querySelectorAll('label')).toHaveLength(1);
  expect(entrada.value).toBe('Sin cambiar');
  expect(entrada.getAttribute('aria-describedby')).toContain('ayuda-original');
  expect(el.textContent).toContain('Obligatorio');
  fixture.componentInstance.obligatorio.set(false);
  await fixture.whenStable();
  expect(el.textContent).toContain('Opcional');
  expect(fixture.componentInstance.valor.value).toBe('Sin cambiar');
});

it('abre ayuda en línea, describe el input y cierra con Escape devolviendo el foco', async () => {
  const { fixture, el, entrada, boton } = await preparar();
  expect(boton.getAttribute('aria-expanded')).toBe('false');
  boton.click();
  await fixture.whenStable();
  const id = boton.getAttribute('aria-controls')!;
  await vi.waitFor(() => expect(entrada.getAttribute('aria-describedby')).toContain(id));
  expect(boton.getAttribute('aria-expanded')).toBe('true');
  expect(el.querySelector<HTMLElement>('#' + id)?.hidden).toBe(false);
  expect(el.querySelector('#' + id)?.textContent).toContain('Ejemplo: Mostrador 02');
  entrada.focus();
  entrada.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await fixture.whenStable();
  await vi.waitFor(() => expect(entrada.getAttribute('aria-describedby')).not.toContain(id));
  expect(boton.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(boton);
});

it('conserva una descripción de error añadida por el control y retira solo sus IDs al destruirse', async () => {
  const { fixture, entrada } = await preparar();
  entrada.setAttribute('aria-describedby', 'error-del-control');
  await vi.waitFor(() => expect(entrada.getAttribute('aria-describedby')).toContain('-marca'));
  expect(entrada.getAttribute('aria-describedby')).toContain('error-del-control');
  fixture.destroy();
  expect(entrada.getAttribute('aria-describedby')).toBe('error-del-control');
});
