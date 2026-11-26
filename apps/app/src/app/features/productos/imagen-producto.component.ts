import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { IonButton } from '@ionic/angular';
import { ArchivoElegidoComponent } from '../../shared/archivo-elegido.component.js';
import { firstValueFrom } from 'rxjs';
import type { ProductoRespuesta } from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import { PreferenciasService } from '../../core/preferencias.service.js';
import { ACCESO_CATALOGO, EditorProductos } from '../../data/editor-productos.js';
import { comprimirImagen } from './comprimir-imagen.js';
@Component({
  selector: 'nu-imagen-producto',
  imports: [IonButton, ArchivoElegidoComponent],
  template: `<section aria-labelledby="titulo-imagen">
    <h2 id="titulo-imagen">Imagen del producto</h2>
    <p>JPEG, PNG o WebP. Se reducirá a 1024 px y hasta 150 KB antes de enviarla.</p>
    @if (!preferencias.permiteDescargaAutomatica()) {
      <p>Modo ahorro de datos: conecta Wi-Fi o desactívalo en Ajustes para transferir imágenes.</p>
    }
    @if (url(); as src) {
      <img [src]="src" alt="Imagen del producto" width="200" height="200" loading="lazy" />
    }
    <nu-archivo-elegido
      id="imagen-producto"
      etiqueta="Elegir imagen"
      aceptar="image/jpeg,image/png,image/webp"
      [deshabilitado]="ocupado() || !permite()"
      (elegido)="elegir($event)"
    />
    @if (archivo()) {
      <p role="status">Imagen preparada. {{ tamano() }} KB.</p>
      @if (!producto()) {
        <p>Guarda primero los datos del producto y después sube la imagen.</p>
      }
      <ion-button
        fill="outline"
        [disabled]="!producto() || !permite() || ocupado()"
        (click)="subir()"
        >{{ ocupado() ? 'Subiendo…' : 'Subir imagen' }}</ion-button
      >
      <ion-button fill="clear" [disabled]="ocupado() || bloqueada()" (click)="quitar()"
        >Quitar selección</ion-button
      >
    }
    @if (mensaje()) {
      <p role="status">{{ mensaje() }}</p>
    }
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
  </section>`,
  styles: `
    :host {
      display: block;
      margin-block: var(--nu-space-24);
      padding: var(--nu-space-16);
      border: 1px solid var(--nu-border);
      border-radius: 8px;
      background: var(--nu-surface);
    }
    h2 {
      margin-block: 0;
      font-size: var(--nu-font-18);
      font-weight: var(--nu-font-semibold);
    }
    p {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    img {
      display: block;
      object-fit: contain;
      max-width: 100%;
      border-radius: 6px;
      border: 1px solid var(--nu-border);
      margin-bottom: var(--nu-space-16);
    }
    label {
      display: block;
      margin-block: var(--nu-space-8);
    }
    input {
      display: block;
      max-width: 100%;
      min-height: 48px;
    }
    input::file-selector-button {
      min-height: 44px;
    }
    [role='alert'] {
      color: var(--nu-danger);
    }
  `,
})
export class ImagenProductoComponent {
  readonly bloqueada = input(false);
  readonly producto = input<ProductoRespuesta | null>(null);
  readonly guardada = output<ProductoRespuesta>();
  readonly pendiente = output<boolean>();
  readonly trabajando = output<boolean>();
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly datos = inject(DatosDispositivoService);
  private readonly red = inject(RedService);
  private readonly sync = inject(SyncService);
  readonly preferencias = inject(PreferenciasService);
  readonly permite = computed(
    () =>
      !this.bloqueada() &&
      this.red.enLinea() &&
      this.preferencias.permiteDescargaAutomatica() &&
      this.acceso.permite(ACCESO_CATALOGO),
  );
  readonly archivo = signal<File | null>(null);
  readonly ocupado = signal(false);
  readonly url = signal('');
  readonly error = signal('');
  readonly mensaje = signal('');
  readonly tamano = computed(() => Math.ceil((this.archivo()?.size ?? 0) / 1024));
  private revision = 0;
  private destruido = false;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.revision++;
      this.retirarUrl();
    });
    effect((limpiar) => {
      const producto = this.producto();
      const permiso = this.permite();
      let vigente = true;
      limpiar(() => {
        vigente = false;
      });
      if (!permiso) {
        this.retirarUrl();
        return;
      }
      const archivo = this.archivo();
      if (archivo) {
        if (!untracked(this.url)) this.url.set(URL.createObjectURL(archivo));
        return;
      }
      if (!producto?.imagen_archivo_id) return;
      void firstValueFrom(
        this.api.blob(`/productos/${producto.id}/imagen`, { variante: 'miniatura' }),
      )
        .then((blob) => {
          if (vigente && !this.destruido && !this.archivo()) {
            this.retirarUrl();
            this.url.set(URL.createObjectURL(blob));
          }
        })
        .catch(() => {
          if (vigente && !this.destruido)
            this.error.set(
              'No se pudo cargar la imagen privada. Vuelve a abrir el producto con conexión.',
            );
        });
    });
  }
  private retirarUrl() {
    const u = untracked(this.url);
    if (u) URL.revokeObjectURL(u);
    this.url.set('');
  }
  private ocupar(v: boolean) {
    this.ocupado.set(v);
    this.trabajando.emit(v);
  }
  async elegir(seleccion: File | null) {
    if (!seleccion || this.ocupado() || !this.permite()) return;
    const revision = ++this.revision;
    this.ocupar(true);
    this.error.set('');
    this.mensaje.set('');
    try {
      const f = await comprimirImagen(seleccion);
      if (this.destruido || revision !== this.revision || !this.permite()) return;
      this.retirarUrl();
      this.archivo.set(f);
      this.url.set(URL.createObjectURL(f));
      this.pendiente.emit(true);
    } catch (e) {
      if (!this.destruido)
        this.error.set(e instanceof Error ? e.message : 'No se pudo preparar la imagen.');
    } finally {
      if (!this.destruido) this.ocupar(false);
    }
  }
  quitar() {
    this.revision++;
    this.archivo.set(null);
    this.retirarUrl();
    this.pendiente.emit(false);
    this.mensaje.set('');
  }
  async subir() {
    const p = this.producto();
    const f = this.archivo();
    if (!p || !f || !this.permite() || this.ocupado()) return;
    this.ocupar(true);
    this.error.set('');
    try {
      const editor = new EditorProductos(
        await this.datos.abrir(),
        this.acceso,
        this.api,
        this.red.enLinea,
      );
      const guardado = await editor.cargarImagen(p, f);
      if (this.destruido) return;
      this.archivo.set(null);
      this.pendiente.emit(false);
      this.guardada.emit(guardado);
      this.mensaje.set('Imagen guardada.');
      this.sync.sincronizarAhora();
    } catch (e) {
      if (!this.destruido)
        this.error.set(
          e instanceof ApiError && e.code === 'VERSION_CONFLICT'
            ? 'El producto cambió. Vuelve al catálogo y ábrelo otra vez antes de subir la imagen.'
            : e instanceof ApiError
              ? e.message
              : 'No se pudo subir la imagen. Los datos del producto ya guardados se conservan. Revisa el catálogo antes de repetir.',
        );
    } finally {
      if (!this.destruido) this.ocupar(false);
    }
  }
}
