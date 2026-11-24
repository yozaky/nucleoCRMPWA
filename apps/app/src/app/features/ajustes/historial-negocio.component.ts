import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Capacitor } from '@capacitor/core';
import { IonButton, IonItem, IonLabel, IonList, IonSelect, IonSelectOption } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  exportacionSchema,
  historialNegocioConsultaSchema,
  historialNegocioRespuestaSchema,
  tiposHistorialNegocio,
  type HistorialNegocioConsulta,
  type HistorialNegocioRespuesta,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { compartirExportacionNativa, NOMBRE_EXPORTACION_NEGOCIO } from '../../core/pdf-nativo.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';

@Component({
  selector: 'nu-historial-negocio',
  imports: [
    IonButton,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    EsqueletoListaComponent,
  ],
  template: `
    <section aria-labelledby="historial-negocio-titulo">
      <header>
        <div>
          <h2 id="historial-negocio-titulo">Historial del negocio</h2>
          <p class="ayuda">Consulta tus registros o guarda una copia con su detalle en JSON.</p>
        </div>
        <ion-button [disabled]="exportando()" (click)="descargar()">
          {{ exportando() ? 'Preparando archivo' : nativo ? 'Compartir datos' : 'Descargar datos' }}
        </ion-button>
      </header>
      @if (errorDescarga()) {
        <p class="error" role="alert">{{ errorDescarga() }}</p>
      } @else if (mensajeDescarga()) {
        <p class="ayuda" role="status">{{ mensajeDescarga() }}</p>
      }
      <ion-select
        label="Tipo de registro"
        labelPlacement="stacked"
        fill="outline"
        interface="popover"
        [value]="consulta().tipo"
        (ionChange)="cambiarTipo($event.detail.value)"
      >
        @for (tipo of tipos; track tipo) {
          <ion-select-option [value]="tipo">{{ nombres[tipo] }}</ion-select-option>
        }
      </ion-select>
      @if (filas().length) {
        <ion-list lines="full" [attr.aria-label]="nombres[consulta().tipo]">
          @for (fila of filas(); track fila.id) {
            <ion-item>
              <ion-label class="ion-text-wrap">
                <strong>{{ fila.titulo }}</strong>
                <p>
                  @if (fila.detalle) {
                    {{ fila.detalle }} ·
                  }
                  <time [attr.datetime]="fila.fecha">{{ formatearFecha(fila.fecha) }}</time>
                </p>
              </ion-label>
            </ion-item>
          }
        </ion-list>
      }
      @if (cargando()) {
        <nu-esqueleto-lista />
      } @else if (errorConsulta()) {
        <p class="error" role="alert">{{ errorConsulta() }}</p>
        <ion-button fill="outline" (click)="reintentar()">Reintentar consulta</ion-button>
      } @else if (!filas().length) {
        <p class="ayuda" role="status">Todavía no hay registros de este tipo.</p>
      } @else if (siguiente(); as cursor) {
        <ion-button fill="outline" (click)="consultarPagina(cursor)">Ver más registros</ion-button>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
      margin-block-end: var(--nu-space-24);
    }
    section {
      padding: var(--nu-space-16);
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--nu-radius-panel);
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: start;
      flex-wrap: wrap;
      gap: var(--nu-space-12);
      margin-block-end: var(--nu-space-16);
    }
    h2 {
      margin: 0 0 var(--nu-space-4);
      scroll-margin-block-start: var(--nu-space-32);
      font-size: var(--nu-font-18);
      line-height: 1.25;
      font-weight: var(--nu-font-semibold);
    }
    .ayuda,
    .error {
      margin: 0;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .error {
      margin-block: var(--nu-space-8);
      color: var(--nu-danger);
    }
    ion-button {
      margin: 0;
      min-block-size: 44px;
    }
    ion-select {
      margin-block-end: var(--nu-space-8);
      min-block-size: 48px;
      max-inline-size: 320px;
    }
    @media (prefers-reduced-motion: reduce) {
      ion-select::part(label) {
        transition: none;
      }
    }
    ion-list {
      padding: 0;
      margin-block-end: var(--nu-space-8);
    }
    ion-item {
      --min-height: 44px;
      --padding-start: 0;
      --inner-padding-end: 0;
    }
    strong {
      font-weight: var(--nu-font-semibold);
      overflow-wrap: anywhere;
    }
  `,
})
export class HistorialNegocioComponent {
  private readonly acceso = inject(AccesoService);
  private readonly api = inject(ApiClient);
  private readonly destruir = inject(DestroyRef);
  private readonly revision = signal(0);
  readonly zonaHoraria = input.required<string>();
  readonly consulta = signal<HistorialNegocioConsulta>({ tipo: 'clientes' });
  readonly filas = signal<HistorialNegocioRespuesta['datos']>([]);
  readonly siguiente = signal<string | null>(null);
  readonly cargando = signal(true);
  readonly exportando = signal(false);
  readonly errorConsulta = signal('');
  readonly errorDescarga = signal('');
  readonly mensajeDescarga = signal('');
  readonly tipos = tiposHistorialNegocio;
  readonly nativo = Capacitor.isNativePlatform();
  readonly nombres: Record<HistorialNegocioConsulta['tipo'], string> = {
    clientes: 'Clientes',
    productos: 'Productos',
    cotizaciones: 'Cotizaciones',
    pedidos: 'Pedidos',
    notas_venta: 'Notas de venta',
    pagos: 'Cobros',
    movimientos_inventario: 'Movimientos de inventario',
    oportunidades: 'Posibles ventas',
    tareas: 'Tareas',
    notas: 'Notas de clientes',
    actividades: 'Actividades',
  };
  private readonly fecha = computed(
    () => new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: this.zonaHoraria() }),
  );

  constructor() {
    effect((limpiar) => {
      const consulta = this.consulta();
      const sesion = this.acceso.sesion();
      this.revision();
      if (!sesion) return;
      this.cargando.set(true);
      this.errorConsulta.set('');
      if (!consulta.cursor) this.filas.set([]);
      const peticion = this.api
        .request('GET', '/exportaciones/historial', historialNegocioRespuestaSchema, {
          params: consulta.cursor
            ? { tipo: consulta.tipo, cursor: consulta.cursor }
            : { tipo: consulta.tipo },
          silenciosa: true,
        })
        .subscribe({
          next: (pagina) => {
            if (this.acceso.sesion() !== sesion) return;
            this.filas.update((filas) => [...filas, ...pagina.datos]);
            this.siguiente.set(pagina.siguiente_cursor);
            this.cargando.set(false);
          },
          error: (e: unknown) => {
            if (this.acceso.sesion() !== sesion) return;
            this.errorConsulta.set(
              e instanceof ApiError ? e.message : 'No se pudo consultar el historial.',
            );
            this.cargando.set(false);
          },
        });
      limpiar(() => peticion.unsubscribe());
    });
  }

  cambiarTipo(tipo: unknown): void {
    const consulta = historialNegocioConsultaSchema.safeParse({ tipo });
    if (consulta.success) this.consulta.set(consulta.data);
  }

  consultarPagina(cursor: string): void {
    this.consulta.update((consulta) => ({ ...consulta, cursor }));
  }

  reintentar(): void {
    this.revision.update((numero) => numero + 1);
  }

  formatearFecha(valor: string): string {
    return this.fecha().format(new Date(valor));
  }

  async descargar(): Promise<void> {
    const sesion = this.acceso.sesion();
    if (!sesion || this.exportando()) return;
    this.errorDescarga.set('');
    this.mensajeDescarga.set('');
    this.exportando.set(true);
    const vigente = () => !this.destruir.destroyed && this.acceso.sesion() === sesion;
    try {
      const copia = await firstValueFrom(
        this.api
          .request('POST', '/exportaciones', exportacionSchema, {
            body: { tipo: 'empresa_completa' },
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destruir)),
      );
      if (!vigente()) return;
      if (copia.empresa_id !== sesion.perfil.empresa.id)
        throw new ApiError(502, 'RESPUESTA_INVALIDA', 'La copia no corresponde a tu negocio.');
      const archivo = await firstValueFrom(
        this.api
          .blob(`/exportaciones/${copia.id}/descarga`)
          .pipe(takeUntilDestroyed(this.destruir)),
      );
      if (!vigente()) return;
      if (this.nativo) {
        const resultado = await compartirExportacionNativa(archivo, vigente);
        if (vigente() && resultado === 'compartido')
          this.mensajeDescarga.set('La copia está lista en la aplicación que elegiste.');
        return;
      }
      const url = URL.createObjectURL(archivo);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = NOMBRE_EXPORTACION_NEGOCIO;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.mensajeDescarga.set('La copia está lista. Revisa las descargas del navegador.');
    } catch (e) {
      if (vigente())
        this.errorDescarga.set(
          e instanceof ApiError ? e.message : 'No se pudo preparar la copia. Vuelve a intentar.',
        );
    } finally {
      if (!this.destruir.destroyed) this.exportando.set(false);
    }
  }
}
