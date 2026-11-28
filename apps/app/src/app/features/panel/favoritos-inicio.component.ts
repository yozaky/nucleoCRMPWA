import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { starOutline, star, closeCircleOutline, personOutline, cubeOutline } from 'ionicons/icons';
import { liveQuery } from 'dexie';
import { clienteSchema, productoRespuestaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';

const CLAVE_FAVORITOS = 'nu_favoritos_inicio';

export interface FavoritoInicio {
  id: string;
  tipo: 'cliente' | 'producto';
  nombre: string;
}

function leerFavoritosGuardados(): string[] {
  try {
    const v = localStorage.getItem(CLAVE_FAVORITOS);
    if (!v) return [];
    const arr = JSON.parse(v);
    return Array.isArray(arr) ? arr.filter((x: unknown) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Accesos rapidos favoritos: el usuario fija clientes o productos
 * para acceso con un clic desde Inicio. Se guarda en localStorage.
 */
@Component({
  selector: 'nu-favoritos-inicio',
  standalone: true,
  imports: [RouterLink, IonIcon],
  template: `
    @if (favoritos().length > 0) {
      <section class="favoritos" aria-labelledby="titulo-favoritos">
        <div class="fav-cabecera">
          <div class="fav-titulo-linea">
            <ion-icon name="star" class="fav-icono-titulo" aria-hidden="true" />
            <h3 id="titulo-favoritos">Accesos rapidos</h3>
          </div>
        </div>
        <div class="fav-lista">
          @for (fav of favoritos(); track fav.id) {
            <a
              [routerLink]="
                fav.tipo === 'cliente'
                  ? base + '/clientes/' + fav.id
                  : base + '/productos/' + fav.id
              "
              class="fav-chip"
            >
              <ion-icon
                [name]="fav.tipo === 'cliente' ? 'person-outline' : 'cube-outline'"
                aria-hidden="true"
              />
              <span>{{ fav.nombre }}</span>
              <button
                type="button"
                class="fav-quitar"
                [attr.aria-label]="'Quitar ' + fav.nombre + ' de favoritos'"
                (click)="quitar($event, fav.id)"
              >
                <ion-icon name="close-circle-outline" aria-hidden="true" />
              </button>
            </a>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .favoritos {
      margin-block-end: 16px;
    }
    .fav-cabecera {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-block-end: 10px;
    }
    .fav-titulo-linea {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .fav-icono-titulo {
      color: var(--nu-warning);
      font-size: 18px;
    }
    h3 {
      margin: 0;
      font-size: var(--nu-font-16);
      font-weight: 600;
    }
    .fav-lista {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .fav-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      background: var(--nu-primary-soft);
      border: 1px solid color-mix(in srgb, var(--nu-primary) 20%, var(--nu-borde-suave));
      color: var(--nu-text);
      font-size: var(--nu-font-14);
      font-weight: 500;
      text-decoration: none;
      transition:
        background var(--oui-t2) var(--oui-emph),
        transform var(--oui-t2) var(--oui-spring);
      cursor: pointer;
    }
    .fav-chip:hover {
      background: color-mix(in srgb, var(--nu-primary) 18%, var(--nu-surface));
      transform: translateY(-1px);
    }
    .fav-chip ion-icon:first-child {
      font-size: 16px;
      color: var(--nu-primary);
    }
    .fav-quitar {
      display: inline-grid;
      place-items: center;
      background: none;
      border: none;
      padding: 0;
      margin-inline-start: 2px;
      cursor: pointer;
      color: var(--nu-text-muted);
      font-size: 16px;
      min-width: 24px;
      min-height: 24px;
    }
    .fav-quitar:hover {
      color: var(--nu-danger);
    }
  `,
})
export class FavoritosInicioComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly base = inject(BASE_NAVEGACION);

  readonly ids = signal<string[]>(leerFavoritosGuardados());
  readonly favoritos = signal<FavoritoInicio[]>([]);

  constructor() {
    addIcons({ starOutline, star, closeCircleOutline, personOutline, cubeOutline });

    let sub: { unsubscribe(): void } | undefined;
    this.destroyRef.onDestroy(() => sub?.unsubscribe());

    effect(() => {
      sub?.unsubscribe();
      const favIds = this.ids();
      const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
      if (!perfil || favIds.length === 0) {
        this.favoritos.set([]);
        return;
      }
      const empresaId = perfil.empresa.id;

      void this.dispositivo
        .abrir()
        .then((datos) => {
          const base = datos.base;
          sub = liveQuery(async () => {
            const resultado: FavoritoInicio[] = [];
            const [clientes, productos] = await Promise.all([
              base.entidad('cliente').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('producto').where('empresa_id').equals(empresaId).toArray(),
            ]);
            const mapaClientes = new Map<string, string>();
            for (const c of clientes) {
              if (c.eliminado_en) continue;
              const p = clienteSchema.safeParse(c.datos);
              if (p.success) mapaClientes.set(p.data.id, p.data.nombre);
            }
            const mapaProductos = new Map<string, string>();
            for (const pr of productos) {
              if (pr.eliminado_en) continue;
              const p = productoRespuestaSchema.safeParse(pr.datos);
              if (p.success) mapaProductos.set(p.data.id, p.data.nombre);
            }
            for (const id of favIds) {
              if (mapaClientes.has(id)) {
                resultado.push({ id, tipo: 'cliente', nombre: mapaClientes.get(id)! });
              } else if (mapaProductos.has(id)) {
                resultado.push({ id, tipo: 'producto', nombre: mapaProductos.get(id)! });
              }
            }
            return resultado;
          }).subscribe({
            next: (res) => this.favoritos.set(res),
          });
        })
        .catch(() => {});
    });
  }

  quitar(evento: Event, id: string): void {
    evento.preventDefault();
    evento.stopPropagation();
    const nuevos = this.ids().filter((f) => f !== id);
    this.ids.set(nuevos);
    try {
      localStorage.setItem(CLAVE_FAVORITOS, JSON.stringify(nuevos));
    } catch {
      // Sin almacenamiento disponible.
    }
  }

  static agregarFavorito(id: string): void {
    const actuales = leerFavoritosGuardados();
    if (actuales.includes(id)) return;
    const nuevos = [...actuales, id].slice(-20); // Maximo 20 favoritos
    try {
      localStorage.setItem(CLAVE_FAVORITOS, JSON.stringify(nuevos));
    } catch {
      // Sin almacenamiento disponible.
    }
  }

  static quitarFavorito(id: string): void {
    const actuales = leerFavoritosGuardados();
    const nuevos = actuales.filter((f) => f !== id);
    try {
      localStorage.setItem(CLAVE_FAVORITOS, JSON.stringify(nuevos));
    } catch {
      // Sin almacenamiento disponible.
    }
  }

  static esFavorito(id: string): boolean {
    return leerFavoritosGuardados().includes(id);
  }
}
