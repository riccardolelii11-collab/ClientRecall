import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Users,
  Clock,
  MailCheck,
  Info,
} from 'lucide-react';
import { useAuth } from '../../services/authContext';
import { isEmailNotConfirmedError, translateAuthError } from '../../services/authErrors';

type AuthMode = 'login' | 'register' | 'verify_email' | 'forgot_password' | 'update_password';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AuthScreen: React.FC = () => {
  const {
    user,
    isEmailVerified,
    signIn,
    signUp,
    signOut,
    resendVerificationEmail,
    resetPasswordForEmail,
    updatePassword,
    isPasswordRecovery,
    authUrlError,
    authCallbackNotice,
    clearPasswordRecovery,
    clearAuthFeedback,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>(() => {
    if (isPasswordRecovery) return 'update_password';
    if (user && !isEmailVerified) return 'verify_email';
    return 'login';
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState(() => user?.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState(() => user?.email || '');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [canResendFromLogin, setCanResendFromLogin] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (isPasswordRecovery) {
      setMode('update_password');
      setErrorMessage('');
      setSuccessMessage('');
    } else if (user && !isEmailVerified) {
      setPendingVerificationEmail(user.email || '');
      setMode('verify_email');
    }
  }, [isPasswordRecovery, user, isEmailVerified]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage('');
    setSuccessMessage('');
    setCanResendFromLogin(false);
    clearAuthFeedback();
  };

  const handleResendVerification = async (targetEmail: string) => {
    const cleanEmail = targetEmail.trim();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setErrorMessage('Inserisci un indirizzo email valido per reinviare la verifica.');
      return;
    }

    setIsResending(true);
    setErrorMessage('');
    setSuccessMessage('');
    const { error } = await resendVerificationEmail(cleanEmail);
    setIsResending(false);

    if (error) {
      setErrorMessage(translateAuthError(error));
    } else {
      setSuccessMessage(
        `Abbiamo inviato un nuovo link di verifica a ${cleanEmail}. Controlla anche la cartella Spam.`
      );
      setCanResendFromLogin(false);
    }
  };

  const handleCancelRecovery = async () => {
    clearPasswordRecovery();
    await signOut();
    setPassword('');
    setConfirmPassword('');
    switchMode('login');
  };

  const handleBackFromVerify = async () => {
    if (user) {
      await signOut();
    }
    switchMode('login');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    setCanResendFromLogin(false);
    clearAuthFeedback();

    if (mode === 'login') {
      if (!EMAIL_REGEX.test(email.trim())) {
        setErrorMessage('Inserisci un indirizzo email valido.');
        return;
      }
      if (!password) {
        setErrorMessage('Inserisci la password.');
        return;
      }

      setIsSubmitting(true);
      const { error } = await signIn(email, password);
      setIsSubmitting(false);

      if (error) {
        if (isEmailNotConfirmedError(error)) {
          setPendingVerificationEmail(email.trim());
          setCanResendFromLogin(true);
        }
        setErrorMessage(translateAuthError(error));
      }
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setErrorMessage('Inserisci il tuo nome.');
        return;
      }
      if (!EMAIL_REGEX.test(email.trim())) {
        setErrorMessage('Inserisci un indirizzo email valido.');
        return;
      }
      if (password.length < 6) {
        setErrorMessage('La password deve avere almeno 6 caratteri.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Le due password non coincidono.');
        return;
      }

      setIsSubmitting(true);
      const { error, session, user: createdUser } = await signUp(name, email, password);
      setIsSubmitting(false);

      if (error) {
        setErrorMessage(translateAuthError(error));
        return;
      }

      const createdConfirmed = Boolean(
        createdUser && (createdUser.email_confirmed_at || createdUser.confirmed_at)
      );

      if (!session || !createdConfirmed) {
        setPendingVerificationEmail(email.trim());
        setPassword('');
        setConfirmPassword('');
        setMode('verify_email');
        setSuccessMessage(
          `Abbiamo inviato un link di verifica a ${email.trim()}. Apri l’email ricevuta e conferma il tuo indirizzo prima di accedere.`
        );
      }
      return;
    }

    if (mode === 'forgot_password') {
      if (!EMAIL_REGEX.test(email.trim())) {
        setErrorMessage('Inserisci un indirizzo email valido.');
        return;
      }

      setIsSubmitting(true);
      const { error } = await resetPasswordForEmail(email);
      setIsSubmitting(false);

      if (error) {
        setErrorMessage(translateAuthError(error));
      } else {
        setSuccessMessage(
          'Se l’indirizzo è registrato, riceverai un’email con il link sicuro per reimpostare la password.'
        );
      }
      return;
    }

    if (mode === 'update_password') {
      if (password.length < 6) {
        setErrorMessage('La nuova password deve avere almeno 6 caratteri.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Le due password non coincidono.');
        return;
      }

      setIsSubmitting(true);
      const { error } = await updatePassword(password);
      setIsSubmitting(false);

      if (error) {
        setErrorMessage(translateAuthError(error));
      } else {
        setPassword('');
        setConfirmPassword('');
        setSuccessMessage('Password aggiornata con successo. Ora puoi accedere.');
        clearPasswordRecovery();
        setMode('login');
      }
    }
  };

  const displayedError = errorMessage || authUrlError || '';
  const displayedNotice = !displayedError && !successMessage ? authCallbackNotice : null;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4 sm:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left: Brand & Core Capabilities */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <span className="text-sm font-bold tracking-tight text-teal-800 block">
              ClientRecall
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight text-balance">
              Non perdere di vista i tuoi clienti abituali.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-lg">
              Uno strumento essenziale e ordinato per tenere traccia dei tuoi clienti e ricontattarli
              al momento giusto.
            </p>
          </div>

          <div className="space-y-4 pt-2 border-t border-slate-200">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-teal-700 shrink-0 mt-0.5">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  1. Rubrica Clienti Privata
                </h2>
                <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                  Aggiungi, modifica ed elimina i tuoi clienti con nome, cognome, telefono, servizio
                  e data dell’ultimo appuntamento, salvati sul tuo account personale.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-teal-700 shrink-0 mt-0.5">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  2. Ricontatto Costante dei Clienti
                </h2>
                <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                  Individua subito chi non torna da più tempo rispetto alla propria frequenza
                  abituale e prepara un messaggio personalizzato da modificare e copiare.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Auth Card */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto lg:ml-auto">
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            {(mode === 'login' || mode === 'register') && (
              <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Accedi
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Registrati
                </button>
              </div>
            )}

            {mode === 'verify_email' && (
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-lg bg-teal-50 border border-teal-200/70 flex items-center justify-center text-teal-700">
                  <MailCheck className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-semibold text-slate-900">Verifica il tuo indirizzo email</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Prima di accedere a ClientRecall è necessario confermare l’indirizzo email{' '}
                  {pendingVerificationEmail ? (
                    <strong className="text-slate-900">{pendingVerificationEmail}</strong>
                  ) : (
                    'registrato'
                  )}
                  . Apri l’email ricevuta e clicca sul link di verifica.
                </p>
              </div>
            )}

            {mode === 'forgot_password' && (
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Torna all’accesso</span>
                </button>
                <h2 className="text-lg font-semibold text-slate-900">Recupera password</h2>
                <p className="text-xs text-slate-500">
                  Inserisci la tua email per ricevere il link sicuro di reimpostazione.
                </p>
              </div>
            )}

            {mode === 'update_password' && (
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-slate-900">Imposta nuova password</h2>
                <p className="text-xs text-slate-500">
                  Inserisci e conferma la nuova password di almeno 6 caratteri per completare il
                  ripristino.
                </p>
              </div>
            )}

            {displayedError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-2 text-xs text-rose-800 leading-relaxed">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{displayedError}</span>
                </div>
                {canResendFromLogin && pendingVerificationEmail && (
                  <button
                    type="button"
                    disabled={isResending}
                    onClick={() => handleResendVerification(pendingVerificationEmail)}
                    className="ml-6 text-xs font-semibold text-rose-900 underline hover:text-rose-700 disabled:opacity-60 cursor-pointer"
                  >
                    {isResending ? 'Invio in corso...' : 'Reinvia email di verifica'}
                  </button>
                )}
              </div>
            )}

            {successMessage && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5 text-xs text-emerald-800 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            {displayedNotice && (
              <div
                className={`p-3 border rounded-lg flex items-start gap-2.5 text-xs leading-relaxed ${
                  displayedNotice.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                {displayedNotice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                )}
                <span>{displayedNotice.message}</span>
              </div>
            )}

            {mode === 'verify_email' ? (
              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  disabled={isResending || !pendingVerificationEmail}
                  onClick={() => handleResendVerification(pendingVerificationEmail)}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {isResending ? 'Invio in corso...' : 'Reinvia email di verifica'}
                </button>

                <button
                  type="button"
                  onClick={handleBackFromVerify}
                  className="w-full py-2.5 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  Torna all’accesso
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Nome
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Es. Marco Rossi"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                )}

                {mode !== 'update_password' && (
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Email
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nome@studio.it"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                )}

                {mode !== 'forgot_password' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-medium text-slate-700"
                      >
                        {mode === 'update_password' ? 'Nuova password' : 'Password'}
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot_password')}
                          className="text-xs text-teal-700 hover:text-teal-800 font-medium cursor-pointer"
                        >
                          Password dimenticata?
                        </button>
                      )}
                    </div>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                )}

                {(mode === 'register' || mode === 'update_password') && (
                  <div>
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Conferma password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type="password"
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {isSubmitting
                    ? 'Attendere...'
                    : mode === 'login'
                    ? 'Accedi'
                    : mode === 'register'
                    ? 'Crea account'
                    : mode === 'forgot_password'
                    ? 'Invia link di recupero'
                    : 'Salva nuova password'}
                </button>

                {mode === 'update_password' && (
                  <button
                    type="button"
                    onClick={handleCancelRecovery}
                    className="w-full py-2 px-4 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                  >
                    Annulla e torna all’accesso
                  </button>
                )}
              </form>
            )}

            {mode === 'login' && (
              <p className="text-center text-xs text-slate-500">
                Non hai ancora un account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="text-teal-700 hover:text-teal-800 font-semibold cursor-pointer"
                >
                  Registrati
                </button>
              </p>
            )}

            {mode === 'register' && (
              <p className="text-center text-xs text-slate-500">
                Hai già un account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-teal-700 hover:text-teal-800 font-semibold cursor-pointer"
                >
                  Accedi
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
