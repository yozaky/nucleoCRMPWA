import { Component, computed, effect, inject, isDevMode, signal } from '@angular/core';
import { ScrollingModule } from '@angular/cdk/scrolling';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, chevronUpOutline, downloadOutline } from 'ionicons/icons';
import { CICLOS_CLIENTE, type Cliente } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { PreparacionCrm } from '../../core/preparacion-crm.js';
import {
  ListaClientes,
  type ClienteLista,
  type OrdenClientes,
  type PaginaClientes,
} from '../../data/lista-clientes.js';
import { AvatarInicialesComponent } from '../../shared/avatar-iniciales.component.js';
import { ClientesInactivosComponent } from './clientes-inactivos.component.js';
import { TopClientesCrmComponent } from './top-clientes-crm.component.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { descargarCsv } from '../../shared/exportar-csv.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { ModalFormularioService } from '../../shared/modal-formulario.service.js';
import { MotionEntradaDirective } from '../../shared/motion-ui.js';
import { VacioComponent } from '../../shared/vacio.component.js';
import { VistaTabla } from '../../shared/vista-tabla.js';

@Component({
  selector: 'nu-clientes',
  imports: [
    ScrollingModule,
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    AvatarInicialesComponent,
    ClientesInactivosComponent,
    TopClientesCrmComponent,
    EsqueletoListaComponent,
    ImporteComponent,
    MotionEntradaDirective,
    VacioComponent,
  ],
  templateUrl: './clientes.page.html',
  styleUrl: './clientes.page.css',
})
export class ClientesPage {
  readonly tabla = inject(VistaTabla).visible;
  readonly acceso = inject(AccesoService);
  readonly modales = inject(ModalFormularioService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly red = inject(RedService);
  private readonly recursos = inject(PreparacionCrm);
  readonly busqueda = signal('');
  readonly ciclo = signal<Cliente['ciclo'] | ''>('');
  readonly orden = signal<OrdenClientes>('nombre-asc');
  readonly cursores = signal<readonly (ClienteLista | null)[]>([null]);
  readonly pagina = signal<PaginaClientes | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly etapas = { prospecto: 'Prospecto', cliente: 'Cliente', inactivo: 'Inactivo' };
  readonly caja = computed(
    () =>
      (this.acceso.sesion()?.perfil.membresia.rol ?? this.acceso.local()?.membresia.rol) ===
      'caja_almacen',
  );
  readonly filtrando = computed(() => !!this.busqueda().trim() || !!this.ciclo());
  readonly puedeExportar = computed(() =>
    this.acceso.permite({ permiso: 'datos.exportar', consulta: true }),
  );
  readonly resumen = computed(() => {
    const total = this.pagina()?.total ?? 0;
    return `${total} ${total === 1 ? 'cliente encontrado' : 'clientes encontrados'}`;
  });

  constructor() {
    addIcons({ chevronDownOutline, chevronUpOutline, downloadOutline });
    effect(() => {
      if (
        !this.red.enLinea() ||
        !this.acceso.permite({ capacidad: 'crm', permiso: 'clientes.ver', consulta: true })
      )
        return;
      // Solo el CRM autorizado: prepara la primera apertura de sus vistas sin red.
      void import('./cliente-detalle.page.js').catch(() => {});
      if (!isDevMode()) void this.recursos.preparar().catch(() => {});
      if (this.acceso.permite({ capacidad: 'crm', permiso: 'clientes.editar', escritura: true }))
        void import('./cliente-formulario.page.js').catch(() => {});
    });
    effect((limpiar) => {
      this.acceso.sesion();
      this.acceso.local();
      const consulta = {
        busqueda: this.busqueda(),
        ciclo: this.caja() ? ('' as const) : this.ciclo(),
        orden: this.orden(),
        despues: this.cursores().at(-1) ?? null,
      };
      let vigente = true;
      let retirar: (() => void) | undefined;
      this.pagina.set(null);
      this.error.set('');
      this.cargando.set(true);
      limpiar(() => {
        vigente = false;
        retirar?.();
      });
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente) return;
          const ambito = datos.actual();
          if (!ambito || !datos.vigente(ambito)) throw new Error('No hay acceso local vigente.');
          const repo = new ListaClientes(
            datos.base,
            ambito.contexto,
            () => vigente && datos.vigente(ambito),
          );
          retirar = repo.observar(
            consulta,
            (pagina) => {
              if (!vigente || !datos.vigente(ambito)) return;
              this.pagina.set(pagina);
              this.cargando.set(false);
            },
            () => {
              if (vigente) this.fallar();
            },
          );
        })
        .catch(() => {
          if (vigente) this.fallar();
        });
    });
  }

  private fallar() {
    this.pagina.set(null);
    this.cargando.set(false);
    this.error.set(
      'No se pudieron leer los clientes guardados. Vuelve a abrir Clientes para intentar de nuevo.',
    );
  }
  buscar(evento: CustomEvent<{ value?: string | null }>) {
    this.busqueda.set(evento.detail.value ?? '');
    this.cursores.set([null]);
  }
  filtrar(evento: CustomEvent<{ value: unknown }>) {
    const valor = evento.detail.value;
    if (valor === '' || CICLOS_CLIENTE.some((c) => c === valor)) {
      this.ciclo.set(valor as Cliente['ciclo'] | '');
      this.cursores.set([null]);
    }
  }
  ordenar(valor: OrdenClientes) {
    this.orden.set(valor);
    this.cursores.set([null]);
  }
  cambiarOrden(evento: CustomEvent<{ value: unknown }>) {
    const valor = evento.detail.value;
    if (
      valor === 'nombre-asc' ||
      valor === 'nombre-desc' ||
      valor === 'saldo-asc' ||
      valor === 'saldo-desc'
    )
      this.ordenar(valor);
  }
  alternarOrden(campo: 'nombre' | 'saldo') {
    this.ordenar(this.orden() === `${campo}-asc` ? `${campo}-desc` : `${campo}-asc`);
  }
  quitarFiltros() {
    this.busqueda.set('');
    this.ciclo.set('');
    this.cursores.set([null]);
  }
  avanzar() {
    const cursor = this.pagina()?.siguiente;
    if (cursor) this.cursores.update((valores) => [...valores, cursor]);
  }
  retroceder() {
    if (this.cursores().length > 1) this.cursores.update((valores) => valores.slice(0, -1));
  }
  identificar(_indice: number, fila: ClienteLista) {
    return fila.id;
  }
  exportarCsv() {
    const filas = this.pagina()?.filas ?? [];
    if (filas.length === 0) return;
    descargarCsv(
      'clientes',
      ['Nombre', 'Teléfono', 'Etapa', 'Saldo', 'Pendiente de enviar'],
      filas.map((c) => [
        c.nombre,
        c.telefono ?? '',
        c.ciclo ? this.etapas[c.ciclo] : 'Sin etapa',
        c.saldo,
        c.pendiente ? 'Sí' : 'No',
      ]),
    );
  }
}
