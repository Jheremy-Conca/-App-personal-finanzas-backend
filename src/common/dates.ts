/** Fechas de negocio: solo día (YYYY-MM-DD), calendario de Lima. */
export const TIME_ZONE = 'America/Lima';

export function todayInLima(now: Date = new Date()): string {
  // 'en-CA' formatea como YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** 'YYYY-MM-DD' → Date a medianoche UTC (así Prisma guarda el día exacto en columnas @db.Date). */
export function toDbDate(value: string): Date {
  if (!isIsoDate(value)) throw new Error(`Fecha inválida: ${value}`);
  return new Date(`${value}T00:00:00Z`);
}

export function fromDbDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** Primer día del mes ('YYYY-MM-01') de una fecha 'YYYY-MM-DD'. */
export function firstOfMonth(value: string): string {
  return `${value.slice(0, 7)}-01`;
}
