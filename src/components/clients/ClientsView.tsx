import React, { useState, useMemo } from 'react';
import { Search, Pencil, Trash2, Plus, Database, Copy, Check, RefreshCw } from 'lucide-react';
import { Client, ClientInput } from '../../types';
import { diffDays, formatDateIT, getLocalTodayString } from '../../services/recallEngine';
import { SUPABASE_CLIENTS_SCHEMA_SQL } from '../../services/supabaseDataService';
import { ClientModal } from './ClientModal';
import { DeleteConfirmModal } from './DeleteConfirmModal';

interface ClientsViewProps {
  clients: Client[];
  isLoading: boolean;
  schemaMissing: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  onCreateClient: (input: ClientInput) => Promise<void>;
  onUpdateClient: (clientId: string, input: ClientInput) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  isCreateModalOpen: boolean;
  setIsCreateModalOpen: (open: boolean) => void;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  isLoading,
  schemaMissing,
  loadError,
  onRetryLoad,
  onCreateClient,
  onUpdateClient,
  onDeleteClient,
  isCreateModalOpen,
  setIsCreateModalOpen,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const today = getLocalTodayString();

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

  const handleSaveModal = async (input: ClientInput, existingId?: string) => {
    if (existingId) {
      await onUpdateClient(existingId, input);
    } else {
      await onCreateClient(input);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_CLIENTS_SCHEMA_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  if (schemaMissing) {
    return (
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-teal-700 text-xs font-semibold">
            <Database className="w-4 h-4" />
            <span>Configurazione tabella Supabase</span>
          </div>
          <h2 className="text-lg font-semibold text-slate-900">
            Crea la tabella <code className="font-mono">clients</code> nel tuo progetto Supabase
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            L’autenticazione è attiva, ma la tabella <code className="font-mono">public.clients</code>{' '}
            non è ancora presente. Esegui questo script nel tuo{' '}
            <strong>Supabase SQL Editor</strong> per creare la tabella e le policy Row Level Security
            (RLS).
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              {copiedSql ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Copiato</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copia SQL</span>
                </>
              )}
            </button>
          </div>
          <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-72 leading-relaxed">
            {SUPABASE_CLIENTS_SCHEMA_SQL}
          </pre>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onRetryLoad}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Verifica nuovamente</span>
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

        <p className="text-xs text-slate-500 font-mono tabular-nums">
          {filteredClients.length} {filteredClients.length === 1 ? 'cliente' : 'clienti'}
        </p>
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
            Aggiungi il primo cliente inserendo nome, cognome, telefono, servizio svolto, data
            dell’ultimo appuntamento e frequenza abituale.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi il primo cliente</span>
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
                  const daysAgo = Math.max(0, diffDays(today, client.lastAppointmentDate));
                  const isOverdue = daysAgo > client.usualFrequencyDays;

                  return (
                    <tr key={client.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-5 font-medium text-slate-900 whitespace-nowrap">
                        {client.firstName} {client.lastName}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 font-mono tabular-nums text-xs whitespace-nowrap">
                        {client.phone || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">{client.service}</td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="text-slate-900 font-mono tabular-nums text-xs">
                          {formatDateIT(client.lastAppointmentDate)}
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
                        Ogni {client.usualFrequencyDays} gg
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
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
              const daysAgo = Math.max(0, diffDays(today, client.lastAppointmentDate));
              const isOverdue = daysAgo > client.usualFrequencyDays;

              return (
                <div key={client.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {client.firstName} {client.lastName}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">{client.service}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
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
                    <span>Ultimo: {formatDateIT(client.lastAppointmentDate)}</span>
                    <span aria-hidden="true">·</span>
                    <span className={isOverdue ? 'text-amber-700 font-medium' : ''}>
                      {daysAgo} gg fa (ogni {client.usualFrequencyDays} gg)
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
        onSave={handleSaveModal}
        clientToEdit={editingClient}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        client={deletingClient}
        onClose={() => setDeletingClient(null)}
        onConfirm={onDeleteClient}
      />
    </div>
  );
};
