/**
 * Genera y descarga un archivo CSV compatible con Excel (UTF-8 con BOM).
 */
function escaparCeldaCsv(valor: string | number | boolean | null | undefined): string {
  if (valor === null || valor === undefined) return '';
  const texto = String(valor).replace(/\r?\n/gu, ' ');
  if (/[",;\t]/u.test(texto)) {
    return `"${texto.replace(/"/gu, '""')}"`;
  }
  return texto;
}

export function generarContenidoCsv(
  encabezados: readonly string[],
  filas: readonly (readonly (string | number | boolean | null | undefined)[])[],
): string {
  const lineas = [
    encabezados.map(escaparCeldaCsv).join(','),
    ...filas.map((fila) => fila.map(escaparCeldaCsv).join(',')),
  ];
  return `\uFEFF${lineas.join('\r\n')}\r\n`;
}

export function descargarCsv(
  nombreArchivo: string,
  encabezados: readonly string[],
  filas: readonly (readonly (string | number | boolean | null | undefined)[])[],
): void {
  const contenido = generarContenidoCsv(encabezados, filas);
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombreArchivo.endsWith('.csv') ? nombreArchivo : `${nombreArchivo}.csv`;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
