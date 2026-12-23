import { ImportColumnMapping, ImportFieldKey } from '../types/import';

export interface ImportFieldDefinition {
  key: ImportFieldKey;
  label: string;
  group: 'client' | 'appointment';
  description: string;
  requiredHint?: string;
}

export const IMPORT_FIELD_DEFINITIONS: readonly ImportFieldDefinition[] = [
  {
    key: 'firstName',
    label: 'Nome',
    group: 'client',
    description: 'Nome di battesimo del cliente.',
    requiredHint: 'Obbligatorio (o usa Nome completo)',
  },
  {
    key: 'lastName',
    label: 'Cognome',
    group: 'client',
    description: 'Cognome del cliente.',
    requiredHint: 'Obbligatorio (o usa Nome completo)',
  },
  {
    key: 'fullName',
    label: 'Nome completo (es. Mario Rossi)',
    group: 'client',
    description: 'Diviso automaticamente in Nome e Cognome solo se selezionato esplicitamente.',
  },
  {
    key: 'phone',
    label: 'Telefono',
    group: 'client',
    description: 'Facoltativo; usato per distinguere omonimi e contattare il cliente.',
  },
  {
    key: 'clientService',
    label: 'Servizio (cliente)',
    group: 'client',
    description: 'Usato se non è presente un servizio specifico per l’appuntamento.',
  },
  {
    key: 'usualFrequencyDays',
    label: 'Frequenza abituale (giorni)',
    group: 'client',
    description: 'Intero tra 1 e 3650. Se mancante, viene impostato a 30 giorni con avviso.',
  },
  {
    key: 'lastAppointmentDate',
    label: 'Data ultima visita',
    group: 'client',
    description: 'Usata come data visita se il file ha una sola riga per cliente.',
  },
  {
    key: 'appointmentDate',
    label: 'Data appuntamento',
    group: 'appointment',
    description: 'Data della singola visita storica (supporta più righe per cliente).',
  },
  {
    key: 'appointmentService',
    label: 'Servizio effettuato',
    group: 'appointment',
    description: 'Servizio della singola visita (su una sola riga, max 200 caratteri).',
  },
  {
    key: 'notes',
    label: 'Note visita',
    group: 'appointment',
    description: 'Facoltative (max 2000 caratteri).',
  },
];

const FIELD_ALIAS_MAP: Record<ImportFieldKey, readonly string[]> = {
  firstName: [
    'nome',
    'first name',
    'firstname',
    'first_name',
    'given name',
    'nome cliente',
    'name first',
    'forename',
  ],
  lastName: [
    'cognome',
    'last name',
    'lastname',
    'last_name',
    'surname',
    'family name',
    'cognome cliente',
  ],
  fullName: [
    'nome completo',
    'cliente',
    'nominativo',
    'full name',
    'fullname',
    'client',
    'client name',
    'customer',
    'customer name',
    'nome e cognome',
    'cognome e nome',
    'ragione sociale',
    'paziente',
  ],
  phone: [
    'telefono',
    'tel',
    'cellulare',
    'cell',
    'mobile',
    'phone',
    'phone number',
    'numero',
    'numero telefono',
    'numero di telefono',
    'whatsapp',
    'contatto',
    'tel mobile',
  ],
  usualFrequencyDays: [
    'frequenza',
    'frequenza abituale',
    'frequenza giorni',
    'frequenza in giorni',
    'ogni giorni',
    'giorni ritorno',
    'intervallo',
    'intervallo giorni',
    'frequency',
    'frequency days',
    'usual frequency',
    'usual_frequency_days',
    'return days',
    'recall days',
    'cadence',
  ],
  lastAppointmentDate: [
    'data ultima visita',
    'ultima visita',
    'ultimo appuntamento',
    'data ultimo appuntamento',
    'ultima data',
    'last visit',
    'last visit date',
    'last appointment',
    'last appointment date',
    'last_appointment_date',
  ],
  appointmentDate: [
    'data appuntamento',
    'data visita',
    'data',
    'data prestazione',
    'data seduta',
    'appointment date',
    'appointment_date',
    'visit date',
    'date',
    'booking date',
    'giorno',
  ],
  appointmentService: [
    'servizio effettuato',
    'prestazione',
    'trattamento effettuato',
    'trattamento',
    'tipo servizio',
    'tipo visita',
    'appointment service',
    'visit service',
    'treatment',
  ],
  clientService: [
    'servizio',
    'servizio abituale',
    'servizio principale',
    'service',
    'main service',
    'usual service',
    'categoria',
  ],
  notes: [
    'note',
    'nota',
    'note visita',
    'note appuntamento',
    'commenti',
    'commento',
    'dettagli',
    'osservazioni',
    'notes',
    'note interne',
    'comments',
    'memo',
    'description',
    'descrizione',
  ],
};

function normalizeHeaderToken(header: string): string {
  return header
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_/\\\-.;:()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Rileva automaticamente l'associazione più probabile tra le colonne del file e i campi ClientRecall.
 * Supporta intestazioni italiane e inglesi, evitando assegnazioni duplicate.
 */
export function autoDetectColumnMapping(headers: readonly string[]): ImportColumnMapping {
  const mapping: ImportColumnMapping = {};
  const usedFields = new Set<ImportFieldKey>();
  const usedExactTokens = new Set<string>();

  // Passaggio 1: corrispondenza esatta
  headers.forEach((header, index) => {
    mapping[index] = 'ignore';
    const token = normalizeHeaderToken(header);
    if (!token || usedExactTokens.has(token)) return;

    for (const def of IMPORT_FIELD_DEFINITIONS) {
      if (usedFields.has(def.key)) continue;
      const aliases = FIELD_ALIAS_MAP[def.key];
      if (aliases.some((alias) => normalizeHeaderToken(alias) === token)) {
        mapping[index] = def.key;
        usedFields.add(def.key);
        usedExactTokens.add(token);
        return;
      }
    }
  });

  // Se sia nome sia cognome sono già stati trovati, ignora un eventuale fullName superfluo
  if (usedFields.has('firstName') && usedFields.has('lastName') && usedFields.has('fullName')) {
    for (const [idxStr, field] of Object.entries(mapping)) {
      if (field === 'fullName') {
        mapping[Number(idxStr)] = 'ignore';
        usedFields.delete('fullName');
      }
    }
  }

  // Passaggio 2: corrispondenza parziale prudente sulle colonne rimaste libere
  headers.forEach((header, index) => {
    if (mapping[index] !== 'ignore') return;
    const token = normalizeHeaderToken(header);
    if (!token || token.length < 3 || usedExactTokens.has(token)) return;

    // Ordine di priorità: prima i campi specifici, poi i generici
    const priorityOrder: ImportFieldKey[] = [
      'lastAppointmentDate',
      'appointmentDate',
      'appointmentService',
      'usualFrequencyDays',
      'firstName',
      'lastName',
      'phone',
      'notes',
      'clientService',
      'fullName',
    ];

    for (const key of priorityOrder) {
      if (usedFields.has(key)) continue;
      if (key === 'fullName' && (usedFields.has('firstName') || usedFields.has('lastName'))) {
        continue;
      }
      const aliases = FIELD_ALIAS_MAP[key];
      const matched = aliases.some((alias) => {
        const normAlias = normalizeHeaderToken(alias);
        return normAlias.length >= 4 && token.includes(normAlias);
      });
      if (matched) {
        mapping[index] = key;
        usedFields.add(key);
        break;
      }
    }
  });

  return mapping;
}

/**
 * Divide un nome completo ("Mario Rossi") in nome e cognome in modo esplicito.
 * Restituisce hasSecondPart=false se c'è una sola parola (genera avviso o errore in validazione).
 */
export function splitFullNameExplicitly(raw: string): {
  firstName: string;
  lastName: string;
  isAmbiguous: boolean;
} {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { firstName: '', lastName: '', isAmbiguous: true };
  }
  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '', isAmbiguous: true };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
    isAmbiguous: parts.length > 2,
  };
}

export function getMappingCoverageSummary(mapping: ImportColumnMapping): {
  hasFirstName: boolean;
  hasLastName: boolean;
  hasFullName: boolean;
  hasAnyDate: boolean;
  hasAnyService: boolean;
  hasFrequency: boolean;
  mappedCount: number;
} {
  const values = Object.values(mapping);
  const mappedFields = new Set(values.filter((v): v is ImportFieldKey => v !== 'ignore'));

  return {
    hasFirstName: mappedFields.has('firstName'),
    hasLastName: mappedFields.has('lastName'),
    hasFullName: mappedFields.has('fullName'),
    hasAnyDate: mappedFields.has('appointmentDate') || mappedFields.has('lastAppointmentDate'),
    hasAnyService: mappedFields.has('appointmentService') || mappedFields.has('clientService'),
    hasFrequency: mappedFields.has('usualFrequencyDays'),
    mappedCount: mappedFields.size,
  };
}
