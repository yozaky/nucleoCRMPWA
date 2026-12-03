import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon, IonInput } from '@ionic/angular';
import { clienteSchema, cotizacionSchema, formatearImporte, productoRespuestaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { monedaRegistro, notaVentaGuardadaSchema } from '../../data/moneda-registro.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { ACCESO_CATALOGO } from '../../data/editor-productos.js';

interface ResultadoBusqueda {
  readonly clave: string;
  readonly tipo: 'Cliente' | 'Producto' | 'Nota' | 'Cotización';
  readonly titulo: string;
  readonly detalle: string;
  readonly ruta: string;
}

const normalizar = (v: string) =>
  v.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');

@Component({
  selector: 'nu-buscador-inicio',
  standalone: true,
  imports: [RouterLink, IonIcon, IonInput],
  template: `
    @if (visible()) {
      <section class="buscador-global" aria-label="Búsqueda rápida en el negocio">
        <ion-input
          #campoBusqueda
          label="Búsqueda rápida"
          labelPlacement="stacked"
          fill="outline"
          type="search"
          placeholder="Buscar cliente, producto, nota o cotización (atajo: /)"
          autocomplete="off"
          [clearInput]="true"
          [debounce]="180"
          [maxlength]="80"
          [value]="consulta()"
          (ionInput)="buscar($event.detail.value ?? '')"
          (keydown.escape)="limpiar()"
        >
          <ion-icon slot="start" name="search-outline" aria-hidden="true" />
        </ion-input>

        @if (consulta().trim().length >= 2) {
          <div
            class="resultados"
            role="region"
            aria-live="polite"
            aria-label="Resultados encontrados"
          >
            @if (cargando()) {
              <p class="estado">Buscando en el dispositivo…</p>
            } @else if (resultados().length === 0) {
              <p class="estado">Sin coincidencias para "{{ consulta().trim() }}".</p>
            } @else {
              <ul class="lista" role="list">
                @for (r of resultados(); track r.clave) {
                  <li>
                    <a [routerLink]="r.ruta" class="fila-res" (click)="limpiar()">
                      <span class="chip-tipo">{{ r.tipo }}</span>
                      <div class="texto-res">
                        <strong>{{ r.titulo }}</strong>
                        <span>{{ r.detalle }}</span>
                      </div>
                      <ion-icon name="chevron-forward-outline" aria-hidden="true" />
                    </a>
                  </li>
                }
              </ul>
            }
          </div>
        }
      </section>
    }
  `,
  styles: `
    .buscador-global {
      margin-block-end: 20px;
      display: grid;
      gap: 8px;
    }
    ion-input {
      --background: var(--nu-surface);
      --border-radius: var(--oui-r);
      min-height: 48px;
    }
    .resultados {
      padding: 8px;
      border-radius: var(--oui-r);
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      box-shadow: var(--nu-elevacion-panel);
    }
    .estado {
      margin: 0;
      padding: 10px 12px;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .lista {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 4px;
    }
    .fila-res {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 48px;
      padding: 8px 12px;
      border-radius: var(--oui-rc);
      text-decoration: none;
      color: inherit;
      transition: background var(--oui-t2) var(--oui-emph);
    }
    .fila-res:hover {
      background: var(--nu-primary-soft);
    }
    .chip-tipo {
      padding: 3px 10px;
      border-radius: 999px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: 11px;
      font-weight: 600;
      flex-shrink: 0;
    }
    .texto-res {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 2px;
    }
    .texto-res strong {
      font-size: var(--nu-font-14);
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .texto-res span {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .fila-res ion-icon {
      inline-size: 18px;
      block-size: 18px;
      color: var(--nu-text-muted);
      flex-shrink: 0;
    }
  `,
})
export class BuscadorInicioComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly campoBusqueda = viewChild<IonInput>('campoBusqueda');
  readonly base = inject(BASE_NAVEGACION);

  readonly consulta = signal('');
  readonly cargando = signal(false);
  readonly resultados = signal<readonly ResultadoBusqueda[]>([]);
  private revision = 0;

  readonly visible = computed(() => {
    return (
      this.acceso.permite({ permiso: 'clientes.ver', capacidad: 'crm', consulta: true }) ||
      this.acceso.permite({
        permiso: 'inventario.ver',
        algunaCapacidad: ['crm', 'ventas', 'inventario'],
        consulta: true,
      }) ||
      this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true })
    );
  });

  enfocar(): void {
    void this.campoBusqueda()?.setFocus();
  }

  limpiar(): void {
    this.revision++;
    this.consulta.set('');
    this.resultados.set([]);
    this.cargando.set(false);
  }

  async buscar(texto: string): Promise<void> {
    this.consulta.set(texto);
    const q = normalizar(texto.trim());
    const rev = ++this.revision;
    if (q.length < 2) {
      this.resultados.set([]);
      this.cargando.set(false);
      return;
    }

    const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
    if (!perfil) return;
    const empresaId = perfil.empresa.id;
    this.cargando.set(true);

    try {
      const datos = await this.dispositivo.abrir();
      if (rev !== this.revision) return;
      const base = datos.base;
      const encontrados: ResultadoBusqueda[] = [];

      if (this.acceso.permite({ permiso: 'clientes.ver', capacidad: 'crm', consulta: true })) {
        const clientes = await base
          .entidad('cliente')
          .where('empresa_id')
          .equals(empresaId)
          .toArray();
        for (const f of clientes) {
          if (f.eliminado_en) continue;
          const p = clienteSchema.safeParse(f.datos);
          if (!p.success || p.data.anonimizado_en) continue;
          const c = p.data;
          if (normalizar(`${c.nombre} ${c.telefono ?? ''} ${c.whatsapp ?? ''}`).includes(q)) {
            encontrados.push({
              clave: `cli-${c.id}`,
              tipo: 'Cliente',
              titulo: c.nombre,
              detalle:
                c.whatsapp ||
                c.telefono ||
                `Saldo ${formatearImporte(c.saldo_cache, this.acceso.moneda())}`,
              ruta: `${this.base}/clientes/${c.id}`,
            });
          }
          if (encontrados.length >= 3) break;
        }
      }

      if (
        this.acceso.permite({
          permiso: 'inventario.ver',
          algunaCapacidad: ['crm', 'ventas', 'inventario'],
          consulta: true,
        })
      ) {
        const puedeEditar = this.acceso.permite(ACCESO_CATALOGO);
        const productos = await base
          .entidad('producto')
          .where('empresa_id')
          .equals(empresaId)
          .toArray();
        let cont = 0;
        for (const f of productos) {
          if (f.eliminado_en) continue;
          const p = productoRespuestaSchema.safeParse(f.datos);
          if (!p.success || !p.data.activo) continue;
          const prod = p.data;
          if (normalizar(`${prod.nombre} ${prod.sku ?? ''}`).includes(q)) {
            encontrados.push({
              clave: `prod-${prod.id}`,
              tipo: 'Producto',
              titulo: prod.nombre,
              detalle: `${formatearImporte(prod.precio_venta, this.acceso.moneda())}${prod.sku ? ` · ${prod.sku}` : ''}`,
              ruta: puedeEditar
                ? `${this.base}/productos/${prod.id}/editar`
                : `${this.base}/productos`,
            });
            cont++;
          }
          if (cont >= 3) break;
        }
      }

      if (this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true })) {
        const [notas, cots] = await Promise.all([
          base.entidad('nota_venta').where('empresa_id').equals(empresaId).toArray(),
          base.entidad('cotizacion').where('empresa_id').equals(empresaId).toArray(),
        ]);
        let contNotas = 0;
        for (const f of notas) {
          if (f.eliminado_en) continue;
          const p = notaVentaGuardadaSchema.safeParse(f.datos);
          if (!p.success) continue;
          const n = p.data;
          if (normalizar(n.folio).includes(q)) {
            encontrados.push({
              clave: `nota-${n.id}`,
              tipo: 'Nota',
              titulo: n.folio,
              detalle: `${formatearImporte(n.total, monedaRegistro(f.datos))} · ${n.estado}`,
              ruta: `${this.base}/ventas/notas-venta/${n.id}`,
            });
            contNotas++;
          }
          if (contNotas >= 2) break;
        }
        let contCots = 0;
        for (const f of cots) {
          if (f.eliminado_en) continue;
          const p = cotizacionSchema.safeParse(f.datos);
          if (!p.success) continue;
          const c = p.data;
          if (normalizar(c.folio).includes(q)) {
            encontrados.push({
              clave: `cot-${c.id}`,
              tipo: 'Cotización',
              titulo: c.folio,
              detalle: `${formatearImporte(c.total, c.moneda)} · ${c.estado}`,
              ruta: `${this.base}/ventas/cotizaciones/${c.id}`,
            });
            contCots++;
          }
          if (contCots >= 2) break;
        }
      }

      if (rev === this.revision) {
        this.resultados.set(encontrados.slice(0, 8));
      }
    } catch {
      if (rev === this.revision) this.resultados.set([]);
    } finally {
      if (rev === this.revision) this.cargando.set(false);
    }
  }
}
