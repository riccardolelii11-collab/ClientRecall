import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Session, AuthError } from '@supabase/supabase-js';
import {
  ensureSupabaseConfigLoaded,
  getSupabase,
  getSupabaseConfigStatus,
} from './supabaseClient';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  isConfigured: boolean;
  isPasswordRecovery: boolean;
  signIn: (email: string, password: string) => Promise<{ error: AuthError | Error | null }>;
  signUp: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ error: AuthError | Error | null; user: User | null; session: Session | null }>;
  signOut: () => Promise<void>;
  resetPasswordForEmail: (email: string) => Promise<{ error: AuthError | Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: AuthError | Error | null }>;
  clearPasswordRecovery: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isConfigured, setIsConfigured] = useState<boolean>(
    getSupabaseConfigStatus().isConfigured
  );
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | undefined;

    async function init() {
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

      const { data, error } = await client.auth.getSession();
      if (!mounted) return;
      if (error) {
        console.warn('Errore recupero sessione Supabase:', error.message);
      }
      setSession(data.session ?? null);
      setUser(data.session?.user ?? null);
      setIsLoading(false);

      const {
        data: { subscription },
      } = client.auth.onAuthStateChange((event, currentSession) => {
        if (!mounted) return;
        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecovery(true);
        }
        setSession(currentSession ?? null);
        setUser(currentSession?.user ?? null);
        setIsLoading(false);
      });

      unsubscribe = () => subscription.unsubscribe();
    }

    init();

    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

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

      setSession(data.session);
      setUser(data.user);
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
      const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;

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

  const signOut = async () => {
    const client = getSupabase();
    if (client) {
      await client.auth.signOut();
    }
    setSession(null);
    setUser(null);
    setIsPasswordRecovery(false);
  };

  const resetPasswordForEmail = async (email: string) => {
    const client = getSupabase();
    if (!client) {
      return { error: new Error('Supabase non è configurato.') };
    }

    try {
      const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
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
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (!error) {
        setIsPasswordRecovery(false);
      }
      return { error };
    } catch (err: unknown) {
      return {
        error: err instanceof Error ? err : new Error('Impossibile aggiornare la password.'),
      };
    }
  };

  const clearPasswordRecovery = () => setIsPasswordRecovery(false);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        isConfigured,
        isPasswordRecovery,
        signIn,
        signUp,
        signOut,
        resetPasswordForEmail,
        updatePassword,
        clearPasswordRecovery,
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
