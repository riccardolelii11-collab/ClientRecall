import React, { useState } from 'react';
import { Sparkles, ArrowRight, Loader2, AlertCircle } from 'lucide-react';

export interface WelcomeProfileBannerProps {
  onCompleteProfile: () => void;
  onDismiss: () => Promise<void>;
}

export const WelcomeProfileBanner: React.FC<WelcomeProfileBannerProps> = ({
  onCompleteProfile,
  onDismiss,
}) => {
  const [isDismissing, setIsDismissing] = useState(false);
  const [dismissError, setDismissError] = useState<string | null>(null);

  const handleDismiss = async () => {
    if (isDismissing) return;
    setIsDismissing(true);
    setDismissError(null);

    try {
      await onDismiss();
    } catch (err: unknown) {
      setDismissError(
        err instanceof Error && err.message
          ? err.message
          : 'Impossibile salvare la preferenza. Riprova tra poco.'
      );
    } finally {
      setIsDismissing(false);
    }
  };

  return (
    <section
      aria-label="Benvenuto su ClientRecall"
      className="bg-white border border-teal-200 rounded-xl p-5 sm:p-6 space-y-3"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-200/80 text-teal-700 flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" />
          </div>

          <div className="space-y-1 min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">
              Benvenuto su ClientRecall!
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Completa il tuo profilo professionale per personalizzare la tua esperienza e rendere
              più riconoscibile la tua attività.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 lg:pl-4">
          <button
            type="button"
            disabled={isDismissing}
            onClick={handleDismiss}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {isDismissing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Salvataggio...</span>
              </>
            ) : (
              <span>Lo farò più tardi</span>
            )}
          </button>

          <button
            type="button"
            disabled={isDismissing}
            onClick={onCompleteProfile}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>Completa il profilo</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {dismissError && (
        <div
          role="alert"
          className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{dismissError}</span>
        </div>
      )}
    </section>
  );
};
