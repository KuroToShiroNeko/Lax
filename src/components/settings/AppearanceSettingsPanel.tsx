import { Sparkles } from 'lucide-react';
import type {
  FontFamilyOption,
  FontSizeOption,
  ReadingMeasureOption,
  ThemeMode,
} from '../../types/lax';

interface AppearanceSettingsPanelProps {
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  fontFamily: FontFamilyOption;
  onFontFamilyChange: (fontFamily: FontFamilyOption) => void;
  fontSize: FontSizeOption;
  onFontSizeChange: (fontSize: FontSizeOption) => void;
  readingMeasure: ReadingMeasureOption;
  onReadingMeasureChange: (measure: ReadingMeasureOption) => void;
  startupAnimation: boolean;
  onStartupAnimationChange: (enabled: boolean) => void;
  onReplayIntro?: () => void;
}

export function AppearanceSettingsPanel({
  theme,
  onThemeChange,
  fontFamily,
  onFontFamilyChange,
  fontSize,
  onFontSizeChange,
  readingMeasure,
  onReadingMeasureChange,
  startupAnimation,
  onStartupAnimationChange,
  onReplayIntro,
}: AppearanceSettingsPanelProps) {
  return (
    <section className="space-y-3 pt-2 border-t border-white/5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
        Appearance & Typography
      </h3>
      <div className="grid grid-cols-3 gap-2">
        {(['dark', 'light', 'system'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onThemeChange(t)}
            className={`py-2 rounded-2xl text-xs capitalize border ${
              theme === t
                ? 'bg-white text-black font-semibold border-transparent'
                : 'glass-pill text-zinc-300'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <select
          aria-label="Font family"
          value={fontFamily}
          onChange={(e) =>
            onFontFamilyChange(e.target.value as FontFamilyOption)
          }
          className="glass-pill rounded-2xl px-3.5 py-2.5 text-xs text-white bg-zinc-950"
        >
          <option value="sans">Sans (Jakarta)</option>
          <option value="serif">Serif (Editorial)</option>
          <option value="mono">Monospace</option>
        </select>
        <select
          aria-label="Font size"
          value={fontSize}
          onChange={(e) => onFontSizeChange(e.target.value as FontSizeOption)}
          className="glass-pill rounded-2xl px-3.5 py-2.5 text-xs text-white bg-zinc-950"
        >
          <option value="sm">Small Text</option>
          <option value="md">Medium Text</option>
          <option value="lg">Large Text</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(
          [
            { id: 'comfortable', label: 'Measure: 68ch' },
            { id: 'wide', label: 'Measure: Full' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onReadingMeasureChange(opt.id)}
            className={`py-2 rounded-2xl text-xs border ${
              readingMeasure === opt.id
                ? 'bg-white text-black font-semibold border-transparent'
                : 'glass-pill text-zinc-300'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 glass-pill rounded-2xl px-3.5 py-2.5">
        <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={startupAnimation}
            onChange={(e) => onStartupAnimationChange(e.target.checked)}
          />
          3D Opening Sequence
        </label>
        {onReplayIntro && (
          <button
            type="button"
            onClick={onReplayIntro}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white/10 text-[11px] font-medium text-white hover:bg-white/20"
          >
            <Sparkles className="w-3 h-3 text-[#A78BFA]" />
            Replay
          </button>
        )}
      </div>
    </section>
  );
}
