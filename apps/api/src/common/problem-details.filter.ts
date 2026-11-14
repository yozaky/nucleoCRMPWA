import { Catch, HttpException, Injectable } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { CODIGOS_ERROR, LIMITES, problemDetailsSchema } from 'shared';
import type { ProblemDetails } from 'shared';

type CodigoError = (typeof CODIGOS_ERROR)[number];
type EstadoProblema = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 426 | 429 | 500;
type EstadoDominio = Exclude<EstadoProblema, 413 | 415 | 500>;
type ExtensionesLimite = Pick<ProblemDetails, 'limite' | 'usado' | 'maximo'>;
type DescripcionProblema = Pick<ProblemDetails, 'code' | 'title' | 'detail'>;

const problemas: Record<EstadoProblema, DescripcionProblema> = {
  400: {
    code: 'VALIDACION',
    title: 'Datos no válidos',
    detail: 'Revisa los datos enviados y vuelve a intentarlo.',
  },
  401: {
    code: 'NO_AUTENTICADO',
    title: 'Sesión requerida',
    detail: 'Inicia sesión para continuar.',
  },
  403: {
    code: 'SIN_PERMISO',
    title: 'Acceso no permitido',
    detail: 'No tienes permiso para realizar esta operación.',
  },
  404: {
    code: 'NO_ENCONTRADO',
    title: 'Registro no encontrado',
    detail: 'El registro solicitado no está disponible.',
  },
  409: {
    code: 'VERSION_CONFLICT',
    title: 'El registro cambió',
    detail: 'Actualiza los datos antes de volver a guardar.',
  },
  413: {
    code: 'VALIDACION',
    title: 'Contenido demasiado grande',
    detail: 'El contenido enviado excede el tamaño permitido.',
  },
  415: {
    code: 'VALIDACION',
    title: 'Tipo de contenido no admitido',
    detail: 'Envía la solicitud con un tipo de contenido admitido.',
  },
  426: {
    code: 'ACTUALIZAR_APP',
    title: 'Actualización requerida',
    detail: 'Actualiza la aplicación para continuar.',
  },
  429: {
    code: 'LIMITE_DE_PETICIONES',
    title: 'Demasiadas solicitudes',
    detail: 'Espera un momento antes de volver a intentarlo.',
  },
  500: {
    code: 'ERROR_INTERNO',
    title: 'Error interno',
    detail: 'No pudimos completar la solicitud. Intenta de nuevo más tarde.',
  },
};

const estadosPorCodigo: Record<CodigoError, readonly EstadoProblema[]> = {
  VALIDACION: [400, 413, 415],
  NO_AUTENTICADO: [401],
  SIN_PERMISO: [403],
  NO_ENCONTRADO: [404],
  CAPACIDAD_NO_DISPONIBLE: [403],
  LIMITE_DEL_PLAN: [403],
  VERSION_CONFLICT: [409],
  ESTADO_INVALIDO: [409],
  ACTUALIZAR_APP: [426],
  LIMITE_DE_PETICIONES: [429],
  ERROR_INTERNO: [500],
};

const extensionesSchema = problemDetailsSchema
  .pick({ limite: true, usado: true, maximo: true })
  .refine(
    (valor) => valor.limite === undefined || LIMITES.some((limite) => limite === valor.limite),
  );

function esCodigoCompatible(codigo: unknown, status: EstadoProblema): codigo is CodigoError {
  return (
    typeof codigo === 'string' &&
    CODIGOS_ERROR.some((permitido) => permitido === codigo) &&
    estadosPorCodigo[codigo as CodigoError].includes(status)
  );
}

function normalizarEstado(status: number): EstadoProblema {
  return Object.hasOwn(problemas, status) ? (status as EstadoProblema) : 500;
}

function cuerpoHttp(exception: unknown): Record<string, unknown> {
  if (!(exception instanceof HttpException)) return {};
  const cuerpo = exception.getResponse();
  return typeof cuerpo === 'object' && cuerpo !== null && !Array.isArray(cuerpo)
    ? (cuerpo as Record<string, unknown>)
    : {};
}

function estadoHttp(exception: unknown): EstadoProblema {
  if (exception instanceof HttpException) return normalizarEstado(exception.getStatus());
  // Solo se reconocen estas parejas del analizador JSON; nunca se lee body ni message.
  if (exception instanceof Error && 'type' in exception && 'status' in exception) {
    if (exception.type === 'entity.parse.failed' && exception.status === 400) return 400;
    if (exception.type === 'entity.too.large' && exception.status === 413) return 413;
  }
  return 500;
}

/**
 * Causa técnica sin datos personales para el registro de 500: clase del error y,
 * en fallas de transporte SMTP, código y comando. Nunca message ni response
 * (el servidor de correo cita el destinatario) ni la pila.
 */
function causaSanitizada(exception: unknown): Record<string, string | number> {
  if (!(exception instanceof Error)) return { nombre: typeof exception };
  const causa: Record<string, string | number> = { nombre: exception.name };
  const campos = exception as Error & {
    code?: unknown;
    command?: unknown;
    responseCode?: unknown;
    cause?: unknown;
    meta?: unknown;
  };
  if (typeof campos.code === 'string' && campos.code.length <= 40) causa.codigo = campos.code;
  if (typeof campos.command === 'string' && campos.command.length <= 20)
    causa.comando = campos.command;
  if (typeof campos.responseCode === 'number' && Number.isSafeInteger(campos.responseCode))
    causa.codigoRespuesta = campos.responseCode;
  // El adaptador de driver envuelve el error de PostgreSQL (p. ej. P2039) y cuelga
  // el error original de meta.driverAdapterError.cause (y a veces de cause); el
  // código original (cinco caracteres, sin valores) identifica la regla violada.
  const rutas = [
    (campos.meta as { driverAdapterError?: { cause?: { originalCode?: unknown } } } | undefined)
      ?.driverAdapterError?.cause?.originalCode,
    (campos.cause as { originalCode?: unknown } | undefined)?.originalCode,
  ];
  for (const original of rutas)
    if (typeof original === 'string' && original.length <= 10) {
      causa.codigoBase = original;
      break;
    }
  return causa;
}

function descripcion(codigo: CodigoError, status: EstadoProblema): DescripcionProblema {
  if (codigo === 'CAPACIDAD_NO_DISPONIBLE')
    return {
      code: codigo,
      title: 'Función no disponible',
      detail: 'Esta función no está disponible en la suscripción del negocio.',
    };
  if (codigo === 'LIMITE_DEL_PLAN')
    return {
      code: codigo,
      title: 'Límite del plan alcanzado',
      detail: 'El negocio alcanzó el límite de su plan.',
    };
  if (codigo === 'ESTADO_INVALIDO')
    return {
      code: codigo,
      title: 'Estado no válido para la operación',
      detail: 'La operación no está permitida en el estado actual del registro.',
    };
  return problemas[status];
}

/**
 * Solo para detalles de dominio escritos por el servidor y aptos para mostrar.
 * No pasar mensajes de errores, entradas del usuario, datos personales ni secretos.
 */
export class ProblemException extends HttpException {
  readonly detalleConfiable: string;

  constructor(
    status: EstadoDominio,
    codigo: CodigoError,
    detalleConfiable: string,
    extensiones: ExtensionesLimite = {},
  ) {
    const detalle = problemDetailsSchema
      .pick({ detail: true })
      .safeParse({ detail: detalleConfiable });
    const extras = extensionesSchema.safeParse(extensiones);
    if (
      ![400, 401, 403, 404, 409, 426, 429].includes(status) ||
      !esCodigoCompatible(codigo, status) ||
      !detalle.success ||
      !detalle.data.detail.trim() ||
      !extras.success ||
      (codigo !== 'LIMITE_DEL_PLAN' && Object.keys(extensiones).length > 0)
    )
      throw new Error('La definición del problema de dominio no es válida.');
    super({ code: codigo, ...extras.data }, status);
    this.detalleConfiable = detalle.data.detail;
  }
}

@Injectable()
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter<unknown> {
  constructor(
    private readonly adaptadorHost: HttpAdapterHost,
    private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const status = estadoHttp(exception);
    const cuerpo = cuerpoHttp(exception);
    const codigo = esCodigoCompatible(cuerpo['code'], status)
      ? cuerpo['code']
      : problemas[status].code;
    const datos = descripcion(codigo, status);
    const problema: ProblemDetails = { type: 'about:blank', status, ...datos };
    if (exception instanceof ProblemException && status < 500) {
      problema.detail = exception.detalleConfiable;
    }
    if (codigo === 'LIMITE_DEL_PLAN') {
      const extensiones = extensionesSchema.safeParse({
        limite: cuerpo['limite'],
        usado: cuerpo['usado'],
        maximo: cuerpo['maximo'],
      });
      if (extensiones.success) Object.assign(problema, extensiones.data);
    }
    if (status === 500)
      this.logger.error(
        { codigo, status, causa: causaSanitizada(exception) },
        'Falló una petición.',
      );
    const adaptador = this.adaptadorHost.httpAdapter;
    const respuesta = host.switchToHttp().getResponse<unknown>();
    if (adaptador.isHeadersSent(respuesta)) {
      adaptador.end(respuesta);
      return;
    }
    adaptador.setHeader(respuesta, 'Content-Type', 'application/problem+json');
    adaptador.reply(respuesta, problema, status);
  }
}
