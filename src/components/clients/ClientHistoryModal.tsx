import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Plus,
  Pencil,
  Trash2,
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  History,
  RefreshCw,
  Database,
  Check,
  Loader2,
} from 'lucide-react';
import { Appointment, Client } from '../../types';
import {
  AppointmentServiceError,
  appointmentService,
  getRomeTodayString,
} from '../../services/appointmentService';
import { diffDays, formatDateIT } from '../../services/recallEngine';

interface ClientHistoryModalProps {
  client: Client | null;
  userId: string | null;
  onClose: () => void;
  onRefreshClient: (clientId: string) => Promise<void>;
  onShowToast?: (
    title: string,
    message?: string,
    type?: 'success' | 'error' | 'info'
  ) => void;
}

const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MIN_APPOINTMENT_DATE = '1900-01-01';
const MAX_SERVICE_LENGTH = 200;
const MAX_NOTES_LENGTH = 2000;

function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_ISO_REGEX.test(dateStr)) {
    return false;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

function validateVisitForm(
  dateStr: string,
  serviceStr: string,
  notesStr: string
): string | null {
  const trimmedDate = dateStr.trim();
  const todayRome = getRomeTodayString();

  if (!trimmedDate) {
    return 'Seleziona la data della visita.';
  }
  if (!isValidCalendarDate(trimmedDate)) {
    return 'Inserisci una data valida in formato AAAA-MM-GG.';
  }
  if (trimmedDate < MIN_APPOINTMENT_DATE) {
    return 'La data della visita non può precedere il 01/01/1900.';
  }
  if (trimmedDate > todayRome) {
    return 'La data della visita non può essere futura (riferimento Europe/Rome).';
  }

  if (/[\r\n]/.test(serviceStr)) {
    return 'Il servizio svolto deve essere indicato su una sola riga.';
  }
  const trimmedService = serviceStr.trim();
  if (!trimmedService) {
    return 'Inserisci il servizio svolto.';
  }
  if (trimmedService.length > MAX_SERVICE_LENGTH) {
    return `Il servizio non può superare ${MAX_SERVICE_LENGTH} caratteri.`;
  }

  if (notesStr.trim().length > MAX_NOTES_LENGTH) {
    return `Le note non possono superare ${MAX_NOTES_LENGTH} caratteri.`;
  }

  return null;
}

function formatDaysAgoLabel(todayRome: string, dateStr: string): string {
  const days = diffDays(todayRome, dateStr);
  if (days <= 0) return 'Oggi';
  if (days === 1) return 'Ieri';
  return `${days} gg fa`;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export const ClientHistoryModal: React.FC<ClientHistoryModalProps> = ({
  client,
  userId,
  onClose,
  onRefreshClient,
  onShowToast,
}) => {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  // Stato form aggiunta appuntamento
  const [isAddFormOpen, setIsAddFormOpen] = useState<boolean>(false);
  const [newDate, setNewDate] = useState<string>(() => getRomeTodayString());
  const [newService, setNewService] = useState<string>('');
  const [newNotes, setNewNotes] = useState<string>('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState<boolean>(false);

  // Stato form modifica inline
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState<string>('');
  const [editService, setEditService] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  // Stato conferma eliminazione inline
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const activeUserIdRef = useRef<string | null>(userId);
  const activeClientIdRef = useRef<string | null>(client?.id ?? null);
  const historyRequestIdRef = useRef<number>(0);
  const submitLockRef = useRef<boolean>(false);
  const latestClientServiceRef = useRef<string>(client?.service ?? '');

  activeUserIdRef.current = userId;
  activeClientIdRef.current = client?.id ?? null;
  latestClientServiceRef.current = client?.service ?? '';

  const clientId = client?.id ?? null;
  const isBusy = isCreating || isSavingEdit || deletingId !== null;
  const todayRome = getRomeTodayString();

  const fetchAppointments = useCallback(
    async (
      targetUserId: string,
      targetClientId: string,
      options?: { isPostWrite?: boolean; savedLabel?: string }
    ): Promise<boolean> => {
      const requestId = ++historyRequestIdRef.current;

      if (!options?.isPostWrite) {
        setIsLoading(true);
        setLoadError(null);
      }

      try {
        const rows = await appointmentService.getAppointmentsByClient(
          targetUserId,
          targetClientId
        );

        if (
          requestId !== historyRequestIdRef.current ||
          activeUserIdRef.current !== targetUserId ||
          activeClientIdRef.current !== targetClientId
        ) {
          return false;
        }

        setAppointments(rows);
        setLoadError(null);
        return true;
      } catch (err: unknown) {
        if (
          requestId !== historyRequestIdRef.current ||
          activeUserIdRef.current !== targetUserId ||
          activeClientIdRef.current !== targetClientId
        ) {
          return false;
        }

        if (options?.isPostWrite) {
          const actionLabel = options.savedLabel || 'Salvataggio completato';
          setSyncWarning(
            `${actionLabel}, ma non è stato possibile aggiornare l’elenco della cronologia. Premi Riprova per ricaricare i dati.`
          );
        } else {
          setLoadError(
            getErrorMessage(err, 'Impossibile recuperare la cronologia degli appuntamenti.')
          );
        }
        return false;
      } finally {
        if (
          !options?.isPostWrite &&
          requestId === historyRequestIdRef.current &&
          activeUserIdRef.current === targetUserId &&
          activeClientIdRef.current === targetClientId
        ) {
          setIsLoading(false);
        }
      }
    },
    []
  );

  // Reset e caricamento quando si apre la finestra o cambiano cliente/utente
  useEffect(() => {
    historyRequestIdRef.current += 1;
    submitLockRef.current = false;

    setAppointments([]);
    setLoadError(null);
    setSyncWarning(null);
    setIsAddFormOpen(false);
    setNewDate(getRomeTodayString());
    setNewService(latestClientServiceRef.current);
    setNewNotes('');
    setCreateError(null);
    setIsCreating(false);
    setEditingId(null);
    setEditDate('');
    setEditService('');
    setEditNotes('');
    setEditError(null);
    setIsSavingEdit(false);
    setConfirmDeleteId(null);
    setDeletingId(null);
    setDeleteError(null);

    if (!clientId || !userId) {
      setIsLoading(false);
      return;
    }

    fetchAppointments(userId, clientId);

    return () => {
      historyRequestIdRef.current += 1;
    };
  }, [clientId, userId, fetchAppointments]);

  if (!client) return null;

  const handleClose = () => {
    if (isBusy || submitLockRef.current) return;
    historyRequestIdRef.current += 1;
    onClose();
  };

  const syncAfterWrite = async (
    targetUserId: string,
    targetClientId: string,
    savedLabel: string
  ) => {
    setSyncWarning(null);

    const [historyResult, clientResult] = await Promise.allSettled([
      fetchAppointments(targetUserId, targetClientId, {
        isPostWrite: true,
        savedLabel,
      }),
      onRefreshClient(targetClientId),
    ]);

    if (
      activeUserIdRef.current !== targetUserId ||
      activeClientIdRef.current !== targetClientId
    ) {
      return;
    }

    const historyOk =
      historyResult.status === 'fulfilled' && historyResult.value === true;
    const clientOk = clientResult.status === 'fulfilled';

    if (!historyOk && !clientOk) {
      setSyncWarning(
        `${savedLabel}, ma non è stato possibile aggiornare la cronologia e il riepilogo del cliente. Premi Riprova per ricaricare.`
      );
    } else if (!historyOk) {
      setSyncWarning(
        `${savedLabel}, ma non è stato possibile aggiornare la cronologia. Premi Riprova per ricaricare.`
      );
    } else if (!clientOk) {
      const reason =
        clientResult.reason instanceof Error && clientResult.reason.message
          ? ` (${clientResult.reason.message})`
          : '';
      setSyncWarning(
        `${savedLabel} e cronologia aggiornata, ma il riepilogo del cliente non si è sincronizzato${reason}. Premi Riprova per aggiornare.`
      );
    }
  };

  const handleRetryAll = async () => {
    if (!userId || !clientId || isBusy || isLoading) return;

    const targetUserId = userId;
    const targetClientId = clientId;
    setSyncWarning(null);

    const historyPromise = fetchAppointments(targetUserId, targetClientId);
    const retryRequestId = historyRequestIdRef.current;

    const clientPromise = Promise.resolve()
      .then(() => onRefreshClient(targetClientId))
      .then(
        () => ({ ok: true as const }),
        (err: unknown) => ({ ok: false as const, err })
      );

    const [historyOk, clientResult] = await Promise.all([
      historyPromise,
      clientPromise,
    ]);

    if (
      retryRequestId !== historyRequestIdRef.current ||
      activeUserIdRef.current !== targetUserId ||
      activeClientIdRef.current !== targetClientId
    ) {
      return;
    }

    if (historyOk && clientResult.ok) {
      setSyncWarning(null);
      return;
    }

    if (historyOk && !clientResult.ok) {
      const clientReason = getErrorMessage(clientResult.err, '');
      const reasonSuffix = clientReason ? ` (${clientReason})` : '';
      setSyncWarning(
        `Cronologia aggiornata, ma non è stato possibile aggiornare il riepilogo del cliente${reasonSuffix}. Premi Riprova per tentare di nuovo.`
      );
      return;
    }

    if (!historyOk && clientResult.ok) {
      setSyncWarning(
        'Riepilogo del cliente aggiornato, ma non è stato possibile aggiornare la cronologia degli appuntamenti. Verifica l’errore qui sotto e premi Riprova.'
      );
      return;
    }

    if (!historyOk && !clientResult.ok) {
      const clientReason = getErrorMessage(clientResult.err, '');
      const reasonSuffix = clientReason ? ` (${clientReason})` : '';
      setSyncWarning(
        `Impossibile aggiornare sia la cronologia degli appuntamenti sia il riepilogo del cliente${reasonSuffix}. Verifica il dettaglio qui sotto e premi Riprova.`
      );
    }
  };

  const handleOpenAddForm = () => {
    if (isBusy) return;
    setEditingId(null);
    setEditError(null);
    setConfirmDeleteId(null);
    setDeleteError(null);
    setCreateError(null);

    if (!isAddFormOpen) {
      setNewDate(getRomeTodayString());
      setNewService((prev) => prev || client.service || '');
      setIsAddFormOpen(true);
    } else {
      setIsAddFormOpen(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isBusy || submitLockRef.current) return;

    if (!userId || !clientId) {
      setCreateError('Sessione non valida. Effettua nuovamente l’accesso.');
      return;
    }

    setCreateError(null);

    const validationError = validateVisitForm(newDate, newService, newNotes);
    if (validationError) {
      setCreateError(validationError);
      return;
    }

    const targetUserId = userId;
    const targetClientId = clientId;
    const payload = {
      appointmentDate: newDate.trim(),
      service: newService.trim(),
      notes: newNotes.trim() || null,
    };

    submitLockRef.current = true;
    setIsCreating(true);
    try {
      await appointmentService.createAppointment(
        targetUserId,
        targetClientId,
        payload
      );

      if (
        activeUserIdRef.current !== targetUserId ||
        activeClientIdRef.current !== targetClientId
      ) {
        return;
      }

      // Reset form solo dopo scrittura riuscita
      setNewDate(getRomeTodayString());
      setNewService(payload.service);
      setNewNotes('');
      setCreateError(null);
      setIsAddFormOpen(false);

      onShowToast?.(
        'Visita aggiunta',
        `${payload.service} del ${formatDateIT(payload.appointmentDate)}.`,
        'success'
      );

      await syncAfterWrite(
        targetUserId,
        targetClientId,
        'La nuova visita è stata salvata'
      );
    } catch (err: unknown) {
      if (
        activeUserIdRef.current !== targetUserId ||
        activeClientIdRef.current !== targetClientId
      ) {
        return;
      }
      setCreateError(
        getErrorMessage(
          err,
          'Impossibile registrare il nuovo appuntamento. I dati inseriti non sono stati persi.'
        )
      );
    } finally {
      submitLockRef.current = false;
      setIsCreating(false);
    }
  };

  const handleStartEdit = (appointment: Appointment) => {
    if (isBusy) return;
    setIsAddFormOpen(false);
    setCreateError(null);
    setConfirmDeleteId(null);
    setDeleteError(null);
    setEditError(null);
    setEditingId(appointment.id);
    setEditDate(appointment.appointmentDate);
    setEditService(appointment.service);
    setEditNotes(appointment.notes ?? '');
  };

  const handleCancelEdit = () => {
    if (isSavingEdit || submitLockRef.current) return;
    setEditingId(null);
    setEditError(null);
  };

  const handleEditSubmit = async (
    e: React.FormEvent<HTMLFormElement>,
    appointmentId: string
  ) => {
    e.preventDefault();
    if (isBusy || submitLockRef.current) return;

    if (!userId || !clientId) {
      setEditError('Sessione non valida. Effettua nuovamente l’accesso.');
      return;
    }

    setEditError(null);

    const validationError = validateVisitForm(editDate, editService, editNotes);
    if (validationError) {
      setEditError(validationError);
      return;
    }

    const targetUserId = userId;
    const targetClientId = clientId;
    const payload = {
      appointmentDate: editDate.trim(),
      service: editService.trim(),
      notes: editNotes.trim() || null,
    };

    submitLockRef.current = true;
    setIsSavingEdit(true);
    try {
      await appointmentService.updateAppointment(
        targetUserId,
        appointmentId,
        payload
      );

      if (
        activeUserIdRef.current !== targetUserId ||
        activeClientIdRef.current !== targetClientId
      ) {
        return;
      }

      setEditingId(null);
      setEditError(null);

      onShowToast?.(
        'Visita aggiornata',
        `${payload.service} del ${formatDateIT(payload.appointmentDate)}.`,
        'success'
      );

      await syncAfterWrite(
        targetUserId,
        targetClientId,
        'Le modifiche alla visita sono state salvate'
      );
    } catch (err: unknown) {
      if (
        activeUserIdRef.current !== targetUserId ||
        activeClientIdRef.current !== targetClientId
      ) {
        return;
      }
      setEditError(
        getErrorMessage(
          err,
          'Impossibile aggiornare l’appuntamento. I dati inseriti non sono stati persi.'
        )
      );
    } finally {
      submitLockRef.current = false;
      setIsSavingEdit(false);
    }
  };

  const handleAskDelete = (appointmentId: string) => {
    if (isBusy) return;
    setEditingId(null);
    setEditError(null);
    setDeleteError(null);
    setConfirmDeleteId(appointmentId);
  };

  const handleCancelDelete = () => {
    if (deletingId !== null || submitLockRef.current) return;
    setConfirmDeleteId(null);
    setDeleteError(null);
  };

  const handleConfirmDelete = async (appointmentId: string) => {
    if (isBusy || submitLockRef.current) return;

    if (!userId || !clientId) {
      setDeleteError('Sessione non valida. Effettua nuovamente l’accesso.');
      return;
    }

    if (appointments.length <= 1) {
      setDeleteError(
        'Non è possibile eliminare l’unico appuntamento rimasto del cliente. Modifica questa visita oppure elimina il cliente.'
      );
      return;
    }

    const targetUserId = userId;
    const targetClientId = clientId;

    submitLockRef.current = true;
    setDeletingId(appointmentId);
    setDeleteError(null);

    try {
      await appointmentService.deleteAppointment(targetUserId, appointmentId);

      if (
        activeUserIdRef.current !== targetUserId ||
        activeClientIdRef.current !== targetClientId
      ) {
        return;
      }

      setConfirmDeleteId(null);
      setDeleteError(null);

      onShowToast?.('Visita eliminata', undefined, 'success');

      await syncAfterWrite(
        targetUserId,
        targetClientId,
        'La visita è stata eliminata'
      );
    } catch (err: unknown) {
      if (
        activeUserIdRef.current !== targetUserId ||
        activeClientIdRef.current !== targetClientId
      ) {
        return;
      }

      if (err instanceof AppointmentServiceError && err.code === 'P0001') {
        setDeleteError(err.message);
      } else {
        setDeleteError(
          getErrorMessage(err, 'Impossibile eliminare l’appuntamento.')
        );
      }
    } finally {
      submitLockRef.current = false;
      setDeletingId(null);
    }
  };

  const clientDaysAgo = Math.max(0, diffDays(todayRome, client.lastAppointmentDate));
  const isClientOverdue = clientDaysAgo > client.usualFrequencyDays;
  const isOnlyAppointment = appointments.length <= 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-history-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-teal-700 text-xs font-semibold mb-1">
              <History className="w-3.5 h-3.5 shrink-0" />
              <span>Cronologia visite</span>
            </div>
            <h2
              id="client-history-title"
              className="text-base sm:text-lg font-semibold text-slate-900 truncate"
            >
              {client.firstName} {client.lastName}
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              {client.phone || 'Nessun telefono'} · Ogni {client.usualFrequencyDays} gg
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-40 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
            aria-label="Chiudi cronologia"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Riepilogo aggiornato cliente */}
        <div className="px-5 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <div>
                <span className="text-slate-500">Ultima visita: </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatDateIT(client.lastAppointmentDate)}
                </span>
                <span
                  className={`ml-1.5 font-mono tabular-nums ${
                    isClientOverdue ? 'text-amber-700 font-medium' : 'text-slate-500'
                  }`}
                >
                  ({formatDaysAgoLabel(todayRome, client.lastAppointmentDate)})
                </span>
              </div>
              <div className="max-w-xs truncate">
                <span className="text-slate-500">Servizio: </span>
                <span className="font-medium text-slate-800">{client.service || '—'}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenAddForm}
              disabled={isBusy || !userId}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              {isAddFormOpen ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  <span>Chiudi modulo</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nuova visita</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Body scorrevole */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* Avviso di sincronizzazione post-scrittura */}
          {syncWarning && (
            <div
              role="alert"
              className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{syncWarning}</span>
              </div>
              <button
                type="button"
                onClick={handleRetryAll}
                disabled={isLoading || isBusy}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100/60 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Riprova</span>
              </button>
            </div>
          )}

          {/* Form nuova visita */}
          {isAddFormOpen && (
            <form
              onSubmit={handleCreateSubmit}
              noValidate
              className="p-4 bg-teal-50/40 border border-teal-200 rounded-xl space-y-3.5"
            >
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-teal-700 shrink-0" />
                <h3 className="text-xs font-semibold uppercase tracking-wide text-teal-900">
                  Registra nuova visita
                </h3>
              </div>

              {createError && (
                <div
                  role="alert"
                  className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="new-appointment-date"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Data della visita *
                  </label>
                  <input
                    id="new-appointment-date"
                    type="date"
                    min={MIN_APPOINTMENT_DATE}
                    max={todayRome}
                    required
                    disabled={isCreating}
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-appointment-service"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Servizio svolto *
                  </label>
                  <input
                    id="new-appointment-service"
                    type="text"
                    maxLength={MAX_SERVICE_LENGTH}
                    required
                    disabled={isCreating}
                    value={newService}
                    onChange={(e) => setNewService(e.target.value)}
                    placeholder="Es. Taglio e piega"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="new-appointment-notes"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Note (facoltative)
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {newNotes.length}/{MAX_NOTES_LENGTH}
                  </span>
                </div>
                <textarea
                  id="new-appointment-notes"
                  rows={2}
                  maxLength={MAX_NOTES_LENGTH}
                  disabled={isCreating}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Dettagli sulla visita, preferenze o prodotti usati..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 leading-relaxed focus:border-teal-700 focus:outline-none resize-y disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (isCreating) return;
                    setIsAddFormOpen(false);
                    setCreateError(null);
                  }}
                  disabled={isCreating}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Salvataggio...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Salva visita</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Lista visite */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Appuntamenti registrati
              </h3>
              {!isLoading && !loadError && (
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {appointments.length} {appointments.length === 1 ? 'visita' : 'visite'}
                </span>
              )}
            </div>

            {isLoading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="p-4 border border-slate-200 rounded-xl animate-pulse space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="h-4 bg-slate-200 rounded w-28" />
                      <div className="h-4 bg-slate-100 rounded w-24" />
                    </div>
                    <div className="h-3.5 bg-slate-100 rounded w-48" />
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <div
                role="alert"
                className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-3 text-sm text-rose-800"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <p className="text-xs leading-relaxed">{loadError}</p>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleRetryAll}
                    disabled={isBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-800 bg-white border border-rose-200 hover:bg-rose-100/50 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Riprova</span>
                  </button>
                </div>
              </div>
            ) : appointments.length === 0 ? (
              <div className="p-8 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-2">
                <p className="text-sm font-medium text-slate-900">
                  Nessuna visita trovata in cronologia
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                  Puoi registrare un nuovo appuntamento usando il pulsante “Nuova visita”.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {appointments.map((appointment, index) => {
                  const isLatest = index === 0;
                  const isSnapshot = appointment.source === 'migrated_snapshot';
                  const isEditingThis = editingId === appointment.id;
                  const isConfirmingDelete = confirmDeleteId === appointment.id;
                  const isDeletingThis = deletingId === appointment.id;

                  return (
                    <div
                      key={appointment.id}
                      className={`p-4 border rounded-xl transition-colors ${
                        isEditingThis
                          ? 'bg-slate-50 border-teal-300'
                          : isLatest
                          ? 'bg-white border-teal-200'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      {isEditingThis ? (
                        <form
                          onSubmit={(e) => handleEditSubmit(e, appointment.id)}
                          noValidate
                          className="space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800">
                              Modifica visita
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border ${
                                isSnapshot
                                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                                  : 'bg-slate-100 border-slate-200 text-slate-700'
                              }`}
                            >
                              {isSnapshot && <Database className="w-3 h-3 shrink-0" />}
                              <span>
                                {isSnapshot
                                  ? 'Snapshot iniziale importato'
                                  : 'Registrata manualmente'}
                              </span>
                            </span>
                          </div>

                          {editError && (
                            <div
                              role="alert"
                              className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
                            >
                              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                              <span>{editError}</span>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label
                                htmlFor={`edit-date-${appointment.id}`}
                                className="block text-xs font-medium text-slate-700 mb-1"
                              >
                                Data della visita *
                              </label>
                              <input
                                id={`edit-date-${appointment.id}`}
                                type="date"
                                min={MIN_APPOINTMENT_DATE}
                                max={todayRome}
                                required
                                disabled={isSavingEdit}
                                value={editDate}
                                onChange={(e) => setEditDate(e.target.value)}
                                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`edit-service-${appointment.id}`}
                                className="block text-xs font-medium text-slate-700 mb-1"
                              >
                                Servizio svolto *
                              </label>
                              <input
                                id={`edit-service-${appointment.id}`}
                                type="text"
                                maxLength={MAX_SERVICE_LENGTH}
                                required
                                disabled={isSavingEdit}
                                value={editService}
                                onChange={(e) => setEditService(e.target.value)}
                                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label
                                htmlFor={`edit-notes-${appointment.id}`}
                                className="block text-xs font-medium text-slate-700"
                              >
                                Note (facoltative)
                              </label>
                              <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                                {editNotes.length}/{MAX_NOTES_LENGTH}
                              </span>
                            </div>
                            <textarea
                              id={`edit-notes-${appointment.id}`}
                              rows={2}
                              maxLength={MAX_NOTES_LENGTH}
                              disabled={isSavingEdit}
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 leading-relaxed focus:border-teal-700 focus:outline-none resize-y disabled:bg-slate-100 disabled:text-slate-500"
                            />
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={handleCancelEdit}
                              disabled={isSavingEdit}
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                            >
                              Annulla
                            </button>
                            <button
                              type="submit"
                              disabled={isSavingEdit}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                            >
                              {isSavingEdit ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Salvataggio...</span>
                                </>
                              ) : (
                                <span>Salva modifiche</span>
                              )}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                                  {formatDateIT(appointment.appointmentDate)}
                                </span>
                                <span className="text-xs text-slate-500 font-mono tabular-nums">
                                  {formatDaysAgoLabel(
                                    todayRome,
                                    appointment.appointmentDate
                                  )}
                                </span>
                                {isLatest && (
                                  <span className="text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded px-1.5 py-0.5">
                                    Più recente
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] font-medium rounded border px-1.5 py-0.5 ${
                                    isSnapshot
                                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                                      : 'bg-slate-100 border-slate-200 text-slate-600'
                                  }`}
                                >
                                  {isSnapshot && <Database className="w-3 h-3 shrink-0" />}
                                  <span>
                                    {isSnapshot
                                      ? 'Snapshot iniziale importato'
                                      : 'Registrata manualmente'}
                                  </span>
                                </span>
                              </div>

                              <p className="text-sm text-slate-800 break-words">
                                {appointment.service}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(appointment)}
                                disabled={isBusy}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                                aria-label={`Modifica visita del ${formatDateIT(appointment.appointmentDate)}`}
                                title="Modifica visita"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAskDelete(appointment.id)}
                                disabled={isBusy || isOnlyAppointment}
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-35 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                                aria-label={
                                  isOnlyAppointment
                                    ? 'Impossibile eliminare l’ultima visita rimasta'
                                    : `Elimina visita del ${formatDateIT(appointment.appointmentDate)}`
                                }
                                title={
                                  isOnlyAppointment
                                    ? 'Non puoi eliminare l’unica visita rimasta del cliente'
                                    : 'Elimina visita'
                                }
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {appointment.notes && (
                            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 whitespace-pre-wrap break-words leading-relaxed">
                              {appointment.notes}
                            </p>
                          )}

                          {isSnapshot && (
                            <p className="text-[11px] text-amber-800/90 leading-relaxed">
                              Questa voce è stata creata automaticamente dall’ultima visita
                              registrata prima della cronologia: eventuali visite precedenti non
                              sono note.
                            </p>
                          )}

                          {isOnlyAppointment && !isConfirmingDelete && (
                            <p className="text-[11px] text-slate-500">
                              Unica visita rimasta: non può essere eliminata. Puoi modificarla
                              oppure eliminare il cliente.
                            </p>
                          )}

                          {/* Conferma inline eliminazione */}
                          {isConfirmingDelete && (
                            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-2.5">
                              <p className="text-xs text-rose-900 leading-relaxed">
                                Vuoi eliminare definitivamente la visita del{' '}
                                <strong className="font-mono tabular-nums">
                                  {formatDateIT(appointment.appointmentDate)}
                                </strong>
                                ? Se era la più recente, il riepilogo del cliente verrà
                                ricalcolato automaticamente.
                              </p>

                              {deleteError && (
                                <div
                                  role="alert"
                                  className="p-2 bg-white border border-rose-200 rounded flex items-start gap-2 text-xs text-rose-800"
                                >
                                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                                  <span>{deleteError}</span>
                                </div>
                              )}

                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={handleCancelDelete}
                                  disabled={isDeletingThis}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed"
                                >
                                  Annulla
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmDelete(appointment.id)}
                                  disabled={isDeletingThis}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed"
                                >
                                  {isDeletingThis ? (
                                    <>
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                      <span>Eliminazione...</span>
                                    </>
                                  ) : (
                                    <span>Conferma eliminazione</span>
                                  )}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
};
