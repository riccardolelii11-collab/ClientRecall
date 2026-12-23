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
import { appointmentService } from './services/appointmentService';
import { profileService } from './services/profileService';
import {
  evaluateClientsForRecall,
  groupAppointmentsByClientId,
  selectRecallCandidates,
} from './services/recallEngine';
import {
  groupRecallContactsByClientId,
  partitionRecallCandidatesBySuppression,
  recallContactService,
  sortRecallContactsDesc,
} from './services/recallContactService';
import {
  Appointment,
  Client,
  ClientCreateInput,
  ClientDetailsInput,
  ClientRecallInsight,
  NavTab,
  ProfessionalProfile,
  ProfessionalProfileInput,
  RecallContact,
  RecallContactCreateInput,
  RecallContactUpdateInput,
} from './types';
import { ImportExecutionSummary } from './types/import';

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
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [recallContacts, setRecallContacts] = useState<RecallContact[]>([]);
  const [isClientsLoading, setIsClientsLoading] = useState<boolean>(false);
  const [isAppointmentsLoading, setIsAppointmentsLoading] = useState<boolean>(false);
  const [isRecallContactsLoading, setIsRecallContactsLoading] = useState<boolean>(false);
  const [appointmentsLoadError, setAppointmentsLoadError] = useState<string | null>(null);
  const [recallContactsLoadError, setRecallContactsLoadError] = useState<string | null>(null);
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
  const appointmentsRequestIdRef = useRef<number>(0);
  const recallContactsRequestIdRef = useRef<number>(0);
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

  const loadAppointments = useCallback(async () => {
    if (!authenticatedUserId) {
      appointmentsRequestIdRef.current += 1;
      setAppointments([]);
      setAppointmentsLoadError(null);
      setIsAppointmentsLoading(false);
      return;
    }

    const targetUserId = authenticatedUserId;
    const requestId = ++appointmentsRequestIdRef.current;

    setIsAppointmentsLoading(true);
    setAppointmentsLoadError(null);

    try {
      const rows = await appointmentService.getAppointmentsByUser(targetUserId);
      if (
        requestId !== appointmentsRequestIdRef.current ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      setAppointments(rows);
    } catch (err: unknown) {
      if (
        requestId !== appointmentsRequestIdRef.current ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      setAppointmentsLoadError(
        err instanceof Error
          ? err.message
          : 'Errore nel caricamento dello storico appuntamenti.'
      );
    } finally {
      if (
        requestId === appointmentsRequestIdRef.current &&
        activeUserIdRef.current === targetUserId
      ) {
        setIsAppointmentsLoading(false);
      }
    }
  }, [authenticatedUserId]);

  const loadRecallContacts = useCallback(async () => {
    if (!authenticatedUserId) {
      recallContactsRequestIdRef.current += 1;
      setRecallContacts([]);
      setRecallContactsLoadError(null);
      setIsRecallContactsLoading(false);
      return;
    }

    const targetUserId = authenticatedUserId;
    const requestId = ++recallContactsRequestIdRef.current;

    setIsRecallContactsLoading(true);
    setRecallContactsLoadError(null);

    try {
      const rows = await recallContactService.getRecallContactsByUser();
      if (
        requestId !== recallContactsRequestIdRef.current ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      setRecallContacts(rows);
    } catch (err: unknown) {
      if (
        requestId !== recallContactsRequestIdRef.current ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      setRecallContactsLoadError(
        err instanceof Error
          ? err.message
          : 'Errore nel caricamento dello storico dei ricontatti.'
      );
    } finally {
      if (
        requestId === recallContactsRequestIdRef.current &&
        activeUserIdRef.current === targetUserId
      ) {
        setIsRecallContactsLoading(false);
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
      loadAppointments();
      loadRecallContacts();
      loadProfile();
    } else {
      clientsRequestIdRef.current += 1;
      appointmentsRequestIdRef.current += 1;
      recallContactsRequestIdRef.current += 1;
      profileRequestIdRef.current += 1;
      setClients([]);
      setAppointments([]);
      setRecallContacts([]);
      setIsClientsLoading(false);
      setIsAppointmentsLoading(false);
      setIsRecallContactsLoading(false);
      setAppointmentsLoadError(null);
      setRecallContactsLoadError(null);
      setSchemaMissing(false);
      setLoadError(null);
      setProfessionalProfile(null);
      setProfileLoadError(null);
      setIsProfileLoading(false);
      setCurrentTab('clients');
      setIsChangeEmailOpen(false);
      setIsCreateModalOpen(false);
    }
  }, [authenticatedUserId, loadClients, loadAppointments, loadRecallContacts, loadProfile]);

  const appointmentsByClient = useMemo(
    () => groupAppointmentsByClientId(appointments),
    [appointments]
  );

  const recallInsights = useMemo(
    () => evaluateClientsForRecall(clients, appointmentsByClient),
    [clients, appointmentsByClient]
  );

  const recallInsightsByClientId = useMemo(() => {
    const map = new Map<string, ClientRecallInsight>();
    for (const insight of recallInsights) {
      map.set(insight.client.id, insight);
    }
    return map;
  }, [recallInsights]);

  const recallCandidates = useMemo(
    () => selectRecallCandidates(recallInsights),
    [recallInsights]
  );

  // Fail-open sulla visibilità: in caso di errore caricamento ricontatti non nascondere clienti in ritardo
  const recallContactsByClient = useMemo(
    () =>
      recallContactsLoadError
        ? new Map<string, RecallContact[]>()
        : groupRecallContactsByClientId(recallContacts),
    [recallContacts, recallContactsLoadError]
  );

  const {
    activeCandidates: activeRecallCandidates,
    suppressedCandidates: suppressedRecallCandidates,
  } = useMemo(
    () =>
      partitionRecallCandidatesBySuppression(
        recallCandidates,
        recallContactsByClient
      ),
    [recallCandidates, recallContactsByClient]
  );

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
    const appointmentsRequestVersion = appointmentsRequestIdRef.current;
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

    // Sincronizza la prima visita reale appena creata dalla RPC senza bloccare il salvataggio
    try {
      const createdAppointments = await appointmentService.getAppointmentsByClient(
        targetUserId,
        created.id
      );
      if (
        activeUserIdRef.current === targetUserId &&
        appointmentsRequestIdRef.current === appointmentsRequestVersion
      ) {
        setAppointments((prev) => [
          ...prev.filter((a) => a.clientId !== created.id),
          ...createdAppointments,
        ]);
      }
    } catch {
      // Il cliente è già salvato; lo storico verrà ricaricato al prossimo refresh o apertura cronologia
    }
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
    setAppointments((prev) => prev.filter((a) => a.clientId !== clientId));
    setRecallContacts((prev) => prev.filter((rc) => rc.clientId !== clientId));
    showToast('Cliente eliminato');
  };

  const handleRefreshClient = useCallback(
    async (clientId: string) => {
      if (!authenticatedUserId) {
        throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
      }

      const targetUserId = authenticatedUserId;
      const requestVersion = clientsRequestIdRef.current;
      const appointmentsRequestVersion = appointmentsRequestIdRef.current;

      const [clientResult, appointmentsResult] = await Promise.allSettled([
        supabaseDataService.getClientById(targetUserId, clientId),
        appointmentService.getAppointmentsByClient(targetUserId, clientId),
      ]);

      if (activeUserIdRef.current !== targetUserId) {
        return;
      }

      if (
        appointmentsResult.status === 'fulfilled' &&
        appointmentsRequestIdRef.current === appointmentsRequestVersion
      ) {
        const refreshedAppointments = appointmentsResult.value;
        setAppointments((prev) => [
          ...prev.filter((a) => a.clientId !== clientId),
          ...refreshedAppointments,
        ]);
      }

      if (clientsRequestIdRef.current === requestVersion) {
        if (clientResult.status === 'fulfilled') {
          const refreshed = clientResult.value;
          setClients((prev) => {
            const exists = prev.some((c) => c.id === refreshed.id);
            const next = exists
              ? prev.map((c) => (c.id === refreshed.id ? refreshed : c))
              : [...prev, refreshed];
            return next.sort((a, b) =>
              `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
            );
          });
        } else {
          const err = clientResult.reason;
          if (
            err instanceof Error &&
            err.message.toLowerCase().includes('cliente non trovato')
          ) {
            setClients((prev) => prev.filter((c) => c.id !== clientId));
            if (appointmentsRequestIdRef.current === appointmentsRequestVersion) {
              setAppointments((prev) => prev.filter((a) => a.clientId !== clientId));
            }
            setRecallContacts((prev) => prev.filter((rc) => rc.clientId !== clientId));
          }
          throw err;
        }
      }

      if (
        appointmentsResult.status === 'rejected' &&
        appointmentsRequestIdRef.current === appointmentsRequestVersion
      ) {
        throw appointmentsResult.reason;
      }
    },
    [authenticatedUserId]
  );

  const isActiveUserStillValid = useCallback(
    (expectedUserId: string) => activeUserIdRef.current === expectedUserId,
    []
  );

  const handleRefreshArchiveSnapshot = useCallback(async (): Promise<{
    clients: Client[];
    appointments: Appointment[];
  }> => {
    if (!authenticatedUserId) {
      throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
    }

    const targetUserId = authenticatedUserId;
    const clientsVersion = clientsRequestIdRef.current;
    const appointmentsVersion = appointmentsRequestIdRef.current;

    const [freshClients, freshAppointments] = await Promise.all([
      supabaseDataService.getClients(targetUserId),
      appointmentService.getAppointmentsByUser(targetUserId),
    ]);

    if (activeUserIdRef.current !== targetUserId) {
      throw new Error('La sessione è cambiata durante l’aggiornamento dell’archivio.');
    }

    if (clientsRequestIdRef.current === clientsVersion) {
      setClients(freshClients);
    }
    if (appointmentsRequestIdRef.current === appointmentsVersion) {
      setAppointments(freshAppointments);
    }

    return {
      clients: freshClients,
      appointments: freshAppointments,
    };
  }, [authenticatedUserId]);

  const handleImportFinished = useCallback(
    async (summary: ImportExecutionSummary) => {
      if (
        !authenticatedUserId ||
        activeUserIdRef.current !== authenticatedUserId ||
        summary.interruptedByAuthChange
      ) {
        return;
      }

      const targetUserId = authenticatedUserId;
      await Promise.all([loadClients(), loadAppointments()]);

      if (activeUserIdRef.current !== targetUserId) {
        return;
      }

      if (summary.status === 'completed') {
        showToast(
          'Importazione completata',
          `${summary.clientsCreated} nuovi clienti e ${summary.appointmentsSavedTotal} appuntamenti registrati.`,
          'success'
        );
      } else if (summary.status === 'completed_with_errors') {
        showToast(
          'Importazione completata con errori',
          `${summary.failedOperationsCount} operazioni fallite${
            summary.incompleteClients.length > 0
              ? ` · ${summary.incompleteClients.length} clienti incompleti`
              : ''
          }.`,
          'error'
        );
      } else if (summary.status === 'interrupted') {
        showToast(
          'Importazione interrotta',
          `${summary.toResumeOperationsCount} operazioni restano da riprendere.`,
          'info'
        );
      } else {
        showToast(
          'Importazione non riuscita',
          'Nessuna operazione completata. Verifica il riepilogo per i dettagli.',
          'error'
        );
      }
    },
    [authenticatedUserId, loadClients, loadAppointments, showToast]
  );

  const handleCreateRecallContact = useCallback(
    async (input: RecallContactCreateInput): Promise<RecallContact> => {
      if (!authenticatedUserId) {
        throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
      }

      const targetUserId = authenticatedUserId;
      const requestVersion = recallContactsRequestIdRef.current;
      const created = await recallContactService.createRecallContact(input);

      if (
        activeUserIdRef.current === targetUserId &&
        recallContactsRequestIdRef.current === requestVersion
      ) {
        setRecallContacts((prev) =>
          sortRecallContactsDesc([
            created,
            ...prev.filter((rc) => rc.id !== created.id),
          ])
        );
      }

      showToast(
        created.eventType === 'contact'
          ? 'Ricontatto registrato'
          : 'Promemoria rimandato',
        created.eventType === 'contact'
          ? created.nextReminderDate
            ? 'Salvato nello storico e posticipato alla data scelta.'
            : 'Salvato nello storico: il cliente resterà in pausa per 14 giorni.'
          : 'Il cliente ricomparirà alla data selezionata se ancora in ritardo.'
      );

      return created;
    },
    [authenticatedUserId, showToast]
  );

  const handleUpdateRecallContact = useCallback(
    async (
      contactId: string,
      input: RecallContactUpdateInput,
      currentEvent?: Pick<RecallContact, 'eventType' | 'contactDate' | 'nextReminderDate'>
    ): Promise<RecallContact> => {
      if (!authenticatedUserId) {
        throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
      }

      const targetUserId = authenticatedUserId;
      const requestVersion = recallContactsRequestIdRef.current;
      const updated = await recallContactService.updateRecallContact(
        contactId,
        input,
        currentEvent
      );

      if (
        activeUserIdRef.current === targetUserId &&
        recallContactsRequestIdRef.current === requestVersion
      ) {
        setRecallContacts((prev) =>
          sortRecallContactsDesc(
            prev.map((rc) => (rc.id === updated.id ? updated : rc))
          )
        );
      }

      showToast('Ricontatto aggiornato', 'Note e data promemoria salvate.');
      return updated;
    },
    [authenticatedUserId, showToast]
  );

  const handleDeleteRecallContact = useCallback(
    async (contactId: string): Promise<void> => {
      if (!authenticatedUserId) {
        throw new Error('Sessione non valida. Effettua nuovamente l’accesso.');
      }

      const targetUserId = authenticatedUserId;
      const requestVersion = recallContactsRequestIdRef.current;
      await recallContactService.deleteRecallContact(contactId);

      if (
        activeUserIdRef.current === targetUserId &&
        recallContactsRequestIdRef.current === requestVersion
      ) {
        setRecallContacts((prev) => prev.filter((rc) => rc.id !== contactId));
      }

      showToast('Voce eliminata', 'Storico ricontatti aggiornato.');
    },
    [authenticatedUserId, showToast]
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
    appointmentsRequestIdRef.current += 1;
    recallContactsRequestIdRef.current += 1;
    profileRequestIdRef.current += 1;
    setClients([]);
    setAppointments([]);
    setRecallContacts([]);
    setIsClientsLoading(false);
    setIsAppointmentsLoading(false);
    setIsRecallContactsLoading(false);
    setAppointmentsLoadError(null);
    setRecallContactsLoadError(null);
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
        recallCount={activeRecallCandidates.length}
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
              appointments={appointments}
              recallInsightsByClientId={recallInsightsByClientId}
              isLoading={isClientsLoading}
              schemaMissing={schemaMissing}
              loadError={loadError}
              onRetryLoad={() => {
                loadClients();
                loadAppointments();
              }}
              onCreateClient={handleCreateClient}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={handleDeleteClient}
              onRefreshClient={handleRefreshClient}
              isActiveUserStillValid={isActiveUserStillValid}
              onRefreshArchiveSnapshot={handleRefreshArchiveSnapshot}
              onImportFinished={handleImportFinished}
              onCreateRecallContact={handleCreateRecallContact}
              onUpdateRecallContact={handleUpdateRecallContact}
              onDeleteRecallContact={handleDeleteRecallContact}
              onRetryRecallContacts={loadRecallContacts}
              onShowToast={showToast}
              isCreateModalOpen={isCreateModalOpen}
              setIsCreateModalOpen={setIsCreateModalOpen}
            />
          )}

          {currentTab === 'recalls' && (
            <RecallsView
              userId={authenticatedUserId}
              clients={clients}
              candidates={activeRecallCandidates}
              suppressedCandidates={suppressedRecallCandidates}
              isLoading={isClientsLoading}
              isHistoryLoading={isAppointmentsLoading}
              historyLoadError={appointmentsLoadError}
              onRetryHistory={loadAppointments}
              isRecallContactsLoading={isRecallContactsLoading}
              recallContactsLoadError={recallContactsLoadError}
              onRetryRecallContacts={loadRecallContacts}
              onCreateRecallContact={handleCreateRecallContact}
              onUpdateRecallContact={handleUpdateRecallContact}
              onDeleteRecallContact={handleDeleteRecallContact}
              onRefreshClient={handleRefreshClient}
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
