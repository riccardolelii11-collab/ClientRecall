import React, { useState, useMemo, useEffect } from 'react';
import { Search, Pencil, Trash2, Plus, Database, RefreshCw, History, Upload } from 'lucide-react';
import {
  Appointment,
  Client,
  ClientCreateInput,
  ClientDetailsInput,
  ClientRecallInsight,
  RecallContact,
  RecallContactCreateInput,
  RecallContactUpdateInput,
} from '../../types';
import { ImportExecutionSummary } from '../../types/import';
import { formatDateIT } from '../../services/recallEngine';
import { ClientModal } from './ClientModal';
import { ClientHistoryModal } from './ClientHistoryModal';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { ClientImportModal } from './import/ClientImportModal';

interface ClientsViewProps {
  userId: string | null;
  clients: Client[];
  appointments: Appointment[];
  recallInsightsByClientId: ReadonlyMap<string, ClientRecallInsight>;
  isLoading: boolean;
  schemaMissing: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  onCreateClient: (input: ClientCreateInput) => Promise<void>;
  onUpdateClient: (clientId: string, input: ClientDetailsInput) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  onRefreshClient: (clientId: string) => Promise<void>;
  isActiveUserStillValid: (expectedUserId: string) => boolean;
  onRefreshArchiveSnapshot: () => Promise<{ clients: Client[]; appointments: Appointment[] }>;
  onImportFinished: (summary: ImportExecutionSummary) => Promise<void>;
  onCreateRecallContact?: (input: RecallContactCreateInput) => Promise<RecallContact>;
  onUpdateRecallContact?: (
    contactId: string,
    input: RecallContactUpdateInput,
    currentEvent?: Pick<RecallContact, 'eventType' | 'contactDate' | 'nextReminderDate'>
  ) => Promise<RecallContact>;
  onDeleteRecallContact?: (contactId: string) => Promise<void>;
  onRetryRecallContacts?: () => void;
  onShowToast: (
    title: string,
    message?: string,
    type?: 'success' | 'error' | 'info'
  ) => void;
  isCreateModalOpen: boolean;
  setIsCreateModalOpen: (open: boolean) => void;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  userId,
  clients,
  appointments,
  recallInsightsByClientId,
  isLoading,
  schemaMissing,
  loadError,
  onRetryLoad,
  onCreateClient,
  onUpdateClient,
  onDeleteClient,
  onRefreshClient,
  isActiveUserStillValid,
  onRefreshArchiveSnapshot,
  onImportFinished,
  onCreateRecallContact,
  onUpdateRecallContact,
  onDeleteRecallContact,
  onRetryRecallContacts,
  onShowToast,
  isCreateModalOpen,
  setIsCreateModalOpen,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);
  const [historyClientId, setHistoryClientId] = useState<string | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const historyClient = useMemo(
    () => (historyClientId ? clients.find((c) => c.id === historyClientId) ?? null : null),
    [clients, historyClientId]
  );

  useEffect(() => {
    setHistoryClientId(null);
    setIsImportModalOpen(false);
  }, [userId]);

  useEffect(() => {
    if (historyClientId && !clients.some((c) => c.id === historyClientId)) {
      setHistoryClientId(null);
    }
  }, [clients, historyClientId]);

  const handleConfirmDelete = async (clientId: string) => {
    await onDeleteClient(clientId);
    setHistoryClientId((current) => (current === clientId ? null : current));
  };

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => {
      const fullName = `${c.firstName} ${c.lastName}`.toLowerCase();
      return (
        fullName.includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.service.toLowerCase().includes(q)
      );
    });
  }, [clients, searchQuery]);

  if (schemaMissing) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-teal-700 text-xs font-semibold">
            <Database className="w-4 h-4" />
            <span>Configurazione database</span>
          </div>
          <h2 className="text-lg font-semibold text-slate-900">
            Problema di configurazione del database
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Non è possibile caricare i dati richiesti con la configurazione attuale del database.
            Verifica che lo schema aggiornato sia stato applicato correttamente e riprova.
          </p>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onRetryLoad}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Riprova</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cerca per nome, telefono o servizio..."
            className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {filteredClients.length} {filteredClients.length === 1 ? 'cliente' : 'clienti'}
          </p>
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            disabled={!userId}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importa file</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-4 text-sm text-rose-800">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={onRetryLoad}
            className="px-3 py-1.5 text-xs font-semibold text-rose-800 bg-white border border-rose-200 rounded-lg hover:bg-rose-100/50 whitespace-nowrap cursor-pointer"
          >
            Riprova
          </button>
        </div>
      )}

      {/* Main Content */}
      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
              <div className="space-y-2 flex-1">
                <div className="h-4 bg-slate-200 rounded w-40" />
                <div className="h-3 bg-slate-100 rounded w-28" />
              </div>
              <div className="h-4 bg-slate-100 rounded w-24 hidden sm:block" />
              <div className="h-4 bg-slate-100 rounded w-24" />
            </div>
          ))}
        </div>
      ) : clients.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Nessun cliente salvato</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            Aggiungi il primo cliente inserendo nome, cognome, telefono, frequenza abituale e i
            dettagli della prima visita.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi il primo cliente</span>
            </button>
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              disabled={!userId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Upload className="w-4 h-4" />
              <span>Importa da file</span>
            </button>
          </div>
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">Nessun risultato trovato</p>
          <p className="text-xs text-slate-500">
            Prova a cercare con un altro nome, numero di telefono o servizio.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="text-xs font-medium text-teal-700 hover:underline pt-1 cursor-pointer"
          >
            Mostra tutti i clienti
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-5">Cliente</th>
                  <th className="py-3 px-4">Telefono</th>
                  <th className="py-3 px-4">Servizio</th>
                  <th className="py-3 px-4">Ultimo appuntamento</th>
                  <th className="py-3 px-4">Frequenza abituale</th>
                  <th className="py-3 px-5 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredClients.map((client) => {
                  const insight = recallInsightsByClientId.get(client.id);
                  const lastAppointmentDate =
                    insight?.lastAppointmentDate || client.lastAppointmentDate;
                  const lastService = insight?.lastService || client.service;
                  const daysAgo = insight?.daysSinceLast ?? 0;
                  const isOverdue = insight?.isOverdue ?? false;
                  const effectiveFrequency =
                    insight?.effectiveFrequencyDays ?? client.usualFrequencyDays;
                  const isFromHistory = insight?.frequencySource === 'history';

                  return (
                    <tr key={client.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-5 font-medium text-slate-900 whitespace-nowrap">
                        {client.firstName} {client.lastName}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 font-mono tabular-nums text-xs whitespace-nowrap">
                        {client.phone || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">{lastService}</td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="text-slate-900 font-mono tabular-nums text-xs">
                          {formatDateIT(lastAppointmentDate)}
                        </div>
                        <div
                          className={`text-xs font-mono tabular-nums ${
                            isOverdue ? 'text-amber-700 font-medium' : 'text-slate-500'
                          }`}
                        >
                          {daysAgo === 0 ? 'Oggi' : `${daysAgo} gg fa`}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 font-mono tabular-nums text-xs whitespace-nowrap">
                        <div>Ogni {effectiveFrequency} gg</div>
                        {isFromHistory && (
                          <div className="text-[11px] font-sans text-teal-700">
                            Media storico
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setHistoryClientId(client.id)}
                            className="p-2 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
                            aria-label={`Cronologia di ${client.firstName} ${client.lastName}`}
                            title="Cronologia"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingClient(client)}
                            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            aria-label={`Modifica ${client.firstName} ${client.lastName}`}
                            title="Modifica"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingClient(client)}
                            className="p-2 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            aria-label={`Elimina ${client.firstName} ${client.lastName}`}
                            title="Elimina"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-200">
            {filteredClients.map((client) => {
              const insight = recallInsightsByClientId.get(client.id);
              const lastAppointmentDate =
                insight?.lastAppointmentDate || client.lastAppointmentDate;
              const lastService = insight?.lastService || client.service;
              const daysAgo = insight?.daysSinceLast ?? 0;
              const isOverdue = insight?.isOverdue ?? false;
              const effectiveFrequency =
                insight?.effectiveFrequencyDays ?? client.usualFrequencyDays;
              const isFromHistory = insight?.frequencySource === 'history';

              return (
                <div key={client.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {client.firstName} {client.lastName}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">{lastService}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setHistoryClientId(client.id)}
                        className="p-2 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-lg"
                        aria-label={`Cronologia di ${client.firstName} ${client.lastName}`}
                        title="Cronologia"
                      >
                        <History className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingClient(client)}
                        className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                        aria-label={`Modifica ${client.firstName} ${client.lastName}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingClient(client)}
                        className="p-2 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                        aria-label={`Elimina ${client.firstName} ${client.lastName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
                    <span>{client.phone || 'Nessun telefono'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Ultimo: {formatDateIT(lastAppointmentDate)}</span>
                    <span aria-hidden="true">·</span>
                    <span className={isOverdue ? 'text-amber-700 font-medium' : ''}>
                      {daysAgo} gg fa ({isFromHistory ? 'media' : 'ogni'} {effectiveFrequency} gg)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      <ClientModal
        isOpen={isCreateModalOpen || editingClient !== null}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingClient(null);
        }}
        onCreate={onCreateClient}
        onUpdateDetails={onUpdateClient}
        clientToEdit={editingClient}
      />

      {/* Client History Modal */}
      <ClientHistoryModal
        client={historyClient}
        userId={userId}
        onClose={() => setHistoryClientId(null)}
        onRefreshClient={onRefreshClient}
        onCreateRecallContact={onCreateRecallContact}
        onUpdateRecallContact={onUpdateRecallContact}
        onDeleteRecallContact={onDeleteRecallContact}
        onRefreshRecallContacts={onRetryRecallContacts}
        onShowToast={onShowToast}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        client={deletingClient}
        onClose={() => setDeletingClient(null)}
        onConfirm={handleConfirmDelete}
      />

      {/* CSV / Excel Import Wizard Modal */}
      <ClientImportModal
        isOpen={isImportModalOpen}
        userId={userId}
        clients={clients}
        appointments={appointments}
        isActiveUserStillValid={isActiveUserStillValid}
        onRefreshArchiveSnapshot={onRefreshArchiveSnapshot}
        onImportFinished={onImportFinished}
        onClose={() => setIsImportModalOpen(false)}
      />
    </div>
  );
};
