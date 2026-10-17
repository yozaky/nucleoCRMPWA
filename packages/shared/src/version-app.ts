/** Versiones publicadas: tres enteros sin prefijos, prerelease ni ceros a la izquierda. */
export function esVersionApp(valor: unknown): valor is string {
  return (
    typeof valor === 'string' &&
    valor === valor.trim() &&
    /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/u.test(valor)
  );
}

export function compararVersionesApp(primera: string, segunda: string): -1 | 0 | 1 {
  if (!esVersionApp(primera) || !esVersionApp(segunda))
    throw new Error('La versión de la aplicación debe tener el formato mayor.menor.parche.');
  const partes = primera.split('.').map(Number);
  const otras = segunda.split('.').map(Number);
  for (const [indice, parte] of partes.entries()) {
    const otra = otras[indice] ?? 0;
    if (parte !== otra) return parte < otra ? -1 : 1;
  }
  return 0;
}
