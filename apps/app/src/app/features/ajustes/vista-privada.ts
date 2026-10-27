import { DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient, type EsquemaRespuesta } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { SessionService } from '../../core/session.service.js';
import type { Permiso } from 'shared';

/** Estado efímero de vistas privadas en línea; nunca guarda capturas o respuestas en el dispositivo. */
export class VistaPrivada<T> {
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  readonly api = inject(ApiClient);
  private readonly sesion = inject(SessionService);
  readonly datos = signal<T | null>(null);
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly requiereConsulta = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');
  readonly activa = signal(true);
  private destruida = false;
  private lectura = 0;
  private ultimaClave = '';
  readonly dialogo = signal<{ titulo: string; mensaje: string; verbo: string } | null>(null);
  private resolver: ((v: boolean) => void) | null = null;
  readonly botones = computed(() => [
    { text: 'Volver', role: 'cancel' },
    { text: this.dialogo()?.verbo ?? 'Continuar', role: 'confirmar' },
  ]);
  readonly clave = computed(() => {
    const p = this.acceso.sesion()?.perfil ?? this.acceso.local();
    return p
      ? JSON.stringify([
          p.usuario.id,
          p.empresa.id,
          p.membresia,
          this.sesion.contextoActual(),
          this.ruta(),
        ])
      : '';
  });
  readonly permitido = computed(() =>
    this.acceso.permite({ permiso: this.permiso, consulta: true }),
  );
  readonly puedeConsultar = computed(
    () => this.activa() && this.permitido() && this.red.enLinea() && !!this.acceso.sesion(),
  );
  readonly puedeEditar = computed(
    () => this.puedeConsultar() && this.acceso.permite({ permiso: this.permiso, escritura: true }),
  );
  readonly habilitado = computed(
    () => this.puedeEditar() && !this.cargando() && !this.ocupado() && !this.requiereConsulta(),
  );
  constructor(
    private readonly ruta: () => string,
    private readonly esquema: EsquemaRespuesta<T>,
    private readonly retirar: () => void = () => {},
    private readonly permiso: Permiso = 'privacidad.administrar',
  ) {
    inject(DestroyRef).onDestroy(() => {
      this.destruida = true;
      this.reiniciar();
    });
    effect(() => {
      const clave = this.clave(),
        permiso = this.permitido(),
        activa = this.activa(),
        enLinea = this.red.enLinea();
      untracked(() => {
        if (clave !== this.ultimaClave || !permiso) {
          this.ultimaClave = clave;
          this.reiniciar();
        }
        if (!enLinea && this.datos()) this.requiereConsulta.set(true);
        if (clave && permiso && activa && enLinea && !this.datos() && !this.cargando())
          void this.cargar();
      });
    });
  }
  vigente(clave: string) {
    return !this.destruida && this.activa() && clave === this.clave() && this.permitido();
  }
  entrar() {
    this.activa.set(true);
  }
  salir() {
    this.activa.set(false);
    this.reiniciar();
  }
  private reiniciar() {
    this.lectura++;
    this.datos.set(null);
    this.cargando.set(false);
    this.ocupado.set(false);
    this.requiereConsulta.set(false);
    this.error.set('');
    this.mensaje.set('');
    this.dialogo.set(null);
    this.resolver?.(false);
    this.resolver = null;
    this.retirar();
  }
  private fallar(e: unknown, escritura = false) {
    if (e instanceof ApiError && [403, 404].includes(e.status)) {
      this.reiniciar();
      this.error.set(e.message);
      return;
    }
    this.requiereConsulta.set(true);
    this.error.set(
      escritura
        ? 'No se pudo confirmar el cambio. Tu captura se conserva; actualiza los datos antes de reintentar.'
        : e instanceof ApiError
          ? e.message
          : 'No se pudieron consultar los datos. Vuelve a intentar.',
    );
  }
  async cargar(params: Record<string, string | number | boolean> = {}): Promise<boolean> {
    if (!this.puedeConsultar() || this.cargando() || this.ocupado()) return false;
    const clave = this.clave(),
      lectura = ++this.lectura;
    this.cargando.set(true);
    this.error.set('');
    try {
      const d = await firstValueFrom(
        this.api.request('GET', this.ruta(), this.esquema, { params, silenciosa: true }),
      );
      if (!this.vigente(clave) || lectura !== this.lectura) return false;
      this.datos.set(d);
      this.requiereConsulta.set(false);
      return true;
    } catch (e: unknown) {
      if (this.vigente(clave) && lectura === this.lectura) this.fallar(e);
      return false;
    } finally {
      if (this.vigente(clave) && lectura === this.lectura) this.cargando.set(false);
    }
  }
  async leer<R>(
    ruta: string,
    esquema: EsquemaRespuesta<R>,
    params: Record<string, string | number | boolean> = {},
  ): Promise<R | null> {
    if (!this.puedeConsultar()) return null;
    const clave = this.clave();
    try {
      const d = await firstValueFrom(
        this.api.request('GET', ruta, esquema, { params, silenciosa: true }),
      );
      return this.vigente(clave) ? d : null;
    } catch (e: unknown) {
      if (this.vigente(clave)) this.fallar(e);
      return null;
    }
  }
  async escribir<R>(
    metodo: 'POST' | 'PATCH' | 'PUT',
    ruta: string,
    esquema: EsquemaRespuesta<R>,
    body: unknown,
    mensaje: string,
  ): Promise<R | null> {
    if (!this.habilitado()) return null;
    const clave = this.clave();
    this.ocupado.set(true);
    this.error.set('');
    this.mensaje.set('');
    try {
      const d = await firstValueFrom(
        this.api.request(metodo, ruta, esquema, { body, silenciosa: true }),
      );
      if (!this.vigente(clave)) return null;
      this.mensaje.set(mensaje);
      return d;
    } catch (e: unknown) {
      if (this.vigente(clave)) this.fallar(e, true);
      return null;
    } finally {
      if (this.vigente(clave)) this.ocupado.set(false);
    }
  }
  async confirmar(titulo: string, mensaje: string, verbo = titulo) {
    if (this.resolver || !this.vigente(this.clave())) return false;
    const clave = this.clave();
    this.dialogo.set({ titulo, mensaje, verbo });
    const resultado = await new Promise<boolean>((r) => (this.resolver = r));
    return resultado && this.vigente(clave);
  }
  cerrarDialogo(e: CustomEvent<{ role?: string }>) {
    const r = this.resolver;
    this.resolver = null;
    this.dialogo.set(null);
    r?.(e.detail.role === 'confirmar');
  }
}
