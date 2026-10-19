import { Injectable, UnsupportedMediaTypeException, UseInterceptors } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { MAXIMO_ARCHIVO_IMPORTACION } from 'shared';

@Injectable()
class ContenidoImportacionInterceptor implements NestInterceptor<unknown, unknown> {
  intercept(contexto: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    if (!contexto.switchToHttp().getRequest<Request>().is('multipart/form-data'))
      throw new UnsupportedMediaTypeException('Envía el archivo mediante un formulario multipart.');
    return siguiente.handle();
  }
}

export function ImportacionMultipart() {
  return UseInterceptors(
    ContenidoImportacionInterceptor,
    FileInterceptor('archivo', {
      limits: {
        // Busboy marca el límite al alcanzarlo; el lector admite exactamente 5 MiB.
        fileSize: MAXIMO_ARCHIVO_IMPORTACION + 1,
        files: 1,
        fields: 2,
        fieldSize: 32_768,
        fieldNameSize: 32,
        parts: 4,
        headerPairs: 16,
      },
    }),
  );
}
