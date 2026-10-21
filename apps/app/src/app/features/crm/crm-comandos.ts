import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  idSchema,
  notaCrearEntradaSchema,
  actividadCrearSchema,
  tareaCrearEntradaSchema,
  tareaSchema,
  tareaCompletarSchema,
  type Tarea,
  oportunidadCrearEntradaSchema,
  oportunidadSchema,
  oportunidadMoverSchema,
  type Oportunidad,
  plantillaRenderSchema,
  plantillaRenderRespuestaSchema,
  clienteRespuestaSchema,
  enlaceWhatsApp,
} from 'shared';
import { AccesoService, type RequisitoAcceso } from '../../core/acceso.service.js';
import { ApiClient, type EsquemaRespuesta } from '../../core/api-client.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import { RepositorioNotas } from '../../data/repositorio-notas.js';
import { RepositorioActividades } from '../../data/repositorio-actividades.js';
import { RepositorioTareas } from '../../data/repositorio-tareas.js';
import { RepositorioOportunidades } from '../../data/repositorio-oportunidades.js';
import type { BaseLocal } from '../../data/base-local.js';
import type { ContextoLocal } from '../../data/modelos-locales.js';

/** Las altas admitidas confirman primero en Dexie; los comandos REST exigen conexión. */
@Injectable()
export class CrmComandos {
  private readonly acceso = inject(AccesoService);
  private readonly api = inject(ApiClient);
  private readonly dispositivo = inject(DatosDispositivoService);
  readonly red = inject(RedService);
  private readonly sync = inject(SyncService);
  private async local<T>(
    accion: (base: BaseLocal, contexto: ContextoLocal) => Promise<{ datos: T }>,
    requisito: RequisitoAcceso = { permiso: 'clientes.editar', capacidad: 'crm', escritura: true },
  ): Promise<T> {
    const datos = await this.dispositivo.abrir();
    const ambito = datos.actual();
    const comprobar = () => {
      const perfil = this.acceso.sesion()?.perfil;
      if (
        !ambito ||
        !datos.vigente(ambito) ||
        !this.acceso.permite(requisito) ||
        perfil?.membresia.id !== ambito.contexto.membresia_id ||
        perfil.usuario.id !== ambito.contexto.usuario_id ||
        perfil.empresa.id !== ambito.contexto.empresa_id
      )
        throw new Error('El acceso cambió. Vuelve a abrir la pantalla.');
    };
    comprobar();
    const r = await datos.base.transaction('rw', datos.base.tables, async () => {
      comprobar();
      const r = await accion(datos.base, ambito!.contexto);
      comprobar();
      return r;
    });
    comprobar();
    this.sync.sincronizarAhora();
    return r.datos;
  }
  async ejecutar<T extends { empresa_id: string }>(
    metodo: 'POST' | 'PATCH',
    ruta: string,
    esquema: EsquemaRespuesta<T>,
    body: unknown,
    requisito: RequisitoAcceso = { permiso: 'clientes.editar', capacidad: 'crm', escritura: true },
  ) {
    const datos = await this.dispositivo.abrir();
    const ambito = datos.actual();
    const comprobar = () => {
      if (!this.red.enLinea()) throw new Error('Conéctate a internet para guardar.');
      if (
        !ambito ||
        !datos.vigente(ambito) ||
        !this.acceso.permite(requisito) ||
        this.acceso.sesion()?.perfil.membresia.id !== ambito.contexto.membresia_id
      )
        throw new Error('El acceso cambió. Vuelve a abrir la pantalla.');
    };
    comprobar();
    const r = await firstValueFrom(
      this.api.request(metodo, ruta, esquema, { body, silenciosa: true }),
    );
    comprobar();
    if (r.empresa_id !== ambito!.contexto.empresa_id)
      throw new Error('No se pudo comprobar la respuesta.');
    this.sync.sincronizarAhora();
    return r;
  }
  nota(cliente: string, contenido: string) {
    const e = notaCrearEntradaSchema.parse({ contenido, fijada: false });
    return this.local((base, contexto) =>
      new RepositorioNotas(base, contexto).crear({ ...e, cliente_id: idSchema.parse(cliente) }),
    );
  }
  actividad(cliente: string, tipo: 'llamada' | 'whatsapp' | 'correo' | 'visita', resumen: string) {
    const e = actividadCrearSchema.parse({ tipo, resumen });
    return this.local((base, contexto) =>
      new RepositorioActividades(base, contexto).crear(cliente, e),
    );
  }
  tarea(entrada: unknown) {
    const e = tareaCrearEntradaSchema.parse(entrada);
    return this.local((base, contexto) => new RepositorioTareas(base, contexto).crear(e), {
      permiso: 'crm.tareas',
      capacidad: 'crm_avanzado',
      escritura: true,
    });
  }
  async completar(tarea: Tarea) {
    const datos = await this.dispositivo.abrir();
    const ambito = datos.actual();
    const fila = ambito
      ? await datos.base.entidad('tarea').get([ambito.contexto.empresa_id, tarea.id])
      : null;
    if (
      !ambito ||
      !datos.vigente(ambito) ||
      !fila ||
      fila.estado_sync !== 'sincronizado' ||
      fila.version_servidor === null ||
      fila.datos.version !== tarea.version
    )
      throw new Error('Espera a que se confirme el envío de la tarea antes de completarla.');
    return this.ejecutar(
      'POST',
      `/tareas/${idSchema.parse(tarea.id)}/completar`,
      tareaSchema,
      tareaCompletarSchema.parse({ version: tarea.version }),
      { permiso: 'crm.tareas', capacidad: 'crm_avanzado', escritura: true },
    );
  }
  oportunidad(entrada: unknown) {
    const e = oportunidadCrearEntradaSchema.parse(entrada);
    return this.local((base, contexto) => new RepositorioOportunidades(base, contexto).crear(e), {
      permiso: 'crm.oportunidades',
      capacidad: 'crm_avanzado',
      escritura: true,
    });
  }
  mover(o: Oportunidad, etapa_id: string, motivo_perdida: string | null) {
    const e = oportunidadMoverSchema.parse({ version: o.version, etapa_id, motivo_perdida });
    return this.local(
      async (base, contexto) => {
        const repo = new RepositorioOportunidades(base, contexto);
        const f = await repo.obtener(idSchema.parse(o.id));
        if (
          !f ||
          JSON.stringify(oportunidadSchema.parse(f.datos)) !==
            JSON.stringify(oportunidadSchema.parse(o))
        )
          throw new Error('La oportunidad cambió. Vuelve a abrir el cambio de etapa.');
        return repo.mover(o.id, e, f.revision_local);
      },
      { permiso: 'crm.oportunidades', capacidad: 'crm_avanzado', escritura: true },
    );
  }
  async prepararMensaje(cliente: string, texto: string, plantilla: string | null) {
    const datos = await this.dispositivo.abrir();
    const ambito = datos.actual();
    const comprobar = () => {
      if (
        !ambito ||
        !datos.vigente(ambito) ||
        !this.red.enLinea() ||
        !this.acceso.permite({
          permiso: 'clientes.editar',
          capacidad: plantilla ? 'crm_avanzado' : 'crm',
          escritura: true,
        })
      )
        throw new Error('Revisa tu conexión y el acceso al cliente.');
    };
    comprobar();
    if (plantilla) {
      const r = await firstValueFrom(
        this.api.request(
          'POST',
          `/plantillas-mensaje/${idSchema.parse(plantilla)}/render`,
          plantillaRenderRespuestaSchema,
          { body: plantillaRenderSchema.parse({ cliente_id: cliente }), silenciosa: true },
        ),
      );
      comprobar();
      if (r.canal !== 'whatsapp' || !r.enlace_whatsapp)
        throw new Error('El cliente no tiene un número de WhatsApp disponible.');
      return { texto: r.texto, enlace: r.enlace_whatsapp };
    }
    const r = await firstValueFrom(
      this.api.request('GET', `/clientes/${idSchema.parse(cliente)}`, clienteRespuestaSchema, {
        silenciosa: true,
      }),
    );
    comprobar();
    if (
      !('empresa_id' in r) ||
      r.empresa_id !== ambito!.contexto.empresa_id ||
      r.id !== cliente ||
      r.eliminado_en ||
      r.bloqueado_en ||
      r.anonimizado_en ||
      !r.acepta_contacto ||
      !r.whatsapp
    )
      throw new Error('El cliente no permite contacto o no tiene WhatsApp disponible.');
    const mensaje = texto.trim();
    if (!mensaje || mensaje.length > 10000)
      throw new Error('Escribe un mensaje de hasta 10,000 caracteres.');
    return { texto: mensaje, enlace: enlaceWhatsApp(r.whatsapp, mensaje) };
  }
}
