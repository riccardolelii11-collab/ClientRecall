import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { ImportValidationResult } from '../../../types/import';
import { formatDateIT } from '../../../services/recallEngine';

type PreviewFilter = 'all' | 'ready' | 'warnings' | 'errors' | 'excluded';

const PAGE_SIZE = 50;

interface ImportStepPreviewProps {
  validation: ImportValidationResult;
  onToggleExcludeRow: (rowNumber: number) => void;
  onExcludeAllErrorRows: () => void;
}

export const ImportStepPreview: React.FC<ImportStepPreviewProps> = ({
  validation,
  onToggleExcludeRow,
  onExcludeAllErrorRows,
}) => {
  const [filter, setFilter] = useState<PreviewFilter>('all');
  const [page, setPage] = useState(1);

  const filteredRows = useMemo(() => {
    return validation.rows.filter((row) => {
      if (filter === 'all') return true;
      if (filter === 'excluded') return row.excludedByUser;
      if (filter === 'errors') return !row.excludedByUser && row.errors.length > 0;
      if (filter === 'warnings') {
        return !row.excludedByUser && row.errors.length === 0 && row.warnings.length > 0;
      }
      return !row.excludedByUser && row.errors.length === 0;
    });
  }, [validation.rows, filter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleFilterChange = (next: PreviewFilter) => {
    setFilter(next);
    setPage(1);
  };

  const tabs: { id: PreviewFilter; label: string; count: number }[] = [
    { id: 'all', label: 'Tutte', count: validation.rows.length },
    { id: 'ready', label: 'Pronte', count: validation.readyCount },
    { id: 'warnings', label: 'Con avvisi', count: validation.warningCount },
    { id: 'errors', label: 'Con errori', count: validation.errorCount },
    { id: 'excluded', label: 'Escluse', count: validation.excludedCount },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Anteprima e validazione delle righe
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Gli <strong>errori bloccanti</strong> impediscono il salvataggio della riga; gli{' '}
            <strong>avvisi</strong> permettono comunque l’importazione. Puoi escludere singole righe
            togliendo la spunta.
          </p>
        </div>

        {validation.errorCount > 0 && (
          <button
            type="button"
            onClick={onExcludeAllErrorRows}
            className="px-3 py-1.5 text-xs font-medium text-rose-800 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Escludi righe con errori ({validation.errorCount})
          </button>
        )}
      </div>

      {/* Filtri interattivi */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleFilterChange(tab.id)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>{tab.label}</span>
            <span className="ml-1.5 font-mono tabular-nums text-slate-400">{tab.count}</span>
          </button>
        ))}
      </div>

      {validation.defaultFrequencyCount > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Su <strong className="font-mono tabular-nums">{validation.defaultFrequencyCount}</strong>{' '}
            {validation.defaultFrequencyCount === 1 ? 'riga' : 'righe'} non è indicata la frequenza
            abituale: verrà usato il valore predefinito di <strong>30 giorni</strong>.
          </p>
        </div>
      )}

      {/* Tabella desktop */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        {pageRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Nessuna riga corrisponde al filtro selezionato.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 w-10">Incl.</th>
                    <th className="py-2.5 px-2 w-12">Riga</th>
                    <th className="py-2.5 px-3">Cliente</th>
                    <th className="py-2.5 px-3">Telefono</th>
                    <th className="py-2.5 px-3">Data visita</th>
                    <th className="py-2.5 px-3">Servizio</th>
                    <th className="py-2.5 px-3 text-right">Freq.</th>
                    <th className="py-2.5 px-3">Esito verifica</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pageRows.map((row) => {
                    const hasErrors = row.errors.length > 0;
                    const hasWarnings = row.warnings.length > 0;
                    return (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.excludedByUser
                            ? 'bg-slate-50 text-slate-400'
                            : hasErrors
                            ? 'bg-rose-50/40'
                            : 'hover:bg-slate-50/70'
                        }
                      >
                        <td className="py-2.5 px-3 align-top">
                          <input
                            type="checkbox"
                            checked={!row.excludedByUser}
                            onChange={() => onToggleExcludeRow(row.rowNumber)}
                            aria-label={`Includi riga ${row.rowNumber}`}
                            className="w-4 h-4 rounded border-slate-300 text-teal-700 accent-teal-700 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-2 align-top font-mono tabular-nums text-slate-400">
                          {row.rowNumber}
                        </td>
                        <td className="py-2.5 px-3 align-top font-medium text-slate-900 whitespace-nowrap">
                          {row.firstName || row.lastName
                            ? `${row.firstName} ${row.lastName}`.trim()
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono tabular-nums whitespace-nowrap text-slate-600">
                          {row.phone || '—'}
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono tabular-nums whitespace-nowrap text-slate-700">
                          {row.appointmentDate ? formatDateIT(row.appointmentDate) : '—'}
                        </td>
                        <td className="py-2.5 px-3 align-top text-slate-700 max-w-[180px] truncate" title={row.service}>
                          {row.service || '—'}
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono tabular-nums text-right whitespace-nowrap text-slate-600">
                          {row.usualFrequencyDays} gg
                        </td>
                        <td className="py-2.5 px-3 align-top min-w-[210px] space-y-1">
                          {row.excludedByUser ? (
                            <span className="text-slate-500">Esclusa dall’utente</span>
                          ) : hasErrors ? (
                            row.errors.map((err, i) => (
                              <div key={i} className="flex items-start gap-1.5 text-rose-700">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span className="leading-snug">{err.message}</span>
                              </div>
                            ))
                          ) : hasWarnings ? (
                            row.warnings.map((warn, i) => (
                              <div key={i} className="flex items-start gap-1.5 text-amber-800">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span className="leading-snug">{warn.message}</span>
                              </div>
                            ))
                          ) : (
                            <div className="flex items-center gap-1.5 text-teal-800">
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span>Pronta</span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Card mobile */}
            <div className="md:hidden divide-y divide-slate-200">
              {pageRows.map((row) => {
                const hasErrors = row.errors.length > 0;
                const hasWarnings = row.warnings.length > 0;
                return (
                  <div
                    key={row.rowNumber}
                    className={`p-3.5 space-y-2 text-xs ${
                      row.excludedByUser ? 'bg-slate-50 opacity-70' : hasErrors ? 'bg-rose-50/40' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={!row.excludedByUser}
                          onChange={() => onToggleExcludeRow(row.rowNumber)}
                          className="w-4 h-4 mt-0.5 rounded border-slate-300 accent-teal-700 shrink-0"
                        />
                        <span className="min-w-0">
                          <span className="font-semibold text-slate-900 block truncate">
                            {row.firstName || row.lastName
                              ? `${row.firstName} ${row.lastName}`.trim()
                              : 'Nominativo mancante'}
                          </span>
                          <span className="text-slate-500 font-mono tabular-nums">
                            Riga {row.rowNumber} · {row.appointmentDate ? formatDateIT(row.appointmentDate) : 'Data mancante'} · {row.usualFrequencyDays} gg
                          </span>
                        </span>
                      </label>
                    </div>

                    <div className="pl-6 text-slate-700">
                      {row.service || 'Servizio mancante'}
                      {row.phone ? ` · ${row.phone}` : ''}
                    </div>

                    {!row.excludedByUser && hasErrors && (
                      <div className="pl-6 space-y-1 text-rose-700">
                        {row.errors.map((err, i) => (
                          <div key={i} className="flex items-start gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{err.message}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {!row.excludedByUser && !hasErrors && hasWarnings && (
                      <div className="pl-6 space-y-1 text-amber-800">
                        {row.warnings.map((warn, i) => (
                          <div key={i} className="flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{warn.message}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Paginazione */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
          <span className="font-mono tabular-nums">
            Pagina {safePage} di {totalPages} ({filteredRows.length} righe)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Precedente</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg cursor-pointer"
            >
              <span>Successiva</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
