import { Component, computed, DestroyRef, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonAlert,
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonSkeletonText,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline, chevronBackOutline, imageOutline, trashOutline } from 'ionicons/icons';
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
import { ArchivoElegidoComponent } from '../../shared/archivo-elegido.component.js';

const RUTA = '/empresa/perfil';
type Perfil = ReturnType<typeof negocioPerfilSchema.parse>;
const CAMPOS = [
  {
    clave: 'nombre_comercial',
    etiqueta: 'Nombre comercial',
    tipo: 'text',
    autocomplete: 'organization',
    requerido: true,
  },
  {
    clave: 'razon_social',
    etiqueta: 'Razón social',
    tipo: 'text',
    autocomplete: 'off',
    requerido: false,
  },
  {
    clave: 'correo',
    etiqueta: 'Correo del negocio',
    tipo: 'email',
    autocomplete: 'email',
    requerido: false,
  },
  {
    clave: 'telefono',
    etiqueta: 'Teléfono del negocio',
    tipo: 'tel',
    autocomplete: 'tel',
    requerido: false,
  },
] as const;

@Component({
  selector: 'nu-negocio-ajustes',
  imports: [
    IonContent,
    IonButton,
    IonIcon,
    IonInput,
    IonAlert,
    IonSelect,
    IonSelectOption,
    IonSkeletonText,
    RouterLink,
    ArchivoElegidoComponent,
  ],
  styleUrls: ['./ajustes.css', './negocio.page.css'],
  template: `
    <ion-content>
      <main class="ajustes negocio nu-campos-tonales">
        <a class="regreso" routerLink="/ajustes">
          <ion-icon name="chevron-back-outline" aria-hidden="true" />
          Ajustes
        </a>
        <header class="negocio-titulo">
          <h1>Negocio activo</h1>
          @if (perfil(); as datos) {
            <p>{{ datos.nombre_comercial }}</p>
          }
        </header>
        @if (cargando()) {
          <div role="status" class="carga">
            <span class="sr-only">Cargando datos del negocio…</span>
            <ion-skeleton-text aria-hidden="true" />
          </div>
        }
        @if (!enLinea()) {
          <p class="mensaje" role="status">Conéctate a internet para editar el negocio.</p>
        }
        @if (error()) {
          <p class="mensaje mensaje-error" role="alert">{{ error() }}</p>
        }
        @if (aviso()) {
          <p class="mensaje mensaje-exito" role="status">{{ aviso() }}</p>
        }
        @if (perfil(); as negocio) {
          <div class="paneles">
            <section class="panel-negocio" aria-labelledby="datos-negocio">
              <h2 id="datos-negocio">Datos del negocio</h2>
              <form (submit)="guardar($event)">
                <div class="campos-negocio">
                  @for (campo of campos; track campo.clave) {
                    <ion-input
                      [label]="campo.etiqueta"
                      labelPlacement="stacked"
                      fill="outline"
                      [type]="campo.tipo"
                      [autocomplete]="campo.autocomplete"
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
                </div>
                <div class="preferencia-negocio">
                  <ion-select
                    label="Moneda predeterminada"
                    labelPlacement="stacked"
                    fill="outline"
                    [value]="moneda()"
                    [disabled]="!puedeEditar() || ocupado()"
                    aria-describedby="ayuda-moneda"
                    (ionChange)="elegirMoneda($event.detail.value)"
                  >
                    @for (m of monedas; track m) {
                      <ion-select-option [value]="m"
                        >{{ m }} · {{ nombresMoneda[m] }}</ion-select-option
                      >
                    }
                  </ion-select>
                  <p class="ayuda" id="ayuda-moneda">
                    Aplica a documentos nuevos. Las ventas anteriores conservan su moneda. Si
                    cambias la moneda, revisa los precios del catálogo para las próximas ventas.
                  </p>
                </div>
                @if (puedeEditar()) {
                  <div class="acciones-negocio">
                    <ion-button type="submit" [disabled]="ocupado()">
                      <ion-icon name="checkmark-outline" slot="start" aria-hidden="true" />
                      Guardar datos
                    </ion-button>
                  </div>
                }
              </form>
            </section>
            <section class="panel-negocio" aria-labelledby="logo-negocio">
              <h2 id="logo-negocio">Logo</h2>
              <div class="vista-logo">
                @if (imagen(); as url) {
                  <img
                    [src]="url"
                    [alt]="'Logo de ' + negocio.nombre_comercial"
                    width="96"
                    height="96"
                  />
                } @else {
                  <ion-icon name="image-outline" aria-hidden="true" />
                  <p>
                    {{
                      negocio.logo_archivo_id
                        ? 'El logo no está disponible en este momento.'
                        : 'El negocio aún no tiene logo.'
                    }}
                  </p>
                }
              </div>
              @if (puedeEditar()) {
                <nu-archivo-elegido
                  id="imagen-logo"
                  etiqueta="Imagen del logo"
                  aceptar="image/jpeg,image/png,image/webp"
                  [deshabilitado]="ocupado()"
                  (elegido)="archivo.set($event)"
                />
                <div class="acciones-negocio acciones-logo">
                  <ion-button fill="outline" [disabled]="ocupado() || !archivo()" (click)="subir()">
                    <ion-icon name="checkmark-outline" slot="start" aria-hidden="true" />
                    Guardar logo
                  </ion-button>
                  @if (negocio.logo_archivo_id) {
                    <ion-button id="quitar-logo" fill="clear" color="danger" [disabled]="ocupado()">
                      <ion-icon name="trash-outline" slot="start" aria-hidden="true" />
                      Quitar logo
                    </ion-button>
                    <ion-alert
                      trigger="quitar-logo"
                      header="Quitar logo del negocio"
                      [buttons]="confirmacion"
                    />
                  }
                </div>
              }
            </section>
          </div>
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
  private readonly selectorArchivo = viewChild(ArchivoElegidoComponent);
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
    addIcons({ checkmarkOutline, chevronBackOutline, imageOutline, trashOutline });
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
      this.selectorArchivo()?.quitar();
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
