export type CsvCell = string | number | null | undefined;

export const CSV_BOM = "\uFEFF";
export const CSV_LINE_ENDING = "\r\n";

const FORMULA_PREFIXES = new Set(["=", "+", "-", "@"]);

function isWhitespaceOrControl(character: string): boolean {
  const code = character.charCodeAt(0);
  return (
    code <= 0x20 ||
    (code >= 0x80 && code <= 0x9f) ||
    code === 0x7f ||
    /\s/u.test(character)
  );
}

// Spreadsheets can evaluate a cell as a formula after skipping leading whitespace
// or control characters, so those are skipped before checking the first real character.
function isFormulaRisk(value: string): boolean {
  if (value.startsWith("\t") || value.startsWith("\r")) {
    return true;
  }
  for (const character of value) {
    if (isWhitespaceOrControl(character)) {
      continue;
    }
    return FORMULA_PREFIXES.has(character);
  }
  return false;
}

export function serializeCsvCell(cell: CsvCell): string {
  if (cell === null || cell === undefined) {
    return '""';
  }
  let text: string;
  if (typeof cell === "number") {
    if (!Number.isFinite(cell)) {
      throw new RangeError("CSV numeric cells must be finite.");
    }
    text = String(cell);
  } else {
    text = isFormulaRisk(cell) ? `'${cell}` : cell;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

export function serializeCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvCell[])[],
): string {
  const lines = [headers, ...rows].map((row) =>
    row.map(serializeCsvCell).join(","),
  );
  return CSV_BOM + lines.join(CSV_LINE_ENDING) + CSV_LINE_ENDING;
}
