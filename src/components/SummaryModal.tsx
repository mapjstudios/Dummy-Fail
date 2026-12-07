import { Film, Grid2X2, RotateCcw, Trophy } from 'lucide-react';
import { ScenarioDefinition, TelemetryData } from '../types/simulation';
import { DummyStressDiagram } from './DummyStressDiagram';

interface SummaryModalProps {
  scenario: ScenarioDefinition;
  telemetry: TelemetryData;
  safetyEnabled: boolean;
  isNewRecord: boolean;
  hasReplay: boolean;
  onWatchReplay: () => void;
  onRetry: () => void;
  onChangeScenario: () => void;
  onClose: () => void;
}

export function SummaryModal({
  scenario,
  telemetry,
  safetyEnabled,
  isNewRecord,
  hasReplay,
  onWatchReplay,
  onRetry,
  onChangeScenario,
  onClose,
}: SummaryModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-[#181c26] border border-white/15 rounded-xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Informe de Prueba</span>
              <span aria-hidden="true">·</span>
              <span>{scenario.title}</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-slate-100 mt-1">
              Resultado del Impacto
            </h2>
          </div>

          {isNewRecord && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 whitespace-nowrap shrink-0">
              <Trophy className="w-4 h-4" aria-hidden="true" />
              <span>Nuevo Récord</span>
            </span>
          )}
        </div>

        {/* Key Numeric Summary */}
        <div className="grid grid-cols-3 gap-4 py-3 border-y border-white/10 font-mono-tabular">
          <div>
            <p className="text-xs text-slate-400 font-sans">Puntuación</p>
            <p className="text-xl font-bold text-amber-400 mt-0.5">
              {telemetry.score.toLocaleString('es-ES')}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400 font-sans">Pico Fuerza G</p>
            <p className="text-xl font-bold text-slate-100 mt-0.5">{telemetry.peakG} G</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 font-sans">Colisiones</p>
            <p className="text-xl font-bold text-slate-100 mt-0.5">{telemetry.impactsCount}</p>
          </div>
        </div>

        {/* Safety Comparison Insight */}
        <div className="bg-[#12151d] border border-white/10 rounded-lg p-3.5 text-sm text-slate-300 leading-relaxed">
          <p className="text-xs font-semibold text-slate-200 mb-1">
            Análisis de Seguridad ({safetyEnabled ? 'Protección Activa' : 'Sin Protección Principal'})
          </p>
          <p>{safetyEnabled ? scenario.safetyInsightOn : scenario.safetyInsightOff}</p>
        </div>

        <DummyStressDiagram stress={telemetry.bodyStress} />

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cerrar
          </button>

          <button
            type="button"
            onClick={onChangeScenario}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-200 bg-[#232836] border border-white/10 rounded-lg hover:bg-[#2c3244] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Grid2X2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Escenarios</span>
          </button>

          {hasReplay && (
            <button
              type="button"
              onClick={onWatchReplay}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-200 bg-[#232836] border border-white/10 rounded-lg hover:bg-[#2c3244] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Film className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ver Repetición</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Repetir Prueba</span>
          </button>
        </div>
      </div>
    </div>
  );
}
