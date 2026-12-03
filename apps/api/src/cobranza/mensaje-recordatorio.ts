import {
  enlaceWhatsApp,
  formatearImporte,
  renderizarPlantilla,
  fechaPagoSchema,
  importeSchema,
  monedaNegocioSchema,
} from 'shared';
import type { Cliente, PlantillaMensaje } from '../generated/prisma/client.js';
type Contacto = Pick<
  Cliente,
  | 'nombre'
  | 'acepta_contacto'
  | 'bloqueado_en'
  | 'anonimizado_en'
  | 'eliminado_en'
  | 'telefono'
  | 'whatsapp'
>;
type Plantilla = Pick<PlantillaMensaje, 'activa' | 'texto' | 'eliminado_en'>;
export interface MensajeRecordatorio {
  texto: string;
  enlace_whatsapp: string | null;
}
/** Solo prepara texto y enlace; nunca contacta al cliente ni afirma entrega. */
export function mensajeRecordatorio(
  cliente: Contacto,
  nota: {
    estado: string;
    folio: string;
    saldo: string;
    fecha_vencimiento: string;
    moneda?: string;
  },
  empresa: string,
  plantilla: Plantilla | null,
): MensajeRecordatorio | null {
  if (
    !cliente.acepta_contacto ||
    cliente.bloqueado_en ||
    cliente.anonimizado_en ||
    cliente.eliminado_en ||
    nota.estado !== 'emitida' ||
    !plantilla?.activa ||
    plantilla.eliminado_en
  )
    return null;
  try {
    importeSchema.parse(nota.saldo);
    fechaPagoSchema.parse(nota.fecha_vencimiento);
    if (/^0(?:\.0{1,2})?$/.test(nota.saldo)) return null;
    const vencimiento = new Intl.DateTimeFormat('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(nota.fecha_vencimiento + 'T00:00:00Z'));
    const texto = renderizarPlantilla(plantilla.texto, {
      cliente: cliente.nombre,
      empresa,
      folio: nota.folio,
      saldo: formatearImporte(nota.saldo, monedaNegocioSchema.parse(nota.moneda ?? 'MXN')),
      vencimiento,
    });
    let enlace_whatsapp: string | null = null;
    const telefono = cliente.whatsapp ?? cliente.telefono;
    if (telefono) {
      try {
        enlace_whatsapp = enlaceWhatsApp(telefono, texto);
      } catch {
        enlace_whatsapp = null;
      }
    }
    return { texto, enlace_whatsapp };
  } catch {
    return null;
  }
}
