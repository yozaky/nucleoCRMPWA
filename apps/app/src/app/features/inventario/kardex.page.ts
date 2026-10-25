import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationStart, Router, RouterLink } from '@angular/router';
import { ScrollingModule } from '@angular/cdk/scrolling';
import { IonButton, IonContent, IonInput, IonItem, IonLabel, IonList } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  almacenSchema,
  productoRespuestaSchema,
  idSchema,
  movimientoKardexSchema,
  movimientosListaSchema,
  formatearCantidad,
  formatearImporte,
  compararCantidades,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import {
  comprobarKardex,
  tipoMovimiento,
  type MovimientoKardex,
  type PaginaKardex,
} from './presentacion-inventario.js';
@Component({
  selector: 'nu-kardex',
  imports: [
    ScrollingModule,
    RouterLink,
    IonButton,
    IonContent,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    EsqueletoListaComponent,
  ],
  templateUrl: './kardex.page.html',
  styleUrls: ['./inventario.css', './kardex.css'],
})
export class KardexPage {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly parametros = toSignal(this.ruta.paramMap, {
    initialValue: this.ruta.snapshot.paramMap,
  });
  private readonly consulta = toSignal(this.ruta.queryParamMap, {
    initialValue: this.ruta.snapshot.queryParamMap,
  });
  readonly id = computed(() => this.parametros().get('id'));
  readonly q = signal('');
  readonly cursores = signal<readonly (string | null)[]>([null]);
  readonly datos = signal<PaginaKardex | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly nombreProducto = signal('');
  readonly nombreAlmacen = signal('');
  private readonly activa = signal(true);
  private readonly revision = signal(0);
  readonly costos = computed(() => this.acceso.permite({ permiso: 'costos.ver', consulta: true }));
  readonly permitido = computed(() =>
    this.acceso.permite({ permiso: 'inventario.ver', capacidad: 'inventario', consulta: true }),
  );
  readonly detalle = computed(() => (this.id() ? (this.datos()?.datos[0] ?? null) : null));
  readonly cantidad = formatearCantidad;
  readonly importe = formatearImporte;
  readonly tipo = tipoMovimiento;
  readonly negativa = (c: string) => compararCantidades(c, '0') < 0;
  readonly ubicacion = computed(() => {
    const m = this.datos()?.datos[0];
    return {
      producto_id: m?.producto_id ?? this.consulta().get('producto_id'),
      almacen_id: m?.almacen_id ?? this.consulta().get('almacen_id'),
    };
  });
  private contexto() {
    return JSON.stringify([
      this.acceso.sesion(),
      this.acceso.local(),
      this.red.enLinea(),
      this.activa(),
      this.id(),
      this.consulta().get('producto_id'),
      this.consulta().get('almacen_id'),
    ]);
  }
  constructor() {
    const navegacion = this.router.events.subscribe((e) => {
      if (e instanceof NavigationStart) {
        this.activa.set(false);
        this.datos.set(null);
      }
    });
    inject(DestroyRef).onDestroy(() => navegacion.unsubscribe());
    effect((limpiar) => {
      const contexto = this.contexto(),
        activo = this.activa(),
        permitido = this.permitido(),
        enLinea = this.red.enLinea(),
        id = this.id(),
        ubicacion = this.consulta(),
        q = this.q(),
        cursor = this.cursores().at(-1) ?? null,
        costos = this.costos();
      this.revision();
      this.datos.set(null);
      this.nombreProducto.set('');
      this.nombreAlmacen.set('');
      this.error.set('');
      this.cargando.set(false);
      if (!activo) return;
      if (!permitido || !enLinea) {
        this.error.set(
          enLinea
            ? 'Tu acceso al inventario cambió.'
            : 'Conéctate para consultar el kardex. Las existencias descargadas siguen disponibles.',
        );
        return;
      }
      let viva = true;
      limpiar(() => {
        viva = false;
      });
      const vigente = () =>
        viva && contexto === this.contexto() && this.permitido() && this.red.enLinea();
      this.cargando.set(true);
      void (async () => {
        const sesion = this.acceso.sesion();
        if (!sesion) throw new Error('No hay sesión vigente.');
        let pagina: PaginaKardex;
        if (id) {
          const m = await firstValueFrom(
            this.api.request(
              'GET',
              '/inventario/movimientos/' + idSchema.parse(id),
              movimientoKardexSchema,
              { silenciosa: true },
            ),
          );
          if (m.id !== id.toLowerCase() || m.empresa_id !== sesion.perfil.empresa.id)
            throw new Error('Respuesta de otro movimiento.');
          pagina = comprobarKardex(
            { datos: [m], siguiente_cursor: null },
            sesion.perfil.empresa.id,
            m.almacen_id,
            m.producto_id,
            costos,
          );
        } else {
          const almacen = idSchema.parse(ubicacion.get('almacen_id')),
            producto = idSchema.parse(ubicacion.get('producto_id'));
          const d = await firstValueFrom(
            this.api.request('GET', '/inventario/movimientos', movimientosListaSchema, {
              params: {
                almacen_id: almacen,
                producto_id: producto,
                limit: 50,
                ...(q.trim() ? { q: q.trim() } : {}),
                ...(cursor ? { cursor } : {}),
              },
              silenciosa: true,
            }),
          );
          pagina = comprobarKardex(
            d,
            sesion.perfil.empresa.id,
            almacen.toLowerCase(),
            producto.toLowerCase(),
            costos,
          );
        }
        if (!vigente()) return;
        const almacen = pagina.datos[0]?.almacen_id ?? ubicacion.get('almacen_id'),
          producto = pagina.datos[0]?.producto_id ?? ubicacion.get('producto_id'),
          datos = await this.dispositivo.abrir(),
          ambito = datos.actual();
        if (
          !ambito ||
          ambito.contexto.empresa_id !== sesion.perfil.empresa.id ||
          ambito.contexto.usuario_id !== sesion.perfil.usuario.id ||
          ambito.contexto.membresia_id !== sesion.perfil.membresia.id
        )
          throw new Error('Cambió la cuenta local.');
        const nombres = await datos.base.transaction(
          'r',
          [datos.base.meta, datos.base.entidad('producto'), datos.base.entidad('almacen')],
          async () => {
            await datos.base.comprobarContexto(ambito.contexto);
            const p = producto
                ? await datos.base
                    .entidad('producto')
                    .get([ambito.contexto.empresa_id, producto.toLowerCase()])
                : undefined,
              a = almacen
                ? await datos.base
                    .entidad('almacen')
                    .get([ambito.contexto.empresa_id, almacen.toLowerCase()])
                : undefined;
            const nombre = (
              f: { id: string; datos: unknown } | undefined,
              entidad: 'producto' | 'almacen',
            ) => {
              if (!f)
                return entidad === 'producto'
                  ? 'Producto fuera de la copia local'
                  : 'Almacén fuera de la copia local';
              const d =
                entidad === 'producto'
                  ? productoRespuestaSchema.parse(f.datos)
                  : almacenSchema.parse(f.datos);
              if (d.empresa_id !== ambito.contexto.empresa_id || d.id !== f.id)
                throw new Error('Copia local de otro negocio.');
              return d.nombre;
            };
            return [nombre(p, 'producto'), nombre(a, 'almacen')] as const;
          },
        );
        if (vigente() && datos.vigente(ambito)) {
          this.nombreProducto.set(nombres[0]);
          this.nombreAlmacen.set(nombres[1]);
          this.datos.set(pagina);
        }
      })()
        .catch((e: unknown) => {
          if (vigente())
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo comprobar la historia. Actualiza la sincronización y vuelve a intentar.',
            );
        })
        .finally(() => {
          if (vigente()) this.cargando.set(false);
        });
    });
  }
  fecha(v: string) {
    const zona = this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'America/Mexico_City';
    return new Intl.DateTimeFormat('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: zona,
    }).format(new Date(v));
  }
  buscar(v: string) {
    this.q.set(v);
    this.cursores.set([null]);
  }
  actualizar() {
    this.revision.update((r) => r + 1);
  }
  avanzar() {
    const c = this.datos()?.siguiente_cursor;
    if (c && !this.cargando()) this.cursores.update((p) => [...p, c]);
  }
  anterior() {
    if (!this.cargando()) this.cursores.update((p) => (p.length > 1 ? p.slice(0, -1) : p));
  }
  ionViewWillEnter() {
    this.activa.set(true);
    this.actualizar();
  }
  ionViewWillLeave() {
    this.activa.set(false);
    this.datos.set(null);
  }
  referenciaVenta(m: MovimientoKardex) {
    return m.ref_tipo === 'nota_venta' ? m.ref_id : null;
  }
}
