import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, starOutline } from 'ionicons/icons';
import { liveQuery } from 'dexie';
import { clienteSchema, formatearImporte } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { monedaRegistro, notaVentaGuardadaSchema } from '../../data/moneda-registro.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';

interface ClienteFrecuente {
  readonly id: string;
  readonly nombre: string;
  readonly iniciales: string;
  readonly notas: number;
  readonly total: number;
}

/**
 * Muestra los 5 clientes con mayor volumen comprado en notas emitidas locales.
 */
@Component({
  selector: 'nu-top-clientes-crm',
  standalone: true,
  imports: [RouterLink, IonIcon],
  template: `
    @if (permitido() && filas().length > 0) {
      <section class="tarjeta-frecuentes" aria-labelledby="titulo-mejores-clientes">
        <div class="cabecera-frec">
          <div class="titulo-frec">
            <span class="icono-frec" aria-hidden="true">
              <ion-icon name="star-outline" />
            </span>
            <div>
              <h3 id="titulo-mejores-clientes">Clientes frecuentes</h3>
              <p class="sub-frec">Mayores compradores en este dispositivo</p>
            </div>
          </div>
          <a [routerLink]="base + '/clientes'" class="enlace-frec">
            <span>Directorio</span>
            <ion-icon name="chevron-forward-outline" aria-hidden="true" />
          </a>
        </div>

        <ul class="lista-frec" role="list">
          @for (c of filas(); track c.id) {
            <li>
              <a [routerLink]="[base + '/clientes', c.id]" class="fila-frec">
                <span class="avatar-frec" aria-hidden="true">{{ c.iniciales }}</span>
                <div class="texto-frec">
                  <strong>{{ c.nombre }}</strong>
                  <span class="numero">
                    {{ c.notas }} nota{{ c.notas === 1 ? '' : 's' }} emitida{{
                      c.notas === 1 ? '' : 's'
                    }}
                  </span>
                </div>
                <strong class="monto-frec numero">{{ moneda(c.total) }}</strong>
              </a>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    .tarjeta-frecuentes {
      padding: 18px 20px;
      border-radius: var(--nu-radius-panel);
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      box-shadow: var(--nu-sombra-suave);
      display: grid;
      gap: 12px;
    }
    .cabecera-frec {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .titulo-frec {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .icono-frec {
      display: inline-grid;
      place-items: center;
      inline-size: 36px;
      block-size: 36px;
      border-radius: 12px;
      background: var(--nu-warning-soft);
      color: var(--nu-warning);
      font-size: 18px;
      flex-shrink: 0;
    }
    .titulo-frec h3 {
      margin: 0;
      font-size: var(--nu-font-16);
      font-weight: 600;
    }
    .sub-frec {
      margin: 2px 0 0;
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .enlace-frec {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-primary);
      text-decoration: none;
    }
    .lista-frec {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 6px;
    }
    .fila-frec {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: var(--oui-rc);
      text-decoration: none;
      color: inherit;
      transition: background var(--oui-t1) var(--oui-emph);
    }
    .fila-frec:hover {
      background: var(--nu-surface-2);
    }
    .avatar-frec {
      display: inline-grid;
      place-items: center;
      inline-size: 34px;
      block-size: 34px;
      border-radius: 50%;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: var(--nu-font-12);
      font-weight: 600;
      flex-shrink: 0;
    }
    .texto-frec {
      display: grid;
      gap: 1px;
      min-width: 0;
    }
    .texto-frec strong {
      font-size: var(--nu-font-14);
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .texto-frec span {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .monto-frec {
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-text);
    }
    .numero {
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class TopClientesCrmComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly base = inject(BASE_NAVEGACION);

  readonly permitido = computed(
    () =>
      this.acceso.permite({ permiso: 'clientes.ver', capacidad: 'crm', consulta: true }) &&
      this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true }),
  );
  readonly filas = signal<readonly ClienteFrecuente[]>([]);

  constructor() {
    addIcons({ starOutline, chevronForwardOutline });
    let sub: { unsubscribe(): void } | undefined;
    this.destroyRef.onDestroy(() => sub?.unsubscribe());

    effect(() => {
      sub?.unsubscribe();
      const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
      const moneda = this.acceso.moneda();
      if (!perfil || !this.permitido()) {
        this.filas.set([]);
        return;
      }
      const empresaId = perfil.empresa.id;

      void this.dispositivo
        .abrir()
        .then((datos) => {
          const base = datos.base;
          sub = liveQuery(async () => {
            const [clientes, notas] = await Promise.all([
              base.entidad('cliente').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('nota_venta').where('empresa_id').equals(empresaId).toArray(),
            ]);

            const nombres = new Map<string, string>();
            for (const c of clientes) {
              if (c.eliminado_en) continue;
              const pc = clienteSchema.safeParse(c.datos);
              if (pc.success) nombres.set(pc.data.id, pc.data.nombre);
            }

            const acumulado = new Map<string, { notas: number; total: number }>();
            for (const n of notas) {
              if (n.eliminado_en || monedaRegistro(n.datos) !== moneda) continue;
              const pn = notaVentaGuardadaSchema.safeParse(n.datos);
              if (!pn.success || pn.data.estado !== 'emitida') continue;
              const previo = acumulado.get(pn.data.cliente_id) ?? { notas: 0, total: 0 };
              previo.notas += 1;
              previo.total += parseFloat(pn.data.total) || 0;
              acumulado.set(pn.data.cliente_id, previo);
            }

            return [...acumulado.entries()]
              .map(([id, v]) => {
                const nombre = nombres.get(id) ?? 'Cliente';
                const iniciales = nombre
                  .trim()
                  .split(/\s+/u)
                  .slice(0, 2)
                  .map((p) => p[0] ?? '')
                  .join('')
                  .toLocaleUpperCase('es-MX');
                return { id, nombre, iniciales: iniciales || 'CL', ...v };
              })
              .filter((c) => c.total > 0)
              .sort((a, b) => b.total - a.total)
              .slice(0, 5);
          }).subscribe({
            next: (lista) => this.filas.set(lista),
          });
        })
        .catch(() => {});
    });
  }

  moneda(valor: number): string {
    return formatearImporte(valor.toFixed(2), this.acceso.moneda());
  }
}
