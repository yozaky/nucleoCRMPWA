import { ApiError } from './api-error.js';

type Etapa =
  'carga' | 'modulo-base' | 'modulo-sesion' | 'estructura' | 'apertura' | 'consulta' | 'limpieza';
const nombres = new Set([
  'SecurityError',
  'MissingAPIError',
  'QuotaExceededError',
  'VersionError',
  'SchemaError',
  'NotFoundError',
  'DatabaseClosedError',
  'OpenFailedError',
  'UnknownError',
  'InvalidStateError',
  'TypeError',
  'AbortError',
  'Error',
  'SyntaxError',
  'ReferenceError',
  'EvalError',
  'RuntimeError',
]);

/** Solo clasifica nombres conocidos; no copia mensajes, claves, contenido ni URLs del error. */
export function errorAlmacenLocal(error: unknown, etapa: Etapa): ApiError {
  if (error instanceof ApiError && error.code === 'ALMACEN_NO_DISPONIBLE') return error;
  let nombre = 'Desconocido';
  let actual: unknown = error;
  for (let nivel = 0; nivel < 4 && actual && typeof actual === 'object'; nivel++) {
    const dato = actual as Record<string, unknown>;
    if (typeof dato['name'] === 'string' && nombres.has(dato['name'])) nombre = dato['name'];
    actual = dato['inner'] ?? dato['cause'];
  }
  let mensaje =
    'No se pudieron abrir los datos guardados. Recarga la aplicación y vuelve a intentar.';
  if (etapa === 'carga' || etapa === 'modulo-base' || etapa === 'modulo-sesion') {
    mensaje =
      'No se pudieron cargar los archivos de la app. Recarga completamente la página y vuelve a intentar.';
  }
  if (nombre === 'SecurityError' || nombre === 'MissingAPIError') {
    mensaje =
      'El navegador no permite usar el almacenamiento local. Abre la app en una ventana normal con el almacenamiento del sitio disponible.';
  } else if (nombre === 'QuotaExceededError') {
    mensaje =
      'No hay espacio disponible para los datos de la app. Libera espacio en el dispositivo y vuelve a intentar.';
  } else if (nombre === 'VersionError') {
    mensaje =
      'Los datos guardados requieren una versión más reciente de la app. Actualiza la aplicación antes de continuar.';
  } else if (nombre === 'SchemaError' || nombre === 'NotFoundError') {
    mensaje =
      'No se pudo reconocer la estructura de los datos guardados. Recarga la aplicación y comunica este código si continúa.';
  }
  return new ApiError(503, 'ALMACEN_NO_DISPONIBLE', `${mensaje} Código local: ${etapa}/${nombre}.`);
}
