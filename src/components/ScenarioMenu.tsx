import { Play, RotateCcw } from 'lucide-react';
import { SCENARIOS } from '../data/scenarios';
import { ScenarioId, ScenarioRecord } from '../types/simulation';

interface ScenarioMenuProps {
  selectedScenarioId: ScenarioId;
  records: Record<ScenarioId, ScenarioRecord>;
  onSelectScenario: (id: ScenarioId, launchImmediately?: boolean) => void;
}

export function ScenarioMenu({
  selectedScenarioId,
  records,
  onSelectScenario,
}: ScenarioMenuProps) {
  const featured = SCENARIOS.find((s) => s.id === selectedScenarioId) || SCENARIOS[0];
  const featuredRec = records[featured.id];

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-8 space-y-10">
      {/* Hero Split Showcase */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch bg-[#181c26] border border-white/10 rounded-xl overflow-hidden">
        <div className="lg:col-span-5 p-7 lg:p-9 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-amber-400">
              {featured.category} · Pista de Pruebas Interactiva
            </p>
            <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-slate-100 [text-wrap:balance]">
              Pon a prueba la física de accidentes en tiempo real
            </h1>
            <p className="text-sm lg:text-base text-slate-300 leading-relaxed">
              Ajusta velocidades, ángulos de impacto y sistemas de seguridad como cinturones,
              airbags, cascos o tren de aterrizaje. Observa cada colisión en cámara lenta con
              telemetría de fuerzas G y repetición cuadro a cuadro.
            </p>
          </div>

          <div className="space-y-4 pt-2 border-t border-white/10">
            <div className="flex items-center gap-3 text-xs text-slate-400 font-mono-tabular">
              <span>Escenario destacado: {featured.title}</span>
              <span aria-hidden="true">·</span>
              <span>Récord: {featuredRec?.bestScore.toLocaleString('es-ES') || 0} pts</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onSelectScenario(featured.id, true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Iniciar {featured.title}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 relative min-h-[260px] lg:min-h-[380px] bg-[#111318]">
          <img
            src={featured.imageUrl}
            alt={featured.title}
            referrerPolicy="no-referrer"
            className="w-full h-full lg:h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#111318]/90 via-[#111318]/20 to-transparent" />
          <div className="absolute bottom-5 left-6 right-6 flex items-end justify-between gap-4">
            <div>
              <p className="font-display text-xl font-bold text-white">{featured.title}</p>
              <p className="text-xs text-slate-300 mt-0.5">{featured.subtitle}</p>
            </div>
            <span className="text-xs font-mono-tabular text-amber-300 whitespace-nowrap">
              Máx {featuredRec?.peakG ? `${featuredRec.peakG} G` : '—'}
            </span>
          </div>
        </div>
      </section>

      {/* All 6 Scenarios Grid */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-100">
              Selecciona un Escenario de Accidente
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Cada prueba incluye maniquí articulado de 12 nodos, física de impacto y repetición instantánea.
            </p>
          </div>
          <span className="text-xs text-slate-400 font-mono-tabular">
            6 simulaciones disponibles
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {SCENARIOS.map((sc) => {
            const rec = records[sc.id];
            const isSelected = sc.id === selectedScenarioId;
            return (
              <article
                key={sc.id}
                className={`group flex flex-col justify-between bg-[#181c26] border rounded-xl overflow-hidden transition-colors ${
                  isSelected
                    ? 'border-amber-400/70'
                    : 'border-white/10 hover:border-white/25'
                }`}
              >
                <div>
                  <div className="relative aspect-video bg-[#111318] overflow-hidden">
                    <img
                      src={sc.imageUrl}
                      alt={sc.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#181c26] via-transparent to-transparent" />
                  </div>

                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
                      <span className="text-amber-400 font-medium font-sans">{sc.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>Récord: {rec?.bestScore.toLocaleString('es-ES') || 0} pts</span>
                      <span aria-hidden="true">·</span>
                      <span>{rec?.peakG || 0} G</span>
                    </div>

                    <h3 className="font-display text-lg font-bold text-slate-100">
                      {sc.title}
                    </h3>
                    <p className="text-sm text-slate-400 leading-relaxed line-clamp-2">
                      {sc.description}
                    </p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-3 border-t border-white/5">
                  <span className="text-xs text-slate-500 font-mono-tabular">
                    {rec?.runs || 0} pruebas
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectScenario(sc.id, true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 hidden" aria-hidden="true" />
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Abrir Simulación</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
