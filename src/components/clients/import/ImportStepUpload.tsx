import React, { useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { ParsedImportFile, ParsedSheetSummary } from '../../../types/import';
import {
  formatFileSize,
  getSheetSummaries,
  MAX_IMPORT_DATA_ROWS,
  MAX_IMPORT_FILE_SIZE_BYTES,
} from '../../../services/importFileParser';
import { buildSampleImportCsv, triggerCsvDownload } from '../../../services/importCsvUtils';

interface ImportStepUploadProps {
  mode: 'upload' | 'analyze';
  parsedFile: ParsedImportFile | null;
  isParsing: boolean;
  parseError: string | null;
  onFileSelected: (file: File) => void;
  onSelectSheet: (sheetName: string) => void;
  onSelectHeaderRow: (headerRowIndex: number) => void;
  onResetFile: () => void;
}

export const ImportStepUpload: React.FC<ImportStepUploadProps> = ({
  mode,
  parsedFile,
  isParsing,
  parseError,
  onFileSelected,
  onSelectSheet,
  onSelectHeaderRow,
  onResetFile,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isParsing) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isParsing) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      onFileSelected(dropped);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      onFileSelected(selected);
    }
    // Consente di riselezionare lo stesso file dopo un errore o modifica
    e.target.value = '';
  };

  const handleDownloadSample = () => {
    triggerCsvDownload('esempio_importazione_clientrecall.csv', buildSampleImportCsv());
  };

  if (mode === 'analyze' && parsedFile) {
    const sheetSummaries: ParsedSheetSummary[] = getSheetSummaries(parsedFile);
    const activeRawRows = parsedFile.rawRowsBySheet[parsedFile.selectedSheetName] ?? [];
    const headerCandidates = activeRawRows
      .slice(0, Math.min(10, activeRawRows.length))
      .map((row, idx) => {
        const preview = row
          .map((c) => (c === null || c === undefined ? '' : String(c).trim()))
          .filter(Boolean)
          .slice(0, 4)
          .join(' · ');
        return { idx, preview };
      })
      .filter((item) => item.preview.length > 0);

    const previewRows = parsedFile.rows.slice(0, 5);
    const previewCols = parsedFile.headers.slice(0, 8);

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="flex items-start gap-3 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {parsedFile.fileName}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                {parsedFile.extension.toUpperCase()} · {formatFileSize(parsedFile.fileSizeBytes)} ·{' '}
                {parsedFile.totalDataRowsBeforeLimit} righe dati · {parsedFile.headers.length} colonne
                {parsedFile.csvDelimiter
                  ? ` · Separatore ${
                      parsedFile.csvDelimiter === ';'
                        ? 'punto e virgola (;)'
                        : parsedFile.csvDelimiter === ','
                        ? 'virgola (,)'
                        : 'tabulazione'
                    }`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetFile}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cambia file
          </button>
        </div>

        {parsedFile.truncatedByRowLimit && (
          <div
            role="alert"
            className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900"
          >
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Il file contiene <strong>{parsedFile.totalDataRowsBeforeLimit}</strong> righe dati:
              per garantire stabilità nel browser verranno analizzate solo le prime{' '}
              <strong>{MAX_IMPORT_DATA_ROWS}</strong> righe. Puoi suddividere il file in più parti
              per importare il resto.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {sheetSummaries.length > 1 && (
            <div>
              <label
                htmlFor="import-sheet-select"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Foglio Excel da importare
              </label>
              <select
                id="import-sheet-select"
                value={parsedFile.selectedSheetName}
                onChange={(e) => onSelectSheet(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                {sheetSummaries.map((sheet) => (
                  <option key={sheet.name} value={sheet.name}>
                    {sheet.name} ({sheet.rowCount} righe)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={sheetSummaries.length > 1 ? '' : 'sm:col-span-2'}>
            <label
              htmlFor="import-header-row-select"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Riga contenente le intestazioni di colonna
            </label>
            <select
              id="import-header-row-select"
              value={parsedFile.headerRowIndex}
              onChange={(e) => onSelectHeaderRow(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              {headerCandidates.map((candidate) => (
                <option key={candidate.idx} value={candidate.idx}>
                  Riga {candidate.idx + 1}: {candidate.preview.slice(0, 80)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-700">
              Anteprima rapida del foglio (prime {previewRows.length} righe)
            </h3>
            {parsedFile.headers.length > previewCols.length && (
              <span className="text-xs text-slate-500">
                Mostrate {previewCols.length} di {parsedFile.headers.length} colonne
              </span>
            )}
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3 font-medium whitespace-nowrap w-12">Riga</th>
                    {previewCols.map((header, colIdx) => (
                      <th
                        key={`${header}-${colIdx}`}
                        className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap max-w-[180px] truncate"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {previewRows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-400">
                        {parsedFile.headerRowIndex + 2 + rIdx}
                      </td>
                      {previewCols.map((_, colIdx) => (
                        <td
                          key={colIdx}
                          className="py-2 px-3 text-slate-700 max-w-[180px] truncate"
                          title={row[colIdx] || ''}
                        >
                          {row[colIdx] || <span className="text-slate-300">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-teal-800">
          <Check className="w-4 h-4 shrink-0" />
          <span>File letto correttamente in locale. Nel prossimo passaggio potrai verificare l’associazione delle colonne.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {parseError && (
        <div
          role="alert"
          className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{parseError}</span>
        </div>
      )}

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-xl px-6 py-10 sm:py-12 text-center transition-colors ${
          isDragging
            ? 'border-teal-700 bg-teal-50/50'
            : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.xls,.xlsx"
          onChange={handleInputChange}
          className="sr-only"
          aria-label="Seleziona file CSV o Excel"
        />

        <div className="mx-auto w-11 h-11 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-teal-700 mb-3">
          {isParsing ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Upload className="w-5 h-5" />
          )}
        </div>

        <h3 className="text-sm sm:text-base font-semibold text-slate-900">
          {isParsing
            ? 'Analisi del file in corso...'
            : 'Trascina qui il tuo file CSV o Excel'}
        </h3>
        <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
          Supporta sia elenchi con una riga per cliente sia storici con più appuntamenti per lo stesso cliente.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={isParsing}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Scegli file</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSample}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Scarica modello CSV</span>
          </button>
        </div>

        <p className="text-xs text-slate-500 font-mono tabular-nums mt-4">
          Formati: .csv, .xls, .xlsx · Dimensione max: {formatFileSize(MAX_IMPORT_FILE_SIZE_BYTES)} · Max {MAX_IMPORT_DATA_ROWS} righe
        </p>
      </div>

      <div className="flex items-start gap-2.5 text-xs text-slate-600 pt-1">
        <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="font-medium text-slate-800">Lettura locale nel browser:</strong> il file
          non viene inviato a servizi esterni. Potrai controllare ogni riga, modificare le
          associazioni delle colonne e verificare i duplicati prima di salvare qualsiasi dato.
        </p>
      </div>
    </div>
  );
};
