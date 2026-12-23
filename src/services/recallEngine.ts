import {
  Appointment,
  Client,
  ClientRecallInsight,
  MessageStyle,
  RecallCandidate,
  RecallFrequencySource,
} from '../types';
import {
  getRomeTodayString,
  isValidCalendarDate,
  MIN_APPOINTMENT_DATE,
} from './appointmentService';

const MIN_VALID_VISITS_FOR_AVERAGE = 3;
const DEFAULT_USUAL_FREQUENCY_DAYS = 30;
const MAX_FREQUENCY_DAYS = 3650;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

function parseUtcTimestamp(dateStr: string): number | null {
  if (!isValidCalendarDate(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function normalizeUsualFrequencyDays(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_USUAL_FREQUENCY_DAYS;
  }
  const rounded = Math.round(value);
  return Math.max(1, Math.min(MAX_FREQUENCY_DAYS, rounded));
}

function isValidHistoricalDate(dateStr: string, todayRome: string): boolean {
  const cleaned = dateStr.trim();
  return (
    isValidCalendarDate(cleaned) &&
    cleaned >= MIN_APPOINTMENT_DATE &&
    cleaned <= todayRome
  );
}

/**
 * Calcola la differenza in giorni interi tra due date calendario YYYY-MM-DD (dateA - dateB)
 * utilizzando aritmetica UTC pura per evitare distorsioni legate al cambio d'ora (DST).
 */
export function diffDays(dateAStr: string, dateBStr: string): number {
  const tsA = parseUtcTimestamp(dateAStr);
  const tsB = parseUtcTimestamp(dateBStr);
  if (tsA === null || tsB === null) return 0;
  return Math.round((tsA - tsB) / MS_PER_DAY);
}

/**
 * Somma un numero intero di giorni a una data calendario YYYY-MM-DD.
 * Restituisce null se la data di partenza non è valida.
 */
export function addDays(dateStr: string, days: number): string | null {
  const ts = parseUtcTimestamp(dateStr);
  if (ts === null || !Number.isFinite(days)) return null;
  const result = new Date(ts + Math.round(days) * MS_PER_DAY);
  const year = result.getUTCFullYear();
  const month = String(result.getUTCMonth() + 1).padStart(2, '0');
  const day = String(result.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formatta una data YYYY-MM-DD in formato italiano leggibile (es. "14 ott 2026")
 */
export function formatDateIT(dateStr: string): string {
  if (!dateStr) return '—';
  const ts = parseUtcTimestamp(dateStr);
  if (ts === null) return dateStr;
  return new Intl.DateTimeFormat('it-IT', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(ts));
}

function getValidClientAppointments(
  client: Client,
  rawAppointments: readonly Appointment[] | undefined,
  todayRome: string
): Appointment[] {
  if (!rawAppointments || rawAppointments.length === 0) {
    return [];
  }

  const seenIds = new Set<string>();
  const valid: Appointment[] = [];

  for (const appointment of rawAppointments) {
    if (
      !appointment ||
      appointment.clientId !== client.id ||
      appointment.userId !== client.userId ||
      !appointment.id ||
      seenIds.has(appointment.id)
    ) {
      continue;
    }

    const cleanedDate = appointment.appointmentDate.trim();
    if (!isValidHistoricalDate(cleanedDate, todayRome)) {
      continue;
    }

    seenIds.add(appointment.id);
    valid.push(
      cleanedDate === appointment.appointmentDate
        ? appointment
        : { ...appointment, appointmentDate: cleanedDate }
    );
  }

  // Ordine deterministico dal più recente al più vecchio (coerente con appointmentService)
  valid.sort((a, b) => {
    if (a.appointmentDate !== b.appointmentDate) {
      return b.appointmentDate.localeCompare(a.appointmentDate);
    }
    if (a.createdAt !== b.createdAt) {
      return b.createdAt.localeCompare(a.createdAt);
    }
    return b.id.localeCompare(a.id);
  });

  return valid;
}

/**
 * Valuta lo stato di ritorno di un singolo cliente usando lo storico appuntamenti
 * (se presenti almeno 3 date di visita valide distinte) oppure usual_frequency_days.
 */
export function evaluateClientRecall(
  client: Client,
  rawAppointments: readonly Appointment[] | undefined,
  todayRome: string = getRomeTodayString()
): ClientRecallInsight {
  const validAppointments = getValidClientAppointments(client, rawAppointments, todayRome);

  // Date distinte in ordine crescente: evita che più servizi nella stessa giornata
  // generino intervalli di 0 giorni che falsano la media di ritorno.
  const uniqueDatesAsc = Array.from(
    new Set(validAppointments.map((a) => a.appointmentDate))
  ).sort((a, b) => a.localeCompare(b));

  const usualFrequencyDays = normalizeUsualFrequencyDays(client.usualFrequencyDays);
  let effectiveFrequencyDays = usualFrequencyDays;
  let frequencySource: RecallFrequencySource = 'usual';

  if (uniqueDatesAsc.length >= MIN_VALID_VISITS_FOR_AVERAGE) {
    let totalIntervalDays = 0;
    const intervalsCount = uniqueDatesAsc.length - 1;
    for (let i = 1; i < uniqueDatesAsc.length; i += 1) {
      totalIntervalDays += diffDays(uniqueDatesAsc[i], uniqueDatesAsc[i - 1]);
    }
    const avgIntervalDays = Math.round(totalIntervalDays / intervalsCount);
    if (Number.isFinite(avgIntervalDays) && avgIntervalDays >= 1) {
      effectiveFrequencyDays = Math.min(MAX_FREQUENCY_DAYS, avgIntervalDays);
      frequencySource = 'history';
    }
  }

  const latestAppointment = validAppointments[0];
  const fallbackDate = client.lastAppointmentDate?.trim() || '';
  const lastAppointmentDate = latestAppointment?.appointmentDate || fallbackDate;
  const lastService = (latestAppointment?.service || client.service || '').trim();

  if (!isValidCalendarDate(lastAppointmentDate)) {
    return {
      client,
      lastAppointmentDate,
      lastService,
      daysSinceLast: 0,
      effectiveFrequencyDays,
      frequencySource,
      validVisitsCount: uniqueDatesAsc.length,
      expectedReturnDate: null,
      overdueDays: 0,
      isOverdue: false,
    };
  }

  // Se la data è nel futuro rispetto a Europe/Rome, non generare ritardi fittizi
  if (lastAppointmentDate > todayRome) {
    return {
      client,
      lastAppointmentDate,
      lastService,
      daysSinceLast: 0,
      effectiveFrequencyDays,
      frequencySource,
      validVisitsCount: uniqueDatesAsc.length,
      expectedReturnDate: addDays(lastAppointmentDate, effectiveFrequencyDays),
      overdueDays: 0,
      isOverdue: false,
    };
  }

  const daysSinceLast = Math.max(0, diffDays(todayRome, lastAppointmentDate));
  const expectedReturnDate = addDays(lastAppointmentDate, effectiveFrequencyDays);
  const rawOverdueDays = expectedReturnDate
    ? diffDays(todayRome, expectedReturnDate)
    : 0;
  const isOverdue = rawOverdueDays > 0;
  const overdueDays = Math.max(0, rawOverdueDays);

  return {
    client,
    lastAppointmentDate,
    lastService,
    daysSinceLast,
    effectiveFrequencyDays,
    frequencySource,
    validVisitsCount: uniqueDatesAsc.length,
    expectedReturnDate,
    overdueDays,
    isOverdue,
  };
}

/**
 * Raggruppa una lista piatta di appuntamenti per clientId.
 */
export function groupAppointmentsByClientId(
  appointments: readonly Appointment[]
): Map<string, Appointment[]> {
  const grouped = new Map<string, Appointment[]>();
  for (const appointment of appointments) {
    const existing = grouped.get(appointment.clientId);
    if (existing) {
      existing.push(appointment);
    } else {
      grouped.set(appointment.clientId, [appointment]);
    }
  }
  return grouped;
}

/**
 * Valuta tutti i clienti utilizzando un unico riferimento giornaliero Europe/Rome.
 */
export function evaluateClientsForRecall(
  clients: readonly Client[],
  appointmentsByClient?: ReadonlyMap<string, readonly Appointment[]>,
  todayRome: string = getRomeTodayString()
): ClientRecallInsight[] {
  return clients.map((client) =>
    evaluateClientRecall(client, appointmentsByClient?.get(client.id), todayRome)
  );
}

/**
 * Estrae e ordina i clienti la cui data prevista di ritorno è stata superata.
 */
export function selectRecallCandidates(
  insights: readonly ClientRecallInsight[]
): RecallCandidate[] {
  return insights
    .filter(
      (item): item is RecallCandidate =>
        item.isOverdue && item.expectedReturnDate !== null
    )
    .sort((a, b) => {
      // Ordina per proporzione di ritardo rispetto alla propria frequenza effettiva,
      // poi per giorni di ritardo assoluti, infine alfabeticamente per determinismo.
      const ratioA = a.daysSinceLast / Math.max(1, a.effectiveFrequencyDays);
      const ratioB = b.daysSinceLast / Math.max(1, b.effectiveFrequencyDays);
      if (Math.abs(ratioB - ratioA) > 0.05) {
        return ratioB - ratioA;
      }
      if (b.overdueDays !== a.overdueDays) {
        return b.overdueDays - a.overdueDays;
      }
      return `${a.client.lastName} ${a.client.firstName}`.localeCompare(
        `${b.client.lastName} ${b.client.firstName}`
      );
    });
}

/**
 * Individua i clienti che hanno superato la data prevista di ritorno rispetto
 * alla media storica (>= 3 visite valide) o alla frequenza abituale.
 */
export function analyzeClientsForRecall(
  clients: readonly Client[],
  appointmentsByClient?: ReadonlyMap<string, readonly Appointment[]>
): RecallCandidate[] {
  return selectRecallCandidates(
    evaluateClientsForRecall(clients, appointmentsByClient)
  );
}

/**
 * Prepara un messaggio personalizzato modificabile in base allo stile scelto
 */
export function buildPersonalizedMessage(
  client: Client,
  daysSinceLast: number,
  style: MessageStyle,
  senderName?: string,
  serviceOverride?: string
): string {
  const firstName = client.firstName.trim() || 'Cliente';
  const service = (serviceOverride ?? client.service).trim() || 'il tuo ultimo appuntamento';
  const signature = senderName?.trim() ? `\n\nA presto,\n${senderName.trim()}` : '\n\nA presto!';

  if (style === 'breve') {
    return `Ciao ${firstName}, come stai? Sono passati circa ${daysSinceLast} giorni dal tuo ultimo appuntamento (${service}). Se ti fa piacere fissare il prossimo, scrivimi pure quando preferisci!${signature}`;
  }

  if (style === 'diretto') {
    return `Ciao ${firstName}, ti scrivo un breve promemoria per ${service}. Visto che è trascorso un po' di tempo dall'ultima volta (${daysSinceLast} giorni fa), ho alcune disponibilità nei prossimi giorni se desideri prenotare.${signature}`;
  }

  // Default: 'cordiale'
  return `Ciao ${firstName}, spero che stia andando tutto bene!\n\nTi scrivo perché è passato un po' di tempo dal tuo ultimo appuntamento per ${service} (circa ${daysSinceLast} giorni fa) e volevo sapere come va.\n\nSe hai bisogno di fissare una nuova seduta, rispondimi pure con i giorni o gli orari che preferisci.${signature}`;
}
