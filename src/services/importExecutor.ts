import {
  ImportExecutionSummary,
  ImportOverallStatus,
  ImportProgress,
  ImportRowOutcome,
  IncompleteClientRecord,
  PlannedAppointment,
  PlannedClientGroup,
} from '../types/import';
import { getSupabase } from './supabaseClient';
import { supabaseDataService } from './supabaseDataService';
import { appointmentService, AppointmentServiceError } from './appointmentService';

export interface ImportExecutorOptions {
  expectedUserId: string;
  clientGroups: readonly PlannedClientGroup[];
  rowsExcludedPreImport: number;
  isActiveUserStillValid: (expectedUserId: string) => boolean;
  shouldStop: () => boolean;
  onProgress?: (progress: ImportProgress) => void;
  /**
   * Dipendenze iniettabili per test automatici senza modifiche ai servizi reali.
   */
  deps?: {
    createClientWithAppointment?: typeof supabaseDataService.createClientWithAppointment;
    createAppointment?: typeof appointmentService.createAppointment;
    verifySessionUserId?: (expectedUserId: string) => Promise<boolean>;
  };
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

function isDeadlockError(err: unknown): boolean {
  if (err instanceof AppointmentServiceError && err.isDeadlock) {
    return true;
  }
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return msg.includes('deadlock') || msg.includes('conflitto temporaneo');
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function defaultVerifySessionUserId(expectedUserId: string): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user?.id) {
      return false;
    }
    return data.session.user.id === expectedUserId;
  } catch {
    return false;
  }
}

function countPlannedWrites(groups: readonly PlannedClientGroup[]): number {
  let total = 0;
  for (const group of groups) {
    if (group.action === 'skip') continue;
    const toImport = group.appointments.filter((a) => a.action === 'import');
    if (toImport.length === 0) continue;
    total += toImport.length;
  }
  return total;
}

function buildToResumeOutcome(
  group: PlannedClientGroup,
  appt: PlannedAppointment,
  reason: string
): ImportRowOutcome {
  return {
    rowNumber: appt.rowNumber,
    clientName: `${group.firstName} ${group.lastName}`.trim(),
    appointmentDate: appt.appointmentDate,
    service: appt.service,
    status: 'to_resume',
    stage: 'session_check',
    message: reason,
    rawValues: appt.rawValues,
  };
}

function computeOverallStatus(params: {
  interruptedByAuthChange: boolean;
  interruptedByUser: boolean;
  clientsCreated: number;
  appointmentsSavedTotal: number;
  failedOperationsCount: number;
  toResumeOperationsCount: number;
}): ImportOverallStatus {
  const totalSucceeded = params.clientsCreated + params.appointmentsSavedTotal;

  if (params.interruptedByAuthChange || params.interruptedByUser) {
    return 'interrupted';
  }
  if (params.failedOperationsCount === 0 && params.toResumeOperationsCount === 0) {
    return 'completed';
  }
  if (totalSucceeded > 0 && params.failedOperationsCount > 0) {
    return 'completed_with_errors';
  }
  return 'failed';
}

/**
 * Esegue l'importazione sequenziale sicura usando esclusivamente la RPC esistente
 * `create_client_with_appointment` e `appointmentService.createAppointment` (source: 'manual').
 *
 * Verifica l'identità della sessione autenticata prima di OGNI singola scrittura
 * (`activeUserIdRef` sincrono + `supabase.auth.getSession()` + listener `onAuthStateChange`).
 */
export async function executeClientImport(
  options: ImportExecutorOptions
): Promise<ImportExecutionSummary> {
  const {
    expectedUserId,
    clientGroups,
    rowsExcludedPreImport,
    isActiveUserStillValid,
    shouldStop,
    onProgress,
    deps,
  } = options;

  const createClientFn =
    deps?.createClientWithAppointment ?? supabaseDataService.createClientWithAppointment;
  const createAppointmentFn =
    deps?.createAppointment ?? appointmentService.createAppointment;
  const verifySessionFn = deps?.verifySessionUserId ?? defaultVerifySessionUserId;

  let authChangedDuringRun = false;
  let unsubscribeAuthListener: (() => void) | null = null;

  // Listener temporaneo per la durata del job (solo se usiamo il client Supabase reale)
  if (!deps?.verifySessionUserId) {
    const supabase = getSupabase();
    if (supabase) {
      const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT' || session?.user?.id !== expectedUserId) {
          authChangedDuringRun = true;
        }
      });
      unsubscribeAuthListener = () => subscription.subscription.unsubscribe();
    }
  }

  const rowOutcomes: ImportRowOutcome[] = [];
  const incompleteClients: IncompleteClientRecord[] = [];
  const reusedExistingClientIds = new Set<string>();

  let clientsCreated = 0;
  let appointmentsSavedViaRpc = 0;
  let appointmentsSavedAdditional = 0;
  let appointmentsSkipped = 0;
  let failedOperationsCount = 0;
  let toResumeOperationsCount = 0;
  let defaultFrequencyAppliedCount = 0;
  let interruptedByAuthChange = false;
  let interruptedByUser = false;

  const totalGroups = clientGroups.length;
  const totalWrites = countPlannedWrites(clientGroups);
  let completedWrites = 0;

  const checkSessionAllowed = async (): Promise<boolean> => {
    if (authChangedDuringRun || !isActiveUserStillValid(expectedUserId)) {
      return false;
    }
    const ok = await verifySessionFn(expectedUserId);
    if (!ok || authChangedDuringRun || !isActiveUserStillValid(expectedUserId)) {
      return false;
    }
    return true;
  };

  const markRemainingAsToResume = (startGroupIdx: number, reason: string) => {
    for (let gi = startGroupIdx; gi < clientGroups.length; gi += 1) {
      const g = clientGroups[gi];
      if (g.action === 'skip') continue;
      for (const appt of g.appointments) {
        if (appt.action !== 'import') continue;
        rowOutcomes.push(buildToResumeOutcome(g, appt, reason));
        toResumeOperationsCount += 1;
      }
    }
  };

  try {
    for (let groupIdx = 0; groupIdx < clientGroups.length; groupIdx += 1) {
      const group = clientGroups[groupIdx];
      const clientFullName = `${group.firstName} ${group.lastName}`.trim();

      // Visite marcate come 'skip' vengono sempre contabilizzate chiaramente
      const skippedVisits = group.appointments.filter(
        (a) => group.action === 'skip' || a.action === 'skip'
      );
      for (const skipped of skippedVisits) {
        appointmentsSkipped += 1;
        rowOutcomes.push({
          rowNumber: skipped.rowNumber,
          clientName: clientFullName,
          appointmentDate: skipped.appointmentDate,
          service: skipped.service,
          status: 'skipped',
          message:
            group.action === 'skip'
              ? 'Cliente saltato durante la revisione duplicati.'
              : skipped.duplicateStatus === 'exact_match'
              ? 'Visita già presente (corrispondenza esatta).'
              : skipped.duplicateStatus === 'possible_match'
              ? 'Possibile visita duplicata saltata per prudenza.'
              : 'Riga duplicata interna al file saltata.',
          rawValues: skipped.rawValues,
        });
      }

      if (group.action === 'skip') {
        continue;
      }

      // Ordina sempre dalla più recente alla più vecchia per la creazione RPC sicura
      const visitsToImport = group.appointments
        .filter((a) => a.action === 'import')
        .sort((a, b) => {
          if (a.appointmentDate !== b.appointmentDate) {
            return b.appointmentDate.localeCompare(a.appointmentDate);
          }
          return a.rowNumber - b.rowNumber;
        });

      if (visitsToImport.length === 0) {
        continue;
      }

      if (shouldStop()) {
        interruptedByUser = true;
        markRemainingAsToResume(
          groupIdx,
          'Importazione interrotta manualmente prima dell’elaborazione di questa riga.'
        );
        break;
      }

      const canProceedGroup = await checkSessionAllowed();
      if (!canProceedGroup) {
        interruptedByAuthChange = true;
        markRemainingAsToResume(
          groupIdx,
          'Sessione cambiata o terminata durante l’importazione: operazione non eseguita.'
        );
        break;
      }

      let targetClientId: string | null = null;
      let startVisitIdx = 0;
      let clientSavedVisitsCount = 0;
      const clientFailedDates: string[] = [];
      const clientToResumeDates: string[] = [];

      if (group.action === 'attach_to_existing' && group.matchedClientId) {
        targetClientId = group.matchedClientId;
      } else {
        // Nuovo cliente: chiama la RPC atomica usando la visita PIÙ RECENTE
        const primaryVisit = visitsToImport[0];
        onProgress?.({
          completedGroups: groupIdx,
          totalGroups,
          completedWrites,
          totalWrites,
          currentClientName: clientFullName,
          currentActionLabel: `Creazione cliente e visita del ${primaryVisit.appointmentDate}...`,
        });

        try {
          const createdClient = await createClientFn(expectedUserId, {
            firstName: group.firstName,
            lastName: group.lastName,
            phone: group.phone,
            service: primaryVisit.service,
            appointmentDate: primaryVisit.appointmentDate,
            usualFrequencyDays: group.usualFrequencyDays,
            notes: primaryVisit.notes,
          });

          // Controllo immediato post-await
          if (authChangedDuringRun || !isActiveUserStillValid(expectedUserId)) {
            interruptedByAuthChange = true;
            clientsCreated += 1;
            appointmentsSavedViaRpc += 1;
            if (group.usedDefaultFrequency) defaultFrequencyAppliedCount += 1;
            completedWrites += 1;
            rowOutcomes.push({
              rowNumber: primaryVisit.rowNumber,
              clientName: clientFullName,
              appointmentDate: primaryVisit.appointmentDate,
              service: primaryVisit.service,
              status: 'saved',
              stage: 'create_client',
              message: 'Cliente creato con prima visita (sessione cambiata subito dopo).',
              rawValues: primaryVisit.rawValues,
            });

            for (let vi = 1; vi < visitsToImport.length; vi += 1) {
              const v = visitsToImport[vi];
              rowOutcomes.push(
                buildToResumeOutcome(
                  group,
                  v,
                  'Sessione cambiata o terminata dopo la creazione del cliente.'
                )
              );
              toResumeOperationsCount += 1;
              clientToResumeDates.push(v.appointmentDate);
            }
            if (clientToResumeDates.length > 0) {
              incompleteClients.push({
                clientId: createdClient.id,
                clientName: clientFullName,
                savedCount: 1,
                failedDates: [],
                toResumeDates: clientToResumeDates,
                message:
                  'Cliente creato con la visita più recente; le visite precedenti sono rimaste da riprendere per cambio sessione.',
              });
            }
            markRemainingAsToResume(
              groupIdx + 1,
              'Sessione cambiata o terminata durante l’importazione: operazione non eseguita.'
            );
            break;
          }

          targetClientId = createdClient.id;
          clientsCreated += 1;
          appointmentsSavedViaRpc += 1;
          clientSavedVisitsCount += 1;
          if (group.usedDefaultFrequency) {
            defaultFrequencyAppliedCount += 1;
          }
          completedWrites += 1;
          startVisitIdx = 1;

          rowOutcomes.push({
            rowNumber: primaryVisit.rowNumber,
            clientName: clientFullName,
            appointmentDate: primaryVisit.appointmentDate,
            service: primaryVisit.service,
            status: 'saved',
            stage: 'create_client',
            message: 'Cliente creato e visita più recente registrata.',
            rawValues: primaryVisit.rawValues,
          });
        } catch (err: unknown) {
          const message = getErrorMessage(
            err,
            'Impossibile creare il cliente e la prima visita.'
          );
          // Se la creazione del cliente fallisce, tutte le sue visite vanno marcate come fallite
          for (const visit of visitsToImport) {
            failedOperationsCount += 1;
            rowOutcomes.push({
              rowNumber: visit.rowNumber,
              clientName: clientFullName,
              appointmentDate: visit.appointmentDate,
              service: visit.service,
              status: 'failed',
              stage: 'create_client',
              message:
                visit.rowNumber === primaryVisit.rowNumber
                  ? message
                  : `Non inserita perché la creazione del cliente è fallita (${message}).`,
              rawValues: visit.rawValues,
            });
          }
          completedWrites += visitsToImport.length;
          continue;
        }
      }

      // Inserimento delle visite aggiuntive (o delle nuove visite su cliente esistente)
      let abortedInsideVisits = false;
      for (let vi = startVisitIdx; vi < visitsToImport.length; vi += 1) {
        const visit = visitsToImport[vi];

        if (shouldStop()) {
          interruptedByUser = true;
          abortedInsideVisits = true;
          for (let rem = vi; rem < visitsToImport.length; rem += 1) {
            const rv = visitsToImport[rem];
            rowOutcomes.push(
              buildToResumeOutcome(
                group,
                rv,
                'Importazione interrotta manualmente prima del salvataggio di questa visita.'
              )
            );
            toResumeOperationsCount += 1;
            clientToResumeDates.push(rv.appointmentDate);
          }
          markRemainingAsToResume(
            groupIdx + 1,
            'Importazione interrotta manualmente prima dell’elaborazione di questa riga.'
          );
          break;
        }

        const canProceedVisit = await checkSessionAllowed();
        if (!canProceedVisit) {
          interruptedByAuthChange = true;
          abortedInsideVisits = true;
          for (let rem = vi; rem < visitsToImport.length; rem += 1) {
            const rv = visitsToImport[rem];
            rowOutcomes.push(
              buildToResumeOutcome(
                group,
                rv,
                'Sessione cambiata o terminata prima del salvataggio di questa visita.'
              )
            );
            toResumeOperationsCount += 1;
            clientToResumeDates.push(rv.appointmentDate);
          }
          markRemainingAsToResume(
            groupIdx + 1,
            'Sessione cambiata o terminata durante l’importazione: operazione non eseguita.'
          );
          break;
        }

        onProgress?.({
          completedGroups: groupIdx,
          totalGroups,
          completedWrites,
          totalWrites,
          currentClientName: clientFullName,
          currentActionLabel: `Salvataggio visita del ${visit.appointmentDate}...`,
        });

        let saved = false;
        let lastErr: unknown = null;

        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            await createAppointmentFn(expectedUserId, targetClientId!, {
              appointmentDate: visit.appointmentDate,
              service: visit.service,
              notes: visit.notes,
            });
            saved = true;
            break;
          } catch (err: unknown) {
            lastErr = err;
            if (isDeadlockError(err) && attempt === 0) {
              await sleep(250);
              const stillValid = await checkSessionAllowed();
              if (!stillValid) {
                interruptedByAuthChange = true;
                abortedInsideVisits = true;
                break;
              }
              continue;
            }
            break;
          }
        }

        if (abortedInsideVisits) {
          for (let rem = vi; rem < visitsToImport.length; rem += 1) {
            const rv = visitsToImport[rem];
            rowOutcomes.push(
              buildToResumeOutcome(
                group,
                rv,
                'Sessione cambiata o terminata durante l’importazione: visita non eseguita.'
              )
            );
            toResumeOperationsCount += 1;
            clientToResumeDates.push(rv.appointmentDate);
          }
          markRemainingAsToResume(
            groupIdx + 1,
            'Sessione cambiata o terminata durante l’importazione: operazione non eseguita.'
          );
          break;
        }

        if (saved) {
          appointmentsSavedAdditional += 1;
          clientSavedVisitsCount += 1;
          if (group.action === 'attach_to_existing' && targetClientId) {
            reusedExistingClientIds.add(targetClientId);
          }
          rowOutcomes.push({
            rowNumber: visit.rowNumber,
            clientName: clientFullName,
            appointmentDate: visit.appointmentDate,
            service: visit.service,
            status: 'saved',
            stage: 'create_appointment',
            message: 'Visita importata nello storico.',
            rawValues: visit.rawValues,
          });
        } else {
          failedOperationsCount += 1;
          clientFailedDates.push(visit.appointmentDate);
          rowOutcomes.push({
            rowNumber: visit.rowNumber,
            clientName: clientFullName,
            appointmentDate: visit.appointmentDate,
            service: visit.service,
            status: 'failed',
            stage: 'create_appointment',
            message: getErrorMessage(lastErr, 'Errore durante il salvataggio della visita.'),
            rawValues: visit.rawValues,
          });
        }

        completedWrites += 1;
      }

      if (
        group.action !== 'attach_to_existing' &&
        targetClientId &&
        (clientFailedDates.length > 0 || clientToResumeDates.length > 0)
      ) {
        incompleteClients.push({
          clientId: targetClientId,
          clientName: clientFullName,
          savedCount: clientSavedVisitsCount,
          failedDates: clientFailedDates,
          toResumeDates: clientToResumeDates,
          message:
            'Cliente creato con almeno una visita, ma alcune visite storiche precedenti non sono state salvate.',
        });
      }

      if (abortedInsideVisits) {
        break;
      }

      onProgress?.({
        completedGroups: groupIdx + 1,
        totalGroups,
        completedWrites,
        totalWrites,
        currentClientName: clientFullName,
        currentActionLabel: 'Completato.',
      });
    }
  } finally {
    unsubscribeAuthListener?.();
  }

  const appointmentsSavedTotal = appointmentsSavedViaRpc + appointmentsSavedAdditional;
  const status = computeOverallStatus({
    interruptedByAuthChange,
    interruptedByUser,
    clientsCreated,
    appointmentsSavedTotal,
    failedOperationsCount,
    toResumeOperationsCount,
  });

  return {
    status,
    interruptedByAuthChange,
    interruptedByUser,
    clientsCreated,
    existingClientsReused: reusedExistingClientIds.size,
    appointmentsSavedTotal,
    appointmentsSavedViaRpc,
    appointmentsSavedAdditional,
    appointmentsSkipped,
    rowsExcludedPreImport,
    failedOperationsCount,
    toResumeOperationsCount,
    defaultFrequencyAppliedCount,
    incompleteClients,
    rowOutcomes,
  };
}
