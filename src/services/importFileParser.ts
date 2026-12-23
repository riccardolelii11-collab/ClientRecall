import { ImportFileExtension, ParsedImportFile, ParsedSheetSummary } from '../types/import';
import { isValidCalendarDate } from './appointmentService';

export const MAX_IMPORT_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_DATA_ROWS = 5000;
export const SUPPORTED_IMPORT_EXTENSIONS: readonly ImportFileExtension[] = ['csv', 'xls', 'xlsx'];

const EXCEL_EPOCH_UTC_MS = Date.UTC(1899, 11, 30); // Gestisce il bug bisestile 1900 di Excel
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export class ImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportFileError';
  }
}

export function getImportFileExtension(fileName: string): ImportFileExtension | null {
  const cleaned = fileName.trim().toLowerCase();
  const lastDot = cleaned.lastIndexOf('.');
  if (lastDot < 0) return null;
  const ext = cleaned.slice(lastDot + 1);
  if (ext === 'csv' || ext === 'xls' || ext === 'xlsx') {
    return ext;
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

/**
 * Converte un numero seriale Excel (sistema 1900) in stringa YYYY-MM-DD usando aritmetica UTC pura.
 * Restituisce null se fuori range ragionevole o non valido.
 */
export function excelSerialToIsoDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) {
    return null;
  }
  // Sistema Excel: serial 60 è il fittizio 29/02/1900
  if (Math.floor(serial) === 60) {
    return null;
  }
  const days = Math.floor(serial);
  const utcDate = new Date(EXCEL_EPOCH_UTC_MS + days * MS_PER_DAY);
  const year = utcDate.getUTCFullYear();
  const month = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utcDate.getUTCDate()).padStart(2, '0');
  const iso = `${year}-${month}-${day}`;
  return isValidCalendarDate(iso) ? iso : null;
}

function detectCsvDelimiter(sampleText: string): string {
  const textWithoutBom = sampleText.replace(/^\uFEFF/, '');
  const lines = textWithoutBom.split(/\r?\n/).slice(0, 12).filter((line) => line.trim().length > 0);
  if (lines.length === 0) return ';';

  const candidates = [';', ',', '\t'];
  let bestDelimiter = ';';
  let bestScore = -1;

  for (const delim of candidates) {
    let counts: number[] = [];
    for (const line of lines) {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            i += 1;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === delim && !inQuotes) {
          count += 1;
        }
      }
      counts.push(count);
    }

    const total = counts.reduce((acc, c) => acc + c, 0);
    if (total === 0) continue;

    // Premia coerenza tra le prime righe e numero totale di separatori
    const nonZero = counts.filter((c) => c > 0);
    const firstCount = counts[0];
    const consistencyBonus = counts.every((c) => c === firstCount) ? 20 : 0;
    const score = total + nonZero.length * 2 + consistencyBonus;

    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

/**
 * Parser CSV RFC 4180 client-side con supporto a BOM UTF-8, campi quotati,
 * a-capo dentro virgolette e separatori ';', ',', '\t'.
 */
export function parseCsvToMatrix(rawText: string): {
  delimiter: string;
  matrix: string[][];
} {
  const text = rawText.replace(/^\uFEFF/, '');
  const delimiter = detectCsvDelimiter(text);
  const matrix: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && currentField.length === 0) {
      inQuotes = true;
      continue;
    }

    if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = '';
      continue;
    }

    if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField);
      matrix.push(currentRow);
      currentRow = [];
      currentField = '';
      continue;
    }

    if (ch === '\n') {
      currentRow.push(currentField);
      matrix.push(currentRow);
      currentRow = [];
      currentField = '';
      continue;
    }

    currentField += ch;
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    matrix.push(currentRow);
  }

  return { delimiter, matrix };
}

function decodeTextBuffer(buffer: ArrayBuffer): string {
  const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
  const decoded = utf8Decoder.decode(buffer);
  // Se compaiono caratteri di sostituzione tipici di file Windows-1252/Latin-1 italiani, ripiega su windows-1252
  if (decoded.includes('\uFFFD')) {
    try {
      const latinDecoder = new TextDecoder('windows-1252');
      return latinDecoder.decode(buffer);
    } catch {
      return decoded;
    }
  }
  return decoded;
}

function cellToString(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return String(value);
  }
  return String(value).replace(/\u00A0/g, ' ');
}

function isRowEmpty(row: readonly (string | number | boolean | null | undefined)[]): boolean {
  return row.every((cell) => cellToString(cell).trim().length === 0);
}

/**
 * Rileva automaticamente la prima riga sensata come riga di intestazione
 * (escludendo eventuali righe titolo vuote o con una sola cella).
 */
export function detectHeaderRowIndex(
  rawRows: readonly (readonly (string | number | boolean | null | undefined)[])[]
): number {
  const maxInspect = Math.min(rawRows.length, 15);
  let bestIndex = 0;
  let bestNonEmpty = -1;

  for (let i = 0; i < maxInspect; i += 1) {
    const row = rawRows[i];
    if (!row || isRowEmpty(row)) continue;
    const nonEmptyCount = row.filter((cell) => cellToString(cell).trim().length > 0).length;
    if (nonEmptyCount >= 2) {
      return i;
    }
    if (nonEmptyCount > bestNonEmpty) {
      bestNonEmpty = nonEmptyCount;
      bestIndex = i;
    }
  }

  return bestIndex;
}

export function extractSheetData(
  rawRows: readonly (readonly (string | number | boolean | null | undefined)[])[],
  headerRowIndex: number
): {
  headers: string[];
  rows: string[][];
  totalDataRowsBeforeLimit: number;
  truncatedByRowLimit: boolean;
} {
  if (rawRows.length === 0) {
    return {
      headers: [],
      rows: [],
      totalDataRowsBeforeLimit: 0,
      truncatedByRowLimit: false,
    };
  }

  const safeHeaderIndex = Math.max(0, Math.min(headerRowIndex, rawRows.length - 1));
  const headerSourceRow = rawRows[safeHeaderIndex] ?? [];

  // Determina il numero massimo di colonne usate tra intestazione e prime 200 righe dati
  let maxColumns = headerSourceRow.length;
  const scanLimit = Math.min(rawRows.length, safeHeaderIndex + 201);
  for (let i = safeHeaderIndex + 1; i < scanLimit; i += 1) {
    if (rawRows[i] && rawRows[i].length > maxColumns) {
      maxColumns = rawRows[i].length;
    }
  }

  const headers: string[] = [];
  for (let col = 0; col < maxColumns; col += 1) {
    const rawHeader = cellToString(headerSourceRow[col]).replace(/[\r\n]+/g, ' ').trim();
    headers.push(rawHeader || `Colonna ${col + 1}`);
  }

  const nonEmptyDataRows: string[][] = [];
  for (let i = safeHeaderIndex + 1; i < rawRows.length; i += 1) {
    const rawRow = rawRows[i];
    if (!rawRow || isRowEmpty(rawRow)) continue;
    const normalized: string[] = [];
    for (let col = 0; col < maxColumns; col += 1) {
      normalized.push(cellToString(rawRow[col]));
    }
    nonEmptyDataRows.push(normalized);
  }

  const totalDataRowsBeforeLimit = nonEmptyDataRows.length;
  const truncatedByRowLimit = totalDataRowsBeforeLimit > MAX_IMPORT_DATA_ROWS;
  const rows = truncatedByRowLimit
    ? nonEmptyDataRows.slice(0, MAX_IMPORT_DATA_ROWS)
    : nonEmptyDataRows;

  return {
    headers,
    rows,
    totalDataRowsBeforeLimit,
    truncatedByRowLimit,
  };
}

/**
 * Restituisce un riepilogo leggero dei fogli disponibili nel file analizzato.
 */
export function getSheetSummaries(parsed: ParsedImportFile): ParsedSheetSummary[] {
  return parsed.sheetNames.map((name) => {
    const rawRows = parsed.rawRowsBySheet[name] ?? [];
    const headerIdx = detectHeaderRowIndex(rawRows);
    let count = 0;
    for (let i = headerIdx + 1; i < rawRows.length; i += 1) {
      if (rawRows[i] && !isRowEmpty(rawRows[i])) {
        count += 1;
      }
    }
    return { name, rowCount: count };
  });
}

/**
 * Aggiorna foglio selezionato e/o riga intestazione senza rileggere il file binario.
 */
export function reparseParsedImportFile(
  parsed: ParsedImportFile,
  options: { sheetName?: string; headerRowIndex?: number }
): ParsedImportFile {
  const nextSheetName =
    options.sheetName && parsed.rawRowsBySheet[options.sheetName]
      ? options.sheetName
      : parsed.selectedSheetName;

  const rawRows = parsed.rawRowsBySheet[nextSheetName] ?? [];
  const nextHeaderRowIndex =
    options.headerRowIndex !== undefined
      ? Math.max(0, Math.min(options.headerRowIndex, Math.max(0, rawRows.length - 1)))
      : options.sheetName && options.sheetName !== parsed.selectedSheetName
      ? detectHeaderRowIndex(rawRows)
      : parsed.headerRowIndex;

  const { headers, rows, totalDataRowsBeforeLimit, truncatedByRowLimit } = extractSheetData(
    rawRows,
    nextHeaderRowIndex
  );

  return {
    ...parsed,
    selectedSheetName: nextSheetName,
    headerRowIndex: nextHeaderRowIndex,
    headers,
    rows,
    totalDataRowsBeforeLimit,
    truncatedByRowLimit,
  };
}

/**
 * Legge un file CSV, XLS o XLSX interamente in locale nel browser.
 * Carica SheetJS (`xlsx`) dinamicamente solo quando necessario per file Excel.
 */
export async function parseImportFile(file: File): Promise<ParsedImportFile> {
  const extension = getImportFileExtension(file.name);
  if (!extension) {
    throw new ImportFileError(
      'Formato non supportato. Carica un file CSV (.csv) oppure Excel (.xls, .xlsx).'
    );
  }

  if (file.size === 0) {
    throw new ImportFileError('Il file selezionato è vuoto.');
  }

  if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
    throw new ImportFileError(
      `Il file supera il limite massimo consentito di ${formatFileSize(
        MAX_IMPORT_FILE_SIZE_BYTES
      )} (dimensione attuale: ${formatFileSize(file.size)}).`
    );
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new ImportFileError('Impossibile leggere il file selezionato dal dispositivo.');
  }

  if (extension === 'csv') {
    const decoded = decodeTextBuffer(buffer);
    const { delimiter, matrix } = parseCsvToMatrix(decoded);
    const nonEmptyCount = matrix.filter((r) => !isRowEmpty(r)).length;
    if (nonEmptyCount === 0) {
      throw new ImportFileError('Il file CSV non contiene righe leggibili.');
    }

    const headerRowIndex = detectHeaderRowIndex(matrix);
    const { headers, rows, totalDataRowsBeforeLimit, truncatedByRowLimit } = extractSheetData(
      matrix,
      headerRowIndex
    );

    if (headers.length === 0 || totalDataRowsBeforeLimit === 0) {
      throw new ImportFileError(
        'Il file CSV contiene solo l’intestazione o nessuna riga dati valida.'
      );
    }

    const sheetName = 'CSV';
    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      extension,
      csvDelimiter: delimiter,
      sheetNames: [sheetName],
      selectedSheetName: sheetName,
      headerRowIndex,
      headers,
      rows,
      rawRowsBySheet: { [sheetName]: matrix },
      totalDataRowsBeforeLimit,
      truncatedByRowLimit,
    };
  }

  // File Excel (.xls / .xlsx): dynamic import di SheetJS 0.20.3
  let XLSX: typeof import('xlsx');
  try {
    XLSX = await import('xlsx');
  } catch {
    throw new ImportFileError(
      'Impossibile inizializzare il lettore Excel nel browser. Ricarica la pagina e riprova.'
    );
  }

  let workbook: import('xlsx').WorkBook;
  try {
    workbook = XLSX.read(buffer, {
      type: 'array',
      cellDates: false, // Evita fusi orari ambigui: le date seriali sono gestite in modo deterministico
      cellFormula: false, // Non valuta formule potenzialmente pericolose
      cellHTML: false,
      cellNF: true,
      raw: true,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('password') || msg.includes('encrypt')) {
      throw new ImportFileError(
        'Il file Excel è protetto da password. Rimuovi la protezione prima di importarlo.'
      );
    }
    throw new ImportFileError(
      'Il file Excel non è valido o risulta danneggiato. Prova a salvarlo nuovamente in formato .xlsx o .csv.'
    );
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new ImportFileError('Il file Excel non contiene alcun foglio di lavoro.');
  }

  const rawRowsBySheet: Record<string, (string | number | boolean | null | undefined)[][]> = {};
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) {
      rawRowsBySheet[sheetName] = [];
      continue;
    }

    const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null | undefined)[]>(
      sheet,
      {
        header: 1,
        defval: '',
        blankrows: true,
        raw: false, // Preserva zeri iniziali dei telefoni e formatta le date in modo leggibile
        dateNF: 'yyyy-mm-dd', // Serializza le celle data Excel native in formato ISO non ambiguo
      }
    );
    rawRowsBySheet[sheetName] = matrix;
  }

  const firstNonEmptySheet =
    workbook.SheetNames.find((name) =>
      (rawRowsBySheet[name] ?? []).some((row) => !isRowEmpty(row))
    ) ?? workbook.SheetNames[0];

  const initialRawRows = rawRowsBySheet[firstNonEmptySheet] ?? [];
  if (!initialRawRows.some((row) => !isRowEmpty(row))) {
    throw new ImportFileError('Tutti i fogli del file Excel risultano vuoti.');
  }

  const headerRowIndex = detectHeaderRowIndex(initialRawRows);
  const { headers, rows, totalDataRowsBeforeLimit, truncatedByRowLimit } = extractSheetData(
    initialRawRows,
    headerRowIndex
  );

  if (headers.length === 0) {
    throw new ImportFileError('Impossibile individuare le colonne nel file Excel.');
  }

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    extension,
    sheetNames: workbook.SheetNames,
    selectedSheetName: firstNonEmptySheet,
    headerRowIndex,
    headers,
    rows,
    rawRowsBySheet,
    totalDataRowsBeforeLimit,
    truncatedByRowLimit,
  };
}
