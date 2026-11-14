import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { Publico } from '../auth/jwt-auth.guard.js';
import { versionBuild } from '../version-build.js';

class HealthRespuesta extends createZodDto(
  z.strictObject({
    estado: z.literal('ok'),
    servicio: z.literal('nucleo-api'),
    revision: z.string().min(1).max(80),
    construido_en: z.string(),
  }),
) {}

@ApiTags('health')
@Publico()
@Controller('health')
export class HealthController {
  @Get()
  @ZodResponse({
    status: 200,
    type: HealthRespuesta,
    description: 'El proceso HTTP está disponible.',
  })
  @Header('Cache-Control', 'no-store')
  obtenerEstado() {
    const version = versionBuild();
    return {
      estado: 'ok' as const,
      servicio: 'nucleo-api' as const,
      revision: version.revision,
      construido_en: version.construido_en,
    };
  }
}
