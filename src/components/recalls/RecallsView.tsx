import React, { useState, useEffect } from 'react';
import { Copy, Check, MessageSquare, RotateCcw, X } from 'lucide-react';
import { Client, MessageStyle, RecallCandidate } from '../../types';
import { buildPersonalizedMessage, formatDateIT } from '../../services/recallEngine';

interface RecallsViewProps {
  clients: Client[];
  candidates: RecallCandidate[];
  isLoading: boolean;
  userName?: string;
  onGoToClients: () => void;
  onShowToast: (title: string, message?: string, type?: 'success' | 'error' | 'info') => void;
}

const STYLE_LABELS: { id: MessageStyle; label: string }[] = [
  { id: 'cordiale', label: 'Cordiale' },
  { id: 'breve', label: 'Breve' },
  { id: 'diretto', label: 'Diretto' },
];

export const RecallsView: React.FC<RecallsViewProps> = ({
  clients,
  candidates,
  isLoading,
  userName,
  onGoToClients,
  onShowToast,
}) => {
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [messageStyle, setMessageStyle] = useState<MessageStyle>('cordiale');
  const [messageText, setMessageText] = useState('');
  const [isCopied, setIsCopied] = useState(false);

  const selectedCandidate =
    candidates.find((c) => c.client.id === selectedClientId) || null;

  useEffect(() => {
    if (selectedCandidate) {
      setMessageText(
        buildPersonalizedMessage(
          selectedCandidate.client,
          selectedCandidate.daysSinceLast,
          messageStyle,
          userName
        )
      );
      setIsCopied(false);
    }
  }, [selectedCandidate?.client.id, messageStyle, userName]);

  const handleSelectCandidate = (candidate: RecallCandidate) => {
    setSelectedClientId(candidate.client.id);
    setMessageText(
      buildPersonalizedMessage(
        candidate.client,
        candidate.daysSinceLast,
        messageStyle,
        userName
      )
    );
    setIsCopied(false);
  };

  const handleResetDraft = () => {
    if (!selectedCandidate) return;
    setMessageText(
      buildPersonalizedMessage(
        selectedCandidate.client,
        selectedCandidate.daysSinceLast,
        messageStyle,
        userName
      )
    );
    setIsCopied(false);
  };

  const handleCopyMessage = async () => {
    if (!messageText.trim()) return;
    try {
      await navigator.clipboard.writeText(messageText);
      setIsCopied(true);
      onShowToast(
        'Messaggio copiato',
        selectedCandidate
          ? `Pronto per essere incollato e inviato a ${selectedCandidate.client.firstName}.`
          : undefined
      );
      setTimeout(() => setIsCopied(false), 2500);
    } catch {
      onShowToast('Copia non riuscita', 'Seleziona il testo e copialo manualmente.', 'error');
    }
  };

  const composerContent = selectedCandidate ? (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            {selectedCandidate.client.firstName} {selectedCandidate.client.lastName}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            {selectedCandidate.client.phone || 'Nessun telefono'} · {selectedCandidate.client.service}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelectedClientId(null)}
          className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          aria-label="Chiudi pannello messaggio"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Style selector */}
      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-slate-700">Tono del messaggio</span>
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
          {STYLE_LABELS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMessageStyle(item.id)}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                messageStyle === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Editable textarea */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="recall-message-editor"
            className="block text-xs font-medium text-slate-700"
          >
            Testo personalizzato (modificabile)
          </label>
          <button
            type="button"
            onClick={handleResetDraft}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Ripristina</span>
          </button>
        </div>
        <textarea
          id="recall-message-editor"
          rows={7}
          value={messageText}
          onChange={(e) => {
            setMessageText(e.target.value);
            setIsCopied(false);
          }}
          className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 leading-relaxed focus:border-teal-700 focus:outline-none resize-y"
        />
      </div>

      <button
        type="button"
        onClick={handleCopyMessage}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
      >
        {isCopied ? (
          <>
            <Check className="w-4 h-4" />
            <span>Messaggio copiato</span>
          </>
        ) : (
          <>
            <Copy className="w-4 h-4" />
            <span>Copia messaggio</span>
          </>
        )}
      </button>
    </div>
  ) : null;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Clienti che hanno superato la loro frequenza abituale dall’ultimo appuntamento.
        </p>
        {!isLoading && candidates.length > 0 && (
          <p className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
            {candidates.length} {candidates.length === 1 ? 'cliente' : 'clienti'} da ricontattare
          </p>
        )}
      </div>

      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {[1, 2, 3].map((row) => (
            <div key={row} className="p-5 flex items-center justify-between gap-4 animate-pulse">
              <div className="space-y-2 flex-1">
                <div className="h-4 bg-slate-200 rounded w-44" />
                <div className="h-3 bg-slate-100 rounded w-64" />
              </div>
              <div className="h-9 bg-slate-100 rounded-lg w-32" />
            </div>
          ))}
        </div>
      ) : clients.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Nessun cliente in archivio</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            Inserisci i tuoi clienti nella sezione Clienti per individuare automaticamente chi non
            torna da troppo tempo.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToClients}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
            >
              Vai a Clienti
            </button>
          </div>
        </div>
      ) : candidates.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <h2 className="text-base font-semibold text-slate-900">
            Nessun cliente da ricontattare
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Tutti i clienti rientrano nella propria frequenza abituale rispetto all’ultimo
            appuntamento registrato.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Simple List */}
          <div
            className={`${
              selectedCandidate ? 'lg:col-span-7' : 'lg:col-span-12'
            } bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden`}
          >
            {candidates.map((item) => {
              const { client, daysSinceLast, overdueDays } = item;
              const isSelected = selectedCandidate?.client.id === client.id;
              const isHighOverdue = overdueDays >= Math.max(14, client.usualFrequencyDays);

              return (
                <div
                  key={client.id}
                  className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                    isSelected ? 'bg-teal-50/40' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {client.firstName} {client.lastName}
                      </h3>
                      {client.phone && (
                        <span className="text-xs text-slate-500 font-mono tabular-nums">
                          {client.phone}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                      <span>{client.service}</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        Ultimo: {formatDateIT(client.lastAppointmentDate)} ({daysSinceLast} gg fa)
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        Abituale: ogni {client.usualFrequencyDays} gg
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          isHighOverdue ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        +{overdueDays} gg oltre la frequenza
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelectCandidate(item)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-teal-700 text-white'
                        : 'bg-white border border-slate-200 text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Prepara messaggio</span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Desktop Side Composer */}
          {selectedCandidate && (
            <div className="hidden lg:block lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sticky top-24">
              {composerContent}
            </div>
          )}

          {/* Mobile / Tablet Composer Modal */}
          {selectedCandidate && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 lg:hidden"
              role="dialog"
              aria-modal="true"
            >
              <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 shadow-xl max-h-[90vh] overflow-y-auto">
                {composerContent}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
