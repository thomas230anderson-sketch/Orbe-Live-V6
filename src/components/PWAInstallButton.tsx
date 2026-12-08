import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Instalar no Android"
        aria-label="Instalar aplicativo"
        className="flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 hover:bg-cyan-500/25 active:scale-[0.98] transition-colors text-xs font-medium whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4" />
        <span className="hidden sm:inline">Instalar App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#0D1322] border border-slate-700/70 p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-cyan-400" />
                <h3 className="font-display text-base font-semibold text-white">
                  Instalar Orbe Vivo no Celular
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-3 space-y-2 text-sm text-slate-300 leading-relaxed">
                <li>1. Toque no botão <strong className="text-white">Compartilhar</strong> na barra do Safari.</li>
                <li>2. Role para baixo e selecione <strong className="text-white">Adicionar à Tela de Início</strong>.</li>
              </ol>
            ) : (
              <ol className="mt-3 space-y-2 text-sm text-slate-300 leading-relaxed">
                <li>1. Abra este endereço no <strong className="text-white">Google Chrome para Android</strong>.</li>
                <li>2. Toque no menu <strong className="text-white">⋮</strong> no canto superior direito e selecione <strong className="text-white">Instalar aplicativo</strong> (ou <strong className="text-white">Adicionar à tela inicial</strong>).</li>
                <li>3. O Orbe Vivo será instalado como aplicativo em tela cheia com funcionamento offline.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full min-h-[44px] rounded-xl bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 transition-colors"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
};
