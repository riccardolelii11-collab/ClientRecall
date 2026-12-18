import { ProfessionalProfile, ProfessionalProfileInput } from '../types';
import { getSupabase } from './supabaseClient';

const REPLY_TO_EMAIL_REGEX = /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]{2,}$/;
const LOGO_PATH_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg)$/;

interface ProfessionalProfileRow {
  id: string;
  user_id: string;
  business_name: string;
  first_name: string;
  last_name: string;
  reply_to_email: string | null;
  logo_path: string | null;
  logo_updated_at: string | null;
  welcome_dismissed: boolean;
  created_at: string;
  updated_at: string;
}

function mapRowToProfile(row: ProfessionalProfileRow): ProfessionalProfile {
  return {
    id: row.id,
    userId: row.user_id,
    businessName: row.business_name ?? '',
    firstName: row.first_name ?? '',
    lastName: row.last_name ?? '',
    replyToEmail: row.reply_to_email ?? null,
    logoPath: row.logo_path ?? null,
    logoUpdatedAt: row.logo_updated_at ?? null,
    welcomeDismissed: Boolean(row.welcome_dismissed),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatProfileSupabaseError(
  error: { code?: string; message?: string } | null,
  fallbackMessage: string
): Error {
  if (!error) {
    return new Error(fallbackMessage);
  }

  const msg = (error.message || '').toLowerCase();
  if (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('relation "public.professional_profiles" does not exist') ||
    msg.includes('could not find the table')
  ) {
    return new Error('La tabella "professional_profiles" non è disponibile su Supabase.');
  }

  if (error.code === '42501' || msg.includes('row-level security')) {
    return new Error('Non sei autorizzato a leggere o modificare questo profilo professionale.');
  }

  if (error.code === '23514') {
    return new Error(
      'Alcuni dati del profilo non rispettano il formato o la lunghezza massima consentita.'
    );
  }

  return new Error(error.message || fallbackMessage);
}

function normalizeSingleLineText(value: string, maxLength: number, fieldLabel: string): string {
  const cleaned = value.replace(/[\r\n]+/g, ' ').trim();
  if (cleaned.length > maxLength) {
    throw new Error(`${fieldLabel} non può superare ${maxLength} caratteri.`);
  }
  return cleaned;
}

function normalizeReplyToEmail(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 254 || /[\r\n]/.test(trimmed) || !REPLY_TO_EMAIL_REGEX.test(trimmed)) {
    throw new Error('Inserisci un indirizzo email valido per le risposte dei clienti.');
  }
  return trimmed;
}

function normalizeLogoPath(value: string | null, userId: string): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (
    trimmed.length > 255 ||
    !trimmed.startsWith(`${userId}/`) ||
    !LOGO_PATH_REGEX.test(trimmed)
  ) {
    throw new Error('Percorso logo non valido per il profilo corrente.');
  }
  return trimmed;
}

export const profileService = {
  async getProfile(userId: string): Promise<ProfessionalProfile | null> {
    const cleanUserId = userId.trim();
    if (!cleanUserId) {
      throw new Error('Identificativo utente mancante.');
    }

    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const { data, error } = await supabase
      .from('professional_profiles')
      .select('*')
      .eq('user_id', cleanUserId)
      .maybeSingle();

    if (error) {
      throw formatProfileSupabaseError(
        error,
        'Impossibile recuperare il profilo professionale.'
      );
    }

    if (!data) {
      return null;
    }

    return mapRowToProfile(data as ProfessionalProfileRow);
  },

  async upsertProfile(
    userId: string,
    data: ProfessionalProfileInput
  ): Promise<ProfessionalProfile> {
    const cleanUserId = userId.trim();
    if (!cleanUserId) {
      throw new Error('Identificativo utente mancante.');
    }

    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const payload: {
      user_id: string;
      business_name: string;
      first_name: string;
      last_name: string;
      reply_to_email: string | null;
      updated_at: string;
      logo_path?: string | null;
      logo_updated_at?: string | null;
      welcome_dismissed?: boolean;
    } = {
      user_id: cleanUserId,
      business_name: normalizeSingleLineText(data.businessName, 120, 'Il nome dell’attività'),
      first_name: normalizeSingleLineText(data.firstName, 80, 'Il nome'),
      last_name: normalizeSingleLineText(data.lastName, 80, 'Il cognome'),
      reply_to_email: normalizeReplyToEmail(data.replyToEmail),
      updated_at: new Date().toISOString(),
    };

    if (data.logoPath !== undefined) {
      payload.logo_path = normalizeLogoPath(data.logoPath, cleanUserId);
    }

    if (data.logoUpdatedAt !== undefined) {
      payload.logo_updated_at = data.logoUpdatedAt;
    }

    if (data.welcomeDismissed !== undefined) {
      payload.welcome_dismissed = Boolean(data.welcomeDismissed);
    }

    const { data: savedRow, error } = await supabase
      .from('professional_profiles')
      .upsert(payload, { onConflict: 'user_id' })
      .select()
      .single();

    if (error) {
      throw formatProfileSupabaseError(
        error,
        'Impossibile salvare il profilo professionale.'
      );
    }

    return mapRowToProfile(savedRow as ProfessionalProfileRow);
  },

  async dismissWelcome(userId: string): Promise<ProfessionalProfile> {
    const cleanUserId = userId.trim();
    if (!cleanUserId) {
      throw new Error('Identificativo utente mancante.');
    }

    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Client Supabase non inizializzato.');
    }

    const { data: savedRow, error } = await supabase
      .from('professional_profiles')
      .upsert(
        {
          user_id: cleanUserId,
          welcome_dismissed: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )
      .select()
      .single();

    if (error) {
      throw formatProfileSupabaseError(
        error,
        'Impossibile aggiornare lo stato dell’area di benvenuto.'
      );
    }

    return mapRowToProfile(savedRow as ProfessionalProfileRow);
  },
};
