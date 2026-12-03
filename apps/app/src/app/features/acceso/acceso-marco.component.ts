import { Component, inject, input } from '@angular/core';
import { IonContent } from '@ionic/angular/ion-content';
import { TemaService } from '../../core/tema.service.js';

/**
 * Marco del acceso con el diseño v2: panel lateral decorativo (aurora, órbita y
 * notas), barra superior con marca y conmutador de tema, y el área del
 * formulario donde cada página proyecta su contenido real.
 * Los estilos viven en acceso-marco.css (tomados de NuevoLogin/angular).
 */
@Component({
  selector: 'nu-acceso-marco',
  standalone: true,
  imports: [IonContent],
  template: `
    <ion-content [attr.data-theme]="tema.oscuro() ? 'dark' : 'light'">
      <div class="app" [attr.data-theme]="tema.oscuro() ? 'dark' : 'light'">
        <aside class="panel" aria-hidden="true">
          <div class="aurora"><i class="au1"></i><i class="au2"></i><i class="au3"></i></div>
          <div class="stars"></div>
          <div class="brand">
            <svg class="mark" viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="9"></rect>
              <polygon
                points="16,2.5 27.5,9.2 27.5,22.8 16,29.5 4.5,22.8 4.5,9.2"
                fill="none"
                stroke="#ffffff"
                stroke-opacity="0.34"
                stroke-width="1.4"
                stroke-linejoin="round"
              ></polygon>
              <polygon
                points="9.5,11 13.4,13.2 13.4,22.5 9.5,20.3"
                fill="#ffffff"
                fill-opacity="0.68"
              ></polygon>
              <polygon
                points="22.5,21 18.6,18.8 18.6,9.5 22.5,11.7"
                fill="#ffffff"
                fill-opacity="0.46"
              ></polygon>
              <polygon points="9.5,11 13.6,8.8 22.5,21 18.4,23.2" fill="#ffffff"></polygon>
            </svg>
            Núcleo<span class="tag">CRM</span>
          </div>
          <div class="pitch">
            <h2>Tu negocio, en un <em>solo núcleo.</em></h2>
            <p>Lleva en un solo lugar lo que hoy vive en WhatsApp, libretas y hojas de Excel.</p>
          </div>
          <div class="stage">
            <div class="orbit">
              <div class="glow"></div>
              <div class="tick t1"></div>
              <div class="tick t2"></div>
              <div class="ring o1"></div>
              <div class="track"></div>
              <div class="ring o2"></div>
              <div class="pulse p-teal"></div>
              <div class="pulse p-amber"></div>
              <div class="pulse p-violet"></div>
              <div class="halo"></div>
              <div class="core">
                <svg viewBox="0 0 32 32" aria-hidden="true">
                  <polygon
                    points="16,2.5 27.5,9.2 27.5,22.8 16,29.5 4.5,22.8 4.5,9.2"
                    fill="none"
                    stroke="#0B46C8"
                    stroke-opacity="0.34"
                    stroke-width="1.4"
                    stroke-linejoin="round"
                  ></polygon>
                  <polygon
                    points="9.5,11 13.4,13.2 13.4,22.5 9.5,20.3"
                    fill="#0B46C8"
                    fill-opacity="0.68"
                  ></polygon>
                  <polygon
                    points="22.5,21 18.6,18.8 18.6,9.5 22.5,11.7"
                    fill="#0B46C8"
                    fill-opacity="0.46"
                  ></polygon>
                  <polygon points="9.5,11 13.6,8.8 22.5,21 18.4,23.2" fill="#0B46C8"></polygon>
                </svg>
              </div>
              <div class="arm sat" style="--a: 40deg"><i class="k-teal"></i></div>
              <div class="arm sat" style="--a: 165deg"><i class="k-amber"></i></div>
              <div class="arm sat" style="--a: 285deg"><i class="k-violet"></i></div>
              <div class="arm" style="--a: 0deg">
                <div class="chip d1">
                  <div class="in k-teal">
                    <span class="ic"
                      ><svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                        <circle cx="9" cy="7" r="4"></circle>
                        <path
                          d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"
                        ></path></svg></span
                    >Clientes<b class="bd">+12</b>
                  </div>
                </div>
              </div>
              <div class="arm" style="--a: 90deg">
                <div class="chip d2">
                  <div class="in k-sky">
                    <span class="ic"
                      ><svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>
                        <path d="M3 6h18"></path>
                        <path d="M16 10a4 4 0 0 1-8 0"></path></svg></span
                    >Ventas<b class="bd">+18%</b>
                  </div>
                </div>
              </div>
              <div class="arm" style="--a: 180deg">
                <div class="chip d3">
                  <div class="in k-amber">
                    <span class="ic"
                      ><svg viewBox="0 0 24 24" aria-hidden="true">
                        <rect x="2" y="6" width="20" height="12" rx="2"></rect>
                        <circle cx="12" cy="12" r="2"></circle>
                        <path d="M6 12h.01M18 12h.01"></path></svg></span
                    >Cobros<b class="bd">3</b>
                  </div>
                </div>
              </div>
              <div class="arm" style="--a: 270deg">
                <div class="chip d4">
                  <div class="in k-violet">
                    <span class="ic"
                      ><svg viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"
                        ></path>
                        <path d="M3.3 7L12 12l8.7-5M12 22V12"></path></svg></span
                    >Inventario<b class="bd">24</b>
                  </div>
                </div>
              </div>
            </div>
            <div class="float f-sales">
              <div class="fs-h"><span>Ventas · semana</span><b class="up">+18%</b></div>
              <div class="fs-n">$48,250</div>
              <svg class="spark" viewBox="0 0 144 34" aria-hidden="true">
                <defs>
                  <linearGradient id="nu-acceso-spark" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#8FD0FF" stop-opacity=".55"></stop>
                    <stop offset="1" stop-color="#8FD0FF" stop-opacity="0"></stop>
                  </linearGradient>
                </defs>
                <path
                  d="M0 27L17 22L33 25L50 15L68 19L85 9L102 13L120 4L144 7V34H0z"
                  fill="url(#nu-acceso-spark)"
                ></path>
                <path
                  class="sl"
                  pathLength="1"
                  d="M0 27L17 22L33 25L50 15L68 19L85 9L102 13L120 4L144 7"
                  fill="none"
                  stroke="#8FD0FF"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                ></path>
                <circle cx="144" cy="7" r="3" fill="#fff"></circle>
              </svg>
            </div>
            <div class="float f-paid">
              <span class="okc"
                ><svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5"></path></svg
              ></span>
              <div><b>Cobro recibido</b><small>Pedido #1024 · $1,250</small></div>
            </div>
          </div>
          <ul class="notes">
            <li class="k-teal">
              <span class="ni"
                ><svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="5" y="2" width="14" height="20" rx="2"></rect>
                  <path d="M12 18h.01"></path></svg></span
              >En el celular y en la computadora, con la misma cuenta
            </li>
            <li class="k-amber">
              <span class="ni"
                ><svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                  <path d="M9 12l2 2 4-4"></path></svg></span
              >Cada negocio ve solo sus propios datos
            </li>
          </ul>
        </aside>

        <div class="side">
          <header class="top">
            <div class="brand">
              <svg class="mark" viewBox="0 0 32 32" aria-hidden="true">
                <rect width="32" height="32" rx="9"></rect>
                <polygon
                  points="16,2.5 27.5,9.2 27.5,22.8 16,29.5 4.5,22.8 4.5,9.2"
                  fill="none"
                  stroke="currentColor"
                  stroke-opacity="0.34"
                  stroke-width="1.4"
                  stroke-linejoin="round"
                ></polygon>
                <polygon
                  points="9.5,11 13.4,13.2 13.4,22.5 9.5,20.3"
                  fill="currentColor"
                  fill-opacity="0.68"
                ></polygon>
                <polygon
                  points="22.5,21 18.6,18.8 18.6,9.5 22.5,11.7"
                  fill="currentColor"
                  fill-opacity="0.46"
                ></polygon>
                <polygon points="9.5,11 13.6,8.8 22.5,21 18.4,23.2" fill="currentColor"></polygon>
              </svg>
              Núcleo
            </div>
            <button
              class="icon"
              type="button"
              [attr.aria-label]="etiquetaTema()"
              (click)="cambiarTema()"
            >
              @if (tema.oscuro()) {
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="4"></circle>
                  <path
                    d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
                  ></path>
                </svg>
              } @else {
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"></path>
                </svg>
              }
            </button>
          </header>

          <div class="main" [class.amplio]="ancho() === 'amplio'">
            <h1 class="h1">{{ titulo() }}</h1>
            <p class="lead">{{ descripcion() }}</p>
            <ng-content />
          </div>
        </div>
      </div>
    </ion-content>
  `,
  styleUrl: './acceso-marco.css',
})
export class AccesoMarcoComponent {
  readonly titulo = input.required<string>();
  readonly descripcion = input.required<string>();
  /** 'amplio' ensancha la columna del formulario (registro usa dos columnas). */
  readonly ancho = input<'normal' | 'amplio'>('normal');

  readonly tema = inject(TemaService);

  constructor() {
    // Idempotente: sincroniza el estado del tema con la preferencia guardada.
    this.tema.iniciar();
  }

  cambiarTema(): void {
    this.tema.cambiar(this.tema.oscuro() ? 'claro' : 'oscuro');
  }

  etiquetaTema(): string {
    return this.tema.oscuro() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  }
}
