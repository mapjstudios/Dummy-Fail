import { Activity, AlertTriangle, CheckCircle2, HeartPulse, RotateCcw, ShieldAlert, Sliders } from 'lucide-react';
import { BodyPartTrauma, MedicalReport } from '../types/simulation3d';

interface MedicalReportModalProps {
  report: MedicalReport;
  onRetry: () => void;
  onCustomize: () => void;
  onClose: () => void;
}

function getTierStyles(tier: MedicalReport['outcomeTier']) {
  if (tier === 'safe') {
    return {
      text: 'text-emerald-400',
      border: 'border-emerald-500/40',
      bg: 'bg-emerald-500/10',
      Icon: CheckCircle2,
    };
  }
  if (tier === 'moderate') {
    return {
      text: 'text-amber-400',
      border: 'border-amber-500/40',
      bg: 'bg-amber-500/10',
      Icon: AlertTriangle,
    };
  }
  return {
    text: 'text-red-400',
    border: 'border-red-500/40',
    bg: 'bg-red-500/10',
    Icon: ShieldAlert,
  };
}

function getPartColor(severity: BodyPartTrauma['severity']) {
  if (severity === 'critical') return '#ef4444';
  if (severity === 'moderate') return '#f97316';
  if (severity === 'minor') return '#facc15';
  return '#10b981';
}

function getPartTextClass(severity: BodyPartTrauma['severity']) {
  if (severity === 'critical') return 'text-red-400';
  if (severity === 'moderate') return 'text-orange-400';
  if (severity === 'minor') return 'text-amber-300';
  return 'text-emerald-400';
}

export function MedicalReportModal({
  report,
  onRetry,
  onCustomize,
  onClose,
}: MedicalReportModalProps) {
  const tier = getTierStyles(report.outcomeTier);
  const TierIcon = tier.Icon;

  const partById = (id: BodyPartTrauma['id']) =>
    report.parts.find((p) => p.id === id) || {
      id,
      label: id,
      peakG: 0,
      damagePct: 0,
      diagnosis: 'Sin datos',
      severity: 'nominal' as const,
    };

  const head = partById('head');
  const neck = partById('neck');
  const chest = partById('chest');
  const pelvis = partById('pelvis');
  const arms = partById('arms');
  const legs = partById('legs');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#161a24] border border-white/15 rounded-xl p-6 space-y-5 shadow-2xl my-auto">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <HeartPulse className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <span>Informe Biomecánico y Forense</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">Impacto {report.impactSpeedKmh} km/h</span>
              {report.fallHeightM >= 4 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-amber-300">
                    Caída {report.fallHeightM} m
                  </span>
                </>
              )}
            </div>
            <h2 className="font-display text-2xl font-bold text-slate-100 mt-1">
              Evaluación de Supervivencia Real
            </h2>
          </div>

          {/* Survival Probability Box */}
          <div className={`px-4 py-2.5 rounded-lg border ${tier.bg} ${tier.border} text-right`}>
            <p className="text-[11px] font-medium text-slate-300">Probabilidad de Sobrevivir</p>
            <div className="flex items-center justify-end gap-2 mt-0.5">
              <TierIcon className={`w-5 h-5 ${tier.text}`} aria-hidden="true" />
              <span className={`font-mono-tabular text-3xl font-bold ${tier.text}`}>
                {report.survivalProbability}%
              </span>
            </div>
            <p className={`text-xs font-semibold mt-0.5 ${tier.text}`}>{report.outcomeLabel}</p>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-3 gap-4 bg-[#11141c] border border-white/10 rounded-lg p-3.5 font-mono-tabular">
          <div>
            <p className="text-xs text-slate-400 font-sans">Velocidad de Impacto</p>
            <p className="text-lg font-bold text-amber-400">{report.impactSpeedKmh} km/h</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 font-sans">Fuerza G Máxima</p>
            <p className="text-lg font-bold text-slate-100">{report.maxG} G</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 font-sans">Zonas Afectadas</p>
            <p className="text-lg font-bold text-slate-200">{report.partsDamagedCount} / 6</p>
          </div>
        </div>

        {/* Body Diagram + Detailed Part Diagnosis */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-4 flex flex-col items-center justify-center bg-[#11141c] border border-white/10 rounded-lg p-4">
            <svg viewBox="0 0 110 165" className="w-32 h-48" aria-label="Anatomía de daños">
              {/* Head */}
              <circle cx="55" cy="20" r="12" fill={getPartColor(head.severity)} stroke="#0f172a" strokeWidth="2" />
              {/* Neck */}
              <rect x="49" y="32" width="12" height="8" rx="2" fill={getPartColor(neck.severity)} stroke="#0f172a" strokeWidth="1.5" />
              {/* Chest / Torso */}
              <rect x="37" y="40" width="36" height="36" rx="7" fill={getPartColor(chest.severity)} stroke="#0f172a" strokeWidth="2" />
              {/* Pelvis */}
              <rect x="39" y="77" width="32" height="16" rx="5" fill={getPartColor(pelvis.severity)} stroke="#0f172a" strokeWidth="2" />
              {/* Arms */}
              <rect x="19" y="42" width="14" height="44" rx="6" fill={getPartColor(arms.severity)} stroke="#0f172a" strokeWidth="2" />
              <rect x="77" y="42" width="14" height="44" rx="6" fill={getPartColor(arms.severity)} stroke="#0f172a" strokeWidth="2" />
              {/* Legs */}
              <rect x="39" y="95" width="14" height="56" rx="5" fill={getPartColor(legs.severity)} stroke="#0f172a" strokeWidth="2" />
              <rect x="57" y="95" width="14" height="56" rx="5" fill={getPartColor(legs.severity)} stroke="#0f172a" strokeWidth="2" />
            </svg>
            <p className="text-[11px] text-slate-400 mt-2 text-center">
              Verde: Ileso · Amarillo: Leve · Naranja: Moderado · Rojo: Crítico
            </p>
          </div>

          <div className="md:col-span-8 space-y-2">
            {report.parts.map((part) => (
              <div
                key={part.id}
                className="flex items-center justify-between gap-3 bg-[#11141c] border border-white/10 rounded-lg px-3.5 py-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-200">{part.label}</p>
                  <p className="text-xs text-slate-400 truncate">{part.diagnosis}</p>
                </div>
                <div className="text-right font-mono-tabular shrink-0">
                  <p className={`text-xs font-bold ${getPartTextClass(part.severity)}`}>
                    {part.damagePct}% daño
                  </p>
                  <p className="text-[11px] text-slate-400">{part.peakG} G</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Clinical Explanation */}
        <div className="bg-[#11141c] border border-white/10 rounded-lg p-3.5 text-xs text-slate-300 space-y-1 leading-relaxed">
          <div className="flex items-center gap-1.5 font-semibold text-slate-100">
            <Activity className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>Conclusión Clínica</span>
          </div>
          <p>{report.medicalSummary}</p>
          {report.safetyFactorNote && <p className="text-slate-400">{report.safetyFactorNote}</p>}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
          >
            Seguir en la Ciudad
          </button>
          <button
            type="button"
            onClick={onCustomize}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-200 bg-[#232836] border border-white/10 rounded-lg hover:bg-[#2d3446] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Personalizar Choque</span>
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Repetir Simulación</span>
          </button>
        </div>
      </div>
    </div>
  );
}
