import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { IonButton, IonContent, IonSelect, IonSelectOption } from '@ionic/angular';
import type { importacionColumnasRespuestaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { PreferenciasService } from '../../core/preferencias.service.js';
import {
  ClienteImportaciones,
  ACCESO_IMPORTACIONES,
  type TipoImportacion,
} from './cliente-importaciones.js';
@Component({
  selector: 'nu-importaciones',
  imports: [IonButton, IonContent, IonSelect, IonSelectOption],
  templateUrl: './importaciones.page.html',
  styleUrl: './importaciones.page.css',
})
export class ImportacionesPage {
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  readonly preferencias = inject(PreferenciasService);
  private readonly api = inject(ApiClient);
  readonly tipo = signal<TipoImportacion>('clientes');
  readonly archivo = signal<File | null>(null);
  readonly columnas = signal<ReturnType<typeof importacionColumnasRespuestaSchema.parse> | null>(
    null,
  );
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly disponible = computed(
    () =>
      this.red.enLinea() &&
      this.preferencias.permiteDescargaAutomatica() &&
      this.acceso.permite(ACCESO_IMPORTACIONES),
  );
  private cliente = new ClienteImportaciones(
    this.acceso,
    this.api,
    this.red.enLinea,
    this.preferencias.permiteDescargaAutomatica,
  );
  private destruido = false;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
  }
  cambiarTipo(e: CustomEvent<{ value?: unknown }>) {
    if (this.ocupado()) return;
    const t = e.detail.value;
    if (t === 'clientes' || t === 'productos') {
      this.tipo.set(t);
      this.columnas.set(null);
      this.error.set('');
    }
  }
  elegir(e: Event) {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || this.ocupado()) return;
    this.columnas.set(null);
    this.archivo.set(null);
    this.error.set('');
    const f = input.files?.[0];
    if (!f) return;
    try {
      this.cliente.validarArchivo(f);
      this.archivo.set(f);
    } catch (e) {
      input.value = '';
      this.error.set(e instanceof Error ? e.message : 'Elige un archivo válido.');
    }
  }
  async revisar() {
    const f = this.archivo();
    if (!f || this.ocupado() || !this.disponible()) return;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const r = await this.cliente.inspeccionar(this.tipo(), f);
      if (!this.destruido) this.columnas.set(r);
    } catch (e) {
      if (!this.destruido) this.fallar(e);
    } finally {
      if (!this.destruido) this.ocupado.set(false);
    }
  }
  async descargar() {
    if (this.ocupado() || !this.disponible()) return;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const b = await this.cliente.plantilla(this.tipo());
      if (this.destruido) return;
      const url = URL.createObjectURL(b);
      const a = document.createElement('a');
      a.href = url;
      a.download = `plantilla-${this.tipo()}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      if (!this.destruido) this.fallar(e);
    } finally {
      if (!this.destruido) this.ocupado.set(false);
    }
  }
  private fallar(e: unknown) {
    this.error.set(
      e instanceof ApiError || e instanceof Error
        ? e.message
        : 'No se pudo transferir el archivo. Revisa la conexión y vuelve a intentar.',
    );
  }
  puedeSalir() {
    return !this.ocupado();
  }
}
