import React, { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, CalendarDays, User } from 'lucide-react';
import {
  Client,
  ClientCreateInput,
  ClientDetailsInput,
  ClientInput,
} from '../../types';
import { getRomeTodayString } from '../../services/appointmentService';
import { formatDateIT } from '../../services/recallEngine';

interface ClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate?: (input: ClientCreateInput) => Promise<void>;
  onUpdateDetails?: (clientId: string, input: ClientDetailsInput) => Promise<void>;
  /**
   * @deprecated Prop mantenuta temporaneamente per compatibilità di compilazione con
   * ClientsView.tsx fino al blocco successivo di integrazione. Non viene mai usata
   * in modalità modifica per evitare l'invio di service e lastAppointmentDate.
   */
  onSave?: (input: ClientInput, existingId?: string) => Promise<void>;
  clientToEdit?: Client | null;
}

const FREQUENCY_PRESETS = [7, 14, 21, 30, 60, 90];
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

export const ClientModal: React.FC<ClientModalProps> = ({
  isOpen,
  onClose,
  onCreate,
  onUpdateDetails,
  onSave,
  clientToEdit,
}) => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [frequencyInput, setFrequencyInput] = useState('30');

  // Campi esclusivi della prima visita (modalità creazione)
  const [appointmentDate, setAppointmentDate] = useState<string>(() => getRomeTodayString());
  const [service, setService] = useState('');
  const [notes, setNotes] = useState('');

  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const submitLockRef = useRef(false);

  const isEditMode = Boolean(clientToEdit);
  const todayRome = getRomeTodayString();

  useEffect(() => {
    if (!isOpen) return;

    setErrorMessage('');
    setIsSaving(false);
    submitLockRef.current = false;

    if (clientToEdit) {
      setFirstName(clientToEdit.firstName);
      setLastName(clientToEdit.lastName);
      setPhone(clientToEdit.phone);
      setFrequencyInput(String(clientToEdit.usualFrequencyDays || 30));
      setAppointmentDate(getRomeTodayString());
      setService('');
      setNotes('');
    } else {
      setFirstName('');
      setLastName('');
      setPhone('');
      setFrequencyInput('30');
      setAppointmentDate(getRomeTodayString());
      setService('');
      setNotes('');
    }
  }, [isOpen, clientToEdit]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (isSaving || submitLockRef.current) return;
    onClose();
  };

  const parsedFrequencyForPresets = Number(frequencyInput);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving || submitLockRef.current) return;

    setErrorMessage('');

    const trimmedFirstName = firstName.trim();
    const trimmedLastName = lastName.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedFirstName || !trimmedLastName) {
      setErrorMessage('Inserisci sia il nome che il cognome del cliente.');
      return;
    }

    const trimmedFrequency = frequencyInput.trim();
    const numericFrequency = Number(trimmedFrequency);
    if (
      !trimmedFrequency ||
      !Number.isFinite(numericFrequency) ||
      !Number.isInteger(numericFrequency) ||
      numericFrequency < 1 ||
      numericFrequency > 3650
    ) {
      setErrorMessage(
        'Inserisci una frequenza abituale intera compresa tra 1 e 3650 giorni.'
      );
      return;
    }

    if (isEditMode && clientToEdit) {
      const detailsPayload: ClientDetailsInput = {
        firstName: trimmedFirstName,
        lastName: trimmedLastName,
        phone: trimmedPhone,
        usualFrequencyDays: numericFrequency,
      };

      if (!onUpdateDetails) {
        setErrorMessage(
          'Il salvataggio della sola anagrafica non è ancora collegato nella vista Clienti. Nessun dato è stato inviato.'
        );
        return;
      }

      submitLockRef.current = true;
      setIsSaving(true);
      try {
        await onUpdateDetails(clientToEdit.id, detailsPayload);
        onClose();
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Errore durante il salvataggio delle modifiche anagrafiche.'
        );
      } finally {
        submitLockRef.current = false;
        setIsSaving(false);
      }
      return;
    }

    // Modalità creazione: prima visita obbligatoria
    const trimmedDate = appointmentDate.trim();
    const currentTodayRome = getRomeTodayString();

    if (!trimmedDate) {
      setErrorMessage('Seleziona la data della prima visita.');
      return;
    }
    if (!isValidCalendarDate(trimmedDate)) {
      setErrorMessage('Inserisci una data valida in formato AAAA-MM-GG.');
      return;
    }
    if (trimmedDate < MIN_APPOINTMENT_DATE) {
      setErrorMessage('La data della prima visita non può precedere il 01/01/1900.');
      return;
    }
    if (trimmedDate > currentTodayRome) {
      setErrorMessage(
        'La data della prima visita non può essere futura (riferimento Europe/Rome).'
      );
      return;
    }

    if (/[\r\n]/.test(service)) {
      setErrorMessage('Il servizio svolto deve essere indicato su una sola riga.');
      return;
    }
    const trimmedService = service.trim();
    if (!trimmedService) {
      setErrorMessage('Inserisci il servizio svolto nella prima visita.');
      return;
    }
    if (trimmedService.length > MAX_SERVICE_LENGTH) {
      setErrorMessage(
        `Il servizio svolto non può superare ${MAX_SERVICE_LENGTH} caratteri.`
      );
      return;
    }

    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > MAX_NOTES_LENGTH) {
      setErrorMessage(`Le note non possono superare ${MAX_NOTES_LENGTH} caratteri.`);
      return;
    }

    const createPayload: ClientCreateInput = {
      firstName: trimmedFirstName,
      lastName: trimmedLastName,
      phone: trimmedPhone,
      service: trimmedService,
      appointmentDate: trimmedDate,
      usualFrequencyDays: numericFrequency,
      notes: trimmedNotes || null,
    };

    if (!onCreate) {
      if (!onSave) {
        setErrorMessage(
          'Il salvataggio del nuovo cliente non è ancora collegato. Nessun dato è stato inviato.'
        );
        return;
      }
      if (trimmedNotes) {
        setErrorMessage(
          'Le note della prima visita non possono ancora essere salvate finché la vista Clienti non verrà collegata alla nuova RPC.'
        );
        return;
      }
    }

    submitLockRef.current = true;
    setIsSaving(true);
    try {
      if (onCreate) {
        await onCreate(createPayload);
      } else if (onSave) {
        // Fallback temporaneo senza note finché ClientsView non passa onCreate
        await onSave({
          firstName: createPayload.firstName,
          lastName: createPayload.lastName,
          phone: createPayload.phone,
          service: createPayload.service,
          lastAppointmentDate: createPayload.appointmentDate,
          usualFrequencyDays: createPayload.usualFrequencyDays,
        });
      }
      onClose();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Errore durante la creazione del cliente.'
      );
    } finally {
      submitLockRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h2 id="client-modal-title" className="text-base font-semibold text-slate-900">
            {isEditMode ? 'Modifica cliente' : 'Nuovo cliente'}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-40 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            aria-label="Chiudi finestra"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5 overflow-y-auto">
          {errorMessage && (
            <div
              role="alert"
              className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Sezione: Dati anagrafici */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-teal-700 shrink-0" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Dati anagrafici
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="client-first-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Nome *
                </label>
                <input
                  id="client-first-name"
                  type="text"
                  required
                  disabled={isSaving}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Es. Marco"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>

              <div>
                <label
                  htmlFor="client-last-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Cognome *
                </label>
                <input
                  id="client-last-name"
                  type="text"
                  required
                  disabled={isSaving}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Es. Rossi"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="client-phone"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Telefono
              </label>
              <input
                id="client-phone"
                type="tel"
                disabled={isSaving}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Es. +39 340 1234567"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 font-mono tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="client-frequency"
                className="block text-xs font-medium text-slate-700"
              >
                Frequenza abituale di ritorno *
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="client-frequency"
                  type="number"
                  min={1}
                  max={3650}
                  step={1}
                  required
                  disabled={isSaving}
                  value={frequencyInput}
                  onChange={(e) => setFrequencyInput(e.target.value)}
                  className="w-28 px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
                <span className="text-xs text-slate-500">giorni</span>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {FREQUENCY_PRESETS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    disabled={isSaving}
                    onClick={() => setFrequencyInput(String(days))}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed font-mono tabular-nums ${
                      parsedFrequencyForPresets === days
                        ? 'bg-teal-50 border-teal-700 text-teal-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {days} gg
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                Se supererà questa soglia senza tornare, comparirà nella lista “Da ricontattare”.
              </p>
            </div>
          </div>

          {/* Sezione: Prima visita (solo creazione) oppure Riepilogo ultima visita (solo lettura in modifica) */}
          {isEditMode && clientToEdit ? (
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-slate-500 shrink-0" />
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Ultima visita registrata (sola lettura)
                </h3>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">Data ultima visita</p>
                    <p className="text-slate-900 font-mono tabular-nums text-xs mt-0.5">
                      {formatDateIT(clientToEdit.lastAppointmentDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">Servizio</p>
                    <p className="text-slate-900 text-xs mt-0.5 break-words">
                      {clientToEdit.service || '—'}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-200/80">
                  Questi dati sono aggiornati automaticamente dagli appuntamenti e non possono
                  essere modificati da questa finestra.
                </p>
              </div>
            </div>
          ) : (
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-teal-700 shrink-0" />
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Prima visita
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="client-initial-visit-date"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Data della visita *
                  </label>
                  <input
                    id="client-initial-visit-date"
                    type="date"
                    min={MIN_APPOINTMENT_DATE}
                    max={todayRome}
                    required
                    disabled={isSaving}
                    value={appointmentDate}
                    onChange={(e) => setAppointmentDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="client-initial-service"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Servizio svolto *
                  </label>
                  <input
                    id="client-initial-service"
                    type="text"
                    maxLength={MAX_SERVICE_LENGTH}
                    required
                    disabled={isSaving}
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    placeholder="Es. Taglio e barba"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="client-initial-notes"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Note (facoltative)
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {notes.length}/{MAX_NOTES_LENGTH}
                  </span>
                </div>
                <textarea
                  id="client-initial-notes"
                  rows={3}
                  maxLength={MAX_NOTES_LENGTH}
                  disabled={isSaving}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Dettagli utili sulla prima visita..."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 leading-relaxed focus:border-teal-700 focus:outline-none resize-y disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSaving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isSaving ? 'Salvataggio...' : isEditMode ? 'Salva modifiche' : 'Aggiungi cliente'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
