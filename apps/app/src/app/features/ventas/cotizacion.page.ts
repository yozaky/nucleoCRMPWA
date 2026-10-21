import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import type { CotizacionDetalle } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ClienteCotizaciones, ESCRITURA_COTIZACIONES } from './cliente-cotizaciones.js';
import { CotizacionDetalleComponent } from './cotizacion-detalle.component.js';
@Component({
  selector: 'nu-cotizacion',
  imports: [RouterLink, IonButton, IonContent, EsqueletoListaComponent, CotizacionDetalleComponent],
  providers: [ClienteCotizaciones],
  template: `<ion-content
    ><main class="ventas">
      <a routerLink="/ventas/cotizaciones">Volver a cotizaciones</a>
      @if (cargando()) {
        <h1>Cotización</h1>
        <nu-esqueleto-lista [filas]="5" />
      } @else if (error()) {
        <h1>Cotización</h1>
        <p role="alert">{{ error() }}</p>
        <ion-button fill="outline" (click)="recargar()">Volver a intentar</ion-button>
      } @else if (datos(); as d) {
        <nu-cotizacion-detalle
          [cabecera]="d.cotizacion"
          [partidas]="d.partidas"
          [clienteNombre]="d.cliente_nombre"
        />
        @if (editar()) {
          <ion-button [routerLink]="['/ventas/cotizaciones', d.cotizacion.id, 'editar']"
            >Editar borrador</ion-button
          >
        }
        <a [routerLink]="['/clientes', d.cotizacion.cliente_id]">Consultar cliente</a
        ><ion-button fill="outline" (click)="recargar()">Actualizar cotización</ion-button>
      }
    </main></ion-content
  >`,
  styleUrl: './ventas.css',
})
export class CotizacionPage {
  readonly editar = computed(
    () =>
      this.datos()?.cotizacion.estado === 'borrador' &&
      this.datos()?.cotizacion.creado_por === this.acceso.sesion()?.perfil.membresia.id &&
      this.acceso.permite(ESCRITURA_COTIZACIONES) &&
      this.red.enLinea(),
  );
  readonly id = input.required<string>();
  private readonly cliente = inject(ClienteCotizaciones);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly datos = signal<CotizacionDetalle | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  constructor() {
    effect((limpiar) => {
      const id = this.id();
      this.revision();
      this.acceso.sesion();
      this.acceso.local();
      this.red.enLinea();
      let vigente = true;
      this.datos.set(null);
      this.cargando.set(true);
      this.error.set('');
      void Promise.resolve()
        .then(() => this.cliente.consultar(id))
        .then((d) => {
          if (vigente) this.datos.set(d);
        })
        .catch((e) => {
          if (vigente)
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo abrir la cotización. Revisa el enlace o vuelve a intentar.',
            );
        })
        .finally(() => {
          if (vigente) this.cargando.set(false);
        });
      limpiar(() => {
        vigente = false;
      });
    });
  }
  ionViewWillEnter() {
    this.recargar();
  }
  recargar() {
    this.revision.update((n) => n + 1);
  }
}
