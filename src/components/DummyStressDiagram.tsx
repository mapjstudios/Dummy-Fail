import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { BodyStressMap } from '../types/simulation';

interface DummyStressDiagramProps {
  stress: BodyStressMap;
}

function getZoneStatus(val: number) {
  if (val >= 65) {
    return {
      label: 'Crítico',
      fill: '#ef4444',
      textClass: 'text-red-400',
      Icon: ShieldAlert,
    };
  }
  if (val >= 25) {
    return {
      label: 'Moderado',
      fill: '#f59e0b',
      textClass: 'text-amber-400',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Nominal',
    fill: '#10b981',
    textClass: 'text-emerald-400',
    Icon: CheckCircle2,
  };
}

export function DummyStressDiagram({ stress }: DummyStressDiagramProps) {
  const zones: { key: keyof BodyStressMap; name: string; value: number }[] = [
    { key: 'head', name: 'Cabeza', value: stress.head },
    { key: 'torso', name: 'Torso', value: stress.torso },
    { key: 'arms', name: 'Brazos', value: stress.arms },
    { key: 'legs', name: 'Piernas', value: stress.legs },
  ];

  const headColor = getZoneStatus(stress.head).fill;
  const torsoColor = getZoneStatus(stress.torso).fill;
  const armsColor = getZoneStatus(stress.arms).fill;
  const legsColor = getZoneStatus(stress.legs).fill;

  return (
    <div className="border-t border-white/10 pt-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-200">Mapa Anatómico de Impacto</h3>
        <span className="text-xs text-slate-400 font-mono-tabular">Estrés 0–100%</span>
      </div>

      <div className="flex items-center gap-4">
        {/* Clean SVG Crash Dummy Silhouette */}
        <svg
          viewBox="0 0 90 130"
          className="w-20 h-28 shrink-0 rounded-lg bg-[#12151d] border border-white/10 p-1.5"
          aria-label="Diagrama del maniquí de pruebas"
        >
          {/* Head */}
          <circle cx="45" cy="18" r="10" fill={headColor} stroke="#0f172a" strokeWidth="2" />
          {/* Torso */}
          <rect x="33" y="32" width="24" height="36" rx="6" fill={torsoColor} stroke="#0f172a" strokeWidth="2" />
          {/* Arms */}
          <rect x="17" y="34" width="12" height="34" rx="5" fill={armsColor} stroke="#0f172a" strokeWidth="2" />
          <rect x="61" y="34" width="12" height="34" rx="5" fill={armsColor} stroke="#0f172a" strokeWidth="2" />
          {/* Legs */}
          <rect x="33" y="72" width="10" height="44" rx="4" fill={legsColor} stroke="#0f172a" strokeWidth="2" />
          <rect x="47" y="72" width="10" height="44" rx="4" fill={legsColor} stroke="#0f172a" strokeWidth="2" />
        </svg>

        {/* Explicit Text & Numeric Status Rows */}
        <div className="flex-1 space-y-2">
          {zones.map((z) => {
            const st = getZoneStatus(z.value);
            const Icon = st.Icon;
            return (
              <div key={z.key} className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">{z.name}</span>
                <div className="flex items-center gap-2 font-mono-tabular">
                  <span className={`inline-flex items-center gap-1 ${st.textClass}`}>
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{st.label}</span>
                  </span>
                  <span className="text-slate-200 w-9 text-right font-semibold">{z.value}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
