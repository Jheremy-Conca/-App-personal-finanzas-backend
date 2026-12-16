/** Utilidades para CSV seguro, que abre bien en Excel/Google Sheets. */

/** 12345 → "123.45" (con enteros; sin decimales flotantes). */
export function centsToSoles(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/**
 * Protege contra "inyección de fórmulas": si un texto empieza con = + - @ (o tab/retorno),
 * Excel lo ejecutaría como fórmula. Se antepone un apóstrofo para que sea texto.
 */
export function safeText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function cell(
  value: string | number | null | undefined,
  isText: boolean,
): string {
  if (value === null || value === undefined) return '';
  const text =
    typeof value === 'number'
      ? String(value)
      : isText
        ? safeText(value)
        : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export type CsvValue = string | number | null | undefined;

/** Texto con BOM (para tildes en Excel) y saltos \r\n. Las columnas de texto libre se sanean. */
export function toCsv(
  header: string[],
  rows: CsvValue[][],
  textColumns: number[] = [],
): string {
  const lines = [header.map((h) => cell(h, false)).join(',')];
  for (const row of rows) {
    lines.push(
      row
        .map((v, i) =>
          cell(
            v,
            textColumns.includes(i) ||
              (typeof v === 'string' && !/^-?\d+(\.\d+)?$/.test(v)),
          ),
        )
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
