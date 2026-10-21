import { FormControl, FormGroup } from '@angular/forms';
import { notaVentaCrearEntradaSchema } from 'shared';
import { validarCampo } from '../acceso/formulario-acceso.js';
export function crearCabeceraNota() {
  const campos = notaVentaCrearEntradaSchema.shape;
  return new FormGroup({
    cliente_id: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(campos.cliente_id),
    }),
    fecha_emision: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(campos.fecha_emision),
    }),
    condicion_pago: new FormControl<'contado' | 'credito'>('contado', {
      nonNullable: true,
      validators: validarCampo(campos.condicion_pago),
    }),
    notas: new FormControl('', { nonNullable: true, validators: validarCampo(campos.notas) }),
  });
}
export type FormularioCabeceraNota = ReturnType<typeof crearCabeceraNota>;
