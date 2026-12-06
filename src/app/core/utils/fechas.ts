export const DIAS_SEMANA = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Fecha actual en Lima (UTC-5) con formato AAAA-MM-DD. */
export function hoyLima(): string {
  return new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Lunes de la semana siguiente a la fecha dada (AAAA-MM-DD). */
export function proximoLunes(base: string = hoyLima()): string {
  const d = new Date(`${base}T00:00:00Z`);
  const dia = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() + (8 - dia));
  return d.toISOString().slice(0, 10);
}

export function esLunes(fecha: string): boolean {
  return !!fecha && new Date(`${fecha}T00:00:00Z`).getUTCDay() === 1;
}

/** Minutos a formato hh:mm. */
export function aHorasMinutos(minutos: number): string {
  const h = Math.floor((minutos || 0) / 60);
  const m = (minutos || 0) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
