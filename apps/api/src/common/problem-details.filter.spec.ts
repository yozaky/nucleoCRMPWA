import { describe, expect, it, jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import type { PinoLogger } from 'nestjs-pino';
import { ZodSerializationException, ZodValidationException } from 'nestjs-zod';
import { problemDetailsSchema } from 'shared';
import type { ProblemDetails } from 'shared';
import { z } from 'zod';
import { ProblemDetailsFilter, ProblemException } from './problem-details.filter.js';

const secreto = 'secreto-sintetico-que-no-debe-aparecer';

function prepararFiltro(cabecerasEnviadas = false) {
  const respuesta = {};
  const reply = jest.fn<(respuesta: unknown, problema: ProblemDetails, status?: number) => void>();
  const setHeader = jest.fn<(respuesta: unknown, nombre: string, valor: string) => void>();
  const end = jest.fn<(respuesta: unknown) => void>();
  const error = jest.fn<(datos: unknown, mensaje?: string) => void>();
  const getRequest = jest.fn(() => ({
    url: `/clientes?token=${secreto}`,
    body: { password: secreto },
  }));
  const host = {
    switchToHttp: () => ({ getResponse: () => respuesta, getRequest }),
  } as unknown as ArgumentsHost;
  const adaptadorHost = {
    httpAdapter: { reply, setHeader, end, isHeadersSent: () => cabecerasEnviadas },
  } as unknown as HttpAdapterHost;
  const logger = { error } as unknown as PinoLogger;
  const filtro = new ProblemDetailsFilter(adaptadorHost, logger);
  return {
    filtro,
    host,
    respuesta,
    reply,
    setHeader,
    end,
    error,
    getRequest,
    problema: (): ProblemDetails => {
      const llamada = reply.mock.calls[0];
      if (!llamada) throw new Error('El filtro no escribió una respuesta.');
      return llamada[1];
    },
  };
}

describe('filtro global de Problem Details', () => {
  it.each([
    [new BadRequestException(secreto), 400, 'VALIDACION'],
    [new UnauthorizedException(secreto), 401, 'NO_AUTENTICADO'],
    [new ForbiddenException(secreto), 403, 'SIN_PERMISO'],
    [new NotFoundException(secreto), 404, 'NO_ENCONTRADO'],
    [new ConflictException(secreto), 409, 'VERSION_CONFLICT'],
    [new HttpException(secreto, 413), 413, 'VALIDACION'],
    [new HttpException(secreto, 415), 415, 'VALIDACION'],
    [new HttpException(secreto, 426), 426, 'ACTUALIZAR_APP'],
    [new HttpException(secreto, 429), 429, 'LIMITE_DE_PETICIONES'],
    [new InternalServerErrorException(secreto), 500, 'ERROR_INTERNO'],
    [new HttpException(secreto, 418), 500, 'ERROR_INTERNO'],
    [new HttpException(secreto, 503), 500, 'ERROR_INTERNO'],
    [new Error(secreto, { cause: new Error(secreto) }), 500, 'ERROR_INTERNO'],
  ])('normaliza %p al estado %i y código %s sin exponer mensajes', (exception, status, codigo) => {
    const contexto = prepararFiltro();
    contexto.filtro.catch(exception, contexto.host);
    expect(contexto.setHeader).toHaveBeenCalledWith(
      contexto.respuesta,
      'Content-Type',
      'application/problem+json',
    );
    expect(contexto.reply).toHaveBeenCalledWith(
      contexto.respuesta,
      expect.objectContaining({ type: 'about:blank', status, code: codigo }),
      status,
    );
    expect(problemDetailsSchema.safeParse(contexto.problema()).success).toBe(true);
    expect(contexto.problema()).not.toHaveProperty('instance');
    expect(contexto.getRequest).not.toHaveBeenCalled();
    expect(JSON.stringify(contexto.reply.mock.calls)).not.toContain(secreto);
    expect(JSON.stringify(contexto.error.mock.calls)).not.toContain(secreto);
    if (status === 500) {
      expect(contexto.error).toHaveBeenCalledTimes(1);
      const llamada = contexto.error.mock.calls.at(0);
      if (!llamada) throw new Error('La falla no se registró.');
      const datos = llamada[0] as { causa: { nombre: string } };
      // Excepciones HTTP sin código de transporte: solo la clase, sin texto.
      expect(Object.keys(datos.causa)).toEqual(['nombre']);
      expect(datos.causa.nombre).toBe(exception.name);
    } else expect(contexto.error).not.toHaveBeenCalled();
  });

  it('registra la causa sanitizada de una falla de transporte sin copiar su texto', () => {
    const contexto = prepararFiltro();
    const destino = 'persona@example.com';
    const rechazo = new Error(`550 5.7.1 ${destino}: Recipient address rejected`);
    Object.assign(rechazo, { code: 'EENVELOPE', command: 'MAIL', responseCode: 550 });
    contexto.filtro.catch(rechazo, contexto.host);
    expect(contexto.error).toHaveBeenCalledWith(
      {
        codigo: 'ERROR_INTERNO',
        status: 500,
        causa: { nombre: 'Error', codigo: 'EENVELOPE', comando: 'MAIL', codigoRespuesta: 550 },
      },
      'Falló una petición.',
    );
    expect(JSON.stringify(contexto.error.mock.calls)).not.toContain(destino);
    expect(JSON.stringify(contexto.error.mock.calls)).not.toContain('rejected');
  });

  it('expone el código de PostgreSQL detrás del envoltorio del adaptador de driver', () => {
    const contexto = prepararFiltro();
    const envuelto = new Error('Database error. Code: `23514`. Message: `nuevo registro viola...`');
    Object.assign(envuelto, {
      code: 'P2039',
      meta: {
        driverAdapterError: {
          kind: 'PostgresError',
          cause: { originalCode: '23514', originalMessage: 'con detalle' },
        },
      },
    });
    contexto.filtro.catch(envuelto, contexto.host);
    expect(contexto.error).toHaveBeenCalledWith(
      expect.objectContaining({
        codigo: 'ERROR_INTERNO',
        status: 500,
        causa: { nombre: 'Error', codigo: 'P2039', codigoBase: '23514' },
      }),
      'Falló una petición.',
    );
    // El mensaje original puede citar valores: no se registra.
    expect(JSON.stringify(contexto.error.mock.calls)).not.toContain('viola');
  });

  it.each([
    [403, 'CAPACIDAD_NO_DISPONIBLE'],
    [403, 'LIMITE_DEL_PLAN'],
    [409, 'ESTADO_INVALIDO'],
  ])('conserva el código permitido %s/%s sin copiar texto arbitrario', (status, codigo) => {
    const contexto = prepararFiltro();
    contexto.filtro.catch(
      new HttpException(
        { code: codigo, title: secreto, detail: secreto, message: secreto, instance: secreto },
        status,
      ),
      contexto.host,
    );
    expect(contexto.problema().code).toBe(codigo);
    expect(JSON.stringify(contexto.problema())).not.toContain(secreto);
  });

  it.each([
    [400, 'LIMITE_DEL_PLAN', 'VALIDACION'],
    [403, 'ERROR_INTERNO', 'SIN_PERMISO'],
    [409, 'NO_AUTENTICADO', 'VERSION_CONFLICT'],
    [500, 'VALIDACION', 'ERROR_INTERNO'],
    [403, '__proto__', 'SIN_PERMISO'],
    [403, secreto, 'SIN_PERMISO'],
  ])('rechaza códigos que no corresponden al estado %s', (status, recibido, esperado) => {
    const contexto = prepararFiltro();
    contexto.filtro.catch(new HttpException({ code: recibido }, status), contexto.host);
    expect(contexto.problema().code).toBe(esperado);
  });

  it('permite detalles de dominio expresamente confiables', () => {
    const contexto = prepararFiltro();
    contexto.filtro.catch(
      new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Primero cancela los pagos aplicados a esta nota.',
      ),
      contexto.host,
    );
    expect(contexto.problema()).toMatchObject({
      status: 409,
      code: 'ESTADO_INVALIDO',
      detail: 'Primero cancela los pagos aplicados a esta nota.',
    });
  });

  it('rechaza definiciones de dominio inconsistentes sin reflejar sus valores', () => {
    expect(() => new ProblemException(400, 'LIMITE_DEL_PLAN', secreto)).toThrow(
      'La definición del problema de dominio no es válida.',
    );
    expect(() => new ProblemException(409, 'ESTADO_INVALIDO', ' ')).toThrow(
      'La definición del problema de dominio no es válida.',
    );
    expect(() => new ProblemException(400, 'VALIDACION', 'Datos inválidos.', { usado: 1 })).toThrow(
      'La definición del problema de dominio no es válida.',
    );
  });

  it('solo muestra extensiones del límite que pasan el esquema compartido', () => {
    const contexto = prepararFiltro();
    contexto.filtro.catch(
      new ProblemException(403, 'LIMITE_DEL_PLAN', 'Se alcanzó el máximo de clientes.', {
        limite: 'clientes',
        usado: 30,
        maximo: 30,
      }),
      contexto.host,
    );
    expect(contexto.problema()).toMatchObject({ limite: 'clientes', usado: 30, maximo: 30 });
    expect(problemDetailsSchema.safeParse(contexto.problema()).success).toBe(true);
  });

  it.each([
    { limite: 'clientes', usado: -1, maximo: 30 },
    { limite: 'clientes', usado: '30', maximo: 30 },
    { limite: 'clientes', usado: 30, maximo: 2_147_483_648 },
    { limite: secreto, usado: 30, maximo: 30 },
  ])('descarta extensiones inválidas sin reflejarlas: %p', (extensiones) => {
    const contexto = prepararFiltro();
    contexto.filtro.catch(
      new ForbiddenException({ code: 'LIMITE_DEL_PLAN', ...extensiones }),
      contexto.host,
    );
    expect(contexto.problema()).not.toHaveProperty('limite');
    expect(contexto.problema()).not.toHaveProperty('usado');
    expect(contexto.problema()).not.toHaveProperty('maximo');
    expect(JSON.stringify(contexto.problema())).not.toContain(secreto);
  });

  it('no agrega límites a otros códigos', () => {
    const contexto = prepararFiltro();
    contexto.filtro.catch(
      new ForbiddenException({ code: 'SIN_PERMISO', limite: 'clientes', usado: 30, maximo: 30 }),
      contexto.host,
    );
    expect(contexto.problema()).not.toHaveProperty('limite');
  });

  it.each([
    [ZodValidationException, 400, 'VALIDACION'],
    [ZodSerializationException, 500, 'ERROR_INTERNO'],
  ])('oculta detalles de Zod en %p', (ClaseException, status, codigo) => {
    const validacion = z
      .string()
      .refine(() => false, secreto)
      .safeParse(secreto);
    if (validacion.success) throw new Error('La prueba esperaba un error de validación.');
    const contexto = prepararFiltro();
    contexto.filtro.catch(new ClaseException(validacion.error), contexto.host);
    expect(contexto.problema()).toMatchObject({ status, code: codigo });
    expect(JSON.stringify(contexto.reply.mock.calls)).not.toContain(secreto);
    expect(JSON.stringify(contexto.error.mock.calls)).not.toContain(secreto);
  });

  it.each([
    ['entity.parse.failed', 400, 400, 'VALIDACION'],
    ['entity.too.large', 413, 413, 'VALIDACION'],
    ['entity.parse.failed', 413, 500, 'ERROR_INTERNO'],
    ['entity.too.large', 400, 500, 'ERROR_INTERNO'],
    ['otro.error', 400, 500, 'ERROR_INTERNO'],
  ])(
    'reconoce solo errores explícitos del analizador: %s/%s',
    (tipo, statusOriginal, status, codigo) => {
      const errorParser = Object.assign(new Error(secreto), {
        type: tipo,
        status: statusOriginal,
        body: secreto,
      });
      const contexto = prepararFiltro();
      contexto.filtro.catch(errorParser, contexto.host);
      expect(contexto.problema()).toMatchObject({ status, code: codigo });
      expect(JSON.stringify(contexto.reply.mock.calls)).not.toContain(secreto);
      expect(JSON.stringify(contexto.error.mock.calls)).not.toContain(secreto);
    },
  );

  it('no confía en objetos que imitan errores y no son excepciones', () => {
    const contexto = prepararFiltro();
    contexto.filtro.catch(
      { type: 'entity.parse.failed', status: 400, message: secreto },
      contexto.host,
    );
    expect(contexto.problema()).toMatchObject({ status: 500, code: 'ERROR_INTERNO' });
  });

  it('cierra una respuesta ya iniciada sin escribir nuevas cabeceras ni cuerpo', () => {
    const contexto = prepararFiltro(true);
    contexto.filtro.catch(new Error(secreto), contexto.host);
    expect(contexto.end).toHaveBeenCalledWith(contexto.respuesta);
    expect(contexto.setHeader).not.toHaveBeenCalled();
    expect(contexto.reply).not.toHaveBeenCalled();
    expect(contexto.error).toHaveBeenCalledTimes(1);
    expect(contexto.error).toHaveBeenCalledWith(
      { codigo: 'ERROR_INTERNO', status: 500, causa: { nombre: 'Error' } },
      'Falló una petición.',
    );
  });
});
