import React from 'react';
import { AlertTriangle, Loader2, ShieldCheck, StopCircle } from 'lucide-react';
import { ImportProgress, PlannedClientGroup } from '../../../types/import';

interface ImportStepExecuteProps {
  clientGroups: readonly PlannedClientGroup[];
  rowsExcludedPreImport: number;
  defaultFrequencyCount: number;
  isExecuting: boolean;
  stopRequested: boolean;
  progress: ImportProgress | null;
  onStartImport: () => void;
  onRequestStop: () => void;
}

export const ImportStepExecute: React.FC<ImportStepExecuteProps> = ({
  clientGroups,
  rowsExcludedPreImport,
  defaultFrequencyCount,
  isExecuting,
  stopRequested,
  progress,
  onStartImport,
  onRequestStop,
}) => {
  const newClientsCount = clientGroups.filter(
    (g) => g.action === 'create_new' && g.appointments.some((a) => a.action === 'import')
  ).length;
  const attachClientsCount = clientGroups.filter(
    (g) => g.action === 'attach_to_existing' && g.appointments.some((a) => a.action === 'import')
  ).length;
  const visitsToSaveCount = clientGroups.reduce(
    (sum, g) =>
      g.action === 'skip'
        ? sum
        : sum + g.appointments.filter((a) => a.action === 'import').length,
    0
  );
  const skippedVisitsCount = clientGroups.reduce(
    (sum, g) =>
      sum +
      g.appointments.filter((a) => g.action === 'skip' || a.action === 'skip').length,
    0
  );

  const percent =
    progress && progress.totalWrites > 0
      ? Math.min(100, Math.round((progress.completedWrites / progress.totalWrites) * 100))
      : 0;

  if (isExecuting) {
    return (
      <div className="py-8 space-y-6 max-w-lg mx-auto text-center">
        <div className="mx-auto w-12 h-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-semibold text-slate-900">
            {stopRequested ? 'Interruzione sicura in corso...' : 'Importazione in corso'}
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            {progress
              ? `${progress.currentClientName} — ${progress.currentActionLabel}`
              : 'Preparazione operazioni e verifica sessione...'}
          </p>
        </div>

        <div className="space-y-2 text-left">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600">
            <span>
              {progress?.completedWrites ?? 0} / {progress?.totalWrites ?? visitsToSaveCount}{' '}
              operazioni
            </span>
            <span>{percent}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
            <div
              className="h-full bg-teal-700 transition-transform duration-150 origin-left"
              style={{ transform: `scaleX(${percent / 100})` }}
            />
          </div>
        </div>

        <p className="text-xs text-slate-500">
          Non chiudere questa finestra finché l’operazione non termina o non viene interrotta in sicurezza.
        </p>

        <div className="pt-2">
          <button
            type="button"
            disabled={stopRequested}
            onClick={onRequestStop}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-rose-800 bg-white border border-rose-200 hover:bg-rose-50 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <StopCircle className="w-4 h-4" />
            <span>
              {stopRequested ? 'Attesa completamento riga corrente...' : 'Interrompi in sicurezza'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">
          Conferma e avvio dell’importazione
        </h3>
        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
          Nessun dato è stato ancora scritto in ClientRecall. Controlla il riepilogo qui sotto prima
          di confermare.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Nuovi clienti</span>
          <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
            {newClientsCount}
          </span>
        </div>
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Clienti esistenti</span>
          <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
            {attachClientsCount}
          </span>
        </div>
        <div className="p-3.5 bg-teal-50/60 border border-teal-200 rounded-lg">
          <span className="text-teal-800 block">Visite da salvare</span>
          <span className="text-xl font-semibold font-mono tabular-nums text-teal-900">
            {visitsToSaveCount}
          </span>
        </div>
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Saltate / escluse</span>
          <span className="text-xl font-semibold font-mono tabular-nums text-slate-700">
            {skippedVisitsCount + rowsExcludedPreImport}
          </span>
        </div>
      </div>

      {defaultFrequencyCount > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Su <strong className="font-mono tabular-nums">{defaultFrequencyCount}</strong>{' '}
            {defaultFrequencyCount === 1 ? 'riga' : 'righe'} verrà applicata la frequenza abituale
            predefinita di <strong>30 giorni</strong> (modificabile in seguito dalla scheda cliente).
          </p>
        </div>
      )}

      <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5 text-xs text-slate-600">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
          <div className="space-y-1.5 leading-relaxed">
            <p>
              Ogni nuovo cliente viene creato insieme alla sua <strong>visita più recente</strong>{' '}
              tramite la procedura sicura del database; eventuali visite storiche precedenti vengono
              aggiunte subito dopo nella sua cronologia con provenienza{' '}
              <span className="font-mono text-slate-800">manual</span> (senza alterare gli snapshot
              storici già esistenti).
            </p>
            <p>
              Prima di ogni singola scrittura viene verificata l’identità della tua sessione: in
              caso di logout o cambio account l’importazione si interrompe immediatamente.
            </p>
          </div>
        </div>
      </div>

      {visitsToSaveCount === 0 && (
        <div
          role="alert"
          className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900"
        >
          Non ci sono nuove visite selezionate da importare. Torna ai passaggi precedenti per
          includere almeno una riga oppure chiudi la finestra.
        </div>
      )}

      <div className="hidden">
        <button type="button" onClick={onStartImport}>
          Avvia
        </button>
      </div>
    </div>
  );
};
