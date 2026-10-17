import { Component, inject, signal } from '@angular/core';
import { IonButton, IonContent } from '@ionic/angular';
import { authMeRespuestaSchema } from 'shared';
import { ApiClient } from '../core/api-client.js';
import { ApiError } from '../core/api-error.js';
import { AvisosService } from '../core/avisos.service.js';

@Component({
  selector: 'nu-dev-http',
  imports: [IonContent, IonButton],
  template: `<ion-content
    ><div class="contenido">
      <h1>Conexión y sesión</h1>
      <p>Vista de desarrollo para comprobar el cliente HTTP y los avisos.</p>
      <ion-button (click)="consultar()">Consultar acceso</ion-button>
      <div class="acciones">
        <ion-button fill="outline" (click)="mostrarConflicto()">Mostrar conflicto</ion-button>
        <ion-button fill="outline" (click)="mostrarActualizacion()"
          >Mostrar actualización</ion-button
        >
      </div>
      <p aria-live="polite">{{ resultado() }}</p>
    </div></ion-content
  >`,
  styles: `
    .contenido {
      padding: var(--nu-space-24);
      max-width: 48rem;
    }
    h1 {
      margin: 0 0 var(--nu-space-16);
    }
    p {
      margin: 0 0 var(--nu-space-24);
    }
    .acciones {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-8);
      margin: var(--nu-space-16) 0;
    }
  `,
})
export class HttpPage {
  private readonly api = inject(ApiClient);
  private readonly avisos = inject(AvisosService);
  readonly resultado = signal('Sin consulta.');
  consultar(): void {
    this.api.request('GET', '/me', authMeRespuestaSchema).subscribe({
      next: () => this.resultado.set('Acceso consultado.'),
      error: () => this.resultado.set('No se pudo consultar el acceso.'),
    });
  }
  mostrarConflicto(): void {
    this.avisos.mostrar(
      new ApiError(
        409,
        'VERSION_CONFLICT',
        'El registro cambió. Actualiza los datos antes de volver a guardar.',
      ),
    );
  }
  mostrarActualizacion(): void {
    this.avisos.mostrar(
      new ApiError(426, 'ACTUALIZAR_APP', 'Actualiza la aplicación para continuar.'),
    );
  }
}
