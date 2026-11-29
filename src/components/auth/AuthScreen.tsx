import React, { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../services/authContext';

type AuthMode = 'login' | 'register' | 'forgot_password' | 'update_password';

export const AuthScreen: React.FC = () => {
  const {
    signIn,
    signUp,
    resetPasswordForEmail,
    updatePassword,
    isPasswordRecovery,
    clearPasswordRecovery,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>(isPasswordRecovery ? 'update_password' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (isPasswordRecovery) {
      setMode('update_password');
    }
  }, [isPasswordRecovery]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage('');
    setSuccessMessage('');
  };

  const translateAuthError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const msg = raw.toLowerCase();

    if (msg.includes('invalid login credentials') || msg.includes('invalid credentials')) {
      return 'Email o password non corretti. Controlla i dati e riprova.';
    }
    if (msg.includes('user already registered') || msg.includes('already exists')) {
      return 'Esiste già un account con questa email. Prova ad accedere.';
    }
    if (msg.includes('password should be at least') || msg.includes('weak password')) {
      return 'La password deve contenere almeno 6 caratteri.';
    }
    if (msg.includes('email not confirmed')) {
      return 'Devi confermare la tua email tramite il link ricevuto prima di poter accedere.';
    }
    if (msg.includes('rate limit')) {
      return 'Troppi tentativi ravvicinati. Attendi qualche minuto prima di riprovare.';
    }
    if (msg.includes('network') || msg.includes('failed to fetch')) {
      return 'Impossibile contattare Supabase. Verifica la connessione di rete.';
    }

    return raw || 'Si è verificato un errore imprevisto. Riprova tra poco.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (mode === 'login') {
      if (!email.trim() || !password) {
        setErrorMessage('Inserisci email e password.');
        return;
      }

      setIsSubmitting(true);
      const { error } = await signIn(email, password);
      setIsSubmitting(false);

      if (error) {
        setErrorMessage(translateAuthError(error));
      }
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setErrorMessage('Inserisci il tuo nome.');
        return;
      }
      if (!email.trim()) {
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
      const { error, session } = await signUp(name, email, password);
      setIsSubmitting(false);

      if (error) {
        setErrorMessage(translateAuthError(error));
        return;
      }

      if (!session) {
        setSuccessMessage(
          'Registrazione completata! Controlla la tua casella email e clicca sul link di conferma per attivare l’account.'
        );
        setPassword('');
        setConfirmPassword('');
      }
      return;
    }

    if (mode === 'forgot_password') {
      if (!email.trim()) {
        setErrorMessage('Inserisci l’indirizzo email del tuo account.');
        return;
      }

      setIsSubmitting(true);
      const { error } = await resetPasswordForEmail(email);
      setIsSubmitting(false);

      if (error) {
        setErrorMessage(translateAuthError(error));
      } else {
        setSuccessMessage(
          'Ti abbiamo inviato un’email con le istruzioni per reimpostare la password.'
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
        setSuccessMessage('Password aggiornata con successo.');
        clearPasswordRecovery();
        setMode('login');
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        {/* Header wordmark */}
        <div className="text-center space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">ClientRecall</h1>
          <p className="text-sm text-slate-500">
            Gestione clienti e promemoria di ritorno per professionisti
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          {(mode === 'login' || mode === 'register') && (
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 text-sm font-medium rounded-md transition-colors ${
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
                className={`py-2 text-sm font-medium rounded-md transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Registrati
              </button>
            </div>
          )}

          {mode === 'forgot_password' && (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Torna all’accesso</span>
              </button>
              <h2 className="text-lg font-semibold text-slate-900">Recupera password</h2>
              <p className="text-xs text-slate-500">
                Inserisci la tua email per ricevere il link di ripristino.
              </p>
            </div>
          )}

          {mode === 'update_password' && (
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-900">Imposta nuova password</h2>
              <p className="text-xs text-slate-500">
                Scegli una nuova password di almeno 6 caratteri per il tuo account.
              </p>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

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
                      className="text-xs text-teal-700 hover:text-teal-800 font-medium"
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
          </form>
        </div>

        <p className="text-center text-xs text-slate-400">
          Ogni account ha i propri dati privati protetti tramite Supabase RLS.
        </p>
      </div>
    </div>
  );
};
