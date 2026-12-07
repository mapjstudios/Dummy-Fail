import { GameScreen } from '../types/simulation';

interface TopBarProps {
  screen: GameScreen;
  muted: boolean;
  onNavigate: (screen: GameScreen) => void;
  onOpenRecords: () => void;
  onToggleMute: () => void;
  onPrimaryAction: () => void;
  primaryLabel: string;
}

export function TopBar({
  screen,
  muted,
  onNavigate,
  onOpenRecords,
  onToggleMute,
  onPrimaryAction,
  primaryLabel,
}: TopBarProps) {
  return (
    <header className="w-full border-b border-white/10 bg-[#151821]">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('TITLE_MENU')}
          className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 hover:text-amber-400 transition-colors cursor-pointer"
        >
          Laboratorio de Impactos
        </button>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
          <button
            type="button"
            onClick={() => onNavigate('TITLE_MENU')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
              screen === 'TITLE_MENU'
                ? 'text-slate-100 border-b border-amber-400'
                : 'hover:text-slate-100'
            }`}
          >
            Escenarios
          </button>
          <button
            type="button"
            onClick={() => onNavigate('SIMULATOR')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
              screen === 'SIMULATOR'
                ? 'text-slate-100 border-b border-amber-400'
                : 'hover:text-slate-100'
            }`}
          >
            Simulador
          </button>
          <button
            type="button"
            onClick={onOpenRecords}
            className="whitespace-nowrap shrink-0 hover:text-slate-100 transition-colors cursor-pointer pb-0.5"
          >
            Récords
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="whitespace-nowrap shrink-0 hover:text-slate-100 transition-colors cursor-pointer pb-0.5"
          >
            {muted ? 'Sin Sonido' : 'Sonido Activo'}
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            className="px-4 py-2 text-sm font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            {primaryLabel}
          </button>
        </div>
      </div>
    </header>
  );
}
