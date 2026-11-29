import { Client, ClientInput } from '../types';
import { getSupabase } from './supabaseClient';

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

export class DatabaseSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseSchemaError';
  }
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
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

  async createClient(userId: string, input: ClientInput): Promise<Client> {
    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('clients')
      .insert({
        user_id: userId,
        first_name: input.firstName.trim(),
        last_name: input.lastName.trim(),
        phone: input.phone.trim() || null,
        service: input.service.trim(),
        last_appointment_date: input.lastAppointmentDate,
        usual_frequency_days: Math.max(1, Math.min(3650, Math.round(input.usualFrequencyDays))),
      })
      .select()
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new DatabaseSchemaError(
          'La tabella "clients" non è ancora stata creata su Supabase.'
        );
      }
      throw new Error(error.message);
    }

    return mapRowToClient(data as ClientRow);
  },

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
      throw new Error(error.message);
    }

    return mapRowToClient(data as ClientRow);
  },

  async deleteClient(userId: string, clientId: string): Promise<void> {
    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const { error } = await supabase
      .from('clients')
      .delete()
      .eq('id', clientId)
      .eq('user_id', userId);

    if (error) {
      throw new Error(error.message);
    }
  },
};
