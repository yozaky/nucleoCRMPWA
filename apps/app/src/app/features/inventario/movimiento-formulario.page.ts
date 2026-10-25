import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, NavigationStart, Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonTextarea,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  formatearCantidad,
  idSchema,
  inventarioComandoSchema,
  inventarioComprobacionSchema,
  movimientoRespuestaSchema,
  type InventarioComando,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import type { DatosSesion, AmbitoDatosSesion } from '../../data/datos-sesion.js';
import { ExistenciasLocales, type PaginaExistencias } from '../../data/existencias-locales.js';
import { IntencionInventario, type IntentoInventario } from '../../data/intencion-inventario.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
type Comprobacion = ReturnType<typeof inventarioComprobacionSchema.parse>;
interface Local {
  datos: DatosSesion;
  ambito: AmbitoDatosSesion;
  intentos: IntencionInventario;
}
const RUTAS: Record<InventarioComando['tipo'], string> = {
  entrada: 'entradas',
  salida: 'salidas',
  merma: 'mermas',
  ajuste: 'ajustes',
  reverso: 'reversos',
};
const ERRORES: Record<string, string> = {
  producto_id: 'Elige un producto activo que controle inventario.',
  almacen_id: 'Elige un almacén activo.',
  cantidad: 'Escribe una cantidad mayor que cero, con punto y hasta tres decimales.',
  cantidad_final: 'Escribe el conteo final, incluido cero, con punto y hasta tres decimales.',
  costo_unitario: 'Escribe un costo desde cero, con punto y hasta dos decimales.',
  motivo: 'Explica el motivo con entre 3 y 500 caracteres.',
};
@Component({
  selector: 'nu-movimiento-formulario',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    EsqueletoListaComponent,
  ],
  templateUrl: './movimiento-formulario.page.html',
  styleUrl: './movimiento-formulario.css',
})
export class MovimientoFormularioPage {
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly tipo = signal<InventarioComando['tipo']>('entrada');
  readonly almacen = signal('');
  readonly producto = signal('');
  readonly busqueda = signal('');
  readonly cantidad = signal('');
  readonly costo = signal('');
  readonly motivo = signal('');
  readonly pagina = signal<PaginaExistencias | null>(null);
  readonly intento = signal<IntentoInventario | null>(null);
  readonly editando = signal(false);
  readonly resultado = signal<Comprobacion | null>(null);
  readonly cargando = signal(true);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly errorDatos = signal('');
  readonly aviso = signal('');
  readonly errores = signal<Record<string, string>>({});
  private readonly local = signal<Local | null>(null);
  private readonly activa = signal(true);
  private readonly revision = signal(0);
  private readonly contexto = computed(() => {
    const s = this.acceso.sesion(),
      p = s?.perfil ?? this.acceso.local();
    return JSON.stringify([
      this.activa(),
      p?.usuario.id,
      p?.empresa.id,
      p?.membresia,
      p?.permisos,
      s?.suscripcion.capacidades ?? this.acceso.local()?.capacidades,
      s?.suscripcion.modo ?? this.acceso.local()?.modo,
    ]);
  });
  readonly costos = computed(() => this.acceso.permite({ permiso: 'costos.ver', consulta: true }));
  readonly puedeConsultar = computed(
    () =>
      this.activa() &&
      this.red.enLinea() &&
      !!this.acceso.sesion() &&
      this.acceso.permite({ permiso: 'inventario.ver', capacidad: 'inventario', consulta: true }),
  );
  readonly puedeMover = computed(
    () =>
      this.puedeConsultar() &&
      this.acceso.permite({
        permiso: 'inventario.mover',
        capacidad: 'inventario',
        escritura: true,
      }),
  );
  readonly bloqueado = computed(
    () =>
      this.ocupado() ||
      (!!this.intento() && !this.editando()) ||
      !!this.resultado() ||
      !this.puedeMover(),
  );
  readonly formatear = formatearCantidad;
  readonly esAjuste = computed(() => this.tipo() === 'ajuste');
  readonly campoCantidad = computed(() => (this.esAjuste() ? 'cantidad_final' : 'cantidad'));
  readonly productoActual = computed(
    () => this.pagina()?.filas.find((p) => p.producto_id === this.producto()) ?? null,
  );
  constructor() {
    const navegacion = this.router.events.subscribe((e) => {
      if (e instanceof NavigationStart) this.activa.set(false);
    });
    inject(DestroyRef).onDestroy(() => {
      this.activa.set(false);
      this.local.set(null);
      this.resultado.set(null);
      navegacion.unsubscribe();
    });
    effect((limpiar) => {
      const contexto = this.contexto();
      this.revision();
      this.local.set(null);
      this.intento.set(null);
      this.resultado.set(null);
      this.ocupado.set(false);
      this.cargando.set(true);
      this.error.set('');
      this.aviso.set('');
      this.limpiarCampos();
      if (!this.activa()) {
        this.cargando.set(false);
        return;
      }
      let viva = true;
      limpiar(() => {
        viva = false;
      });
      const vigente = () => viva && contexto === this.contexto();
      void this.dispositivo
        .abrir()
        .then(async (datos) => {
          const a = datos.actual(),
            p = this.acceso.sesion()?.perfil ?? this.acceso.local();
          if (
            !a ||
            !p ||
            a.contexto.empresa_id !== p.empresa.id ||
            a.contexto.usuario_id !== p.usuario.id ||
            a.contexto.membresia_id !== p.membresia.id
          )
            throw new Error('No hay cuenta local vigente.');
          const intentos = new IntencionInventario(datos.base, a.contexto),
            i = await intentos.leer();
          if (!vigente() || !datos.vigente(a)) return;
          this.local.set({ datos, ambito: a, intentos });
          this.intento.set(i);
          if (i) this.restaurar(i.comando);
          else {
            const almacen = idSchema.safeParse(this.ruta.snapshot.queryParamMap.get('almacen_id')),
              producto = idSchema.safeParse(this.ruta.snapshot.queryParamMap.get('producto_id'));
            if (almacen.success) this.almacen.set(almacen.data.toLowerCase());
            if (producto.success) this.producto.set(producto.data.toLowerCase());
          }
        })
        .catch(() => {
          if (vigente())
            this.error.set(
              'No se pudo recuperar la captura guardada. Revisa el kardex y vuelve a abrir el formulario.',
            );
        })
        .finally(() => {
          if (vigente()) this.cargando.set(false);
        });
    });
    effect((limpiar) => {
      this.contexto();
      const l = this.local(),
        almacen = this.almacen(),
        busqueda = this.busqueda(),
        i = this.intento(),
        editando = this.editando();
      this.pagina.set(null);
      this.errorDatos.set('');
      if (!l) return;
      const comando = i?.comando,
        producto =
          comando && comando.tipo !== 'reverso' && !editando
            ? comando.entrada.producto_id
            : !busqueda && this.producto()
              ? this.producto()
              : undefined;
      let viva = true;
      const retirar = new ExistenciasLocales(l.datos, this.acceso).observar(
        {
          almacen_id: almacen || null,
          busqueda,
          orden: 'nombre-asc',
          despues: null,
          ...(producto ? { producto_id: producto } : {}),
        },
        (p) => {
          if (viva) {
            this.pagina.set(p);
          }
        },
        () => {
          if (viva)
            this.errorDatos.set(
              'No se pudieron leer productos y almacenes. Revisa la sincronización.',
            );
        },
      );
      limpiar(() => {
        viva = false;
        retirar();
      });
    });
  }
  private limpiarCampos() {
    this.tipo.set('entrada');
    this.almacen.set('');
    this.producto.set('');
    this.busqueda.set('');
    this.cantidad.set('');
    this.costo.set('');
    this.motivo.set('');
    this.editando.set(false);
    this.errores.set({});
  }
  private restaurar(c: InventarioComando) {
    this.tipo.set(c.tipo);
    this.motivo.set(c.entrada.motivo);
    if (c.tipo === 'reverso') return;
    this.almacen.set(c.entrada.almacen_id);
    this.producto.set(c.entrada.producto_id);
    this.cantidad.set(c.tipo === 'ajuste' ? c.entrada.cantidad_final : c.entrada.cantidad);
    this.costo.set(c.tipo === 'entrada' ? (c.entrada.costo_unitario ?? '') : '');
  }
  cambiarTipo(v: unknown) {
    if (
      !this.bloqueado() &&
      (v === 'entrada' || v === 'salida' || v === 'merma' || v === 'ajuste')
    ) {
      this.tipo.set(v);
      this.errores.set({});
    }
  }
  elegirAlmacen(v: unknown) {
    if (
      !this.bloqueado() &&
      typeof v === 'string' &&
      this.pagina()?.almacenes.some((a) => a.id === v)
    ) {
      this.almacen.set(v);
      this.producto.set('');
    }
  }
  elegirProducto(v: unknown) {
    if (
      !this.bloqueado() &&
      typeof v === 'string' &&
      this.pagina()?.filas.some((p) => p.producto_id === v)
    )
      this.producto.set(v);
  }
  cambiar(campo: 'busqueda' | 'cantidad' | 'costo' | 'motivo', v: string) {
    if (!this.bloqueado()) this[campo].set(v);
  }
  private entradaCruda() {
    return {
      tipo: this.tipo(),
      entrada: {
        almacen_id: this.almacen() || this.pagina()?.almacen_id || '',
        producto_id: this.producto(),
        ...(this.esAjuste()
          ? { cantidad_final: this.cantidad().trim() }
          : { cantidad: this.cantidad().trim() }),
        motivo: this.motivo(),
        ...(this.tipo() === 'entrada'
          ? { costo_unitario: this.costos() && this.costo().trim() ? this.costo().trim() : null }
          : {}),
      },
    };
  }
  validarCampo(campo: string) {
    if (this.bloqueado()) return;
    const e = { ...this.errores() },
      r = inventarioComandoSchema.safeParse(this.entradaCruda());
    delete e[campo];
    if (!r.success && r.error.issues.some((i) => i.path.at(-1) === campo))
      e[campo] = ERRORES[campo] ?? 'Revisa este dato.';
    this.errores.set(e);
  }
  private comando() {
    const r = inventarioComandoSchema.safeParse(this.entradaCruda());
    if (!r.success) {
      const e: Record<string, string> = {};
      for (const i of r.error.issues) {
        const c = String(i.path.at(-1));
        e[c] = ERRORES[c] ?? 'Revisa los datos de la captura.';
      }
      this.errores.set(e);
      return null;
    }
    return r.data;
  }
  private vigente(l: Local, contexto: string) {
    return (
      this.local() === l &&
      l.datos.vigente(l.ambito) &&
      this.contexto() === contexto &&
      this.puedeConsultar()
    );
  }
  private async comprobar(i: IntentoInventario) {
    try {
      return await firstValueFrom(
        this.api.request('POST', '/inventario/comprobar', inventarioComprobacionSchema, {
          body: { comando: i.comando },
          idempotencia: i.clave,
          silenciosa: true,
        }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }
  private async aceptar(l: Local, contexto: string, i: IntentoInventario, r: Comprobacion) {
    const p = this.acceso.sesion()?.perfil;
    if (!this.vigente(l, contexto) || !p) return;
    if (r.movimiento.empresa_id !== p.empresa.id || r.movimiento.creado_por !== p.membresia.id)
      throw new Error('Respuesta de otro contexto.');
    await l.intentos.terminar(i.clave);
    if (!this.vigente(l, contexto)) return;
    this.intento.set(null);
    this.editando.set(false);
    this.resultado.set(r);
    this.aviso.set(
      r.captura_coincide
        ? 'Movimiento registrado.'
        : 'Se registró una captura anterior de este intento. Revisa el movimiento antes de registrar otra.',
    );
    this.sync.sincronizarAhora();
  }
  async guardar(e?: Event) {
    e?.preventDefault();
    const l = this.local(),
      contexto = this.contexto();
    if (!l || this.ocupado() || !this.puedeMover() || this.resultado()) return;
    const anterior = this.intento(),
      comando = anterior && !this.editando() ? anterior.comando : this.comando();
    if (!comando) return;
    if (
      (!anterior || this.editando()) &&
      (!this.pagina()?.listo ||
        !this.pagina()?.filas.some((p) => p.producto_id === this.producto()))
    ) {
      this.error.set('Elige un producto disponible en el almacén.');
      return;
    }
    this.ocupado.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      const i =
        anterior && this.editando()
          ? await l.intentos.corregir(anterior.clave, comando)
          : (anterior ?? (await l.intentos.preparar(comando)));
      if (!this.vigente(l, contexto)) return;
      this.intento.set(i);
      this.editando.set(false);
      let r = await this.comprobar(i);
      if (!this.vigente(l, contexto)) return;
      if (!r) {
        if (!this.puedeMover()) return;
        try {
          await firstValueFrom(
            this.api.request(
              'POST',
              '/inventario/' + RUTAS[i.comando.tipo],
              movimientoRespuestaSchema,
              { body: i.comando.entrada, idempotencia: i.clave, silenciosa: true },
            ),
          );
        } catch (e) {
          if (!this.vigente(l, contexto)) return;
          r = await this.comprobar(i);
          if (!r) throw e;
        }
        if (!this.vigente(l, contexto)) return;
        r ??= await this.comprobar(i);
      }
      if (!r) throw new Error('No se pudo comprobar el registro.');
      await this.aceptar(l, contexto, i, r);
    } catch (e) {
      if (this.vigente(l, contexto))
        this.error.set(
          e instanceof ApiError
            ? e.message
            : this.intento()
              ? 'No se pudo confirmar el movimiento. Conservamos la captura para comprobarla.'
              : 'No se pudo guardar la captura en este dispositivo. No se envió ningún movimiento. Vuelve a intentar.',
        );
    } finally {
      if (this.local() === l && this.contexto() === contexto) this.ocupado.set(false);
    }
  }
  async comprobarRegistro(corregir = false) {
    const l = this.local(),
      i = this.intento(),
      contexto = this.contexto();
    if (!l || !i || this.ocupado() || !this.puedeConsultar() || (corregir && !this.puedeMover()))
      return;
    this.ocupado.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      const r = await this.comprobar(i);
      if (!this.vigente(l, contexto)) return;
      if (r) await this.aceptar(l, contexto, i, r);
      else {
        this.editando.set(corregir);
        this.aviso.set(
          corregir
            ? 'Corrige la captura. Se conservará el mismo intento.'
            : 'Todavía no hay un movimiento confirmado. Conserva esta captura para reintentar.',
        );
      }
    } catch (e) {
      if (this.vigente(l, contexto))
        this.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo comprobar. Vuelve a intentar con conexión.',
        );
    } finally {
      if (this.local() === l && this.contexto() === contexto) this.ocupado.set(false);
    }
  }
  nueva() {
    if (!this.resultado() || this.intento() || this.ocupado()) return;
    this.resultado.set(null);
    this.aviso.set('');
    this.error.set('');
    this.limpiarCampos();
  }
  reabrir() {
    if (!this.ocupado()) this.revision.update((r) => r + 1);
  }
  ionViewWillEnter() {
    this.activa.set(true);
    this.revision.update((r) => r + 1);
  }
  ionViewWillLeave() {
    this.activa.set(false);
    this.resultado.set(null);
  }
}
