import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { liveQuery } from 'dexie';
import { clienteSchema, cotizacionSchema, formatearImporte } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import {
  monedaRegistro,
  notaVentaGuardadaSchema,
  pagoGuardadoSchema,
} from '../../data/moneda-registro.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { diaEnZona } from '../../data/crm-fechas.js';

interface FilaAccion {
  readonly clave: string;
  readonly etiqueta: string;
  readonly titulo: string;
  readonly detalle: string;
  readonly ruta: string;
  readonly whatsappUrl: string | null;
  readonly alerta: boolean;
}

interface FilaReciente {
  readonly clave: string;
  readonly tipo: string;
  readonly titulo: string;
  readonly detalle: string;
  readonly ruta: string;
  readonly fechaOrden: number;
  readonly esBorrador: boolean;
}

function waDirecto(numero: string | null | undefined, texto: string): string | null {
  if (!numero) return null;
  const digitos = numero.replace(/\D/gu, '');
  if (digitos.length < 10) return null;
  const normalizado = digitos.length === 10 ? `52${digitos}` : digitos;
  return `https://wa.me/${normalizado}?text=${encodeURIComponent(texto)}`;
}

@Component({
  selector: 'nu-actividad-inicio',
  standalone: true,
  imports: [RouterLink, IonIcon],
  template: `
    @if (visible()) {
      <section class="tarjeta-actividad" aria-labelledby="titulo-actividad">
        <div class="cabecera">
          <h2 id="titulo-actividad">Seguimiento y actividad</h2>
          <div class="seg" role="group" aria-label="Vista de seguimiento">
            <button
              type="button"
              [attr.aria-pressed]="pestana() === 'atender'"
              (click)="pestana.set('atender')"
            >
              Por atender ({{ porAtender().length }})
            </button>
            <button
              type="button"
              [attr.aria-pressed]="pestana() === 'recientes'"
              (click)="pestana.set('recientes')"
            >
              Retomar / Recientes
            </button>
          </div>
        </div>

        @if (pestana() === 'atender') {
          @if (porAtender().length === 0) {
            <p class="vacio">Sin cobros vencidos ni cotizaciones rezagadas al día de hoy.</p>
          } @else {
            <ul class="lista" role="list">
              @for (item of porAtender(); track item.clave) {
                <li class="fila" [class.alerta]="item.alerta">
                  <div class="info">
                    <span class="badge" [class.alerta]="item.alerta">{{ item.etiqueta }}</span>
                    <a [routerLink]="item.ruta" class="titulo">{{ item.titulo }}</a>
                    <span class="detalle">{{ item.detalle }}</span>
                  </div>
                  <div class="acciones">
                    @if (item.whatsappUrl) {
                      <a
                        class="btn-wa"
                        [href]="item.whatsappUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ion-icon name="logo-whatsapp" aria-hidden="true" />
                        <span>WhatsApp</span>
                      </a>
                    }
                    <a [routerLink]="item.ruta" class="btn-ir">
                      <span>Abrir</span>
                      <ion-icon name="chevron-forward-outline" aria-hidden="true" />
                    </a>
                  </div>
                </li>
              }
            </ul>
          }
        } @else {
          @if (recientes().length === 0) {
            <p class="vacio">Aún no hay movimientos guardados recientemente.</p>
          } @else {
            <ul class="lista" role="list">
              @for (item of recientes(); track item.clave) {
                <li class="fila">
                  <div class="info">
                    <span class="badge" [class.borrador]="item.esBorrador">{{ item.tipo }}</span>
                    <a [routerLink]="item.ruta" class="titulo">{{ item.titulo }}</a>
                    <span class="detalle">{{ item.detalle }}</span>
                  </div>
                  <a [routerLink]="item.ruta" class="btn-ir">
                    <span>{{ item.esBorrador ? 'Retomar' : 'Ver' }}</span>
                    <ion-icon name="chevron-forward-outline" aria-hidden="true" />
                  </a>
                </li>
              }
            </ul>
          }
        }
      </section>
    }
  `,
  styles: `
    .tarjeta-actividad {
      padding: 18px 20px;
      border-radius: var(--nu-radius-panel);
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      box-shadow: var(--nu-elevacion-panel);
      display: grid;
      gap: 14px;
    }
    .cabecera {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    h2 {
      margin: 0;
      font-size: var(--nu-font-18);
      font-weight: 600;
    }
    .seg {
      display: inline-flex;
      gap: 3px;
      padding: 3px;
      border-radius: 999px;
      background: var(--nu-surface-2);
      border: 1px solid var(--nu-borde-suave);
    }
    .seg button {
      min-height: 36px;
      padding: 0 12px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--nu-text-muted);
      font: inherit;
      font-size: var(--nu-font-12);
      font-weight: 600;
      cursor: pointer;
    }
    .seg button[aria-pressed='true'] {
      background: var(--nu-primary);
      color: var(--nu-on-primary);
    }
    .vacio {
      margin: 0;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .lista {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
    }
    .fila {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 12px 14px;
      border-radius: var(--oui-rc);
      background: var(--nu-surface-2);
    }
    .fila.alerta {
      border-inline-start: 3px solid var(--nu-warning);
    }
    .info {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .badge {
      width: fit-content;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: 11px;
      font-weight: 600;
    }
    .badge.alerta {
      background: color-mix(in srgb, var(--nu-warning) 16%, transparent);
      color: var(--nu-warning);
    }
    .badge.borrador {
      background: color-mix(in srgb, var(--nu-accent) 16%, transparent);
      color: var(--nu-accent);
    }
    .titulo {
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-text);
      text-decoration: none;
    }
    .titulo:hover {
      color: var(--nu-primary);
      text-decoration: underline;
    }
    .detalle {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
      font-variant-numeric: tabular-nums;
    }
    .acciones {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .btn-wa,
    .btn-ir {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-height: 36px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      color: var(--nu-text);
      font-size: var(--nu-font-12);
      font-weight: 600;
      text-decoration: none;
    }
    .btn-wa {
      color: var(--nu-success);
      border-color: color-mix(in srgb, var(--nu-success) 40%, var(--nu-borde-suave));
    }
    .btn-ir:hover,
    .btn-wa:hover {
      border-color: var(--nu-primary);
      color: var(--nu-primary);
    }
  `,
})
export class ActividadInicioComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly base = inject(BASE_NAVEGACION);

  readonly pestana = signal<'atender' | 'recientes'>('atender');
  readonly porAtender = signal<readonly FilaAccion[]>([]);
  readonly recientes = signal<readonly FilaReciente[]>([]);

  readonly visible = computed(
    () =>
      this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true }) ||
      this.acceso.permite({ permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true }),
  );

  constructor() {
    let sub: { unsubscribe(): void } | undefined;
    this.destroyRef.onDestroy(() => sub?.unsubscribe());

    effect(() => {
      sub?.unsubscribe();
      const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
      if (!perfil || !this.visible()) return;
      const empresaId = perfil.empresa.id;
      const zona = this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'America/Mexico_City';

      void this.dispositivo
        .abrir()
        .then((datos) => {
          const base = datos.base;
          sub = liveQuery(async () => {
            const hoy = diaEnZona(new Date().toISOString(), zona);
            const limiteHace3Dias = Date.now() - 3 * 86_400_000;

            const [clientesRaw, notasRaw, cotsRaw, pagosRaw] = await Promise.all([
              base.entidad('cliente').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('nota_venta').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('cotizacion').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('pago').where('empresa_id').equals(empresaId).toArray(),
            ]);

            const clientes = new Map<string, { nombre: string; tel: string | null }>();
            for (const f of clientesRaw) {
              if (f.eliminado_en) continue;
              const p = clienteSchema.safeParse(f.datos);
              if (p.success) {
                clientes.set(p.data.id, {
                  nombre: p.data.nombre,
                  tel: p.data.whatsapp ?? p.data.telefono ?? null,
                });
              }
            }

            const acciones: FilaAccion[] = [];
            const movs: FilaReciente[] = [];

            for (const f of notasRaw) {
              if (f.eliminado_en) continue;
              const p = notaVentaGuardadaSchema.safeParse(f.datos);
              if (!p.success || p.data.estado === 'cancelada') continue;
              const n = p.data;
              const cli = clientes.get(n.cliente_id);
              const nombreCli = cli?.nombre ?? 'Cliente';
              const saldo = parseFloat(n.saldo) || 0;

              if (
                n.estado === 'emitida' &&
                saldo > 0 &&
                n.fecha_vencimiento &&
                n.fecha_vencimiento < hoy
              ) {
                acciones.push({
                  clave: `ven-${n.id}`,
                  etiqueta: 'Cobro vencido',
                  titulo: `${n.folio} · ${nombreCli}`,
                  detalle: `Saldo ${formatearImporte(n.saldo, monedaRegistro(f.datos))} · Venció ${n.fecha_vencimiento}`,
                  ruta: `${this.base}/ventas/notas-venta/${n.id}`,
                  whatsappUrl: waDirecto(
                    cli?.tel,
                    `Hola ${nombreCli}, te recordamos tu nota ${n.folio} con saldo pendiente de ${formatearImporte(n.saldo, monedaRegistro(f.datos))}.`,
                  ),
                  alerta: true,
                });
              }

              movs.push({
                clave: `mov-n-${n.id}`,
                tipo: n.estado === 'borrador' ? 'Borrador por emitir' : 'Nota emitida',
                titulo: `${n.folio} · ${nombreCli}`,
                detalle: `${formatearImporte(n.total, monedaRegistro(f.datos))} · ${n.fecha_emision}`,
                ruta: `${this.base}/ventas/notas-venta/${n.id}`,
                fechaOrden: Date.parse(n.actualizado_en ?? n.fecha_emision) || 0,
                esBorrador: n.estado === 'borrador',
              });
            }

            for (const f of cotsRaw) {
              if (f.eliminado_en) continue;
              const p = cotizacionSchema.safeParse(f.datos);
              if (!p.success) continue;
              const c = p.data;
              const cli = clientes.get(c.cliente_id);
              const nombreCli = cli?.nombre ?? 'Cliente';
              const fechaMs = Date.parse(c.enviada_en ?? c.fecha_emision) || 0;

              if (c.estado === 'enviada' && fechaMs > 0 && fechaMs <= limiteHace3Dias) {
                acciones.push({
                  clave: `cot-${c.id}`,
                  etiqueta: 'Cotización sin respuesta',
                  titulo: `${c.folio} · ${nombreCli}`,
                  detalle: `Total ${formatearImporte(c.total, c.moneda)} · Enviada ${c.fecha_emision}`,
                  ruta: `${this.base}/ventas/cotizaciones/${c.id}`,
                  whatsappUrl: waDirecto(
                    cli?.tel,
                    `Hola ${nombreCli}, damos seguimiento a tu cotización ${c.folio} por ${formatearImporte(c.total, c.moneda)}.`,
                  ),
                  alerta: false,
                });
              }

              if (c.estado === 'borrador' || c.estado === 'enviada' || c.estado === 'aceptada') {
                movs.push({
                  clave: `mov-c-${c.id}`,
                  tipo: c.estado === 'borrador' ? 'Cotización en borrador' : 'Cotización',
                  titulo: `${c.folio} · ${nombreCli}`,
                  detalle: `${formatearImporte(c.total, c.moneda)} · ${c.estado}`,
                  ruta: `${this.base}/ventas/cotizaciones/${c.id}`,
                  fechaOrden: Date.parse(c.actualizado_en ?? c.fecha_emision) || 0,
                  esBorrador: c.estado === 'borrador',
                });
              }
            }

            for (const f of pagosRaw) {
              if (f.eliminado_en) continue;
              const p = pagoGuardadoSchema.safeParse(f.datos);
              if (!p.success || p.data.estado === 'cancelado') continue;
              const pg = p.data;
              const nombreCli = clientes.get(pg.cliente_id)?.nombre ?? 'Cliente';
              movs.push({
                clave: `mov-p-${pg.id}`,
                tipo: 'Cobro recibido',
                titulo: `${pg.folio_recibo ?? 'Abono'} · ${nombreCli}`,
                detalle: `${formatearImporte(pg.monto, pg.moneda)} · ${pg.fecha_pago}`,
                ruta: `${this.base}/cobranza`,
                fechaOrden: Date.parse(pg.actualizado_en ?? pg.fecha_pago) || 0,
                esBorrador: false,
              });
            }

            movs.sort((a, b) => {
              if (a.esBorrador !== b.esBorrador) return a.esBorrador ? -1 : 1;
              return b.fechaOrden - a.fechaOrden;
            });

            return {
              atender: acciones.slice(0, 4),
              recientes: movs.slice(0, 4),
            };
          }).subscribe({
            next: ({ atender, recientes }) => {
              this.porAtender.set(atender);
              this.recientes.set(recientes);
            },
          });
        })
        .catch(() => {});
    });
  }
}
