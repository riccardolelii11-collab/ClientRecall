import { Appointment, Client } from '../types';
import {
  DuplicateAnalysisResult,
  NormalizedImportRow,
  PlannedAppointment,
  PlannedClientGroup,
} from '../types/import';
import {
  normalizeFullName,
  normalizeNotesForComparison,
  normalizePhoneForMatch,
  normalizeTextToken,
} from './importValidator';

function sortAppointmentsDesc(items: PlannedAppointment[]): PlannedAppointment[] {
  return [...items].sort((a, b) => {
    if (a.appointmentDate !== b.appointmentDate) {
      return b.appointmentDate.localeCompare(a.appointmentDate);
    }
    return a.rowNumber - b.rowNumber;
  });
}

function buildClientGroupKey(row: NormalizedImportRow): string {
  if (row.normalizedPhone) {
    return `np:${row.normalizedFullName}|ph:${row.normalizedPhone}`;
  }
  return `np:${row.normalizedFullName}|noph`;
}

/**
 * Raggruppa le righe valide importabili per cliente e analizza:
 * 1) possibili corrispondenze/omonimie con i clienti già esistenti su Supabase (senza fusioni ambigue);
 * 2) duplicati di visita interni al file;
 * 3) visite già presenti sul DB secondo due livelli prudenti:
 *    - exact_match: stessa (data, servizio normalizzato, note normalizzate) -> default 'skip'
 *    - possible_match: stessa (data, servizio normalizzato) con note diverse -> verifica esplicita (default 'skip')
 */
export function analyzeDuplicates(
  rows: readonly NormalizedImportRow[],
  existingClients: readonly Client[],
  existingAppointments: readonly Appointment[]
): DuplicateAnalysisResult {
  const importableRows = rows.filter((row) => !row.excludedByUser && row.errors.length === 0);

  // Indici veloci sui clienti esistenti
  const existingByName = new Map<string, Client[]>();
  const existingByPhone = new Map<string, Client[]>();

  for (const client of existingClients) {
    const normName = normalizeFullName(client.firstName, client.lastName);
    if (normName) {
      const list = existingByName.get(normName) ?? [];
      list.push(client);
      existingByName.set(normName, list);
    }
    const normPhone = normalizePhoneForMatch(client.phone);
    if (normPhone) {
      const list = existingByPhone.get(normPhone) ?? [];
      list.push(client);
      existingByPhone.set(normPhone, list);
    }
  }

  // Indice visite esistenti per clientId
  const existingVisitsByClient = new Map<string, Appointment[]>();
  for (const appt of existingAppointments) {
    const list = existingVisitsByClient.get(appt.clientId) ?? [];
    list.push(appt);
    existingVisitsByClient.set(appt.clientId, list);
  }

  // Raggruppamento righe del file in gruppi cliente
  const groupMap = new Map<string, NormalizedImportRow[]>();
  for (const row of importableRows) {
    const key = buildClientGroupKey(row);
    const list = groupMap.get(key) ?? [];
    list.push(row);
    groupMap.set(key, list);
  }

  // Se nello stesso file esistono righe con lo stesso nome ma telefoni diversi,
  // le segnaliamo esplicitamente come possibili omonimi nel file
  const nameToGroupKeys = new Map<string, Set<string>>();
  for (const [groupKey, groupRows] of groupMap.entries()) {
    const normName = groupRows[0]?.normalizedFullName;
    if (!normName) continue;
    const keys = nameToGroupKeys.get(normName) ?? new Set<string>();
    keys.add(groupKey);
    nameToGroupKeys.set(normName, keys);
  }

  const clientGroups: PlannedClientGroup[] = [];
  let strongMatchesCount = 0;
  let probableMatchesCount = 0;
  let homonymMatchesCount = 0;
  let exactVisitMatchesCount = 0;
  let possibleVisitMatchesCount = 0;
  let intraFileVisitDuplicatesCount = 0;

  let groupCounter = 0;
  for (const [groupKey, groupRows] of groupMap.entries()) {
    groupCounter += 1;
    const sample = groupRows[0];
    const intraFileClientDuplicates =
      (nameToGroupKeys.get(sample.normalizedFullName)?.size ?? 0) > 1;

    // Frequenza: usa la prima riga che NON ha usato il default, altrimenti la prima
    const preferredFreqRow =
      groupRows.find((r) => !r.usedDefaultFrequency) ?? sample;

    // Telefono rappresentativo (non vuoto se disponibile)
    const phoneRow = groupRows.find((r) => r.phone.trim().length > 0) ?? sample;

    // Matching contro i clienti esistenti (nessuna fusione automatica ambigua)
    const nameMatches = existingByName.get(sample.normalizedFullName) ?? [];
    const phoneMatches = sample.normalizedPhone
      ? existingByPhone.get(sample.normalizedPhone) ?? []
      : [];

    let matchConfidence: PlannedClientGroup['matchConfidence'] = 'none';
    let matchedClient: Client | undefined;
    let matchReason: string | undefined;
    let defaultAction: PlannedClientGroup['action'] = 'create_new';

    const exactNameAndPhone =
      sample.normalizedPhone &&
      nameMatches.find(
        (c) => normalizePhoneForMatch(c.phone) === sample.normalizedPhone
      );

    if (exactNameAndPhone) {
      matchConfidence = 'strong';
      matchedClient = exactNameAndPhone;
      matchReason = 'Stesso nome, cognome e numero di telefono.';
      defaultAction = 'attach_to_existing';
      strongMatchesCount += 1;
    } else if (nameMatches.length > 0) {
      const hasMissingPhone =
        !sample.normalizedPhone ||
        nameMatches.some((c) => !normalizePhoneForMatch(c.phone));

      if (hasMissingPhone) {
        matchConfidence = 'probable';
        matchedClient = nameMatches[0];
        matchReason = !sample.normalizedPhone
          ? 'Stesso nome e cognome, ma il file non indica il telefono.'
          : 'Stesso nome e cognome, ma il cliente esistente non ha un telefono registrato.';
        // Prudenza: nessuna unione automatica -> richiede verifica esplicita (default: crea nuovo finché l'utente non sceglie)
        defaultAction = 'create_new';
        probableMatchesCount += 1;
      } else {
        matchConfidence = 'homonym_diff_phone';
        matchedClient = nameMatches[0];
        matchReason = 'Stesso nome e cognome ma numero di telefono differente (possibile omonimia).';
        defaultAction = 'create_new';
        homonymMatchesCount += 1;
      }
    } else if (phoneMatches.length > 0) {
      matchConfidence = 'probable';
      matchedClient = phoneMatches[0];
      matchReason = 'Stesso numero di telefono associato a un nominativo differente.';
      defaultAction = 'create_new';
      probableMatchesCount += 1;
    }

    // Analisi visite: prima deduplica intra-file, poi confronto prudente con DB se abbinato
    const seenIntraFile = new Set<string>();
    const existingForMatch = matchedClient
      ? existingVisitsByClient.get(matchedClient.id) ?? []
      : [];

    const plannedAppointments: PlannedAppointment[] = [];

    for (const row of groupRows) {
      const intraKey = `${row.appointmentDate}|${row.normalizedService}|${row.normalizedNotes}`;
      let duplicateStatus: PlannedAppointment['duplicateStatus'] = 'new';
      let matchedAppointment: Appointment | undefined;
      let action: PlannedAppointment['action'] = 'import';

      if (seenIntraFile.has(intraKey)) {
        duplicateStatus = 'intra_file_duplicate';
        action = 'skip';
        intraFileVisitDuplicatesCount += 1;
      } else {
        seenIntraFile.add(intraKey);

        if (existingForMatch.length > 0 && matchedClient && matchConfidence !== 'homonym_diff_phone') {
          const exactDbMatch = existingForMatch.find(
            (appt) =>
              appt.appointmentDate === row.appointmentDate &&
              normalizeTextToken(appt.service) === row.normalizedService &&
              normalizeNotesForComparison(appt.notes) === row.normalizedNotes
          );

          if (exactDbMatch) {
            duplicateStatus = 'exact_match';
            matchedAppointment = exactDbMatch;
            action = 'skip';
            exactVisitMatchesCount += 1;
          } else {
            const possibleDbMatch = existingForMatch.find(
              (appt) =>
                appt.appointmentDate === row.appointmentDate &&
                normalizeTextToken(appt.service) === row.normalizedService
            );
            if (possibleDbMatch) {
              duplicateStatus = 'possible_match';
              matchedAppointment = possibleDbMatch;
              // Prudenza: nei tentativi di ripetizione dell'import evita doppioni silenziosi,
              // ma mostra chiaramente il caso all'utente che può scegliere 'import'
              action = 'skip';
              possibleVisitMatchesCount += 1;
            }
          }
        }
      }

      plannedAppointments.push({
        rowNumber: row.rowNumber,
        rawValues: row.rawValues,
        appointmentDate: row.appointmentDate,
        service: row.service,
        normalizedService: row.normalizedService,
        notes: row.notes,
        normalizedNotes: row.normalizedNotes,
        duplicateStatus,
        matchedAppointmentId: matchedAppointment?.id,
        matchedAppointmentSummary: matchedAppointment
          ? {
              appointmentDate: matchedAppointment.appointmentDate,
              service: matchedAppointment.service,
              notes: matchedAppointment.notes,
            }
          : undefined,
        action,
        warnings: row.warnings,
      });
    }

    clientGroups.push({
      groupId: `${groupKey}#${groupCounter}`,
      firstName: sample.firstName,
      lastName: sample.lastName,
      phone: phoneRow.phone,
      usualFrequencyDays: preferredFreqRow.usualFrequencyDays,
      usedDefaultFrequency: preferredFreqRow.usedDefaultFrequency,
      normalizedFullName: sample.normalizedFullName,
      normalizedPhone: sample.normalizedPhone,
      sourceRowNumbers: groupRows.map((r) => r.rowNumber),
      intraFileClientDuplicates,
      matchConfidence,
      matchedClientId: matchedClient?.id,
      matchedClientSummary: matchedClient
        ? {
            id: matchedClient.id,
            firstName: matchedClient.firstName,
            lastName: matchedClient.lastName,
            phone: matchedClient.phone,
            service: matchedClient.service,
            lastAppointmentDate: matchedClient.lastAppointmentDate,
            usualFrequencyDays: matchedClient.usualFrequencyDays,
          }
        : undefined,
      matchReason,
      action: defaultAction,
      appointments: sortAppointmentsDesc(plannedAppointments),
    });
  }

  // Ordina per mostrare prima i casi che richiedono attenzione
  const confidenceRank: Record<PlannedClientGroup['matchConfidence'], number> = {
    probable: 0,
    homonym_diff_phone: 1,
    strong: 2,
    none: 3,
  };

  clientGroups.sort((a, b) => {
    const rankDiff = confidenceRank[a.matchConfidence] - confidenceRank[b.matchConfidence];
    if (rankDiff !== 0) return rankDiff;
    return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
  });

  return {
    clientGroups,
    strongMatchesCount,
    probableMatchesCount,
    homonymMatchesCount,
    exactVisitMatchesCount,
    possibleVisitMatchesCount,
    intraFileVisitDuplicatesCount,
  };
}

/**
 * Ricalcola il confronto delle visite per un singolo gruppo quando l'utente cambia l'azione
 * (es. da 'create_new' a 'attach_to_existing' su un cliente esistente).
 */
export function recalculateGroupVisitMatches(
  group: PlannedClientGroup,
  existingAppointments: readonly Appointment[]
): PlannedClientGroup {
  const existingForClient =
    group.action === 'attach_to_existing' && group.matchedClientId
      ? existingAppointments.filter((a) => a.clientId === group.matchedClientId)
      : [];

  const seenIntraFile = new Set<string>();
  const updatedAppointments = group.appointments.map((appt) => {
    const intraKey = `${appt.appointmentDate}|${appt.normalizedService}|${appt.normalizedNotes}`;
    if (seenIntraFile.has(intraKey)) {
      return {
        ...appt,
        duplicateStatus: 'intra_file_duplicate' as const,
        matchedAppointmentId: undefined,
        matchedAppointmentSummary: undefined,
        action: 'skip' as const,
      };
    }
    seenIntraFile.add(intraKey);

    if (existingForClient.length === 0) {
      return {
        ...appt,
        duplicateStatus: 'new' as const,
        matchedAppointmentId: undefined,
        matchedAppointmentSummary: undefined,
        action: 'import' as const,
      };
    }

    const exactDbMatch = existingForClient.find(
      (existing) =>
        existing.appointmentDate === appt.appointmentDate &&
        normalizeTextToken(existing.service) === appt.normalizedService &&
        normalizeNotesForComparison(existing.notes) === appt.normalizedNotes
    );

    if (exactDbMatch) {
      return {
        ...appt,
        duplicateStatus: 'exact_match' as const,
        matchedAppointmentId: exactDbMatch.id,
        matchedAppointmentSummary: {
          appointmentDate: exactDbMatch.appointmentDate,
          service: exactDbMatch.service,
          notes: exactDbMatch.notes,
        },
        action: 'skip' as const,
      };
    }

    const possibleDbMatch = existingForClient.find(
      (existing) =>
        existing.appointmentDate === appt.appointmentDate &&
        normalizeTextToken(existing.service) === appt.normalizedService
    );

    if (possibleDbMatch) {
      return {
        ...appt,
        duplicateStatus: 'possible_match' as const,
        matchedAppointmentId: possibleDbMatch.id,
        matchedAppointmentSummary: {
          appointmentDate: possibleDbMatch.appointmentDate,
          service: possibleDbMatch.service,
          notes: possibleDbMatch.notes,
        },
        action: 'skip' as const,
      };
    }

    return {
      ...appt,
      duplicateStatus: 'new' as const,
      matchedAppointmentId: undefined,
      matchedAppointmentSummary: undefined,
      action: 'import' as const,
    };
  });

  return {
    ...group,
    appointments: sortAppointmentsDesc(updatedAppointments),
  };
}
