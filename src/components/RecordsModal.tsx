import { Trash2, X } from 'lucide-react';
import { SCENARIOS } from '../data/scenarios';
import { ScenarioId, ScenarioRecord } from '../types/simulation';

interface RecordsModalProps {
  records: Record<ScenarioId, ScenarioRecord>;
  onClose: () => void;
  onResetRecords: () => void;
  onSelectScenario: (id: ScenarioId) => void;
}

export function RecordsModal({
  records,
  onClose,
  onResetRecords,
  onSelectScenario,
}: RecordsModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl bg-[#181c26] border border-white/15 rounded-xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-100">
              Historial y Récords del Laboratorio
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Mejores puntuaciones y fuerzas G registradas en cada escenario
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar récords"
            className="p-2 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Escenario</th>
                <th className="py-2.5 px-3 font-medium text-right">Pruebas</th>
                <th className="py-2.5 px-3 font-medium text-right">Pico Máx</th>
                <th className="py-2.5 pl-3 font-medium text-right">Mejor Puntuación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {SCENARIOS.map((sc) => {
                const rec = records[sc.id];
                return (
                  <tr
                    key={sc.id}
                    onClick={() => {
                      onSelectScenario(sc.id);
                      onClose();
                    }}
                    className="hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-200">{sc.title}</p>
                      <p className="text-xs text-slate-400">{sc.category}</p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-300">
                      {rec?.runs || 0}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-300">
                      {rec?.peakG || 0} G
                    </td>
                    <td className="py-3 pl-3 text-right font-mono-tabular font-semibold text-amber-400">
                      {(rec?.bestScore || 0).toLocaleString('es-ES')} pts
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onResetRecords}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Borrar Historial</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
