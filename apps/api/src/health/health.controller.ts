import { Controller, Get, Header } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  @Header('Cache-Control', 'no-store')
  obtenerEstado() {
    return { estado: 'ok' as const, servicio: 'nucleo-api' };
  }
}
