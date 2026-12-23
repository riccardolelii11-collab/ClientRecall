export type NavTab = 'clients' | 'recalls' | 'profile';

export interface Client {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  phone: string;
  service: string;
  lastAppointmentDate: string; // YYYY-MM-DD
  usualFrequencyDays: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClientInput {
  firstName: string;
  lastName: string;
  phone: string;
  service: string;
  lastAppointmentDate: string;
  usualFrequencyDays: number;
}

export type RecallFrequencySource = 'history' | 'usual';

export interface ClientRecallInsight {
  client: Client;
  lastAppointmentDate: string; // YYYY-MM-DD (da storico valido o fallback cliente)
  lastService: string; // servizio dell'ultimo appuntamento valido o fallback cliente
  daysSinceLast: number;
  effectiveFrequencyDays: number; // media storica (>= 3 date di visita valide) o usualFrequencyDays
  frequencySource: RecallFrequencySource;
  validVisitsCount: number; // numero di date di visita valide distinte nello storico
  expectedReturnDate: string | null; // YYYY-MM-DD
  overdueDays: number;
  isOverdue: boolean;
}

export interface RecallCandidate extends ClientRecallInsight {
  expectedReturnDate: string;
  isOverdue: true;
}

export type MessageStyle = 'cordiale' | 'breve' | 'diretto';

export interface ProfessionalProfile {
  id: string;
  userId: string;
  businessName: string;
  firstName: string;
  lastName: string;
  replyToEmail: string | null;
  logoPath: string | null;
  logoUpdatedAt: string | null;
  welcomeDismissed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProfessionalProfileInput {
  businessName: string;
  firstName: string;
  lastName: string;
  replyToEmail?: string | null;
  logoPath?: string | null;
  logoUpdatedAt?: string | null;
  welcomeDismissed?: boolean;
}

export interface ClientDetailsInput {
  firstName: string;
  lastName: string;
  phone: string;
  usualFrequencyDays: number;
}

export interface ClientCreateInput {
  firstName: string;
  lastName: string;
  phone: string;
  service: string;
  appointmentDate: string; // YYYY-MM-DD
  usualFrequencyDays: number;
  notes?: string | null;
}

export type AppointmentSource = 'manual' | 'migrated_snapshot';

export interface Appointment {
  id: string;
  userId: string;
  clientId: string;
  appointmentDate: string; // YYYY-MM-DD
  service: string;
  notes: string | null;
  source: AppointmentSource;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentInput {
  appointmentDate: string; // YYYY-MM-DD
  service: string;
  notes?: string | null;
}

export type RecallContactChannel = 'whatsapp' | 'phone' | 'email' | 'other';

export type RecallContactEventType = 'contact' | 'snooze';

export interface RecallContact {
  id: string;
  userId: string;
  clientId: string;
  eventType: RecallContactEventType;
  channel: RecallContactChannel | null;
  contactDate: string | null; // YYYY-MM-DD (valorizzato solo per 'contact')
  nextReminderDate: string | null; // YYYY-MM-DD (obbligatorio per 'snooze', opzionale per 'contact')
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecallContactCreateInput {
  clientId: string;
  eventType: RecallContactEventType;
  channel?: RecallContactChannel | null;
  contactDate?: string | null;
  nextReminderDate?: string | null;
  notes?: string | null;
}

export interface RecallContactUpdateInput {
  nextReminderDate?: string | null;
  notes?: string | null;
}

export interface SuppressedRecallCandidate extends RecallCandidate {
  suppressionReason: RecallContactEventType;
  suppressedUntil: string; // YYYY-MM-DD (data di riattivazione in Europe/Rome)
  lastEvent: RecallContact;
  isDefaultCooldown: boolean;
}
