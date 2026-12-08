import React, { useState } from 'react';
import { Calendar, Sparkles, X } from 'lucide-react';
import { AlignmentPair } from '../astronomy/ephemeris';
import { CELESTIAL_BODIES, CelestialBodyId } from '../astronomy/planets';

interface DateSearchSheetProps {
  open: boolean;
  currentDate: Date;
  alignments: AlignmentPair[];
  onClose: () => void;
  onJumpToDate: (date: Date) => void;
  onSelectBody: (id: CelestialBodyId) => void;
}

const ALIGNMENT_PRESETS: Array<{ label: string; iso: string; detail: string }> = [
  {
    label: 'Grande Alinhamento 1982',
    iso: '1982-03-10T12:00:00Z',
    detail: 'Todos os planetas no mesmo quadrante solar',
  },
  {
    label: 'Conjunção de Maio 2000',
    iso: '2000-05-05T12:00:00Z',
    detail: 'Mercúrio, Vênus, Marte, Júpiter e Saturno alinhados',
  },
  {
    label: 'Grande Conjunção Júpiter–Saturno',
    iso: '2020-12-21T18:20:00Z',
    detail: 'Aproximação histórica de 0,1° no céu',
  },
  {
    label: 'Desfile Planetário 2025',
    iso: '2025-02-28T21:00:00Z',
    detail: 'Alinhamento visível de 7 planetas',
  },
  {
    label: 'Agrupamento 2040',
    iso: '2040-09-08T12:00:00Z',
    detail: 'Mercúrio, Vênus, Marte, Júpiter e Saturno próximos',
  },
];

function toDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toTimeInputValue(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

export const DateSearchSheet: React.FC<DateSearchSheetProps> = ({
  open,
  currentDate,
  alignments,
  onClose,
  onJumpToDate,
  onSelectBody,
}) => {
  const [dateStr, setDateStr] = useState(() => toDateInputValue(currentDate));
  const [timeStr, setTimeStr] = useState(() => toTimeInputValue(currentDate));

  if (!open) return null;

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const target = new Date(`${dateStr}T${timeStr || '12:00'}:00`);
    if (!Number.isNaN(target.getTime())) {
      onJumpToDate(target);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#0D1322] border-t sm:border border-slate-700/70 p-5 max-h-[86vh] overflow-y-auto custom-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-slate-600/70 rounded-full mx-auto mb-3 sm:hidden" />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-cyan-400" />
            <h2 className="font-display text-lg font-semibold text-white">
              Buscar Data e Alinhamentos
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleApply} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-slate-400 block mb-1">Data</span>
              <input
                type="date"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 font-mono-tabular text-sm focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-400 block mb-1">Hora local</span>
              <input
                type="time"
                value={timeStr}
                onChange={(e) => setTimeStr(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 font-mono-tabular text-sm focus:outline-none focus:border-cyan-400"
              />
            </label>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 min-h-[44px] rounded-xl bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 transition-colors"
            >
              Calcular Posições
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setDateStr(toDateInputValue(now));
                setTimeStr(toTimeInputValue(now));
                onJumpToDate(now);
                onClose();
              }}
              className="min-h-[44px] px-4 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-sm font-medium hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              Agora
            </button>
          </div>
        </form>

        {/* Active alignments at current simulation moment */}
        <div className="mt-5 pt-4 border-t border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Alinhamentos na data exibida
            </span>
            <span className="text-xs font-mono-tabular text-slate-400">
              {alignments.length} {alignments.length === 1 ? 'par' : 'pares'}
            </span>
          </div>

          {alignments.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              Nenhuma conjunção (&le; 11,5°) ou oposição (&le; 6,5°) exata neste instante.
            </p>
          ) : (
            <div className="space-y-1.5">
              {alignments.slice(0, 6).map((pair) => {
                const bA = CELESTIAL_BODIES[pair.a];
                const bB = CELESTIAL_BODIES[pair.b];
                return (
                  <button
                    key={`${pair.a}-${pair.b}`}
                    type="button"
                    onClick={() => {
                      onSelectBody(pair.a);
                      onClose();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-cyan-500/50 flex items-center justify-between text-left transition-colors"
                  >
                    <span className="text-sm text-slate-100 font-medium">
                      {bA.name} — {bB.name}
                    </span>
                    <span className="text-xs font-mono-tabular text-cyan-300">
                      {pair.type === 'conjunction' ? 'Conjunção' : 'Oposição'} · {pair.deltaDeg.toFixed(1).replace('.', ',')}°
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Historical & future alignment presets */}
        <div className="mt-5 pt-4 border-t border-slate-800">
          <p className="text-xs font-medium text-slate-300 mb-2">
            Datas notáveis de alinhamento
          </p>
          <div className="space-y-1.5">
            {ALIGNMENT_PRESETS.map((preset) => (
              <button
                key={preset.iso}
                type="button"
                onClick={() => {
                  const dt = new Date(preset.iso);
                  onJumpToDate(dt);
                  onClose();
                }}
                className="w-full min-h-[48px] px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800/80 hover:border-slate-600 text-left transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-white">{preset.label}</span>
                  <span className="text-xs font-mono-tabular text-amber-300">
                    {new Date(preset.iso).toLocaleDateString('pt-BR')}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{preset.detail}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
