import { HttpClient, HttpContext, HttpResponse } from '@angular/common/http';
import type { HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { defer, filter, map, type Observable } from 'rxjs';
import { API_ORIGIN, ERROR_SILENCIOSO, PETICION_PUBLICA, urlApi } from './api-context.js';
import { ApiError } from './api-error.js';
import { AvisosService } from './avisos.service.js';

export interface EsquemaRespuesta<T> {
  parse(datos: unknown): T;
}
export interface OpcionesApi {
  body?: unknown;
  params?: Record<string, string | number | boolean>;
  publica?: boolean;
  silenciosa?: boolean;
  idempotencia?: string;
  recibirCabeceras?: (cabeceras: HttpHeaders) => void;
  /** Techo HTTP de esta petición; por omisión 15 s. Las rutas lentas lo amplían. */
  timeoutMs?: number;
}

@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly origen = inject(API_ORIGIN);
  private readonly avisos = inject(AvisosService);

  /** Binarios privados: conserva interceptores de sesión, versión y errores. */
  blob(ruta: string, params: Record<string, string> = {}): Observable<Blob> {
    return defer(() =>
      this.http.get(urlApi(this.origen, ruta), {
        responseType: 'blob',
        timeout: 15_000,
        params,
        context: new HttpContext().set(ERROR_SILENCIOSO, true),
      }),
    );
  }

  /** Exportaciones privadas con cuerpo; no coloca datos del titular en la URL. */
  postBlob(ruta: string, body: unknown): Observable<Blob> {
    return defer(() =>
      this.http.post(urlApi(this.origen, ruta), body, {
        responseType: 'blob',
        timeout: 15_000,
        context: new HttpContext().set(ERROR_SILENCIOSO, true),
      }),
    );
  }

  request<T>(
    metodo: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    ruta: string,
    esquema: EsquemaRespuesta<T>,
    opciones: OpcionesApi = {},
  ): Observable<T> {
    return defer(() =>
      this.http.request<unknown>(metodo, urlApi(this.origen, ruta), {
        observe: 'events',
        timeout: opciones.timeoutMs ?? 15_000,
        body: opciones.body,
        params: opciones.params ?? {},
        context: new HttpContext()
          .set(PETICION_PUBLICA, opciones.publica ?? false)
          .set(ERROR_SILENCIOSO, opciones.silenciosa ?? false),
        headers: opciones.idempotencia ? { 'Idempotency-Key': opciones.idempotencia } : {},
      }),
    ).pipe(
      filter((evento): evento is HttpResponse<unknown> => evento instanceof HttpResponse),
      map(({ body, headers }) => {
        opciones.recibirCabeceras?.(headers);
        try {
          return esquema.parse(body);
        } catch {
          const error = new ApiError(
            502,
            'RESPUESTA_INVALIDA',
            'El servidor envió datos no válidos. Vuelve a intentar.',
          );
          if (!opciones.silenciosa) this.avisos.mostrar(error);
          throw error;
        }
      }),
    );
  }
}
