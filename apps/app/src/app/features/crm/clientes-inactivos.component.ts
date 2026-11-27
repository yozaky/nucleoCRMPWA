import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { liveQuery } from 'dexie';
import { clienteSchema, cotizacionSchema, notaVentaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { NuevaTareaModalComponent } from '../panel/nueva-tarea-modal.component.js';

interface ClienteInactivo {
  id: string;
  nombre: string;
  diasSinCompra: number;
  telefonoWhatsapp: string | null;
}

function enlaceWhatsappDirecto(numero: string, nombre: string): string {
  const digitos = numero.replace(/\D/gu, '');
  const normalizado = digitos.length === 10 ? `52${digitos}` : digitos;
  const texto = encodeURIComponent(
    `Hola ${nombre}, te saludamos para saber cómo vas y si necesitas resurtir algún pedido.`,
  );
  return `https://wa.me/${normalizado}?text=${texto}`;
}

@Component({
  selector: 'nu-clientes-inactivos',
  standalone: true,
  imports: [RouterLink, IonButton, IonIcon, NuevaTareaModalComponent],
  template: `
    @if (inactivos().length > 0 && !oculto()) {
      <section class="tarjeta-inactivos" aria-labelledby="titulo-inactivos">
        <div class="cabecera-inactivos">
          <div class="titulo-bloque">
            <span class="icono-alerta" aria-hidden="true">
              <ion-icon name="time-outline" />
            </span>
            <div>
              <h2 id="titulo-inactivos">Clientes por reactivar ({{ inactivos().length }})</h2>
              <p class="sub">No registran ventas ni cotizaciones en los últimos 30 días.</p>
            </div>
          </div>
          <div class="controles">
            <ion-button fill="clear" size="small" (click)="expandido.set(!expandido())">
              {{ expandido() ? 'Ocultar lista' : 'Ver sugerencias' }}
            </ion-button>
          </div>
        </div>

        @if (expandido()) {
          <ul class="lista-inactivos" role="list">
            @for (c of inactivos().slice(0, 5); track c.id) {
              <li class="fila-inactivo">
                <div class="info">
                  <a [routerLink]="['/clientes', c.id]" class="nombre">{{ c.nombre }}</a>
                  <span class="dias">
                    {{
                      c.diasSinCompra >= 999
                        ? 'Sin compras registradas'
                        : c.diasSinCompra + ' días sin actividad'
                    }}
                  </span>
                </div>
                <div class="acciones">
                  @if (c.telefonoWhatsapp) {
                    <a
                      class="btn-accion wa"
                      [href]="enlaceWa(c.telefonoWhatsapp, c.nombre)"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ion-icon name="logo-whatsapp" aria-hidden="true" />
                      <span>WhatsApp</span>
                    </a>
                  }
                  <button type="button" class="btn-accion" (click)="abrirTareaPara(c.nombre)">
                    <ion-icon name="add-outline" aria-hidden="true" />
                    <span>Seguimiento</span>
                  </button>
                </div>
              </li>
            }
          </ul>
        }
      </section>

      <nu-nueva-tarea-modal
        [abierto]="modalAbierto()"
        [tituloInicial]="tituloTarea()"
        (cerrada)="modalAbierto.set(false)"
      />
    }
  `,
  styles: `
    .tarjeta-inactivos {
      margin-block-end: 16px;
      padding: 14px 18px;
      border-radius: var(--nu-radius-panel);
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      border-inline-start: 4px solid var(--nu-warning);
      box-shadow: var(--nu-sombra-suave);
      display: grid;
      gap: 12px;
    }
    .cabecera-inactivos {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .titulo-bloque {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .icono-alerta {
      display: inline-grid;
      place-items: center;
      inline-size: 36px;
      block-size: 36px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--nu-warning) 15%, transparent);
      color: var(--nu-warning);
      font-size: 20px;
      flex-shrink: 0;
    }
    h2 {
      margin: 0;
      font-size: var(--nu-font-16);
      font-weight: 600;
    }
    .sub {
      margin: 2px 0 0;
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .lista-inactivos {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
    }
    .fila-inactivo {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 12px;
      border-radius: var(--oui-rc);
      background: var(--nu-surface-2);
    }
    .info {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .nombre {
      font-weight: 600;
      font-size: var(--nu-font-14);
      color: var(--nu-text);
      text-decoration: none;
    }
    .nombre:hover {
      color: var(--nu-primary);
      text-decoration: underline;
    }
    .dias {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .acciones {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .btn-accion {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 36px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      color: var(--nu-text);
      font: inherit;
      font-size: var(--nu-font-12);
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
    }
    .btn-accion.wa {
      color: var(--nu-success);
      border-color: color-mix(in srgb, var(--nu-success) 40%, var(--nu-borde-suave));
    }
    .btn-accion:hover {
      border-color: var(--nu-primary);
      color: var(--nu-primary);
    }
  `,
})
export class ClientesInactivosComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly inactivos = signal<readonly ClienteInactivo[]>([]);
  readonly expandido = signal(false);
  readonly oculto = signal(false);
  readonly modalAbierto = signal(false);
  readonly tituloTarea = signal('');

  readonly enlaceWa = enlaceWhatsappDirecto;

  constructor() {
    let sub: { unsubscribe(): void } | undefined;
    this.destroyRef.onDestroy(() => sub?.unsubscribe());

    effect(() => {
      sub?.unsubscribe();
      const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
      if (
        !perfil ||
        !this.acceso.permite({ permiso: 'clientes.ver', capacidad: 'crm', consulta: true })
      ) {
        this.inactivos.set([]);
        return;
      }
      const empresaId = perfil.empresa.id;

      void this.dispositivo
        .abrir()
        .then((datos) => {
          const base = datos.base;
          sub = liveQuery(async () => {
            const [clientes, notas, cots] = await Promise.all([
              base.entidad('cliente').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('nota_venta').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('cotizacion').where('empresa_id').equals(empresaId).toArray(),
            ]);

            const ultimaActividad = new Map<string, number>();
            const registrarFecha = (clienteId: string, fechaIso: string) => {
              const ms = Date.parse(fechaIso);
              if (Number.isNaN(ms)) return;
              const prev = ultimaActividad.get(clienteId) ?? 0;
              if (ms > prev) ultimaActividad.set(clienteId, ms);
            };

            for (const n of notas) {
              if (n.eliminado_en) continue;
              const p = notaVentaSchema.safeParse(n.datos);
              if (p.success && p.data.estado !== 'cancelada') {
                registrarFecha(p.data.cliente_id, p.data.fecha_emision);
              }
            }
            for (const c of cots) {
              if (c.eliminado_en) continue;
              const p = cotizacionSchema.safeParse(c.datos);
              if (p.success) registrarFecha(p.data.cliente_id, p.data.fecha_emision);
            }

            const ahora = Date.now();
            const msPorDia = 86_400_000;
            const lista: ClienteInactivo[] = [];

            for (const f of clientes) {
              if (f.eliminado_en) continue;
              const p = clienteSchema.safeParse(f.datos);
              if (!p.success) continue;
              const cli = p.data;
              if (cli.ciclo !== 'cliente' || cli.anonimizado_en || cli.bloqueado_en) continue;
              const ultMs = ultimaActividad.get(cli.id);
              const dias = ultMs ? Math.floor((ahora - ultMs) / msPorDia) : 999;
              if (dias >= 30) {
                lista.push({
                  id: cli.id,
                  nombre: cli.nombre,
                  diasSinCompra: dias,
                  telefonoWhatsapp: cli.whatsapp ?? cli.telefono ?? null,
                });
              }
            }

            lista.sort((a, b) => a.diasSinCompra - b.diasSinCompra);
            return lista;
          }).subscribe({
            next: (res) => this.inactivos.set(res),
          });
        })
        .catch(() => {});
    });
  }

  abrirTareaPara(nombre: string): void {
    this.tituloTarea.set(`Dar seguimiento a ${nombre}`);
    this.modalAbierto.set(true);
  }
}
