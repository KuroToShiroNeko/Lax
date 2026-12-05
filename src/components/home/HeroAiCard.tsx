import {
  Calendar,
  CheckSquare,
  LayoutList,
  Mic,
  Network,
  Search,
  Table2,
  Zap,
} from 'lucide-react';
import { LaxLogo } from '../common/LaxLogo';

interface HeroAiCardProps {
  onOpenMyNotes: () => void;
  onOpenCreatePodcast: () => void;
  onOpenAiCreate: () => void;
  onOpenDailyNote: () => void;
  onOpenQuickCapture: () => void;
  onOpenCommandPalette: () => void;
  onOpenTasks: () => void;
  onOpenDatabase: () => void;
  onOpenGraph: () => void;
}

export function HeroAiCard({
  onOpenMyNotes,
  onOpenCreatePodcast,
  onOpenAiCreate,
  onOpenDailyNote,
  onOpenQuickCapture,
  onOpenCommandPalette,
  onOpenTasks,
  onOpenDatabase,
  onOpenGraph,
}: HeroAiCardProps) {
  return (
    <div className="px-7">
      <div className="relative p-7 rounded-[40px] bg-gradient-to-b from-white/10 to-transparent border border-white/5 mb-6 text-center overflow-hidden">
        <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-48 h-48 bg-white/5 blur-[50px] -mt-24" />
        <button
          type="button"
          onClick={onOpenAiCreate}
          className="flex flex-col items-center gap-3 mx-auto mb-5 transition-opacity hover:opacity-90 active:scale-[0.99]"
        >
          <LaxLogo size="md" />
          <h1 className="text-2xl font-semibold leading-tight text-white">
            Create Note with
            <br />
            Lax AI
          </h1>
        </button>

        <div className="flex justify-center gap-2.5 flex-wrap mb-4">
          <button
            id="btn-my-notes"
            type="button"
            onClick={onOpenMyNotes}
            className="flex items-center gap-2 px-5 py-3 glass-pill rounded-full text-xs font-medium text-white transition-transform active:scale-95 hover:bg-white/15"
          >
            <LayoutList className="w-4 h-4" />
            My Notes
          </button>
          <button
            id="btn-create-podcast"
            type="button"
            onClick={onOpenCreatePodcast}
            className="flex items-center gap-2 px-5 py-3 glass-pill rounded-full text-xs font-medium text-white transition-transform active:scale-95 hover:bg-white/15"
          >
            <Mic className="w-4 h-4" />
            Create Podcast
          </button>
        </div>

        {/* Progressive-Disclosure Quick Action Strip */}
        <div className="flex justify-center gap-2 flex-wrap pt-2 border-t border-white/5">
          <button
            type="button"
            onClick={onOpenQuickCapture}
            className="inline-flex items-center gap-1 px-3 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white"
          >
            <Zap className="w-3 h-3 text-[#FF8C69]" />
            Capture
          </button>
          <button
            type="button"
            onClick={onOpenDailyNote}
            className="inline-flex items-center gap-1 px-3 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white"
          >
            <Calendar className="w-3 h-3 text-[#A78BFA]" />
            Daily
          </button>
          <button
            type="button"
            onClick={onOpenTasks}
            className="inline-flex items-center gap-1 px-3 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white"
          >
            <CheckSquare className="w-3 h-3" />
            Tasks
          </button>
          <button
            type="button"
            onClick={onOpenDatabase}
            className="inline-flex items-center gap-1 px-3 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white"
          >
            <Table2 className="w-3 h-3" />
            Table
          </button>
          <button
            type="button"
            onClick={onOpenGraph}
            className="inline-flex items-center gap-1 px-3 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white"
          >
            <Network className="w-3 h-3" />
            Graph
          </button>
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Open command palette"
            className="inline-flex items-center gap-1 px-3 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white"
          >
            <Search className="w-3 h-3" />
            Cmd+K
          </button>
        </div>
      </div>
    </div>
  );
}
