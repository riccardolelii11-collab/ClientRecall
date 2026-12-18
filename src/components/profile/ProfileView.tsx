import React, { useState, useEffect } from 'react';
import {
  Building2,
  User,
  Mail,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Save,
} from 'lucide-react';
import { ProfessionalProfile, ProfessionalProfileInput } from '../../types';

const REPLY_TO_EMAIL_REGEX = /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]{2,}$/;

export interface ProfileViewProps {
  profile: ProfessionalProfile | null;
  loading?: boolean;
  loadError?: string | null;
  onRetryLoad?: () => void;
  fallbackEmail?: string;
  onSave: (input: ProfessionalProfileInput) => Promise<void>;
}

function normalizeSingleLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  loading = false,
  loadError = null,
  onRetryLoad,
  fallbackEmail,
  onSave,
}) => {
  const [businessName, setBusinessName] = useState<string>(profile?.businessName ?? '');
  const [firstName, setFirstName] = useState<string>(profile?.firstName ?? '');
  const [lastName, setLastName] = useState<string>(profile?.lastName ?? '');
  const [replyToEmail, setReplyToEmail] = useState<string>(profile?.replyToEmail ?? '');

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  useEffect(() => {
    if (profile) {
      setBusinessName(profile.businessName ?? '');
      setFirstName(profile.firstName ?? '');
      setLastName(profile.lastName ?? '');
      setReplyToEmail(profile.replyToEmail ?? '');
    } else {
      setBusinessName('');
      setFirstName('');
      setLastName('');
      setReplyToEmail('');
    }
  }, [profile]);

  const clearFeedback = () => {
    if (saveError) setSaveError(null);
    if (saveSuccess) setSaveSuccess(false);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving) return;

    setSaveError(null);
    setSaveSuccess(false);

    const cleanedBusinessName = normalizeSingleLine(businessName);
    const cleanedFirstName = normalizeSingleLine(firstName);
    const cleanedLastName = normalizeSingleLine(lastName);
    const cleanedReplyToEmail = replyToEmail.trim();

    if (cleanedBusinessName.length > 120) {
      setSaveError('Il nome dell’attività non può superare 120 caratteri.');
      return;
    }

    if (cleanedFirstName.length > 80) {
      setSaveError('Il nome non può superare 80 caratteri.');
      return;
    }

    if (cleanedLastName.length > 80) {
      setSaveError('Il cognome non può superare 80 caratteri.');
      return;
    }

    if (
      cleanedReplyToEmail &&
      (cleanedReplyToEmail.length > 254 ||
        /[\r\n]/.test(cleanedReplyToEmail) ||
        !REPLY_TO_EMAIL_REGEX.test(cleanedReplyToEmail))
    ) {
      setSaveError('Inserisci un indirizzo email valido per le risposte dei clienti.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        businessName: cleanedBusinessName,
        firstName: cleanedFirstName,
        lastName: cleanedLastName,
        replyToEmail: cleanedReplyToEmail || null,
      });
      setBusinessName(cleanedBusinessName);
      setFirstName(cleanedFirstName);
      setLastName(cleanedLastName);
      setReplyToEmail(cleanedReplyToEmail);
      setSaveSuccess(true);
    } catch (err: unknown) {
      setSaveSuccess(false);
      setSaveError(
        err instanceof Error && err.message
          ? err.message
          : 'Impossibile salvare il profilo professionale. Riprova tra poco.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const isProfileEmpty =
    !profile ||
    (!profile.businessName.trim() &&
      !profile.firstName.trim() &&
      !profile.lastName.trim() &&
      !profile.replyToEmail);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Gestisci i dati della tua attività e i riferimenti professionali mostrati ai clienti.
        </p>
      </div>

      {loadError && (
        <div
          role="alert"
          className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-4 text-sm text-rose-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
          {onRetryLoad && (
            <button
              type="button"
              onClick={onRetryLoad}
              className="px-3 py-1.5 text-xs font-semibold text-rose-800 bg-white border border-rose-200 rounded-lg hover:bg-rose-100/50 whitespace-nowrap cursor-pointer"
            >
              Riprova
            </button>
          )}
        </div>
      )}

      {loading && !profile ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6 animate-pulse">
          <div className="space-y-3">
            <div className="h-4 bg-slate-200 rounded w-40" />
            <div className="h-10 bg-slate-100 rounded-lg w-full" />
          </div>
          <div className="border-t border-slate-200 pt-6 space-y-4">
            <div className="h-4 bg-slate-200 rounded w-44" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="h-10 bg-slate-100 rounded-lg" />
              <div className="h-10 bg-slate-100 rounded-lg" />
            </div>
            <div className="h-10 bg-slate-100 rounded-lg w-full" />
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          {isProfileEmpty && (
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200">
              <p className="text-xs font-medium text-slate-700">
                Profilo ancora da completare
              </p>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Inserisci i dati della tua attività e il tuo nominativo per personalizzare i
                contatti verso i clienti.
              </p>
            </div>
          )}

          {/* Sezione 1: Dati dell'attività */}
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">Dati dell’attività</h2>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-business-name"
                className="block text-xs font-medium text-slate-700"
              >
                Nome dell’attività
              </label>
              <input
                id="profile-business-name"
                name="businessName"
                type="text"
                maxLength={120}
                disabled={isSaving}
                value={businessName}
                onChange={(e) => {
                  setBusinessName(e.target.value);
                  clearFeedback();
                }}
                placeholder="Es. Studio Bianchi, Salone Aurora, Centro Benessere"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
              <p className="text-xs text-slate-500">
                Il nome commerciale o dello studio con cui ti presenti ai clienti.
              </p>
            </div>
          </div>

          {/* Sezione 2: Dati professionali */}
          <div className="p-6 border-t border-slate-200 space-y-4">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-teal-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">Dati professionali</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-first-name"
                  className="block text-xs font-medium text-slate-700"
                >
                  Nome
                </label>
                <input
                  id="profile-first-name"
                  name="firstName"
                  type="text"
                  maxLength={80}
                  disabled={isSaving}
                  value={firstName}
                  onChange={(e) => {
                    setFirstName(e.target.value);
                    clearFeedback();
                  }}
                  placeholder="Es. Marco"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-last-name"
                  className="block text-xs font-medium text-slate-700"
                >
                  Cognome
                </label>
                <input
                  id="profile-last-name"
                  name="lastName"
                  type="text"
                  maxLength={80}
                  disabled={isSaving}
                  value={lastName}
                  onChange={(e) => {
                    setLastName(e.target.value);
                    clearFeedback();
                  }}
                  placeholder="Es. Rossi"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-reply-to-email"
                className="block text-xs font-medium text-slate-700"
              >
                Email di risposta
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="profile-reply-to-email"
                  name="replyToEmail"
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  disabled={isSaving}
                  value={replyToEmail}
                  onChange={(e) => {
                    setReplyToEmail(e.target.value);
                    clearFeedback();
                  }}
                  placeholder={fallbackEmail || 'contatti@tuaattivita.it'}
                  className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Indirizzo su cui desideri ricevere le risposte dei clienti.
                {fallbackEmail
                  ? ` Se lasciato vuoto verrà usata l’email dell’account (${fallbackEmail}).`
                  : ' Se lasciato vuoto verrà usata l’email associata al tuo account.'}
              </p>
            </div>
          </div>

          {/* Feedback e azione di salvataggio */}
          <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-200 space-y-3">
            {saveError && (
              <div
                role="alert"
                className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{saveError}</span>
              </div>
            )}

            {saveSuccess && (
              <div
                role="status"
                className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2 text-xs text-emerald-900"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>Modifiche al profilo professionale salvate correttamente.</span>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-3">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Salvataggio...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Salva modifiche</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
