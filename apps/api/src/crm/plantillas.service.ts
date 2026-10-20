import { Injectable, NotFoundException } from '@nestjs/common';
import {
  plantillaMensajeSchema,
  plantillasListaSchema,
  plantillaRenderRespuestaSchema,
  renderizarPlantilla,
  enlaceWhatsApp,
  type PlantillaCrear,
  type PlantillaActualizar,
} from 'shared';
import type { PlantillaMensaje } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { CrmAccesoService } from './crm-acceso.service.js';
function datosPlantilla(f: PlantillaMensaje) {
  return plantillaMensajeSchema.parse({
    ...f,
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
  });
}
@Injectable()
export class PlantillasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: CrmAccesoService,
    private readonly bitacora: BitacoraService,
  ) {}
  async listar() {
    await this.acceso.autorizar('clientes.editar');
    return plantillasListaSchema.parse({
      datos: (
        await this.tenant.db.plantillaMensaje.findMany({
          where: { empresa_id: this.tenant.sesion.empresa_id, eliminado_en: null },
          orderBy: { id: 'asc' },
          take: 50,
        })
      ).map(datosPlantilla),
    });
  }
  async crear(e: PlantillaCrear, auditoria: DatosAuditoria) {
    await this.acceso.autorizar('clientes.editar', true);
    await this.acceso.dueno();
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const r = await this.tenant.db.plantillaMensaje.createMany({
      data: { ...e, empresa_id, creado_por: membresia_id, actualizado_por: membresia_id },
      skipDuplicates: true,
    });
    if (r.count !== 1)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Ya existe una plantilla para esa función y canal. Edita la existente.',
      );
    const f = await this.tenant.db.plantillaMensaje.findUniqueOrThrow({
      where: { empresa_id_clave_canal: { empresa_id, clave: e.clave, canal: e.canal } },
    });
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'plantilla_mensaje', entidad_id: f.id },
      auditoria,
    );
    return datosPlantilla(f);
  }
  private async recuperar(id: string) {
    const f = await this.tenant.db.plantillaMensaje.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, eliminado_en: null },
    });
    if (!f) throw new NotFoundException();
    return f;
  }
  async actualizar(id: string, e: PlantillaActualizar) {
    await this.acceso.autorizar('clientes.editar', true);
    await this.acceso.dueno();
    const f = await this.recuperar(id);
    if (f.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La plantilla cambió. Actualiza antes de guardar.',
      );
    return datosPlantilla(
      await this.tenant.db.plantillaMensaje.update({
        where: { id, empresa_id: f.empresa_id, version: f.version },
        data: {
          ...(e.texto !== undefined ? { texto: e.texto } : {}),
          ...(e.activa !== undefined ? { activa: e.activa } : {}),
          actualizado_por: this.tenant.sesion.membresia_id,
        },
      }),
    );
  }
  async render(id: string, cliente_id: string) {
    await this.acceso.autorizar('clientes.editar');
    await this.acceso.cliente(cliente_id);
    const f = await this.recuperar(id);
    if (!f.activa)
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'La plantilla está desactivada.');
    const { empresa_id } = this.tenant.sesion;
    const c = await this.tenant.db.cliente.findUniqueOrThrow({
      where: { empresa_id_id: { empresa_id, id: cliente_id } },
      select: { nombre: true, telefono: true, whatsapp: true, acepta_contacto: true },
    });
    if (!c.acepta_contacto)
      throw new ProblemException(403, 'SIN_PERMISO', 'Este cliente no acepta contacto.');
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({
      where: { id: empresa_id },
      select: { nombre_comercial: true },
    });
    let texto: string;
    try {
      texto = renderizarPlantilla(f.texto, {
        cliente: c.nombre,
        empresa: empresa.nombre_comercial,
      });
    } catch {
      throw new ProblemException(
        400,
        'VALIDACION',
        'El mensaje necesita datos de un documento o variables válidas. Selecciona una plantilla de seguimiento.',
      );
    }
    const telefono = c.whatsapp ?? c.telefono;
    return plantillaRenderRespuestaSchema.parse({
      texto,
      canal: f.canal,
      enlace_whatsapp: f.canal === 'whatsapp' && telefono ? enlaceWhatsApp(telefono, texto) : null,
    });
  }
}
