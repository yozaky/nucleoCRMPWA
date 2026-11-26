import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import {
  IonAlert,
  IonButton,
  IonContent,
  IonIcon,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import {
  importacionValidarEntradaSchema,
  type importacionColumnasRespuestaSchema,
  type importacionReporteRespuestaSchema,
  type importacionVistaPreviaSchema,
} from 'shared';
import { camposImportacion, ETIQUETAS_IMPORTACION, sugerirMapeo } from './mapeo-importacion.js';
import { ArchivoElegidoComponent } from '../../shared/archivo-elegido.component.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { PreferenciasService } from '../../core/preferencias.service.js';
import { SyncService } from '../../core/sync.service.js';
import {
  ClienteImportaciones,
  ACCESO_IMPORTACIONES,
  type TipoImportacion,
  type ImportacionGuardada,
} from './cliente-importaciones.js';
@Component({
  selector: 'nu-importaciones',
  imports: [
    IonAlert,
    IonIcon,
    RouterLink,
    IonButton,
    IonContent,
    IonSelect,
    IonSelectOption,
    ArchivoElegidoComponent,
    CampoComponent,
    ControlCampoDirective,
  ],
  templateUrl: './importaciones.page.html',
  styleUrl: './importaciones.page.css',
})
export class ImportacionesPage {
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  readonly preferencias = inject(PreferenciasService);
  private readonly api = inject(ApiClient);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sync = inject(SyncService);
  readonly confirmarAplicacion = signal(false);
  readonly aplicacionRevisada = signal<ImportacionGuardada | null>(null);
  readonly faseAplicacion = signal(false);
  readonly aplicacionIncierta = signal(false);
  readonly aplicando = signal(false);
  readonly botonesAplicacion = [
    { text: 'Volver a la revisión', role: 'cancel' },
    { text: 'Aplicar importación', role: 'confirm' },
  ];
  readonly mensajeAplicacion = computed(() => {
    const i = this.aplicacionRevisada();
    return i
      ? `Registros por agregar: ${i.filas_ok} (${i.tipo}). Filas con errores que se omitirán: ${i.filas_error}. Revisa los conteos antes de continuar.`
      : '';
  });
  readonly puedeAplicar = computed(() => {
    const i = this.reporte()?.importacion;
    return (
      !!i &&
      i.estado === 'validada' &&
      i.filas_ok > 0 &&
      !this.ocupado() &&
      !this.aplicacionIncierta() &&
      this.red.enLinea() &&
      this.acceso.permite(ACCESO_IMPORTACIONES) &&
      (i.tipo === 'clientes'
        ? this.acceso.permite({ permiso: 'clientes.editar', capacidad: 'crm' })
        : this.acceso.permite({
            permiso: 'inventario.mover',
            algunaCapacidad: ['crm', 'ventas', 'inventario'],
          }))
    );
  });
  readonly id = toSignal(this.ruta.queryParamMap.pipe(map((p) => p.get('id'))), {
    initialValue: this.ruta.snapshot.queryParamMap.get('id'),
  });
  readonly campos = computed(() => camposImportacion(this.tipo(), this.acceso));
  readonly etiquetas = ETIQUETAS_IMPORTACION;
  readonly estados = {
    cargada: 'Archivo cargado. Validación pendiente.',
    validada: 'Archivo validado.',
    aplicada: 'Importación aplicada.',
    fallida: 'No se pudo validar el archivo.',
  };
  readonly trabajos = {
    pendiente: 'Pendiente',
    procesando: 'Procesando',
    terminado: 'Terminado',
    fallido: 'Fallido',
    no_disponible: 'No disponible',
  };
  readonly mapeoGuardado = computed(() =>
    Object.entries(this.reporte()?.importacion.mapeo_columnas ?? {}),
  );
  readonly mapeo = signal<Record<string, string>>({});
  readonly reporte = signal<ReturnType<typeof importacionReporteRespuestaSchema.parse> | null>(
    null,
  );
  readonly muestra = signal<ReturnType<typeof importacionVistaPreviaSchema.parse> | null>(null);
  readonly cursores = signal<readonly (string | null)[]>([null]);
  readonly mapeoActual = computed(() =>
    Object.fromEntries(Object.entries(this.mapeo()).filter(([, v]) => v)),
  );
  readonly mapeoValido = computed(
    () =>
      importacionValidarEntradaSchema.safeParse({
        tipo: this.tipo(),
        mapeo_columnas: this.mapeoActual(),
      }).success,
  );
  readonly pasos = ['Archivo', 'Columnas', 'Revisión', 'Aplicación'] as const;
  readonly columnasAsignadas = computed(() => Object.keys(this.mapeoActual()).length);
  readonly paso = computed(() =>
    this.faseAplicacion() || this.reporte()?.importacion.estado === 'aplicada'
      ? 4
      : this.id() || this.reporte()
        ? 3
        : this.columnas()
          ? 2
          : 1,
  );
  readonly derechos = computed(() => {
    const s = this.acceso.sesion();
    return JSON.stringify({
      usuario: s?.perfil.usuario.id,
      empresa: s?.perfil.empresa.id,
      membresia: s?.perfil.membresia,
      permisos: s?.perfil.permisos,
      capacidades: s?.suscripcion.capacidades,
      modo: s?.suscripcion.modo,
    });
  });
  readonly descarte = signal(false);
  readonly botonesDescarte = [
    { text: 'Seguir revisando', role: 'cancel' },
    { text: 'Descartar archivo', role: 'destructive' },
  ];
  private resolver: ((v: boolean) => void) | null = null;
  private salida: Promise<boolean> | null = null;
  private revision = 0;
  readonly tipo = signal<TipoImportacion>('clientes');
  readonly archivo = signal<File | null>(null);
  readonly columnas = signal<ReturnType<typeof importacionColumnasRespuestaSchema.parse> | null>(
    null,
  );
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly disponible = computed(
    () =>
      this.red.enLinea() &&
      this.preferencias.permiteDescargaAutomatica() &&
      this.acceso.permite(ACCESO_IMPORTACIONES),
  );
  private cliente = new ClienteImportaciones(
    this.acceso,
    this.api,
    this.red.enLinea,
    this.preferencias.permiteDescargaAutomatica,
  );
  private destruido = false;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.revision++;
      this.resolver?.(false);
    });
    effect(() => {
      const id = this.id();
      this.derechos();
      untracked(() => {
        this.revision++;
        this.confirmarAplicacion.set(false);
        this.aplicacionRevisada.set(null);
        this.faseAplicacion.set(false);
        this.aplicacionIncierta.set(false);
        this.aplicando.set(false);
        this.ocupado.set(false);
        this.archivo.set(null);
        this.columnas.set(null);
        this.mapeo.set({});
        this.reporte.set(null);
        this.muestra.set(null);
        this.cursores.set([null]);
        this.error.set('');
        if (id) void this.actualizar();
      });
    });
  }
  cambiarTipo(e: CustomEvent<{ value?: unknown }>) {
    if (this.ocupado()) return;
    const t = e.detail.value;
    if (t === 'clientes' || t === 'productos') {
      this.tipo.set(t);
      this.columnas.set(null);
      this.error.set('');
    }
  }
  elegirArchivo(f: File | null) {
    this.columnas.set(null);
    this.archivo.set(null);
    this.error.set('');
    if (!f || this.ocupado()) return;
    try {
      this.cliente.validarArchivo(f);
      this.archivo.set(f);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Elige un archivo válido.');
    }
  }
  async revisar() {
    const f = this.archivo();
    if (!f || this.ocupado() || !this.disponible()) return;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const r = await this.cliente.inspeccionar(this.tipo(), f);
      if (!this.destruido) {
        this.columnas.set(r);
        this.mapeo.set(sugerirMapeo(r.columnas, this.campos()));
      }
    } catch (e) {
      if (!this.destruido) this.fallar(e);
    } finally {
      if (!this.destruido) this.ocupado.set(false);
    }
  }
  async descargar() {
    if (this.ocupado() || !this.disponible()) return;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const b = await this.cliente.plantilla(this.tipo());
      if (this.destruido) return;
      const url = URL.createObjectURL(b);
      const a = document.createElement('a');
      a.href = url;
      a.download = `plantilla-${this.tipo()}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      if (!this.destruido) this.fallar(e);
    } finally {
      if (!this.destruido) this.ocupado.set(false);
    }
  }
  private fallar(e: unknown) {
    this.error.set(
      e instanceof ApiError || e instanceof Error
        ? e.message
        : 'No se pudo transferir el archivo. Revisa la conexión y vuelve a intentar.',
    );
  }
  cambiarMapeo(cabecera: string, e: CustomEvent<{ value?: unknown }>) {
    const v = e.detail.value;
    if (typeof v === 'string' && (v === '' || this.campos().some((c) => c === v)))
      this.mapeo.update((m) => ({ ...m, [cabecera]: v }));
  }
  async cambiarArchivo() {
    if (!(await this.puedeSalir()) || this.destruido || this.ocupado()) return;
    this.archivo.set(null);
    this.columnas.set(null);
    this.mapeo.set({});
    this.error.set('');
  }
  async validar() {
    const f = this.archivo();
    if (!f || this.ocupado() || !this.mapeoValido()) return;
    this.ocupado.set(true);
    this.error.set('');
    const revision = this.revision;
    try {
      const r = await this.cliente.cargar(this.tipo(), f, this.mapeoActual());
      if (!this.destruido && revision === this.revision) {
        this.archivo.set(null);
        this.reporte.set({
          importacion: r,
          trabajo: 'pendiente',
          errores: [],
          siguiente_cursor: null,
        });
        this.ocupado.set(false);
        await this.router.navigate([], {
          relativeTo: this.ruta,
          queryParams: { id: r.id },
          replaceUrl: true,
        });
      }
    } catch (e) {
      if (!this.destruido && revision === this.revision) this.fallar(e);
    } finally {
      if (!this.destruido && revision === this.revision) this.ocupado.set(false);
    }
  }
  async actualizar(cursor: string | null = null): Promise<boolean> {
    const id = this.id();
    if (!id || this.ocupado()) return false;
    this.ocupado.set(true);
    this.error.set('');
    const revision = this.revision;
    try {
      const r = await this.cliente.reporte(id, cursor);
      const muestra = ['validada', 'aplicada'].includes(r.importacion.estado)
        ? await this.cliente.vistaPrevia(id, r.importacion.tipo)
        : null;
      if (this.destruido || revision !== this.revision) return false;
      this.tipo.set(r.importacion.tipo);
      this.reporte.set(r);
      this.muestra.set(muestra);
      this.aplicacionIncierta.set(false);
      if (r.importacion.estado === 'aplicada') this.sync.sincronizarAhora();
      return true;
    } catch (e) {
      if (!this.destruido && revision === this.revision) this.fallar(e);
      return false;
    } finally {
      if (!this.destruido && revision === this.revision) this.ocupado.set(false);
    }
  }
  async siguienteErrores() {
    const siguiente = this.reporte()?.siguiente_cursor;
    if (siguiente && !this.ocupado() && (await this.actualizar(siguiente)))
      this.cursores.update((c) => [...c, siguiente]);
  }
  async anterioresErrores() {
    if (
      this.cursores().length > 1 &&
      !this.ocupado() &&
      (await this.actualizar(this.cursores().at(-2) ?? null))
    )
      this.cursores.update((c) => c.slice(0, -1));
  }
  async refrescar() {
    if (!this.ocupado() && (await this.actualizar())) this.cursores.set([null]);
  }
  valores(v: Record<string, string> | null) {
    return Object.entries(v ?? {});
  }
  nombreTipo(i: ImportacionGuardada) {
    return i.filas_ok === 1 ? (i.tipo === 'clientes' ? 'cliente' : 'producto') : i.tipo;
  }
  pedirAplicacion() {
    if (this.puedeAplicar()) {
      const i = this.reporte()?.importacion;
      if (i) {
        this.aplicacionRevisada.set(structuredClone(i));
        this.faseAplicacion.set(true);
        this.confirmarAplicacion.set(true);
      }
    }
  }
  async cerrarAplicacion(e: CustomEvent<{ role?: string }>) {
    const i = this.aplicacionRevisada();
    this.confirmarAplicacion.set(false);
    this.aplicacionRevisada.set(null);
    if (e.detail.role === 'confirm' && i) await this.aplicar(i);
    else this.faseAplicacion.set(false);
  }
  private async aplicar(i: ImportacionGuardada) {
    if (!this.puedeAplicar()) return;
    const actual = this.reporte()?.importacion;
    if (!actual || actual.id !== i.id || actual.version !== i.version) {
      this.error.set('La revisión cambió. Actualízala antes de aplicar.');
      return;
    }
    this.ocupado.set(true);
    this.aplicando.set(true);
    this.error.set('');
    const revision = this.revision;
    try {
      const aplicada = await this.cliente.aplicar(i);
      if (this.destruido || revision !== this.revision) return;
      this.reporte.set({
        importacion: aplicada,
        trabajo: 'terminado',
        errores: [],
        siguiente_cursor: null,
      });
      this.muestra.set(null);
      this.cursores.set([null]);
      this.sync.sincronizarAhora();
      this.ocupado.set(false);
      await this.actualizar();
    } catch (e) {
      if (!this.destruido && revision === this.revision) {
        this.aplicacionIncierta.set(true);
        this.error.set(
          e instanceof ApiError && e.code === 'LIMITE_DEL_PLAN'
            ? 'No se agregaron registros porque el plan no tiene espacio suficiente. Revisa el uso en Ajustes y actualiza esta revisión.'
            : 'No se pudo confirmar la aplicación. Actualiza la revisión antes de intentar otra vez.',
        );
      }
    } finally {
      if (!this.destruido && revision === this.revision) {
        this.ocupado.set(false);
        this.aplicando.set(false);
      }
    }
  }
  puedeSalir(): Promise<boolean> {
    if (this.ocupado()) return Promise.resolve(false);
    if (!this.archivo() || this.id()) return Promise.resolve(true);
    this.salida ??= new Promise((r) => {
      this.resolver = r;
      this.descarte.set(true);
    });
    return this.salida;
  }
  cerrarDescarte(e: CustomEvent<{ role?: string }>) {
    this.descarte.set(false);
    this.resolver?.(e.detail.role === 'destructive');
    this.resolver = null;
    this.salida = null;
  }
}
