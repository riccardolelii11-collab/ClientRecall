import React from 'react';
import { AlertTriangle, Check, Info, RefreshCw, Users, CalendarDays } from 'lucide-react';
import {
  AppointmentDuplicateAction,
  ClientDuplicateAction,
  PlannedClientGroup,
} from '../../../types/import';
import { formatDateIT } from '../../../services/recallEngine';

interface ImportStepDuplicatesProps {
  clientGroups: readonly PlannedClientGroup[];
  isRefreshingDb: boolean;
  refreshError: string | null;
  onRefreshDbSnapshot: () => void;
  onChangeGroupAction: (groupId: string, action: ClientDuplicateAction) => void;
  onChangeAppointmentAction: (
    groupId: string,
    rowNumber: number,
    action: AppointmentDuplicateAction
  ) => void;
}

export const ImportStepDuplicates: React.FC<ImportStepDuplicatesProps> = ({
  clientGroups,
  isRefreshingDb,
  refreshError,
  onRefreshDbSnapshot,
  onChangeGroupAction,
  onChangeAppointmentAction,
}) => {
  const newClients = clientGroups.filter((g) => g.matchConfidence === 'none');
  const attentionClients = clientGroups.filter((g) => g.matchConfidence !== 'none');

  const visitConflictsCount = clientGroups.reduce(
    (sum, g) =>
      sum +
      g.appointments.filter(
        (a) =>
          g.action !== 'skip' &&
          (a.duplicateStatus === 'exact_match' ||
            a.duplicateStatus === 'possible_match' ||
            a.duplicateStatus === 'intra_file_duplicate')
      ).length,
    0
  );

  const plannedNewClientsCount = clientGroups.filter(
    (g) => g.action === 'create_new' && g.appointments.some((a) => a.action === 'import')
  ).length;
  const plannedAttachClientsCount = clientGroups.filter(
    (g) => g.action === 'attach_to_existing' && g.appointments.some((a) => a.action === 'import')
  ).length;
  const plannedAppointmentsCount = clientGroups.reduce(
    (sum, g) =>
      g.action === 'skip'
        ? sum
        : sum + g.appointments.filter((a) => a.action === 'import').length,
    0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Gestione duplicati e verifica visite
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Nessun cliente ambiguo viene unito automaticamente. Controlla corrispondenze, omonimie
            e possibili visite duplicate prima di procedere al salvataggio.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshDbSnapshot}
          disabled={isRefreshingDb}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingDb ? 'animate-spin' : ''}`} />
          <span>Ricontrolla archivio</span>
        </button>
      </div>

      {refreshError && (
        <div
          role="alert"
          className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800"
        >
          {refreshError}
        </div>
      )}

      {/* Riepilogo rapido piano attuale */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Nuovi clienti da creare</span>
          <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            {plannedNewClientsCount}
          </span>
        </div>
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Clienti esistenti da arricchire</span>
          <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            {plannedAttachClientsCount}
          </span>
        </div>
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <span className="text-slate-500 block">Visite da importare</span>
          <span className="text-lg font-semibold font-mono tabular-nums text-teal-800">
            {plannedAppointmentsCount}
          </span>
        </div>
      </div>

      {/* Nota trasparenza limiti deduplica */}
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2.5 text-xs text-slate-600">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="font-medium text-slate-800">Nota sul controllo duplicati:</strong>{' '}
          senza un codice identificativo univoco esterno nel database, la verifica sulle visite è
          prudente e assistita. Due visite identiche nello stesso giorno possono essere legittime:
          nei casi dubbi trovi la scelta esplicita “Salta” o “Importa comunque”.
        </p>
      </div>

      {/* Clienti con corrispondenza o omonimia */}
      {attentionClients.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Users className="w-4 h-4 text-amber-700" />
            <span>
              Corrispondenze e omonimie da verificare ({attentionClients.length})
            </span>
          </div>

          <div className="space-y-3">
            {attentionClients.map((group) => {
              const isStrong = group.matchConfidence === 'strong';
              const isHomonym = group.matchConfidence === 'homonym_diff_phone';
              const existing = group.matchedClientSummary;
              const visitsToReview = group.appointments.filter(
                (a) =>
                  a.duplicateStatus === 'exact_match' ||
                  a.duplicateStatus === 'possible_match' ||
                  a.duplicateStatus === 'intra_file_duplicate'
              );

              return (
                <div
                  key={group.groupId}
                  className={`p-4 border rounded-xl space-y-3 bg-white ${
                    isStrong ? 'border-teal-200' : 'border-amber-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-sm font-semibold text-slate-900">
                          {group.firstName} {group.lastName}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {group.appointments.length}{' '}
                          {group.appointments.length === 1 ? 'visita nel file' : 'visite nel file'}
                        </span>
                      </div>

                      <div
                        className={`flex items-start gap-1.5 text-xs ${
                          isStrong ? 'text-teal-800' : 'text-amber-800'
                        }`}
                      >
                        {isStrong ? (
                          <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span>
                          <strong>
                            {isStrong
                              ? 'Corrispondenza forte:'
                              : isHomonym
                              ? 'Possibile omonimia:'
                              : 'Corrispondenza da verificare:'}
                          </strong>{' '}
                          {group.matchReason}
                        </span>
                      </div>
                    </div>

                    <div className="sm:w-64 shrink-0">
                      <label htmlFor={`dup-action-${group.groupId}`} className="sr-only">
                        Azione per {group.firstName} {group.lastName}
                      </label>
                      <select
                        id={`dup-action-${group.groupId}`}
                        value={group.action}
                        onChange={(e) =>
                          onChangeGroupAction(
                            group.groupId,
                            e.target.value as ClientDuplicateAction
                          )
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 font-medium focus:border-teal-700 focus:outline-none"
                      >
                        {existing && (
                          <option value="attach_to_existing">
                            Aggiungi solo nuove visite al cliente esistente
                          </option>
                        )}
                        <option value="create_new">Crea come nuovo cliente distinto</option>
                        <option value="skip">Salta questo cliente</option>
                      </select>
                    </div>
                  </div>

                  {existing && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div>
                        <p className="font-semibold text-slate-700 mb-0.5">Nel file caricato</p>
                        <p className="text-slate-600 font-mono tabular-nums">
                          Tel: {group.phone || 'Non indicato'} · Freq: {group.usualFrequencyDays} gg
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          Righe: {group.sourceRowNumbers.join(', ')}
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-700 mb-0.5">
                          Già in ClientRecall
                        </p>
                        <p className="text-slate-600 font-mono tabular-nums">
                          Tel: {existing.phone || 'Non indicato'} · Ultima:{' '}
                          {formatDateIT(existing.lastAppointmentDate)}
                        </p>
                        <p className="text-slate-500 mt-0.5 truncate">
                          {existing.firstName} {existing.lastName} · {existing.service}
                        </p>
                      </div>
                    </div>
                  )}

                  {group.action !== 'skip' && visitsToReview.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <p className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                        <CalendarDays className="w-3.5 h-3.5 text-slate-500" />
                        <span>Visite con corrispondenza da controllare ({visitsToReview.length})</span>
                      </p>

                      {visitsToReview.map((appt) => {
                        const isExact = appt.duplicateStatus === 'exact_match';
                        const isIntra = appt.duplicateStatus === 'intra_file_duplicate';
                        return (
                          <div
                            key={appt.rowNumber}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs py-2 px-3 bg-slate-50 rounded-lg border border-slate-200/80"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-mono tabular-nums font-medium text-slate-900">
                                  {formatDateIT(appt.appointmentDate)}
                                </span>
                                <span className="text-slate-700">{appt.service}</span>
                                <span className="text-slate-400 font-mono tabular-nums">
                                  (riga {appt.rowNumber})
                                </span>
                              </div>
                              <p
                                className={
                                  isExact || isIntra ? 'text-slate-600' : 'text-amber-800'
                                }
                              >
                                {isExact
                                  ? 'Corrispondenza esatta con una visita già presente (data, servizio e note).'
                                  : isIntra
                                  ? 'Riga duplicata identica già presente più in alto nello stesso file.'
                                  : `Possibile duplicato: stessa data e servizio, ma note diverse (DB: "${
                                      appt.matchedAppointmentSummary?.notes || 'vuote'
                                    }" · File: "${appt.notes || 'vuote'}").`}
                              </p>
                            </div>

                            <select
                              aria-label={`Azione visita riga ${appt.rowNumber}`}
                              value={appt.action}
                              onChange={(e) =>
                                onChangeAppointmentAction(
                                  group.groupId,
                                  appt.rowNumber,
                                  e.target.value as AppointmentDuplicateAction
                                )
                              }
                              className="sm:w-44 shrink-0 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:border-teal-700 focus:outline-none"
                            >
                              <option value="skip">Salta (non importare)</option>
                              <option value="import">Importa comunque</option>
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Nuovi clienti con duplicati interni al file */}
      {newClients.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">
              Nuovi clienti senza corrispondenza in archivio ({newClients.length})
            </span>
            {visitConflictsCount === 0 && attentionClients.length === 0 && (
              <span className="text-teal-800 font-medium">Nessun conflitto rilevato</span>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white max-h-64 overflow-y-auto">
            {newClients.map((group) => {
              const intraDups = group.appointments.filter(
                (a) => a.duplicateStatus === 'intra_file_duplicate'
              );
              return (
                <div key={group.groupId} className="px-4 py-2.5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900">
                        {group.firstName} {group.lastName}
                      </span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {group.phone || 'Senza tel.'} · {group.appointments.length}{' '}
                        {group.appointments.length === 1 ? 'visita' : 'visite'} · ogni{' '}
                        {group.usualFrequencyDays} gg
                      </span>
                      {group.intraFileClientDuplicates && (
                        <p className="text-amber-800 mt-0.5">
                          Nota: nel file compaiono altri nominativi uguali con telefono diverso.
                        </p>
                      )}
                    </div>

                    <select
                      aria-label={`Azione per nuovo cliente ${group.firstName} ${group.lastName}`}
                      value={group.action}
                      onChange={(e) =>
                        onChangeGroupAction(
                          group.groupId,
                          e.target.value as ClientDuplicateAction
                        )
                      }
                      className="sm:w-44 shrink-0 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:border-teal-700 focus:outline-none"
                    >
                      <option value="create_new">Crea cliente</option>
                      <option value="skip">Salta</option>
                    </select>
                  </div>

                  {group.action !== 'skip' && intraDups.length > 0 && (
                    <div className="space-y-1.5 pl-3 border-l border-amber-200">
                      {intraDups.map((appt) => (
                        <div
                          key={appt.rowNumber}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900"
                        >
                          <span>
                            Riga {appt.rowNumber} ({formatDateIT(appt.appointmentDate)} ·{' '}
                            {appt.service}) è identica a una riga precedente dello stesso file.
                          </span>
                          <select
                            aria-label={`Azione visita duplicata riga ${appt.rowNumber}`}
                            value={appt.action}
                            onChange={(e) =>
                              onChangeAppointmentAction(
                                group.groupId,
                                appt.rowNumber,
                                e.target.value as AppointmentDuplicateAction
                              )
                            }
                            className="sm:w-40 shrink-0 px-2 py-1 text-xs bg-white border border-amber-200 rounded-md text-slate-900"
                          >
                            <option value="skip">Salta doppione</option>
                            <option value="import">Importa comunque</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
