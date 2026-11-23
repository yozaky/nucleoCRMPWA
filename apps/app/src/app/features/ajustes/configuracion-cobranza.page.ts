import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonInput } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { configuracionCobranzaEntradaSchema, configuracionCobranzaRespuestaSchema } from 'shared';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';

type Configuracion = ReturnType<typeof configuracionCobranzaRespuestaSchema.parse>;
const CONSULTAR = { permiso: 'plan.administrar', capacidad: 'ventas', consulta: true } as const;
const EDITAR = { ...CONSULTAR, escritura: true } as const;
export function entradaConfiguracion(c: Configuracion, dias: string, hora: string) {
  const partes = dias.trim() ? dias.split(',').map((d) => d.trim()) : [];
  if (partes.some((d) => !/^-?\d+$/.test(d))) return null;
  const r = configuracionCobranzaEntradaSchema.safeParse({
    version: c.version,
    dias_recordatorio: partes.map(Number),
    hora_aviso: /^\d{2}:\d{2}$/.test(hora) ? hora + ':00' : hora,
    notificar_push: c.notificar_push,
  });
  return r.success ? r.data : null;
}
@Component({
  selector: 'nu-configuracion-cobranza',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonInput,
    EsqueletoListaComponent,
    CampoComponent,
    ControlCampoDirective,
  ],
  styleUrl: './administracion.css',
  styles: `
    form {
      max-inline-size: 40rem;
      display: grid;
      gap: var(--nu-space-24);
    }
    .zona {
      margin: 0 0 var(--nu-space-24);
    }
    .validacion {
      color: var(--nu-danger);
      margin: var(--nu-space-8) 0 0;
    }
    .acciones {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-16);
    }
  `,
  template: `<ion-content
    ><main class="administracion">
      <header>
        <div>
          <a routerLink="/ajustes">Volver a Ajustes</a>
          <h1>{{ textos.recordatorios }}</h1>
          <p class="ayuda">Elige cuándo preparar los avisos de tus notas pendientes.</p>
        </div>
      </header>
      @if (!red.enLinea()) {
        <p role="status" class="aviso">Conéctate para consultar y guardar la configuración.</p>
      }
      @if (cargando()) {
        <nu-esqueleto-lista />
      }
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      @if (aviso()) {
        <p class="aviso" role="status">{{ aviso() }}</p>
      }
      @if (datos(); as c) {
        <p class="zona">Horario del negocio: {{ c.zona_horaria }}</p>
        <form (submit)="$event.preventDefault(); guardar()" novalidate>
          <nu-campo
            nombre="Días del recordatorio"
            ayuda="Separa con comas hasta 32 días distintos, de -365 a 365. Usa un número negativo antes del vencimiento, 0 el día del vencimiento y un número positivo después."
            ejemplo="-3, 0, 7"
          >
            <ion-input
              nuControl
              label="Días del recordatorio"
              labelPlacement="stacked"
              fill="outline"
              [value]="dias()"
              [disabled]="!puedeEditar() || guardando()"
              [maxlength]="200"
              helperText="Deja el campo vacío para suspender los recordatorios nuevos."
              (ionInput)="dias.set($event.detail.value ?? ''); tocado.set(false)"
              (ionBlur)="tocado.set(true)"
            />
          </nu-campo>
          <nu-campo
            nombre="Hora del aviso"
            [obligatorio]="true"
            [ayuda]="
              'Se usa el horario del negocio (' +
              c.zona_horaria +
              '), incluso si tu dispositivo está en otra zona.'
            "
            ejemplo="09:00 para preparar los avisos a las 9 de la mañana."
          >
            <ion-input
              nuControl
              label="Hora del aviso"
              labelPlacement="stacked"
              fill="outline"
              type="time"
              [required]="true"
              [value]="hora()"
              [disabled]="!puedeEditar() || guardando()"
              (ionInput)="hora.set($event.detail.value ?? ''); tocado.set(false)"
              (ionBlur)="tocado.set(true)"
            />
          </nu-campo>
          @if (tocado() && !entrada()) {
            <p class="validacion" role="alert">
              Revisa los días, sin repetirlos, y escribe una hora válida.
            </p>
          }
          <p class="ayuda">
            Los avisos preparan un mensaje. Tú decides cuándo enviarlo por WhatsApp.
          </p>
          @if (!puedeEditar()) {
            <p role="status">La configuración está disponible solo para consulta.</p>
          }
          <div class="acciones">
            <ion-button
              type="submit"
              [disabled]="!puedeEditar() || guardando() || requiereConsulta()"
              >{{ guardando() ? 'Guardando…' : 'Guardar configuración' }}</ion-button
            >
            <ion-button
              fill="outline"
              [disabled]="cargando() || guardando() || !puedeConsultar()"
              (click)="actualizar()"
              >Volver a consultar</ion-button
            >
          </div>
        </form>
      } @else if (!cargando()) {
        <ion-button fill="outline" [disabled]="!puedeConsultar()" (click)="actualizar()"
          >Consultar configuración</ion-button
        >
      }
    </main></ion-content
  >`,
})
export class ConfiguracionCobranzaPage {
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  readonly datos = signal<Configuracion | null>(null);
  readonly dias = signal('');
  readonly hora = signal('');
  readonly tocado = signal(false);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly requiereConsulta = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  private readonly activa = signal(true);
  private readonly revision = signal(0);
  private destruido = false;
  readonly puedeConsultar = computed(
    () =>
      this.activa() &&
      this.red.enLinea() &&
      !!this.acceso.sesion() &&
      this.acceso.permite(CONSULTAR),
  );
  readonly puedeEditar = computed(() => this.puedeConsultar() && this.acceso.permite(EDITAR));
  readonly entrada = computed(() => {
    const c = this.datos();
    return c ? entradaConfiguracion(c, this.dias(), this.hora()) : null;
  });
  private readonly contexto = computed(() =>
    JSON.stringify([this.acceso.sesion(), this.red.enLinea(), this.activa(), this.revision()]),
  );
  constructor() {
    const eventos = inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationStart) this.activa.set(false);
    });
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      eventos.unsubscribe();
    });
    effect((limpiar) => {
      const contexto = this.contexto();
      this.datos.set(null);
      this.dias.set('');
      this.hora.set('');
      this.error.set('');
      this.aviso.set('');
      this.cargando.set(false);
      this.guardando.set(false);
      this.requiereConsulta.set(false);
      if (!this.puedeConsultar()) return;
      this.cargando.set(true);
      const s = this.api
        .request('GET', '/cobranza/configuracion', configuracionCobranzaRespuestaSchema, {
          silenciosa: true,
        })
        .subscribe({
          next: (c) => {
            if (contexto !== this.contexto() || this.destruido) return;
            this.cargando.set(false);
            if (c.empresa_id !== this.acceso.sesion()?.perfil.empresa.id) {
              this.error.set(
                'La configuración no corresponde a este negocio. Actualiza tu sesión.',
              );
              return;
            }
            this.adoptar(c);
          },
          error: (e: unknown) => {
            if (contexto !== this.contexto() || this.destruido) return;
            this.cargando.set(false);
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo consultar la configuración. Vuelve a intentar.',
            );
          },
        });
      limpiar(() => s.unsubscribe());
    });
  }
  ionViewWillEnter() {
    this.activa.set(true);
    this.actualizar();
  }
  ionViewWillLeave() {
    this.activa.set(false);
  }
  actualizar() {
    this.revision.update((v) => v + 1);
  }
  private adoptar(c: Configuracion) {
    this.datos.set(c);
    this.dias.set(c.dias_recordatorio.join(', '));
    this.hora.set(c.hora_aviso.slice(0, 5));
    this.tocado.set(false);
  }
  async guardar() {
    this.tocado.set(true);
    const body = this.entrada(),
      anterior = this.datos();
    if (!body || !anterior || !this.puedeEditar() || this.guardando() || this.requiereConsulta())
      return;
    const contexto = this.contexto(),
      vigente = () => !this.destruido && contexto === this.contexto() && this.puedeEditar();
    this.guardando.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      const c = await firstValueFrom(
        this.api.request('PUT', '/cobranza/configuracion', configuracionCobranzaRespuestaSchema, {
          body,
          silenciosa: true,
        }),
      );
      if (!vigente()) return;
      if (
        c.id !== anterior.id ||
        c.empresa_id !== anterior.empresa_id ||
        c.version !== anterior.version + 1
      )
        throw new Error('Respuesta distinta.');
      this.adoptar(c);
      this.aviso.set('Configuración guardada.');
    } catch (e: unknown) {
      if (vigente()) this.requiereConsulta.set(true);
      if (vigente())
        this.error.set(
          e instanceof ApiError && e.code === 'VERSION_CONFLICT'
            ? 'La configuración cambió. Vuelve a consultarla antes de guardar.'
            : 'No se pudo confirmar el cambio. Vuelve a consultar antes de intentar guardar.',
        );
    } finally {
      if (vigente()) this.guardando.set(false);
    }
  }
}
