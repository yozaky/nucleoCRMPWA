import { FormControl, FormGroup } from '@angular/forms';
import { pedidoCrearEntradaSchema } from 'shared';
import { validarCampo } from '../acceso/formulario-acceso.js';
export function crearCabeceraPedido() {
  const campos = pedidoCrearEntradaSchema.shape;
  return new FormGroup(
    {
      cliente_id: new FormControl('', {
        nonNullable: true,
        validators: validarCampo(campos.cliente_id),
      }),
      fecha_pedido: new FormControl('', {
        nonNullable: true,
        validators: validarCampo(campos.fecha_pedido),
      }),
      entrega_estimada: new FormControl('', {
        nonNullable: true,
        validators: validarCampo({
          safeParse: (v) => campos.entrega_estimada.safeParse(v === '' ? null : v),
        }),
      }),
      notas: new FormControl('', {
        nonNullable: true,
        validators: validarCampo(campos.notas),
      }),
    },
    {
      validators: (g) => {
        const e = g.get('fecha_pedido')?.value,
          v = g.get('entrega_estimada')?.value;
        return typeof e === 'string' && typeof v === 'string' && v && e && v < e
          ? { entrega: true }
          : null;
      },
    },
  );
}
export type FormularioCabeceraPedido = ReturnType<typeof crearCabeceraPedido>;
