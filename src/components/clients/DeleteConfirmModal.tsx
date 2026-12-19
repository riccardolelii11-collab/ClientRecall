import React, { useState, useEffect, useRef } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { Client } from '../../types';

interface DeleteConfirmModalProps {
  client: Client | null;
  onClose: () => void;
  onConfirm: (clientId: string) => Promise<void>;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  client,
  onClose,
  onConfirm,
}) => {
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    setErrorMessage(null);
    setIsDeleting(false);
    submitLockRef.current = false;
  }, [client?.id]);

  if (!client) return null;

  const handleClose = () => {
    if (isDeleting || submitLockRef.current) return;
    setErrorMessage(null);
    onClose();
  };

  const handleConfirm = async () => {
    if (isDeleting || submitLockRef.current) return;

    setErrorMessage(null);
    submitLockRef.current = true;
    setIsDeleting(true);

    try {
      await onConfirm(client.id);
      setErrorMessage(null);
      onClose();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Errore durante l’eliminazione del cliente.'
      );
    } finally {
      submitLockRef.current = false;
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-client-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="delete-client-title" className="text-base font-semibold text-slate-900">
            Elimina cliente
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={isDeleting}
            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-40 rounded-md cursor-pointer disabled:cursor-not-allowed"
            aria-label="Chiudi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <p className="text-sm text-slate-600 leading-relaxed">
            Vuoi eliminare definitivamente{' '}
            <strong className="text-slate-900">
              {client.firstName} {client.lastName}
            </strong>
            ? Verrà eliminata anche tutta la sua cronologia degli appuntamenti. L’operazione non può
            essere annullata.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isDeleting}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isDeleting}
              className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isDeleting ? 'Eliminazione...' : 'Elimina'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
