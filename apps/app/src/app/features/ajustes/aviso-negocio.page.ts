import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  IonAlert,
  IonButton,
  IonCheckbox,
  IonContent,
  IonInput,
  IonTextarea,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  avisoNegocioConsultaSchema,
  avisoNegocioRespuestaSchema,
  configuracionAvisoNegocioSchema,
  generarAvisoNegocio,
  MARCA_BORRADOR_LEGAL,
  type AvisoNegocioRespuesta,
  type ConfiguracionAvisoNegocio,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { SessionService } from '../../core/session.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';

const CAMPOS = [
  { clave: 'responsable', etiqueta: 'Nombre de la persona o negocio responsable', maximo: 200 },
  { clave: 'domicilio', etiqueta: 'Domicilio del responsable', maximo: 1000 },
  { clave: 'area_arco', etiqueta: 'Persona o área que atiende datos personales', maximo: 200 },
  { clave: 'correo_arco', etiqueta: 'Correo para solicitudes de datos personales', maximo: 254 },
  { clave: 'finalidades_principales', etiqueta: 'Finalidades principales', maximo: 2500 },
  {
    clave: 'finalidades_secundarias',
    etiqueta: 'Finalidades secundarias (opcional)',
    maximo: 2500,
  },
  {
    clave: 'medios_limitar_uso',
    etiqueta: 'Cómo limitar el uso de datos o revocar el consentimiento',
    maximo: 1500,
  },
  { clave: 'medio_cambios', etiqueta: 'Dónde se comunicarán los cambios al aviso', maximo: 1000 },
] as const;
type Campo = (typeof CAMPOS)[number]['clave'];
type Captura = Record<Campo, string>;
type Dato = ConfiguracionAvisoNegocio['datos_tratados'][number];
const VACIO: Captura = {
  responsable: '',
  domicilio: '',
  area_arco: '',
  correo_arco: '',
  finalidades_principales: '',
  finalidades_secundarias: '',
  medios_limitar_uso: '',
  medio_cambios: '',
};
const CONSULTAR = { permiso: 'privacidad.administrar', consulta: true } as const;
const ruta = '/empresa/privacidad/aviso';

@Component({
  selector: 'nu-aviso-negocio',
  imports: [
    RouterLink,
    FormsModule,
    IonAlert,
    IonButton,
    IonCheckbox,
    IonContent,
    IonInput,
    IonTextarea,
    EsqueletoListaComponent,
  ],
  styleUrls: ['./administracion.css', './aviso-negocio.css'],
  template: `<ion-content
    ><main class="administracion aviso-negocio" [attr.aria-busy]="cargando()">
      <header>
        <div>
          <a routerLink="/ajustes">Volver a Ajustes</a>
          <h1>Aviso del negocio</h1>
          <p class="ayuda">Prepara el aviso para las personas cuyos datos guarda tu negocio.</p>
        </div>
        <ion-button fill="outline" [disabled]="!puedeConsultar() || ocupado()" (click)="recargar()"
          >Consultar aviso</ion-button
        >
      </header>
      <p class="aviso">
        {{ marca }}. Revisa el tratamiento real de tu negocio antes de usar este texto.
      </p>
      @if (!red.enLinea() || !acceso.sesion()) {
        <p class="aviso" role="status">
          Conéctate para consultar o guardar el aviso. La captura de esta vista se conserva mientras
          permanezcas en ella.
        </p>
      }
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      @if (mensaje()) {
        <p class="aviso" role="status">{{ mensaje() }}</p>
      }
      @if (cargando()) {
        <nu-esqueleto-lista />
      }
      @if (cargado()) {
        <p class="ayuda">
          {{ datos()?.publicacion ? 'Publicado como borrador.' : 'Sin publicar.' }} Guardar no
          publica.
        </p>
        @if (!puedeEditar() && red.enLinea()) {
          <p class="aviso">Puedes consultar el aviso. Tu acceso actual no permite modificarlo.</p>
        }
        <form (ngSubmit)="guardar()" novalidate>
          <fieldset [disabled]="!puedeEditar() || ocupado()">
            <legend>Datos y tratamiento del negocio</legend>
            <div class="campos">
              @for (c of campos; track c.clave) {
                <div
                  class="campo"
                  [class.ancho]="
                    c.clave !== 'responsable' &&
                    c.clave !== 'area_arco' &&
                    c.clave !== 'correo_arco'
                  "
                >
                  @if (
                    c.clave === 'responsable' ||
                    c.clave === 'area_arco' ||
                    c.clave === 'correo_arco'
                  ) {
                    <ion-input
                      [label]="c.etiqueta"
                      labelPlacement="stacked"
                      fill="outline"
                      [type]="c.clave === 'correo_arco' ? 'email' : 'text'"
                      [inputmode]="c.clave === 'correo_arco' ? 'email' : 'text'"
                      [autocomplete]="c.clave === 'correo_arco' ? 'email' : 'off'"
                      [maxlength]="c.maximo"
                      [attr.aria-describedby]="
                        errorCampo(c.clave) ? 'aviso-error-' + c.clave : null
                      "
                      [value]="captura()[c.clave]"
                      (ionInput)="cambiar(c.clave, $event.detail.value)"
                      (ionBlur)="tocar(c.clave)"
                    />
                  } @else {
                    <ion-textarea
                      [label]="c.etiqueta"
                      labelPlacement="stacked"
                      fill="outline"
                      [rows]="3"
                      [autoGrow]="true"
                      [maxlength]="c.maximo"
                      [attr.aria-describedby]="
                        errorCampo(c.clave) ? 'aviso-error-' + c.clave : null
                      "
                      [value]="captura()[c.clave]"
                      (ionInput)="cambiar(c.clave, $event.detail.value)"
                      (ionBlur)="tocar(c.clave)"
                    />
                  }
                  @if (
                    c.clave === 'finalidades_principales' || c.clave === 'finalidades_secundarias'
                  ) {
                    <p class="ayuda">
                      Una finalidad por renglón, hasta ocho. No escribas datos de clientes.
                    </p>
                  }
                  @if (errorCampo(c.clave)) {
                    <p class="error-campo" [id]="'aviso-error-' + c.clave">
                      {{ errorCampo(c.clave) }}
                    </p>
                  }
                </div>
              }
            </div>
            <fieldset class="categorias">
              <legend>Datos que trata el negocio</legend>
              @for (d of categorias; track d.clave) {
                <ion-checkbox
                  [checked]="seleccion().includes(d.clave)"
                  (ionChange)="seleccionar(d.clave, $event.detail.checked)"
                  >{{ d.etiqueta }}</ion-checkbox
                >
              }
              @if (errorCampo('datos_tratados')) {
                <p class="error-campo">{{ errorCampo('datos_tratados') }}</p>
              }
            </fieldset>
          </fieldset>
          <p class="ayuda">
            Declara solo lo que hace tu negocio. Generar el texto no registra entrega ni
            consentimiento de clientes.
          </p>
          <ion-button
            type="submit"
            [disabled]="!puedeEditar() || ocupado() || requiereConsulta()"
            >{{ ocupado() ? 'Procesando' : 'Guardar borrador' }}</ion-button
          >
          @if (requiereConsulta()) {
            <p class="aviso">
              Consulta de nuevo el aviso antes de guardar. Tu propuesta sigue en los campos.
            </p>
          }
        </form>
        <section class="publicacion" aria-labelledby="publicacion-titulo">
          <h2 id="publicacion-titulo">Página pública</h2>
          @if (datos()?.publicacion; as publicada) {
            <p><a [routerLink]="['/privacidad/aviso', publicada.id]">Abrir aviso público</a></p>
          }
          <p>{{ datos()?.publicacion ? 'Publicado como borrador' : 'Sin publicar' }}</p>
          <p class="ayuda">
            Guardar no publica. La página muestra la última copia que publicaste, aunque después
            edites el borrador.
          </p>
          <div class="acciones">
            <ion-button
              fill="outline"
              [disabled]="!puedeEditar() || ocupado() || sucio() || !datos() || requiereConsulta()"
              (click)="publicar()"
              >{{ datos()?.publicacion ? 'Actualizar publicación' : 'Publicar aviso' }}</ion-button
            >
            @if (datos()?.publicacion) {
              <ion-button
                fill="outline"
                color="danger"
                [disabled]="!puedeEditar() || ocupado() || sucio() || requiereConsulta()"
                (click)="retirar()"
                >Retirar aviso público</ion-button
              >
            }
          </div>
          @if (sucio()) {
            <p class="ayuda">Guarda los cambios antes de publicar o retirar el aviso.</p>
          }
        </section>
        <section aria-labelledby="previa-titulo">
          <h2 id="previa-titulo">Vista previa del borrador</h2>
          @if (previa(); as p) {
            <div class="acciones">
              <ion-button fill="clear" (click)="copiar('simplificado')"
                >Copiar aviso simplificado</ion-button
              ><ion-button fill="clear" (click)="copiar('integral')"
                >Copiar aviso integral</ion-button
              >
            </div>
            <h3>Aviso simplificado</h3>
            <p class="texto-aviso">{{ p.simplificado }}</p>
            <details>
              <summary>Leer aviso integral</summary>
              <p class="texto-aviso">{{ p.integral }}</p>
            </details>
          } @else {
            <p class="ayuda">Completa los datos y selecciona las categorías para ver el texto.</p>
          }
        </section>
      }
      <ion-alert
        [isOpen]="dialogo() !== null"
        [header]="dialogo()?.titulo"
        [message]="dialogo()?.mensaje"
        [buttons]="botones()"
        (didDismiss)="cerrarDialogo($event)"
      /></main
  ></ion-content>`,
})
export class AvisoNegocioPage {
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly sesion = inject(SessionService);
  readonly marca = MARCA_BORRADOR_LEGAL;
  readonly campos = CAMPOS;
  readonly categorias: ReadonlyArray<{ clave: Dato; etiqueta: string }> = [
    { clave: 'identificacion', etiqueta: 'Identificación' },
    { clave: 'contacto', etiqueta: 'Contacto' },
    { clave: 'fiscales', etiqueta: 'Datos fiscales' },
    { clave: 'operaciones', etiqueta: 'Ventas, pagos y saldos' },
  ];
  readonly datos = signal<AvisoNegocioRespuesta | null>(null);
  readonly captura = signal<Captura>({ ...VACIO });
  readonly seleccion = signal<Dato[]>([]);
  private readonly base = signal('');
  readonly cargado = signal(false);
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly requiereConsulta = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');
  private readonly tocados = signal<string[]>([]);
  private readonly intento = signal(false);
  private readonly activa = signal(true);
  private lectura = 0;
  private destruido = false;
  private ultimaIdentidad = '';
  readonly dialogo = signal<{ titulo: string; mensaje: string; verbo: string } | null>(null);
  private resolver: ((valor: boolean) => void) | null = null;
  readonly botones = computed(() => [
    { text: 'Volver', role: 'cancel' },
    { text: this.dialogo()?.verbo ?? 'Continuar', role: 'confirmar' },
  ]);
  private readonly identidad = computed(() => {
    const p = this.acceso.sesion()?.perfil ?? this.acceso.local();
    return p
      ? JSON.stringify([p.usuario.id, p.empresa.id, p.membresia.id, this.sesion.contextoActual()])
      : '';
  });
  readonly puedeConsultar = computed(
    () => this.red.enLinea() && !!this.acceso.sesion() && this.acceso.permite(CONSULTAR),
  );
  readonly puedeEditar = computed(
    () => this.puedeConsultar() && this.acceso.permite({ ...CONSULTAR, escritura: true }),
  );
  private readonly propuesta = computed(() => ({
    ...this.captura(),
    datos_tratados: this.seleccion(),
    finalidades_principales: this.lineas(this.captura().finalidades_principales),
    finalidades_secundarias: this.lineas(this.captura().finalidades_secundarias),
  }));
  readonly validacion = computed(() => configuracionAvisoNegocioSchema.safeParse(this.propuesta()));
  readonly previa = computed(() => {
    const v = this.validacion();
    return v.success ? generarAvisoNegocio(v.data) : null;
  });
  readonly sucio = computed(() => JSON.stringify(this.propuesta()) !== this.base());
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.resolver?.(false);
    });
    effect(() => {
      const activa = this.activa(),
        clave = this.identidad(),
        permitido = this.acceso.permite(CONSULTAR),
        enLinea = this.red.enLinea();
      untracked(() => {
        if (clave !== this.ultimaIdentidad || !permitido) {
          this.ultimaIdentidad = clave;
          this.reiniciar();
        }
        if (clave && permitido && enLinea && !this.cargado() && !this.cargando() && activa)
          void this.cargar();
      });
    });
  }
  ionViewWillEnter() {
    this.activa.set(true);
  }
  ionViewWillLeave() {
    this.activa.set(false);
  }
  private lineas(v: string) {
    return v
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
  }
  private reiniciar() {
    this.lectura++;
    this.datos.set(null);
    this.captura.set({ ...VACIO });
    this.seleccion.set([]);
    this.cargado.set(false);
    this.cargando.set(false);
    this.ocupado.set(false);
    this.requiereConsulta.set(false);
    this.error.set('');
    this.mensaje.set('');
    this.tocados.set([]);
    this.intento.set(false);
    this.dialogo.set(null);
    this.resolver?.(false);
    this.resolver = null;
    this.base.set(JSON.stringify(this.propuesta()));
  }
  cambiar(campo: Campo, valor: string | null | undefined) {
    this.captura.update((c) => ({ ...c, [campo]: valor ?? '' }));
  }
  tocar(campo: string) {
    this.tocados.update((t) => [...new Set([...t, campo])]);
  }
  seleccionar(dato: Dato, seleccionado: boolean) {
    this.seleccion.update((v) =>
      seleccionado ? [...new Set([...v, dato])] : v.filter((d) => d !== dato),
    );
    this.tocar('datos_tratados');
  }
  errorCampo(campo: string) {
    if (!this.intento() && !this.tocados().includes(campo)) return '';
    const v = this.validacion();
    return v.success ? '' : (v.error.issues.find((i) => i.path[0] === campo)?.message ?? '');
  }
  private vigente(clave: string) {
    return !this.destruido && clave === this.identidad() && this.acceso.permite(CONSULTAR);
  }
  private adoptar(d: AvisoNegocioRespuesta | null) {
    this.datos.set(d);
    const c = d?.configuracion;
    this.captura.set(
      c
        ? {
            ...c,
            finalidades_principales: c.finalidades_principales.join('\n'),
            finalidades_secundarias: c.finalidades_secundarias.join('\n'),
          }
        : { ...VACIO },
    );
    this.seleccion.set(c ? [...c.datos_tratados] : []);
    this.base.set(JSON.stringify(this.propuesta()));
    this.intento.set(false);
    this.tocados.set([]);
    this.requiereConsulta.set(false);
    this.cargado.set(true);
  }
  private async cargar() {
    if (!this.activa() || !this.puedeConsultar() || this.cargando() || this.ocupado()) return;
    const lectura = ++this.lectura;
    const clave = this.identidad();
    this.cargando.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(
        this.api.request('GET', ruta, avisoNegocioConsultaSchema, { silenciosa: true }),
      );
      if (this.vigente(clave) && this.activa() && lectura === this.lectura) this.adoptar(r.aviso);
    } catch (e: unknown) {
      if (this.vigente(clave) && this.activa() && lectura === this.lectura) {
        if (e instanceof ApiError && e.status === 403) this.reiniciar();
        this.error.set(
          e instanceof ApiError ? e.message : 'No se pudo consultar el aviso. Vuelve a intentar.',
        );
      }
    } finally {
      if (this.vigente(clave) && lectura === this.lectura) this.cargando.set(false);
    }
  }
  private confirmar(titulo: string, mensaje: string, verbo: string) {
    if (this.resolver) return Promise.resolve(false);
    this.dialogo.set({ titulo, mensaje, verbo });
    return new Promise<boolean>((r) => (this.resolver = r));
  }
  cerrarDialogo(e: CustomEvent<{ role?: string }>) {
    this.dialogo.set(null);
    this.resolver?.(e.detail.role === 'confirmar');
    this.resolver = null;
  }
  async puedeSalir() {
    return (
      !this.ocupado() &&
      (!this.sucio() ||
        this.confirmar(
          'Descartar cambios del aviso',
          'La propuesta que no guardaste se perderá.',
          'Descartar cambios',
        ))
    );
  }
  async recargar() {
    const clave = this.identidad();
    if (await this.puedeSalir()) if (this.vigente(clave)) await this.cargar();
  }
  async guardar() {
    this.intento.set(true);
    const v = this.validacion();
    if (!v.success) {
      this.error.set('Revisa los campos del aviso y selecciona los datos que trata tu negocio.');
      return;
    }
    if (!this.puedeEditar() || this.ocupado() || this.requiereConsulta()) return;
    await this.escribir('guardar', v.data);
  }
  async publicar() {
    const clave = this.identidad();
    if (
      !this.puedeEditar() ||
      this.sucio() ||
      !this.datos() ||
      this.ocupado() ||
      this.requiereConsulta()
    )
      return;
    if (
      await this.confirmar(
        'Publicar aviso del negocio',
        'El nombre, domicilio, correo y texto del aviso guardado serán accesibles por su enlace público. Es un borrador que requiere revisión de un abogado.',
        'Publicar aviso',
      )
    )
      if (this.vigente(clave) && this.puedeEditar()) await this.escribir('publicar');
  }
  async retirar() {
    const clave = this.identidad();
    if (
      !this.puedeEditar() ||
      this.sucio() ||
      !this.datos()?.publicacion ||
      this.ocupado() ||
      this.requiereConsulta()
    )
      return;
    if (
      await this.confirmar(
        'Retirar aviso público',
        'El enlace dejará de mostrar el aviso. El borrador y sus versiones históricas se conservan.',
        'Retirar aviso público',
      )
    )
      if (this.vigente(clave) && this.puedeEditar()) await this.escribir('retirar');
  }
  private async escribir(
    accion: 'guardar' | 'publicar' | 'retirar',
    configuracion?: ConfiguracionAvisoNegocio,
  ) {
    const clave = this.identidad(),
      anterior = this.datos();
    this.ocupado.set(true);
    this.error.set('');
    this.mensaje.set('');
    try {
      const d = await firstValueFrom(
        this.api.request(
          accion === 'guardar' ? 'PUT' : 'POST',
          ruta + (accion === 'guardar' ? '' : '/' + accion),
          avisoNegocioRespuestaSchema,
          {
            body:
              accion === 'guardar'
                ? { ...(anterior ? { version: anterior.version } : {}), configuracion }
                : { version: anterior?.version },
            silenciosa: true,
          },
        ),
      );
      if (!this.vigente(clave) || !this.activa()) return;
      if ((anterior && d.id !== anterior.id) || d.version !== (anterior ? anterior.version + 1 : 1))
        throw Error('Respuesta distinta.');
      this.adoptar(d);
      this.mensaje.set(
        accion === 'guardar'
          ? 'Borrador guardado. La publicación no cambió.'
          : accion === 'publicar'
            ? 'Aviso publicado como borrador.'
            : 'Aviso público retirado.',
      );
    } catch (e: unknown) {
      if (this.vigente(clave)) {
        this.requiereConsulta.set(true);
        this.error.set(
          e instanceof ApiError && e.code === 'VERSION_CONFLICT'
            ? 'El aviso cambió. Tu propuesta se conserva; consulta antes de volver a guardar.'
            : 'No se pudo confirmar el cambio. Tu propuesta se conserva; consulta el aviso antes de reintentar.',
        );
      }
    } finally {
      if (this.vigente(clave)) this.ocupado.set(false);
    }
  }
  async copiar(tipo: 'integral' | 'simplificado') {
    const p = this.previa(),
      clave = this.identidad();
    if (!p || !this.acceso.permite(CONSULTAR)) return;
    try {
      await navigator.clipboard.writeText(p[tipo]);
      if (this.vigente(clave)) this.mensaje.set('Texto del borrador copiado.');
    } catch {
      if (this.vigente(clave))
        this.error.set('No se pudo copiar. Selecciona el texto de la vista previa para copiarlo.');
    }
  }
}
