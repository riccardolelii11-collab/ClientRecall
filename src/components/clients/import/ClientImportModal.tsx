import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { X, ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { Appointment, Client } from '../../../types';
import {
  AppointmentDuplicateAction,
  ClientDuplicateAction,
  ImportColumnMapping,
  ImportExecutionSummary,
  ImportFieldKey,
  ImportProgress,
  ParsedImportFile,
  PlannedClientGroup,
} from '../../../types/import';
import { parseImportFile, reparseParsedImportFile } from '../../../services/importFileParser';
import {
  autoDetectColumnMapping,
  getMappingCoverageSummary,
} from '../../../services/importMappingEngine';
import { validateMappedImportRows } from '../../../services/importValidator';
import {
  analyzeDuplicates,
  recalculateGroupVisitMatches,
} from '../../../services/importDuplicateMatcher';
import { executeClientImport } from '../../../services/importExecutor';
import { ImportStepUpload } from './ImportStepUpload';
import { ImportStepMapping } from './ImportStepMapping';
import { ImportStepPreview } from './ImportStepPreview';
import { ImportStepDuplicates } from './ImportStepDuplicates';
import { ImportStepExecute } from './ImportStepExecute';
import { ImportStepSummary } from './ImportStepSummary';

type ImportWizardStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const STEP_LABELS: { step: ImportWizardStep; label: string }[] = [
  { step: 1, label: 'File' },
  { step: 2, label: 'Analisi' },
  { step: 3, label: 'Colonne' },
  { step: 4, label: 'Anteprima' },
  { step: 5, label: 'Duplicati' },
  { step: 6, label: 'Conferma' },
  { step: 7, label: 'Riepilogo' },
];

interface ClientImportModalProps {
  isOpen: boolean;
  userId: string | null;
  clients: Client[];
  appointments: Appointment[];
  isActiveUserStillValid: (expectedUserId: string) => boolean;
  onRefreshArchiveSnapshot: () => Promise<{ clients: Client[]; appointments: Appointment[] }>;
  onImportFinished: (summary: ImportExecutionSummary) => Promise<void>;
  onClose: () => void;
}

export const ClientImportModal: React.FC<ClientImportModalProps> = ({
  isOpen,
  userId,
  clients,
  appointments,
  isActiveUserStillValid,
  onRefreshArchiveSnapshot,
  onImportFinished,
  onClose,
}) => {
  const [step, setStep] = useState<ImportWizardStep>(1);
  const [parsedFile, setParsedFile] = useState<ParsedImportFile | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [mapping, setMapping] = useState<ImportColumnMapping>({});
  const [excludedRowNumbers, setExcludedRowNumbers] = useState<Set<number>>(new Set());

  const [snapshotClients, setSnapshotClients] = useState<Client[]>(clients);
  const [snapshotAppointments, setSnapshotAppointments] = useState<Appointment[]>(appointments);
  const [isRefreshingDb, setIsRefreshingDb] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [clientGroups, setClientGroups] = useState<PlannedClientGroup[]>([]);

  const [isExecuting, setIsExecuting] = useState(false);
  const [stopRequested, setStopRequested] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [summary, setSummary] = useState<ImportExecutionSummary | null>(null);

  const stopRequestedRef = useRef(false);
  const activeUserIdRef = useRef<string | null>(userId);
  activeUserIdRef.current = userId;

  const resetAll = useCallback(() => {
    setStep(1);
    setParsedFile(null);
    setIsParsing(false);
    setParseError(null);
    setMapping({});
    setExcludedRowNumbers(new Set());
    setSnapshotClients(clients);
    setSnapshotAppointments(appointments);
    setIsRefreshingDb(false);
    setRefreshError(null);
    setClientGroups([]);
    setIsExecuting(false);
    setStopRequested(false);
    setProgress(null);
    setSummary(null);
    stopRequestedRef.current = false;
  }, [clients, appointments]);

  // Reset pulito quando si apre o chiude la modale
  useEffect(() => {
    if (isOpen) {
      resetAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Chiusura immediata se cambia utente autenticato mentre la modale è aperta (e non si sta finalizzando il riepilogo)
  const previousUserIdRef = useRef<string | null>(userId);
  useEffect(() => {
    if (isOpen && previousUserIdRef.current !== userId) {
      stopRequestedRef.current = true;
      if (!isExecuting) {
        onClose();
      }
    }
    previousUserIdRef.current = userId;
  }, [isOpen, userId, isExecuting, onClose]);

  const validation = useMemo(() => {
    if (!parsedFile || step < 4) return null;
    return validateMappedImportRows(parsedFile, mapping, excludedRowNumbers);
  }, [parsedFile, mapping, excludedRowNumbers, step]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (isExecuting) return;
    onClose();
  };

  const handleFileSelected = async (file: File) => {
    setParseError(null);
    setIsParsing(true);
    try {
      const parsed = await parseImportFile(file);
      const detected = autoDetectColumnMapping(parsed.headers);
      setParsedFile(parsed);
      setMapping(detected);
      setExcludedRowNumbers(new Set());
      setClientGroups([]);
      setSummary(null);
      setStep(2);
    } catch (err: unknown) {
      setParseError(
        err instanceof Error && err.message
          ? err.message
          : 'Impossibile analizzare il file selezionato.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleSelectSheet = (sheetName: string) => {
    if (!parsedFile) return;
    const updated = reparseParsedImportFile(parsedFile, { sheetName });
    setParsedFile(updated);
    setMapping(autoDetectColumnMapping(updated.headers));
    setExcludedRowNumbers(new Set());
  };

  const handleSelectHeaderRow = (headerRowIndex: number) => {
    if (!parsedFile) return;
    const updated = reparseParsedImportFile(parsedFile, { headerRowIndex });
    setParsedFile(updated);
    setMapping(autoDetectColumnMapping(updated.headers));
    setExcludedRowNumbers(new Set());
  };

  const handleChangeColumnMapping = (
    columnIndex: number,
    field: ImportFieldKey | 'ignore'
  ) => {
    setMapping((prev) => ({ ...prev, [columnIndex]: field }));
  };

  const handleAutoDetect = () => {
    if (!parsedFile) return;
    setMapping(autoDetectColumnMapping(parsedFile.headers));
  };

  const handleToggleExcludeRow = (rowNumber: number) => {
    setExcludedRowNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) {
        next.delete(rowNumber);
      } else {
        next.add(rowNumber);
      }
      return next;
    });
  };

  const handleExcludeAllErrorRows = () => {
    if (!validation) return;
    setExcludedRowNumbers((prev) => {
      const next = new Set(prev);
      for (const row of validation.rows) {
        if (row.errors.length > 0) {
          next.add(row.rowNumber);
        }
      }
      return next;
    });
  };

  const runDuplicateAnalysis = async (
    freshClients?: Client[],
    freshAppointments?: Appointment[]
  ) => {
    if (!parsedFile) return;
    const currentValidation = validateMappedImportRows(
      parsedFile,
      mapping,
      excludedRowNumbers
    );
    const targetClients = freshClients ?? snapshotClients;
    const targetAppointments = freshAppointments ?? snapshotAppointments;
    const result = analyzeDuplicates(
      currentValidation.rows,
      targetClients,
      targetAppointments
    );
    setClientGroups(result.clientGroups);
  };

  const handleRefreshDbSnapshot = async () => {
    if (!userId || isRefreshingDb) return;
    const targetUserId = userId;
    setIsRefreshingDb(true);
    setRefreshError(null);
    try {
      const fresh = await onRefreshArchiveSnapshot();
      if (activeUserIdRef.current !== targetUserId) {
        return;
      }
      setSnapshotClients(fresh.clients);
      setSnapshotAppointments(fresh.appointments);
      await runDuplicateAnalysis(fresh.clients, fresh.appointments);
    } catch (err: unknown) {
      if (activeUserIdRef.current !== targetUserId) {
        return;
      }
      setRefreshError(
        err instanceof Error && err.message
          ? `Impossibile aggiornare l’archivio: ${err.message}. Verranno usati i dati attualmente in memoria.`
          : 'Impossibile aggiornare l’archivio esistente.'
      );
      await runDuplicateAnalysis(snapshotClients, snapshotAppointments);
    } finally {
      if (activeUserIdRef.current === targetUserId) {
        setIsRefreshingDb(false);
      }
    }
  };

  const handleChangeGroupAction = (groupId: string, action: ClientDuplicateAction) => {
    setClientGroups((prev) =>
      prev.map((group) => {
        if (group.groupId !== groupId) return group;
        return recalculateGroupVisitMatches({ ...group, action }, snapshotAppointments);
      })
    );
  };

  const handleChangeAppointmentAction = (
    groupId: string,
    rowNumber: number,
    action: AppointmentDuplicateAction
  ) => {
    setClientGroups((prev) =>
      prev.map((group) => {
        if (group.groupId !== groupId) return group;
        return {
          ...group,
          appointments: group.appointments.map((appt) =>
            appt.rowNumber === rowNumber ? { ...appt, action } : appt
          ),
        };
      })
    );
  };

  const handleStartImport = async () => {
    if (!userId || isExecuting || !parsedFile) return;

    const currentValidation = validateMappedImportRows(
      parsedFile,
      mapping,
      excludedRowNumbers
    );
    const rowsExcludedPreImport = currentValidation.rows.filter(
      (r) => r.excludedByUser || r.errors.length > 0
    ).length;

    stopRequestedRef.current = false;
    setStopRequested(false);
    setIsExecuting(true);
    setProgress({
      completedGroups: 0,
      totalGroups: clientGroups.length,
      completedWrites: 0,
      totalWrites: clientGroups.reduce(
        (sum, g) =>
          g.action === 'skip'
            ? sum
            : sum + g.appointments.filter((a) => a.action === 'import').length,
        0
      ),
      currentClientName: 'Avvio',
      currentActionLabel: 'Verifica sessione in corso...',
    });

    const targetUserId = userId;
    try {
      const execSummary = await executeClientImport({
        expectedUserId: targetUserId,
        clientGroups,
        rowsExcludedPreImport,
        isActiveUserStillValid,
        shouldStop: () => stopRequestedRef.current,
        onProgress: (nextProgress) => {
          if (activeUserIdRef.current === targetUserId) {
            setProgress(nextProgress);
          }
        },
      });

      setSummary(execSummary);
      setStep(7);

      // Ricarica stato globale solo se l'utente iniziale è ancora attivo
      if (isActiveUserStillValid(targetUserId) && !execSummary.interruptedByAuthChange) {
        await onImportFinished(execSummary);
      }
    } finally {
      setIsExecuting(false);
      setStopRequested(false);
    }
  };

  const handleRequestStop = () => {
    stopRequestedRef.current = true;
    setStopRequested(true);
  };

  // Validazione avanzamento pulsanti
  const mappingCoverage = getMappingCoverageSummary(mapping);
  const canProceedFromMapping =
    ((mappingCoverage.hasFirstName && mappingCoverage.hasLastName) ||
      mappingCoverage.hasFullName) &&
    mappingCoverage.hasAnyDate &&
    mappingCoverage.hasAnyService;

  const hasAnyImportableRowInPreview = Boolean(
    validation && validation.rows.some((r) => !r.excludedByUser && r.errors.length === 0)
  );

  const hasAnyWriteSelected = clientGroups.some(
    (g) => g.action !== 'skip' && g.appointments.some((a) => a.action === 'import')
  );

  const rowsExcludedPreImportCount = validation
    ? validation.rows.filter((r) => r.excludedByUser || r.errors.length > 0).length
    : 0;

  const handleNext = async () => {
    if (step === 2) {
      setStep(3);
      return;
    }
    if (step === 3 && canProceedFromMapping) {
      setStep(4);
      return;
    }
    if (step === 4 && hasAnyImportableRowInPreview) {
      setStep(5);
      await handleRefreshDbSnapshot();
      return;
    }
    if (step === 5) {
      setStep(6);
      return;
    }
    if (step === 6 && hasAnyWriteSelected) {
      await handleStartImport();
    }
  };

  const handleBack = () => {
    if (isExecuting || step <= 1 || step === 7) return;
    setStep((prev) => (prev - 1) as ImportWizardStep);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-import-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl shadow-xl overflow-hidden max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="client-import-title"
              className="text-base sm:text-lg font-semibold text-slate-900"
            >
              Importa clienti e appuntamenti
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Passaggio {step} di 7 · Procedura guidata locale da CSV o Excel
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isExecuting}
            className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-40 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
            aria-label="Chiudi importazione"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stepper lineare */}
        <div className="px-5 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 overflow-x-auto shrink-0">
          <ol className="flex items-center gap-2 sm:gap-3 min-w-max text-xs">
            {STEP_LABELS.map((item, idx) => {
              const isActive = step === item.step;
              const isDone = step > item.step;
              return (
                <li key={item.step} className="flex items-center gap-2">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                      isDone
                        ? 'bg-teal-700 text-white'
                        : isActive
                        ? 'bg-white border-2 border-teal-700 text-teal-800'
                        : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {isDone ? <Check className="w-3 h-3" /> : item.step}
                  </span>
                  <span
                    className={`whitespace-nowrap ${
                      isActive
                        ? 'font-semibold text-slate-900'
                        : isDone
                        ? 'text-slate-700'
                        : 'text-slate-400'
                    }`}
                  >
                    {item.label}
                  </span>
                  {idx < STEP_LABELS.length - 1 && (
                    <span className="w-4 h-px bg-slate-300 mx-0.5" aria-hidden="true" />
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Contenuto step */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1">
          {step === 1 && (
            <ImportStepUpload
              mode="upload"
              parsedFile={parsedFile}
              isParsing={isParsing}
              parseError={parseError}
              onFileSelected={handleFileSelected}
              onSelectSheet={handleSelectSheet}
              onSelectHeaderRow={handleSelectHeaderRow}
              onResetFile={resetAll}
            />
          )}

          {step === 2 && parsedFile && (
            <ImportStepUpload
              mode="analyze"
              parsedFile={parsedFile}
              isParsing={isParsing}
              parseError={parseError}
              onFileSelected={handleFileSelected}
              onSelectSheet={handleSelectSheet}
              onSelectHeaderRow={handleSelectHeaderRow}
              onResetFile={resetAll}
            />
          )}

          {step === 3 && parsedFile && (
            <ImportStepMapping
              parsedFile={parsedFile}
              mapping={mapping}
              onChangeColumnMapping={handleChangeColumnMapping}
              onAutoDetect={handleAutoDetect}
            />
          )}

          {step === 4 && validation && (
            <ImportStepPreview
              validation={validation}
              onToggleExcludeRow={handleToggleExcludeRow}
              onExcludeAllErrorRows={handleExcludeAllErrorRows}
            />
          )}

          {step === 5 && (
            <ImportStepDuplicates
              clientGroups={clientGroups}
              isRefreshingDb={isRefreshingDb}
              refreshError={refreshError}
              onRefreshDbSnapshot={handleRefreshDbSnapshot}
              onChangeGroupAction={handleChangeGroupAction}
              onChangeAppointmentAction={handleChangeAppointmentAction}
            />
          )}

          {step === 6 && (
            <ImportStepExecute
              clientGroups={clientGroups}
              rowsExcludedPreImport={rowsExcludedPreImportCount}
              defaultFrequencyCount={validation?.defaultFrequencyCount ?? 0}
              isExecuting={isExecuting}
              stopRequested={stopRequested}
              progress={progress}
              onStartImport={handleStartImport}
              onRequestStop={handleRequestStop}
            />
          )}

          {step === 7 && summary && <ImportStepSummary summary={summary} />}
        </div>

        {/* Footer navigazione */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
          <div>
            {step > 1 && step < 7 && (
              <button
                type="button"
                onClick={handleBack}
                disabled={isExecuting || isRefreshingDb}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Indietro</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 7 ? (
              <>
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isExecuting}
                  className="px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  Annulla
                </button>

                {step >= 2 && step <= 5 && (
                  <button
                    type="button"
                    onClick={handleNext}
                    disabled={
                      isRefreshingDb ||
                      (step === 3 && !canProceedFromMapping) ||
                      (step === 4 && !hasAnyImportableRowInPreview)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span>
                      {step === 4
                        ? 'Verifica duplicati'
                        : step === 5
                        ? 'Vai alla conferma'
                        : 'Continua'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                {step === 6 && !isExecuting && (
                  <button
                    type="button"
                    onClick={handleStartImport}
                    disabled={!hasAnyWriteSelected || !userId}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Check className="w-4 h-4" />
                    <span>Avvia importazione</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={resetAll}
                  className="px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Importa altro file
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Torna ai clienti
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
