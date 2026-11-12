import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { fechaHoraSchema, idSchema } from 'shared';
import { z } from 'zod';
import { ProblemException } from '../common/problem-details.filter.js';
import type { EntornoApi } from '../config/entorno.js';

const posicionSchema = z.strictObject({
  lector: z.int().nonnegative(),
  marca: fechaHoraSchema,
  id: idSchema,
  leidos: z.int().nonnegative(),
});
const cursorSchema = z.strictObject({
  v: z.literal(1),
  contexto: z.string().regex(/^[a-f0-9]{64}$/),
  tipo: z.enum(['bootstrap', 'pull', 'checkpoint']),
  desde: fechaHoraSchema.nullable(),
  hasta: fechaHoraSchema,
  posicion: posicionSchema.nullable(),
});
export type CursorSync = z.infer<typeof cursorSchema>;
export type PosicionSync = z.infer<typeof posicionSchema>;

export function contextoSync(datos: unknown): string {
  return createHash('sha256').update(JSON.stringify(datos)).digest('hex');
}

/** Firma con dominio separado de JWT. El cursor no contiene nombres, correos ni credenciales. */
@Injectable()
export class CursoresSync {
  constructor(private readonly entorno: ConfigService<EntornoApi, true>) {}

  private firma(cuerpo: string): Buffer {
    const secreto = this.entorno.get('JWT_ACCESS_SECRET', { infer: true });
    if (!secreto) throw new Error('Configura JWT_ACCESS_SECRET para habilitar sincronización.');
    return createHmac('sha256', Buffer.from(secreto, 'hex'))
      .update('nucleo:sync:cursor:v1\0')
      .update(cuerpo)
      .digest();
  }

  crear(datos: CursorSync): string {
    const cuerpo = Buffer.from(JSON.stringify(cursorSchema.parse(datos))).toString('base64url');
    return `${cuerpo}.${this.firma(cuerpo).toString('base64url')}`;
  }

  leer(valor: string, contexto: string): CursorSync {
    const datos = this.decodificar(valor);
    if (datos.contexto !== contexto)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El acceso o el plan cambió desde la última descarga. Inicia una descarga completa.',
      );
    return datos;
  }
  private decodificar(valor: string): CursorSync {
    try {
      if (valor.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(valor))
        throw new Error();
      const [cuerpo, firma] = valor.split('.');
      if (!cuerpo || !firma) throw new Error();
      const recibida = Buffer.from(firma, 'base64url');
      const esperada = this.firma(cuerpo);
      if (
        recibida.toString('base64url') !== firma ||
        recibida.length !== esperada.length ||
        !timingSafeEqual(recibida, esperada)
      )
        throw new Error();
      return cursorSchema.parse(JSON.parse(Buffer.from(cuerpo, 'base64url').toString()));
    } catch {
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El cursor de descarga no es válido. Inicia una descarga completa.',
      );
    }
  }
}
