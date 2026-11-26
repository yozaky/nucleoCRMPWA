import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArchivoElegidoComponent } from './archivo-elegido.component.js';

@Component({
  imports: [ArchivoElegidoComponent],
  template: '<nu-archivo-elegido id="archivo-prueba" etiqueta="Archivo opcional" />',
})
class CapturaArchivoPrueba {}

afterEach(() => TestBed.resetTestingModule());

describe('selección de archivo desde el primer uso', () => {
  async function preparar() {
    TestBed.configureTestingModule({ imports: [CapturaArchivoPrueba] });
    const fixture = TestBed.createComponent(CapturaArchivoPrueba);
    await fixture.whenStable();
    const elemento: HTMLElement = fixture.nativeElement;
    const entrada = elemento.querySelector('input');
    const boton = elemento.querySelector('button');
    if (!entrada || !boton) throw new Error('Faltan los controles de archivo.');
    return { elemento, entrada, boton };
  }

  it('abre el input nativo al pulsar Elegir archivo sin selección previa', async () => {
    const { entrada, boton } = await preparar();
    const abrir = vi.spyOn(entrada, 'click').mockImplementation(() => {});
    boton.click();
    expect(abrir).toHaveBeenCalledOnce();
  });

  it('asocia la etiqueta al input y mantiene un solo identificador en el DOM', async () => {
    const { elemento, entrada } = await preparar();
    expect(elemento.querySelectorAll('#archivo-prueba')).toHaveLength(1);
    expect(elemento.querySelector('label')?.control).toBe(entrada);
  });
});
