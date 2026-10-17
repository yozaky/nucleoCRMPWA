import { verificarCorreoEntradaSchema } from 'shared';

/** Los enlaces del API usan fragmento para que el token no llegue a registros HTTP. */
export function tokenDesdeFragmento(fragmento: string | null): string | null {
  if (!fragmento) return null;
  const parametros = new URLSearchParams(fragmento);
  let cantidad = 0;
  parametros.forEach(() => cantidad++);
  if (cantidad !== 1 || parametros.getAll('token').length !== 1) return null;
  const entrada = verificarCorreoEntradaSchema.safeParse({ token: parametros.get('token') });
  return entrada.success ? entrada.data.token : null;
}
