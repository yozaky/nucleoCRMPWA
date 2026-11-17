import { describe, expect, it, jest } from '@jest/globals';
import type { AvisoBandeja, AvisosLista } from 'shared';
import { AvisosController } from './avisos.controller.js';
import type { AvisosService } from './avisos.service.js';

describe('AvisosController', () => {
  const avisoEjemplo: AvisoBandeja = {
    id: '0199ab00-0000-7000-8000-000000000010',
    version: 1,
    tipo: 'sistema',
    creado_en: '2026-11-16T12:00:00.000Z',
    leida_en: null,
    titulo: 'Aviso de Núcleo',
    cuerpo: 'Hay información pendiente por revisar.',
    destino: 'inicio',
  };

  it('delega listar a AvisosService', async () => {
    const listaEsperada: AvisosLista = {
      datos: [avisoEjemplo],
      siguiente_cursor: null,
    };
    const listarMock = jest.fn<AvisosService['listar']>().mockResolvedValue(listaEsperada);
    const service = { listar: listarMock } as unknown as AvisosService;
    const controlador = new AvisosController(service);

    const res = await controlador.listar({ limit: 50, estado: 'todas' });

    expect(listarMock).toHaveBeenCalledWith({ limit: 50, estado: 'todas' });
    expect(res).toEqual(listaEsperada);
  });

  it('delega probar a AvisosService', async () => {
    const probarMock = jest.fn<AvisosService['probar']>().mockResolvedValue(avisoEjemplo);
    const service = { probar: probarMock } as unknown as AvisosService;
    const controlador = new AvisosController(service);

    const res = await controlador.probar();

    expect(probarMock).toHaveBeenCalled();
    expect(res).toEqual(avisoEjemplo);
  });

  it('delega leer a AvisosService', async () => {
    const avisoLeido = { ...avisoEjemplo, leida_en: '2026-11-16T12:05:00.000Z' };
    const leerMock = jest.fn<AvisosService['leer']>().mockResolvedValue(avisoLeido);
    const service = { leer: leerMock } as unknown as AvisosService;
    const controlador = new AvisosController(service);

    const res = await controlador.leer({ id: avisoEjemplo.id }, { version: 1 });

    expect(leerMock).toHaveBeenCalledWith(avisoEjemplo.id, 1);
    expect(res).toEqual(avisoLeido);
  });
});
