import { Component, input, output } from '@angular/core';
import { IonModal } from '@ionic/angular';
import type { ArchivoPdf } from './archivo-pdf.js';
import { LectorPdfComponent } from './lector-pdf.component.js';
@Component({
  selector: 'nu-pdf-vista',
  imports: [IonModal, LectorPdfComponent],
  template: `@if (archivo(); as a) {
    <ion-modal
      #modal
      [isOpen]="true"
      aria-label="Vista previa de documento PDF"
      (didDismiss)="cerrar.emit()"
      ><ng-template><nu-lector-pdf [archivo]="a" (cerrar)="modal.dismiss()" /></ng-template
    ></ion-modal>
  }`,
  styles: [
    `
      ion-modal {
        --width: min(100%, 960px);
        --height: 95%;
        --border-radius: 8px;
      }
    `,
  ],
})
export class PdfVistaComponent {
  readonly archivo = input<ArchivoPdf | null>(null);
  readonly cerrar = output<void>();
}
