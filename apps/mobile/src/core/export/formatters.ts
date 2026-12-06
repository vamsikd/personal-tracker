export type CsvPrimitive = string | number | boolean | null | undefined;

export function escapeCsvCell(value: CsvPrimitive): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(
  headers: readonly string[],
  rows: readonly (readonly CsvPrimitive[])[],
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

export function buildJsonBackup(payload: unknown): string {
  return JSON.stringify(payload, null, 2);
}
