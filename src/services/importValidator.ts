import {
  ImportColumnMapping,
  ImportFieldKey,
  ImportIssue,
  ImportValidationResult,
  NormalizedImportRow,
  ParsedImportFile,
} from '../types/import';
import {
  getRomeTodayString,
  isValidCalendarDate,
  MIN_APPOINTMENT_DATE,
} from './appointmentService';
import { excelSerialToIsoDate } from './importFileParser';
import { splitFullNameExplicitly } from './importMappingEngine';

export const DEFAULT_IMPORT_FREQUENCY_DAYS = 30;
export const MIN_FREQUENCY_DAYS = 1;
export const MAX_FREQUENCY_DAYS = 3650;
export const MAX_SERVICE_LENGTH = 200;
export const MAX_NOTES_LENGTH = 2000;

const ITALIAN_MONTHS: Record<string, number> = {
  gen: 1,
  gennaio: 1,
  feb: 2,
  febbraio: 2,
  mar: 3,
  marzo: 3,
  apr: 4,
  aprile: 4,
  mag: 5,
  maggio: 5,
  giu: 6,
  giugno: 6,
  lug: 7,
  luglio: 7,
  ago: 8,
  agosto: 8,
  set: 9,
  sett: 9,
  settembre: 9,
  ott: 10,
  ottobre: 10,
  nov: 11,
  novembre: 11,
  dic: 12,
  dicembre: 12,
  // Inglesi comuni
  jan: 1,
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  november: 11,
  dec: 12,
  december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildIso(year: number, month: number, day: number): string | null {
  const fullYear = year < 100 ? (year >= 70 ? 1900 + year : 2000 + year) : year;
  if (fullYear < 1000 || fullYear > 9999) return null;
  const iso = `${fullYear}-${pad2(month)}-${pad2(day)}`;
  return isValidCalendarDate(iso) ? iso : null;
}

/**
 * Normalizza un testo per confronti case-insensitive e accent-insensitive.
 */
export function normalizeTextToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeFullName(firstName: string, lastName: string): string {
  return normalizeTextToken(`${firstName} ${lastName}`);
}

export function normalizeNotesForComparison(notes: string | null | undefined): string {
  if (!notes) return '';
  return normalizeTextToken(notes);
}

/**
 * Normalizza un numero telefonico italiano/internazionale a sole cifre confrontabili.
 * Restituisce '' se non contiene almeno 6 cifre significative.
 */
export function normalizePhoneForMatch(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) return '';
  // Non prova a normalizzare numeri in notazione scientifica (es. 3.40E+09)
  if (/^\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(trimmed)) {
    return '';
  }

  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('0039') && digits.length >= 10) {
    digits = digits.slice(4);
  } else if (digits.startsWith('39') && digits.length >= 11 && digits.length <= 13) {
    // Rimuove prefisso +39 solo quando la lunghezza corrisponde a numero italiano reale
    digits = digits.slice(2);
  }

  return digits.length >= 6 ? digits : '';
}

/**
 * Pulisce un telefono senza eliminare dati imperfetti e restituisce un eventuale avviso.
 */
export function cleanAndInspectPhone(rawValue: string): {
  phone: string;
  normalizedPhone: string;
  warning: ImportIssue | null;
} {
  // Rimuove solo apice iniziale tipico di Excel usato per forzare il formato testo
  const stripped = rawValue.replace(/^'+/, '').replace(/\s+/g, ' ').trim();
  if (!stripped) {
    return { phone: '', normalizedPhone: '', warning: null };
  }

  if (/^\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(stripped)) {
    return {
      phone: stripped,
      normalizedPhone: '',
      warning: {
        code: 'phone_scientific_notation',
        field: 'phone',
        message:
          'Numero telefonico in notazione scientifica (probabile conversione Excel). Il valore è stato conservato ma va verificato manualmente.',
      },
    };
  }

  const normalizedPhone = normalizePhoneForMatch(stripped);
  const digitsOnly = stripped.replace(/\D/g, '');
  const hasUnexpectedChars = /[^0-9+\-().\s/]/.test(stripped);

  if (digitsOnly.length < 6 || digitsOnly.length > 15 || hasUnexpectedChars) {
    return {
      phone: stripped,
      normalizedPhone,
      warning: {
        code: 'phone_malformed',
        field: 'phone',
        message:
          'Formato telefono insolito o incompleto: il valore è stato mantenuto senza eliminarlo, ma è consigliabile controllarlo.',
      },
    };
  }

  return {
    phone: stripped,
    normalizedPhone,
    warning: null,
  };
}

/**
 * Converte stringhe data in più formati (ISO, IT DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY,
 * testuali italiane/inglesi e seriali Excel) in formato YYYY-MM-DD.
 * In caso di formati con barre (es. 03/04/2025) adotta la convenzione italiana giorno/mese/anno.
 */
export function parseFlexibleDate(rawValue: string): {
  isoDate: string | null;
  errorMessage: string | null;
} {
  const cleaned = rawValue.replace(/^'+/, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { isoDate: null, errorMessage: null };
  }

  // Seriale Excel numerico puro (es. 45678 oppure 45678.5)
  if (/^\d{4,6}(?:[.,]\d+)?$/.test(cleaned)) {
    const numeric = Number(cleaned.replace(',', '.'));
    if (numeric >= 1 && numeric <= 2958465) {
      const fromSerial = excelSerialToIsoDate(numeric);
      if (fromSerial) {
        return { isoDate: fromSerial, errorMessage: null };
      }
      return {
        isoDate: null,
        errorMessage: `Valore seriale data non valido ("${cleaned}").`,
      };
    }
  }

  // Rimuove eventuale orario finale (es. "2026-11-10 14:30:00", "2026-11-10T14:30:00Z", "10/11/2026 09:00")
  const withoutTime = cleaned.replace(/[T\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i, '').trim();

  // Formato ISO YYYY-MM-DD o YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(withoutTime);
  if (isoMatch) {
    const iso = buildIso(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
    return iso
      ? { isoDate: iso, errorMessage: null }
      : { isoDate: null, errorMessage: `Data di calendario non valida ("${cleaned}").` };
  }

  // Formato italiano DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (anche con anno a 2 cifre)
  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(withoutTime);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const iso = buildIso(year, second, first);
    return iso
      ? { isoDate: iso, errorMessage: null }
      : {
          isoDate: null,
          errorMessage: `Data non valida in formato GG/MM/AAAA ("${cleaned}").`,
        };
  }

  // Formato testuale italiano/inglese: "14 ott 2026", "14 ottobre 2026", "5 dic 26"
  const textMatch = /^(\d{1,2})\s+([a-zA-Zàèéìòù.]+)\s+(\d{2,4})$/i.exec(withoutTime);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const monthKey = textMatch[2].toLowerCase().replace(/\./g, '');
    const month = ITALIAN_MONTHS[monthKey];
    const year = Number(textMatch[3]);
    if (month) {
      const iso = buildIso(year, month, day);
      return iso
        ? { isoDate: iso, errorMessage: null }
        : { isoDate: null, errorMessage: `Data di calendario non valida ("${cleaned}").` };
    }
  }

  return {
    isoDate: null,
    errorMessage: `Formato data non riconosciuto ("${cleaned}"). Usa GG/MM/AAAA o AAAA-MM-GG.`,
  };
}

function parseFrequencyDays(rawValue: string): {
  days: number;
  usedDefault: boolean;
  error: ImportIssue | null;
  warning: ImportIssue | null;
} {
  const cleaned = rawValue.replace(/\s*(giorni|giorno|gg|g|days|day|d)\.?$/i, '').trim();
  if (!cleaned) {
    return {
      days: DEFAULT_IMPORT_FREQUENCY_DAYS,
      usedDefault: true,
      error: null,
      warning: {
        code: 'frequency_default_applied',
        field: 'usualFrequencyDays',
        message: `Frequenza abituale non indicata: verrà usato il valore predefinito di ${DEFAULT_IMPORT_FREQUENCY_DAYS} giorni.`,
      },
    };
  }

  const normalizedNumber = cleaned.replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalizedNumber)) {
    return {
      days: DEFAULT_IMPORT_FREQUENCY_DAYS,
      usedDefault: false,
      error: {
        code: 'frequency_invalid',
        field: 'usualFrequencyDays',
        message: `Frequenza non numerica ("${rawValue.trim()}"). Inserisci un numero intero tra ${MIN_FREQUENCY_DAYS} e ${MAX_FREQUENCY_DAYS}.`,
      },
      warning: null,
    };
  }

  const num = Number(normalizedNumber);
  if (!Number.isFinite(num) || !Number.isInteger(num)) {
    return {
      days: DEFAULT_IMPORT_FREQUENCY_DAYS,
      usedDefault: false,
      error: {
        code: 'frequency_not_integer',
        field: 'usualFrequencyDays',
        message: `La frequenza deve essere un numero intero di giorni ("${rawValue.trim()}").`,
      },
      warning: null,
    };
  }

  if (num < MIN_FREQUENCY_DAYS || num > MAX_FREQUENCY_DAYS) {
    return {
      days: num,
      usedDefault: false,
      error: {
        code: 'frequency_out_of_range',
        field: 'usualFrequencyDays',
        message: `Frequenza fuori intervallo (${num} gg): deve essere compresa tra ${MIN_FREQUENCY_DAYS} e ${MAX_FREQUENCY_DAYS} giorni.`,
      },
      warning: null,
    };
  }

  return {
    days: num,
    usedDefault: false,
    error: null,
    warning: null,
  };
}

/**
 * Mappa e valida tutte le righe dati del file rispetto ai vincoli reali di clients e appointments.
 */
export function validateMappedImportRows(
  parsed: ParsedImportFile,
  mapping: ImportColumnMapping,
  excludedRowNumbers?: ReadonlySet<number>,
  todayRome: string = getRomeTodayString()
): ImportValidationResult {
  // Costruisce indice colonna -> campo mappato
  const fieldToCol = new Map<ImportFieldKey, number>();
  for (const [colIdxStr, field] of Object.entries(mapping)) {
    if (field !== 'ignore') {
      fieldToCol.set(field, Number(colIdxStr));
    }
  }

  const getCell = (row: readonly string[], key: ImportFieldKey): string => {
    const colIdx = fieldToCol.get(key);
    if (colIdx === undefined) return '';
    return (row[colIdx] ?? '').toString();
  };

  const normalizedRows: NormalizedImportRow[] = [];
  let readyCount = 0;
  let warningCount = 0;
  let errorCount = 0;
  let excludedCount = 0;
  let defaultFrequencyCount = 0;

  parsed.rows.forEach((rowCells, idx) => {
    // Numero riga visibile in Excel/CSV (1-based)
    const rowNumber = parsed.headerRowIndex + 2 + idx;
    const rawValues: Record<string, string> = {};
    parsed.headers.forEach((header, colIdx) => {
      rawValues[header] = (rowCells[colIdx] ?? '').toString();
    });

    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];

    // Nome e Cognome (con supporto opzionale esplicito a fullName)
    let firstName = getCell(rowCells, 'firstName').replace(/\s+/g, ' ').trim();
    let lastName = getCell(rowCells, 'lastName').replace(/\s+/g, ' ').trim();
    const fullNameRaw = getCell(rowCells, 'fullName').replace(/\s+/g, ' ').trim();

    if ((!firstName || !lastName) && fullNameRaw) {
      const split = splitFullNameExplicitly(fullNameRaw);
      if (!firstName) firstName = split.firstName;
      if (!lastName) lastName = split.lastName;
      if (split.isAmbiguous && split.firstName && split.lastName) {
        warnings.push({
          code: 'fullname_multiword_split',
          field: 'fullName',
          message: `Nome completo diviso in "${firstName}" / "${lastName}". Verifica che il cognome composto sia corretto.`,
        });
      }
    }

    if (!firstName) {
      errors.push({
        code: 'missing_first_name',
        field: 'firstName',
        message: 'Nome del cliente mancante.',
      });
    }
    if (!lastName) {
      errors.push({
        code: 'missing_last_name',
        field: 'lastName',
        message: 'Cognome del cliente mancante.',
      });
    }

    // Telefono (facoltativo, non elimina dati malformati)
    const phoneResult = cleanAndInspectPhone(getCell(rowCells, 'phone'));
    if (phoneResult.warning) {
      warnings.push(phoneResult.warning);
    }

    // Frequenza abituale (default 30 gg con avviso)
    const freqResult = parseFrequencyDays(getCell(rowCells, 'usualFrequencyDays'));
    if (freqResult.error) errors.push(freqResult.error);
    if (freqResult.warning) warnings.push(freqResult.warning);

    // Data visita (priorità a Data appuntamento, fallback su Data ultima visita)
    const rawApptDate = getCell(rowCells, 'appointmentDate').trim();
    const rawLastDate = getCell(rowCells, 'lastAppointmentDate').trim();
    const chosenDateRaw = rawApptDate || rawLastDate;
    const chosenDateField: ImportFieldKey = rawApptDate ? 'appointmentDate' : 'lastAppointmentDate';
    let appointmentDate = '';

    if (!chosenDateRaw) {
      errors.push({
        code: 'missing_appointment_date',
        field: 'appointmentDate',
        message:
          'Data visita mancante: ClientRecall richiede almeno una data di visita per ogni cliente.',
      });
    } else {
      const parsedDate = parseFlexibleDate(chosenDateRaw);
      if (parsedDate.errorMessage || !parsedDate.isoDate) {
        errors.push({
          code: 'invalid_appointment_date',
          field: chosenDateField,
          message: parsedDate.errorMessage || 'Data visita non valida.',
        });
      } else if (parsedDate.isoDate < MIN_APPOINTMENT_DATE) {
        errors.push({
          code: 'appointment_date_too_old',
          field: chosenDateField,
          message: `La data (${parsedDate.isoDate}) non può precedere il 01/01/1900.`,
        });
      } else if (parsedDate.isoDate > todayRome) {
        errors.push({
          code: 'appointment_date_future',
          field: chosenDateField,
          message: `La data (${parsedDate.isoDate}) è futura rispetto a oggi (${todayRome}, Europe/Rome).`,
        });
      } else {
        appointmentDate = parsedDate.isoDate;
      }
    }

    // Servizio (priorità a Servizio effettuato, fallback su Servizio cliente)
    const rawApptService = getCell(rowCells, 'appointmentService');
    const rawClientService = getCell(rowCells, 'clientService');
    const chosenServiceRaw = rawApptService.trim() ? rawApptService : rawClientService;
    const chosenServiceField: ImportFieldKey = rawApptService.trim()
      ? 'appointmentService'
      : 'clientService';

    let service = chosenServiceRaw.trim();
    if (!service) {
      errors.push({
        code: 'missing_service',
        field: chosenServiceField,
        message: 'Servizio mancante (richiesto sia per la creazione del cliente sia per la visita).',
      });
    } else {
      if (/[\r\n]/.test(chosenServiceRaw)) {
        // Segnala errore coerente con i vincoli del DB (servizio su una sola riga)
        errors.push({
          code: 'service_multiline',
          field: chosenServiceField,
          message: 'Il servizio deve essere indicato su una sola riga.',
        });
      }
      if (service.length > MAX_SERVICE_LENGTH) {
        errors.push({
          code: 'service_too_long',
          field: chosenServiceField,
          message: `Il servizio supera i ${MAX_SERVICE_LENGTH} caratteri (${service.length}).`,
        });
      }
      service = service.replace(/\s+/g, ' ');
    }

    // Note (facoltative, max 2000 caratteri)
    const rawNotes = getCell(rowCells, 'notes');
    const cleanedNotes = rawNotes.trim() || null;
    if (cleanedNotes && cleanedNotes.length > MAX_NOTES_LENGTH) {
      errors.push({
        code: 'notes_too_long',
        field: 'notes',
        message: `Le note superano i ${MAX_NOTES_LENGTH} caratteri (${cleanedNotes.length}).`,
      });
    }

    const excludedByUser = Boolean(excludedRowNumbers?.has(rowNumber));

    if (excludedByUser) {
      excludedCount += 1;
    } else if (errors.length > 0) {
      errorCount += 1;
    } else if (warnings.length > 0) {
      warningCount += 1;
      readyCount += 1;
    } else {
      readyCount += 1;
    }

    if (!excludedByUser && errors.length === 0 && freqResult.usedDefault) {
      defaultFrequencyCount += 1;
    }

    normalizedRows.push({
      rowNumber,
      rawValues,
      firstName,
      lastName,
      phone: phoneResult.phone,
      normalizedFullName: normalizeFullName(firstName, lastName),
      normalizedPhone: phoneResult.normalizedPhone,
      usualFrequencyDays: freqResult.days,
      usedDefaultFrequency: freqResult.usedDefault,
      appointmentDate,
      service,
      normalizedService: normalizeTextToken(service),
      notes: cleanedNotes,
      normalizedNotes: normalizeNotesForComparison(cleanedNotes),
      errors,
      warnings,
      excludedByUser,
    });
  });

  return {
    rows: normalizedRows,
    readyCount,
    warningCount,
    errorCount,
    excludedCount,
    defaultFrequencyCount,
  };
}
