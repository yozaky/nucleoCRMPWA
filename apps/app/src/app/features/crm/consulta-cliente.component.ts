import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonItem, IonLabel, IonList, IonSelect, IonSelectOption } from '@ionic/angular';
import { compararImportes } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import {
  ConsultaCliente,
  type DocumentoCliente,
  type PaginaConsultaCliente,
} from '../../data/consulta-cliente.js';
import type { FichaCliente } from '../../data/ficha-cliente.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { EstadoEtiquetaComponent } from '../../shared/estado-etiqueta.component.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';

@Component({
  selector: 'nu-consulta-cliente',
  imports: [
    RouterLink,
    IonButton,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    EsqueletoListaComponent,
    EstadoEtiquetaComponent,
    ImporteComponent,
  ],
  templateUrl: './consulta-cliente.component.html',
  styleUrl: './consulta-cliente.component.css',
})
export class ConsultaClienteComponent {
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  readonly cliente = input.required<FichaCliente>();
  readonly vista = input.required<'notas' | 'documentos' | 'saldo'>();
  readonly documento = signal<DocumentoCliente>('cotizacion');
  readonly cursores = signal<readonly (string | null)[]>([null]);
  readonly pagina = signal<PaginaConsultaCliente | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly acceso = inject(AccesoService);
  readonly moneda = this.acceso.moneda;
  private readonly dispositivo = inject(DatosDispositivoService);
  private ultimaConsulta = '';
  readonly completo = computed(() => {
    const c = this.cliente().datos;
    return 'ciclo' in c ? c : null;
  });
  readonly conSaldo = computed(() =>
    (this.pagina()?.documentos ?? []).filter(
      (d) => d.saldo !== null && compararImportes(d.saldo, '0') > 0,
    ),
  );
  readonly puedeCobrar = computed(() =>
    this.acceso.permite({ permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true }),
  );
  readonly puedeVerEstado = computed(() =>
    this.acceso.permite({ permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true }),
  );
  readonly sentidoSaldo = computed(() => {
    const sentido = compararImportes(this.cliente().datos.saldo_cache, '0');
    return sentido < 0 ? 'Saldo a favor' : sentido > 0 ? 'Saldo por cobrar' : 'Sin saldo pendiente';
  });
  readonly mensaje = computed(() => {
    switch (this.pagina()?.estado) {
      case 'sin_capacidad':
        return 'Los documentos requieren el módulo Ventas.';
      case 'sin_permiso':
        return 'No tienes permiso para consultar estos documentos.';
      case 'sin_descarga':
        return this.vista() === 'notas'
          ? 'Las notas aún no están disponibles en este dispositivo.'
          : this.vista() === 'saldo'
            ? 'Las notas de venta aún no están disponibles en este dispositivo.'
            : 'Estos documentos aún no están disponibles en este dispositivo.';
      default:
        return '';
    }
  });
  readonly tipos: readonly { clave: DocumentoCliente; nombre: string }[] = [
    { clave: 'cotizacion', nombre: 'Cotizaciones' },
    { clave: 'pedido', nombre: 'Pedidos' },
    { clave: 'nota_venta', nombre: 'Notas de venta' },
  ];
  constructor() {
    effect((limpiar) => {
      const vista = this.vista();
      const id = this.cliente().datos.id;
      const entidad =
        vista === 'notas' ? 'nota' : vista === 'saldo' ? 'nota_venta' : this.documento();
      const clave = `${id}:${vista}:${entidad}`;
      if (clave !== this.ultimaConsulta) {
        this.ultimaConsulta = clave;
        this.cursores.set([null]);
      }
      const desde = this.cursores().at(-1) ?? null;
      this.acceso.sesion();
      this.acceso.local();
      this.pagina.set(null);
      this.error.set('');
      this.cargando.set(true);
      let vigente = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vigente = false;
        retirar?.();
      });
      const fallar = () => {
        if (vigente) {
          this.pagina.set(null);
          this.cargando.set(false);
          this.error.set(
            'No se pudo leer esta información. Revisa tu acceso y vuelve a abrir la ficha.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente) return;
          retirar = new ConsultaCliente(datos, this.acceso, id).observar(
            entidad,
            desde,
            (p) => {
              if (vigente) {
                this.pagina.set(p);
                this.cargando.set(false);
              }
            },
            fallar,
          );
        })
        .catch(fallar);
    });
  }
  cambiarDocumento(evento: CustomEvent<{ value?: unknown }>) {
    const valor = evento.detail.value;
    if (valor !== 'cotizacion' && valor !== 'pedido' && valor !== 'nota_venta') return;
    this.cursores.set([null]);
    this.documento.set(valor);
  }
  avanzar() {
    const cursor = this.pagina()?.siguiente;
    if (cursor) this.cursores.update((c) => [...c, cursor]);
  }
  retroceder() {
    this.cursores.update((c) => (c.length > 1 ? c.slice(0, -1) : c));
  }
  fecha(valor: string) {
    const zona =
      this.acceso.sesion()?.perfil.empresa.zona_horaria ?? this.pagina()?.zona_horaria ?? 'UTC';
    const soloFecha = valor.length === 10;
    return new Intl.DateTimeFormat('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: soloFecha ? 'UTC' : zona,
    }).format(new Date(soloFecha ? `${valor}T00:00:00Z` : valor));
  }
}
