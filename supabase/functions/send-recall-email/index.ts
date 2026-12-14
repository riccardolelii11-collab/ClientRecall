import { createClient } from 'npm:@supabase/supabase-js@2';

const RESEND_API_URL = 'https://api.resend.com/emails';
const FIXED_FROM_ADDRESS = 'ClientRecall <noreply@send.tagliaetrasforma.it>';
const RESEND_TIMEOUT_MS = 12_000;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@,;<>()[\]\\"]+@[^\s@,;<>()[\]\\"]+\.[^\s@,;<>()[\]\\"]{2,}$/;
const IDEMPOTENCY_REGEX = /^[A-Za-z0-9_-]{8,128}$/;

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface SendRecallRequestBody {
  clientId?: unknown;
  toEmail?: unknown;
  subject?: unknown;
  message?: unknown;
  consentConfirmed?: unknown;
  idempotencyKey?: unknown;
}

interface ResendSuccessResponse {
  id?: string;
}

interface ResendErrorResponse {
  message?: string;
  name?: string;
}

function jsonResponse(
  status: number,
  payload: {
    success: boolean;
    emailId?: string;
    sentAt?: string;
    error?: string;
  }
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, {
      success: false,
      error: 'Metodo non consentito. Usa POST.',
    });
  }

  try {
    const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim();
    const supabaseAnonKey =
      (Deno.env.get('SUPABASE_ANON_KEY') ?? '').trim() ||
      (Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '').trim();
    const resendApiKey = (Deno.env.get('RESEND_API_KEY') ?? '').trim();

    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse(500, {
        success: false,
        error: 'Configurazione Supabase incompleta nella Edge Function.',
      });
    }

    if (!resendApiKey) {
      return jsonResponse(500, {
        success: false,
        error: 'Configurazione email del server incompleta (RESEND_API_KEY mancante).',
      });
    }

    const rawAuthHeader = (req.headers.get('Authorization') ?? '').trim();
    const bearerMatch = rawAuthHeader.match(/^Bearer\s+(.+)$/i);
    const accessToken = bearerMatch?.[1]?.trim() ?? '';
    if (!accessToken) {
      return jsonResponse(401, {
        success: false,
        error: 'Autenticazione richiesta o token di sessione mancante.',
      });
    }
    const normalizedAuthHeader = `Bearer ${accessToken}`;

    // Client legato esclusivamente al JWT dell'utente autenticato: rispetta le policy RLS esistenti
    const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: {
          Authorization: normalizedAuthHeader,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const {
      data: { user },
      error: authError,
    } = await supabaseUserClient.auth.getUser(accessToken);

    if (authError || !user) {
      return jsonResponse(401, {
        success: false,
        error: 'Sessione non valida o scaduta. Effettua nuovamente l’accesso.',
      });
    }

    if (!user.email_confirmed_at && !user.confirmed_at) {
      return jsonResponse(403, {
        success: false,
        error: 'Devi confermare il tuo indirizzo email prima di inviare email ai clienti.',
      });
    }

    let rawBody: SendRecallRequestBody;
    try {
      rawBody = (await req.json()) as SendRecallRequestBody;
    } catch {
      return jsonResponse(400, {
        success: false,
        error: 'Corpo della richiesta JSON non valido.',
      });
    }

    const clientId = typeof rawBody.clientId === 'string' ? rawBody.clientId.trim() : '';
    const toEmail = typeof rawBody.toEmail === 'string' ? rawBody.toEmail.trim() : '';
    const subject = typeof rawBody.subject === 'string' ? rawBody.subject.trim() : '';
    const message = typeof rawBody.message === 'string' ? rawBody.message.trim() : '';
    const consentConfirmed = rawBody.consentConfirmed === true;
    const idempotencyKey =
      typeof rawBody.idempotencyKey === 'string' ? rawBody.idempotencyKey.trim() : '';

    if (!UUID_REGEX.test(clientId)) {
      return jsonResponse(400, {
        success: false,
        error: 'Identificativo cliente non valido.',
      });
    }

    if (
      !toEmail ||
      toEmail.length > 254 ||
      /[\r\n]/.test(toEmail) ||
      !EMAIL_REGEX.test(toEmail)
    ) {
      return jsonResponse(400, {
        success: false,
        error: 'Inserisci un indirizzo email destinatario valido.',
      });
    }

    if (!subject || subject.length > 200 || /[\r\n]/.test(subject)) {
      return jsonResponse(400, {
        success: false,
        error: 'L’oggetto dell’email è obbligatorio (massimo 200 caratteri, su una sola riga).',
      });
    }

    if (!message || message.length > 5000) {
      return jsonResponse(400, {
        success: false,
        error: 'Il testo del messaggio è obbligatorio (massimo 5000 caratteri).',
      });
    }

    if (!consentConfirmed) {
      return jsonResponse(400, {
        success: false,
        error: 'È obbligatorio confermare di avere l’autorizzazione per contattare il cliente.',
      });
    }

    if (!IDEMPOTENCY_REGEX.test(idempotencyKey)) {
      return jsonResponse(400, {
        success: false,
        error: 'Chiave di idempotenza mancante o non valida.',
      });
    }

    // Verifica tramite RLS che il cliente appartenga all'utente autenticato
    const { data: clientRecord, error: clientQueryError } = await supabaseUserClient
      .from('clients')
      .select('id, user_id')
      .eq('id', clientId)
      .maybeSingle();

    if (clientQueryError) {
      return jsonResponse(500, {
        success: false,
        error: 'Impossibile verificare l’autorizzazione sul cliente selezionato.',
      });
    }

    if (!clientRecord || clientRecord.user_id !== user.id) {
      return jsonResponse(403, {
        success: false,
        error: 'Cliente non trovato o non autorizzato per questo account.',
      });
    }

    const userEmail = typeof user.email === 'string' ? user.email.trim() : '';
    const replyToAddress =
      userEmail && !/[\r\n]/.test(userEmail) && EMAIL_REGEX.test(userEmail)
        ? userEmail
        : undefined;

    const resendPayload: {
      from: string;
      to: string[];
      subject: string;
      text: string;
      reply_to?: string;
    } = {
      from: FIXED_FROM_ADDRESS,
      to: [toEmail],
      subject,
      text: message,
      ...(replyToAddress ? { reply_to: replyToAddress } : {}),
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort(new DOMException('Resend request timeout', 'TimeoutError'));
    }, RESEND_TIMEOUT_MS);

    let resendResponse: Response;
    let rawResendBody = '';
    try {
      resendResponse = await fetch(RESEND_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `recall-${user.id}-${idempotencyKey}`,
        },
        body: JSON.stringify(resendPayload),
        signal: controller.signal,
      });
      rawResendBody = await resendResponse.text();
    } catch (err: unknown) {
      const isTimeout =
        controller.signal.aborted ||
        (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError'));

      if (isTimeout) {
        return jsonResponse(504, {
          success: false,
          error:
            'Timeout durante la comunicazione con il servizio email Resend. Puoi riprovare mantenendo la stessa richiesta.',
        });
      }

      return jsonResponse(502, {
        success: false,
        error: 'Errore di rete durante la comunicazione con il servizio email Resend.',
      });
    } finally {
      clearTimeout(timeoutId);
    }

    let parsedResendBody: (ResendSuccessResponse & ResendErrorResponse) | null = null;
    if (rawResendBody) {
      try {
        parsedResendBody = JSON.parse(rawResendBody) as ResendSuccessResponse &
          ResendErrorResponse;
      } catch {
        parsedResendBody = null;
      }
    }

    if (!resendResponse.ok) {
      const resendErrorDetail =
        typeof parsedResendBody?.message === 'string' && parsedResendBody.message.trim()
          ? parsedResendBody.message.trim()
          : `Il servizio email ha restituito errore HTTP ${resendResponse.status}.`;

      if (resendResponse.status === 401 || resendResponse.status === 403) {
        return jsonResponse(502, {
          success: false,
          error: `Errore di autorizzazione del servizio email esterno Resend (${resendResponse.status}): ${resendErrorDetail}`,
        });
      }

      const status =
        resendResponse.status >= 400 && resendResponse.status < 500
          ? resendResponse.status
          : 502;

      return jsonResponse(status, {
        success: false,
        error: `Richiesta di invio rifiutata dal servizio email: ${resendErrorDetail}`,
      });
    }

    const resendEmailId =
      parsedResendBody && typeof parsedResendBody.id === 'string'
        ? parsedResendBody.id.trim()
        : '';

    if (!resendEmailId) {
      return jsonResponse(502, {
        success: false,
        error: 'Risposta inattesa dal servizio email Resend (ID richiesta mancante o vuoto).',
      });
    }

    return jsonResponse(200, {
      success: true,
      emailId: resendEmailId,
      sentAt: new Date().toISOString(),
    });
  } catch {
    return jsonResponse(500, {
      success: false,
      error: 'Errore imprevisto durante la preparazione o l’invio dell’email.',
    });
  }
});
