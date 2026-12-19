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

export interface RecallCandidate {
  client: Client;
  daysSinceLast: number;
  overdueDays: number;
  isOverdue: boolean;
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
