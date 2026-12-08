import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { AuthProvider, useAuth } from './services/authContext';
import { AuthScreen } from './components/auth/AuthScreen';
import { ChangeEmailModal } from './components/auth/ChangeEmailModal';
import { SupabaseSetupNotice } from './components/auth/SupabaseSetupNotice';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { ClientsView } from './components/clients/ClientsView';
import { RecallsView } from './components/recalls/RecallsView';
import { ToastContainer, ToastMessage } from './components/ui/Toast';
import { supabaseDataService, DatabaseSchemaError } from './services/supabaseDataService';
import { analyzeClientsForRecall } from './services/recallEngine';
import { Client, ClientInput, NavTab } from './types';

function Workspace() {
  const {
    user,
    isLoading: isAuthLoading,
    isConfigured,
    isEmailVerified,
    isPasswordRecovery,
    authCallbackNotice,
    authUrlError,
    clearAuthFeedback,
    signOut,
  } = useAuth();

  const [currentTab, setCurrentTab] = useState<NavTab>('clients');
  const [clients, setClients] = useState<Client[]>([]);
  const [isClientsLoading, setIsClientsLoading] = useState<boolean>(false);
  const [schemaMissing, setSchemaMissing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isChangeEmailOpen, setIsChangeEmailOpen] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback(
    (title: string, message?: string, type: 'success' | 'error' | 'info' = 'success') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const canAccessPrivateWorkspace = Boolean(user && isEmailVerified && !isPasswordRecovery);

  // Protezione rotte dirette: un utente non autenticato o non verificato viene sempre riportato su /
  useEffect(() => {
    if (isAuthLoading) return;
    if (!canAccessPrivateWorkspace && typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
  }, [isAuthLoading, canAccessPrivateWorkspace]);

  // Mostra eventuali notifiche di verifica email / cambio email quando l'utente entra
  useEffect(() => {
    if (!canAccessPrivateWorkspace) return;
    if (authUrlError) {
      showToast('Verifica collegamento', authUrlError, 'error');
      clearAuthFeedback();
    } else if (authCallbackNotice) {
      showToast(
        authCallbackNotice.type === 'success' ? 'Conferma completata' : 'Aggiornamento account',
        authCallbackNotice.message,
        authCallbackNotice.type
      );
      clearAuthFeedback();
    }
  }, [canAccessPrivateWorkspace, authUrlError, authCallbackNotice, clearAuthFeedback, showToast]);

  const loadClients = useCallback(async () => {
    if (!user || !isEmailVerified) {
      setClients([]);
      return;
    }

    setIsClientsLoading(true);
    setSchemaMissing(false);
    setLoadError(null);

    try {
      const rows = await supabaseDataService.getClients(user.id);
      setClients(rows);
    } catch (err: unknown) {
      if (err instanceof DatabaseSchemaError) {
        setSchemaMissing(true);
      } else {
        setLoadError(
          err instanceof Error ? err.message : 'Errore nel caricamento dei clienti.'
        );
      }
    } finally {
      setIsClientsLoading(false);
    }
  }, [user, isEmailVerified]);

  useEffect(() => {
    if (canAccessPrivateWorkspace) {
      loadClients();
    } else {
      setClients([]);
      setSchemaMissing(false);
      setLoadError(null);
      setIsChangeEmailOpen(false);
      setIsCreateModalOpen(false);
    }
  }, [canAccessPrivateWorkspace, loadClients]);

  const recallCandidates = useMemo(() => {
    return analyzeClientsForRecall(clients);
  }, [clients]);

  const handleCreateClient = async (input: ClientInput) => {
    if (!user) return;
    const created = await supabaseDataService.createClient(user.id, input);
    setClients((prev) =>
      [...prev, created].sort((a, b) =>
        `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
      )
    );
    showToast('Cliente aggiunto', `${created.firstName} ${created.lastName} salvato.`);
  };

  const handleUpdateClient = async (clientId: string, input: ClientInput) => {
    if (!user) return;
    const updated = await supabaseDataService.updateClient(user.id, clientId, input);
    setClients((prev) =>
      prev
        .map((c) => (c.id === clientId ? updated : c))
        .sort((a, b) =>
          `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
        )
    );
    showToast('Modifiche salvate', `${updated.firstName} ${updated.lastName} aggiornato.`);
  };

  const handleDeleteClient = async (clientId: string) => {
    if (!user) return;
    await supabaseDataService.deleteClient(user.id, clientId);
    setClients((prev) => prev.filter((c) => c.id !== clientId));
    showToast('Cliente eliminato');
  };

  const handleSignOut = async () => {
    setClients([]);
    setCurrentTab('clients');
    setIsChangeEmailOpen(false);
    setIsCreateModalOpen(false);
    await signOut();
  };

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center space-y-2">
          <p className="text-base font-bold text-slate-900">ClientRecall</p>
          <p className="text-xs text-slate-500">Verifica sessione in corso...</p>
        </div>
      </div>
    );
  }

  if (!isConfigured) {
    return <SupabaseSetupNotice />;
  }

  if (!canAccessPrivateWorkspace) {
    return <AuthScreen />;
  }

  const userName =
    typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : undefined;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        recallCount={recallCandidates.length}
        clientsCount={clients.length}
        userName={userName}
        userEmail={user?.email}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onOpenChangeEmail={() => setIsChangeEmailOpen(true)}
        onSignOut={handleSignOut}
      />

      <div className="md:pl-60 flex flex-col min-h-screen">
        <Header
          currentTab={currentTab}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onOpenNewClient={() => setIsCreateModalOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-8">
          {currentTab === 'clients' && (
            <ClientsView
              clients={clients}
              isLoading={isClientsLoading}
              schemaMissing={schemaMissing}
              loadError={loadError}
              onRetryLoad={loadClients}
              onCreateClient={handleCreateClient}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={handleDeleteClient}
              isCreateModalOpen={isCreateModalOpen}
              setIsCreateModalOpen={setIsCreateModalOpen}
            />
          )}

          {currentTab === 'recalls' && (
            <RecallsView
              clients={clients}
              candidates={recallCandidates}
              isLoading={isClientsLoading}
              userName={userName}
              onGoToClients={() => setCurrentTab('clients')}
              onShowToast={showToast}
            />
          )}
        </main>
      </div>

      <ChangeEmailModal
        isOpen={isChangeEmailOpen}
        currentEmail={user?.email}
        onClose={() => setIsChangeEmailOpen(false)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Workspace />
    </AuthProvider>
  );
}
