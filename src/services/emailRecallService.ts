import { getSupabase } from './supabaseClient';

const EMAIL_REGEX = /^[^\s@,;<>()[\]\\"]+@[^\s@,;<>()[\]\\"]+\.[^\s@,;<>()[\]\\"]{2,}$/;
const EDGE_FUNCTION_TIMEOUT_MS = 20_000;

export interface SendRecallEmailParams {
  clientId: string;
  toEmail: string;
  subject: string;
  message: string;
  consentConfirmed: boolean;
  idempotencyKey: string;
}

export interface SendRecallEmailResult {
  success: boolean;
  emailId?: string;
  sentAt?: string;
  error?: string;
}

export function isValidEmailAddress(email: string): boolean {
  const trimmed = email.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 254 &&
    !/[\r\n]/.test(trimmed) &&
    EMAIL_REGEX.test(trimmed)
  );
}

export function generateEmailIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function isAbortOrTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { name?: unknown; message?: unknown; context?: unknown };
  if (candidate.name === 'AbortError' || candidate.name === 'TimeoutError') {
    return true;
  }
  if (
    typeof candidate.message === 'string' &&
    (candidate.message.toLowerCase().includes('abort') ||
      candidate.message.toLowerCase().includes('timeout'))
  ) {
    return true;
  }
  if (candidate.context && typeof candidate.context === 'object') {
    const ctx = candidate.context as { name?: unknown; message?: unknown };
    if (ctx.name === 'AbortError' || ctx.name === 'TimeoutError') {
      return true;
    }
  }
  return false;
}

async function extractFunctionErrorMessage(
  error: unknown,
  didTimeout: boolean
): Promise<string> {
  if (didTimeout || isAbortOrTimeoutError(error)) {
    return 'Timeout durante la richiesta di invio email. Puoi riprovare in sicurezza mantenendo gli stessi dati senza rischi di invio doppio.';
  }

  if (!error || typeof error !== 'object') {
    return 'Errore imprevisto durante la richiesta di invio email.';
  }

  const errObj = error as { name?: string; message?: string; context?: unknown };

  // FunctionsHttpError espone la Response originale in error.context
  if (errObj.context instanceof Response) {
    try {
      const text = await errObj.context.text();
      if (text) {
        const parsed = JSON.parse(text) as { error?: unknown; message?: unknown };
        if (typeof parsed.error === 'string' && parsed.error.trim()) {
          return parsed.error.trim();
        }
        if (typeof parsed.message === 'string' && parsed.message.trim()) {
          return parsed.message.trim();
        }
      }
    } catch {
      // Fallback sul messaggio generico sotto
    }

    if (errObj.context.status === 504) {
      return 'Timeout del server durante la comunicazione con il servizio email. Puoi riprovare mantenendo la stessa richiesta.';
    }
  }

  const msg = (errObj.message || '').toLowerCase();
  if (
    errObj.name === 'FunctionsFetchError' ||
    msg.includes('failed to send a request to the edge function') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed')
  ) {
    return 'Errore di rete: impossibile raggiungere la Edge Function send-recall-email. Verifica la connessione e riprova.';
  }

  if (errObj.name === 'FunctionsRelayError') {
    return 'Errore temporaneo del servizio Edge Function Supabase. Riprova tra qualche istante.';
  }

  return errObj.message || 'Errore durante la richiesta di invio email.';
}

export async function sendRecallEmail(
  params: SendRecallEmailParams
): Promise<SendRecallEmailResult> {
  const supabase = getSupabase();
  if (!supabase) {
    return {
      success: false,
      error: 'Connessione Supabase non configurata.',
    };
  }

  const controller = new AbortController();
  let didTimeout = false;
  const timeoutId = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, EDGE_FUNCTION_TIMEOUT_MS);

  try {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError || !session?.access_token) {
      return {
        success: false,
        error: 'Sessione non valida o scaduta. Effettua nuovamente l’accesso.',
      };
    }

    const { data, error } = await supabase.functions.invoke('send-recall-email', {
      body: {
        clientId: params.clientId,
        toEmail: params.toEmail.trim(),
        subject: params.subject.trim(),
        message: params.message.trim(),
        consentConfirmed: params.consentConfirmed,
        idempotencyKey: params.idempotencyKey,
      },
      signal: controller.signal,
    });

    if (error) {
      const errorMessage = await extractFunctionErrorMessage(error, didTimeout);
      return {
        success: false,
        error: errorMessage,
      };
    }

    const parsed = data as {
      success?: unknown;
      emailId?: unknown;
      sentAt?: unknown;
      error?: unknown;
    } | null;

    const normalizedEmailId =
      parsed && typeof parsed.emailId === 'string' ? parsed.emailId.trim() : '';

    if (!parsed || parsed.success !== true || !normalizedEmailId) {
      return {
        success: false,
        error:
          typeof parsed?.error === 'string' && parsed.error.trim()
            ? parsed.error.trim()
            : 'Risposta non valida dal servizio di invio email.',
      };
    }

    return {
      success: true,
      emailId: normalizedEmailId,
      sentAt: typeof parsed.sentAt === 'string' ? parsed.sentAt : new Date().toISOString(),
    };
  } catch (err: unknown) {
    if (didTimeout || isAbortOrTimeoutError(err)) {
      return {
        success: false,
        error:
          'Timeout durante la richiesta di invio email. Puoi riprovare in sicurezza mantenendo gli stessi dati senza rischi di invio doppio.',
      };
    }
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Errore imprevisto durante la richiesta di invio email.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
