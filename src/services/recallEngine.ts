import { Client, MessageStyle, RecallCandidate } from '../types';

/**
 * Restituisce la data locale corrente in formato YYYY-MM-DD
 */
export function getLocalTodayString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Calcola la differenza in giorni interi tra due date YYYY-MM-DD
 */
export function diffDays(dateAStr: string, dateBStr: string): number {
  const [y1, m1, d1] = dateAStr.split('-').map(Number);
  const [y2, m2, d2] = dateBStr.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const dateA = Date.UTC(y1, m1 - 1, d1);
  const dateB = Date.UTC(y2, m2 - 1, d2);
  return Math.round((dateA - dateB) / (1000 * 60 * 60 * 24));
}

/**
 * Formatta una data YYYY-MM-DD in formato italiano leggibile (es. "14 ott 2026")
 */
export function formatDateIT(dateStr: string): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('it-IT', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Individua i clienti che non tornano da troppo tempo rispetto alla loro frequenza abituale
 */
export function analyzeClientsForRecall(clients: Client[]): RecallCandidate[] {
  const today = getLocalTodayString();

  return clients
    .map((client) => {
      const daysSinceLast = Math.max(0, diffDays(today, client.lastAppointmentDate));
      const frequency = Math.max(1, client.usualFrequencyDays || 30);
      const overdueDays = Math.max(0, daysSinceLast - frequency);
      const isOverdue = daysSinceLast > frequency;

      return {
        client,
        daysSinceLast,
        overdueDays,
        isOverdue,
      };
    })
    .filter((item) => item.isOverdue)
    .sort((a, b) => {
      // Ordina per proporzione di ritardo rispetto alla propria frequenza, poi per giorni di ritardo
      const ratioA = a.daysSinceLast / Math.max(1, a.client.usualFrequencyDays);
      const ratioB = b.daysSinceLast / Math.max(1, b.client.usualFrequencyDays);
      if (Math.abs(ratioB - ratioA) > 0.05) {
        return ratioB - ratioA;
      }
      return b.overdueDays - a.overdueDays;
    });
}

/**
 * Prepara un messaggio personalizzato modificabile in base allo stile scelto
 */
export function buildPersonalizedMessage(
  client: Client,
  daysSinceLast: number,
  style: MessageStyle,
  senderName?: string
): string {
  const firstName = client.firstName.trim() || 'Cliente';
  const service = client.service.trim() || 'il tuo ultimo appuntamento';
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
