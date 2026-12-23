import React from 'react';
import { AlertCircle, AlertTriangle, RotateCcw } from 'lucide-react';
import {
  ImportColumnMapping,
  ImportFieldKey,
  ParsedImportFile,
} from '../../../types/import';
import {
  getMappingCoverageSummary,
  IMPORT_FIELD_DEFINITIONS,
} from '../../../services/importMappingEngine';

interface ImportStepMappingProps {
  parsedFile: ParsedImportFile;
  mapping: ImportColumnMapping;
  onChangeColumnMapping: (columnIndex: number, field: ImportFieldKey | 'ignore') => void;
  onAutoDetect: () => void;
}

export const ImportStepMapping: React.FC<ImportStepMappingProps> = ({
  parsedFile,
  mapping,
  onChangeColumnMapping,
  onAutoDetect,
}) => {
  const coverage = getMappingCoverageSummary(mapping);
  const hasNameCoverage = (coverage.hasFirstName && coverage.hasLastName) || coverage.hasFullName;

  const missingRequired: string[] = [];
  if (!hasNameCoverage) {
    missingRequired.push('Nome e Cognome (oppure Nome completo)');
  }
  if (!coverage.hasAnyDate) {
    missingRequired.push('Data appuntamento o Data ultima visita');
  }
  if (!coverage.hasAnyService) {
    missingRequired.push('Servizio o Servizio effettuato');
  }

  const clientFields = IMPORT_FIELD_DEFINITIONS.filter((f) => f.group === 'client');
  const appointmentFields = IMPORT_FIELD_DEFINITIONS.filter((f) => f.group === 'appointment');

  // Calcola se uno stesso campo è assegnato due volte
  const usageCount = new Map<ImportFieldKey, number>();
  for (const field of Object.values(mapping)) {
    if (field !== 'ignore') {
      usageCount.set(field, (usageCount.get(field) ?? 0) + 1);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Associa le colonne del file ai campi di ClientRecall
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            L’associazione automatica è già compilata dove riconosciuta. Puoi modificare qualsiasi
            campo o lasciare su “Ignora” le colonne non necessarie.
          </p>
        </div>

        <button
          type="button"
          onClick={onAutoDetect}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Rileva automaticamente</span>
        </button>
      </div>

      {missingRequired.length > 0 && (
        <div
          role="alert"
          className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Per procedere alla validazione associa almeno:{' '}
            <strong>{missingRequired.join(', ')}</strong>.
          </p>
        </div>
      )}

      {!coverage.hasFrequency && missingRequired.length === 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Nessuna colonna mappata per la <strong>Frequenza abituale</strong>: verrà applicato il
            valore predefinito di <strong>30 giorni</strong> con avviso visibile nell’anteprima.
          </p>
        </div>
      )}

      <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200 bg-white">
        {parsedFile.headers.map((header, colIdx) => {
          const selectedField = mapping[colIdx] ?? 'ignore';
          const isDuplicated =
            selectedField !== 'ignore' && (usageCount.get(selectedField) ?? 0) > 1;
          const samples = parsedFile.rows
            .slice(0, 3)
            .map((r) => (r[colIdx] ?? '').trim())
            .filter(Boolean);

          return (
            <div
              key={`${header}-${colIdx}`}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    #{colIdx + 1}
                  </span>
                  <span className="text-sm font-medium text-slate-900 truncate">{header}</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {samples.length > 0 ? `Esempi: ${samples.join(' · ')}` : 'Nessun valore nelle prime righe'}
                </p>
                {isDuplicated && (
                  <p className="text-xs text-rose-700 mt-1">
                    Attenzione: lo stesso campo è assegnato a più colonne.
                  </p>
                )}
              </div>

              <div className="sm:w-72 shrink-0">
                <label htmlFor={`map-col-${colIdx}`} className="sr-only">
                  Campo per la colonna {header}
                </label>
                <select
                  id={`map-col-${colIdx}`}
                  value={selectedField}
                  onChange={(e) =>
                    onChangeColumnMapping(colIdx, e.target.value as ImportFieldKey | 'ignore')
                  }
                  className={`w-full px-3 py-2 text-xs sm:text-sm bg-white border rounded-lg focus:border-teal-700 focus:outline-none ${
                    selectedField !== 'ignore'
                      ? 'border-teal-300 text-slate-900 font-medium'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <option value="ignore">— Ignora questa colonna —</option>
                  <optgroup label="Campi cliente">
                    {clientFields.map((def) => (
                      <option key={def.key} value={def.key}>
                        {def.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Campi appuntamento">
                    {appointmentFields.map((def) => (
                      <option key={def.key} value={def.key}>
                        {def.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-slate-500 leading-relaxed">
        Se il file usa sia “Data appuntamento” sia “Data ultima visita”, viene data priorità alla
        data appuntamento. Allo stesso modo, “Servizio effettuato” ha priorità su “Servizio”.
      </p>
    </div>
  );
};
