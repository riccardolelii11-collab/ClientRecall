import {
  Client,
  ClientCreateInput,
  ClientDetailsInput,
  ClientInput,
} from '../types';
import { getSupabase } from './supabaseClient';
import { getRomeTodayString } from './appointmentService';

export const SUPABASE_CLIENTS_SCHEMA_SQL = `-- Schema tabella Clienti con Row Level Security (RLS)
-- Esegui questo script in Supabase Dashboard -> SQL Editor

create table if not exists public.clients (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null default auth.uid(),
  first_name text not null,
  last_name text not null,
  phone text,
  service text not null,
  last_appointment_date date not null,
  usual_frequency_days integer not null default 30 check (usual_frequency_days >= 1 and usual_frequency_days <= 3650),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.clients enable row level security;

drop policy if exists "Utenti vedono solo i propri clienti" on public.clients;
create policy "Utenti vedono solo i propri clienti"
  on public.clients for select
  using (auth.uid() = user_id);

drop policy if exists "Utenti inseriscono solo i propri clienti" on public.clients;
create policy "Utenti inseriscono solo i propri clienti"
  on public.clients for insert
  with check (auth.uid() = user_id);

drop policy if exists "Utenti modificano solo i propri clienti" on public.clients;
create policy "Utenti modificano solo i propri clienti"
  on public.clients for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Utenti eliminano solo i propri clienti" on public.clients;
create policy "Utenti eliminano solo i propri clienti"
  on public.clients for delete
  using (auth.uid() = user_id);

create index if not exists idx_clients_user_id on public.clients(user_id);`;

const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MIN_APPOINTMENT_DATE = '1900-01-01';
const MAX_SERVICE_LENGTH = 200;
const MAX_NOTES_LENGTH = 2000;

export class DatabaseSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseSchemaError';
  }
}

interface SupabaseLikeError {
  code?: string;
  message?: string;
}

function isMissingTableError(error: SupabaseLikeError | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.clients" does not exist') ||
    msg.includes('schema cache')
  );
}

function isMissingRpcError(error: SupabaseLikeError | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42883' ||
    error.code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    msg.includes('create_client_with_appointment')
  );
}

function formatClientError(
  error: SupabaseLikeError | null,
  fallbackMessage: string
): Error {
  if (!error) {
    return new Error(fallbackMessage);
  }

  const code = error.code;
  const msg = (error.message || '').toLowerCase();

  if (isMissingTableError(error)) {
    return new DatabaseSchemaError(
      'La tabella "clients" non è ancora stata creata su Supabase.'
    );
  }

  if (isMissingRpcError(error)) {
    return new Error(
      'La funzione database "create_client_with_appointment" non è ancora disponibile su Supabase. Verifica che la migrazione SQL sia stata eseguita.'
    );
  }

  if (code === '40P01' || msg.includes('deadlock detected')) {
    return new Error(
      'Conflitto temporaneo con un’altra operazione su questo cliente. I dati inseriti non sono stati persi: riprova tra un istante.'
    );
  }

  if (code === '22008') {
    return new Error(
      'La data della visita non è valida o è nel futuro (riferimento Europe/Rome).'
    );
  }

  if (code === '22023' || code === '22004') {
    return new Error(error.message || 'Alcuni dati del cliente non sono validi.');
  }

  if (code === '23514') {
    return new Error(
      'Alcuni dati del cliente non rispettano i limiti consentiti.'
    );
  }

  if (code === '42501' || msg.includes('row-level security')) {
    return new Error(
      'Non sei autorizzato a eseguire questa operazione su questo cliente.'
    );
  }

  if (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed')
  ) {
    return new Error(
      'Errore di rete: impossibile contattare il server. I dati inseriti non sono stati persi: riprova tra un istante.'
    );
  }

  return new Error(error.message || fallbackMessage);
}

function cleanRequiredId(value: string, label: string): string {
  const cleaned = value.trim();
  if (!cleaned) {
    throw new Error(`${label} mancante.`);
  }
  return cleaned;
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_ISO_REGEX.test(dateStr)) {
    return false;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

function validateUsualFrequencyDays(value: number): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(value) || rounded < 1 || rounded > 3650) {
    throw new Error('La frequenza abituale deve essere compresa tra 1 e 3650 giorni.');
  }
  return rounded;
}

function validateInitialService(value: string): string {
  if (/[\r\n]/.test(value)) {
    throw new Error('Il servizio deve essere indicato su una sola riga.');
  }
  const cleaned = value.trim();
  if (!cleaned) {
    throw new Error('Inserisci il servizio svolto nella prima visita.');
  }
  if (cleaned.length > MAX_SERVICE_LENGTH) {
    throw new Error(`Il servizio non può superare ${MAX_SERVICE_LENGTH} caratteri.`);
  }
  return cleaned;
}

function validateAppointmentDate(value: string): string {
  const cleaned = value.trim();
  if (!cleaned) {
    throw new Error('La data della visita è obbligatoria.');
  }
  if (!isValidCalendarDate(cleaned)) {
    throw new Error('Inserisci una data valida in formato AAAA-MM-GG.');
  }
  if (cleaned < MIN_APPOINTMENT_DATE) {
    throw new Error('La data della visita non può precedere il 01/01/1900.');
  }
  const todayRome = getRomeTodayString();
  if (cleaned > todayRome) {
    throw new Error(
      'Non è possibile registrare una visita con data futura (riferimento Europe/Rome).'
    );
  }
  return cleaned;
}

function validateNotes(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const cleaned = value.trim();
  if (!cleaned) {
    return null;
  }
  if (cleaned.length > MAX_NOTES_LENGTH) {
    throw new Error(`Le note non possono superare ${MAX_NOTES_LENGTH} caratteri.`);
  }
  return cleaned;
}

interface ClientRow {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  service: string;
  last_appointment_date: string;
  usual_frequency_days: number;
  created_at: string;
  updated_at: string;
}

function mapRowToClient(row: ClientRow): Client {
  return {
    id: row.id,
    userId: row.user_id,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone || '',
    service: row.service,
    lastAppointmentDate: row.last_appointment_date,
    usualFrequencyDays: row.usual_frequency_days ?? 30,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const supabaseDataService = {
  async getClients(userId: string): Promise<Client[]> {
    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('user_id', userId)
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true });

    if (error) {
      if (isMissingTableError(error)) {
        throw new DatabaseSchemaError(
          'La tabella "clients" non è ancora stata creata su Supabase.'
        );
      }
      throw new Error(error.message);
    }

    return ((data as ClientRow[]) || []).map(mapRowToClient);
  },

  async getClientById(userId: string, clientId: string): Promise<Client> {
    const cleanUserId = cleanRequiredId(userId, 'Identificativo utente');
    const cleanClientId = cleanRequiredId(clientId, 'Identificativo cliente');

    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('id', cleanClientId)
      .eq('user_id', cleanUserId)
      .maybeSingle();

    if (error) {
      throw formatClientError(error, 'Impossibile recuperare i dati del cliente.');
    }

    if (!data) {
      throw new Error('Cliente non trovato o non associato al tuo account.');
    }

    return mapRowToClient(data as ClientRow);
  },

  async createClientWithAppointment(
    userId: string,
    input: ClientCreateInput
  ): Promise<Client> {
    cleanRequiredId(userId, 'Identificativo utente');

    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    if (!firstName || !lastName) {
      throw new Error('Inserisci sia il nome che il cognome del cliente.');
    }

    const phone = input.phone.trim() || null;
    const service = validateInitialService(input.service);
    const appointmentDate = validateAppointmentDate(input.appointmentDate);
    const usualFrequencyDays = validateUsualFrequencyDays(input.usualFrequencyDays);
    const notes = validateNotes(input.notes);

    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase.rpc('create_client_with_appointment', {
      p_first_name: firstName,
      p_last_name: lastName,
      p_service: service,
      p_appointment_date: appointmentDate,
      p_phone: phone,
      p_usual_frequency_days: usualFrequencyDays,
      p_notes: notes,
    });

    if (error) {
      throw formatClientError(
        error,
        'Impossibile creare il cliente con la prima visita. I dati inseriti non sono stati persi.'
      );
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      throw new Error('Risposta vuota dal database durante la creazione del cliente.');
    }

    return mapRowToClient(row as ClientRow);
  },

  /**
   * Wrapper temporaneo per compatibilità di compilazione con App.tsx fino al blocco 3.
   * Non esegue più INSERT dirette su public.clients: delega alla RPC atomica.
   */
  async createClient(userId: string, input: ClientInput): Promise<Client> {
    return supabaseDataService.createClientWithAppointment(userId, {
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      service: input.service,
      appointmentDate: input.lastAppointmentDate,
      usualFrequencyDays: input.usualFrequencyDays,
      notes: null,
    });
  },

  async updateClientDetails(
    userId: string,
    clientId: string,
    input: ClientDetailsInput
  ): Promise<Client> {
    const cleanUserId = cleanRequiredId(userId, 'Identificativo utente');
    const cleanClientId = cleanRequiredId(clientId, 'Identificativo cliente');

    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    if (!firstName || !lastName) {
      throw new Error('Inserisci sia il nome che il cognome del cliente.');
    }

    const phone = input.phone.trim() || null;
    const usualFrequencyDays = validateUsualFrequencyDays(input.usualFrequencyDays);

    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    // Aggiorna solo i dati anagrafici: service e last_appointment_date sono gestiti dai trigger
    const { data, error } = await supabase
      .from('clients')
      .update({
        first_name: firstName,
        last_name: lastName,
        phone,
        usual_frequency_days: usualFrequencyDays,
        updated_at: new Date().toISOString(),
      })
      .eq('id', cleanClientId)
      .eq('user_id', cleanUserId)
      .select()
      .maybeSingle();

    if (error) {
      throw formatClientError(
        error,
        'Impossibile aggiornare i dati anagrafici del cliente.'
      );
    }

    if (!data) {
      throw new Error('Cliente non trovato o non associato al tuo account.');
    }

    return mapRowToClient(data as ClientRow);
  },

  /**
   * @deprecated Mantenuto temporaneamente solo per compatibilità con App.tsx fino al blocco 3.
   * Dopo la migrazione SQL verrà rimosso e sostituito completamente da updateClientDetails.
   */
  async updateClient(userId: string, clientId: string, input: ClientInput): Promise<Client> {
    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('clients')
      .update({
        first_name: input.firstName.trim(),
        last_name: input.lastName.trim(),
        phone: input.phone.trim() || null,
        service: input.service.trim(),
        last_appointment_date: input.lastAppointmentDate,
        usual_frequency_days: Math.max(1, Math.min(3650, Math.round(input.usualFrequencyDays))),
        updated_at: new Date().toISOString(),
      })
      .eq('id', clientId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) {
      throw formatClientError(error, 'Impossibile aggiornare il cliente.');
    }

    return mapRowToClient(data as ClientRow);
  },

  async deleteClient(userId: string, clientId: string): Promise<void> {
    const cleanUserId = cleanRequiredId(userId, 'Identificativo utente');
    const cleanClientId = cleanRequiredId(clientId, 'Identificativo cliente');

    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('clients')
      .delete()
      .eq('id', cleanClientId)
      .eq('user_id', cleanUserId)
      .select('id');

    if (error) {
      throw formatClientError(error, 'Impossibile eliminare il cliente.');
    }

    if (!data || data.length === 0) {
      throw new Error('Cliente non trovato o già eliminato.');
    }
  },
};
