import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AuthProvider, useAuth } from './services/authContext';
import { AuthScreen } from './components/auth/AuthScreen';
import { ChangeEmailModal } from './components/auth/ChangeEmailModal';
import { SupabaseSetupNotice } from './components/auth/SupabaseSetupNotice';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { ClientsView } from './components/clients/ClientsView';
import { RecallsView } from './components/recalls/RecallsView';
import { ProfileView } from './components/profile/ProfileView';
import { WelcomeProfileBanner } from './components/profile/WelcomeProfileBanner';
import { ToastContainer, ToastMessage } from './components/ui/Toast';
import { supabaseDataService, DatabaseSchemaError } from './services/supabaseDataService';
import { profileService } from './services/profileService';
import { analyzeClientsForRecall } from './services/recallEngine';
import {
  Client,
  ClientCreateInput,
  ClientDetailsInput,
  NavTab,
  ProfessionalProfile,
  ProfessionalProfileInput,
} from './types';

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
  const [professionalProfile, setProfessionalProfile] = useState<ProfessionalProfile | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState<boolean>(false);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isChangeEmailOpen, setIsChangeEmailOpen] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const activeUserIdRef = useRef<string | null>(null);
  const clientsRequestIdRef = useRef<number>(0);
  const profileRequestIdRef = useRef<number>(0);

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
  const authenticatedUserId = canAccessPrivateWorkspace && user ? user.id : null;

  // Aggiornamento sincrono per chiudere la finestra prima dell'esecuzione degli effect
  activeUserIdRef.current = authenticatedUserId;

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
    if (!authenticatedUserId) {
      clientsRequestIdRef.current += 1;
      setClients([]);
      setSchemaMissing(false);
      setLoadError(null);
      setIsClientsLoading(false);
      return;
    }

    const targetUserId = authenticatedUserId;
    const requestId = ++clientsRequestIdRef.current;

    setIsClientsLoading(true);
    setSchemaMissing(false);
    setLoadError(null);

    try {
      const rows = await supabaseDataService.getClients(targetUserId);
      if (
        requestId !== clientsRequestIdRef.current ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      setClients(rows);
    } catch (err: unknown) {
      if (
        requestId !== clientsRequestIdRef.current ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      if (err instanceof DatabaseSchemaError) {
        setSchemaMissing(true);
      } else {
        setLoadError(
          err instanceof Error ? err.message : 'Errore nel caricamento dei clienti.'
        );
      }
    } finally {
      if (
        requestId === clientsRequestIdRef.current &&
        activeUserIdRef.current === targetUserId
      ) {
        setIsClientsLoading(false);
      }
    }
  }, [authenticatedUserId]);

  const loadProfile = useCallback(async () => {
    if (!authenticatedUserId) {
      profileRequestIdRef.current += 1;
      setProfessionalProfile(null);
      setProfileLoadError(null);
      setIsProfileLoading(false);
      return;
    }

    const targetUserId = authenticatedUserId;
    const requestId = ++profileRequestIdRef.current;

    setIsProfileLoading(true);
    setProfileLoadError(null);

    try {
      const loadedProfile = await profileService.getProfile(targetUserId);
      if (
        requestId !== profileRequestIdRef.current ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      setProfessionalProfile(loadedProfile);
    } catch (err: unknown) {
      if (
        requestId !== profileRequestIdRef.current ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      setProfileLoadError(
        err instanceof Error
          ? err.message
          : 'Errore nel caricamento del profilo professionale.'
      );
    } finally {
      if (
        requestId === profileRequestIdRef.current &&
        activeUserIdRef.current === targetUserId
      ) {
        setIsProfileLoading(false);
      }
    }
  }, [authenticatedUserId]);

  useEffect(() => {
    if (authenticatedUserId) {
      loadClients();
      loadProfile();
    } else {
      clientsRequestIdRef.current += 1;
      profileRequestIdRef.current += 1;
      setClients([]);
      setIsClientsLoading(false);
      setSchemaMissing(false);
      setLoadError(null);
      setProfessionalProfile(null);
      setProfileLoadError(null);
      setIsProfileLoading(false);
      setCurrentTab('clients');
      setIsChangeEmailOpen(false);
      setIsCreateModalOpen(false);
    }
  }, [authenticatedUserId, loadClients, loadProfile]);

  const recallCandidates = useMemo(() => {
    return analyzeClientsForRecall(clients);
  }, [clients]);

  const isProfileComplete = useMemo(() => {
    if (!professionalProfile) return false;
    return Boolean(
      professionalProfile.businessName.trim() &&
        professionalProfile.firstName.trim() &&
        professionalProfile.lastName.trim() &&
        professionalProfile.replyToEmail?.trim()
    );
  }, [professionalProfile]);

  const handleCreateClient = async (input: ClientCreateInput) => {
    if (!authenticatedUserId) {
      throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
    }

    const targetUserId = authenticatedUserId;
    const created = await supabaseDataService.createClientWithAppointment(targetUserId, input);
    if (activeUserIdRef.current !== targetUserId) {
      return;
    }

    setClients((prev) =>
      [...prev, created].sort((a, b) =>
        `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
      )
    );
    showToast('Cliente aggiunto', `${created.firstName} ${created.lastName} salvato.`);
  };

  const handleUpdateClient = async (clientId: string, input: ClientDetailsInput) => {
    if (!authenticatedUserId) {
      throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
    }

    const targetUserId = authenticatedUserId;
    const updated = await supabaseDataService.updateClientDetails(targetUserId, clientId, input);
    if (activeUserIdRef.current !== targetUserId) {
      return;
    }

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
    if (!authenticatedUserId) {
      throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
    }

    const targetUserId = authenticatedUserId;
    await supabaseDataService.deleteClient(targetUserId, clientId);
    if (activeUserIdRef.current !== targetUserId) {
      return;
    }

    setClients((prev) => prev.filter((c) => c.id !== clientId));
    showToast('Cliente eliminato');
  };

  const handleRefreshClient = useCallback(
    async (clientId: string) => {
      if (!authenticatedUserId) {
        throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
      }

      const targetUserId = authenticatedUserId;
      const requestVersion = clientsRequestIdRef.current;

      try {
        const refreshed = await supabaseDataService.getClientById(targetUserId, clientId);
        if (
          activeUserIdRef.current !== targetUserId ||
          clientsRequestIdRef.current !== requestVersion
        ) {
          return;
        }

        setClients((prev) => {
          const exists = prev.some((c) => c.id === refreshed.id);
          const next = exists
            ? prev.map((c) => (c.id === refreshed.id ? refreshed : c))
            : [...prev, refreshed];
          return next.sort((a, b) =>
            `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
          );
        });
      } catch (err: unknown) {
        if (
          activeUserIdRef.current !== targetUserId ||
          clientsRequestIdRef.current !== requestVersion
        ) {
          return;
        }

        if (
          err instanceof Error &&
          err.message.toLowerCase().includes('cliente non trovato')
        ) {
          setClients((prev) => prev.filter((c) => c.id !== clientId));
        }

        throw err;
      }
    },
    [authenticatedUserId]
  );

  const handleSaveProfile = async (input: ProfessionalProfileInput) => {
    if (!authenticatedUserId) {
      throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
    }

    const targetUserId = authenticatedUserId;
    const requestId = ++profileRequestIdRef.current;

    const saved = await profileService.upsertProfile(targetUserId, input);
    if (
      requestId !== profileRequestIdRef.current ||
      activeUserIdRef.current !== targetUserId
    ) {
      return;
    }

    setProfessionalProfile(saved);
    setProfileLoadError(null);
    showToast(
      'Profilo aggiornato',
      'I dati del tuo profilo professionale sono stati salvati.'
    );
  };

  const handleDismissWelcome = async () => {
    if (!authenticatedUserId) {
      throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
    }

    const targetUserId = authenticatedUserId;
    const requestId = ++profileRequestIdRef.current;

    const updated = await profileService.dismissWelcome(targetUserId);
    if (
      requestId !== profileRequestIdRef.current ||
      activeUserIdRef.current !== targetUserId
    ) {
      return;
    }

    setProfessionalProfile(updated);
    setProfileLoadError(null);
  };

  const handleSignOut = async () => {
    activeUserIdRef.current = null;
    clientsRequestIdRef.current += 1;
    profileRequestIdRef.current += 1;
    setClients([]);
    setIsClientsLoading(false);
    setSchemaMissing(false);
    setLoadError(null);
    setProfessionalProfile(null);
    setProfileLoadError(null);
    setIsProfileLoading(false);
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

  const authUserName =
    typeof user?.user_metadata?.full_name === 'string'
      ? user.user_metadata.full_name.trim()
      : '';
  const profileFullName = [professionalProfile?.firstName, professionalProfile?.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');
  const sidebarUserName = profileFullName || authUserName || undefined;

  const showWelcomeBanner =
    !isProfileLoading &&
    !profileLoadError &&
    currentTab !== 'profile' &&
    !professionalProfile?.welcomeDismissed &&
    !isProfileComplete;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        recallCount={recallCandidates.length}
        clientsCount={clients.length}
        userName={sidebarUserName}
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
          {showWelcomeBanner && (
            <div className="max-w-5xl mx-auto mb-5">
              <WelcomeProfileBanner
                onCompleteProfile={() => setCurrentTab('profile')}
                onDismiss={handleDismissWelcome}
              />
            </div>
          )}

          {currentTab === 'clients' && (
            <ClientsView
              userId={authenticatedUserId}
              clients={clients}
              isLoading={isClientsLoading}
              schemaMissing={schemaMissing}
              loadError={loadError}
              onRetryLoad={loadClients}
              onCreateClient={handleCreateClient}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={handleDeleteClient}
              onRefreshClient={handleRefreshClient}
              onShowToast={showToast}
              isCreateModalOpen={isCreateModalOpen}
              setIsCreateModalOpen={setIsCreateModalOpen}
            />
          )}

          {currentTab === 'recalls' && (
            <RecallsView
              clients={clients}
              candidates={recallCandidates}
              isLoading={isClientsLoading}
              userName={authUserName || undefined}
              onGoToClients={() => setCurrentTab('clients')}
              onShowToast={showToast}
            />
          )}

          {currentTab === 'profile' && (
            <ProfileView
              profile={professionalProfile}
              loading={isProfileLoading}
              loadError={profileLoadError}
              onRetryLoad={loadProfile}
              fallbackEmail={user?.email}
              onSave={handleSaveProfile}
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
