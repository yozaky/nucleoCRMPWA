import { createZodDto } from 'nestjs-zod';
import { adminCambiarPlanSchema, adminCambiarPlanRespuestaSchema } from 'shared';

export class AdminCambiarPlanDto extends createZodDto(adminCambiarPlanSchema) {}
export class AdminCambiarPlanRespuestaDto extends createZodDto(adminCambiarPlanRespuestaSchema) {}
