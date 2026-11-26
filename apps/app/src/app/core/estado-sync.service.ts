import { Injectable, computed, inject } from '@angular/core';
import { AccesoService } from './acceso.service.js';
import { RedService } from './red.service.js';
import { SyncService } from './sync.service.js';
import { TEXTOS_INTERFAZ } from './textos-interfaz.js';

export type EstadoGuardado = 'al-dia' | 'enviando' | 'pendiente' | 'atencion';

/** Presentación derivada del motor; no duplica cola, identidad ni estado de red. */
@Injectable({ providedIn: 'root' })
export class EstadoSyncService {
  readonly sync = inject(SyncService);
  private readonly red = inject(RedService);
  private readonly acceso = inject(AccesoService);
  readonly pendientes = computed(() => {
    const cola = this.sync.cola();
    return cola ? cola.pendientes + cola.enviando + cola.errores : null;
  });
  readonly ocupado = computed(() =>
    ['sincronizando', 'esperando-turno'].includes(this.sync.estado()),
  );
  readonly estadoGuardado = computed<EstadoGuardado | null>(() => {
    const cola = this.sync.cola();
    const resultado = this.sync.resultado()?.estado;
    if (
      this.sync.error() ||
      (cola?.errores ?? 0) > 0 ||
      ['actualizar', 'sesion', 'sin-permiso', 'almacen'].includes(resultado ?? '')
    )
      return 'atencion';
    // Una cola desconocida o una lectura inicial no prueban que todo esté enviado.
    if (!cola) return null;
    if (
      this.red.enLinea() &&
      !this.acceso.local() &&
      this.sync.estado() === 'sincronizando' &&
      this.sync.fase() === 'enviando'
    )
      return 'enviando';
    if (cola.pendientes + cola.enviando > 0) return 'pendiente';
    if (this.ocupado() || !this.red.enLinea() || this.acceso.local()) return null;
    return resultado === 'completo' ? 'al-dia' : null;
  });
  readonly etiquetaGuardado = computed(() => {
    switch (this.estadoGuardado()) {
      case 'al-dia':
        return TEXTOS_INTERFAZ.sincronizacion.alDia;
      case 'enviando':
        return TEXTOS_INTERFAZ.sincronizacion.enviando;
      case 'pendiente':
        return TEXTOS_INTERFAZ.sincronizacion.pendiente;
      case 'atencion':
        return TEXTOS_INTERFAZ.sincronizacion.atencion;
      default:
        return null;
    }
  });
  readonly puedeSincronizar = computed(
    () => this.red.enLinea() && !this.ocupado() && this.sync.resultado()?.estado !== 'actualizar',
  );
  readonly mensaje = computed(() => {
    const error = this.sync.error();
    if (error) return error.message;
    switch (this.sync.resultado()?.estado) {
      case 'actualizar':
        return 'Actualiza Núcleo para sincronizar.';
      case 'sesion':
        return 'Inicia sesión para sincronizar. Tus cambios siguen guardados.';
      case 'sin-permiso':
        return 'No tienes acceso para sincronizar. Revisa tu cuenta y vuelve a intentar.';
      case 'almacen':
        return 'No se pudieron leer los cambios guardados. Vuelve a intentar antes de salir.';
    }
    if (this.sync.cola()?.errores) return 'Hay cambios por revisar.';
    if (!this.red.enLinea()) return 'Sin conexión. Tus cambios se enviarán cuando haya internet.';
    if (this.acceso.local())
      return 'Consulta de datos guardados. Conéctate para comprobar tu cuenta.';
    if (!this.sync.cola()) return 'Preparando datos guardados.';
    if (this.sync.estado() === 'sincronizando') {
      if (this.sync.fase() === 'enviando') return 'Enviando cambios.';
      const progreso = this.sync.progreso();
      if (!progreso) return 'Descargando cambios.';
      if (progreso.tipo === 'bootstrap')
        return `Descargando datos. Página ${progreso.paginas}, ${progreso.aplicados} elementos.`;
      // El pull en reposo aplica cero filas: mensaje neutro y la franja no se muestra.
      return progreso.aplicados > 0
        ? `Descargando cambios. Página ${progreso.paginas}, ${progreso.aplicados} elementos actualizados.`
        : 'Revisando cambios nuevos.';
    }
    if (this.sync.estado() === 'esperando-turno')
      return 'Esperando la sincronización de otra pestaña.';
    if (this.sync.estado() === 'esperando') {
      const resultado = this.sync.resultado();
      if (resultado?.estado === 'limitado') return 'Espera un momento. Volveremos a sincronizar.';
      if (resultado?.estado === 'fallo')
        return 'El servidor no respondió. Reintentamos automáticamente.';
      return 'Cambios pendientes de sincronizar.';
    }
    switch (this.sync.resultado()?.estado) {
      case 'fallo':
      case 'sin-conexion':
        return 'El servidor no respondió. Reintentamos automáticamente.';
    }
    if (this.acceso.sesion()?.suscripcion.modo !== 'escritura')
      return 'Solo consulta. Los cambios guardados se conservan sin enviar.';
    if (this.pendientes()) return 'Cambios pendientes de enviar.';
    return this.sync.resultado()?.estado === 'completo'
      ? 'Sincronización al día.'
      : 'Listo para sincronizar.';
  });
  readonly franja = computed(() => {
    if (this.estadoGuardado() === 'atencion') return this.mensaje();
    if (!this.red.enLinea()) return null;
    if (
      this.sync.estado() === 'sincronizando' &&
      this.sync.fase() === 'descargando' &&
      this.sync.progreso()?.tipo === 'pull' &&
      (this.sync.progreso()?.aplicados ?? 0) === 0
    )
      // Un pull sin filas nuevas es rutina: no interrumpe al usuario.
      return null;
    return this.ocupado() ||
      this.pendientes() ||
      this.sync.error() ||
      this.sync.estado() === 'detenido'
      ? this.mensaje()
      : null;
  });
}
