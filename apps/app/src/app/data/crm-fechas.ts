/** Clave de fecha civil comparable, independiente del idioma y del reloj del dispositivo. */
export function diaEnZona(valor: string, zona: string) {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(valor));
  const parte = (tipo: string) => p.find((f) => f.type === tipo)?.value ?? '';
  return `${parte('year')}-${parte('month')}-${parte('day')}`;
}
/** Convierte el campo civil de la empresa; rechaza horas inexistentes por cambio de horario. */
export function fechaEnZona(valor: string, zona: string): string | null {
  if (!valor) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor)) throw new Error('Revisa la fecha y hora.');
  const objetivo = Date.parse(`${valor}:00Z`);
  if (!Number.isFinite(objetivo)) throw new Error('Revisa la fecha y hora.');
  const formato = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const civil = (ms: number) => {
    const partes = formato.formatToParts(new Date(ms));
    const p = (t: string) => partes.find((f) => f.type === t)?.value ?? '';
    return `${p('year')}-${p('month')}-${p('day')}T${p('hour')}:${p('minute')}`;
  };
  let ms = objetivo;
  for (let i = 0; i < 4; i++) {
    const local = civil(ms);
    if (local === valor) return new Date(ms).toISOString();
    ms += objetivo - Date.parse(`${local}:00Z`);
  }
  throw new Error('Esta hora no existe en la zona de la empresa. Elige otra hora.');
}
