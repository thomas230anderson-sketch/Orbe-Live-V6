import React, { useState } from 'react';
import { Crosshair, MapPin, Navigation, X } from 'lucide-react';
import { GpsLocation } from '../scene/SolarSystemEngine';

interface GpsSheetProps {
  open: boolean;
  gps: GpsLocation;
  gpsStatus: 'idle' | 'locating' | 'active' | 'denied';
  onClose: () => void;
  onRequestBrowserGps: () => void;
  onSetManualGps: (loc: GpsLocation) => void;
  onFocusEarth: () => void;
}

const CITY_PRESETS: GpsLocation[] = [
  { lat: -23.5505, lon: -46.6333, label: 'São Paulo, BR' },
  { lat: -22.9068, lon: -43.1729, label: 'Rio de Janeiro, BR' },
  { lat: -15.7975, lon: -47.8919, label: 'Brasília, BR' },
  { lat: 38.7223, lon: -9.1393, label: 'Lisboa, PT' },
  { lat: 40.7128, lon: -74.006, label: 'Nova York, EUA' },
  { lat: 35.6762, lon: 139.6503, label: 'Tóquio, JP' },
];

export const GpsSheet: React.FC<GpsSheetProps> = ({
  open,
  gps,
  gpsStatus,
  onClose,
  onRequestBrowserGps,
  onSetManualGps,
  onFocusEarth,
}) => {
  const [latInput, setLatInput] = useState(gps.lat.toFixed(4));
  const [lonInput, setLonInput] = useState(gps.lon.toFixed(4));

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Math.max(-90, Math.min(90, parseFloat(latInput)));
    const lon = Math.max(-180, Math.min(180, parseFloat(lonInput)));
    if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
      onSetManualGps({ lat, lon, label: 'Coordenada manual' });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-[#0D1322] border-t sm:border border-slate-700/70 p-5 max-h-[85vh] overflow-y-auto custom-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-slate-600/70 rounded-full mx-auto mb-3 sm:hidden" />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-cyan-400" />
            <h2 className="font-display text-lg font-semibold text-white">
              Localização GPS na Terra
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

        <div className="mt-3 p-3.5 rounded-xl bg-slate-900 border border-slate-800">
          <div className="text-xs text-slate-400">Marcador ativo no globo terrestre</div>
          <div className="mt-1 font-mono-tabular text-sm text-cyan-300 font-medium">
            {gps.lat.toFixed(4)}° · {gps.lon.toFixed(4)}°
          </div>
          {gps.label && <div className="text-xs text-slate-300 mt-0.5">{gps.label}</div>}
          {gpsStatus === 'denied' && (
            <p className="text-xs text-amber-300 mt-2">
              Permissão de GPS indisponível no navegador. Selecione uma cidade ou informe as coordenadas abaixo.
            </p>
          )}
        </div>

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onRequestBrowserGps}
            disabled={gpsStatus === 'locating'}
            className="flex-1 min-h-[44px] px-3 rounded-xl bg-cyan-500 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-cyan-400 transition-colors disabled:opacity-60"
          >
            <Navigation className="w-4 h-4" />
            {gpsStatus === 'locating' ? 'Obtendo GPS...' : 'Usar GPS do Celular'}
          </button>
          <button
            type="button"
            onClick={() => {
              onFocusEarth();
              onClose();
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-100 text-sm font-medium flex items-center gap-1.5 hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <Crosshair className="w-4 h-4 text-cyan-400" />
            Ver na Terra
          </button>
        </div>

        <form onSubmit={handleManualSubmit} className="mt-4 pt-4 border-t border-slate-800 space-y-2.5">
          <div className="text-xs font-medium text-slate-300">Definir latitude / longitude</div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              step="0.0001"
              min="-90"
              max="90"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              placeholder="Latitude"
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 font-mono-tabular text-sm focus:outline-none focus:border-cyan-400"
            />
            <input
              type="number"
              step="0.0001"
              min="-180"
              max="180"
              value={lonInput}
              onChange={(e) => setLonInput(e.target.value)}
              placeholder="Longitude"
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 font-mono-tabular text-sm focus:outline-none focus:border-cyan-400"
            />
          </div>
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-sm font-medium hover:bg-slate-700 transition-colors"
          >
            Atualizar Marcador
          </button>
        </form>

        <div className="mt-4 pt-4 border-t border-slate-800">
          <div className="text-xs font-medium text-slate-300 mb-2">Cidades de referência</div>
          <div className="grid grid-cols-2 gap-2">
            {CITY_PRESETS.map((city) => (
              <button
                key={city.label}
                type="button"
                onClick={() => {
                  setLatInput(city.lat.toFixed(4));
                  setLonInput(city.lon.toFixed(4));
                  onSetManualGps(city);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-cyan-500/50 text-left text-xs text-slate-200 font-medium transition-colors truncate"
              >
                {city.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
