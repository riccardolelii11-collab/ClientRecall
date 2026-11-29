import React, { useState, useEffect } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { Client, ClientInput } from '../../types';
import { getLocalTodayString } from '../../services/recallEngine';

interface ClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (input: ClientInput, existingId?: string) => Promise<void>;
  clientToEdit?: Client | null;
}

const FREQUENCY_PRESETS = [7, 14, 21, 30, 60, 90];

export const ClientModal: React.FC<ClientModalProps> = ({
  isOpen,
  onClose,
  onSave,
  clientToEdit,
}) => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [service, setService] = useState('');
  const [lastAppointmentDate, setLastAppointmentDate] = useState(getLocalTodayString);
  const [usualFrequencyDays, setUsualFrequencyDays] = useState<number>(30);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage('');
    setIsSaving(false);

    if (clientToEdit) {
      setFirstName(clientToEdit.firstName);
      setLastName(clientToEdit.lastName);
      setPhone(clientToEdit.phone);
      setService(clientToEdit.service);
      setLastAppointmentDate(clientToEdit.lastAppointmentDate || getLocalTodayString());
      setUsualFrequencyDays(clientToEdit.usualFrequencyDays || 30);
    } else {
      setFirstName('');
      setLastName('');
      setPhone('');
      setService('');
      setLastAppointmentDate(getLocalTodayString());
      setUsualFrequencyDays(30);
    }
  }, [isOpen, clientToEdit]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!firstName.trim() || !lastName.trim()) {
      setErrorMessage('Inserisci sia il nome che il cognome del cliente.');
      return;
    }
    if (!service.trim()) {
      setErrorMessage('Inserisci il servizio svolto.');
      return;
    }
    if (!lastAppointmentDate) {
      setErrorMessage('Seleziona la data dell’ultimo appuntamento.');
      return;
    }
    if (!usualFrequencyDays || usualFrequencyDays < 1) {
      setErrorMessage('Inserisci una frequenza abituale di almeno 1 giorno.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave(
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim(),
          service: service.trim(),
          lastAppointmentDate,
          usualFrequencyDays: Number(usualFrequencyDays),
        },
        clientToEdit?.id
      );
      onClose();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Errore durante il salvataggio del cliente.'
      );
    } finally {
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
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="client-modal-title" className="text-base font-semibold text-slate-900">
            {clientToEdit ? 'Modifica cliente' : 'Nuovo cliente'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
            aria-label="Chiudi finestra"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="client-first-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Nome *
              </label>
              <input
                id="client-first-name"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Es. Marco"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="client-last-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Cognome *
              </label>
              <input
                id="client-last-name"
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Es. Rossi"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="client-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                Telefono
              </label>
              <input
                id="client-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Es. +39 340 1234567"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 font-mono tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="client-last-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                Ultimo appuntamento *
              </label>
              <input
                id="client-last-date"
                type="date"
                required
                value={lastAppointmentDate}
                onChange={(e) => setLastAppointmentDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="client-service" className="block text-xs font-medium text-slate-700 mb-1.5">
              Servizio *
            </label>
            <input
              id="client-service"
              type="text"
              required
              value={service}
              onChange={(e) => setService(e.target.value)}
              placeholder="Es. Taglio e barba, Pulizia viso, Seduta fisioterapica"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="client-frequency" className="block text-xs font-medium text-slate-700">
              Frequenza abituale (ogni quanti giorni torna) *
            </label>
            <div className="flex items-center gap-2">
              <input
                id="client-frequency"
                type="number"
                min={1}
                max={3650}
                required
                value={usualFrequencyDays}
                onChange={(e) => setUsualFrequencyDays(Number(e.target.value))}
                className="w-28 px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 font-mono tabular-nums focus:border-teal-700 focus:outline-none"
              />
              <span className="text-xs text-slate-500">giorni</span>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {FREQUENCY_PRESETS.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setUsualFrequencyDays(days)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer font-mono tabular-nums ${
                    usualFrequencyDays === days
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

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {isSaving ? 'Salvataggio...' : clientToEdit ? 'Salva modifiche' : 'Aggiungi cliente'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
