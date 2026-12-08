export function translateAuthError(err: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Nessuna connessione a Internet. Controlla la rete e riprova.';
  }

  const raw = err instanceof Error ? err.message : String(err || '');
  const msg = raw.toLowerCase();

  if (
    msg.includes('invalid login credentials') ||
    msg.includes('invalid credentials') ||
    msg.includes('invalid_credentials')
  ) {
    return 'Email o password non corretti. Controlla i dati inseriti e riprova.';
  }

  if (
    msg.includes('user already registered') ||
    msg.includes('already been registered') ||
    msg.includes('already exists') ||
    msg.includes('email_exists') ||
    msg.includes('user_already_exists') ||
    msg.includes('already in use') ||
    msg.includes('a user with this email address has already been registered')
  ) {
    return 'Esiste già un account registrato con questa email. Vai su Accedi o usa un altro indirizzo.';
  }

  if (
    msg.includes('otp_expired') ||
    msg.includes('token has expired') ||
    msg.includes('expired') ||
    msg.includes('invalid token') ||
    msg.includes('access_denied') ||
    msg.includes('flow_state_not_found') ||
    msg.includes('code verifier') ||
    msg.includes('pkce') ||
    msg.includes('email link is invalid')
  ) {
    return 'Il link è scaduto o non è più valido. Richiedi un nuovo invio e riprova.';
  }

  if (msg.includes('email not confirmed') || msg.includes('email_not_confirmed')) {
    return 'Devi verificare il tuo indirizzo email tramite il link ricevuto prima di accedere.';
  }

  if (msg.includes('unable to validate email') || msg.includes('invalid email') || msg.includes('email_address_invalid')) {
    return 'L’indirizzo email inserito non è valido.';
  }

  if (msg.includes('password should be at least') || msg.includes('weak password') || msg.includes('weak_password')) {
    return 'La password deve contenere almeno 6 caratteri.';
  }

  if (msg.includes('same_password') || msg.includes('different from the old password')) {
    return 'La nuova password deve essere diversa da quella attuale.';
  }

  if (
    msg.includes('rate limit') ||
    msg.includes('over_email_send_rate_limit') ||
    msg.includes('too many requests') ||
    msg.includes('for security purposes') ||
    msg.includes('429')
  ) {
    return 'Hai effettuato troppi tentativi ravvicinati. Attendi qualche minuto prima di riprovare.';
  }

  if (
    msg.includes('reauthentication') ||
    msg.includes('nonce')
  ) {
    return 'Per sicurezza effettua di nuovo l’accesso prima di completare questa operazione.';
  }

  if (
    msg.includes('jwt expired') ||
    msg.includes('session_not_found') ||
    msg.includes('refresh_token_not_found') ||
    msg.includes('invalid refresh token')
  ) {
    return 'La sessione è scaduta. Effettua nuovamente l’accesso.';
  }

  if (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('timeout') ||
    msg.includes('econnrefused') ||
    msg.includes('network')
  ) {
    return 'Problema di connessione alla rete. Verifica la tua connessione Internet e riprova.';
  }

  return raw || 'Si è verificato un errore imprevisto. Riprova tra poco.';
}

export function isEmailNotConfirmedError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  const msg = raw.toLowerCase();
  return msg.includes('email not confirmed') || msg.includes('email_not_confirmed');
}
