import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validarEntorno, type EntornoApi } from '../config/entorno.js';
import { DIRECTORIO_CORREOS, LocalMailer } from './mailer.js';

describe('correo local de desarrollo', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('guarda el contenido en tmp y solo registra un identificador sin datos personales', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const mailer = new LocalMailer(
      new ConfigService<EntornoApi, true>(validarEntorno({ NODE_ENV: 'test' })),
    );
    const correo = {
      destinatario: 'persona-sintetica@example.invalid',
      asunto: 'Verifica tu correo',
      texto: 'Enlace de prueba: https://app.example.invalid/verificar#token-sintetico',
    };
    const { id } = await mailer.enviar(correo);
    const ruta = resolve(DIRECTORIO_CORREOS, `${id}.json`);
    try {
      expect(JSON.parse(await readFile(ruta, 'utf8'))).toEqual(correo);
      expect(log).toHaveBeenCalledWith({
        mensaje: 'Correo de desarrollo guardado en tmp/correos.',
        id,
      });
      expect(JSON.stringify(log.mock.calls)).not.toContain(correo.destinatario);
      expect(JSON.stringify(log.mock.calls)).not.toContain('token-sintetico');
    } finally {
      await unlink(ruta);
    }
  });

  it('impide usar el adaptador local en producción y rechaza cabeceras inyectadas', async () => {
    const entrada = {
      destinatario: 'persona@example.invalid',
      asunto: 'Prueba',
      texto: 'Contenido sintético',
    };
    const prod = new LocalMailer(
      new ConfigService<EntornoApi, true>(validarEntorno({ NODE_ENV: 'production' })),
    );
    await expect(prod.enviar(entrada)).rejects.toThrow('no está habilitado en producción');
    const local = new LocalMailer(new ConfigService<EntornoApi, true>(validarEntorno({})));
    await expect(
      local.enviar({ ...entrada, asunto: 'Asunto\r\nBcc: otra@example.invalid' }),
    ).rejects.toThrow();
  });
});
