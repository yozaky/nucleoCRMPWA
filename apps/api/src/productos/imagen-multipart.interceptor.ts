import { Injectable, UnsupportedMediaTypeException, UseInterceptors } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { Observable } from 'rxjs';

@Injectable()
class ContenidoMultipartInterceptor implements NestInterceptor<unknown, unknown> {
  intercept(contexto: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    const peticion = contexto.switchToHttp().getRequest<Request>();
    if (!peticion.is('multipart/form-data')) {
      throw new UnsupportedMediaTypeException('Envía la imagen mediante un formulario multipart.');
    }
    return siguiente.handle();
  }
}

export function ImagenProductoMultipart() {
  return UseInterceptors(
    ContenidoMultipartInterceptor,
    FileInterceptor('imagen', {
      limits: {
        // Busboy marca el límite al alcanzarlo; el procesador admite exactamente 5 MiB.
        fileSize: 5 * 1024 * 1024 + 1,
        files: 1,
        fields: 1,
        fieldSize: 10,
        fieldNameSize: 16,
        parts: 3,
        headerPairs: 16,
      },
    }),
  );
}
