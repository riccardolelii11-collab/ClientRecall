import { ImportRowOutcome } from '../types/import';

const FORMULA_INJECTION_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralizza potenziali formule Excel/CSV (CWE-1236) e applica quoting RFC 4180.
 */
export function escapeCsvCell(rawValue: string | number | null | undefined): string {
  const str = rawValue === null || rawValue === undefined ? '' : String(rawValue);
  const neutralized = FORMULA_INJECTION_PREFIX_REGEX.test(str) ? `'${str}` : str;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Costruisce il contenuto CSV UTF-8 (con BOM per apertura corretta in Excel italiano, separatore ';').
 */
export function buildCsvDocument(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const lines = [
    headers.map(escapeCsvCell).join(';'),
    ...rows.map((row) => row.map(escapeCsvCell).join(';')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export function triggerCsvDownload(fileName: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Genera un file CSV di esempio dimostrativo con clienti singoli e cliente con più visite.
 */
export function buildSampleImportCsv(): string {
  const headers = [
    'Nome',
    'Cognome',
    'Telefono',
    'Servizio',
    'Frequenza giorni',
    'Data appuntamento',
    'Note',
  ];

  const sampleRows = [
    ['Giulia', 'Bianchi', '+39 340 1234567', 'Taglio e piega', '35', '15/09/2026', 'Prima visita esempio'],
    ['Giulia', 'Bianchi', '+39 340 1234567', 'Colore e piega', '35', '20/10/2026', 'Seconda visita esempio'],
    ['Giulia', 'Bianchi', '+39 340 1234567', 'Taglio e piega', '35', '24/11/2026', 'Terza visita esempio'],
    ['Marco', 'Verdi', '333 9876543', 'Taglio e barba', '28', '2026-11-10', ''],
    ['Elena', 'Rossi', '', 'Pulizia viso', '', '05/12/2026', 'Senza telefono e frequenza (userà default 30 gg)'],
  ];

  return buildCsvDocument(headers, sampleRows);
}

/**
 * Esporta le sole righe con stato 'failed' o 'to_resume' per consentire correzione e ripresa.
 */
export function buildResidualErrorsCsv(outcomes: readonly ImportRowOutcome[]): string {
  const residual = outcomes.filter(
    (item) => item.status === 'failed' || item.status === 'to_resume'
  );

  const headers = [
    'Riga file',
    'Stato',
    'Fase',
    'Cliente',
    'Data visita',
    'Servizio',
    'Dettaglio errore',
    'Note originali',
  ];

  const rows = residual.map((item) => [
    String(item.rowNumber),
    item.status === 'failed' ? 'fallita' : 'da_riprendere',
    item.stage === 'create_client'
      ? 'creazione_cliente'
      : item.stage === 'create_appointment'
      ? 'inserimento_visita'
      : item.stage === 'session_check'
      ? 'verifica_sessione'
      : '',
    item.clientName,
    item.appointmentDate,
    item.service,
    item.message,
    item.rawValues.notes ?? item.rawValues.note ?? '',
  ]);

  return buildCsvDocument(headers, rows);
}
