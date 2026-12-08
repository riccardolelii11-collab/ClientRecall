import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { User, Session, AuthError } from '@supabase/supabase-js';
import {
  ensureSupabaseConfigLoaded,
  getSupabase,
  getSupabaseConfigStatus,
} from './supabaseClient';
import { translateAuthError } from './authErrors';

export type AuthCallbackNotice = {
  type: 'success' | 'info';
  message: string;
};

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  isConfigured: boolean;
  isEmailVerified: boolean;
  isPasswordRecovery: boolean;
  authUrlError: string | null;
  authCallbackNotice: AuthCallbackNotice | null;
  signIn: (email: string, password: string) => Promise<{ error: AuthError | Error | null }>;
  signUp: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ error: AuthError | Error | null; user: User | null; session: Session | null }>;
  resendVerificationEmail: (email: string) => Promise<{ error: AuthError | Error | null }>;
  signOut: () => Promise<void>;
  resetPasswordForEmail: (email: string) => Promise<{ error: AuthError | Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: AuthError | Error | null }>;
  updateEmail: (newEmail: string) => Promise<{ error: AuthError | Error | null }>;
  clearPasswordRecovery: () => void;
  clearAuthFeedback: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function getRedirectOrigin(): string | undefined {
  return typeof window !== 'undefined' ? window.location.origin : undefined;
}

function inspectAuthUrlParams(): {
  hasAuthCallbackParams: boolean;
  isRecoveryType: boolean;
  callbackNotice: AuthCallbackNotice | null;
  callbackError: string | null;
  shouldCleanUrlImmediately: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      hasAuthCallbackParams: false,
      isRecoveryType: false,
      callbackNotice: null,
      callbackError: null,
      shouldCleanUrlImmediately: false,
    };
  }

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const searchParams = new URLSearchParams(window.location.search);

  const error = hashParams.get('error') || searchParams.get('error');
  const errorCode = hashParams.get('error_code') || searchParams.get('error_code');
  const errorDesc =
    hashParams.get('error_description') || searchParams.get('error_description');

  const type = hashParams.get('type') || searchParams.get('type');
  const message = hashParams.get('message') || searchParams.get('message');
  const hasCode = searchParams.has('code');
  const hasAccessToken = hashParams.has('access_token');

  if (error || errorCode || errorDesc) {
    return {
      hasAuthCallbackParams: true,
      isRecoveryType: false,
      callbackNotice: null,
      callbackError: translateAuthError(errorDesc || errorCode || error),
      shouldCleanUrlImmediately: true,
    };
  }

  let callbackNotice: AuthCallbackNotice | null = null;
  if (type === 'signup' || type === 'email') {
    callbackNotice = {
      type: 'success',
      message: 'Email verificata con successo! Il tuo account è ora attivo.',
    };
  } else if (type === 'email_change') {
    callbackNotice = {
      type: 'success',
      message: 'Nuovo indirizzo email confermato e aggiornato con successo.',
    };
  } else if (message) {
    const lowerMsg = message.toLowerCase();
    if (lowerMsg.includes('other email') || lowerMsg.includes('confirmation link accepted')) {
      callbackNotice = {
        type: 'info',
        message:
          'Prima conferma completata. Ora clicca anche sul link inviato all’altro indirizzo email per finalizzare il cambio.',
      };
    } else {
      callbackNotice = {
        type: 'info',
        message: 'Conferma ricevuta correttamente.',
      };
    }
  }

  return {
    hasAuthCallbackParams: hasCode || hasAccessToken || Boolean(type) || Boolean(message),
    isRecoveryType: type === 'recovery',
    callbackNotice,
    callbackError: null,
    shouldCleanUrlImmediately: Boolean(message) && !hasCode && !hasAccessToken,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isConfigured, setIsConfigured] = useState<boolean>(
    getSupabaseConfigStatus().isConfigured
  );
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [authUrlError, setAuthUrlError] = useState<string | null>(null);
  const [authCallbackNotice, setAuthCallbackNotice] = useState<AuthCallbackNotice | null>(null);

  const hadSessionRef = useRef<boolean>(false);
  const manualSignOutRef = useRef<boolean>(false);

  useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | undefined;

    async function init() {
      const urlCheck = inspectAuthUrlParams();

      if (urlCheck.callbackError) {
        setAuthUrlError(urlCheck.callbackError);
      }
      if (urlCheck.callbackNotice) {
        setAuthCallbackNotice(urlCheck.callbackNotice);
      }
      if (urlCheck.isRecoveryType) {
        setIsPasswordRecovery(true);
      }
      if (urlCheck.shouldCleanUrlImmediately && typeof window !== 'undefined') {
        window.history.replaceState(null, '', window.location.pathname);
      }

      const configured = await ensureSupabaseConfigLoaded();
      if (!mounted) return;
      setIsConfigured(configured);

      const client = getSupabase();
      if (!client) {
        setUser(null);
        setSession(null);
        setIsLoading(false);
        return;
      }

      // Registra il listener PRIMA di getSession() così nessun evento (es. PASSWORD_RECOVERY) viene perso
      const {
        data: { subscription },
      } = client.auth.onAuthStateChange((event, currentSession) => {
        if (!mounted) return;

        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecovery(true);
          setAuthUrlError(null);
        }

        if (event === 'USER_UPDATED' && currentSession?.user) {
          setSession(currentSession);
          setUser(currentSession.user);
          return;
        }

        if (event === 'SIGNED_OUT') {
          if (hadSessionRef.current && !manualSignOutRef.current) {
            setAuthCallbackNotice({
              type: 'info',
              message: 'La tua sessione è scaduta. Effettua nuovamente l’accesso.',
            });
          }
          hadSessionRef.current = false;
          manualSignOutRef.current = false;
          setSession(null);
          setUser(null);
          setIsPasswordRecovery(false);
          setIsLoading(false);
          return;
        }

        if (currentSession) {
          hadSessionRef.current = true;
        }
        setSession(currentSession ?? null);
        setUser(currentSession?.user ?? null);
        setIsLoading(false);
      });

      unsubscribe = () => subscription.unsubscribe();

      const { data, error } = await client.auth.getSession();
      if (!mounted) return;

      if (error) {
        setAuthUrlError(translateAuthError(error));
        setSession(null);
        setUser(null);
        setIsLoading(false);
        return;
      }

      let activeSession = data.session ?? null;
      let activeUser = activeSession?.user ?? null;

      // Verifica autorevole della sessione lato Supabase (cattura token revocati/scaduti o email appena verificata)
      if (activeSession) {
        const { data: userData, error: userError } = await client.auth.getUser();
        if (!mounted) return;

        if (userError) {
          const msg = userError.message.toLowerCase();
          const isNetworkIssue =
            msg.includes('failed to fetch') ||
            msg.includes('network') ||
            msg.includes('load failed');

          if (!isNetworkIssue) {
            await client.auth.signOut().catch(() => {});
            activeSession = null;
            activeUser = null;
            hadSessionRef.current = false;
            setAuthCallbackNotice({
              type: 'info',
              message: 'La sessione non è più valida o è scaduta. Accedi nuovamente.',
            });
          }
        } else if (userData.user) {
          activeUser = userData.user;
          hadSessionRef.current = true;
        }
      }

      // Pulisci eventuali parametri di callback dall'URL dopo che Supabase li ha elaborati
      if (urlCheck.hasAuthCallbackParams && typeof window !== 'undefined') {
        window.history.replaceState(null, '', window.location.pathname);
      }

      setSession(activeSession);
      setUser(activeUser);
      setIsLoading(false);
    }

    init();

    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const isEmailVerified = Boolean(user && (user.email_confirmed_at || user.confirmed_at));

  const signIn = async (email: string, password: string) => {
    const client = getSupabase();
    if (!client) {
      return { error: new Error('Supabase non è configurato.') };
    }

    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        return { error };
      }

      if (data.session) {
        hadSessionRef.current = true;
      }
      setSession(data.session);
      setUser(data.user);
      setAuthUrlError(null);
      return { error: null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err : new Error('Errore durante l’accesso.') };
    }
  };

  const signUp = async (name: string, email: string, password: string) => {
    const client = getSupabase();
    if (!client) {
      return {
        error: new Error('Supabase non è configurato.'),
        user: null,
        session: null,
      };
    }

    try {
      const redirectTo = getRedirectOrigin();

      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: name.trim(),
          },
          emailRedirectTo: redirectTo,
        },
      });

      if (error) {
        return { error, user: null, session: null };
      }

      // Quando "Confirm email" è attivo in Supabase, un'email già registrata
      // restituisce un oggetto user con identities vuoto anziché un errore esplicito.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          error: new Error('User already registered'),
          user: null,
          session: null,
        };
      }

      if (data.session) {
        hadSessionRef.current = true;
        setSession(data.session);
        setUser(data.user);
      }

      return { error: null, user: data.user, session: data.session };
    } catch (err: unknown) {
      return {
        error: err instanceof Error ? err : new Error('Errore durante la registrazione.'),
        user: null,
        session: null,
      };
    }
  };

  const resendVerificationEmail = async (email: string) => {
    const client = getSupabase();
    if (!client) {
      return { error: new Error('Supabase non è configurato.') };
    }

    try {
      const redirectTo = getRedirectOrigin();
      const { error } = await client.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: redirectTo,
        },
      });
      return { error };
    } catch (err: unknown) {
      return {
        error:
          err instanceof Error
            ? err
            : new Error('Impossibile inviare nuovamente l’email di verifica.'),
      };
    }
  };

  const signOut = async () => {
    manualSignOutRef.current = true;
    hadSessionRef.current = false;
    const client = getSupabase();
    if (client) {
      await client.auth.signOut().catch(() => {});
    }
    setSession(null);
    setUser(null);
    setIsPasswordRecovery(false);
    setAuthUrlError(null);
    setAuthCallbackNotice(null);
  };

  const resetPasswordForEmail = async (email: string) => {
    const client = getSupabase();
    if (!client) {
      return { error: new Error('Supabase non è configurato.') };
    }

    try {
      const redirectTo = getRedirectOrigin();
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo,
      });
      return { error };
    } catch (err: unknown) {
      return {
        error: err instanceof Error ? err : new Error('Impossibile inviare il link di recupero.'),
      };
    }
  };

  const updatePassword = async (newPassword: string) => {
    const client = getSupabase();
    if (!client) {
      return { error: new Error('Supabase non è configurato.') };
    }

    try {
      const { data, error } = await client.auth.updateUser({ password: newPassword });
      if (!error) {
        if (data.user) {
          setUser(data.user);
        }
        setIsPasswordRecovery(false);
        setAuthCallbackNotice({
          type: 'success',
          message: 'Password aggiornata con successo.',
        });
      }
      return { error };
    } catch (err: unknown) {
      return {
        error: err instanceof Error ? err : new Error('Impossibile aggiornare la password.'),
      };
    }
  };

  const updateEmail = async (newEmail: string) => {
    const client = getSupabase();
    if (!client) {
      return { error: new Error('Supabase non è configurato.') };
    }

    try {
      const redirectTo = getRedirectOrigin();
      const { data, error } = await client.auth.updateUser(
        { email: newEmail.trim() },
        { emailRedirectTo: redirectTo }
      );
      if (!error && data.user) {
        setUser(data.user);
      }
      return { error };
    } catch (err: unknown) {
      return {
        error:
          err instanceof Error ? err : new Error('Impossibile avviare il cambio indirizzo email.'),
      };
    }
  };

  const clearPasswordRecovery = () => setIsPasswordRecovery(false);
  const clearAuthFeedback = () => {
    setAuthUrlError(null);
    setAuthCallbackNotice(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        isConfigured,
        isEmailVerified,
        isPasswordRecovery,
        authUrlError,
        authCallbackNotice,
        signIn,
        signUp,
        resendVerificationEmail,
        signOut,
        resetPasswordForEmail,
        updatePassword,
        updateEmail,
        clearPasswordRecovery,
        clearAuthFeedback,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve essere utilizzato all’interno di AuthProvider');
  }
  return context;
}
