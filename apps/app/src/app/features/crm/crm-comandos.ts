import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  idSchema,
  notaCrearEntradaSchema,
  notaRespuestaSchema,
  actividadCrearSchema,
  actividadSchema,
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

/** Comandos en línea. T5.3 conectará las altas admitidas con la cola existente. */
@Injectable()
export class CrmComandos {
  private readonly acceso = inject(AccesoService);
  private readonly api = inject(ApiClient);
  private readonly dispositivo = inject(DatosDispositivoService);
  readonly red = inject(RedService);
  private readonly sync = inject(SyncService);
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
    return this.ejecutar(
      'POST',
      `/clientes/${idSchema.parse(cliente)}/notas`,
      notaRespuestaSchema,
      notaCrearEntradaSchema.parse({ contenido, fijada: false }),
    );
  }
  actividad(cliente: string, tipo: 'llamada' | 'whatsapp' | 'correo' | 'visita', resumen: string) {
    return this.ejecutar(
      'POST',
      `/clientes/${idSchema.parse(cliente)}/actividades`,
      actividadSchema,
      actividadCrearSchema.parse({ tipo, resumen }),
    );
  }
  tarea(entrada: unknown) {
    return this.ejecutar('POST', '/tareas', tareaSchema, tareaCrearEntradaSchema.parse(entrada), {
      permiso: 'crm.tareas',
      capacidad: 'crm_avanzado',
      escritura: true,
    });
  }
  completar(tarea: Tarea) {
    return this.ejecutar(
      'POST',
      `/tareas/${idSchema.parse(tarea.id)}/completar`,
      tareaSchema,
      tareaCompletarSchema.parse({ version: tarea.version }),
      { permiso: 'crm.tareas', capacidad: 'crm_avanzado', escritura: true },
    );
  }
  oportunidad(entrada: unknown) {
    return this.ejecutar(
      'POST',
      '/oportunidades',
      oportunidadSchema,
      oportunidadCrearEntradaSchema.parse(entrada),
      { permiso: 'crm.oportunidades', capacidad: 'crm_avanzado', escritura: true },
    );
  }
  mover(o: Oportunidad, etapa_id: string, motivo_perdida: string | null) {
    return this.ejecutar(
      'POST',
      `/oportunidades/${idSchema.parse(o.id)}/mover`,
      oportunidadSchema,
      oportunidadMoverSchema.parse({ version: o.version, etapa_id, motivo_perdida }),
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
