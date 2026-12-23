export type ImportFieldKey =
  | 'firstName'
  | 'lastName'
  | 'fullName'
  | 'phone'
  | 'clientService'
  | 'usualFrequencyDays'
  | 'lastAppointmentDate'
  | 'appointmentDate'
  | 'appointmentService'
  | 'notes';

export type ImportColumnMapping = Record<number, ImportFieldKey | 'ignore'>;

export type ImportFileExtension = 'csv' | 'xls' | 'xlsx';

export interface ParsedSheetSummary {
  name: string;
  rowCount: number; // righe non vuote stimate
}

export interface ParsedImportFile {
  fileName: string;
  fileSizeBytes: number;
  extension: ImportFileExtension;
  csvDelimiter?: string;
  sheetNames: string[];
  selectedSheetName: string;
  headerRowIndex: number; // 0-based rispetto a rawRows
  headers: string[];
  rows: string[][]; // righe dati dopo headerRowIndex
  rawRowsBySheet: Record<string, (string | number | boolean | null | undefined)[][]>;
  totalDataRowsBeforeLimit: number;
  truncatedByRowLimit: boolean;
}

export interface ImportIssue {
  code: string;
  field: ImportFieldKey | 'row' | 'client' | 'appointment';
  message: string;
}

export interface NormalizedImportRow {
  rowNumber: number; // 1-based rispetto al foglio originale (riga visibile in Excel)
  rawValues: Record<string, string>;
  firstName: string;
  lastName: string;
  phone: string;
  normalizedFullName: string;
  normalizedPhone: string;
  usualFrequencyDays: number;
  usedDefaultFrequency: boolean;
  appointmentDate: string; // YYYY-MM-DD (vuoto se mancante/non valido)
  service: string;
  normalizedService: string;
  notes: string | null;
  normalizedNotes: string;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  excludedByUser: boolean;
}

export type ClientDuplicateConfidence = 'strong' | 'probable' | 'homonym_diff_phone' | 'none';

export type ClientDuplicateAction =
  | 'create_new'
  | 'attach_to_existing'
  | 'skip';

export type AppointmentDuplicateStatus =
  | 'new'
  | 'exact_match' // (clientId, date, normalizedService, normalizedNotes)
  | 'possible_match' // (clientId, date, normalizedService) con note diverse
  | 'intra_file_duplicate';

export type AppointmentDuplicateAction = 'import' | 'skip';

export interface PlannedAppointment {
  rowNumber: number;
  rawValues: Record<string, string>;
  appointmentDate: string; // YYYY-MM-DD
  service: string;
  normalizedService: string;
  notes: string | null;
  normalizedNotes: string;
  duplicateStatus: AppointmentDuplicateStatus;
  matchedAppointmentId?: string;
  matchedAppointmentSummary?: {
    appointmentDate: string;
    service: string;
    notes: string | null;
  };
  action: AppointmentDuplicateAction;
  warnings: ImportIssue[];
}

export interface PlannedClientGroup {
  groupId: string;
  firstName: string;
  lastName: string;
  phone: string;
  usualFrequencyDays: number;
  usedDefaultFrequency: boolean;
  normalizedFullName: string;
  normalizedPhone: string;
  sourceRowNumbers: number[];
  intraFileClientDuplicates: boolean;
  matchConfidence: ClientDuplicateConfidence;
  matchedClientId?: string;
  matchedClientSummary?: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    service: string;
    lastAppointmentDate: string;
    usualFrequencyDays: number;
  };
  matchReason?: string;
  action: ClientDuplicateAction;
  appointments: PlannedAppointment[];
}

export interface DuplicateAnalysisResult {
  clientGroups: PlannedClientGroup[];
  strongMatchesCount: number;
  probableMatchesCount: number;
  homonymMatchesCount: number;
  exactVisitMatchesCount: number;
  possibleVisitMatchesCount: number;
  intraFileVisitDuplicatesCount: number;
}

export type ImportOverallStatus =
  | 'completed'
  | 'completed_with_errors'
  | 'interrupted'
  | 'failed';

export type ImportFailureStage =
  | 'create_client'
  | 'create_appointment'
  | 'session_check';

export interface ImportRowOutcome {
  rowNumber: number;
  clientName: string;
  appointmentDate: string;
  service: string;
  status: 'saved' | 'skipped' | 'failed' | 'to_resume';
  stage?: ImportFailureStage;
  message: string;
  rawValues: Record<string, string>;
}

export interface IncompleteClientRecord {
  clientId: string;
  clientName: string;
  savedCount: number;
  failedDates: string[];
  toResumeDates: string[];
  message: string;
}

export interface ImportProgress {
  completedGroups: number;
  totalGroups: number;
  completedWrites: number;
  totalWrites: number;
  currentClientName: string;
  currentActionLabel: string;
}

export interface ImportExecutionSummary {
  status: ImportOverallStatus;
  interruptedByAuthChange: boolean;
  interruptedByUser: boolean;
  clientsCreated: number;
  existingClientsReused: number;
  appointmentsSavedTotal: number;
  appointmentsSavedViaRpc: number;
  appointmentsSavedAdditional: number;
  appointmentsSkipped: number;
  rowsExcludedPreImport: number;
  failedOperationsCount: number;
  toResumeOperationsCount: number;
  defaultFrequencyAppliedCount: number;
  incompleteClients: IncompleteClientRecord[];
  rowOutcomes: ImportRowOutcome[];
}

export interface ImportValidationResult {
  rows: NormalizedImportRow[];
  readyCount: number;
  warningCount: number;
  errorCount: number;
  excludedCount: number;
  defaultFrequencyCount: number;
}
