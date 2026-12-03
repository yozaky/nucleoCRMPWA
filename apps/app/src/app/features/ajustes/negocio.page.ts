import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonAlert,
  IonButton,
  IonContent,
  IonInput,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  MONEDAS_NEGOCIO,
  monedaNegocioSchema,
  negocioEditarSchema,
  negocioPerfilSchema,
  type MonedaNegocio,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';

const RUTA = '/empresa/perfil';
type Perfil = ReturnType<typeof negocioPerfilSchema.parse>;
const CAMPOS = [
  { clave: 'nombre_comercial', etiqueta: 'Nombre comercial', tipo: 'text', requerido: true },
  { clave: 'razon_social', etiqueta: 'Razón social', tipo: 'text', requerido: false },
  { clave: 'correo', etiqueta: 'Correo del negocio', tipo: 'email', requerido: false },
  { clave: 'telefono', etiqueta: 'Teléfono del negocio', tipo: 'tel', requerido: false },
] as const;

@Component({
  selector: 'nu-negocio-ajustes',
  imports: [IonContent, IonButton, IonInput, IonAlert, IonSelect, IonSelectOption, RouterLink],
  styleUrl: './ajustes.css',
  styles: `
    form {
      display: grid;
      gap: var(--nu-space-12);
    }
    .logo {
      inline-size: 96px;
      block-size: 96px;
      object-fit: contain;
      border-radius: var(--oui-rc);
      background: var(--nu-surface-2);
    }
    .archivo {
      display: grid;
      gap: var(--nu-space-8);
      margin-block: var(--nu-space-12);
    }
    input[type='file'] {
      color: var(--nu-text);
      max-inline-size: 100%;
      min-block-size: 44px;
    }
  `,
  template: `
    <ion-content>
      <main class="ajustes">
        <p><a routerLink="/ajustes">Volver a ajustes</a></p>
        <h1>Negocio activo</h1>
        @if (cargando()) {
          <p role="status">Cargando datos del negocio…</p>
        }
        @if (!enLinea()) {
          <p role="status">Conéctate a internet para editar el negocio.</p>
        }
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
        @if (aviso()) {
          <p role="status">{{ aviso() }}</p>
        }
        @if (perfil(); as negocio) {
          <section class="mt-6" aria-labelledby="datos-negocio">
            <h2 id="datos-negocio">Datos del negocio</h2>
            <form (submit)="guardar($event)">
              @for (campo of campos; track campo.clave) {
                <ion-input
                  [label]="campo.etiqueta"
                  labelPlacement="stacked"
                  fill="outline"
                  [type]="campo.tipo"
                  [required]="campo.requerido"
                  [readonly]="!puedeEditar() || ocupado()"
                  [value]="formulario()[campo.clave]"
                  [helperText]="
                    campo.tipo === 'tel'
                      ? 'Incluye la clave del país, por ejemplo +525512345678.'
                      : ''
                  "
                  (ionInput)="capturar(campo.clave, $event.detail.value ?? '')"
                />
              }
              <ion-select
                label="Moneda predeterminada"
                labelPlacement="stacked"
                fill="outline"
                [value]="moneda()"
                [disabled]="!puedeEditar() || ocupado()"
                (ionChange)="elegirMoneda($event.detail.value)"
              >
                @for (m of monedas; track m) {
                  <ion-select-option [value]="m"
                    >{{ m }} · {{ nombresMoneda[m] }}</ion-select-option
                  >
                }
              </ion-select>
              <p class="ayuda m-0">
                Aplica a documentos nuevos. Las ventas anteriores conservan su moneda. Si cambias la
                moneda, revisa los precios del catálogo para las próximas ventas.
              </p>
              @if (puedeEditar()) {
                <div>
                  <ion-button type="submit" [disabled]="ocupado()">Guardar datos</ion-button>
                </div>
              }
            </form>
          </section>
          <section class="mt-6" aria-labelledby="logo-negocio">
            <h2 id="logo-negocio">Logo</h2>
            @if (imagen(); as url) {
              <img class="logo" [src]="url" [alt]="'Logo de ' + negocio.nombre_comercial" />
            } @else if (!negocio.logo_archivo_id) {
              <p>El negocio aún no tiene logo.</p>
            } @else {
              <p>El logo no está disponible en este momento.</p>
            }
            @if (puedeEditar()) {
              <label class="archivo"
                >Imagen del logo
                <input
                  type="file"
                  [disabled]="ocupado()"
                  accept="image/jpeg,image/png,image/webp"
                  (change)="elegirImagen($event)"
                />
              </label>
              <ion-button fill="outline" [disabled]="ocupado() || !archivo()" (click)="subir()"
                >Guardar logo</ion-button
              >
              @if (negocio.logo_archivo_id) {
                <ion-button id="quitar-logo" fill="clear" color="danger" [disabled]="ocupado()"
                  >Quitar logo</ion-button
                >
                <ion-alert
                  trigger="quitar-logo"
                  header="Quitar logo del negocio"
                  [buttons]="confirmacion"
                />
              }
            }
          </section>
        } @else if (error() && enLinea()) {
          <ion-button fill="outline" (click)="revision.update(siguiente)">Reintentar</ion-button>
        }
      </main>
    </ion-content>
  `,
})
export class NegocioAjustesPage {
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly destruccion = inject(DestroyRef);
  private readonly dispositivo = inject(DatosDispositivoService);
  readonly enLinea = inject(RedService).enLinea;
  private readonly empresa = computed(() => this.acceso.sesion()?.perfil.empresa.id);
  readonly campos = CAMPOS;
  readonly monedas = MONEDAS_NEGOCIO;
  readonly nombresMoneda = { MXN: 'Peso mexicano', USD: 'Dólar estadounidense', EUR: 'Euro' };
  readonly moneda = signal<MonedaNegocio>('MXN');
  readonly perfil = signal<Perfil | null>(null);
  readonly formulario = signal({
    nombre_comercial: '',
    razon_social: '',
    correo: '',
    telefono: '',
  });
  readonly imagen = signal<string | null>(null);
  readonly archivo = signal<File | null>(null);
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly revision = signal(0);
  readonly siguiente = (valor: number) => valor + 1;
  readonly puedeEditar = computed(
    () =>
      this.enLinea() && this.acceso.permite({ permiso: 'usuarios.administrar', escritura: true }),
  );
  readonly confirmacion = [
    { text: 'Cancelar', role: 'cancel' },
    { text: 'Quitar logo', role: 'destructive', handler: () => void this.cambiarLogo('DELETE') },
  ];

  constructor() {
    effect((limpiar) => {
      this.revision();
      const id = this.empresa();
      this.perfil.set(null);
      this.archivo.set(null);
      this.cargando.set(false);
      this.aviso.set('');
      if (!id || !this.enLinea()) return;
      this.cargando.set(true);
      this.error.set('');
      const consulta = this.api
        .request('GET', RUTA, negocioPerfilSchema, { silenciosa: true })
        .subscribe({
          next: (p) => {
            this.cargando.set(false);
            if (p.id === id) this.adoptar(p, true);
          },
          error: (e: unknown) => {
            this.cargando.set(false);
            this.error.set(e instanceof ApiError ? e.message : 'No se pudo cargar el perfil.');
          },
        });
      limpiar(() => consulta.unsubscribe());
    });
    effect((limpiar) => {
      const id = this.perfil()?.logo_archivo_id;
      this.imagen.set(null);
      if (!id || !this.enLinea()) return;
      let acceso: string | undefined;
      const consulta = this.api.blob(RUTA + '/logo').subscribe({
        next: (blob) => {
          acceso = URL.createObjectURL(blob);
          this.imagen.set(acceso);
        },
        error: () => this.imagen.set(null),
      });
      limpiar(() => {
        consulta.unsubscribe();
        if (acceso) URL.revokeObjectURL(acceso);
      });
    });
  }

  capturar(clave: (typeof CAMPOS)[number]['clave'], valor: string) {
    this.formulario.update((f) => ({ ...f, [clave]: valor }));
  }
  elegirMoneda(valor: unknown) {
    const m = monedaNegocioSchema.safeParse(valor);
    if (m.success) this.moneda.set(m.data);
  }

  async guardar(evento: Event) {
    evento.preventDefault();
    const actual = this.perfil();
    if (!actual || !this.puedeEditar() || this.ocupado()) return;
    const f = this.formulario();
    const entrada = negocioEditarSchema.safeParse({
      nombre_comercial: f.nombre_comercial.trim(),
      razon_social: f.razon_social.trim() || null,
      correo: f.correo.trim() || null,
      telefono: f.telefono.replace(/[\s()-]/g, '') || null,
      actualizado_en: actual.actualizado_en,
      moneda: this.moneda(),
    });
    if (!entrada.success) {
      this.error.set('Revisa el nombre comercial, el correo y el teléfono del negocio.');
      return;
    }
    await this.mutar('PATCH', RUTA, entrada.data);
  }

  elegirImagen(evento: Event) {
    const input = evento.target;
    if (input instanceof HTMLInputElement) this.archivo.set(input.files?.[0] ?? null);
  }

  subir() {
    return this.cambiarLogo('PUT');
  }

  private cambiarLogo(metodo: 'PUT' | 'DELETE') {
    const f = this.archivo();
    if (metodo === 'DELETE') return this.mutar(metodo, RUTA + '/logo');
    if (!f) return;
    const cuerpo = new FormData();
    cuerpo.append('imagen', f);
    return this.mutar(metodo, RUTA + '/logo', cuerpo);
  }

  private async mutar(metodo: 'PATCH' | 'PUT' | 'DELETE', ruta: string, body?: unknown) {
    const id = this.empresa();
    if (!id || !this.puedeEditar() || this.ocupado()) return;
    this.ocupado.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      const p = await firstValueFrom(
        this.api.request(metodo, ruta, negocioPerfilSchema, { body, silenciosa: true }),
      );
      if (p.id !== id || this.empresa() !== id || this.destruccion.destroyed) return;
      this.adoptar(p, metodo === 'PATCH');
      this.archivo.set(null);
      this.aviso.set(
        metodo === 'PATCH'
          ? 'Datos guardados.'
          : metodo === 'PUT'
            ? 'Logo guardado.'
            : 'Logo retirado.',
      );
    } catch (e: unknown) {
      if (this.empresa() === id)
        this.error.set(e instanceof ApiError ? e.message : 'No se pudieron guardar los cambios.');
    } finally {
      this.ocupado.set(false);
    }
  }

  private adoptar(p: Perfil, campos: boolean) {
    this.perfil.set(p);
    if (!campos) return;
    this.moneda.set(p.moneda);
    this.formulario.set({
      nombre_comercial: p.nombre_comercial,
      razon_social: p.razon_social ?? '',
      correo: p.correo ?? '',
      telefono: p.telefono ?? '',
    });
    const sesion = this.acceso.sesion();
    if (
      sesion?.perfil.empresa.id === p.id &&
      (sesion.perfil.empresa.nombre_comercial !== p.nombre_comercial ||
        sesion.perfil.empresa.moneda !== p.moneda)
    ) {
      const perfil = {
        ...sesion.perfil,
        empresa: {
          ...sesion.perfil.empresa,
          nombre_comercial: p.nombre_comercial,
          moneda: p.moneda,
        },
      };
      this.acceso.confirmar(perfil, sesion.suscripcion);
      const vigente = this.acceso.sesion();
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (this.acceso.sesion() === vigente) return datos.preparar(perfil, sesion.suscripcion);
          return undefined;
        })
        .catch(() => {
          /* La próxima sincronización revalida la copia del dispositivo. */
        });
    }
  }
}
