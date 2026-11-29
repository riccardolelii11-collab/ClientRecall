import React, { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle2, ArrowLeft, Users, Clock } from 'lucide-react';
import { useAuth } from '../../services/authContext';

type AuthMode = 'login' | 'register' | 'forgot_password' | 'update_password';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  const [needsSupabaseEmailToggle, setNeedsSupabaseEmailToggle] = useState(false);

  useEffect(() => {
    if (isPasswordRecovery) {
      setMode('update_password');
    }
  }, [isPasswordRecovery]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage('');
    setSuccessMessage('');
    setNeedsSupabaseEmailToggle(false);
  };

  const translateAuthError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const msg = raw.toLowerCase();

    if (msg.includes('invalid login credentials') || msg.includes('invalid credentials')) {
      return 'Email o password non corretti. Controlla i dati inseriti e riprova.';
    }
    if (msg.includes('user already registered') || msg.includes('already exists')) {
      return 'Esiste già un account registrato con questa email. Vai su Accedi per entrare.';
    }
    if (msg.includes('unable to validate email') || msg.includes('invalid email')) {
      return 'L’indirizzo email inserito non è valido.';
    }
    if (msg.includes('password should be at least') || msg.includes('weak password')) {
      return 'La password deve contenere almeno 6 caratteri.';
    }
    if (msg.includes('email not confirmed')) {
      setNeedsSupabaseEmailToggle(true);
      return 'Questo account risulta in attesa di conferma email su Supabase.';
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
    setNeedsSupabaseEmailToggle(false);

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
      const { error, session } = await signUp(name, email, password);
      setIsSubmitting(false);

      if (error) {
        setErrorMessage(translateAuthError(error));
        return;
      }

      // Se Supabase ha "Confirm email" disattivato, `session` è subito presente e l'utente entra immediatamente.
      // Se `session` è null, significa che su Supabase è ancora attiva l'opzione server-side "Confirm email".
      if (!session) {
        setNeedsSupabaseEmailToggle(true);
        setPassword('');
        setConfirmPassword('');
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
          'Se l’indirizzo è registrato, riceverai un’email con il link per reimpostare la password.'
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
        setSuccessMessage('Password aggiornata con successo. Ora puoi accedere.');
        clearPasswordRecovery();
        setMode('login');
      }
    }
  };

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
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-xs text-rose-800 leading-relaxed">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {needsSupabaseEmailToggle && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg space-y-1.5 text-xs text-amber-950 leading-relaxed">
                <p className="font-semibold">
                  Disattiva la conferma email su Supabase per entrare subito:
                </p>
                <p>
                  Nel tuo progetto Supabase vai su{' '}
                  <strong>Authentication → Providers → Email</strong>, disattiva{' '}
                  <strong>Confirm email</strong> e clicca <strong>Save</strong>. Poi riprova ad
                  accedere o registrarti con una nuova email.
                </p>
              </div>
            )}

            {successMessage && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5 text-xs text-emerald-800 leading-relaxed">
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
            </form>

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
