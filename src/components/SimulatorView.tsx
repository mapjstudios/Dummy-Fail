import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Film,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  ShieldOff,
  Sliders,
  Zap,
} from 'lucide-react';
import { SCENARIOS } from '../data/scenarios';
import { CANVAS_H, CANVAS_W, CrashSimulation } from '../engine/simulation';
import {
  ScenarioDefinition,
  ScenarioId,
  SimPhase,
  SimulationParams,
  TelemetryData,
} from '../types/simulation';
import { DummyStressDiagram } from './DummyStressDiagram';
import { SummaryModal } from './SummaryModal';

interface SimulatorViewProps {
  scenario: ScenarioDefinition;
  bestScore: number;
  onSelectScenario: (id: ScenarioId) => void;
  onRunFinished: (scenarioId: ScenarioId, telemetry: TelemetryData) => boolean;
  onGoToMenu: () => void;
  launchSignal: number;
}

export function SimulatorView({
  scenario,
  bestScore,
  onSelectScenario,
  onRunFinished,
  onGoToMenu,
  launchSignal,
}: SimulatorViewProps) {
  const [params, setParams] = useState<SimulationParams>({ ...scenario.defaultParams });
  const [phase, setPhase] = useState<SimPhase>('SETUP');
  const [slowMo, setSlowMo] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetryData>({
    speedKmh: 0,
    peakG: 0,
    currentG: 0,
    energyKj: 0,
    score: 0,
    elapsedSec: 0,
    impactsCount: 0,
    airbagDeployed: false,
    ejected: false,
    bodyStress: { head: 0, torso: 0, arms: 0, legs: 0 },
  });

  const [showSummary, setShowSummary] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replayCount, setReplayCount] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<CrashSimulation | null>(null);
  const isDraggingAimRef = useRef(false);
  const finishedHandledRef = useRef(false);
  const prevLaunchSignalRef = useRef(launchSignal);

  // Re-initialize simulation when scenario changes
  useEffect(() => {
    const freshParams = { ...scenario.defaultParams };
    setParams(freshParams);
    setPhase('SETUP');
    setShowSummary(false);
    setIsNewRecord(false);
    setReplayCount(0);
    setReplayIndex(0);
    setReplayPlaying(false);
    finishedHandledRef.current = false;

    const sim = new CrashSimulation(scenario.id, freshParams);
    sim.slowMo = slowMo;
    simRef.current = sim;
    setTelemetry({ ...sim.telemetry, bodyStress: { ...sim.telemetry.bodyStress } });
  }, [scenario]);

  // Sync slowMo flag into simulation instance
  useEffect(() => {
    if (simRef.current) {
      simRef.current.slowMo = slowMo;
    }
  }, [slowMo]);

  // Sync parameter changes in SETUP mode immediately onto canvas
  const updateParams = useCallback(
    (updater: (prev: SimulationParams) => SimulationParams) => {
      setParams((prev) => {
        const next = updater(prev);
        if (simRef.current && phase === 'SETUP') {
          simRef.current.reset(scenario.id, next);
          simRef.current.slowMo = slowMo;
          setTelemetry({
            ...simRef.current.telemetry,
            bodyStress: { ...simRef.current.telemetry.bodyStress },
          });
        }
        return next;
      });
    },
    [phase, scenario.id, slowMo]
  );

  const handleReset = useCallback(() => {
    if (!simRef.current) return;
    simRef.current.reset(scenario.id, params);
    simRef.current.slowMo = slowMo;
    finishedHandledRef.current = false;
    setPhase('SETUP');
    setShowSummary(false);
    setIsNewRecord(false);
    setReplayCount(0);
    setReplayIndex(0);
    setReplayPlaying(false);
    setTelemetry({
      ...simRef.current.telemetry,
      bodyStress: { ...simRef.current.telemetry.bodyStress },
    });
  }, [params, scenario.id, slowMo]);

  const handleLaunch = useCallback(() => {
    if (!simRef.current) return;
    if (phase === 'SUMMARY' || phase === 'REPLAY') {
      simRef.current.reset(scenario.id, params);
    }
    finishedHandledRef.current = false;
    setShowSummary(false);
    setReplayPlaying(false);
    simRef.current.slowMo = slowMo;
    simRef.current.launch();
    setPhase('RUNNING');
  }, [params, phase, scenario.id, slowMo]);

  // External launch trigger from TopBar CTA
  useEffect(() => {
    if (launchSignal > prevLaunchSignalRef.current) {
      prevLaunchSignalRef.current = launchSignal;
      handleLaunch();
    } else {
      prevLaunchSignalRef.current = launchSignal;
    }
  }, [launchSignal, handleLaunch]);

  const handleTogglePause = useCallback(() => {
    if (!simRef.current) return;
    if (phase === 'RUNNING') {
      simRef.current.running = false;
      setPhase('PAUSED');
    } else if (phase === 'PAUSED') {
      simRef.current.running = true;
      setPhase('RUNNING');
    }
  }, [phase]);

  const handleSecondaryAction = useCallback(() => {
    if (!simRef.current || phase !== 'RUNNING') return;
    simRef.current.triggerSecondaryAction();
  }, [phase]);

  const handleStartReplay = useCallback(() => {
    if (!simRef.current || simRef.current.replayFrames.length === 0) return;
    setShowSummary(false);
    setPhase('REPLAY');
    setReplayIndex(0);
    setReplayPlaying(true);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (phase === 'SETUP') handleLaunch();
        else if (phase === 'RUNNING') handleSecondaryAction();
      } else if (e.key === 'r' || e.key === 'R') {
        handleReset();
      } else if (e.key === 's' || e.key === 'S') {
        setSlowMo((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleLaunch, handleSecondaryAction, handleReset]);

  // Main 60fps animation & physics loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let uiSyncAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const sim = simRef.current;
      const canvas = canvasRef.current;

      if (sim && canvas) {
        if (phase === 'RUNNING') {
          sim.step(dt);
          uiSyncAccum += dt;
          if (uiSyncAccum >= 0.05) {
            uiSyncAccum = 0;
            setTelemetry({
              ...sim.telemetry,
              bodyStress: { ...sim.telemetry.bodyStress },
            });
          }

          if (sim.finished && !finishedHandledRef.current) {
            finishedHandledRef.current = true;
            setTelemetry({
              ...sim.telemetry,
              bodyStress: { ...sim.telemetry.bodyStress },
            });
            setReplayCount(sim.replayFrames.length);
            setReplayIndex(Math.max(0, sim.replayFrames.length - 1));
            const newRec = onRunFinished(scenario.id, sim.telemetry);
            setIsNewRecord(newRec);
            setPhase('SUMMARY');
            setShowSummary(true);
          }
        } else if (phase === 'REPLAY' && replayPlaying) {
          uiSyncAccum += dt;
          // 0.35x playback speed (~21 fps stepping over 60fps frames)
          if (uiSyncAccum >= 0.042) {
            uiSyncAccum = 0;
            setReplayIndex((prev) => {
              const next = prev + 1;
              if (next >= sim.replayFrames.length) {
                setReplayPlaying(false);
                return Math.max(0, sim.replayFrames.length - 1);
              }
              const frameTelemetry = sim.applyReplayFrame(next);
              if (frameTelemetry) {
                setTelemetry({
                  ...frameTelemetry,
                  bodyStress: { ...frameTelemetry.bodyStress },
                });
              }
              return next;
            });
          }
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          sim.render(ctx);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase, replayPlaying, scenario.id, onRunFinished]);

  // Scrubbing replay slider
  const handleScrubReplay = (idx: number) => {
    setReplayPlaying(false);
    setReplayIndex(idx);
    if (simRef.current) {
      const frameTelemetry = simRef.current.applyReplayFrame(idx);
      if (frameTelemetry) {
        setTelemetry({
          ...frameTelemetry,
          bodyStress: { ...frameTelemetry.bodyStress },
        });
      }
    }
  };

  // Interactive Canvas Pointer Aim (Stairs / Scaffold)
  const updateAimFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas || !sim || phase !== 'SETUP') return;
    if (!scenario.hasInteractiveAim) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const worldX = (e.clientX - rect.left) * scaleX + sim.cameraX;
    const worldY = (e.clientY - rect.top) * scaleY + sim.cameraY;

    sim.setAimFromCanvas(worldX, worldY);
    setParams({ ...sim.params });
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 lg:px-6 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Main Stage (70% -> 8/12 cols) */}
        <section className="lg:col-span-8 space-y-4">
          {/* Top Telemetry Strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#181c26] border border-white/10 rounded-xl px-5 py-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="text-amber-400 font-medium">{scenario.category}</span>
                <span aria-hidden="true">·</span>
                <span>Récord: {bestScore.toLocaleString('es-ES')} pts</span>
              </div>
              <h1 className="font-display text-lg font-bold text-slate-100">
                {scenario.title}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-6 font-mono-tabular">
              <div>
                <p className="text-[11px] text-slate-400 font-sans">Velocidad</p>
                <p className="text-base font-bold text-slate-100">{telemetry.speedKmh} km/h</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400 font-sans">Pico G</p>
                <p
                  className={`text-base font-bold ${
                    telemetry.peakG >= 45
                      ? 'text-red-400'
                      : telemetry.peakG >= 20
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {telemetry.peakG} G
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400 font-sans">Energía</p>
                <p className="text-base font-bold text-slate-100">{telemetry.energyKj} kJ</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400 font-sans">Puntuación</p>
                <p className="text-base font-bold text-amber-400">
                  {telemetry.score.toLocaleString('es-ES')}
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Physics Canvas */}
          <div className="relative bg-[#111318] border border-white/10 rounded-xl overflow-hidden shadow-lg">
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              onPointerDown={(e) => {
                if (phase === 'SETUP' && scenario.hasInteractiveAim) {
                  isDraggingAimRef.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateAimFromPointer(e);
                }
              }}
              onPointerMove={(e) => {
                if (isDraggingAimRef.current) {
                  updateAimFromPointer(e);
                }
              }}
              onPointerUp={() => {
                isDraggingAimRef.current = false;
              }}
              className={`w-full aspect-video block select-none ${
                phase === 'SETUP' && scenario.hasInteractiveAim ? 'cursor-crosshair' : 'cursor-default'
              }`}
            />

            {/* Subtle top-left state caption (no pills) */}
            <div className="pointer-events-none absolute top-3 left-4 flex items-center gap-2 text-xs font-mono-tabular text-slate-300/90">
              <span>
                {phase === 'SETUP'
                  ? 'Listo para lanzamiento'
                  : phase === 'RUNNING'
                  ? `En curso · ${telemetry.elapsedSec.toFixed(1)}s`
                  : phase === 'PAUSED'
                  ? 'Simulación en pausa'
                  : phase === 'REPLAY'
                  ? 'Repetición en cámara lenta'
                  : 'Prueba finalizada'}
              </span>
              {slowMo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-400">Cámara Lenta 0.25x</span>
                </>
              )}
            </div>
          </div>

          {/* Playback & Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#181c26] border border-white/10 rounded-xl px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {phase === 'SETUP' || phase === 'SUMMARY' ? (
                <button
                  type="button"
                  onClick={handleLaunch}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>{phase === 'SUMMARY' ? 'Lanzar de Nuevo' : 'Lanzar Simulación'}</span>
                </button>
              ) : phase === 'RUNNING' || phase === 'PAUSED' ? (
                <>
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-100 bg-[#232836] border border-white/10 rounded-lg hover:bg-[#2c3244] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {phase === 'RUNNING' ? (
                      <>
                        <Pause className="w-4 h-4" aria-hidden="true" />
                        <span>Pausar</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                        <span>Reanudar</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleSecondaryAction}
                    disabled={phase !== 'RUNNING'}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Zap className="w-4 h-4" aria-hidden="true" />
                    <span>{scenario.actionLabel} (Espacio)</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setReplayPlaying((v) => !v)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {replayPlaying ? (
                    <>
                      <Pause className="w-4 h-4" aria-hidden="true" />
                      <span>Pausar Repetición</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                      <span>Reproducir Repetición</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-200 bg-[#232836] border border-white/10 rounded-lg hover:bg-[#2c3244] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Reiniciar</span>
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSlowMo((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  slowMo
                    ? 'bg-amber-400/15 border-amber-400 text-amber-300'
                    : 'bg-[#232836] border-white/10 text-slate-300 hover:text-slate-100'
                }`}
              >
                <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cámara Lenta 0.25x</span>
              </button>

              {replayCount > 0 && phase !== 'RUNNING' && (
                <button
                  type="button"
                  onClick={handleStartReplay}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    phase === 'REPLAY'
                      ? 'bg-sky-500/15 border-sky-400 text-sky-300'
                      : 'bg-[#232836] border-white/10 text-slate-300 hover:text-slate-100'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Repetición</span>
                </button>
              )}
            </div>
          </div>

          {/* Replay Timeline Scrubber */}
          {replayCount > 1 && (phase === 'SUMMARY' || phase === 'REPLAY') && (
            <div className="bg-[#181c26] border border-white/10 rounded-xl px-4 py-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Línea de Tiempo de Repetición</span>
                <span className="font-mono-tabular text-slate-400">
                  Cuadro {replayIndex + 1} / {replayCount}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={replayCount - 1}
                value={replayIndex}
                onChange={(e) => handleScrubReplay(Number(e.target.value))}
                className="crash-slider"
                aria-label="Línea de tiempo de repetición"
              />
            </div>
          )}
        </section>

        {/* Right Control & Telemetry Deck (30% -> 4/12 cols) */}
        <aside className="lg:col-span-4 bg-[#181c26] border border-white/10 rounded-xl p-5 space-y-5">
          {/* Scenario Switcher */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="scenario-select" className="text-xs font-semibold text-slate-300">
                Cambiar Escenario
              </label>
              <button
                type="button"
                onClick={onGoToMenu}
                className="text-xs text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
              >
                Ver galería
              </button>
            </div>
            <select
              id="scenario-select"
              value={scenario.id}
              onChange={(e) => onSelectScenario(e.target.value as ScenarioId)}
              className="w-full bg-[#12151d] border border-white/15 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-amber-400"
            >
              {SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>

          {/* Sliders */}
          <div className="space-y-4 pt-3 border-t border-white/10">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Sliders className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <span>Parámetros de Prueba</span>
            </div>

            {scenario.sliders.map((sl) => {
              const val = params[sl.key];
              const disabled = phase === 'RUNNING' || phase === 'PAUSED';
              return (
                <div key={sl.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={`slider-${sl.key}`} className="text-slate-300">
                      {sl.label}
                    </label>
                    <span className="font-mono-tabular font-semibold text-amber-400">
                      {val} {sl.unit}
                    </span>
                  </div>
                  <input
                    id={`slider-${sl.key}`}
                    type="range"
                    min={sl.min}
                    max={sl.max}
                    step={sl.step}
                    value={val}
                    disabled={disabled}
                    onChange={(e) =>
                      updateParams((prev) => ({ ...prev, [sl.key]: Number(e.target.value) }))
                    }
                    className="crash-slider disabled:opacity-50"
                  />
                </div>
              );
            })}
          </div>

          {/* Variant Selector */}
          <div className="space-y-2 pt-3 border-t border-white/10">
            <p className="text-xs font-medium text-slate-300">{scenario.variants.label}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-1.5 bg-[#12151d] p-1 rounded-lg border border-white/10">
              {scenario.variants.options.map((opt) => {
                const active = params.variant === opt.id;
                const disabled = phase === 'RUNNING' || phase === 'PAUSED';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateParams((prev) => ({ ...prev, variant: opt.id }))}
                    className={`px-3 py-2 text-xs font-medium rounded-md text-left transition-colors whitespace-nowrap truncate cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Safety Equipment Toggles (Dual-coded: icon + explicit text) */}
          <div className="space-y-2.5 pt-3 border-t border-white/10">
            <p className="text-xs font-semibold text-slate-300">Sistemas de Seguridad</p>

            {scenario.toggles.map((tg) => {
              const active = params[tg.key];
              const disabled = phase === 'RUNNING' || phase === 'PAUSED';
              return (
                <button
                  key={tg.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => updateParams((prev) => ({ ...prev, [tg.key]: !prev[tg.key] }))}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                    active
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-slate-100'
                      : 'bg-[#12151d] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <span className="font-medium text-left">{tg.label}</span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 ${
                      active ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {active ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{active ? tg.onLabel : tg.offLabel}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live Anatomical Stress Map */}
          <DummyStressDiagram stress={telemetry.bodyStress} />
        </aside>
      </div>

      {showSummary && (
        <SummaryModal
          scenario={scenario}
          telemetry={telemetry}
          safetyEnabled={params.safetyPrimary}
          isNewRecord={isNewRecord}
          hasReplay={replayCount > 1}
          onWatchReplay={handleStartReplay}
          onRetry={handleLaunch}
          onChangeScenario={onGoToMenu}
          onClose={() => setShowSummary(false)}
        />
      )}
    </main>
  );
}
