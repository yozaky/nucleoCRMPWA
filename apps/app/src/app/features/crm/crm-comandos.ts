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
}
