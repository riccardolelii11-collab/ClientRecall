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
