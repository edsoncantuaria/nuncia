/** Quotes every cell and neutralises spreadsheet formulas coming from user data. */
export function toCsv(rows: Record<string, string | number>[], columns: string[]): string {
  const cell = (value: string | number) => {
    const text = String(value);
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const lines = rows.map((row) => columns.map((column) => cell(row[column] ?? '')).join(','));
  return [columns.join(','), ...lines].join('\n') + '\n';
}
