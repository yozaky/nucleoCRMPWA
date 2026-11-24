import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import {
  exportacionCrearSchema,
  exportacionSchema,
  historialNegocioConsultaSchema,
  historialNegocioRespuestaSchema,
  idSchema,
} from 'shared';

export class ExportacionIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
export class ExportacionCrearDto extends createZodDto(exportacionCrearSchema) {}
export class ExportacionRespuestaDto extends createZodDto(exportacionSchema) {}
export class HistorialNegocioConsultaDto extends createZodDto(historialNegocioConsultaSchema) {}
export class HistorialNegocioRespuestaDto extends createZodDto(historialNegocioRespuestaSchema) {}
