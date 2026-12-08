import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  EyeOff,
  Globe2,
  MapPin,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
} from 'lucide-react';
import {
  formatLongitude,
  formatOrbitalPeriod,
} from './astronomy/ephemeris';
import { ALL_BODY_IDS, CELESTIAL_BODIES, CelestialBodyId } from './astronomy/planets';
import { DateSearchSheet } from './components/DateSearchSheet';
import { GpsSheet } from './components/GpsSheet';
import {
  CameraViewMode,
  EngineSnapshot,
  GpsLocation,
  ScreenLabel,
  SeasonMarkerLabel,
  SolarSystemEngine,
} from './scene/SolarSystemEngine';

const AU_TO_KM = 149597870.7;

const SPEED_OPTIONS: Array<{ label: string; mult: number; isLive?: boolean }> = [
  { label: 'Agora', mult: 1, isLive: true },
  { label: '1m/s', mult: 60 },
  { label: '1h/s', mult: 3600 },
  { label: '1d/s', mult: 86400 },
  { label: '7d/s', mult: 604800 },
  { label: '30d/s', mult: 2592000 },
];

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SolarSystemEngine | null>(null);

  const [selectedId, setSelectedId] = useState<CelestialBodyId>('earth');
  const [viewMode, setViewMode] = useState<CameraViewMode>('overview');
  const [isPaused, setIsPaused] = useState(false);
  const [speedMult, setSpeedMult] = useState(1);
  const [isLiveClock, setIsLiveClock] = useState(true);

  const [showOrbits, setShowOrbits] = useState(true);
  const [showEarthSeasons, setShowEarthSeasons] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);

  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  const [gpsSheetOpen, setGpsSheetOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [labels, setLabels] = useState<ScreenLabel[]>([]);
  const [seasonLabels, setSeasonLabels] = useState<SeasonMarkerLabel[]>([]);

  const [gps, setGps] = useState<GpsLocation>({
    lat: -23.5505,
    lon: -46.6333,
    label: 'São Paulo (referência)',
  });
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'active' | 'denied'>('idle');

  const requestGeolocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGpsStatus('denied');
      return;
    }
    setGpsStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: GpsLocation = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          label: `GPS ativo (±${Math.round(pos.coords.accuracy)} m)`,
        };
        setGps(next);
        setGpsStatus('active');
        engineRef.current?.setGpsLocation(next);
      },
      () => {
        setGpsStatus('denied');
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 }
    );
  }, []);

  // Initialize Three.js engine once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const engine = new SolarSystemEngine(container, {
      onSelectBody: (id) => {
        setSelectedId(id);
        setDockOpen(true);
      },
      onSnapshot: (snap) => setSnapshot(snap),
      onLabelsUpdate: (nextLabels) => setLabels(nextLabels),
      onSeasonLabelsUpdate: (nextSeasonLabels) => setSeasonLabels(nextSeasonLabels),
      onContextLost: (lost) => setContextLost(lost),
    });

    engineRef.current = engine;

    // Check if geolocation permission is already granted without prompting on load
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          if (res.state === 'granted') {
            requestGeolocation();
          }
        })
        .catch(() => {});
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [requestGeolocation]);

  const handleSelectBody = (id: CelestialBodyId) => {
    setSelectedId(id);
    engineRef.current?.selectBody(id);
  };

  const handleSetViewMode = (mode: CameraViewMode, focusId?: CelestialBodyId) => {
    const targetId = focusId ?? selectedId;
    if (focusId) setSelectedId(focusId);
    setViewMode(mode);
    engineRef.current?.setCameraView(mode, targetId);
  };

  const handleTogglePause = () => {
    const next = !isPaused;
    setIsPaused(next);
    setIsLiveClock(false);
    engineRef.current?.setPaused(next);
  };

  const handleSpeedSelect = (opt: (typeof SPEED_OPTIONS)[number]) => {
    if (opt.isLive) {
      const now = new Date();
      setSpeedMult(1);
      setIsPaused(false);
      setIsLiveClock(true);
      engineRef.current?.setPaused(false);
      engineRef.current?.setSpeedMultiplier(1);
      engineRef.current?.setSimDate(now);
    } else {
      setSpeedMult(opt.mult);
      setIsPaused(false);
      setIsLiveClock(false);
      engineRef.current?.setPaused(false);
      engineRef.current?.setSpeedMultiplier(opt.mult);
    }
  };

  const handleJumpToDate = (date: Date) => {
    setIsLiveClock(false);
    setSpeedMult(1);
    setIsPaused(true);
    engineRef.current?.setSpeedMultiplier(1);
    engineRef.current?.setPaused(true);
    engineRef.current?.setSimDate(date);
  };

  const handleManualGps = (loc: GpsLocation) => {
    setGps(loc);
    setGpsStatus('active');
    engineRef.current?.setGpsLocation(loc);
  };

  const selectedBody = CELESTIAL_BODIES[selectedId];
  const planetSnap = snapshot?.planets[selectedId];
  const moonSnap = snapshot?.moon;

  const formattedDateTime = useMemo(() => {
    if (!snapshot) return { date: '--/--/----', time: '--:--:--' };
    const d = snapshot.date;
    const date = d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const time = d.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return { date, time };
  }, [snapshot]);

  const timeRemainingText = useMemo(() => {
    if (!planetSnap) return null;
    const days = planetSnap.timeRemainingDays;
    if (days < 400) return `${days.toFixed(0)} d restantes`;
    return `${(days / 365.25).toFixed(2).replace('.', ',')} anos rest.`;
  }, [planetSnap]);

  return (
    <div className="relative w-full h-full bg-[#060911] text-slate-100 select-none overflow-hidden">
      {/* Dedicated WebGL Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

      {/* Projected 3D Earth Seasons & Jan 1st New Cycle Markers */}
      {showEarthSeasons && showOrbits && seasonLabels.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {seasonLabels.map(
            (sl) =>
              sl.visible && (
                <div
                  key={sl.key}
                  style={{
                    transform: `translate3d(${sl.x}px, ${sl.y}px, 0) translate(-50%, -50%)`,
                  }}
                  className="absolute top-0 left-0 whitespace-nowrap leading-tight text-center"
                >
                  <div
                    className={`text-[10px] font-medium tracking-wide ${
                      sl.isNewYear ? 'font-semibold text-amber-200' : 'text-slate-200/85'
                    }`}
                  >
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
                      style={{ backgroundColor: sl.color }}
                    />
                    {sl.text}
                  </div>
                  {sl.subtext && (
                    <div className="font-mono-tabular text-[9px] text-slate-400/90">
                      {sl.subtext}
                    </div>
                  )}
                </div>
              )
          )}
        </div>
      )}

      {/* Projected 3D Body Labels */}
      {showLabels && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {labels.map(
            (lbl) =>
              lbl.visible && (
                <button
                  key={lbl.id}
                  type="button"
                  onClick={() => handleSelectBody(lbl.id)}
                  style={{
                    transform: `translate3d(${lbl.x}px, ${lbl.y}px, 0) translate(-50%, -100%)`,
                  }}
                  className={`pointer-events-auto absolute top-0 left-0 px-1.5 py-0.5 text-[11px] font-medium tracking-wide transition-opacity whitespace-nowrap ${
                    selectedId === lbl.id
                      ? 'text-cyan-300 font-semibold'
                      : 'text-slate-300/80 hover:text-white'
                  }`}
                >
                  <span
                    className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
                    style={{ backgroundColor: lbl.color }}
                  />
                  {lbl.name}
                </button>
              )
          )}
        </div>
      )}

      {/* WebGL Context Lost Recovery */}
      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#060911]/95 p-6 text-center">
          <div className="max-w-sm space-y-2">
            <h2 className="font-display text-lg font-semibold text-white">
              Contexto WebGL pausado
            </h2>
            <p className="text-sm text-slate-400">
              O sistema suspendeu o renderizador 3D temporariamente. Recarregue a página se não restaurar automaticamente.
            </p>
          </div>
        </div>
      )}

      {/* Compact Top Telemetry Bar */}
      <header className="absolute top-0 left-0 right-0 z-20 px-3 pt-2.5 pb-2 bg-[#060911]/88 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <div className="min-w-0 flex flex-col">
          <div className="flex items-center gap-2">
            <span className="font-display text-sm sm:text-base font-bold tracking-wider text-white whitespace-nowrap">
              ORBE VIVO
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-[11px] text-cyan-300 font-mono-tabular truncate">
              {isPaused ? 'Pausado' : isLiveClock ? 'Tempo real' : `${SPEED_OPTIONS.find((s) => s.mult === speedMult && !s.isLive)?.label ?? `${speedMult}x`}`}
            </span>
          </div>
          <div className="font-mono-tabular text-xs text-slate-300 flex items-center gap-1.5 mt-0.5">
            <span>{formattedDateTime.date}</span>
            <span className="text-slate-600" aria-hidden="true">/</span>
            <span className="text-amber-300">{formattedDateTime.time}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setDateSheetOpen(true)}
            aria-label="Buscar data e alinhamentos"
            title="Buscar data e alinhamentos"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-900/90 border border-slate-800 text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors"
          >
            <Calendar className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setGpsSheetOpen(true)}
            aria-label="Localização GPS na Terra"
            title="Localização GPS na Terra"
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-colors ${
              gpsStatus === 'active'
                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                : 'bg-slate-900/90 border-slate-800 text-slate-200 hover:border-cyan-500/50'
            }`}
          >
            <MapPin className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              handleSetViewMode(viewMode === 'top' ? 'overview' : 'top')
            }
            aria-label="Alternar vista superior e 3D"
            title={viewMode === 'top' ? 'Vista 3D inclinada' : 'Vista superior eclíptica'}
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-colors ${
              viewMode === 'top'
                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                : 'bg-slate-900/90 border-slate-800 text-slate-200 hover:border-slate-600'
            }`}
          >
            <Compass className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => handleSetViewMode('overview')}
            aria-label="Resetar ângulo da câmera"
            title="Resetar câmera"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-900/90 border border-slate-800 text-slate-200 hover:border-slate-600 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Collapsible Bottom Control Dock (Thumb-Zone Ergonomics) */}
      <section
        aria-label="Painel de controle orbital"
        className="fixed bottom-0 left-0 right-0 sm:bottom-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-[94vw] sm:max-w-[780px] z-20"
      >
        {/* Collapse Toggle Pill Tab */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="min-h-[34px] px-4 rounded-t-xl bg-[#0B111F]/95 border border-b-0 border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-2 transition-colors"
          >
            {dockOpen ? (
              <>
                <ChevronDown className="w-3.5 h-3.5 text-cyan-400" />
                <span>Ocultar painel</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  {selectedBody.name}
                  {moonSnap && (selectedId === 'earth' || selectedId === 'moon')
                    ? ` · ${moonSnap.phaseName} (${Math.round(moonSnap.illuminationPct)}%)`
                    : ''}
                </span>
              </>
            )}
          </button>
        </div>

        {dockOpen && (
          <div className="bg-[#0B111F]/95 border-t sm:border border-slate-800 sm:rounded-2xl px-3.5 py-3 shadow-2xl space-y-2.5">
            {/* Row 1: Celestial Bodies Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll pb-1">
              {ALL_BODY_IDS.map((id) => {
                const body = CELESTIAL_BODIES[id];
                const active = selectedId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectBody(id)}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors border ${
                      active
                        ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                        : 'bg-slate-900/80 border-slate-800/90 text-slate-300 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: body.color }}
                    />
                    <span>{body.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Row 2: Selected Body Info & Orbital Cycle + Zoom Modes */}
            <div className="rounded-xl bg-slate-900/75 border border-slate-800/80 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-base font-bold text-white leading-tight">
                      {selectedBody.name}
                    </h2>
                    <span className="text-xs text-slate-400 truncate">
                      {selectedBody.subtitle}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                    {selectedBody.description}
                  </p>
                </div>

                {/* Zoom Action Buttons */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSetViewMode('earth-moon', 'earth')}
                    className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      viewMode === 'earth-moon'
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-semibold'
                        : 'bg-slate-800/90 border-slate-700 text-slate-200 hover:border-cyan-500/50'
                    }`}
                  >
                    <Globe2 className="w-3.5 h-3.5" />
                    <span>Terra–Lua</span>
                  </button>

                  {selectedId !== 'sun' && selectedId !== 'moon' && (
                    <button
                      type="button"
                      onClick={() => handleSetViewMode('planet-orbit', selectedId)}
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        viewMode === 'planet-orbit'
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                          : 'bg-slate-800/90 border-slate-700 text-slate-200 hover:border-amber-500/50'
                      }`}
                    >
                      <Orbit className="w-3.5 h-3.5" />
                      <span>Órbita</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleSetViewMode('planet-closeup', selectedId)}
                    className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      viewMode === 'planet-closeup'
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-semibold'
                        : 'bg-slate-800/90 border-slate-700 text-slate-200 hover:border-cyan-500/50'
                    }`}
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Astro</span>
                  </button>
                </div>
              </div>

              {/* Clean Unboxed Metrics Grid */}
              <div
                className={`mt-2.5 pt-2.5 border-t border-slate-800/80 grid gap-x-3 gap-y-2 text-xs ${
                  selectedId === 'sun' || selectedId === 'moon'
                    ? 'grid-cols-2 sm:grid-cols-4'
                    : 'grid-cols-2 sm:grid-cols-3'
                }`}
              >
                {selectedId === 'moon' && moonSnap ? (
                  <>
                    <div>
                      <div className="text-[10px] text-slate-400">Fase lunar atual</div>
                      <div className="font-mono-tabular text-slate-100 font-medium">
                        {moonSnap.phaseName} · {moonSnap.illuminationPct.toFixed(0)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Distância da Terra</div>
                      <div className="font-mono-tabular text-slate-100 font-medium">
                        {Math.round(moonSnap.distanceKm).toLocaleString('pt-BR')} km
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Ciclo orbital</div>
                      <div className="font-mono-tabular text-slate-100 font-medium">
                        27,32 dias (sid.)
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Longitude eclíptica</div>
                      <div className="font-mono-tabular text-cyan-300 font-medium">
                        {formatLongitude(moonSnap.eclipticLongitudeDeg)}
                      </div>
                    </div>
                  </>
                ) : selectedId === 'sun' ? (
                  <>
                    <div>
                      <div className="text-[10px] text-slate-400">Diâmetro</div>
                      <div className="font-mono-tabular text-slate-100 font-medium">1.392.700 km</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Rotação equatorial</div>
                      <div className="font-mono-tabular text-slate-100 font-medium">25,38 dias</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Inclinação axial</div>
                      <div className="font-mono-tabular text-slate-100 font-medium">7,25°</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Alinhamentos ativos</div>
                      <div className="font-mono-tabular text-amber-300 font-medium">
                        {snapshot?.alignments.length ?? 0} pares
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="text-[10px] text-slate-400">Distância do Sol</div>
                      <div className="font-mono-tabular text-cyan-300 font-medium">
                        {planetSnap
                          ? `${Math.round(planetSnap.distanceAU * AU_TO_KM).toLocaleString('pt-BR')} km`
                          : '—'}
                      </div>
                    </div>
                    {selectedId !== 'earth' && (
                      <div>
                        <div className="text-[10px] text-slate-400">Distância da Terra</div>
                        <div className="font-mono-tabular text-emerald-300 font-medium">
                          {planetSnap
                            ? `${Math.round(planetSnap.distanceFromEarthAU * AU_TO_KM).toLocaleString('pt-BR')} km`
                            : '—'}
                        </div>
                      </div>
                    )}
                    <div>
                      <div className="text-[10px] text-slate-400">Longitude eclíptica</div>
                      <div className="font-mono-tabular text-slate-100 font-medium">
                        {planetSnap ? formatLongitude(planetSnap.eclipticLongitudeDeg) : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Ciclo completo</div>
                      <div className="font-mono-tabular text-slate-100 font-medium">
                        {formatOrbitalPeriod(selectedBody.orbitalPeriodDays)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Progresso na órbita</div>
                      <div className="font-mono-tabular text-amber-300 font-medium">
                        {planetSnap ? `${(planetSnap.cycleProgress * 100).toFixed(1).replace('.', ',')}%` : '—'}
                        {timeRemainingText ? ` · ${timeRemainingText}` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Eixo · Rotação</div>
                      <div className="font-mono-tabular text-slate-100 font-medium">
                        {selectedBody.axialTiltDeg.toFixed(1).replace('.', ',')}° ·{' '}
                        {selectedBody.rotationPeriodHours < 0 ? 'Retrógrada' : `${Math.abs(selectedBody.rotationPeriodHours).toFixed(1).replace('.', ',')}h`}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Extra Earth-Moon + GPS Readout when Earth is selected or in Earth-Moon mode */}
              {(selectedId === 'earth' || viewMode === 'earth-moon') && moonSnap && (
                <div className="mt-2 pt-2 border-t border-slate-800/70 space-y-1 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-tabular text-slate-300">
                      Lua: <strong className="text-white">{moonSnap.phaseName}</strong> ({moonSnap.illuminationPct.toFixed(0)}% ilum.)
                    </span>
                    <button
                      type="button"
                      onClick={() => setGpsSheetOpen(true)}
                      className="font-mono-tabular text-cyan-300 hover:underline flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      GPS: {gps.lat.toFixed(2)}°, {gps.lon.toFixed(2)}°
                    </button>
                  </div>
                  {snapshot && (
                    <div
                      className={`font-mono-tabular text-[10.5px] ${
                        snapshot.isNightAtGps ? 'text-emerald-300/90' : 'text-slate-400'
                      }`}
                    >
                      {snapshot.isNightAtGps
                        ? `Noite no GPS · Visíveis a olho nu: ${
                            snapshot.visiblePlanetsFromGps.length > 0
                              ? snapshot.visiblePlanetsFromGps
                                  .map((id) => CELESTIAL_BODIES[id].name)
                                  .join(', ')
                              : 'nenhum acima do horizonte'
                          }`
                        : 'Dia no GPS · Planetas a olho nu indicados em verde à noite'}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Row 3: Time Speed Selector + Pause + Layer Toggles */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleTogglePause}
                aria-label={isPaused ? 'Retomar tempo' : 'Pausar tempo'}
                className={`min-h-[44px] px-3.5 rounded-xl font-medium text-xs flex items-center gap-1.5 shrink-0 border transition-colors ${
                  isPaused
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                    : 'bg-slate-900 border-slate-700 text-slate-100 hover:border-cyan-500/50'
                }`}
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{isPaused ? 'Retomar' : 'Pausar'}</span>
              </button>

              <div className="flex items-center gap-1 overflow-x-auto custom-scroll p-1 rounded-xl bg-slate-900/90 border border-slate-800">
                {SPEED_OPTIONS.map((opt) => {
                  const isActive = opt.isLive
                    ? isLiveClock && !isPaused
                    : !isLiveClock && speedMult === opt.mult;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => handleSpeedSelect(opt)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-mono-tabular whitespace-nowrap shrink-0 transition-colors ${
                        isActive
                          ? 'bg-cyan-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="hidden sm:flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showEarthSeasons;
                    setShowEarthSeasons(next);
                    engineRef.current?.setShowEarthSeasons(next);
                  }}
                  title="Mostrar/ocultar estações e 01 Jan na órbita da Terra"
                  className={`min-h-[40px] px-2.5 flex items-center gap-1.5 rounded-xl border text-xs whitespace-nowrap transition-colors ${
                    showEarthSeasons
                      ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                      : 'bg-slate-900 border-slate-800 text-slate-500'
                  }`}
                >
                  <CalendarRange className="w-3.5 h-3.5" />
                  <span>Estações</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !showOrbits;
                    setShowOrbits(next);
                    engineRef.current?.setShowOrbits(next);
                  }}
                  title="Mostrar/ocultar órbitas"
                  className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border text-xs transition-colors ${
                    showOrbits
                      ? 'bg-slate-800 border-slate-600 text-cyan-300'
                      : 'bg-slate-900 border-slate-800 text-slate-500'
                  }`}
                >
                  <Orbit className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !showLabels;
                    setShowLabels(next);
                    engineRef.current?.setShowLabels(next);
                  }}
                  title="Mostrar/ocultar rótulos"
                  className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border text-xs transition-colors ${
                    showLabels
                      ? 'bg-slate-800 border-slate-600 text-cyan-300'
                      : 'bg-slate-900 border-slate-800 text-slate-500'
                  }`}
                >
                  {showLabels ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Mobile-only secondary layer toggles */}
            <div className="flex sm:hidden items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-400">
              <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showEarthSeasons;
                    setShowEarthSeasons(next);
                    engineRef.current?.setShowEarthSeasons(next);
                  }}
                  className={`px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0 ${
                    showEarthSeasons ? 'border-amber-400/45 text-amber-200 bg-amber-500/15' : 'border-slate-800 text-slate-500'
                  }`}
                >
                  Estações
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !showOrbits;
                    setShowOrbits(next);
                    engineRef.current?.setShowOrbits(next);
                  }}
                  className={`px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0 ${
                    showOrbits ? 'border-cyan-500/40 text-cyan-300 bg-cyan-500/10' : 'border-slate-800 text-slate-500'
                  }`}
                >
                  Órbitas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !showAxes;
                    setShowAxes(next);
                    engineRef.current?.setShowAxes(next);
                  }}
                  className={`px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0 ${
                    showAxes ? 'border-cyan-500/40 text-cyan-300 bg-cyan-500/10' : 'border-slate-800 text-slate-500'
                  }`}
                >
                  Eixos
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !showLabels;
                    setShowLabels(next);
                    engineRef.current?.setShowLabels(next);
                  }}
                  className={`px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0 ${
                    showLabels ? 'border-cyan-500/40 text-cyan-300 bg-cyan-500/10' : 'border-slate-800 text-slate-500'
                  }`}
                >
                  Nomes
                </button>
              </div>
              {viewMode !== 'overview' && (
                <button
                  type="button"
                  onClick={() => handleSetViewMode('overview')}
                  className="text-cyan-300 font-medium whitespace-nowrap shrink-0"
                >
                  Visão geral
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Date Search & Alignment Sheet */}
      <DateSearchSheet
        open={dateSheetOpen}
        currentDate={snapshot?.date ?? new Date()}
        alignments={snapshot?.alignments ?? []}
        onClose={() => setDateSheetOpen(false)}
        onJumpToDate={handleJumpToDate}
        onSelectBody={(id) => {
          handleSelectBody(id);
          handleSetViewMode('overview', id);
        }}
      />

      {/* GPS Location Sheet */}
      <GpsSheet
        open={gpsSheetOpen}
        gps={gps}
        gpsStatus={gpsStatus}
        onClose={() => setGpsSheetOpen(false)}
        onRequestBrowserGps={requestGeolocation}
        onSetManualGps={handleManualGps}
        onFocusEarth={() => handleSetViewMode('planet-closeup', 'earth')}
      />
    </div>
  );
}
