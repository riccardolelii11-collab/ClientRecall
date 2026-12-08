import React, { useState, useEffect } from 'react';
import { X, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../services/authContext';
import { translateAuthError } from '../../services/authErrors';

interface ChangeEmailModalProps {
  isOpen: boolean;
  currentEmail?: string;
  onClose: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ChangeEmailModal: React.FC<ChangeEmailModalProps> = ({
  isOpen,
  currentEmail,
  onClose,
}) => {
  const { updateEmail } = useAuth();
  const [newEmail, setNewEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (isOpen) {
      setNewEmail('');
      setErrorMessage('');
      setSuccessMessage('');
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    const cleanEmail = newEmail.trim();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setErrorMessage('Inserisci un indirizzo email valido.');
      return;
    }

    if (currentEmail && cleanEmail.toLowerCase() === currentEmail.toLowerCase()) {
      setErrorMessage('Il nuovo indirizzo email coincide già con quello attuale.');
      return;
    }

    setIsSubmitting(true);
    const { error } = await updateEmail(cleanEmail);
    setIsSubmitting(false);

    if (error) {
      setErrorMessage(translateAuthError(error));
      return;
    }

    setSuccessMessage(
      `Abbiamo inviato un link di verifica a ${cleanEmail}. Se la modifica sicura dell’email è attiva su Supabase, conferma anche il link ricevuto sul tuo indirizzo attuale per completare il cambio.`
    );
    setNewEmail('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-email-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="change-email-title" className="text-base font-semibold text-slate-900">
            Cambia indirizzo email
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
            aria-label="Chiudi finestra"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="text-xs text-slate-600 space-y-1">
            <span className="block text-slate-500">Email attuale</span>
            <span className="font-mono text-slate-900 font-medium">
              {currentEmail || 'Non disponibile'}
            </span>
          </div>

          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-xs text-rose-800 leading-relaxed">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5 text-xs text-emerald-800 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          <div>
            <label htmlFor="new-email-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Nuovo indirizzo email
            </label>
            <input
              id="new-email-input"
              type="email"
              required
              autoComplete="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="nuova@studio.it"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Chiudi
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {isSubmitting ? 'Invio in corso...' : 'Invia verifica'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
