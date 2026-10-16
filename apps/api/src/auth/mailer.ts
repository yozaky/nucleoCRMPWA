import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { correoSchema } from 'shared';
import { z } from 'zod';
import type { EntornoApi } from '../config/entorno.js';

const correoSalidaSchema = z.strictObject({
  destinatario: correoSchema,
  asunto: z
    .string()
    .min(1)
    .max(160)
    .regex(/^[^\r\n]+$/),
  texto: z.string().min(1).max(20_000),
});
export type CorreoSalida = z.infer<typeof correoSalidaSchema>;
export const DIRECTORIO_CORREOS = resolve(__dirname, '../../../../tmp/correos');

export abstract class Mailer {
  abstract enviar(correo: CorreoSalida): Promise<{ id: string }>;
}

/** Solo desarrollo: el contenido sensible queda en tmp ignorado, nunca en logs. */
@Injectable()
export class LocalMailer extends Mailer {
  private readonly logger = new Logger(LocalMailer.name);

  constructor(private readonly entorno: ConfigService<EntornoApi, true>) {
    super();
  }

  async enviar(entrada: CorreoSalida): Promise<{ id: string }> {
    if (this.entorno.get('NODE_ENV', { infer: true }) === 'production') {
      throw new Error('El adaptador local de correo no está habilitado en producción.');
    }
    const correo = correoSalidaSchema.parse(entrada);
    const id = randomUUID();
    await mkdir(DIRECTORIO_CORREOS, { recursive: true, mode: 0o700 });
    await writeFile(resolve(DIRECTORIO_CORREOS, `${id}.json`), JSON.stringify(correo, null, 2), {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
    this.logger.log({ mensaje: 'Correo de desarrollo guardado en tmp/correos.', id });
    return { id };
  }
}
