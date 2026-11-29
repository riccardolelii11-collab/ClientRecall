import React, { useState } from 'react';
import { Copy, Check, Database, AlertCircle } from 'lucide-react';
import { SUPABASE_CLIENTS_SCHEMA_SQL } from '../../services/supabaseDataService';

export const SupabaseSetupNotice: React.FC = () => {
  const [copiedSql, setCopiedSql] = useState(false);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_CLIENTS_SCHEMA_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // Clipboard non disponibile
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-teal-700">ClientRecall</p>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Configurazione Supabase necessaria
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Per attivare l’autenticazione reale e salvare i clienti nel database con isolamento per
            utente, configura le variabili d’ambiente pubbliche del tuo progetto Supabase.
          </p>
        </div>

        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950 space-y-1 leading-relaxed">
            <p className="font-semibold">Variabili d’ambiente mancanti</p>
            <p>
              Su <strong>Coolify</strong> (o nel file <code className="font-mono">.env</code>), aggiungi{' '}
              <code className="font-mono font-medium">VITE_SUPABASE_URL</code> e{' '}
              <code className="font-mono font-medium">VITE_SUPABASE_ANON_KEY</code> (oppure{' '}
              <code className="font-mono font-medium">VITE_SUPABASE_PUBLISHABLE_KEY</code>) nella sezione{' '}
              <strong>Environment Variables</strong> e riesegui il <strong>Deploy</strong>.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-slate-900">1. Variabili richieste (.env)</h2>
          <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`VITE_SUPABASE_URL="https://tuo-progetto.supabase.co"
VITE_SUPABASE_ANON_KEY="la-tua-chiave-pubblica-anon"`}
          </pre>
          <p className="text-xs text-slate-500">
            Usa solo la chiave pubblica <code className="font-mono">anon</code> o{' '}
            <code className="font-mono">publishable</code>. Non inserire mai la chiave segreta{' '}
            <code className="font-mono">service_role</code> nel frontend.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-teal-700" />
              <span>2. Tabella Clienti e policy RLS (SQL Editor)</span>
            </h2>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              {copiedSql ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Copiato</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copia SQL</span>
                </>
              )}
            </button>
          </div>
          <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto max-h-56 leading-relaxed">
            {SUPABASE_CLIENTS_SCHEMA_SQL}
          </pre>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
          >
            Ricarica pagina
          </button>
        </div>
      </div>
    </div>
  );
};
