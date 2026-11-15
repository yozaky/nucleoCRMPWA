import { Injectable, computed, inject } from '@angular/core';
import { AccesoService } from './acceso.service.js';
import { RedService } from './red.service.js';
import { SyncService } from './sync.service.js';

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
  readonly puedeSincronizar = computed(
    () => this.red.enLinea() && !this.ocupado() && this.sync.resultado()?.estado !== 'actualizar',
  );
  readonly mensaje = computed(() => {
    if (!this.red.enLinea()) return 'Sin conexión. Tus cambios se enviarán cuando haya internet.';
    if (this.acceso.local())
      return 'Consulta de datos guardados. Conéctate para comprobar tu cuenta.';
    const error = this.sync.error();
    if (error) return error.message;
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
      case 'actualizar':
        return 'Actualiza Núcleo para sincronizar.';
      case 'sesion':
        return 'Inicia sesión para sincronizar. Tus cambios siguen guardados.';
      case 'sin-permiso':
        return 'No tienes acceso para sincronizar. Revisa tu cuenta y vuelve a intentar.';
      case 'almacen':
        return 'No se pudieron leer los cambios guardados. Vuelve a intentar antes de salir.';
      case 'fallo':
      case 'sin-conexion':
        return 'El servidor no respondió. Reintentamos automáticamente.';
    }
    if (this.sync.cola()?.errores) return 'Hay cambios por revisar.';
    if (this.acceso.sesion()?.suscripcion.modo !== 'escritura')
      return 'Solo consulta. Los cambios guardados se conservan sin enviar.';
    if (this.pendientes()) return 'Cambios pendientes de enviar.';
    return this.sync.resultado()?.estado === 'completo'
      ? 'Sincronización al día.'
      : 'Listo para sincronizar.';
  });
  readonly franja = computed(() => {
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
