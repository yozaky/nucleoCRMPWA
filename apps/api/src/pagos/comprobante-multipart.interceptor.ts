import { Injectable, UnsupportedMediaTypeException, UseInterceptors } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { MAX_BYTES_COMPROBANTE } from '../archivos/comprobante-procesador.service.js';
@Injectable()
class ContenidoComprobante implements NestInterceptor<unknown, unknown> {
  intercept(c: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    if (!c.switchToHttp().getRequest<Request>().is('multipart/form-data'))
      throw new UnsupportedMediaTypeException(
        'Envía el comprobante mediante un formulario multipart.',
      );
    return siguiente.handle();
  }
}
export function ComprobanteMultipart() {
  return UseInterceptors(
    ContenidoComprobante,
    FileInterceptor('comprobante', {
      limits: {
        fileSize: MAX_BYTES_COMPROBANTE + 1,
        files: 1,
        fields: 1,
        fieldSize: 37,
        fieldNameSize: 32,
        parts: 3,
        headerPairs: 16,
      },
    }),
  );
}
