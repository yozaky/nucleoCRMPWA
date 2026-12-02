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

  descargar(
    tipo: 'bootstrap',
    consulta: SyncConsulta,
    avance: (fraccion: number) => void,
  ): Promise<SyncBootstrapRespuesta>;
  descargar(
    tipo: 'pull',
    consulta: SyncConsulta,
    avance: (fraccion: number) => void,
  ): Promise<SyncPullRespuesta>;
  async descargar(
    tipo: 'bootstrap' | 'pull',
    consulta: SyncConsulta,
    avance: (fraccion: number) => void,
  ) {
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
    const filas: Array<{ cambio: CambioSync | null; posicion: PosicionSync }> = [];
    // Las copias de documentos se leen por lote. Se acota el tamaño ya que
    // cada documento puede llevar hasta 100 partidas o aplicaciones.
    const limite = Math.min(consulta.limit, 25);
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
            id: fila.cambio ? fila.cambio.id : fila.id,
            leidos: leidos + n + 1,
          },
        }),
      );
    }
    const pagina = filas.slice(0, limite);
    const ultima = pagina.at(-1);
    const siguiente = filas[limite];
    const hayMas = siguiente !== undefined;
    if (siguiente) {
      const { lector, leidos } = siguiente.posicion;
      // El registro de la página siguiente confirma qué grupos ya terminaron.
      // La fracción dentro del grupo activo se estima sin volver a consultar su total.
      const confirmados = leidos - 1;
      avance((lector + confirmados / (confirmados + limite)) / lectores.length);
    }
    const respuesta = {
      cambios: pagina.flatMap(({ cambio }) => (cambio ? [cambio] : [])),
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
