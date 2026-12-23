import {
  RecallCandidate,
  RecallContact,
  RecallContactChannel,
  RecallContactCreateInput,
  RecallContactEventType,
  RecallContactUpdateInput,
  SuppressedRecallCandidate,
} from '../types';
import { getSupabase } from './supabaseClient';
import {
  getRomeTodayString,
  isValidCalendarDate,
  MIN_APPOINTMENT_DATE,
} from './appointmentService';
import { addDays } from './recallEngine';

export const DEFAULT_CONTACT_COOLDOWN_DAYS = 14;
export const MAX_RECALL_NOTE_LENGTH = 2000;
const RECALL_CONTACTS_PAGE_SIZE = 1000;

const RECALL_CONTACT_SELECT_COLUMNS =
  'id, user_id, client_id, event_type, channel, contact_date, next_reminder_date, notes, created_at, updated_at';

export const RECALL_CHANNEL_LABELS: Record<RecallContactChannel, string> = {
  whatsapp: 'WhatsApp',
  phone: 'Telefono',
  email: 'Email',
  other: 'Altro',
};

export const RECALL_CHANNEL_OPTIONS: { id: RecallContactChannel; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'phone', label: 'Telefono' },
  { id: 'email', label: 'Email' },
  { id: 'other', label: 'Altro' },
];

interface RecallContactRow {
  id: string;
  user_id: string;
  client_id: string;
  event_type: string;
  channel: string | null;
  contact_date: string | null;
  next_reminder_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SupabaseLikeError {
  code?: string;
  message?: string;
}

export class RecallContactServiceError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'RecallContactServiceError';
    this.code = code;
  }
}

function normalizeEventType(value: string): RecallContactEventType {
  if (value === 'contact' || value === 'snooze') {
    return value;
  }
  throw new RecallContactServiceError(
    `Tipo di evento ricontatto non riconosciuto: "${value}".`
  );
}

function normalizeChannel(
  eventType: RecallContactEventType,
  value: string | null
): RecallContactChannel | null {
  if (eventType === 'snooze') {
    if (value !== null && value !== undefined) {
      throw new RecallContactServiceError(
        'Un promemoria rimandato non deve avere un canale di contatto.'
      );
    }
    return null;
  }

  if (
    value === 'whatsapp' ||
    value === 'phone' ||
    value === 'email' ||
    value === 'other'
  ) {
    return value;
  }

  throw new RecallContactServiceError(
    `Canale di ricontatto non valido o mancante: "${String(value)}".`
  );
}

function mapRowToRecallContact(row: RecallContactRow): RecallContact {
  const eventType = normalizeEventType(row.event_type);
  return {
    id: row.id,
    userId: row.user_id,
    clientId: row.client_id,
    eventType,
    channel: normalizeChannel(eventType, row.channel),
    contactDate: row.contact_date ?? null,
    nextReminderDate: row.next_reminder_date ?? null,
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Converte un timestamp ISO in data calendario YYYY-MM-DD nel fuso orario Europe/Rome.
 */
export function getRomeDateFromIsoTimestamp(isoTimestamp: string): string | null {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(parsed);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    return null;
  }

  const dateStr = `${year}-${month}-${day}`;
  return isValidCalendarDate(dateStr) ? dateStr : null;
}

function cleanRequiredId(value: string, label: string): string {
  const cleaned = value.trim();
  if (!cleaned) {
    throw new RecallContactServiceError(`${label} mancante.`);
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
  if (cleaned.length > MAX_RECALL_NOTE_LENGTH) {
    throw new RecallContactServiceError(
      `Le note non possono superare ${MAX_RECALL_NOTE_LENGTH} caratteri.`
    );
  }
  return cleaned;
}

function validateContactDate(value: string | null | undefined, todayRome: string): string {
  const cleaned = (value ?? '').trim();
  if (!cleaned) {
    throw new RecallContactServiceError('La data del contatto è obbligatoria.');
  }
  if (!isValidCalendarDate(cleaned)) {
    throw new RecallContactServiceError('Inserisci una data del contatto valida (AAAA-MM-GG).');
  }
  if (cleaned < MIN_APPOINTMENT_DATE) {
    throw new RecallContactServiceError('La data del contatto non può precedere il 01/01/1900.');
  }
  if (cleaned > todayRome) {
    throw new RecallContactServiceError(
      'La data del contatto non può essere futura (riferimento Europe/Rome).'
    );
  }
  return cleaned;
}

function validateNextReminderDate(
  value: string,
  todayRome: string,
  contactDate?: string | null
): string {
  const cleaned = value.trim();
  if (!cleaned) {
    throw new RecallContactServiceError('La data del prossimo promemoria è obbligatoria.');
  }
  if (!isValidCalendarDate(cleaned)) {
    throw new RecallContactServiceError(
      'Inserisci una data del prossimo promemoria valida (AAAA-MM-GG).'
    );
  }
  if (cleaned < MIN_APPOINTMENT_DATE) {
    throw new RecallContactServiceError(
      'La data del prossimo promemoria non può precedere il 01/01/1900.'
    );
  }
  if (cleaned <= todayRome) {
    throw new RecallContactServiceError(
      'La data del prossimo promemoria deve essere successiva a oggi (riferimento Europe/Rome).'
    );
  }
  if (contactDate && isValidCalendarDate(contactDate) && cleaned <= contactDate) {
    throw new RecallContactServiceError(
      'La data del prossimo promemoria deve essere successiva alla data del contatto.'
    );
  }
  return cleaned;
}

function formatRecallContactError(
  error: SupabaseLikeError | null,
  fallbackMessage: string
): RecallContactServiceError {
  if (!error) {
    return new RecallContactServiceError(fallbackMessage);
  }

  const code = error.code;
  const msg = (error.message || '').toLowerCase();

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('relation "public.recall_contacts" does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  ) {
    return new RecallContactServiceError(
      'La tabella dei ricontatti non è ancora disponibile su Supabase.',
      code
    );
  }

  if (code === '22008') {
    return new RecallContactServiceError(
      error.message ||
        'Le date inserite non sono valide rispetto alla data odierna (riferimento Europe/Rome).',
      code
    );
  }

  if (code === '23514') {
    return new RecallContactServiceError(
      'Alcuni dati del ricontatto non rispettano i vincoli consentiti.',
      code
    );
  }

  if (code === '23503') {
    return new RecallContactServiceError(
      'Il cliente selezionato non esiste più o non è associato al tuo account.',
      code
    );
  }

  if (code === '42501' || msg.includes('row-level security') || msg.includes('permission denied')) {
    return new RecallContactServiceError(
      'Non sei autorizzato a eseguire questa operazione su questo ricontatto.',
      code
    );
  }

  if (code === 'PGRST116') {
    return new RecallContactServiceError(
      'Il ricontatto non è più disponibile (potrebbe essere stato eliminato).',
      code
    );
  }

  if (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed')
  ) {
    return new RecallContactServiceError(
      'Errore di rete: impossibile contattare il server. Riprova tra un istante.',
      code
    );
  }

  return new RecallContactServiceError(error.message || fallbackMessage, code);
}

/**
 * Confronta due eventi ricontatto in ordine decrescente: created_at DESC, id DESC.
 */
export function sortRecallContactsDesc(
  contacts: readonly RecallContact[]
): RecallContact[] {
  return [...contacts].sort((a, b) => {
    const timeA = Date.parse(a.createdAt);
    const timeB = Date.parse(b.createdAt);
    if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
      return timeB - timeA;
    }
    if (a.createdAt !== b.createdAt) {
      return b.createdAt.localeCompare(a.createdAt);
    }
    return b.id.localeCompare(a.id);
  });
}

/**
 * Raggruppa una lista piatta di ricontatti per clientId, mantenendo l'ordine più recente -> meno recente.
 */
export function groupRecallContactsByClientId(
  contacts: readonly RecallContact[]
): Map<string, RecallContact[]> {
  const grouped = new Map<string, RecallContact[]>();
  for (const contact of sortRecallContactsDesc(contacts)) {
    const existing = grouped.get(contact.clientId);
    if (existing) {
      existing.push(contact);
    } else {
      grouped.set(contact.clientId, [contact]);
    }
  }
  return grouped;
}

/**
 * Data calendario YYYY-MM-DD usata per stabilire se un evento appartiene al ciclo corrente.
 * Per 'contact' è contactDate; per 'snooze' è la data di creazione in Europe/Rome.
 */
export function getRecallContactReferenceDate(event: RecallContact): string | null {
  if (event.eventType === 'contact') {
    const dateStr = event.contactDate?.trim() || '';
    return isValidCalendarDate(dateStr) ? dateStr : null;
  }
  return getRomeDateFromIsoTimestamp(event.createdAt);
}

/**
 * Determina la data di riattivazione (inclusiva: il cliente può ricomparire quando today >= until).
 */
export function getRecallSuppressionUntil(
  event: RecallContact
): { until: string; isDefaultCooldown: boolean } | null {
  if (event.nextReminderDate && isValidCalendarDate(event.nextReminderDate)) {
    return {
      until: event.nextReminderDate,
      isDefaultCooldown: false,
    };
  }

  if (
    event.eventType === 'contact' &&
    event.contactDate &&
    isValidCalendarDate(event.contactDate)
  ) {
    const until = addDays(event.contactDate, DEFAULT_CONTACT_COOLDOWN_DAYS);
    if (until) {
      return {
        until,
        isDefaultCooldown: true,
      };
    }
  }

  return null;
}

/**
 * Applica le regole di soppressione temporanea ai candidati già calcolati dal motore di ricontatto.
 * Non modifica recallEngine.ts: un errore/assenza di ricontatti mantiene visibili tutti i candidati.
 */
export function partitionRecallCandidatesBySuppression(
  candidates: readonly RecallCandidate[],
  contactsByClient: ReadonlyMap<string, readonly RecallContact[]> | undefined,
  todayRome: string = getRomeTodayString()
): {
  activeCandidates: RecallCandidate[];
  suppressedCandidates: SuppressedRecallCandidate[];
} {
  const activeCandidates: RecallCandidate[] = [];
  const suppressedCandidates: SuppressedRecallCandidate[] = [];

  for (const candidate of candidates) {
    const clientEvents = contactsByClient?.get(candidate.client.id);
    if (!clientEvents || clientEvents.length === 0) {
      activeCandidates.push(candidate);
      continue;
    }

    const lastVisitDate = candidate.lastAppointmentDate?.trim() || '';
    const validForCurrentCycle = clientEvents.filter((event) => {
      if (event.clientId !== candidate.client.id) return false;
      const refDate = getRecallContactReferenceDate(event);
      if (!refDate) return false;
      // Se l'ultima visita è valida, ignora tutti gli eventi precedenti ad essa
      if (isValidCalendarDate(lastVisitDate) && refDate < lastVisitDate) {
        return false;
      }
      return true;
    });

    if (validForCurrentCycle.length === 0) {
      activeCandidates.push(candidate);
      continue;
    }

    const latestEvent = sortRecallContactsDesc(validForCurrentCycle)[0];
    const suppression = getRecallSuppressionUntil(latestEvent);

    if (suppression && todayRome < suppression.until) {
      suppressedCandidates.push({
        ...candidate,
        suppressionReason: latestEvent.eventType,
        suppressedUntil: suppression.until,
        lastEvent: latestEvent,
        isDefaultCooldown: suppression.isDefaultCooldown,
      });
    } else {
      activeCandidates.push(candidate);
    }
  }

  suppressedCandidates.sort((a, b) => {
    if (a.suppressedUntil !== b.suppressedUntil) {
      return a.suppressedUntil.localeCompare(b.suppressedUntil);
    }
    return `${a.client.lastName} ${a.client.firstName}`.localeCompare(
      `${b.client.lastName} ${b.client.firstName}`
    );
  });

  return { activeCandidates, suppressedCandidates };
}

export const recallContactService = {
  /**
   * Carica tutti i ricontatti dell'utente autenticato basandosi esclusivamente sulla sessione Supabase e RLS.
   */
  async getRecallContactsByUser(): Promise<RecallContact[]> {
    const supabase = getSupabase();
    if (!supabase) {
      throw new RecallContactServiceError('Client Supabase non inizializzato.');
    }

    const allRows: RecallContactRow[] = [];
    let from = 0;

    while (true) {
      const to = from + RECALL_CONTACTS_PAGE_SIZE - 1;
      const { data, error } = await supabase
        .from('recall_contacts')
        .select(RECALL_CONTACT_SELECT_COLUMNS)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);

      if (error) {
        throw formatRecallContactError(
          error,
          'Impossibile recuperare lo storico dei ricontatti.'
        );
      }

      const batch = (data as RecallContactRow[] | null) ?? [];
      allRows.push(...batch);

      if (batch.length < RECALL_CONTACTS_PAGE_SIZE) {
        break;
      }
      from += RECALL_CONTACTS_PAGE_SIZE;
    }

    return allRows.map(mapRowToRecallContact);
  },

  /**
   * Carica lo storico ricontatti di un singolo cliente (ordinato dal più recente al più vecchio).
   */
  async getRecallContactsByClient(clientId: string): Promise<RecallContact[]> {
    const cleanClientId = cleanRequiredId(clientId, 'Identificativo cliente');

    const supabase = getSupabase();
    if (!supabase) {
      throw new RecallContactServiceError('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('recall_contacts')
      .select(RECALL_CONTACT_SELECT_COLUMNS)
      .eq('client_id', cleanClientId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });

    if (error) {
      throw formatRecallContactError(
        error,
        'Impossibile recuperare lo storico dei ricontatti del cliente.'
      );
    }

    return ((data as RecallContactRow[] | null) ?? []).map(mapRowToRecallContact);
  },

  /**
   * Registra un contatto ('contact') o un rinvio ('snooze').
   * Non invia id, user_id, created_at o updated_at: vengono gestiti da DEFAULT auth.uid(), RLS e trigger DB.
   */
  async createRecallContact(input: RecallContactCreateInput): Promise<RecallContact> {
    const cleanClientId = cleanRequiredId(input.clientId, 'Identificativo cliente');
    const eventType = normalizeEventType(input.eventType);
    const todayRome = getRomeTodayString();
    const notes = validateNotes(input.notes);

    let channel: RecallContactChannel | null = null;
    let contactDate: string | null = null;
    let nextReminderDate: string | null = null;

    if (eventType === 'contact') {
      channel = normalizeChannel('contact', input.channel ?? null);
      contactDate = validateContactDate(input.contactDate ?? todayRome, todayRome);
      const rawReminder = input.nextReminderDate?.trim();
      nextReminderDate = rawReminder
        ? validateNextReminderDate(rawReminder, todayRome, contactDate)
        : null;
    } else {
      channel = null;
      contactDate = null;
      if (!input.nextReminderDate || !input.nextReminderDate.trim()) {
        throw new RecallContactServiceError(
          'Seleziona una data futura per rimandare il promemoria.'
        );
      }
      nextReminderDate = validateNextReminderDate(input.nextReminderDate, todayRome);
    }

    const supabase = getSupabase();
    if (!supabase) {
      throw new RecallContactServiceError('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('recall_contacts')
      .insert({
        client_id: cleanClientId,
        event_type: eventType,
        channel,
        contact_date: contactDate,
        next_reminder_date: nextReminderDate,
        notes,
      })
      .select(RECALL_CONTACT_SELECT_COLUMNS)
      .single();

    if (error) {
      throw formatRecallContactError(
        error,
        eventType === 'contact'
          ? 'Impossibile registrare il ricontatto.'
          : 'Impossibile rimandare il promemoria.'
      );
    }

    return mapRowToRecallContact(data as RecallContactRow);
  },

  /**
   * Aggiorna esclusivamente next_reminder_date e/o notes nel rispetto dei permessi di colonna DB.
   * I campi storici originali (event_type, channel, contact_date, created_at) non vengono mai inviati.
   */
  async updateRecallContact(
    contactId: string,
    input: RecallContactUpdateInput,
    currentEvent?: Pick<RecallContact, 'eventType' | 'contactDate' | 'nextReminderDate'>
  ): Promise<RecallContact> {
    const cleanContactId = cleanRequiredId(contactId, 'Identificativo ricontatto');
    const todayRome = getRomeTodayString();

    const updatePayload: {
      next_reminder_date?: string | null;
      notes?: string | null;
    } = {};

    if (Object.prototype.hasOwnProperty.call(input, 'nextReminderDate')) {
      const rawReminder =
        input.nextReminderDate === null || input.nextReminderDate === undefined
          ? null
          : input.nextReminderDate.trim() || null;

      if (currentEvent?.eventType === 'snooze' && rawReminder === null) {
        throw new RecallContactServiceError(
          'Un promemoria rimandato deve avere sempre una data futura.'
        );
      }

      const reminderChanged =
        !currentEvent || rawReminder !== (currentEvent.nextReminderDate ?? null);

      if (reminderChanged) {
        updatePayload.next_reminder_date = rawReminder
          ? validateNextReminderDate(rawReminder, todayRome, currentEvent?.contactDate ?? null)
          : null;
      }
    }

    if (Object.prototype.hasOwnProperty.call(input, 'notes')) {
      updatePayload.notes = validateNotes(input.notes);
    }

    if (Object.keys(updatePayload).length === 0) {
      throw new RecallContactServiceError('Nessuna modifica da salvare.');
    }

    const supabase = getSupabase();
    if (!supabase) {
      throw new RecallContactServiceError('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('recall_contacts')
      .update(updatePayload)
      .eq('id', cleanContactId)
      .select(RECALL_CONTACT_SELECT_COLUMNS)
      .maybeSingle();

    if (error) {
      throw formatRecallContactError(
        error,
        'Impossibile aggiornare il ricontatto.'
      );
    }

    if (!data) {
      throw new RecallContactServiceError(
        'Il ricontatto non è più disponibile (potrebbe essere stato eliminato).'
      );
    }

    return mapRowToRecallContact(data as RecallContactRow);
  },

  /**
   * Elimina un evento dalla cronologia dei ricontatti (consentito da RLS per il solo proprietario).
   */
  async deleteRecallContact(contactId: string): Promise<void> {
    const cleanContactId = cleanRequiredId(contactId, 'Identificativo ricontatto');

    const supabase = getSupabase();
    if (!supabase) {
      throw new RecallContactServiceError('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('recall_contacts')
      .delete()
      .eq('id', cleanContactId)
      .select('id');

    if (error) {
      throw formatRecallContactError(
        error,
        'Impossibile eliminare il ricontatto.'
      );
    }

    if (!data || data.length === 0) {
      throw new RecallContactServiceError(
        'Il ricontatto non è più disponibile o è già stato eliminato.'
      );
    }
  },
};
