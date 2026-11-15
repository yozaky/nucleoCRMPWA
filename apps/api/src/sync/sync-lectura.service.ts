import { Injectable, Logger } from '@nestjs/common';
import { ZodError } from 'zod';
import { syncBootstrapRespuestaSchema, syncPullRespuestaSchema } from 'shared';
import type { CambioSync, SyncConsulta, SyncBootstrapRespuesta, SyncPullRespuesta } from 'shared';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { CursoresSync, contextoSync, type CursorSync, type PosicionSync } from './cursor-sync.js';
import { LectoresSync } from './lectores-sync.js';

@Injectable()
export class SyncLecturaService {
  private readonly logger = new Logger(SyncLecturaService.name);
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly derechos: DerechosService,
    private readonly lectores: LectoresSync,
    private readonly cursores: CursoresSync,
  ) {}

  descargar(tipo: 'bootstrap', consulta: SyncConsulta): Promise<SyncBootstrapRespuesta>;
  descargar(tipo: 'pull', consulta: SyncConsulta): Promise<SyncPullRespuesta>;
  async descargar(tipo: 'bootstrap' | 'pull', consulta: SyncConsulta) {
    const perfil = await this.autorizacion.perfil();
    const suscripcion = await this.derechos.consultar();
    if (suscripcion.modo === 'exportacion')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción solo permite exportar datos.');
    const contexto = { perfil, suscripcion };
    const lectores = this.lectores.disponibles(contexto);
    const ambito = contextoSync({
      // Renovar los checkpoints de la etapa previa de bootstrap sin pull de pagos (T7.1q2).
      protocolo: 2,
      sesion: this.tenant.sesion,
      perfil,
      capacidades: suscripcion.capacidades,
      modo: suscripcion.modo,
      limites: Object.fromEntries(
        Object.entries(suscripcion.limites).map(([k, v]) => [k, v.maximo]),
      ),
      entidades: lectores.map((lector) => lector.entidad),
      alcance: await this.lectores.revisionAlcance(contexto),
    });
    const anterior = consulta.cursor ? this.cursores.leer(consulta.cursor, ambito) : null;
    if (anterior && anterior.tipo !== tipo && !(tipo === 'pull' && anterior.tipo === 'checkpoint'))
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Usa el cursor en la descarga correspondiente.',
      );
    const reloj = await this.tenant.db.$queryRaw<Array<{ ahora: string; desde: string | null }>>`
      SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ahora,
        to_char((${anterior?.hasta ?? null}::timestamptz - interval '2 minutes') AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') desde`;
    const tiempo = reloj[0];
    if (!tiempo) throw new Error('No se obtuvo la hora del servidor.');
    const ventana: CursorSync =
      anterior && anterior.tipo !== 'checkpoint'
        ? anterior
        : {
            v: 1,
            contexto: ambito,
            tipo,
            desde: anterior ? tiempo.desde : null,
            hasta: tiempo.ahora,
            posicion: null,
          };
    const filas: Array<{ cambio: CambioSync; posicion: PosicionSync }> = [];
    // Techo por página: cada fila de documento arma una copia completa con varias
    // consultas; sobre el pooler de transacción cada consulta cuesta ~200 ms y una
    // página de diez documentos tardó ~28 s (margen fino frente a la espera del
    // cliente). Cinco filas miden ~16 s por lote; el cliente pagina con cursor.
    const limite = Math.min(consulta.limit, 5);
    for (
      let indice = ventana.posicion?.lector ?? 0;
      indice < lectores.length && filas.length <= limite;
      indice++
    ) {
      const lector = lectores[indice];
      if (!lector) throw new Error('El registro de lectores cambió durante la descarga.');
      const posicion = indice === ventana.posicion?.lector ? ventana.posicion : null;
      const leidos = posicion?.leidos ?? 0;
      const maximo =
        tipo === 'bootstrap' && lector.entidad === 'cliente'
          ? suscripcion.limites.clientes.maximo
          : null;
      const cantidad = Math.min(
        limite + 1 - filas.length,
        maximo === null ? 51 : Math.max(0, maximo - leidos),
      );
      if (cantidad === 0) continue;
      const pagina = await lector.pagina(
        {
          desde: ventana.desde,
          hasta: ventana.hasta,
          marca: posicion?.marca ?? null,
          id: posicion?.id ?? null,
          limit: cantidad,
          bootstrap: tipo === 'bootstrap',
        },
        contexto,
      );
      pagina.forEach((fila, n) =>
        filas.push({
          cambio: fila.cambio,
          posicion: {
            lector: indice,
            marca: fila.marca,
            id: fila.cambio.id,
            leidos: leidos + n + 1,
          },
        }),
      );
    }
    const pagina = filas.slice(0, limite);
    const ultima = pagina.at(-1);
    const hayMas = filas.length > limite;
    const respuesta = {
      cambios: pagina.map((fila) => fila.cambio),
      siguiente_cursor:
        hayMas && ultima ? this.cursores.crear({ ...ventana, posicion: ultima.posicion }) : null,
      cursor: hayMas
        ? null
        : this.cursores.crear({ ...ventana, tipo: 'checkpoint', desde: null, posicion: null }),
    };
    try {
      return tipo === 'bootstrap'
        ? syncBootstrapRespuestaSchema.parse({
            ...respuesta,
            suscripcion,
            entidades: lectores.map((lector) => lector.entidad),
          })
        : syncPullRespuestaSchema.parse(respuesta);
    } catch (error) {
      // El filtro global responde 500 ERROR_INTERNO; el registro conserva la causa exacta
      // (rutas y reglas incumplidas, sin datos personales) para poder corregir el lector.
      if (error instanceof ZodError)
        this.logger.error(
          `La respuesta de ${tipo} no coincide con el esquema: ${JSON.stringify(error.issues)}`,
        );
      throw error;
    }
  }
}
