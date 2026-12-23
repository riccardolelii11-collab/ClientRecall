import { Appointment, AppointmentInput, AppointmentSource } from '../types';
import { getSupabase } from './supabaseClient';

const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const MIN_APPOINTMENT_DATE = '1900-01-01';
const APPOINTMENTS_PAGE_SIZE = 1000;
const MAX_SERVICE_LENGTH = 200;
const MAX_NOTES_LENGTH = 2000;
const DEADLOCK_RETRY_BASE_MS = 150;
const DEADLOCK_RETRY_JITTER_MS = 150;

const APPOINTMENT_SELECT_COLUMNS =
  'id, user_id, client_id, appointment_date, service, notes, source, created_at, updated_at';

interface AppointmentRow {
  id: string;
  user_id: string;
  client_id: string;
  appointment_date: string;
  service: string;
  notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

interface SupabaseLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

export class AppointmentServiceError extends Error {
  readonly code?: string;
  readonly isDeadlock: boolean;

  constructor(message: string, code?: string, isDeadlock = false) {
    super(message);
    this.name = 'AppointmentServiceError';
    this.code = code;
    this.isDeadlock = isDeadlock;
  }
}

/**
 * Restituisce la data odierna nel fuso orario Europe/Rome in formato YYYY-MM-DD,
 * coerente con i controlli lato database.
 */
export function getRomeTodayString(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new AppointmentServiceError('Impossibile determinare la data corrente (Europe/Rome).');
  }

  return `${year}-${month}-${day}`;
}

function normalizeSource(value: string): AppointmentSource {
  if (value === 'manual' || value === 'migrated_snapshot') {
    return value;
  }
  throw new AppointmentServiceError(
    `Origine dell’appuntamento non riconosciuta: "${value}".`
  );
}

function mapRowToAppointment(row: AppointmentRow): Appointment {
  return {
    id: row.id,
    userId: row.user_id,
    clientId: row.client_id,
    appointmentDate: row.appointment_date,
    service: row.service ?? '',
    notes: row.notes ?? null,
    source: normalizeSource(row.source),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function cleanRequiredId(value: string, label: string): string {
  const cleaned = value.trim();
  if (!cleaned) {
    throw new AppointmentServiceError(`${label} mancante.`);
  }
  return cleaned;
}

export function isValidCalendarDate(dateStr: string): boolean {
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

function validateAppointmentDate(value: string): string {
  const cleaned = value.trim();
  if (!cleaned) {
    throw new AppointmentServiceError('La data dell’appuntamento è obbligatoria.');
  }
  if (!isValidCalendarDate(cleaned)) {
    throw new AppointmentServiceError('Inserisci una data valida in formato AAAA-MM-GG.');
  }
  if (cleaned < MIN_APPOINTMENT_DATE) {
    throw new AppointmentServiceError('La data dell’appuntamento non può precedere il 01/01/1900.');
  }
  const todayRome = getRomeTodayString();
  if (cleaned > todayRome) {
    throw new AppointmentServiceError(
      'Non è possibile registrare appuntamenti con data futura (riferimento Europe/Rome).'
    );
  }
  return cleaned;
}

function validateService(value: string): string {
  if (/[\r\n]/.test(value)) {
    throw new AppointmentServiceError('Il servizio deve essere indicato su una sola riga.');
  }
  const cleaned = value.trim();
  if (!cleaned) {
    throw new AppointmentServiceError('Inserisci il servizio svolto.');
  }
  if (cleaned.length > MAX_SERVICE_LENGTH) {
    throw new AppointmentServiceError(
      `Il servizio non può superare ${MAX_SERVICE_LENGTH} caratteri.`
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
    throw new AppointmentServiceError(
      `Le note non possono superare ${MAX_NOTES_LENGTH} caratteri.`
    );
  }
  return cleaned;
}

function isDeadlockError(error: SupabaseLikeError | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return error.code === '40P01' || msg.includes('deadlock detected');
}

function waitBeforeRetry(): Promise<void> {
  const delayMs =
    DEADLOCK_RETRY_BASE_MS + Math.floor(Math.random() * DEADLOCK_RETRY_JITTER_MS);
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

function formatAppointmentError(
  error: SupabaseLikeError | null,
  fallbackMessage: string
): AppointmentServiceError {
  if (!error) {
    return new AppointmentServiceError(fallbackMessage);
  }

  const code = error.code;
  const msg = (error.message || '').toLowerCase();

  if (isDeadlockError(error)) {
    return new AppointmentServiceError(
      'Conflitto temporaneo con un’altra operazione su questo cliente. I dati inseriti non sono stati persi: riprova tra un istante.',
      '40P01',
      true
    );
  }

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('relation "public.appointments" does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  ) {
    return new AppointmentServiceError(
      'La cronologia appuntamenti non è ancora disponibile sul database. Verifica che la migrazione SQL sia stata eseguita.',
      code
    );
  }

  if (code === '42883' || code === 'PGRST202') {
    return new AppointmentServiceError(
      'La funzione database richiesta non è ancora disponibile. Verifica che la migrazione SQL sia stata eseguita.',
      code
    );
  }

  if (code === 'P0001') {
    return new AppointmentServiceError(
      'Non è possibile eliminare o spostare l’unico appuntamento rimasto del cliente. Modifica questa visita oppure elimina il cliente.',
      code
    );
  }

  if (code === '22008') {
    return new AppointmentServiceError(
      'Non è possibile registrare o modificare appuntamenti con data futura (riferimento Europe/Rome).',
      code
    );
  }

  if (code === '22004' || code === '22023') {
    return new AppointmentServiceError(
      error.message || 'Alcuni dati dell’appuntamento non sono validi.',
      code
    );
  }

  if (code === '23514') {
    return new AppointmentServiceError(
      'Alcuni dati non rispettano i limiti consentiti (servizio su una riga max 200 caratteri, note max 2000 caratteri, data valida).',
      code
    );
  }

  if (code === '23503') {
    return new AppointmentServiceError(
      'Il cliente selezionato non esiste più o non è associato al tuo account.',
      code
    );
  }

  if (code === '23505') {
    return new AppointmentServiceError(
      'Esiste già uno snapshot iniziale registrato per questo cliente.',
      code
    );
  }

  if (code === '42501' || msg.includes('row-level security')) {
    return new AppointmentServiceError(
      'Non sei autorizzato a visualizzare o modificare questo appuntamento.',
      code
    );
  }

  if (code === 'PGRST116') {
    return new AppointmentServiceError(
      'L’appuntamento non è più disponibile (potrebbe essere stato eliminato). I dati inseriti non sono stati persi.',
      code
    );
  }

  if (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed')
  ) {
    return new AppointmentServiceError(
      'Errore di rete: impossibile contattare il server. I dati inseriti non sono stati persi: riprova tra un istante.',
      code
    );
  }

  return new AppointmentServiceError(error.message || fallbackMessage, code);
}

export const appointmentService = {
  async getAppointmentsByUser(userId: string): Promise<Appointment[]> {
    const cleanUserId = cleanRequiredId(userId, 'Identificativo utente');

    const supabase = getSupabase();
    if (!supabase) {
      throw new AppointmentServiceError('Client Supabase non inizializzato.');
    }

    const allRows: AppointmentRow[] = [];
    let from = 0;

    while (true) {
      const to = from + APPOINTMENTS_PAGE_SIZE - 1;
      const { data, error } = await supabase
        .from('appointments')
        .select(APPOINTMENT_SELECT_COLUMNS)
        .eq('user_id', cleanUserId)
        .order('appointment_date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);

      if (error) {
        throw formatAppointmentError(
          error,
          'Impossibile recuperare lo storico degli appuntamenti.'
        );
      }

      const batch = (data as AppointmentRow[] | null) ?? [];
      allRows.push(...batch);

      if (batch.length < APPOINTMENTS_PAGE_SIZE) {
        break;
      }
      from += APPOINTMENTS_PAGE_SIZE;
    }

    return allRows.map(mapRowToAppointment);
  },

  async getAppointmentsByClient(userId: string, clientId: string): Promise<Appointment[]> {
    const cleanUserId = cleanRequiredId(userId, 'Identificativo utente');
    const cleanClientId = cleanRequiredId(clientId, 'Identificativo cliente');

    const supabase = getSupabase();
    if (!supabase) {
      throw new AppointmentServiceError('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('appointments')
      .select(APPOINTMENT_SELECT_COLUMNS)
      .eq('user_id', cleanUserId)
      .eq('client_id', cleanClientId)
      .order('appointment_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });

    if (error) {
      throw formatAppointmentError(
        error,
        'Impossibile recuperare la cronologia degli appuntamenti.'
      );
    }

    return ((data as AppointmentRow[] | null) ?? []).map(mapRowToAppointment);
  },

  async createAppointment(
    userId: string,
    clientId: string,
    input: AppointmentInput
  ): Promise<Appointment> {
    const cleanUserId = cleanRequiredId(userId, 'Identificativo utente');
    const cleanClientId = cleanRequiredId(clientId, 'Identificativo cliente');
    const appointmentDate = validateAppointmentDate(input.appointmentDate);
    const service = validateService(input.service);
    const notes = validateNotes(input.notes);

    const supabase = getSupabase();
    if (!supabase) {
      throw new AppointmentServiceError('Client Supabase non inizializzato.');
    }

    // source è sempre 'manual'; created_at e updated_at vengono impostati lato database
    const { data, error } = await supabase
      .from('appointments')
      .insert({
        user_id: cleanUserId,
        client_id: cleanClientId,
        appointment_date: appointmentDate,
        service,
        notes,
        source: 'manual',
      })
      .select(APPOINTMENT_SELECT_COLUMNS)
      .single();

    if (error) {
      throw formatAppointmentError(
        error,
        'Impossibile registrare il nuovo appuntamento. I dati inseriti non sono stati persi.'
      );
    }

    return mapRowToAppointment(data as AppointmentRow);
  },

  async updateAppointment(
    userId: string,
    appointmentId: string,
    input: AppointmentInput
  ): Promise<Appointment> {
    const cleanUserId = cleanRequiredId(userId, 'Identificativo utente');
    const cleanAppointmentId = cleanRequiredId(appointmentId, 'Identificativo appuntamento');
    const appointmentDate = validateAppointmentDate(input.appointmentDate);
    const service = validateService(input.service);
    const notes = validateNotes(input.notes);

    const supabase = getSupabase();
    if (!supabase) {
      throw new AppointmentServiceError('Client Supabase non inizializzato.');
    }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      // Non invia user_id, source o created_at: restano protetti e immutabili lato database
      const { data, error } = await supabase
        .from('appointments')
        .update({
          appointment_date: appointmentDate,
          service,
          notes,
        })
        .eq('id', cleanAppointmentId)
        .eq('user_id', cleanUserId)
        .select(APPOINTMENT_SELECT_COLUMNS)
        .maybeSingle();

      if (error) {
        if (isDeadlockError(error) && attempt === 0) {
          await waitBeforeRetry();
          continue;
        }
        throw formatAppointmentError(
          error,
          'Impossibile aggiornare l’appuntamento. I dati inseriti non sono stati persi.'
        );
      }

      if (!data) {
        throw new AppointmentServiceError(
          'L’appuntamento non è più disponibile (potrebbe essere stato eliminato). I dati inseriti non sono stati persi.'
        );
      }

      return mapRowToAppointment(data as AppointmentRow);
    }

    throw new AppointmentServiceError(
      'Conflitto temporaneo con un’altra operazione su questo cliente. I dati inseriti non sono stati persi: riprova tra un istante.',
      '40P01',
      true
    );
  },

  async deleteAppointment(userId: string, appointmentId: string): Promise<void> {
    const cleanUserId = cleanRequiredId(userId, 'Identificativo utente');
    const cleanAppointmentId = cleanRequiredId(appointmentId, 'Identificativo appuntamento');

    const supabase = getSupabase();
    if (!supabase) {
      throw new AppointmentServiceError('Client Supabase non inizializzato.');
    }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { data, error } = await supabase
        .from('appointments')
        .delete()
        .eq('id', cleanAppointmentId)
        .eq('user_id', cleanUserId)
        .select('id');

      if (error) {
        if (isDeadlockError(error) && attempt === 0) {
          await waitBeforeRetry();
          continue;
        }
        throw formatAppointmentError(
          error,
          'Impossibile eliminare l’appuntamento.'
        );
      }

      if (!data || data.length === 0) {
        throw new AppointmentServiceError(
          'L’appuntamento non è più disponibile o è già stato eliminato.'
        );
      }

      return;
    }

    throw new AppointmentServiceError(
      'Conflitto temporaneo con un’altra operazione su questo cliente. Riprova tra un istante.',
      '40P01',
      true
    );
  },
};
