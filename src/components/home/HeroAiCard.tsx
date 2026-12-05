import { LayoutList, Mic } from 'lucide-react';

interface HeroAiCardProps {
  onOpenMyNotes: () => void;
  onOpenCreatePodcast: () => void;
  onOpenAiCreate: () => void;
}

export function HeroAiCard({
  onOpenMyNotes,
  onOpenCreatePodcast,
  onOpenAiCreate,
}: HeroAiCardProps) {
  return (
    <div className="px-7">
      <div className="relative p-8 rounded-[40px] bg-gradient-to-b from-white/10 to-transparent border border-white/5 mb-8 text-center overflow-hidden">
        <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-48 h-48 bg-white/5 blur-[50px] -mt-24" />
        <button
          type="button"
          onClick={onOpenAiCreate}
          className="block mx-auto mb-6 transition-opacity hover:opacity-90 active:scale-[0.99]"
        >
          <h1 className="text-2xl font-semibold leading-tight text-white">
            Create Note with
            <br />
            Lax AI
          </h1>
        </button>
        <div className="flex justify-center gap-3 flex-wrap">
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
      </div>
    </div>
  );
}
