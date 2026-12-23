import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  StopCircle,
} from 'lucide-react';
import { ImportExecutionSummary } from '../../../types/import';
import { buildResidualErrorsCsv, triggerCsvDownload } from '../../../services/importCsvUtils';
import { formatDateIT } from '../../../services/recallEngine';

interface ImportStepSummaryProps {
  summary: ImportExecutionSummary;
}

export const ImportStepSummary: React.FC<ImportStepSummaryProps> = ({ summary }) => {
  const failedRows = summary.rowOutcomes.filter((r) => r.status === 'failed');
  const toResumeRows = summary.rowOutcomes.filter((r) => r.status === 'to_resume');
  const hasResidualRows = failedRows.length > 0 || toResumeRows.length > 0;

  const handleDownloadResidual = () => {
    triggerCsvDownload(
      'clientrecall_righe_da_completare.csv',
      buildResidualErrorsCsv(summary.rowOutcomes)
    );
  };

  const bannerConfig =
    summary.status === 'completed'
      ? {
          container: 'bg-teal-50/70 border-teal-200 text-teal-900',
          icon: <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />,
          title: 'Importazione completata',
          description:
            'Tutte le operazioni previste sono state salvate correttamente. La lista clienti e il motore di ricontatto si aggiornano automaticamente.',
        }
      : summary.status === 'completed_with_errors'
      ? {
          container: 'bg-amber-50 border-amber-200 text-amber-900',
          icon: <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />,
          title: 'Importazione completata con errori parziali',
          description:
            'Una parte dei dati è stata salvata, ma alcune operazioni non sono riuscite. Verifica l’elenco qui sotto e scarica il report CSV per correggere e riprendere solo le righe mancanti.',
        }
      : summary.status === 'interrupted'
      ? {
          container: 'bg-amber-50 border-amber-200 text-amber-900',
          icon: <StopCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />,
          title: summary.interruptedByAuthChange
            ? 'Importazione interrotta per cambio sessione'
            : 'Importazione interrotta manualmente',
          description: summary.interruptedByAuthChange
            ? 'L’account autenticato è cambiato o la sessione è terminata: per sicurezza nessuna ulteriore scrittura è stata inviata. Le operazioni non eseguite risultano da riprendere.'
            : 'L’importazione è stata fermata in sicurezza. I dati già confermati restano salvati; le righe successive sono elencate come da riprendere.',
        }
      : {
          container: 'bg-rose-50 border-rose-200 text-rose-900',
          icon: <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />,
          title: 'Importazione non riuscita',
          description:
            'Non è stato possibile salvare le operazioni selezionate. Controlla il dettaglio degli errori qui sotto prima di riprovare.',
        };

  return (
    <div className="space-y-5">
      <div
        role="status"
        className={`p-4 border rounded-xl flex items-start gap-3 ${bannerConfig.container}`}
      >
        {bannerConfig.icon}
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">{bannerConfig.title}</h3>
          <p className="text-xs leading-relaxed">{bannerConfig.description}</p>
        </div>
      </div>

      {/* Contatori distinti */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3 bg-white border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Clienti creati</span>
          <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            {summary.clientsCreated}
          </span>
        </div>

        <div className="p-3 bg-white border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Clienti esistenti riutilizzati</span>
          <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            {summary.existingClientsReused}
          </span>
        </div>

        <div className="p-3 bg-white border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Appuntamenti salvati</span>
          <span className="text-lg font-semibold font-mono tabular-nums text-teal-800">
            {summary.appointmentsSavedTotal}
          </span>
          {summary.appointmentsSavedTotal > 0 && (
            <span className="text-[11px] text-slate-500 font-mono tabular-nums block mt-0.5">
              {summary.appointmentsSavedViaRpc} prima visita ·{' '}
              {summary.appointmentsSavedAdditional} aggiuntive
            </span>
          )}
        </div>

        <div className="p-3 bg-white border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Appuntamenti saltati</span>
          <span className="text-lg font-semibold font-mono tabular-nums text-slate-700">
            {summary.appointmentsSkipped}
          </span>
        </div>

        <div className="p-3 bg-white border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Righe escluse prima dell’avvio</span>
          <span className="text-lg font-semibold font-mono tabular-nums text-slate-700">
            {summary.rowsExcludedPreImport}
          </span>
        </div>

        <div
          className={`p-3 border rounded-lg ${
            summary.failedOperationsCount > 0
              ? 'bg-rose-50/60 border-rose-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <span
            className={
              summary.failedOperationsCount > 0 ? 'text-rose-800 block' : 'text-slate-500 block'
            }
          >
            Operazioni fallite
          </span>
          <span
            className={`text-lg font-semibold font-mono tabular-nums ${
              summary.failedOperationsCount > 0 ? 'text-rose-900' : 'text-slate-700'
            }`}
          >
            {summary.failedOperationsCount}
          </span>
        </div>

        {summary.toResumeOperationsCount > 0 && (
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg">
            <span className="text-amber-800 block">Operazioni da riprendere</span>
            <span className="text-lg font-semibold font-mono tabular-nums text-amber-900">
              {summary.toResumeOperationsCount}
            </span>
          </div>
        )}

        {summary.defaultFrequencyAppliedCount > 0 && (
          <div className="p-3 bg-white border border-slate-200 rounded-lg">
            <span className="text-slate-500 block">Con frequenza default (30 gg)</span>
            <span className="text-lg font-semibold font-mono tabular-nums text-slate-700">
              {summary.defaultFrequencyAppliedCount}
            </span>
          </div>
        )}
      </div>

      {/* Clienti creati con storico incompleto */}
      {summary.incompleteClients.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-amber-900">
            Clienti creati con storico visite incompleto ({summary.incompleteClients.length})
          </h4>
          <div className="border border-amber-200 rounded-xl bg-amber-50/40 divide-y divide-amber-200/70 max-h-48 overflow-y-auto">
            {summary.incompleteClients.map((item) => (
              <div key={item.clientId} className="px-4 py-2.5 text-xs space-y-0.5">
                <p className="font-semibold text-slate-900">{item.clientName}</p>
                <p className="text-amber-900">
                  {item.savedCount} {item.savedCount === 1 ? 'visita salvata' : 'visite salvate'}.{' '}
                  {item.failedDates.length > 0
                    ? `Fallite: ${item.failedDates.map(formatDateIT).join(', ')}. `
                    : ''}
                  {item.toResumeDates.length > 0
                    ? `Da riprendere: ${item.toResumeDates.map(formatDateIT).join(', ')}.`
                    : ''}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dettaglio operazioni fallite / da riprendere */}
      {hasResidualRows && (
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-800">
              Dettaglio righe non salvate ({failedRows.length + toResumeRows.length})
            </h4>

            <button
              type="button"
              onClick={handleDownloadResidual}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Scarica report CSV</span>
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white max-h-60 overflow-y-auto">
            {[...failedRows, ...toResumeRows].map((row, idx) => (
              <div
                key={`${row.rowNumber}-${row.status}-${idx}`}
                className="px-4 py-2.5 text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono tabular-nums text-slate-500">
                      Riga {row.rowNumber}
                    </span>
                    <span className="font-semibold text-slate-900">{row.clientName}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {row.appointmentDate ? formatDateIT(row.appointmentDate) : '—'}
                    </span>
                    <span className="text-slate-600">{row.service}</span>
                  </div>
                  <p className={row.status === 'failed' ? 'text-rose-700' : 'text-amber-800'}>
                    {row.status === 'failed' ? 'Fallita: ' : 'Da riprendere: '}
                    {row.message}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
