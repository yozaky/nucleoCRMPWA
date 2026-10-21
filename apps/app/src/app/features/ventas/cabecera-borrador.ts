import { FormControl, FormGroup } from '@angular/forms';
import { cotizacionCrearEntradaSchema } from 'shared';
import { validarCampo } from '../acceso/formulario-acceso.js';
export function crearCabeceraBorrador() {
  const campos = cotizacionCrearEntradaSchema.shape;
  return new FormGroup(
    {
      cliente_id: new FormControl('', {
        nonNullable: true,
        validators: validarCampo(campos.cliente_id),
      }),
      fecha_emision: new FormControl('', {
        nonNullable: true,
        validators: validarCampo(campos.fecha_emision),
      }),
      vigencia_hasta: new FormControl('', {
        nonNullable: true,
        validators: validarCampo({
          safeParse: (v) => campos.vigencia_hasta.safeParse(v === '' ? null : v),
        }),
      }),
      condiciones: new FormControl('', {
        nonNullable: true,
        validators: validarCampo(campos.condiciones),
      }),
      notas_internas: new FormControl('', {
        nonNullable: true,
        validators: validarCampo(campos.notas_internas),
      }),
    },
    {
      validators: (g) => {
        const e = g.get('fecha_emision')?.value,
          v = g.get('vigencia_hasta')?.value;
        return typeof e === 'string' && typeof v === 'string' && v && e && v < e
          ? { vigencia: true }
          : null;
      },
    },
  );
}
export type FormularioCabecera = ReturnType<typeof crearCabeceraBorrador>;
