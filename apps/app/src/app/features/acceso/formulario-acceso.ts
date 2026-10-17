import type { ValidatorFn } from '@angular/forms';

interface EsquemaCampo {
  safeParse(valor: unknown): { success: boolean };
}

/** Ionic muestra el error del control al perder el foco o al enviar el formulario. */
export function validarCampo(esquema: EsquemaCampo): ValidatorFn {
  return (control) => (esquema.safeParse(control.value).success ? null : { esquema: true });
}
