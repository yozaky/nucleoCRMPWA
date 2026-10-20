import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClienteReglasService } from './cliente-reglas.service.js';
import { ClientesController } from './clientes.controller.js';
import { ClientesService } from './clientes.service.js';
import { ClienteRelacionesService } from './cliente-relaciones.service.js';
import { ContactosController } from './contactos.controller.js';
import { ContactosService } from './contactos.service.js';
import { ContactoReglasService } from './contacto-reglas.service.js';
import { DireccionesController } from './direcciones.controller.js';
import { DireccionesService } from './direcciones.service.js';
import { DireccionReglasService } from './direccion-reglas.service.js';
import { EtiquetaReglasService } from './etiqueta-reglas.service.js';
import { EtiquetasService } from './etiquetas.service.js';
import { EtiquetasController } from './etiquetas.controller.js';
import { ClienteEtiquetasController } from './cliente-etiquetas.controller.js';
import { ClienteEtiquetasService } from './cliente-etiquetas.service.js';
import { ClienteEtiquetaReglasService } from './cliente-etiqueta-reglas.service.js';

import { NotasController } from './notas.controller.js';
import { NotasService } from './notas.service.js';
import { NotaReglasService } from './nota-reglas.service.js';

@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [
    ClientesController,
    ContactosController,
    NotasController,
    DireccionesController,
    EtiquetasController,
    ClienteEtiquetasController,
  ],
  providers: [
    ClienteReglasService,
    ClientesService,
    ClienteRelacionesService,
    ContactosService,
    NotasService,
    NotaReglasService,
    ContactoReglasService,
    DireccionesService,
    DireccionReglasService,
    EtiquetaReglasService,
    EtiquetasService,
    ClienteEtiquetasService,
    ClienteEtiquetaReglasService,
  ],
  exports: [
    NotaReglasService,
    ClienteRelacionesService,
    ClienteReglasService,
    ContactoReglasService,
    DireccionReglasService,
    EtiquetaReglasService,
    ClienteEtiquetaReglasService,
  ],
})
export class ClientesModule {}
