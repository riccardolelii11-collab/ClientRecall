import React, { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, CalendarClock, CheckCircle2, Loader2 } from 'lucide-react';
import {
  Client,
  RecallContactChannel,
  RecallContactCreateInput,
  RecallContactEventType,
} from '../../types';
import { getRomeTodayString, isValidCalendarDate, MIN_APPOINTMENT_DATE } from '../../services/appointmentService';
import { addDays, formatDateIT } from '../../services/recallEngine';
import {
  DEFAULT_CONTACT_COOLDOWN_DAYS,
  MAX_RECALL_NOTE_LENGTH,
  RECALL_CHANNEL_OPTIONS,
} from '../../services/recallContactService';

interface RecallContactModalProps {
  isOpen: boolean;
  mode: RecallContactEventType;
  client: Client | null;
  initialChannel?: RecallContactChannel;
  onClose: () => void;
  onSubmit: (input: RecallContactCreateInput) => Promise<void>;
}

const SNOOZE_PRESETS = [7, 14, 30];

export const RecallContactModal: React.FC<RecallContactModalProps> = ({
  isOpen,
  mode,
  client,
  initialChannel = 'whatsapp',
  onClose,
  onSubmit,
}) => {
  const [channel, setChannel] = useState<RecallContactChannel>(initialChannel);
  const [contactDate, setContactDate] = useState<string>(() => getRomeTodayString());
  const [nextReminderDate, setNextReminderDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const submitLockRef = useRef<boolean>(false);

  const todayRome = getRomeTodayString();
  const tomorrowRome = addDays(todayRome, 1) || todayRome;
  const isContactMode = mode === 'contact';

  useEffect(() => {
    if (!isOpen || !client) return;

    const currentToday = getRomeTodayString();
    const defaultSnoozeDate = addDays(currentToday, 7) || '';

    setChannel(initialChannel);
    setContactDate(currentToday);
    setNextReminderDate(mode === 'snooze' ? defaultSnoozeDate : '');
    setNotes('');
    setErrorMessage('');
    setIsSaving(false);
    submitLockRef.current = false;
  }, [isOpen, mode, client?.id, initialChannel]);

  if (!isOpen || !client) return null;

  const handleClose = () => {
    if (isSaving || submitLockRef.current) return;
    onClose();
  };

  const applyReminderPreset = (days: number) => {
    if (isSaving) return;
    const baseDate = getRomeTodayString();
    const presetDate = addDays(baseDate, days);
    if (presetDate) {
      setNextReminderDate(presetDate);
      setErrorMessage('');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving || submitLockRef.current) return;

    setErrorMessage('');

    const currentTodayRome = getRomeTodayString();
    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > MAX_RECALL_NOTE_LENGTH) {
      setErrorMessage(`Le note non possono superare ${MAX_RECALL_NOTE_LENGTH} caratteri.`);
      return;
    }

    let payload: RecallContactCreateInput;

    if (isContactMode) {
      const trimmedContactDate = contactDate.trim();
      if (!trimmedContactDate) {
        setErrorMessage('Seleziona la data del contatto.');
        return;
      }
      if (!isValidCalendarDate(trimmedContactDate)) {
        setErrorMessage('Inserisci una data del contatto valida (AAAA-MM-GG).');
        return;
      }
      if (trimmedContactDate < MIN_APPOINTMENT_DATE) {
        setErrorMessage('La data del contatto non può precedere il 01/01/1900.');
        return;
      }
      if (trimmedContactDate > currentTodayRome) {
        setErrorMessage('La data del contatto non può essere futura (riferimento Europe/Rome).');
        return;
      }

      const trimmedReminder = nextReminderDate.trim();
      if (trimmedReminder) {
        if (!isValidCalendarDate(trimmedReminder)) {
          setErrorMessage('Inserisci una data del prossimo promemoria valida (AAAA-MM-GG).');
          return;
        }
        if (trimmedReminder <= currentTodayRome) {
          setErrorMessage(
            'La data del prossimo promemoria deve essere successiva a oggi (riferimento Europe/Rome).'
          );
          return;
        }
        if (trimmedReminder <= trimmedContactDate) {
          setErrorMessage(
            'La data del prossimo promemoria deve essere successiva alla data del contatto.'
          );
          return;
        }
      }

      payload = {
        clientId: client.id,
        eventType: 'contact',
        channel,
        contactDate: trimmedContactDate,
        nextReminderDate: trimmedReminder || null,
        notes: trimmedNotes || null,
      };
    } else {
      const trimmedReminder = nextReminderDate.trim();
      if (!trimmedReminder) {
        setErrorMessage('Seleziona una data futura per rimandare il promemoria.');
        return;
      }
      if (!isValidCalendarDate(trimmedReminder)) {
        setErrorMessage('Inserisci una data valida in formato AAAA-MM-GG.');
        return;
      }
      if (trimmedReminder <= currentTodayRome) {
        setErrorMessage(
          'La data del promemoria deve essere futura rispetto a oggi (riferimento Europe/Rome).'
        );
        return;
      }

      payload = {
        clientId: client.id,
        eventType: 'snooze',
        nextReminderDate: trimmedReminder,
        notes: trimmedNotes || null,
      };
    }

    submitLockRef.current = true;
    setIsSaving(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : isContactMode
          ? 'Errore durante la registrazione del ricontatto.'
          : 'Errore durante il rinvio del promemoria.'
      );
    } finally {
      submitLockRef.current = false;
      setIsSaving(false);
    }
  };

  const defaultCooldownDate =
    isContactMode && isValidCalendarDate(contactDate.trim())
      ? addDays(contactDate.trim(), DEFAULT_CONTACT_COOLDOWN_DAYS)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recall-contact-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-teal-700 text-xs font-semibold mb-0.5">
              {isContactMode ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <CalendarClock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isContactMode ? 'Ricontatto effettuato' : 'Posticipa promemoria'}</span>
            </div>
            <h2
              id="recall-contact-modal-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              {isContactMode ? 'Registra ricontatto' : 'Rimanda promemoria'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {client.firstName} {client.lastName}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-40 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
            aria-label="Chiudi finestra"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleFormSubmit} noValidate className="p-6 space-y-4 overflow-y-auto">
          {errorMessage && (
            <div
              role="alert"
              className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {isContactMode && (
            <>
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-700">
                  Canale di contatto *
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {RECALL_CHANNEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isSaving}
                      onClick={() => setChannel(opt.id)}
                      className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        channel === opt.id
                          ? 'bg-teal-50 border-teal-700 text-teal-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="recall-contact-date"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Data del contatto *
                </label>
                <input
                  id="recall-contact-date"
                  type="date"
                  min={MIN_APPOINTMENT_DATE}
                  max={todayRome}
                  required
                  disabled={isSaving}
                  value={contactDate}
                  onChange={(e) => setContactDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="recall-next-reminder-date"
                className="block text-xs font-medium text-slate-700"
              >
                {isContactMode
                  ? 'Prossimo promemoria (facoltativo)'
                  : 'Nuova data promemoria *'}
              </label>
              {isContactMode && nextReminderDate && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setNextReminderDate('')}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer disabled:opacity-50"
                >
                  Rimuovi data
                </button>
              )}
            </div>
            <input
              id="recall-next-reminder-date"
              type="date"
              min={tomorrowRome}
              required={!isContactMode}
              disabled={isSaving}
              value={nextReminderDate}
              onChange={(e) => setNextReminderDate(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
            />

            <div className="flex flex-wrap gap-1.5 pt-1">
              {SNOOZE_PRESETS.map((days) => {
                const target = addDays(todayRome, days);
                const isSelected = Boolean(target && nextReminderDate === target);
                return (
                  <button
                    key={days}
                    type="button"
                    disabled={isSaving}
                    onClick={() => applyReminderPreset(days)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border font-mono tabular-nums transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-teal-50 border-teal-700 text-teal-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    +{days} gg
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed pt-0.5">
              {isContactMode
                ? defaultCooldownDate && !nextReminderDate
                  ? `Senza una data specifica, il cliente resterà nascosto da “Da ricontattare” per ${DEFAULT_CONTACT_COOLDOWN_DAYS} giorni (fino al ${formatDateIT(defaultCooldownDate)}).`
                  : `Il cliente ricomparirà a partire dalla data scelta solo se risulterà ancora in ritardo.`
                : 'Nessun messaggio verrà inviato e non verrà registrato alcun contatto. Il cliente ricomparirà alla data scelta se ancora in ritardo.'}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="recall-contact-notes"
                className="block text-xs font-medium text-slate-700"
              >
                Note (facoltative)
              </label>
              <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                {notes.length}/{MAX_RECALL_NOTE_LENGTH}
              </span>
            </div>
            <textarea
              id="recall-contact-notes"
              rows={3}
              maxLength={MAX_RECALL_NOTE_LENGTH}
              disabled={isSaving}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isContactMode
                  ? 'Es. Risposto su WhatsApp, preferisce essere richiamato la prossima settimana...'
                  : 'Es. Cliente in ferie, riproporre a inizio mese...'
              }
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 leading-relaxed focus:border-teal-700 focus:outline-none resize-y disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>

          {isContactMode && (
            <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 leading-relaxed">
              Questa azione salva soltanto lo storico del ricontatto: non invia alcun messaggio al
              cliente.
            </p>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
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
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Salvataggio...</span>
                </>
              ) : (
                <span>{isContactMode ? 'Salva ricontatto' : 'Salva rinvio'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
