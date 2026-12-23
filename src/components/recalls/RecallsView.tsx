import React, { useState, useEffect, useRef } from 'react';
import {
  Copy,
  Check,
  MessageSquare,
  RotateCcw,
  X,
  Mail,
  Send,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { Client, MessageStyle, RecallCandidate } from '../../types';
import { buildPersonalizedMessage, formatDateIT } from '../../services/recallEngine';
import {
  generateEmailIdempotencyKey,
  isValidEmailAddress,
  sendRecallEmail,
} from '../../services/emailRecallService';

interface RecallsViewProps {
  clients: Client[];
  candidates: RecallCandidate[];
  isLoading: boolean;
  isHistoryLoading?: boolean;
  historyLoadError?: string | null;
  onRetryHistory?: () => void;
  userName?: string;
  onGoToClients: () => void;
  onShowToast: (title: string, message?: string, type?: 'success' | 'error' | 'info') => void;
}

const STYLE_LABELS: { id: MessageStyle; label: string }[] = [
  { id: 'cordiale', label: 'Cordiale' },
  { id: 'breve', label: 'Breve' },
  { id: 'diretto', label: 'Diretto' },
];

function buildDefaultEmailSubject(service: string): string {
  const cleaned = service.trim();
  return cleaned
    ? `Promemoria per il tuo prossimo appuntamento – ${cleaned}`
    : 'Promemoria per il tuo prossimo appuntamento';
}

function formatTimeIT(isoTimestamp: string): string {
  try {
    return new Intl.DateTimeFormat('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Rome',
    }).format(new Date(isoTimestamp));
  } catch {
    return '';
  }
}

function formatOverdueLabel(overdueDays: number): string {
  return overdueDays === 1
    ? 'In ritardo di 1 giorno'
    : `In ritardo di ${overdueDays} gg`;
}

export const RecallsView: React.FC<RecallsViewProps> = ({
  clients,
  candidates,
  isLoading,
  isHistoryLoading = false,
  historyLoadError = null,
  onRetryHistory,
  userName,
  onGoToClients,
  onShowToast,
}) => {
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [messageStyle, setMessageStyle] = useState<MessageStyle>('cordiale');
  const [messageText, setMessageText] = useState('');
  const [isCopied, setIsCopied] = useState(false);

  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [lastSendSuccess, setLastSendSuccess] = useState<{
    emailId: string;
    sentAt: string;
    toEmail: string;
  } | null>(null);

  const sendingLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateEmailIdempotencyKey());

  const selectedCandidate =
    candidates.find((c) => c.client.id === selectedClientId) || null;

  // Reset completo dei dati di invio ogni volta che cambia il cliente selezionato
  useEffect(() => {
    if (selectedCandidate) {
      setRecipientEmail('');
      setEmailSubject(buildDefaultEmailSubject(selectedCandidate.lastService));
      setConsentConfirmed(false);
      setSendError(null);
      setLastSendSuccess(null);
      idempotencyKeyRef.current = generateEmailIdempotencyKey();
    } else {
      setRecipientEmail('');
      setEmailSubject('');
      setConsentConfirmed(false);
      setSendError(null);
      setLastSendSuccess(null);
    }
  }, [selectedCandidate?.client.id]);

  // Rigenera la bozza del testo quando cambia il cliente, il tono o i dati dell'ultima visita
  useEffect(() => {
    if (selectedCandidate) {
      setMessageText(
        buildPersonalizedMessage(
          selectedCandidate.client,
          selectedCandidate.daysSinceLast,
          messageStyle,
          userName,
          selectedCandidate.lastService
        )
      );
      setIsCopied(false);
      setSendError(null);
      idempotencyKeyRef.current = generateEmailIdempotencyKey();
    }
  }, [
    selectedCandidate?.client.id,
    selectedCandidate?.lastAppointmentDate,
    selectedCandidate?.lastService,
    selectedCandidate?.daysSinceLast,
    messageStyle,
    userName,
  ]);

  const handleSelectCandidate = (candidate: RecallCandidate) => {
    if (isSending) return;
    setSelectedClientId(candidate.client.id);
    setMessageText(
      buildPersonalizedMessage(
        candidate.client,
        candidate.daysSinceLast,
        messageStyle,
        userName,
        candidate.lastService
      )
    );
    setEmailSubject(buildDefaultEmailSubject(candidate.lastService));
    setRecipientEmail('');
    setConsentConfirmed(false);
    setIsCopied(false);
    setSendError(null);
    setLastSendSuccess(null);
    idempotencyKeyRef.current = generateEmailIdempotencyKey();
  };

  const handleCloseComposer = () => {
    if (isSending) return;
    setSelectedClientId(null);
    setRecipientEmail('');
    setEmailSubject('');
    setConsentConfirmed(false);
    setSendError(null);
    setLastSendSuccess(null);
  };

  const handleResetDraft = () => {
    if (!selectedCandidate || isSending) return;
    setMessageText(
      buildPersonalizedMessage(
        selectedCandidate.client,
        selectedCandidate.daysSinceLast,
        messageStyle,
        userName,
        selectedCandidate.lastService
      )
    );
    setEmailSubject(buildDefaultEmailSubject(selectedCandidate.lastService));
    setIsCopied(false);
    setSendError(null);
    idempotencyKeyRef.current = generateEmailIdempotencyKey();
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

  const handleSendEmail = async () => {
    if (!selectedCandidate || isSending || sendingLockRef.current) {
      return;
    }

    const trimmedEmail = recipientEmail.trim();
    const trimmedSubject = emailSubject.trim();
    const trimmedMessage = messageText.trim();

    if (!isValidEmailAddress(trimmedEmail)) {
      setSendError('Inserisci un indirizzo email valido per il cliente.');
      return;
    }

    if (!trimmedSubject || trimmedSubject.length > 200 || /[\r\n]/.test(trimmedSubject)) {
      setSendError('Inserisci un oggetto email valido (massimo 200 caratteri, su una riga).');
      return;
    }

    if (!trimmedMessage || trimmedMessage.length > 5000) {
      setSendError('Il testo del messaggio è obbligatorio (massimo 5000 caratteri).');
      return;
    }

    if (!consentConfirmed) {
      setSendError(
        'Conferma la casella di autorizzazione prima di procedere con l’invio dell’email.'
      );
      return;
    }

    sendingLockRef.current = true;
    setIsSending(true);
    setSendError(null);
    setLastSendSuccess(null);

    try {
      const result = await sendRecallEmail({
        clientId: selectedCandidate.client.id,
        toEmail: trimmedEmail,
        subject: trimmedSubject,
        message: trimmedMessage,
        consentConfirmed: true,
        idempotencyKey: idempotencyKeyRef.current,
      });

      if (!result.success) {
        const errMsg = result.error || 'Impossibile inviare l’email in questo momento.';
        setSendError(errMsg);
        onShowToast('Invio email non riuscito', errMsg, 'error');
        return;
      }

      setLastSendSuccess({
        emailId: result.emailId || '',
        sentAt: result.sentAt || new Date().toISOString(),
        toEmail: trimmedEmail,
      });
      // Richiede di inserire nuovamente destinatario e conferma in caso di eventuale invio successivo
      setRecipientEmail('');
      setConsentConfirmed(false);
      idempotencyKeyRef.current = generateEmailIdempotencyKey();

      onShowToast(
        'Richiesta di invio accettata da Resend',
        `Richiesta presa in carico per ${trimmedEmail}. La presa in carico non garantisce la consegna al destinatario.`,
        'success'
      );
    } finally {
      sendingLockRef.current = false;
      setIsSending(false);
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
            {selectedCandidate.client.phone || 'Nessun telefono'} ·{' '}
            {selectedCandidate.lastService || 'Servizio non indicato'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Previsto: {formatDateIT(selectedCandidate.expectedReturnDate)} ·{' '}
            <span className="font-semibold text-amber-700">
              {formatOverdueLabel(selectedCandidate.overdueDays)}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={handleCloseComposer}
          disabled={isSending}
          className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-40 rounded-lg"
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
              disabled={isSending}
              onClick={() => setMessageStyle(item.id)}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed ${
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

      {/* Recipient Email (obbligatoria, non salvata in DB né localStorage) */}
      <div className="space-y-1.5">
        <label
          htmlFor="recall-recipient-email"
          className="block text-xs font-medium text-slate-700"
        >
          Email del cliente *
        </label>
        <div className="relative">
          <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="recall-recipient-email"
            type="email"
            autoComplete="off"
            disabled={isSending}
            value={recipientEmail}
            onChange={(e) => {
              setRecipientEmail(e.target.value);
              setSendError(null);
              if (lastSendSuccess) setLastSendSuccess(null);
              idempotencyKeyRef.current = generateEmailIdempotencyKey();
            }}
            placeholder="nome@esempio.it"
            className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50"
          />
        </div>
      </div>

      {/* Editable Email Subject */}
      <div className="space-y-1.5">
        <label
          htmlFor="recall-email-subject"
          className="block text-xs font-medium text-slate-700"
        >
          Oggetto email *
        </label>
        <input
          id="recall-email-subject"
          type="text"
          maxLength={200}
          disabled={isSending}
          value={emailSubject}
          onChange={(e) => {
            setEmailSubject(e.target.value);
            setSendError(null);
            idempotencyKeyRef.current = generateEmailIdempotencyKey();
          }}
          placeholder="Oggetto del messaggio"
          className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50"
        />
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
            disabled={isSending}
            onClick={handleResetDraft}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Ripristina</span>
          </button>
        </div>
        <textarea
          id="recall-message-editor"
          rows={6}
          disabled={isSending}
          value={messageText}
          onChange={(e) => {
            setMessageText(e.target.value);
            setIsCopied(false);
            setSendError(null);
            idempotencyKeyRef.current = generateEmailIdempotencyKey();
          }}
          className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 leading-relaxed focus:border-teal-700 focus:outline-none resize-y disabled:bg-slate-50"
        />
      </div>

      {/* Mandatory authorization confirmation checkbox */}
      <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
        <input
          type="checkbox"
          disabled={isSending}
          checked={consentConfirmed}
          onChange={(e) => {
            setConsentConfirmed(e.target.checked);
            setSendError(null);
          }}
          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700 shrink-0 cursor-pointer"
        />
        <span className="text-xs text-slate-700 leading-relaxed">
          Confermo di avere l&apos;autorizzazione necessaria per contattare questo cliente via email.
        </span>
      </label>

      {sendError && (
        <div
          role="alert"
          className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{sendError}</span>
        </div>
      )}

      {lastSendSuccess && (
        <div
          role="status"
          className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2 text-xs text-emerald-900"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Richiesta di invio accettata da Resend per {lastSendSuccess.toEmail}
              {formatTimeIT(lastSendSuccess.sentAt)
                ? ` alle ${formatTimeIT(lastSendSuccess.sentAt)}`
                : ''}
            </p>
            <p className="text-[11px] text-emerald-800 leading-relaxed">
              La presa in carico da parte di Resend non garantisce la consegna nella casella del
              destinatario.
            </p>
            {lastSendSuccess.emailId && (
              <p className="text-[11px] text-emerald-700 font-mono">
                ID richiesta Resend: {lastSendSuccess.emailId}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Actions: Send Email + Copy Message */}
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          disabled={isSending}
          onClick={handleSendEmail}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
        >
          {isSending ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Invio in corso...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>Invia email</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={isSending}
          onClick={handleCopyMessage}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
        >
          {isCopied ? (
            <>
              <Check className="w-4 h-4 text-emerald-700" />
              <span>Copiato</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>Copia messaggio</span>
            </>
          )}
        </button>
      </div>
    </div>
  ) : null;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Clienti che hanno superato la data prevista di ritorno (calcolata sulla media storica se
          presenti almeno 3 visite distinte, altrimenti sulla frequenza abituale).
        </p>
        {!isLoading && candidates.length > 0 && (
          <p className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
            {candidates.length} {candidates.length === 1 ? 'cliente' : 'clienti'} da ricontattare
          </p>
        )}
      </div>

      {historyLoadError && (
        <div
          role="alert"
          className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Storico appuntamenti non disponibile temporaneamente ({historyLoadError}). Il calcolo
              sta usando la frequenza abituale di ciascun cliente come riferimento.
            </span>
          </div>
          {onRetryHistory && (
            <button
              type="button"
              disabled={isHistoryLoading}
              onClick={onRetryHistory}
              className="px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100/60 disabled:opacity-60 whitespace-nowrap self-start sm:self-auto cursor-pointer disabled:cursor-not-allowed"
            >
              {isHistoryLoading ? 'Aggiornamento...' : 'Riprova'}
            </button>
          )}
        </div>
      )}

      {!historyLoadError && isHistoryLoading && !isLoading && clients.length > 0 && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />
          <span>Aggiornamento storico appuntamenti per il calcolo delle medie di ritorno...</span>
        </div>
      )}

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
            Tutti i clienti rientrano nella data prevista di ritorno rispetto all’ultimo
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
              const {
                client,
                lastAppointmentDate,
                lastService,
                daysSinceLast,
                effectiveFrequencyDays,
                frequencySource,
                validVisitsCount,
                expectedReturnDate,
                overdueDays,
              } = item;
              const isSelected = selectedCandidate?.client.id === client.id;
              const isHighOverdue = overdueDays >= Math.max(14, effectiveFrequencyDays);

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
                      <span>{lastService || 'Servizio non indicato'}</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        Ultimo: {formatDateIT(lastAppointmentDate)} ({daysSinceLast} gg fa)
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        {frequencySource === 'history'
                          ? `Media storico: ogni ${effectiveFrequencyDays} gg (${validVisitsCount} visite)`
                          : `Abituale: ogni ${effectiveFrequencyDays} gg`}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        Previsto: {formatDateIT(expectedReturnDate)}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          isHighOverdue ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        {formatOverdueLabel(overdueDays)}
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
