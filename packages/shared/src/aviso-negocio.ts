import {
  configuracionAvisoNegocioSchema,
  textosAvisoNegocioSchema,
} from './esquemas/aviso-negocio.js';

export const MARCA_BORRADOR_LEGAL = 'BORRADOR: requiere revisión de un abogado';
const categorias = {
  identificacion: 'nombre e identificación del cliente',
  contacto: 'correo electrónico y teléfonos de contacto',
  fiscales: 'datos fiscales proporcionados para la operación',
  operaciones: 'cotizaciones, pedidos, ventas, pagos y saldos',
} as const;

/** Plantilla del negocio; no registra entrega, aceptación ni consentimiento. */
export function generarAvisoNegocio(entrada: unknown) {
  const c = configuracionAvisoNegocioSchema.parse(entrada);
  const responsable = `Responsable: ${c.responsable}. Domicilio: ${c.domicilio}.`;
  const principales = `Finalidades principales:\n${c.finalidades_principales.map((f) => `- ${f}`).join('\n')}`;
  const secundarias = c.finalidades_secundarias.length
    ? `Finalidades secundarias, sujetas a la decisión de la persona titular:\n${c.finalidades_secundarias.map((f) => `- ${f}`).join('\n')}`
    : 'No se declaran finalidades secundarias.';
  const contacto = `Contacto para datos personales y solicitudes ARCO: ${c.area_arco}, ${c.correo_arco}.`;
  const simplificado = [
    MARCA_BORRADOR_LEGAL,
    'Aviso de privacidad simplificado',
    responsable,
    principales,
    secundarias,
    contacto,
    'Solicita el aviso integral al mismo contacto antes de proporcionar tus datos.',
  ].join('\n\n');
  const integral = [
    MARCA_BORRADOR_LEGAL,
    'Aviso de privacidad integral',
    responsable,
    `Datos que el negocio declara tratar:\n${c.datos_tratados.map((d) => `- ${categorias[d]}`).join('\n')}`,
    'Esta plantilla no solicita datos personales sensibles.',
    principales,
    secundarias,
    `Opciones para limitar el uso o divulgación y revocar el consentimiento:\n${c.medios_limitar_uso}`,
    contacto,
    'Puedes solicitar acceso, rectificación, cancelación u oposición al tratamiento de tus datos. Indica qué derecho deseas ejercer y los datos necesarios para localizar tu registro. El negocio deberá verificar la identidad de quien solicita antes de entregar información o realizar acciones.',
    `Medio para comunicar cambios al aviso:\n${c.medio_cambios}`,
    'El negocio debe revisar y completar esta plantilla según su tratamiento real, conservación y transferencias antes de utilizarla. Generar o publicar el aviso no acredita su entrega ni el consentimiento de una persona.',
  ].join('\n\n');
  return textosAvisoNegocioSchema.parse({ borrador: true, simplificado, integral });
}
